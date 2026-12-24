/* Two small living figures of the site, both plain WebGL2.
   1. .atom    - a hydrogen atom driven by light from one orbital to the next. Thousands of dots flow with the probability current v = Im(grad psi / psi);
                 their density is |psi|^2 and their colour the phase. A finger or the cursor turns the atom and parts the dots, a tap or click sends it to the next orbital at once.
   2. .bloch   - the notes are states on the surface of a Bloch sphere. The state vector s is called to one note after the other,
                 ds/dt = w (n x s) + g (n - (n.s) s),  so it precesses around the direction n of the note and relaxes into it; the note it points at lights up.
                 Pointing at a title calls the vector at once; over the sphere it follows the hand. The place of a note on the sphere comes from the place of its title.
   Both stop when out of sight. With "reduce motion" they are still pictures; without WebGL the atom is left out and the sphere is a plain circle. */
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
    const prog = (vs, fs, keep) => { const P = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(P, h); } if (keep) gl.transformFeedbackVaryings(P, keep, gl.SEPARATE_ATTRIBS); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(P)); const u = {}; return { P, u: n => n in u ? u[n] : u[n] = gl.getUniformLocation(P, n) }; };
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

  /* ---------- 1. the driven atom ---------- */
  /* Atomic units. Neighbours in this loop of orbitals differ by dl = 1 and |dm| = 1, so light can drive each step: 4f (m = 1), 3d (m = 2), 4p (m = 1), 3d (m = 0). */
  const LEVEL = [4, 3, 4, 3].map(n => -.5 / n ** 2), RATE = 55, num = x => x.toExponential(8);
  const PSI = `precision highp int; uniform vec2 c[4], e[4];
  vec2 mul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
  vec2 sum(vec3 p, vec2 c[4]){ float r2 = dot(p, p), r = sqrt(r2), e3 = exp(-r / 3.), e4 = exp(-r / 4.); vec2 w = p.xy, w2 = mul(w, w);
    vec2 f = -w * (5. * p.z * p.z - r2) * e4 * ${num(1 / (768 * Math.sqrt(35)) * Math.sqrt(21 / (64 * PI)))}, d = w2 * e3 * ${num(4 / (81 * Math.sqrt(30)) * Math.sqrt(15 / (32 * PI)))};
    vec2 q = -w * (1. - r / 4. + r2 / 80.) * e4 * ${num(Math.sqrt(5 / 3) / 16 * Math.sqrt(3 / (8 * PI)))}; float z = (3. * p.z * p.z - r2) * e3 * ${num(4 / (81 * Math.sqrt(30)) * Math.sqrt(5 / (16 * PI)))};
    return mul(c[0], f) + mul(c[1], d) + mul(c[2], q) + c[3] * z; }
  vec2 psi(vec3 p){ return sum(p, c); }
  `;
  function atom(fig) {
    const cv = fig.querySelector("canvas"), G = context(cv); if (!G) return; const { gl, prog, target, into, read } = G; fig.hidden = false; const N = innerWidth < 700 ? 22000 : 40000;
    /* one step: move with v = Im(grad psi / psi). The light also moves probability directly, dP = 2 Re(psi* d psi): dots are removed where dP < 0 and redrawn where dP > 0. A few Metropolis steps clean up numerical drift. */
    const move = prog(HEAD + PSI + `layout(location = 0) in vec4 a; uniform float dt, frac; uniform uint seed; out vec4 o; out vec3 vel; uint st;
      float rnd(){ st = st * 747796405u + 2891336453u; uint w = ((st >> ((st >> 28u) + 4u)) ^ st) * 277803737u; return float((w >> 22u) ^ w) / 4294967296.; }
      float gain(vec3 p){ return 2. * dot(psi(p), sum(p, e)); }
      vec3 gauss(){ float R = sqrt(-2. * log(rnd() + 1e-9)), t = 6.2831853 * rnd(), Q = sqrt(-2. * log(rnd() + 1e-9)), u = 6.2831853 * rnd(); return vec3(R * cos(t), R * sin(t), Q * cos(u)); }
      vec3 flow(vec3 p){ const float h = .06; vec2 s = psi(p), X = psi(p + vec3(h, 0, 0)) - psi(p - vec3(h, 0, 0)), Y = psi(p + vec3(0, h, 0)) - psi(p - vec3(0, h, 0)), Z = psi(p + vec3(0, 0, h)) - psi(p - vec3(0, 0, h));
        vec3 v = vec3(s.x * X.y - s.y * X.x, s.x * Y.y - s.y * Y.x, s.x * Z.y - s.y * Z.x) / (2. * h * max(dot(s, s), 1e-20)); float l = length(v); return v * min(1., .8 / max(l, 1e-6)); }
      void main(){ st = uint(gl_VertexID) * 1973u + seed * 9277u + 26699u; rnd(); vec3 p = a.xyz; float age = min(1., a.w + dt * .022); vel = flow(p); if (dt > 0.) { vel = flow(p + vel * dt * .5); p += vel * dt; }
        vec2 A = psi(p); if (dt > 0. && rnd() * dot(A, A) < -gain(p)) { vec3 q = gauss() * 13.; float w = max(gain(q), 0.); for (int i = 0; i < 48; i++) { vec3 n = (i & 3) == 0 ? gauss() * 14. : q + gauss() * 6.; float g = max(gain(n), 0.), h = (i & 3) == 0 ? exp((dot(n, n) - dot(q, q)) / 392.) : 1.; if (rnd() * w <= g * h && g > 0.) { q = n; w = g; } } if (w > 0.) { p = q; age = 0.; } }
        else if (rnd() < frac) { vec3 q = p + 5.5 * gauss(); vec2 B = psi(q); if (rnd() * dot(A, A) < dot(B, B)) { p = q; age = 0.; } }
        o = vec4(p, age); }`, HEAD + `out vec4 q; void main(){ q = vec4(0.); }`, ["o", "vel"]);
    const dots = prog(HEAD + PSI + `layout(location = 0) in vec4 a; layout(location = 1) in vec3 vel; uniform vec2 rot, asp, mid; uniform vec3 hand; uniform float px, line; out vec4 k;
      void main(){ vec3 p = a.xyz; float tail = line * float(gl_VertexID & 1); vec2 s = psi(p); p -= vel * tail * 15.; p = vec3(p.x, p.z, -p.y) / 25.;
        float S = sin(rot.x), C = cos(rot.x); p.xz = mat2(C, -S, S, C) * p.xz; S = sin(rot.y); C = cos(rot.y); p.yz = mat2(C, S, -S, C) * p.yz; float z = 3.4 - p.z; gl_Position = vec4(p.xy * asp * 2.7 + mid * z, 0., z);
        vec2 near = p.xy * 2.7 / z + (mid - hand.xy) / asp; float gap = length(near) + 1e-4; gl_Position.xy += near / gap * asp * z * hand.z * .15 * smoothstep(0., .06, gap) * exp(-gap * gap / .055);      // the dots part around the finger (only in the picture, the physics is untouched)
        int id = line > 0. ? gl_InstanceID : gl_VertexID; float g = fract(sin(float(id) * 12.9898) * 43758.5453); gl_PointSize = px * (1.1 + 2. * g * g) * 3.4 / z;
        float ph = .5 + .5 * cos(atan(s.y, s.x)), n = smoothstep(4.4, 2.4, z); vec3 col = mix(mix(vec3(.10, .28, .92), vec3(.50, .80, 1.), n), mix(vec3(1., .34, .13), vec3(1., .82, .60), n), smoothstep(.3, .7, ph));      // colour = phase of the wave
        k = vec4(col, (line > 0. ? .30 * (1. - tail) : .22 + .80 * n) * a.w); }`,
      HEAD + `in vec4 k; out vec4 o; uniform float line; void main(){ float a = 1.; if (line < .5) { float r = length(gl_PointCoord - .5) * 2.; a = exp(-r * r * 3.) * step(r, 1.); } o = vec4(k.rgb * k.a * a, 1.); }`);
    const show = prog(FULL, HEAD + `in vec2 uv; uniform sampler2D img; uniform float bright, text; out vec4 o; void main(){ vec3 c = texture(img, uv).rgb * bright; float m = max(c.r, max(c.g, c.b)) + 1e-5, l = dot(c, vec3(.3, .5, .2)); c = max(vec3(0.), mix(vec3(l), c, 1.35)); float v = 1. - exp(-m * .62);
      float edge = smoothstep(0., .14, min(uv.y, 1. - uv.y)) * smoothstep(0., .22, uv.x) * mix(.50, 1., smoothstep(text - .12, text + .10, uv.x)); o = vec4(min(c / m, 1.) * v, v * .85) * edge; }`);                              // see-through between the dots, so the night stays around them; dimmer behind the text
    const store = (data, bytes) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data || bytes, gl.DYNAMIC_COPY); return b; }, first = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const g = () => (random() + random() + random() - 1.5) * 22; first.set([g(), g(), g(), 1], 4 * i); }
    const pos = [store(first), store(null, N * 16)], vel = store(null, N * 12), tf = gl.createTransformFeedback(); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const layout = (i, inst, withVel) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, pos[i]); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, inst); if (withVel) { gl.bindBuffer(gl.ARRAY_BUFFER, vel); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, inst); } return v; };
    const moving = [0, 1].map(i => layout(i, 0, false)), drawn = [0, 1].map(i => [0, 1].map(inst => layout(i, inst, true))), empty = gl.createVertexArray(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    /* resonant drive of two levels: amplitudes cos(al) and -i sin(al), each turning with its own energy */
    let wide = 1, left = 0, mid = [0, 0], n = N, cur = 0, W = 0, H = 0, k = 1, pic = null, ready = false, t = 0, a = 0, b = 1, al = .62, dal = 0, hold = 0, quick = false, seed = 1, mx = 0, my = 0, sx = 0, sy = 0, spin = 0, tilt = 0, whirl = 0, held = null, moved = 0, touchy = 0, soft = 0, tip = [0, 0]; const c = new Float32Array(8), e = new Float32Array(8), ph = [0, 0, 0, 0];
    const amps = () => { const C = cos(al), Z = sin(al), A = ph[a] - LEVEL[a] * t, B = ph[b] - LEVEL[b] * t - PI / 2; c.fill(0); e.fill(0); c.set([C * cos(A), C * sin(A)], 2 * a); c.set([Z * cos(B), Z * sin(B)], 2 * b); e.set([-Z * cos(A) * dal, -Z * sin(A) * dal], 2 * a); e.set([C * cos(B) * dal, C * sin(B) * dal], 2 * b); };
    const advance = s => { t += s * RATE; dal = 0; if (hold > 0) { hold -= s; return; } if (al === 0) { b = (a + 1) % 4; ph[b] = ph[a]; } dal = s * PI / 2 / (quick ? 2.6 : 7); al += dal; if (al >= PI / 2) { ph[b] -= PI / 2; a = b; b = (a + 1) % 4; al = 0; hold = quick ? 3 : 1.6; quick = false; } };
    const step = (dt, frac) => { amps(); gl.useProgram(move.P); gl.uniform2fv(move.u("c"), c); gl.uniform2fv(move.u("e"), e); gl.uniform1f(move.u("dt"), dt); gl.uniform1f(move.u("frac"), frac); gl.uniform1ui(move.u("seed"), seed = (seed * 16807) % 2147483647); gl.bindVertexArray(moving[cur]); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, pos[1 - cur]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, vel);
      gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, n); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); cur = 1 - cur; };
    const settle = () => { dal = 0; for (let i = 0; i < 300; i++) step(0, 1); for (let i = 0; i < 3; i++) step(9, 0); };
    const resize = res => { W = cv.clientWidth; H = cv.clientHeight; if (!W) return; k = min(2, devicePixelRatio || 1, Math.sqrt(2.2e6 / (W * H))) * max(res, .7); const f = fig.getBoundingClientRect(), q = cv.getBoundingClientRect(); wide = f.width; left = (f.left - q.left) / W; mid = [(f.left + f.width * .5 - q.left) / W * 2 - 1, 1 - (f.top + f.height * .5 - q.top) / H * 2]; cv.width = Math.round(W * k); cv.height = Math.round(H * k); n = Math.round(N * res); pic?.free(); pic = target(cv.width, cv.height); };          // a slow machine gets fewer dots
    function draw(dt) {
      if (!pic) return; if (!ready) { ready = true; settle(); } const f = 1 - exp(-dt * 3); sx += f * (mx - sx); sy += f * (my - sy); soft += (1 - exp(-dt * (touchy > soft ? 14 : 3))) * (touchy - soft); if (!held) { spin += whirl * dt; whirl *= exp(-dt * 1.3); tilt *= exp(-dt * .5); } if (dt) for (let i = 0; i < 2; i++) { advance(dt / 2); step(dt * RATE / 2, .45 * dt); }
      into(pic); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); amps(); const m = left > .1 ? wide * 1.42 : wide * 1.36; gl.useProgram(dots.P); gl.uniform2fv(dots.u("c"), c); gl.uniform2f(dots.u("asp"), m / W, m / H); gl.uniform2f(dots.u("mid"), ...mid); gl.uniform2f(dots.u("rot"), sx * .7 + spin, .62 + sy * .4 + tilt); gl.uniform3f(dots.u("hand"), tip[0], tip[1], soft); gl.uniform1f(dots.u("px"), k * max(.85, m / 760));
      gl.uniform1f(dots.u("line"), 1); gl.bindVertexArray(drawn[cur][1]); gl.drawArraysInstanced(gl.LINES, 0, 2, n); gl.uniform1f(dots.u("line"), 0); gl.bindVertexArray(drawn[cur][0]); gl.drawArrays(gl.POINTS, 0, n);
      into(null); gl.disable(gl.BLEND); gl.bindVertexArray(empty); gl.useProgram(show.P); read(show, "img", pic, 0); gl.uniform1f(show.u("text"), left > .1 ? left : -1); gl.uniform1f(show.u("bright"), min(2, 40000 / n * 1.15)); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    addEventListener("pointermove", ev => { if (cv.isConnected && st.run && ev.pointerType !== "touch") { mx = ev.clientX / innerWidth * 2 - 1; my = ev.clientY / innerHeight * 2 - 1; } }, { passive: true });
    /* finger or pressed mouse: turns the atom directly, and it keeps turning a little after the release. Touch events go on while the page scrolls, pointer events would be cancelled. */
    const point = p => { const r = cv.getBoundingClientRect(); tip = [(p.clientX - r.left) / r.width * 2 - 1, 1 - (p.clientY - r.top) / r.height * 2]; }, grab = p => { held = { x: p.clientX, y: p.clientY, t: performance.now() }; moved = 0; whirl = 0; point(p); touchy = 1; };
    const drag = p => { if (!held) return; const now = performance.now(), dx = p.clientX - held.x, dy = p.clientY - held.y, by = dx / wide * 4.2, s = max(.008, (now - held.t) / 1000); spin += by; tilt = clamp(tilt + dy / wide * 1.8, -1.1, .9); whirl += .4 * (clamp(by / s, -7, 7) - whirl); moved += hypot(dx, dy); held = { x: p.clientX, y: p.clientY, t: now }; point(p); };
    const drop = () => { if (held && performance.now() - held.t > 90) whirl = 0; held = null; touchy = 0; };
    fig.addEventListener("touchstart", ev => grab(ev.touches[0]), { passive: true }); fig.addEventListener("touchmove", ev => drag(ev.touches[0]), { passive: true }); for (const n of ["touchend", "touchcancel"]) fig.addEventListener(n, drop);
    fig.addEventListener("pointerdown", ev => { if (ev.pointerType !== "touch" && !ev.button) { grab(ev); fig.setPointerCapture(ev.pointerId); } }); fig.addEventListener("pointermove", ev => { if (ev.pointerType === "touch") return; if (held) drag(ev); else { point(ev); touchy = .45; } }); for (const n of ["pointerup", "pointercancel", "pointerleave"]) fig.addEventListener(n, ev => { if (ev.pointerType !== "touch") drop(); });
    fig.addEventListener("click", () => { if (moved > 10) return; if (calm.matches) { a = (a + 1) % 4; b = (a + 1) % 4; al = 0; settle(); draw(0); } else { quick = true; hold = 0; } });                 // a click sends the atom to the next orbital at once
    const st = live(fig, gl, draw, resize); fig.__probe = () => { const d = new Float32Array(n * 4); gl.bindBuffer(gl.ARRAY_BUFFER, pos[cur]); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, d); gl.bindBuffer(gl.ARRAY_BUFFER, null); let r = 0, q = 0, bad = 0; for (let i = 0; i < n; i++) { const R = hypot(d[4 * i], d[4 * i + 1], d[4 * i + 2]); if (!isFinite(R)) bad++; else { r += R; q += (d[4 * i + 2] / R) ** 2; } } return { a, b, spin: +spin.toFixed(2), whirl: +whirl.toFixed(2), tilt: +tilt.toFixed(2), soft: +soft.toFixed(2), share: +(cos(al) ** 2).toFixed(3), r: +(r / n).toFixed(2), cos2: +(q / n).toFixed(3), bad, n, res: +st.res.toFixed(2) }; };
    fig.__orbital = i => { a = i; b = (i + 1) % 4; al = 0; hold = 1e9; settle(); };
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

  window.figuresStart = () => { for (const [sel, make] of [[".atom", atom], [".bloch", bloch]]) document.querySelectorAll(sel + ":not([data-on])").forEach(el => { el.dataset.on = 1; try { make(el); } catch (e) { console.error(e); if (sel === ".atom") el.hidden = true; else { el.classList.remove("live"); el.querySelectorAll("canvas, svg, .pole").forEach(x => x.remove()); } } }); };
  figuresStart();
}
