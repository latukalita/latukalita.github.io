/* Two small living figures of the site, both plain WebGL2.
   1. .waves   - a glowing landscape drawn by lines of equal height. Slow hills plus a real field phi on a grid,
                 phi_tt = c^2 lap(phi) - m^2 phi - g phi_t + source,  and the source is the cursor: at rest it lifts a peak, moving it sends ripples.
   2. .bloch   - the notes are states on the surface of a Bloch sphere. The state vector s is called to one note after the other,
                 ds/dt = w (n x s) + g (n - (n.s) s),  so it precesses around the direction n of the note and relaxes into it; the note it points at lights up.
                 Pointing at a title calls the vector at once; over the sphere it follows the hand. The place of a note on the sphere comes from the place of its title.
   Both stop when out of sight. With "reduce motion" they are still pictures; without WebGL the waves are left out and the sphere is a plain circle. */
{
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), { sin, cos, PI, min, max, hypot, exp, random } = Math, clamp = (x, a, b) => max(a, min(b, x));
  const FULL = `#version 300 es
  out vec2 uv; void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D;
  `;
  function context(cv) {
    const gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false }); if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return null;
    gl.bindVertexArray(gl.createVertexArray());
    const prog = (vs, fs) => { const P = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(P, h); } gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(P)); const u = {}; return { P, u: n => n in u ? u[n] : u[n] = gl.getUniformLocation(P, n) }; };
    const target = (w, h) => { const tex = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { tex, fb, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); } }; };
    const into = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : cv.width, t ? t.h : cv.height); }, read = (p, name, t, n) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(p.u(name), n); };
    return { gl, prog, target, into, read };
  }
  /* runs draw(dt) while the figure can be seen; lowers the resolution if the machine is slow */
  function live(el, gl, draw, resize) {
    let seen = false, run = false, last = 0, slow = 0; const st = { res: 1, get run() { return run; } };
    const frame = now => { if (!el.isConnected) { run = false; look.disconnect(); watch.disconnect(); gl.getExtension("WEBGL_lose_context")?.loseContext(); return; } if (!seen || calm.matches) { run = false; return; } requestAnimationFrame(frame); const raw = (now - last) / 1000 || 0; last = now;
      if (raw > .021 && raw < .3) { if (++slow > 50 && st.res > .5) { st.res *= .8; slow = 0; resize(st.res); } } else slow = max(0, slow - .5); draw(clamp(raw, .001, .04)); };
    const wake = () => { if (calm.matches) draw(0); else if (seen && !run) { run = true; last = performance.now(); requestAnimationFrame(frame); } };
    const look = new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; if (seen) wake(); }, { rootMargin: "40px" }), watch = new ResizeObserver(() => { resize(st.res); if (!run) draw(0); });
    resize(1); look.observe(el); watch.observe(el); calm.addEventListener("change", wake); return st;
  }

  /* ---------- 1. waves ---------- */
  const NX = 192, NZ = 128, WX = 8.4, WZ = 5.6;                       // grid of the field and size of the floor it covers: x from -WX/2 to WX/2, z from 0 (far) to WZ (near)
  const LAND = `
  uniform sampler2D field; uniform float time; uniform mat4 cam; const vec2 FLOOR = vec2(${WX}, ${WZ});
  float hill(vec2 p, vec2 c, float s){ p -= c; return exp(-dot(p, p) / (2. * s * s)); }
  float phi(vec2 p){ return texture(field, p / FLOOR + vec2(.5, 0.)).r; }
  float land(vec2 p){ float t = time * .2618;                                                       // the hills repeat after 24 s
    float h = 1.18 * (.90 + .10 * sin(t)) * hill(p, vec2(-.02 + .12 * sin(t), 2.30), .40) + .80 * (.84 + .16 * sin(t + 2.1)) * hill(p, vec2(-1.12 + .10 * cos(t), 1.70), .34)
      + .86 * (.84 + .16 * sin(t + 4.)) * hill(p, vec2(1.10 + .10 * sin(t + 1.), 2.85), .40) + .30 * (.8 + .2 * cos(2. * t)) * hill(p, vec2(-.16 + .08 * sin(t), 3.75), .27);
    float calmer = mix(1., .62, smoothstep(2.6, 3.5, p.y));                                          // gentler in front: few and broad bands
    h += calmer * (.052 * sin(1.9 * p.x + 1.3 * p.y + t) + .045 * sin(-1.4 * p.x + 2.6 * p.y - 2. * t) + .035 * sin(3.4 * p.x + .7 * p.y + 3. * t) + .03 * cos(2.3 * p.x - 3.1 * p.y + t));
    return h + phi(p); }
  `;
  function waves(fig) {
    const cv = fig.querySelector("canvas"), G = context(cv); if (!G) return; const { gl, prog, target, into, read } = G; fig.hidden = false;
    const step = prog(FULL, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D old; uniform vec3 src; uniform float dt; const vec2 N = vec2(${NX}., ${NZ}.);
      void main(){ vec2 e = 1. / N; vec4 c = texture(old, uv); float l = texture(old, uv + vec2(e.x, 0.)).r + texture(old, uv - vec2(e.x, 0.)).r + texture(old, uv + vec2(0., e.y)).r + texture(old, uv - vec2(0., e.y)).r - 4. * c.r;
        vec2 p = (uv - vec2(.5, 0.)) * vec2(${WX}, ${WZ}), d = p - src.xy, b = min(uv, 1. - uv) * N; float edge = smoothstep(16., 0., min(b.x, b.y));
        float v = c.g + dt * (${(1.5 * 1.5 / (WX / NX) ** 2).toFixed(1)} * l - 2.6 * c.r - (.95 + 9. * edge) * c.g + src.z * exp(-dot(d, d) / .075)); o = vec4(c.r + dt * v, v, 0., 1.); }`);
    const sheet = prog(HEAD + LAND + `out vec2 q; out float dep; const int A = 210, B = 150;
      void main(){ int c = gl_VertexID / 6, k = gl_VertexID % 6; ivec2 g = ivec2(c % A, c / A) + ivec2(k == 1 || k == 2 || k == 4 ? 1 : 0, k == 2 || k == 4 || k == 5 ? 1 : 0);           // rows from far to near, so near waves cover far ones
        q = (vec2(g) / vec2(A, B) - vec2(.5, 0.)) * FLOOR; gl_Position = cam * vec4(q.x, land(q), q.y, 1.); dep = gl_Position.w; }`,
      HEAD + LAND + `in vec2 q; in float dep; out vec4 o; uniform vec3 eye;
      void main(){ float h = land(q), e = .012; vec2 g = vec2(land(q + vec2(e, 0.)) - h, land(q + vec2(0., e)) - h) / e; vec3 n = normalize(vec3(-g.x, 1., -g.y)), v = normalize(eye - vec3(q.x, h, q.y));
        float K = h * 36., w = fwidth(K), blur = .03, duty = mix(.16, .15, smoothstep(3., 4.2, q.y)), d = abs(fract(K) - .5), line = 1. - smoothstep(duty - w - blur, duty + w + blur, d); line = mix(line, 2. * duty, smoothstep(.45, 1.1, w));
        float far = smoothstep(1.9, .2, q.y), near = smoothstep(3.0, 4.1, q.y), up = smoothstep(.20, .55, h), crest = smoothstep(.62, 1.22, h), g1 = 1. - abs(dot(n, v)), rim = pow(smoothstep(.42, .96, g1), 1.5), ridge = smoothstep(.03, .24, h);
        // the hills are dark shells: faint blue lines on the side one looks at, bright pink where the surface turns away
        vec3 face = mix(vec3(.05, .30, .78), vec3(.24, .30, .74), up), lit = mix(vec3(1., .46, .68), vec3(1., .88, .93), crest * .9), floor_ = mix(vec3(.20, .52, 1.), vec3(.94, .62, .92), smoothstep(1.6, 3.4, q.y));
        float k = clamp(rim * 1.55 + crest * .50, 0., 1.); vec3 hillc = mix(face * .17, lit * 1.30, k), col = mix(floor_ * (.07 + .62 * near * ridge + .26 * ridge + .30 * far), hillc, up);
        vec3 ember = vec3(1., .12, .38) * pow(g1, 5.) * up * .60, water = mix(vec3(.003, .012, .034), vec3(.006, .085, .190), clamp(near * .8 + far, 0., 1.) * (1. - .6 * ridge)) * (1. - .85 * up);
        float fade = smoothstep(.0, .5, q.y) * smoothstep(${(WX / 2).toFixed(1)}, ${(WX / 2 - .9).toFixed(1)}, abs(q.x)), a = clamp(mix(.84, .70, up) + .45 * line * k, 0., .95) * fade; o = vec4((col * line + ember + water) * fade, a); }`);
    const focus = prog(HEAD + LAND + `out float dep; const int A = 210, B = 150; void main(){ int c = gl_VertexID / 6, k = gl_VertexID % 6; ivec2 g = ivec2(c % A, c / A) + ivec2(k == 1 || k == 2 || k == 4 ? 1 : 0, k == 2 || k == 4 || k == 5 ? 1 : 0); vec2 q = (vec2(g) / vec2(A, B) - vec2(.5, 0.)) * FLOOR; gl_Position = cam * vec4(q.x, land(q), q.y, 1.); dep = gl_Position.w; }`,
      HEAD + `in float dep; out vec4 o; void main(){ float c = (4.15 - dep) / dep; o = vec4(clamp(c > 0. ? (c - .13) * .50 : (-c - .10) * .55, 0., .70), 0., 0., 1.); }`);                                      // how far out of focus: the main hill is sharp
    const dust = prog(HEAD + LAND + `uniform float px; out vec4 tint; out float soft; float r(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
      void main(){ float i = float(gl_VertexID), life = 6. + 7. * r(i + .3), a = time / life + r(i + .7), n = floor(a), s = fract(a); vec2 p = vec2((r(i + n * 1.7) - .5) * 7.4, .3 + 3.9 * pow(r(i * 1.3 + n * 2.3), 1.35));
        if (r(i + 5.) < .42) { float an = 6.283 * r(i + n); p = vec2(.05, 2.35) + vec2(cos(an), sin(an)) * (.25 + .75 * r(i + n + 2.)); }                                                     // many rise from the main hill
        p += .10 * vec2(sin(time * .5 + i), cos(time * .43 + i * 2.)); float f = phi(p), h = land(p), y = h + .03 + s * (.10 + .42 * r(i + 9.)) + max(f, 0.) * (.5 + 1.1 * r(i + 4.)) * s;
        gl_Position = cam * vec4(p.x, y, p.y, 1.); float D = gl_Position.w, c = abs(D - 4.15); soft = clamp(c * .6, 0., 1.); gl_PointSize = px * (.006 + .011 * r(i + 8.) * r(i + 11.) + .012 * c) / D * 3.6;
        vec3 col = mix(vec3(.16, .60, 1.), vec3(1., .62, .85), smoothstep(.85, 1.30, y) * step(.3, r(i + 6.))); tint = vec4(col, sin(3.1416 * s) * (1. - .84 * soft) * smoothstep(3.8, 2.8, abs(p.x)) * mix(1., .38, smoothstep(.9, .3, abs(p.x)) * smoothstep(1.02, .7, y))); }`,
      HEAD + `in vec4 tint; in float soft; out vec4 o; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = mix(exp(-d * d * 4.5), smoothstep(1., .60, d) * .7, soft) * tint.a; if (d > 1.) discard; o = vec4(tint.rgb * a, a * .25); }`);
    const blurP = prog(FULL, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D img; uniform vec2 d; void main(){ vec4 s = texture(img, uv) * .1964; s += (texture(img, uv + d * 1.41) + texture(img, uv - d * 1.41)) * .2969; s += (texture(img, uv + d * 3.29) + texture(img, uv - d * 3.29)) * .0945; s += (texture(img, uv + d * 5.18) + texture(img, uv - d * 5.18)) * .0104; o = s; }`);
    const lens = prog(FULL, HEAD + `in vec2 uv; out vec4 o; uniform sampler2D img, halo, coc, cocs; uniform vec2 size; uniform float time;
      void main(){ vec4 s = texture(img, uv); float W = 1., wide = texture(cocs, uv).r; if (wide > .015) for (int i = 0; i < 44; i++) { float r = sqrt((float(i) + .5) / 44.), a = float(i) * 2.39996; vec2 u = uv + .046 * r * vec2(cos(a) * size.y / size.x, sin(a)); float c = texture(coc, u).r, w = smoothstep(r - .12, r + .04, c); vec4 t = texture(img, u); w *= 1. + 1.6 * max(t.r, t.b); s += t * w; W += w; } s /= W;   // like a lens: every point spreads over its own circle
        float side = smoothstep(.12, .46, abs(uv.x - .5)); vec3 mist = vec3(.10, .46, 1.) * exp(-pow((uv.y - .585) / .055, 2.)) * (.10 + .55 * side) + vec3(.62, .88, 1.) * exp(-pow((uv.y - .572) / .020, 2.)) * side * side * .55;      // blue light over the horizon
        vec3 h = texture(halo, uv).rgb, col = s.rgb * 1.7 + h * vec3(.95, .48, .72) * .85 + mist; col = 1. - exp(-col * 1.4); col *= mix(vec3(1.), vec3(1.06, .98, 1.04), col.r);
        vec2 e = (uv - vec2(.5, .47)) / vec2(.5, .47); e += .05 * vec2(sin(uv.y * 9. + time * .2), sin(uv.x * 7. - time * .17)); float m = smoothstep(1., .40, pow(pow(abs(e.x), 2.4) + pow(abs(e.y), 2.4), 1. / 2.4)); m *= m * (3. - 2. * m);
        float ground = smoothstep(.68, .54, uv.y) * .93, a = max(max(ground, s.a * .9), clamp(dot(col, vec3(.35)), 0., 1.)); o = vec4(col, a) * m; }`);              // no border: it melts into the night
    let f0 = target(NX, NZ), f1 = target(NX, NZ), pic = null, h0, h1, z0, z1, t = 7, acc = 0, W = 0, H = 0, cam, eye = [0, .98, 6.5], inv;
    const src = { x: 0, z: 2.3, on: 0, amp: 0, tx: 0, tz: 2.3, kick: 0 };
    const resize = res => { W = cv.clientWidth; H = cv.clientHeight; if (!W) return; const d = min(1.5, devicePixelRatio || 1, Math.sqrt(430000 / (W * H))) * res; cv.width = Math.round(W * d); cv.height = Math.round(H * d); for (const x of [pic, h0, h1, z0, z1]) x?.free(); z0 = target(cv.width >> 1, cv.height >> 1); z1 = target(cv.width >> 3, cv.height >> 3); pic = target(cv.width, cv.height); h0 = target(cv.width >> 2, cv.height >> 2); h1 = target(cv.width >> 2, cv.height >> 2);
      const at = [0, .30, 2.3], v = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], l = hypot(...v), c = -v[2] / l, s = v[1] / l, F = 1 / Math.tan(.5 * 2 * Math.atan(Math.tan(.36) * max(.72, min(1, 1.72 / (W / H))))) , n = .1, r = 20;       // camera looks along -z, tilted down
      const A = (r + n) / (n - r), B = 2 * r * n / (n - r), ax = F * H / W, ty = -(c * eye[1] - -s * 0) ; const view = [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, -(c * eye[1] + s * eye[2]), -(-s * eye[1] + c * eye[2]), 1];
      const P = [ax, 0, 0, 0, 0, F, 0, 0, 0, 0, A, -1, 0, 0, B, 0]; cam = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) cam[4 * i + j] += P[4 * k + j] * view[4 * i + k]; inv = { ax, F, c, s }; };
    const floor = (px, py) => { const x = (2 * px / W - 1) / inv.ax, y = (1 - 2 * py / H) / inv.F, dy = inv.c * y + inv.s, dz = inv.s * y - inv.c, k = (.32 - eye[1]) / min(dy, -.06); return [clamp(eye[0] + k * x, -3.4, 3.4), clamp(eye[2] + k * dz, .7, 4.7)]; };
    const land = p => ({ px: gl.uniformMatrix4fv(p.u("cam"), false, cam), t: gl.uniform1f(p.u("time"), t), f: read(p, "field", f0, 0) }), tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    function draw(dt) {
      if (!pic) return; t += dt; const k = 1 - exp(-dt * 9); src.x += (src.tx - src.x) * k; src.z += (src.tz - src.z) * k; src.amp += ((src.on ? 1 : 0) - src.amp) * (1 - exp(-dt * 4)); src.kick *= exp(-dt * 7); gl.disable(gl.BLEND);
      const h = 1 / 90; acc = min(acc + dt, 5 * h); gl.useProgram(step.P); while (acc >= h) { acc -= h; into(f1); read(step, "old", f0, 0); gl.uniform3f(step.u("src"), src.x, src.z, 15 * src.amp - 60 * src.kick); gl.uniform1f(step.u("dt"), h); tri(); [f0, f1] = [f1, f0]; }
      into(pic); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(sheet.P); land(sheet); gl.uniform3f(sheet.u("eye"), ...eye); gl.drawArrays(gl.TRIANGLES, 0, 210 * 150 * 6); gl.useProgram(dust.P); land(dust); gl.uniform1f(dust.u("px"), cv.height); gl.drawArrays(gl.POINTS, 0, 1700); gl.disable(gl.BLEND);
      into(z0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(focus.P); land(focus); gl.drawArrays(gl.TRIANGLES, 0, 210 * 150 * 6);
      gl.useProgram(blurP.P); into(z1); read(blurP, "img", z0, 0); gl.uniform2f(blurP.u("d"), 0, .007); tri(); into(h1); read(blurP, "img", pic, 0); gl.uniform2f(blurP.u("d"), 1.5 / h1.w, 0); tri(); into(h0); read(blurP, "img", h1, 0); gl.uniform2f(blurP.u("d"), 0, 1.5 / h1.h); tri();
      into(null); gl.useProgram(lens.P); read(lens, "img", pic, 0); read(lens, "halo", h0, 1); read(lens, "coc", z0, 2); read(lens, "cocs", z1, 3); gl.uniform1f(lens.u("time"), t); gl.uniform2f(lens.u("size"), cv.width, cv.height); tri();
    }
    const move = e => { const b = cv.getBoundingClientRect(), p = floor(e.clientX - b.left, e.clientY - b.top); src.tx = p[0]; src.tz = p[1]; if (!src.on && src.amp < .05) { src.x = p[0]; src.z = p[1]; } src.on = 1; };
    cv.addEventListener("pointermove", move); cv.addEventListener("pointerdown", e => { move(e); src.kick = 1; }); for (const n of ["pointerleave", "pointercancel"]) cv.addEventListener(n, () => src.on = 0); cv.addEventListener("pointerup", e => { if (e.pointerType === "touch") src.on = 0; });
    fig.__st = live(fig, gl, draw, resize); fig.__probe = () => { const a = new Float32Array(4 * NX * NZ); gl.bindFramebuffer(gl.FRAMEBUFFER, f0.fb); gl.readPixels(0, 0, NX, NZ, gl.RGBA, gl.FLOAT, a); let m = -9, l = 9, bad = 0; for (let i = 0; i < a.length; i += 4) { m = max(m, a[i]); l = min(l, a[i]); if (!Number.isFinite(a[i])) bad++; } return { max: +m.toFixed(3), min: +l.toFixed(3), bad, src: [+src.x.toFixed(2), +src.z.toFixed(2)] }; };
  }

  /* ---------- 2. the notes as states on a Bloch sphere ---------- */
  const T = 72, dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(...a) || 1; return a.map(x => x / l); };
  function bloch(box) {
    const ball = box.querySelector(".bloch-ball"), cv = document.createElement("canvas"), G = context(cv); if (!G) return; const { gl, prog, into } = G, NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"); cv.setAttribute("aria-hidden", "true"); svg.setAttribute("aria-hidden", "true"); ball.append(cv); box.prepend(svg); box.classList.add("live");
    const notes = [...box.querySelectorAll("a.ket")].map((el, i) => { const line = document.createElementNS(NS, "line"); svg.append(line); return { el, i, line, at: [0, 0, 1], on: 0 }; }), poles = ["0", "1"].map(n => { const e = document.createElement("span"); e.className = "ket pole"; e.textContent = n; e.setAttribute("aria-hidden", "true"); box.append(e); return e; });
    const P = prog(FULL, HEAD + `in vec2 uv; out vec4 o; uniform vec3 X, Y, Z, s, trail[${T}]; uniform vec4 spots[8]; uniform float px, time, shift;
      float seg(vec2 p, vec2 a, vec2 b, out float k){ vec2 d = b - a; k = clamp(dot(p - a, d) / max(dot(d, d), 1e-7), 0., 1.); return length(p - a - k * d); }
      float thin(float d, float g, float w){ return 1. - smoothstep(w - .6, w + .7, d / min(g, 7.) / px); }
      vec2 grid(vec3 F){ vec2 r = vec2(0.); float h = dot(F, Z), calm = smoothstep(.985, .90, abs(h));
        for (int i = 0; i < 6; i++) { float a = float(i) * .5235988 + .42; vec3 n = cos(a) * X + sin(a) * Y; float l = thin(abs(dot(F, n)), length(n.xy - F.xy / F.z * n.z), i % 3 == 0 ? .75 : .45); if (i % 3 == 0) r.y = max(r.y, l * .62); else r.x = max(r.x, l * calm); }
        float g = length(Z.xy - F.xy / F.z * Z.z); for (int i = -2; i <= 2; i++) { float l = thin(abs(h - sin(float(i) * .5235988)), g, i == 0 ? 1. : .45); if (i == 0) r.y = max(r.y, l); else r.x = max(r.x, l); } return r; }
      vec2 path(vec2 p){ vec2 r = vec2(0.); for (int i = 0; i < ${T - 1}; i++) { vec3 a = trail[i], b = trail[i + 1]; float k, d = seg(p, a.xy, b.xy, k), f = 1. - (float(i) + k - shift) / ${T - 2}.; if (f <= 0.) continue; f *= f; float w = .006 + .009 * f, l = f * (exp(-d * d / (w * w)) + .16 * exp(-d * d / .0022)); if (mix(a.z, b.z, k) > 0.) r.x = max(r.x, l); else r.y = max(r.y, l); } return r; }
      float arrow(vec3 q){ float t = dot(q, s), r = length(q - t * s), shaft = max(r - .0155, max(t - .82, -t)), cone = max((r - .066 * (.985 - t) / .205) * .94, .78 - t); return min(min(shaft, cone - .004), length(q) - .030); }
      void main(){ vec2 p = (uv * 2. - 1.) * 1.5; float r = length(p), in_ = smoothstep(.5, -.5, (r - 1.) / px); vec3 c = vec3(0.); float a = 0.;
        float ang = dot(normalize(p + 1e-5), normalize(vec2(.75, -.66)));                                                        // +1 on the side of the fire
        vec3 cool = mix(vec3(.30, .58, 1.), vec3(.95, .55, .82), smoothstep(-.9, .4, ang)), rimc = mix(cool, vec3(1., .66, .32), smoothstep(.25, 1., ang));
        c += rimc * .15 * exp(-max(r - 1., 0.) / .085) * (1. - in_);
        if (in_ > 0.) { float z = sqrt(max(1. - r * r, 1e-4)), fres = pow(1. - z, 2.6); vec3 F = vec3(p, z), B = vec3(p, -z); vec2 way = path(p);
          a = mix(.50, .80, fres); vec3 glass = mix(vec3(.020, .050, .125), vec3(.035, .075, .17), smoothstep(-.8, .9, p.y));                    // dark glass, a little brighter at the top
          vec2 g = grid(B); c = glass + vec3(.40, .62, .95) * (g.x * .10 + g.y * .24) + vec3(1., .50, .62) * way.y * .42;
          float t = -(dot(p, Z.xy)) / Z.z; vec3 E = vec3(p, t); float er = length(E); if (er < 1.) { c += vec3(.16, .34, .70) * (.10 + .16 * er * er * er); vec3 sh = s - dot(s, Z) * Z; float k, d = length(E - clamp(dot(E, sh) / max(dot(sh, sh), 1e-5), 0., 1.) * sh); c += vec3(1., .70, .42) * .20 * exp(-d * d / .0005); }      // plane of the equator and the shadow of the vector on it
          float k, ax = seg(p, -Z.xy, Z.xy, k); c += vec3(.55, .74, 1.) * .34 * (1. - smoothstep(.3, 1.5, ax / px)) * smoothstep(.35, .5, abs(fract(k * 24.) - .5) * 1.0 + .12);
          float d2 = seg(p, vec2(0.), s.xy, k); c += vec3(1., .62, .28) * (.34 * exp(-d2 * d2 / .0016) + .16 * exp(-d2 * d2 / .018));                                  // light around the vector
          if (d2 < .13) { float dz = 1.2, m = 1.; vec3 q; bool hit = false; for (int i = 0; i < 44; i++) { q = vec3(p, dz); float d = arrow(q); m = min(m, d); if (d < .0012) { hit = true; break; } dz -= d * .92; if (dz < -1.2) break; }
            float cov = hit ? 1. : smoothstep(px, 0., m); if (cov > 0.) { vec2 e = vec2(.002, 0.); vec3 n = normalize(vec3(arrow(q + e.xyy) - arrow(q - e.xyy), arrow(q + e.yxy) - arrow(q - e.yxy), arrow(q + e.yyx) - arrow(q - e.yyx)) + 1e-6); float dif = max(dot(n, normalize(vec3(-.45, .75, .55))), 0.), sp = pow(max(dot(n, normalize(vec3(-.30, .55, .85))), 0.), 26.);
              vec3 gold = mix(vec3(.50, .17, .05), vec3(1.15, .78, .42), pow(.5 + .5 * dot(n, normalize(vec3(-.45, .75, .55))), 1.6)) + vec3(1., .92, .78) * sp * 1.1 + vec3(1., .55, .25) * pow(1. - abs(n.z), 3.) * .35; c = mix(c, gold, cov); a = mix(a, 1., cov); } }
          c += vec3(1., .60, .30) * (.34 * exp(-dot(F - s, F - s) / .006) + .20 * exp(-dot(F - s, F - s) / .09) + .16 * exp(-dot(B - s, B - s) / .07));                      // where it touches the sphere
          g = grid(F); c += vec3(.62, .80, 1.) * (g.x * .17 + g.y * .50) * (1. - .5 * fres) + mix(vec3(1., .45, .60), vec3(1., .82, .58), way.x) * way.x * .95;
          c += rimc * (fres * .55 + .55 * exp(-pow((1. - r) / .012, 2.))) * (.55 + .45 * abs(ang)); a = max(a, fres * .9);
          vec2 w = (p - vec2(-.47, .66)) * mat2(.82, -.57, .57, .82); c += vec3(.75, .88, 1.) * .26 * smoothstep(1., .1, length(w / vec2(.25, .060))); c += vec3(1., .66, .34) * .22 * smoothstep(1., 0., length((p - vec2(.60, -.60)) * mat2(.72, .69, -.69, .72) / vec2(.20, .055)));       // sky and fire mirrored in the glass
          for (int i = 0; i < 8; i++) if (spots[i].w >= 0.) { float d = length(p - spots[i].xy), on = spots[i].w; c = mix(c, mix(vec3(.72, .86, 1.), vec3(1., .90, .72), on), smoothstep(px, -px, d - .017 + .003 * on)); c += mix(vec3(.45, .68, 1.), vec3(1., .66, .34), on) * ((.30 + .15 * on) * exp(-d * d / .0022) + on * .45 * smoothstep(px * 1.6, 0., abs(d - .052 - .006 * sin(time * 2.2)))); }
          c *= in_; a *= in_; }
        c = 1. - exp(-c * 1.25); o = vec4(c, clamp(max(a, dot(c, vec3(.30))), 0., 1.)); }`);
    let t = 0, k = 1, R = 1, cx = 0, cy = 0, sx = 0, sy = 0, s = unit([.15, -.55, .82]), goal = 0, wait = 0, mode = "idle", aim = null, hand = null, chosen = -1, clock = 0, M = null; const track = Array.from({ length: T }, () => [...s]);
    /* the camera looks slightly from above; X, Y, Z are the axes of the sphere as seen on the screen (right, up, towards the reader) */
    const camera = () => { const e = .30 + .07 * sy, y = .10 * sx, Z = [0, cos(e), sin(e)], X = unit([cos(y), -sin(y) * sin(e), sin(y) * cos(e)]); return { X, Y: cross(Z, X), Z }; };
    const see = v => [0, 1, 2].map(i => M.X[i] * v[0] + M.Y[i] * v[1] + M.Z[i] * v[2]), unsee = w => [dot3(M.X, w), dot3(M.Y, w), dot3(M.Z, w)];
    const resize = res => { const b = ball.getBoundingClientRect(), o = box.getBoundingClientRect(); if (!b.width) return; k = min(2, devicePixelRatio || 1, 860 / (b.width * 1.5)) * res; cv.width = cv.height = Math.round(b.width * 1.5 * k); R = b.width / 2; cx = b.left - o.left + R; cy = b.top - o.top + R; const keep = [sx, sy]; sx = sy = 0; M = camera(); [sx, sy] = keep;
      for (const q of notes) { const r = q.el.getBoundingClientRect(), x = r.left - o.left - cx, y = r.top - o.top - cy, mx = x + r.width / 2, my = y + r.height / 2; let u, v; if (y > R || y + r.height < -R) { v = my > 0 ? -.60 : .60; u = q.i % 2 ? .46 : -.46; q.end = [clamp(u * R * 1.5, x + 14, x + r.width - 14), my > 0 ? y - 6 : y + r.height + 6]; } else { v = clamp(-my / R, -.62, .62); u = (mx > 0 ? 1 : -1) * Math.sqrt(.66 - v * v); q.end = [mx > 0 ? x - 12 : x + r.width + 12, my]; } q.at = unsee(unit([u, v, Math.sqrt(max(.05, 1 - u * u - v * v))])); } };
    function step(h) {                                                                                                             // the vector turns around the state it is called to and relaxes towards it
      let to, turn, pull; if (mode === "hand" && aim) { to = aim; turn = .8; pull = 9; } else { to = notes[goal].at; [turn, pull] = mode === "call" ? [2.4, 4.6] : [3.1, .85]; }
      const c = cross(to, s), d = dot3(to, s); s = unit(s.map((x, i) => x + h * (turn * c[i] + pull * (to[i] - d * x)) + (d < -.995 ? h * .5 * (i === 0) : 0))); }
    function draw(dt) {
      if (!M) return; if (!dt) { s = [...notes[goal].at]; for (let i = 0; i < T; i++) track[i] = [...s]; } t += dt; const ease = 1 - exp(-dt * 3); sx += ease * ((hand ? clamp(hand[0], -1.5, 1.5) : 0) - sx); sy += ease * ((hand ? clamp(hand[1], -1.5, 1.5) : 0) - sy); M = camera();
      if (hand && mode === "hand") { const r = hypot(...hand), f = r > .97 ? .97 / r : 1, u = hand[0] * f, v = hand[1] * f; aim = unsee([u, v, Math.sqrt(1 - u * u - v * v)]); }
      if (dt) { for (let n = 0; n < 4; n++) step(dt / 4); clock += dt * 34; while (clock > 1) { clock--; track.pop(); track.splice(1, 0, [...s]); } track[0] = [...s]; if (mode === "idle") { wait += dt; if (wait > 7 && notes.length > 1) { wait = 0; goal = (goal + 1) % notes.length; } } }
      let near = -1, best = .955; notes.forEach((q, i) => { const d = dot3(q.at, s); if (d > best) { best = d; near = i; } });
      into(null); gl.useProgram(P.P); const m3 = [M.X, M.Y, M.Z]; ["X", "Y", "Z"].forEach((n, i) => gl.uniform3f(P.u(n), ...m3[i])); const v = see(s); gl.uniform3f(P.u("s"), ...v); gl.uniform3fv(P.u("trail"), track.flatMap(see)); gl.uniform1f(P.u("shift"), clock); gl.uniform1f(P.u("px"), 3 / cv.width); gl.uniform1f(P.u("time"), t);
      const f = new Float32Array(32).fill(-1); notes.forEach((q, i) => { q.on = dt ? q.on + (1 - exp(-dt * 7)) * ((i === near ? 1 : 0) - q.on) : +(i === near); const w = see(q.at); if (i < 8) f.set([...w, q.on], 4 * i); const x = cx + w[0] * R, y = cy - w[1] * R, ex = cx + q.end[0], ey = cy + q.end[1], l = hypot(ex - x, ey - y) || 1, g = .075 * R / l; for (const [n, z] of [["x1", x + (ex - x) * g], ["y1", y + (ey - y) * g], ["x2", ex], ["y2", ey]]) q.line.setAttribute(n, z.toFixed(1)); q.line.style.opacity = (.30 + .60 * q.on).toFixed(2); q.line.style.stroke = q.on > .5 ? "#ffc27d" : "#a8cdf2"; });
      if (near !== chosen) { chosen = near; notes.forEach((q, i) => q.el.classList.toggle("on", i === near)); }
      gl.uniform4fv(P.u("spots"), f); gl.drawArrays(gl.TRIANGLES, 0, 3); poles.forEach((e, i) => { const w = M.Z.map(x => (i ? -1 : 1) * x); e.style.transform = `translate(-50%, -50%) translate(${(cx + w[0] * R).toFixed(1)}px, ${(cy - (w[1] * R + (i ? -26 : 26))).toFixed(1)}px)`; });
    }
    const place = e => { const b = ball.getBoundingClientRect(); hand = [(e.clientX - b.left - b.width / 2) / R, -(e.clientY - b.top - b.height / 2) / R]; return hypot(...hand); };
    const call = i => { mode = "call"; goal = i; if (calm.matches) draw(0); }, rest = () => { if (mode === "idle") return; if (mode === "hand") { let b = -2; notes.forEach((q, i) => { const d = dot3(q.at, s); if (d > b) { b = d; goal = i; } }); } mode = "idle"; wait = 0; };
    addEventListener("pointermove", e => { if (!cv.isConnected || !st.run || e.pointerType === "touch") return; const r = place(e); if (r > 3) { hand = null; } if (r < 1) mode = "hand"; else if (mode === "hand") rest(); }, { passive: true });
    for (const n of ["pointerdown", "pointermove"]) ball.addEventListener(n, e => { if (e.pointerType !== "touch" || !st.run) return; if (place(e) < 1) mode = "hand"; }, { passive: true });
    for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => { if (e.pointerType === "touch" && mode === "hand") { rest(); hand = null; } });
    document.documentElement.addEventListener("pointerleave", () => { hand = null; rest(); });
    notes.forEach((q, i) => { q.el.addEventListener("pointerenter", () => call(i)); q.el.addEventListener("focus", () => call(i)); q.el.addEventListener("pointerleave", rest); q.el.addEventListener("blur", rest); });
    const st = live(box, gl, draw, resize); box.__probe = () => ({ mode, goal, on: chosen, overlap: notes.map(q => +dot3(q.at, s).toFixed(3)), len: +hypot(...s).toFixed(4), res: st.res, bad: s.some(x => !isFinite(x)) });
  }

  window.figuresStart = () => { for (const [sel, make] of [[".waves", waves], [".bloch", bloch]]) document.querySelectorAll(sel + ":not([data-on])").forEach(el => { el.dataset.on = 1; try { make(el); } catch (e) { console.error(e); if (sel === ".waves") el.hidden = true; else { el.classList.remove("live"); el.querySelectorAll("canvas, svg, .pole").forEach(x => x.remove()); } } }); };
  figuresStart();
}
