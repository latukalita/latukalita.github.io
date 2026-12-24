/* Moving background: edge states of the Haldane model on a honeycomb crystal that fills the window.
   H = -Σ_nn c†c + i t2 Σ_nnn ν c†c (phase π/2, topological). The Schrödinger equation i dψ/dt = Hψ is solved
   with fourth-order Runge–Kutta steps while the page is open. The start state is filtered to energies inside the
   gap, so the wave can only live at a border: the edge of the window and the rims of the holes. */
(function () {
  "use strict";
  var T2 = 0.2, DT = 0.12, SIG = 0.3, HALF = 12;

  function Crystal(w, h, a, holes) {            // a = bond length in px, holes = [{x, y, r}] in px
    var x = [], y = [], ax = Math.sqrt(3) * a, i, j, k, s;
    function free(px, py) {
      for (var q = 0; q < holes.length; q++) {
        var o = holes[q], t = Math.atan2(py - o.y, px - o.x), d = Math.hypot(px - o.x, py - o.y);
        if (d < o.r * (1 + 0.10 * Math.sin(3 * t + q) + 0.05 * Math.sin(5 * t + 2 * q))) return false;
      }
      return true;
    }
    for (j = -1; j * 1.5 * a < h + 2 * a; j++) for (i = -1; i * ax < w + 2 * ax; i++) for (s = 0; s < 2; s++) {
      var px = (i + (j & 1) / 2) * ax + ax / 4, py = j * 1.5 * a + s * a;
      if (px > 0.3 * a && px < w - 0.3 * a && py > 0.3 * a && py < h - 0.3 * a && free(px, py)) { x.push(px); y.push(py); }
    }
    var nn;
    for (;;) {                                  // neighbours; atoms with a single bond are taken away
      nn = pairs(x, y, a, w); var keep = [];
      for (k = 0; k < x.length; k++) if (nn[k].length > 1) keep.push(k);
      if (keep.length === x.length) break;
      x = keep.map(function (q) { return x[q]; }); y = keep.map(function (q) { return y[q]; });
    }
    var n = x.length, N1 = new Int32Array(3 * n).fill(n), N2 = new Int32Array(6 * n).fill(n), V = new Float32Array(6 * n);
    for (k = 0; k < n; k++) {
      var c = 0;
      nn[k].forEach(function (m, q) { N1[3 * k + q] = m; });
      nn[k].forEach(function (m) { nn[m].forEach(function (l) {      // path l -> m -> k turns left or right
        if (l === k) return;
        N2[6 * k + c] = l; V[6 * k + c++] = Math.sign((x[m] - x[l]) * (y[k] - y[m]) - (y[m] - y[l]) * (x[k] - x[m]));
      }); });
    }
    this.n = n; this.x = x; this.y = y; this.nn = nn; this.N1 = N1; this.N2 = N2; this.V = V; this.w = w; this.h = h; this.a = a;
    this.on = new Float32Array(n + 1).fill(1); this.on[n] = 0;
    this.r = new Float32Array(n + 1); this.i = new Float32Array(n + 1);
    this.b = []; for (k = 0; k < 6; k++) this.b.push(new Float32Array(n + 1));
  }
  function pairs(x, y, d, w) {                  // lists of neighbours at distance d, found with a grid
    var g = {}, W = Math.ceil(w / d) + 8, nn = x.map(function () { return []; });
    x.forEach(function (_, k) { var key = Math.floor(x[k] / d) + W * Math.floor(y[k] / d); (g[key] = g[key] || []).push(k); });
    x.forEach(function (_, k) {
      var gx = Math.floor(x[k] / d), gy = Math.floor(y[k] / d);
      for (var p = -2; p < 3; p++) for (var q = -2; q < 3; q++) (g[gx + p + W * (gy + q)] || []).forEach(function (m) {
        if (m !== k && Math.abs(Math.hypot(x[m] - x[k], y[m] - y[k]) - d) < 0.05 * d) nn[k].push(m);
      });
    });
    return nn;
  }
  Crystal.prototype.rhs = function (r, i, dr, di) {                    // -iHψ
    var n = this.n, A = this.N1, B = this.N2, V = this.V, on = this.on;
    for (var k = 0, p = 0, q = 0; k < n; k++, p += 3, q += 6) {
      if (!on[k]) { dr[k] = di[k] = 0; continue; }
      var sr = r[A[p]] + r[A[p + 1]] + r[A[p + 2]], si = i[A[p]] + i[A[p + 1]] + i[A[p + 2]], ur = 0, ui = 0;
      for (var m = q; m < q + 6; m++) { ur += V[m] * r[B[m]]; ui += V[m] * i[B[m]]; }
      dr[k] = -si + T2 * ur; di[k] = sr + T2 * ui;
    }
  };
  Crystal.prototype.step = function (dt) {
    var n = this.n, r = this.r, i = this.i, b = this.b, c = [0.5, 0.5, 1], w = [1, 2, 2, 1], k, s;
    b[4].fill(0); b[5].fill(0); b[0].set(r); b[1].set(i);
    for (s = 0; s < 4; s++) {
      this.rhs(b[0], b[1], b[2], b[3]);
      for (k = 0; k < n; k++) {
        b[4][k] += w[s] * b[2][k]; b[5][k] += w[s] * b[3][k];
        if (s < 3) { b[0][k] = r[k] + c[s] * dt * b[2][k]; b[1][k] = i[k] + c[s] * dt * b[3][k]; }
      }
    }
    for (k = 0; k < n; k++) { r[k] += dt / 6 * b[4][k]; i[k] += dt / 6 * b[5][k]; }
  };
  Crystal.prototype.launch = function (spots) {                        // spots = [{x, y, s}]; keeps only |E| < about 2 SIG
    var n = this.n, r = this.r, i = this.i, R = new Float32Array(n + 1), I = new Float32Array(n + 1), k, t, self = this;
    r.fill(0); i.fill(0);
    spots.forEach(function (o, q) {
      for (k = 0; k < n; k++) if (self.on[k]) {
        var d2 = (Math.pow(self.x[k] - o.x, 2) + Math.pow(self.y[k] - o.y, 2)) / (self.a * self.a);
        if (d2 < 16) r[k] += o.s * Math.exp(-d2 / 3) * ((k + q) % 2 ? 1 : 0.6);
      }
    });
    for (t = 0; t <= 2 * HALF; t += DT) {
      var g = Math.exp(-Math.pow((t - HALF) * SIG, 2) / 2);
      for (k = 0; k < n; k++) { R[k] += g * r[k]; I[k] += g * i[k]; }
      this.step(DT);
    }
    r.set(R); i.set(I); this.scale();
  };
  Crystal.prototype.norm = function () { for (var s = 0, k = 0; k < this.n; k++) s += this.r[k] * this.r[k] + this.i[k] * this.i[k]; return s; };
  Crystal.prototype.scale = function () {                              // largest density = 1
    for (var m = 1e-20, k = 0; k < this.n; k++) m = Math.max(m, this.r[k] * this.r[k] + this.i[k] * this.i[k]);
    m = 1 / Math.sqrt(m); for (k = 0; k < this.n; k++) { this.r[k] *= m; this.i[k] *= m; }
  };
  if (typeof module !== "undefined") { module.exports = Crystal; return; }
  /* ---------- the page ---------- */
  var cv = document.createElement("canvas"), base = document.createElement("canvas"), g = cv.getContext("2d");
  cv.id = "edge-state"; cv.setAttribute("aria-hidden", "true"); document.body.insertBefore(cv, document.body.firstChild);
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var RATE = 3.2, LIFE = 75, FADE = 2.5;                               // hbar/t per second, seconds until a new start, fading time
  var C, W, H, D, glow, trail, spots, clock, last, rest, cuts, NC = 24;
  // colours from the upper left to the lower right corner
  var ST = [[110, 231, 214], [122, 162, 255], [190, 130, 255], [255, 140, 150], [255, 184, 120]];
  function colour(u) {
    u = Math.max(0, Math.min(0.9999, u)) * (ST.length - 1); var k = Math.floor(u), f = u - k;
    return ST[k].map(function (c, q) { return Math.round(c + f * (ST[k + 1][q] - c)); }).join(",");
  }
  function sprites(a) {
    glow = []; for (var k = 0; k < NC; k++) {
      var c = document.createElement("canvas"), R = Math.ceil(1.5 * a * D), q = c.getContext("2d"), f = colour(k / (NC - 1)); c.width = c.height = 2 * R;
      var h = q.createRadialGradient(R, R, 0, R, R, R);
      h.addColorStop(0, "rgba(" + f + ",.95)"); h.addColorStop(0.10, "rgba(" + f + ",.70)"); h.addColorStop(0.22, "rgba(" + f + ",.22)"); h.addColorStop(1, "rgba(" + f + ",0)");
      q.fillStyle = h; q.fillRect(0, 0, 2 * R, 2 * R); glow.push(c);
    }
  }
  function drawCrystal() {
    var q = base.getContext("2d"), k; base.width = cv.width; base.height = cv.height; q.scale(D, D); q.lineWidth = 0.8; q.strokeStyle = "rgba(150,170,230,.10)"; q.beginPath();
    for (k = 0; k < C.n; k++) if (C.on[k]) C.nn[k].forEach(function (m) { if (m > k && C.on[m]) { q.moveTo(C.x[k], C.y[k]); q.lineTo(C.x[m], C.y[m]); } });
    q.stroke(); q.fillStyle = "rgba(170,190,245,.22)";
    for (k = 0; k < C.n; k++) if (C.on[k]) { q.beginPath(); q.arc(C.x[k], C.y[k], 1.1, 0, 6.3); q.fill(); }
  }
  function build() {
    W = window.innerWidth; H = window.innerHeight; D = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    var a = Math.max(15, Math.sqrt(W * H / 2600 / 1.299)), u = Math.min(W, H), wide = W > 760;
    var holes = (wide ? [[.90, .30, .13], [.60, .80, .11], [.43, .22, .07], [.13, .66, .09], [.80, .76, .06]] : [[.84, .22, .13], [.18, .52, .11], [.74, .80, .15]])
      .map(function (o) { return { x: o[0] * W, y: o[1] * H, r: Math.max(o[2] * u, 2.6 * a) }; });
    C = new Crystal(W, H, a, holes); cuts = []; trail = new Float32Array(C.n); sprites(a);
    spots = [{ x: .30 * W, y: 0, s: 1 }, { x: W, y: .62 * H, s: 1 }, { x: .25 * W, y: H, s: 1 }];
    holes.forEach(function (o, k) { spots.push({ x: o.x + Math.cos(2 * k) * (o.r + .6 * a), y: o.y + Math.sin(2 * k) * (o.r + .6 * a), s: 1 }); });
    drawCrystal(); start(); 
  }
  function start() { C.launch(spots); clock = 0; rest = 0; }
  function paint() {
    var env = still ? 1 : Math.min(1, clock / FADE, Math.max(0, (LIFE - clock) / FADE)), top = W > 760 ? 1 : 0.6;
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(base, 0, 0); g.globalCompositeOperation = "lighter";
    for (var k = 0; k < C.n; k++) {
      var d = C.r[k] * C.r[k] + C.i[k] * C.i[k]; trail[k] = d = Math.max(d, trail[k] * 0.955); if (d < 0.004) continue;
      var s = glow[Math.round((0.5 * C.x[k] / W + 0.5 * C.y[k] / H) * (NC - 1))]; g.globalAlpha = Math.min(1, 1.9 * Math.pow(d, 0.6)) * env * top;
      g.drawImage(s, C.x[k] * D - s.width / 2, C.y[k] * D - s.height / 2);
    }
  }
  function frame(t) {
    var dt = Math.min(0.05, (t - (last || t)) / 1000); last = t; clock += dt; rest += dt * RATE;
    while (rest > DT) { C.step(DT); rest -= DT; }
    if (cuts.length && clock > cuts[0].t) { cuts.shift().k.forEach(function (k) { C.on[k] = 1; }); drawCrystal(); }
    if (clock > LIFE) { cuts.forEach(function (o) { o.t -= LIFE; }); start(); trail.fill(0); }
    paint(); requestAnimationFrame(frame);
  }
  // a click on an empty place takes some atoms away for a while; the wave then runs around the new hole
  document.addEventListener("click", function (e) {
    if (still || e.target.closest("a,button,input,img,svg")) return;
    var out = []; for (var k = 0; k < C.n; k++) if (C.on[k] && Math.hypot(C.x[k] - e.clientX, C.y[k] - e.clientY) < 2.7 * C.a) { C.on[k] = 0; C.r[k] = C.i[k] = 0; trail[k] = 0; out.push(k); }
    if (out.length) { cuts.push({ t: clock + 40, k: out }); drawCrystal(); }
  });
  var wait; window.addEventListener("resize", function () {
    if (window.innerWidth === W && Math.abs(window.innerHeight - H) < 130) return;      // address bar of a phone
    clearTimeout(wait); wait = setTimeout(function () { build(); if (still) paint(); }, 200);
  });
  build(); if (still) paint(); else requestAnimationFrame(frame);
})();
