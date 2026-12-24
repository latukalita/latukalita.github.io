/* Village night. All lengths are in pixels of the picture (1672 x 941, y downwards), velocities in px/s.
   One mapping picture -> screen (function "view" and uniform V) is shared by every layer, so nothing can drift apart.

   Layers: Smoke (fluid simulation), Water (wave equation), Flies + Embers (point lights), Scene (picture, stars, fire, haze, compositing) */
window.VillageNight = function (canvas, IMG, opt) {
  "use strict";
  const W = 1672, H = 941, KETTLE = [1046, 690], FIRE = [1040, 764], OVER = 1.012, S = { x: 770, y: 70, w: 728, h: 728 }, Q = { x: 0, y: 690, w: 720, h: 251 };
  const { sin, cos, PI, exp, max, min, abs, hypot, random, round } = Math, clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
  if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return null;
  let dead = false;

  // ---------- small WebGL helpers
  const VS = `#version 300 es
  in vec2 a; out vec2 uv; void main(){ uv = a*.5+.5; gl_Position = vec4(a,0.,1.); }`;
  const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o; uniform float t, dt;
  float h1(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ return .5*ns(p)+.27*ns(p*2.03+7.1)+.15*ns(p*4.1+3.7)+.08*ns(p*8.2+1.3); }
  float seg(vec2 p, vec2 a, vec2 b){ vec2 d=b-a; float l=dot(d,d); return length(p-a-d*(l>0.?clamp(dot(p-a,d)/l,0.,1.):0.)); }
  `;
  function program(fs, vs) {
    const p = gl.createProgram(); [[gl.VERTEX_SHADER, vs || VS], [gl.FRAGMENT_SHADER, vs ? fs : HEAD + fs]].forEach(([k, s]) => { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); });
    gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {}; for (let k = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); k < n; k++) { const i = gl.getActiveUniform(p, k), name = i.name.replace("[0]", ""); u[name] = [gl.getUniformLocation(p, i.name), i.type]; } return { p, u };
  }
  function use(pr, vals) {
    gl.useProgram(pr.p); let unit = 0;
    for (const k in vals) { const e = pr.u[k], v = vals[k]; if (!e) continue; if (e[1] === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(e[0], unit++); } else if (e[1] === gl.FLOAT) gl.uniform1f(e[0], v); else if (e[1] === gl.FLOAT_VEC2) gl.uniform2fv(e[0], v); else if (e[1] === gl.FLOAT_VEC3) gl.uniform3fv(e[0], v); else gl.uniform4fv(e[0], v); }
  }
  const quad = gl.createVertexArray(); gl.bindVertexArray(quad); { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); }
  function tex(w, h, fmt, type, internal, data, filter) { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR], [gl.TEXTURE_MAG_FILTER, filter || gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); if (data) gl.texImage2D(gl.TEXTURE_2D, 0, internal, fmt, type, data); else gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, fmt, type, null); return x; }
  function field(w, h) { const mk = () => { const x = tex(w, h, gl.RGBA, gl.HALF_FLOAT, gl.RGBA16F), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { x, f }; }; const F = { w, h, a: mk(), b: mk(), swap() { const c = F.a; F.a = F.b; F.b = c; } }; return F; }
  function pass(pr, F, vals) { use(pr, vals); gl.bindFramebuffer(gl.FRAMEBUFFER, F.b.f); gl.viewport(0, 0, F.w, F.h); gl.drawArrays(gl.TRIANGLES, 0, 3); F.swap(); }

  // ---------- pointer: a body with inertia ("hand") that follows the real cursor
  const hand = { x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, tx: 0, ty: 0, on: 0, seen: false, down: false, press: 0, still: 0, speed: 0, finger: false }, view = { s: 1, x: 0, y: 0, w: 1, h: 1 };
  function moveHand(dt) {
    hand.px = hand.x; hand.py = hand.y; const k = 1 - exp(-dt * 26); hand.x += (hand.tx - hand.x) * k; hand.y += (hand.ty - hand.y) * k;
    const q = 1 - exp(-dt * 18); hand.vx += ((hand.x - hand.px) / dt - hand.vx) * q; hand.vy += ((hand.y - hand.py) / dt - hand.vy) * q;
    hand.speed = hypot(hand.vx, hand.vy); hand.still = hand.speed > 12 ? 0 : hand.still + dt; hand.on += ((hand.seen ? 1 : 0) - hand.on) * min(1, dt * 5); hand.press += ((hand.down ? 1 : 0) - hand.press) * min(1, dt * 10);
  }

  // ---------- Smoke: incompressible flow with buoyancy, evening breeze, turbulence and the hand as a moving obstacle
  const Smoke = (() => {
    const N = 208, M = 640, vel = field(N, N), prs = field(N, N), crl = field(N, N), den = field(M, M), lab = field(256, 256), CYC = 2.2;
    const box = `const vec2 O=vec2(${S.x}.,${S.y}.), L=vec2(${S.w}.,${S.h}.); uniform sampler2D U,D,P,C; uniform vec4 hp, hv; /* hp: old and new hand, hv: velocity, radius, strength */`;
    const adv = program(box + `void main(){ vec2 v=texture(U,uv).xy; vec2 c=uv-dt*v/L; vec2 m=uv-.5*dt*v/L; v=texture(U,m).xy; c=uv-dt*v/L; o=vec4(texture(U,c).xy*exp(-dt*.16),0.,1.); }`);
    const curl = program(box + `void main(){ vec2 e=1./vec2(textureSize(U,0)); float c=(texture(U,uv+vec2(e.x,0)).y-texture(U,uv-vec2(e.x,0)).y-texture(U,uv+vec2(0,e.y)).x+texture(U,uv-vec2(0,e.y)).x)*.5; o=vec4(c,abs(c),0.,1.); }`);
    const force = program(box + `uniform vec2 K; uniform float wind;
      void main(){ vec2 p=O+uv*L, e=1./vec2(textureSize(U,0)); vec2 v=texture(U,uv).xy; vec4 d=texture(D,uv); float up=clamp((K.y-p.y)/420.,0.,1.);
        vec2 g=vec2(texture(C,uv+vec2(e.x,0)).y-texture(C,uv-vec2(e.x,0)).y,texture(C,uv+vec2(0,e.y)).y-texture(C,uv-vec2(0,e.y)).y); g/=length(g)+.02; float c=texture(C,uv).x;
        v+=dt*9.*vec2(g.y,-g.x)*c*.7;                                                      // keeps the small eddies alive
        v.y-=dt*(34.*min(d.x,1.2)+78.*d.y);                                              // warm smoke rises
        float a=t*.23, k=min(1.,d.x*2.+.08); vec2 q=p/74.+vec2(-.18*t,.62*t);              // slow turbulence of the air (curl of a noise field)
        vec2 w=vec2(fbm(q+vec2(0,.12))-fbm(q-vec2(0,.12)),-(fbm(q+vec2(.12,0))-fbm(q-vec2(.12,0))));
        vec2 q2=p/27.+vec2(.31*t,1.1*t); vec2 w2=vec2(ns(q2+vec2(0,.2))-ns(q2-vec2(0,.2)),-(ns(q2+vec2(.2,0))-ns(q2-vec2(.2,0))));
        v+=dt*k*(mix(330.,640.,smoothstep(0.,.7,up))*w+mix(30.,44.,up)*w2);
        v.x+=dt*.55*(wind*(.35+1.25*up)-v.x)*(.25+.75*k);                                // breeze, stronger higher up
        float j=exp(-dot((p-K-vec2(0,6))/vec2(11.,8.),(p-K-vec2(0,6))/vec2(11.,8.))); v=mix(v,vec2(7.*sin(t*1.7)+5.*sin(t*2.9),-52.-7.*sin(t*2.3)),j*min(1.,dt*9.));
        float r=seg(p,hp.xy,hp.zw)/hv.z, s=exp(-r*r)*hv.w; v=mix(v,hv.xy,min(.92,s));       // the hand carries the air along
        vec2 b=min(uv,1.-uv); v*=mix(.90,1.,smoothstep(0.,.05,min(b.x,b.y))); if(!(abs(v.x)+abs(v.y)<1e5)) v=vec2(0); o=vec4(clamp(v,-700.,700.),0.,1.); }`);
    const div = program(box + `uniform float puff; void main(){ vec2 e=1./vec2(textureSize(U,0)); float d=.5*(texture(U,uv+vec2(e.x,0)).x-texture(U,uv-vec2(e.x,0)).x+texture(U,uv+vec2(0,e.y)).y-texture(U,uv-vec2(0,e.y)).y);
        vec2 p=O+uv*L; float r=seg(p,hp.xy,hp.zw)/hv.z; d-=puff*exp(-r*r)*hv.w; o=vec4(texture(P,uv).x*.8,d,0.,1.); }`);   // "puff": air is pushed out from the path of the hand
    const jac = program(box + `void main(){ vec2 e=1./vec2(textureSize(P,0)); vec4 c=texture(P,uv); vec2 b=step(e,uv)*step(uv,1.-e); float s=texture(P,uv+vec2(e.x,0)).x+texture(P,uv-vec2(e.x,0)).x+texture(P,uv+vec2(0,e.y)).x+texture(P,uv-vec2(0,e.y)).x; o=vec4((s-c.y)*.25*b.x*b.y,c.y,0.,1.); }`);
    const grad = program(box + `void main(){ vec2 e=1./vec2(textureSize(P,0)); vec2 g=.5*vec2(texture(P,uv+vec2(e.x,0)).x-texture(P,uv-vec2(e.x,0)).x,texture(P,uv+vec2(0,e.y)).x-texture(P,uv-vec2(0,e.y)).x); o=vec4(texture(U,uv).xy-g,0.,1.); }`);
    // density (x), heat (y)
    const ink = program(box + `uniform vec2 K; uniform float cut;
      vec4 cub(vec2 c){ vec2 n=vec2(textureSize(D,0)), s=c*n, i=floor(s-.5)+.5, f=s-i; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2; vec2 a=(i-1.)/n, b=(i+w2/w12)/n, d=(i+2.)/n;
        vec4 r=texture(D,vec2(b.x,a.y))*w12.x*w0.y+texture(D,vec2(a.x,b.y))*w0.x*w12.y+texture(D,b)*w12.x*w12.y+texture(D,vec2(d.x,b.y))*w3.x*w12.y+texture(D,vec2(b.x,d.y))*w12.x*w3.y; float k=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; return r/k; }
      vec2 crlN(vec2 q){ const float e=.15; return vec2(ns(q+vec2(0,e))-ns(q-vec2(0,e)),-(ns(q+vec2(e,0))-ns(q-vec2(e,0))))/(2.*e); }
      void main(){ vec2 v=texture(U,uv).xy; v=texture(U,uv-.5*dt*v/L).xy; vec2 P0=O+uv*L; float h0=clamp((K.y-P0.y)/300.,0.,1.);
        v+=(1.-.45*h0)*(15.*crlN(P0/17.+vec2(.4*t,1.9*t))+10.*crlN(P0/8.5+vec2(-.7*t,3.1*t)))*smoothstep(-6.,40.,K.y-P0.y);                                      // small eddies below the size of the flow grid
        vec2 c=uv-dt*v/L, e=1./vec2(textureSize(D,0)); vec4 s=cub(c), a=texture(D,c+e*vec2(-2.2,-2.2)), b=texture(D,c+e*vec2(2.2,-2.2)), g=texture(D,c+e*vec2(-2.2,2.2)), h=texture(D,c+e*2.2); vec4 lo=min(min(a,b),min(g,h)), hi=max(max(a,b),max(g,h)); s=clamp(s,lo,hi);
        vec2 p=O+uv*L; float up=clamp((K.y-p.y)/470.,0.,1.); s=mix(s,(a+b+g+h)*.25,clamp(dt*(4.5+7.*up),0.,1.));                                               // slow spreading
        s.x*=exp(-dt*(.02+.50*up*up)); s.y*=exp(-dt*.30); float r=seg(p,hp.xy,hp.zw)/hv.z; s.x*=exp(-dt*cut*exp(-r*r));
        vec2 q=(p-K-vec2(0,9))/vec2(14.5,8.); float n=.35+1.5*ns(vec2(p.x/6.+2.*sin(t*.8),t*2.7))*ns(vec2(p.x/11.-t*.5,t*1.1+9.)); float src=exp(-dot(q,q)); s.x+=dt*src*n*5.6; s.y=max(s.y,src*.95); s.x=min(s.x,2.2); s.zw=vec2(0); vec2 z=min(uv,1.-uv); s*=smoothstep(0.,.03,min(z.x,z.y))*.02+.98; if(!(s.x+s.y<1e3)) s=vec4(0); o=s; }`);
    // where each bit of air was a moment ago; two layers start afresh in turn, so the fine texture follows the flow and never gets overstretched
    const back = program(box + `uniform vec2 keep; void main(){ vec2 v=texture(U,uv).xy; v=texture(U,uv-.5*dt*v/L).xy; vec4 w=texture(D,uv-dt*v/L); w-=dt*v.xyxy; o=w*keep.xxyy; if(!(abs(w.x)+abs(w.y)+abs(w.z)+abs(w.w)<4e3)) o=vec4(0); }`);
    const api = {
      lab, phase: t => { const a = t / CYC, b = a + .5, w = 1 - abs(2 * (a - Math.floor(a)) - 1); return [w * w * (3 - 2 * w), (Math.floor(a) % 64) * 13.7, (Math.floor(b) % 64) * 9.1 + 5]; },
      iter: 22, den, vel,
      step(t, dt, quiet) {
        const drag = hand.press, r = mix(25, 46, drag), pow = quiet ? 0 : hand.on * clamp(mix(hand.speed / 240, .45 + hand.speed / 260, drag), 0, 1) * mix(.62, .9, drag), rest = quiet ? 0 : hand.on * .16 * exp(-max(0, hand.still - 1.2));
        const V = { t, dt, K: KETTLE, wind: 15 + 9 * sin(t * .21) + 6 * sin(t * .083 + 1), hp: [hand.px, hand.py, hand.x, hand.y], hv: [clamp(hand.vx * .55, -520, 520), clamp(hand.vy * .55, -520, 520), r, max(pow, rest)], puff: clamp(hand.speed / 60, 0, 9) * mix(.8, 1.5, drag), cut: quiet ? 0 : drag * clamp(hand.speed / 160, 0, 3) + hand.on * clamp(hand.speed / 900, 0, .7) };
        pass(adv, vel, { ...V, U: vel.a.x }); pass(curl, crl, { ...V, U: vel.a.x }); pass(force, vel, { ...V, U: vel.a.x, D: den.a.x, C: crl.a.x }); pass(div, prs, { ...V, U: vel.a.x, P: prs.a.x }); for (let k = 0; k < api.iter; k++) pass(jac, prs, { P: prs.a.x }); pass(grad, vel, { U: vel.a.x, P: prs.a.x }); pass(ink, den, { ...V, U: vel.a.x, D: den.a.x }); const c = x => Math.floor(x / CYC), n = x => Math.floor(x / CYC + .5); pass(back, lab, { ...V, U: vel.a.x, D: lab.a.x, keep: [c(t) === c(t - dt) ? 1 : 0, n(t) === n(t - dt) ? 1 : 0] });
      }
    }; return api;
  })();

  // ---------- Water: u_tt = c² ∇²u - γ u_t on the still stream; far rows are squeezed by perspective
  const Water = (() => {
    const F = field(360, 126); let next = 5, acc = 0;
    const st = program(`uniform sampler2D A,M; uniform vec4 hp, drop; uniform float f; void main(){ vec2 e=1./vec2(textureSize(A,0)), p=vec2(${Q.x}.,${Q.y}.)+uv*vec2(${Q.w}.,${Q.h}.); vec4 c=texture(A,uv); float q=mix(.34,1.,uv.y); float lx=texture(A,uv+vec2(e.x,0)).x+texture(A,uv-vec2(e.x,0)).x-2.*c.x, ly=texture(A,uv+vec2(0,e.y)).x+texture(A,uv-vec2(0,e.y)).x-2.*c.x;
      float v=(c.y+.20*q*q*lx+.075*q*q*ly)*.985; vec2 s=vec2(1.,2.3)/(6.+9.*q); float r=seg(p*s,hp.xy*s,hp.zw*s); v-=f*exp(-r*r); r=length((p-drop.xy)*s*1.4); v-=drop.z*exp(-r*r); float w=smoothstep(.2,.8,texture(M,p/vec2(${W}.,${H}.)).g); o=vec4((c.x+v)*mix(.8,1.,w)*.9985,v*w,0.,1.); }`);
    return { F, step(t, dt, masks) { acc += min(dt, .05); while (acc > 1 / 60) { acc -= 1 / 60; let d = [0, 0, 0, 0]; if (t > next) { next = t + 7 + 11 * random(); d = [60 + 480 * random(), 745 + 150 * random(), .22, 0]; } pass(st, F, { A: F.a.x, M: masks, t, dt, hp: [hand.px, hand.py, hand.x, hand.y], f: hand.on * clamp(hand.speed / 9000, 0, .045) + hand.press * .012, drop: d }); } } };
  })();

  // ---------- Fireflies: each one wanders alone, blinks in its own rhythm, gets curious, follows, loses interest, or is frightened
  const Flies = (() => {
    const L = []; const add = z => { const x = view.x + random() * view.w, y = home(z); L.push({ x, y, z, hx: x, hy: y, vx: 0, vy: 0, a: random() * 2 * PI, da: 0, v: mix(9, 26, random()) * (.45 + z), ph: random(), T: mix(2.6, 6.2, random()), up: mix(.10, .2, random()), glow: 0, like: 0, bored: random() * 3, fear: 0, k: random() * 99, r: mix(16, 52, random()), side: random() < .5 ? -1 : 1, br: mix(.65, 1, random()) }); };
    const home = z => z < .3 ? mix(520, 680, random()) : random() < .22 ? mix(110, 420, random()) : mix(560, 900, random() ** .8);
    return {
      list: L, fill(n) { while (L.length < n) { const u = random(); add(u < .4 ? mix(.12, .3, random()) : u < .8 ? mix(.4, .7, random()) : mix(.8, 1.1, random())); } L.length = n; for (const f of L) if (f.hx < view.x || f.hx > view.x + view.w) f.hx = f.x = view.x + random() * view.w; },
      step(t, dt) {
        const scare = hand.finger ? 240 : 620, calm = hand.on * (hand.speed < scare * .84 ? 1 : 0);                       // a finger is slower than a mouse
        for (const f of L) {
          f.da += (-1.6 * f.da + 3.4 * (random() - .5) / Math.sqrt(dt)) * dt; f.a += f.da * dt + .25 * sin(.37 * t + f.k) * dt; const burst = .65 + .55 * sin(.5 * t + f.k) * sin(.23 * t + 2 * f.k);
          let wx = cos(f.a) * f.v * burst, wy = sin(f.a) * f.v * .62 * burst + 3 * sin(1.7 * t + f.k), rate = 1.5; const hx = f.hx - f.x, hy = f.hy - f.y, hd = hypot(hx, hy) + 1, far = clamp((hd - 130) / 260, 0, 1); wx += hx / hd * 16 * far; wy += hy / hd * 16 * far;
          const dx = hand.x - f.x, dy = hand.y - f.y, d = hypot(dx, dy) + .1, reach = 130 + 130 * f.z;
          if (f.fear > 0) f.fear -= dt; else if (hand.speed > scare && d < (hand.finger ? 200 : 165) && hand.on > .4) { const c = random() * 1.4 - .7, s = mix(150, 330, random()) * (1 - d / 330) * (.5 + .6 * f.z), ux = -dx / d, uy = -dy / d; f.vx += (ux * cos(c) - uy * sin(c)) * s + hand.vx * .10; f.vy += (ux * sin(c) + uy * cos(c)) * s + hand.vy * .10; f.fear = mix(.9, 2.1, random()); f.like = 0; f.bored = f.fear + mix(.5, 3, random()); f.ph = .02; f.a = Math.atan2(f.vy, f.vx); }
          if (f.bored > 0) f.bored -= dt; else if (f.like <= 0 && calm && d < reach && random() < dt * 2.2) f.like = mix(4, 12, random());
          if (f.like > 0) { f.like -= dt; if (d > reach * 2.1 || f.like <= 0) { f.like = 0; f.bored = mix(4, 11, random()); f.hx = clamp(f.x + mix(-160, 160, random()), view.x + 20, view.x + view.w - 20); }
            const g = min(1, f.like / 1.2) * hand.on, a = f.k + t * f.side * mix(.5, 1.1, f.br) + sin(.8 * t + f.k), gx = hand.x + f.r * cos(a) - f.x, gy = hand.y + f.r * .7 * sin(a) - 6 - f.y, gd = hypot(gx, gy) + 1, sp = min(gd * 1.5, 70 + 90 * f.z); wx = mix(wx, gx / gd * sp + .45 * wx, g); wy = mix(wy, gy / gd * sp + .45 * wy, g); rate = 2.4; }
          if (f.fear > 0) rate = .9; const k = 1 - exp(-dt * rate); f.vx += (wx - f.vx) * k; f.vy += (wy - f.vy) * k; f.x += f.vx * dt; f.y += f.vy * dt; if (f.y > H - 12) f.vy -= 60 * dt; if (f.y < 40) f.vy += 40 * dt; const lo = view.x - 34, hi = view.x + view.w + 34; if (f.x < lo) { f.x = hi - 2; f.hx = hi - 80 - 200 * random(); } if (f.x > hi) { f.x = lo + 2; f.hx = lo + 80 + 200 * random(); }
          f.ph += dt / f.T; if (f.ph > 1) { f.ph -= 1; f.T = mix(2.4, 6.4, random()); f.up = mix(.09, .2, random()); if (random() < .12) f.ph = -.5; }
          const p = f.ph, on = p < 0 ? 0 : p < f.up ? .5 - .5 * cos(PI * p / f.up) : exp(-(p - f.up) * f.T * 1.05); f.glow = f.br * (.11 + .89 * on);
        }
      }
    };
  })();

  // ---------- Embers and shooting star
  const Embers = (() => { const L = []; let next = 1.5; return { list: L, step(t, dt) { if (t > next) { next = t + mix(.7, 4.2, random()); for (let k = random() < .25 ? 3 : 1; k--;) L.push({ x: FIRE[0] + mix(-22, 24, random()), y: FIRE[1] - 4, vx: mix(-9, 9, random()), vy: -mix(28, 58, random()), age: 0, life: mix(1.1, 2.7, random()), k: random() * 99, s: mix(.7, 1.25, random()) }); } for (const e of L) { e.age += dt; e.vx += (12 * sin(3.1 * t + e.k) + 9 * sin(5.3 * t + 2 * e.k) - .5 * e.vx + 4) * dt; e.vy += (-e.vy * .35 - 3) * dt; const d = hypot(hand.x - e.x, hand.y - e.y); if (d < 40) { const g = (1 - d / 40) * hand.on * min(1, dt * 9); e.vx += (hand.vx * .3 - e.vx) * g; e.vy += (hand.vy * .3 - e.vy) * g; } e.x += e.vx * dt; e.y += e.vy * dt; } for (let k = L.length; k--;) if (L[k].age > L[k].life) L.splice(k, 1); } }; })();
  const Meteor = (() => { let next = 14 + 12 * random(), m = null; return { get now() { return m; }, set now(v) { next = v; }, step(t) { if (!m && t > next) { const dir = random() < .5 ? 1 : -1, a = mix(.30, .62, random()); m = { t, x: mix(.2, .62, random()) * W, y: mix(20, 170, random()), ux: dir * cos(a), uy: sin(a), v: mix(520, 760, random()), life: mix(.8, 1.25, random()), b: mix(.55, 1, random()) }; } if (m && t - m.t > m.life + .5) { m = null; next = t + 28 + 45 * random(); } } }; })();

  // ---------- Picture and compositing
  const VIEW = `uniform vec4 V; uniform vec2 par;                                      /* V: left, top, width, height of the visible part of the picture */
    uniform sampler2D plate, stars, m1, m2; const vec2 WH=vec2(${W}.,${H}.);`;
  const scene = program(VIEW + `
    uniform sampler2D smoke, water, lab; uniform vec3 phs; uniform vec4 met, metb; uniform float fl, lamp, wake;
    vec3 pic(vec2 p){ vec2 s=p, i=floor(s-.5)+.5, f=s-i; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2; vec2 a=(i-1.)/WH, b=(i+w2/w12)/WH, d=(i+2.)/WH;
      vec3 r=texture(plate,vec2(b.x,a.y)).rgb*w12.x*w0.y+texture(plate,vec2(a.x,b.y)).rgb*w0.x*w12.y+texture(plate,b).rgb*w12.x*w12.y+texture(plate,vec2(d.x,b.y)).rgb*w3.x*w12.y+texture(plate,vec2(b.x,d.y)).rgb*w12.x*w3.y; return max(r/(w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y),0.); }
    float dens(vec2 p){ vec2 q=(p-vec2(${S.x}.,${S.y}.))/vec2(${S.w}.,${S.h}.), b=smoothstep(0.,.05,min(q,1.-q)); return texture(smoke,q).x*b.x*b.y; }
    float billow(vec2 q){ q+=.7*vec2(ns(q*.8+3.),ns(q*.8+17.))-.35; return .60*ns(q)+.29*ns(q*2.07+5.)+.11*ns(q*4.1+9.); }
    float flame(vec2 p){ vec2 q=(p-vec2(${FIRE[0]}.,772.)); float h=-q.y/30.; if(h<-.2||h>1.3) return 0.; float x=q.x/24.; float n=fbm(vec2(q.x/8.5+.6*sin(t*1.3),q.y/13.+t*2.6)), n2=ns(vec2(q.x/5.+4.,q.y/9.+t*4.1)); x+=(n-.5)*.9*h; float body=1.-x*x-h*(1.15-.35*sin(q.x*.33+t*.7)); return smoothstep(.0,.75,body-1.0*(1.-n)+.30*n2)*smoothstep(-.2,.12,h); }
    void main(){
      vec2 s=V.xy+vec2(uv.x,1.-uv.y)*V.zw, p=s; float z=texture(m2,s/WH).r; p=s+par*(z-.6); vec4 a=texture(m1,p/WH), b=texture(m2,p/WH);       // a: sky, water, sway, star phase   b: depth, warm light, in front of smoke
      // leaves and grass
      float gust=.35+.65*ns(vec2(t*.17,3.)); vec2 lw=vec2(sin(t*.9+p.x*.021+p.y*.013)+.6*sin(t*2.1+p.x*.055-p.y*.04),.6*sin(t*1.2+p.x*.031)+.3*sin(t*2.7+p.y*.06)); p+=a.b*gust*lw*1.25;
      // water
      vec3 c; float sp=0.; if(a.g>.02){ vec2 q=(p-vec2(${Q.x}.,${Q.y}.))/vec2(${Q.w}.,${Q.h}.), e=1./vec2(360.,126.); float per=mix(.35,1.,q.y); vec2 g=vec2(texture(water,q+vec2(e.x,0)).x-texture(water,q-vec2(e.x,0)).x,texture(water,q+vec2(0,e.y)).x-texture(water,q-vec2(0,e.y)).x);
        float r1=ns(vec2(p.x/46./per+.10*t,p.y/3.6/per-.42*t))-.5, r2=ns(vec2(p.x/19./per-.16*t,p.y/2.1/per+.55*t))-.5; vec2 d=vec2(1.9*r1+1.1*r2,.9*r2)*per+g*vec2(26.,30.); d=clamp(d,-15.,15.)*a.g; float ok=texture(m1,(p+d)/WH).g; p+=d*smoothstep(.3,.9,ok); sp=(g.y*1.6+g.x*.7)*a.g; sp=sp/(1.+2.2*abs(sp)); }
      // fire: hot air moves the flame, not the kettle
      vec2 fq=p-vec2(${FIRE[0]}.,762.); float hot=exp(-dot(fq/vec2(26.,12.),fq/vec2(26.,12.)))*(1.-b.b); p+=hot*vec2(ns(vec2(p.x/7.,p.y/9.+t*3.4))-.5,ns(vec2(p.x/6.+5.,p.y/8.+t*4.))-.5)*vec2(4.2,5.);
      c=pic(p); c+=max(sp,0.)*vec3(.10,.13,.19)+min(sp,0.)*vec3(.03,.04,.06);
      // stars
      float ph=a.a*255./256.; if(a.r>.02){ vec3 st=texture(stars,p/WH).rgb; float slow=sin(t*(.5+1.5*fract(ph*7.3))+ph*91.), fast=sin(t*(3.+4.*fract(ph*13.7))+ph*47.); float deep=fract(ph*5.1); float tw=1.+(.16+.34*deep*deep)*slow*(.55+.45*fast); c+=st*a.r*max(tw,.15);
        if(metb.x>0.){ vec2 h=met.xy, u=met.zw; float l=dot(h-s,u), k=length(s-h+u*l); float tail=smoothstep(metb.y,0.,l)*step(0.,l); c+=a.r*metb.x*(tail*tail*exp(-k*k/1.1)*.75+exp(-dot(s-h,s-h)/3.2)*.8)*vec3(.80,.90,1.); } }
      // breathing warm light
      float wd=exp(-pow(length((p-vec2(${FIRE[0]}.,755.))*vec2(1.,1.25))/165.,2.)); c*=1.+(fl-1.)*wd*b.g*1.0+(lamp-1.)*b.g*(1.-wd)*smoothstep(1180.,1300.,p.x);
      vec2 kq=(p-vec2(${FIRE[0]}.,752.))*vec2(1.,1.5); c+=vec3(1.,.42,.10)*.045*(fl-.75)*exp(-dot(kq,kq)/9000.)*(1.-.6*b.b);
      float F=flame(p)*(1.-b.b); c+=F*mix(vec3(.85,.26,.04),vec3(1.,.72,.30),F*F)*.62*fl;
      // haze over the fields
      float hz=exp(-pow((p.y-600.)/62.,2.))*(1.-smoothstep(.10,.42,b.r)); c+=hz*vec3(.020,.030,.042)*(.35+1.1*fbm(vec2(p.x/260.-.022*t,p.y/60.+.01*t)));
      // smoke
      float d=dens(s), bl=0.; for(int k=0;k<8;k++){ float a0=.7854*float(k); bl+=dens(s+vec2(cos(a0),sin(a0))*(k%2==0?5.:9.)); } d=mix(d,bl*.125,.35);
      if(d>.004){ float hh=clamp((690.-s.y)/420.,0.,1.); vec4 w=texture(lab,(s-vec2(${S.x}.,${S.y}.))/vec2(${S.w}.,${S.h}.)); float k1=mix(24.,46.,hh), bb=mix(billow((s+w.zw)/k1+phs.z),billow((s+w.xy)/k1+phs.y),phs.x); bb=smoothstep(.12,.88,bb);
        d=max(0.,d*mix(.46,1.75,bb)-(1.-bb)*.03); }
      if(d>.002){ float e=1.7; vec2 g=vec2(dens(s+vec2(e,0))-dens(s-vec2(e,0)),dens(s+vec2(0,e))-dens(s-vec2(0,e))); float up=clamp((690.-s.y)/460.,0.,1.); float al=1.-exp(-d*mix(1.55,1.45,up)); al*=wake; al*=1.-texture(m2,s/WH).b*mix(1.,.0,0.); float fire=exp(-max(0.,700.-s.y)/62.); float lit=clamp(1.+dot(g,vec2(.45,1.1))*1.6,.62,1.5);
        vec3 sc=mix(vec3(.335,.335,.425),vec3(.27,.29,.385),up)*lit; sc+=vec3(.26,.12,.04)*fire*fl*.5; c=mix(c,sc,min(al*.84,.86)); }
      c+=(h1(gl_FragCoord.xy+fract(t)*61.)+h1(gl_FragCoord.yx+fract(t*1.3)*37.)-1.)/255.*1.1; o=vec4(c,1.); }`);
  const PVS = `#version 300 es
    in vec2 a; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; uniform vec4 V; out vec2 q; out vec2 ip; out vec4 k; /* i0: x,y,size,brightness  i1: depth, kind, angle, stretch */
    void main(){ q=a; k=vec4(i0.w,i1.xy,i1.w); float c=cos(i1.z), s=sin(i1.z); ip=i0.xy+a*i0.z; vec2 u=(ip-V.xy)/V.zw; gl_Position=vec4(u.x*2.-1.,1.-u.y*2.,0.,1.); q=vec2(c*a.x+s*a.y,-s*a.x+c*a.y); }`;
  const point = program(`#version 300 es
    precision highp float; precision highp sampler2D; in vec2 q; in vec2 ip; in vec4 k; out vec4 o; uniform sampler2D plate,m1,m2; uniform float t; const vec2 WH=vec2(${W}.,${H}.);
    void main(){ float r=length(q); if(r>1.) discard; vec2 w=ip/WH; float z=texture(m2,w).r, vis=1.; vec3 c; float e=(1.-r)*(1.-r);
      if(k.z<.5){ vis=1.-smoothstep(k.y+.06,k.y+.22,z)*step(k.y,.75)*.92; float core=exp(-dot(q*vec2(9.,15.),q*vec2(9.,15.))*k.w), halo=exp(-r*r*26.)*.42+exp(-r*r*7.)*.10*e; vec3 lit=texture(plate,w).rgb*3.2*exp(-r*r*5.)*e; c=(core*vec3(1.,1.,.52)*1.5+halo*vec3(.80,.88,.07)*1.25+lit*vec3(.9,1.,.30))*k.x; }
      else if(k.z<1.5){ float m=texture(m1,w).g; float wob=q.x+.05*sin(ip.y*1.1+t*3.); float line=exp(-wob*wob*420.)*exp(-q.y*q.y*5.)*(.45+.55*sin(ip.y*1.55-t*2.2+3.*sin(ip.y*.3+t))); c=vec3(.70,.85,.22)*max(line,0.)*k.x*m*.62; }
      else { c=(exp(-r*r*30.)*vec3(1.,.72,.36)*1.2+exp(-r*r*6.)*e*vec3(1.,.34,.07)*.35)*k.x; vis=1.-.9*texture(m2,w).b; }
      o=vec4(c*vis,1.); }`, PVS);
  const pts = new Float32Array(8 * 160), pbuf = gl.createBuffer(), pva = gl.createVertexArray(); gl.bindVertexArray(pva);
  { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferData(gl.ARRAY_BUFFER, pts.byteLength, gl.DYNAMIC_DRAW); for (const k of [1, 2]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, (k - 1) * 16); gl.vertexAttribDivisor(k, 1); } }
  gl.bindVertexArray(quad);

  // ---------- time, size, quality
  let t = 0, last = 0, raf = 0, T = null, quality = (opt && opt.quality) || 1, slow = 0, frames = 0, par = [0, 0], parV = [0, 0], fps = 60; const PARALLAX = [9, 5];
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, d = min(devicePixelRatio || 1, 2) * quality, k = min(1, 2300 / (w * d)), cw = max(2, round(w * d * k)), ch = max(2, round(h * d * k)); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    Object.assign(view, window.VillageNight.place(w, h));
    Flies.fill(round(clamp(view.w * view.h / (W * H) * 34, 14, 34) * (quality < .7 ? .75 : 1)));
  }
  function update(dt) {
    t += dt; moveHand(dt); Smoke.step(t, dt); Water.step(t, dt, T.m1); Flies.step(t, dt); Embers.step(t, dt); Meteor.step(t);
    const gx = hand.on * clamp((hand.x - view.x) / view.w - .5, -.5, .5) * 2 * PARALLAX[0], gy = hand.on * clamp((hand.y - view.y) / view.h - .5, -.5, .5) * 2 * PARALLAX[1]; for (const [k, g] of [[0, gx], [1, gy]]) { parV[k] += ((g - par[k]) * 5 - parV[k] * 4.4) * dt; par[k] += parV[k] * dt; }
  }
  const fl = () => 1 + .10 * sin(t * 7.3 + 2 * sin(t * 1.9)) + .07 * sin(t * 12.7 + 1.3) * sin(t * 2.3) + .06 * sin(t * 3.1);
  function draw() {
    const V = [view.x, view.y, view.w, view.h], F = fl(), m = Meteor.now; let met = [0, 0, 1, 0], metb = [0, 1, 0, 0]; if (m) { const a = t - m.t, l = min(a, m.life + .12) * m.v; met = [m.x + m.ux * l, m.y + m.uy * l, m.ux, m.uy]; metb = [m.b * min(1, a * 6) * clamp((m.life + .35 - a) / .55, 0, 1), min(l + 1, 170), 0, 0]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.bindVertexArray(quad); use(scene, { t, V, par, plate: T.plate, stars: T.stars, m1: T.m1, m2: T.m2, smoke: Smoke.den.a.x, lab: Smoke.lab.a.x, phs: Smoke.phase(t), water: Water.F.a.x, met, metb, fl: F, lamp: 1 + .022 * sin(t * 2.1) + .016 * sin(t * 5.3 + 1), wake: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    let n = 0; const put = (...v) => { if (n < 160) pts.set(v, 8 * n++); };
    for (const f of Flies.list) { const px = f.x - par[0] * (f.z - .6), py = f.y - par[1] * (f.z - .6), size = 13 + 31 * f.z, a = Math.atan2(f.vy, f.vx); put(px, py, size, f.glow * mix(.62, 1, min(1, f.z)), f.z, 0, a, 1); const g = 700 + 190 * clamp((f.z - .15) / .9, 0, 1), y = 2 * g - f.y; if (f.x < 720 && f.y < g && y > 700 && f.y > 480) put(px, y, 14 + 16 * f.z, f.glow, f.z, 1, 0, 1); }
    for (const e of Embers.list) { const q = e.age / e.life; put(e.x, e.y, 6.5 * e.s, min(1, e.age * 9) * (1 - q) ** 1.3 * (.75 + .25 * sin(t * 21 + e.k)), .6, 2, 0, 1); }
    gl.bindVertexArray(pva); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pts, 0, 8 * n); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(point, { V, t, plate: T.plate, m1: T.m1, m2: T.m2 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND); gl.bindVertexArray(quad);
  }
  function loop(now) {
    if (dead) return; raf = requestAnimationFrame(loop); const real = (now - last) / 1000; last = now; if (real > .5) return; const dt = clamp(real, .004, .034); update(dt); draw();
    frames++; fps += (1 / max(real, .001) - fps) * .03; if (frames > 90 && frames % 60 === 0) { if (fps < 42) { if (++slow > 1 && quality > .5) { quality *= .8; slow = 0; Smoke.iter = max(12, Smoke.iter - 4); resize(); } } else slow = 0; }
  }

  // ---------- events
  const at = e => { const r = canvas.getBoundingClientRect(); return [view.x + (e.clientX - r.left) / view.s, view.y + (e.clientY - r.top) / view.s]; };
  const enter = e => { [hand.tx, hand.ty] = at(e); if (!hand.seen) { hand.x = hand.px = hand.tx; hand.y = hand.py = hand.ty; hand.vx = hand.vy = 0; } hand.seen = true; }, down = e => { enter(e); hand.down = true; }, up = e => { hand.down = false; if (e.pointerType !== "mouse") hand.seen = false; }, leave = () => { hand.seen = hand.down = false; };
  /* fingers: the browser cancels pointer events as soon as a finger scrolls the page, but touch events go on, so the smoke and the fireflies follow one finger even while scrolling */
  let lift = 0; const mouse = f => e => { if (e.pointerType !== "touch") { hand.finger = false; f(e); } }, touch = e => { clearTimeout(lift); const f = e.touches[0]; if (!f) return; hand.finger = true; if (e.type === "touchstart" && e.touches.length === 1) { hand.seen = false; hand.on = max(hand.on, .75); } down(f); }, off = e => { if (e.touches.length) return; hand.down = false; clearTimeout(lift); lift = setTimeout(leave, 350); };
  const on = [[window, "pointermove", mouse(enter)], [window, "pointerdown", mouse(down)], [window, "pointerup", mouse(up)], [window, "pointercancel", mouse(up)], [window, "touchstart", touch], [window, "touchmove", touch], [window, "touchend", off], [window, "touchcancel", off], [document.documentElement, "pointerleave", leave], [window, "blur", leave], [window, "resize", resize]]; on.forEach(([o, n, f]) => o.addEventListener(n, f, { passive: true }));
  const lost = e => { e.preventDefault(); cancelAnimationFrame(raf); dead = true; canvas.style.opacity = 0; }; canvas.addEventListener("webglcontextlost", lost);

  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  Promise.all([IMG.plate, IMG.stars, IMG.m1, IMG.m1a, IMG.m2].map(load)).then(([plate, stars, m1, m1a, m2]) => {
    if (dead) return; const T0 = i => tex(0, 0, gl.RGBA, gl.UNSIGNED_BYTE, gl.RGBA, i); T = { plate: T0(plate), stars: T0(stars), m2: T0(m2) };
    { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(m1, 0, 0); const a = g.getImageData(0, 0, W, H).data; g.drawImage(m1a, 0, 0); const b = g.getImageData(0, 0, W, H).data, d = new Uint8Array(a); for (let k = 0; k < d.length; k += 4) d[k + 3] = b[k]; T.m1 = tex(W, H, gl.RGBA, gl.UNSIGNED_BYTE, gl.RGBA); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); }
    resize(); t = 40 * random(); const warm = () => { for (let k = 0; k < 60; k++) { t += 1 / 40; Smoke.step(t, 1 / 40, true); } }; let k = 0;                    // the smoke has been rising for a while before the first picture
    const pre = () => { if (dead) return; warm(); if (++k < 9) return void setTimeout(pre, 0); Meteor.now = t + 14 + 12 * random(); draw(); canvas.style.opacity = 1; last = performance.now(); if (opt && opt.ready) opt.ready(api); if (!(opt && opt.manual)) raf = requestAnimationFrame(loop); }; pre();
  }).catch(() => { dead = true; });

  const api = { hand, view, Flies, Embers, Meteor, Smoke, update, draw, get fps() { return fps; }, get quality() { return quality; }, get t() { return t; }, gl, stop() { dead = true; cancelAnimationFrame(raf); on.forEach(([o, n, f]) => o.removeEventListener(n, f)); canvas.removeEventListener("webglcontextlost", lost); } };
  return api;
};
/* which part of the picture is visible: always filled, never stretched, and the fire and the man stay in view on narrow screens */
window.VillageNight.place = (w, h) => { const W = 1672, H = 941, O = 1.012, s = Math.max(w / W, h / H) * O, vw = w / s, vh = h / s, mx = (W - W / O) / 2, my = (H - H / O) / 2, c = (x, a, b) => Math.max(a, Math.min(b, x)); return { s, w: vw, h: vh, x: c(1120 - vw / 2, mx, W - mx - vw), y: c(560 - vh / 2, my, H - my - vh) }; };

/* Puts the scene behind the page: first the still picture, then the living one fades in over it.
   With "reduce motion" or without WebGL the still picture stays. */
{
  const dir = document.currentScript.dataset.images, root = document.documentElement, home = () => !!document.querySelector(".hero-home"), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const IMG = window.NIGHT_IMAGES || {}; for (const n of ["original", "plate", "stars", "m1", "m1a", "m2"]) IMG[n] = IMG[n] || dir + n + ".webp";
  const box = document.createElement("div"), img = new Image(), canvas = document.createElement("canvas"), veil = document.createElement("div");
  box.id = "night"; veil.id = "night-veil"; box.setAttribute("aria-hidden", "true"); img.alt = ""; img.src = IMG.original; box.append(img, canvas, veil); document.body.prepend(box);
  const calm = matchMedia("(prefers-reduced-motion: reduce)"); let api = null;

  const fit = () => { const v = VillageNight.place(box.clientWidth, box.clientHeight); Object.assign(img.style, { width: 1672 * v.s + "px", left: -v.x * v.s + "px", top: -v.y * v.s + "px" }); };
  const dim = () => root.style.setProperty("--dim", home() ? clamp(scrollY / (innerHeight * .7), 0, 1).toFixed(3) : 1);      // darker while reading
  fit(); dim(); addEventListener("resize", fit); addEventListener("scroll", dim, { passive: true });
  const start = () => { if (api) { api.stop(); api = null; canvas.style.opacity = 0; } if (!calm.matches) try { api = VillageNight(canvas, IMG, { quality: home() ? 1 : .7, manual: window.__manual }); } catch (e) { console.error(e); } if ("__manual" in window) window.__vn = api; };
  start(); calm.addEventListener("change", start); window.nightPage = () => { fit(); dim(); };
}
