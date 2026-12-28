// Приближение к фракталу: опорная орбита, поиск красивой точки, камера, отрисовка.
window.createZoom = function (E) {
  'use strict';
  const { gl, pass, bind, draw } = E;
  const ORBIT_W = 4096;       // длина текстуры опорной орбиты
  const PROBE = 96;           // размер пробного кадра при поиске цели
  const shade = E.finish(E.program(SHADERS.SHADE));
  const probeTarget = E.target(PROBE, PROBE, { full: true });
  const probeData = new Float32Array(PROBE * PROBE * 4);
  const orbitData = new Float32Array(ORBIT_W * 2 * 2);
  const programOf = (f) => f.program || (f.program = E.program(SHADERS.fractal(f)));

  // ---------- Опорная орбита (double) ----------
  // У каждого показа своя: следующий фрактал ищет цель, пока идёт текущий
  function makeOrbit() {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, ORBIT_W, 2);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { tex, len: [0, 0] };
  }
  function computeOrbit(f, row, x, y, cx, cy) {
    let i = 0;
    const base = row * ORBIT_W * 2;
    for (; i < ORBIT_W; i++) {
      orbitData[base + i * 2] = x; orbitData[base + i * 2 + 1] = y;
      if (x * x + y * y > 1e8) { i++; break; }
      let a = x * x - y * y, b;
      if (f.power === 2) {
        if (f.absRe) a = Math.abs(a);
        b = f.im === 'xy' ? x * y : f.im === '|xy|' ? Math.abs(x * y) : f.im === '|x|y' ? Math.abs(x) * y : x * Math.abs(y);
        b *= 2 * f.sign;
      } else {
        b = 2 * x * y;
        for (let p = 2; p < f.power; p++) { const t = a * x - b * y; b = a * y + b * x; a = t; }
      }
      x = a + cx; y = b + cy;
    }
    return i;
  }
  function setOrbit(s, x, y) {
    const { f, orbit } = s;
    if (f.julia) { const c = ['re', 'im'].map((k, i) => s.knob(k, f.julia[i])); orbit.len = [computeOrbit(f, 0, x, y, ...c), computeOrbit(f, 1, 0, 0, ...c)]; }
    else orbit.len = [computeOrbit(f, 0, 0, 0, x, y), computeOrbit(f, 1, 0, 0, x, y)];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, orbit.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ORBIT_W, 2, gl.RG, gl.FLOAT, orbitData);
  }

  // detail — качество из меню. Короткие циклы (iter меньше 60) не трогаем: от их длины зависит сама форма
  function iterations(f, size, detail = 1) {
    if (!f.deep) return f.iter < 60 ? f.iter : Math.round(f.iter * detail);
    return Math.round(Math.min(3200, 400 + 70 * Math.max(0, Math.log2(f.height / size))) * detail);
  }

  // center — опорная точка, view = { size, angle, off: [x, y] } относительно неё
  function drawFractal(s, dst, w, h, center, view, jx, jy, detail) { // w, h — сколько точек считать
    const { f } = s, p = E.finish(programOf(f));
    pass(p, dst, w, h);
    const c = Math.cos(view.angle) * view.size, n = Math.sin(view.angle) * view.size;
    gl.uniform2f(p.u.uJitter, jx, jy);
    if (p.u.uCenter) gl.uniform2f(p.u.uCenter, center[0], center[1]);
    gl.uniform2f(p.u.uOffset, view.off[0], view.off[1]);
    gl.uniformMatrix2fv(p.u.uView, false, [c, n, -n, c]);
    for (const { key, def } of f.knobs) if (p.u[key]) gl.uniform1f(p.u[key], s.knob(key, def));
    if (p.u.uMaxIter) gl.uniform1i(p.u.uMaxIter, iterations(f, view.size, detail));
    if (f.deep) { bind(p, 'uOrbit', 0, s.orbit.tex); gl.uniform2i(p.u.uOrbitLen, ...s.orbit.len); }
    draw();
  }

  // ---------- Поиск красивой точки ----------
  // Рисуем крошечный кадр, выбираем точку у границы, сужаем окно и повторяем.
  function probe(s, center, size) {
    const { f } = s;
    if (f.deep) setOrbit(s, center[0], center[1]);
    drawFractal(s, probeTarget.fb, PROBE, PROBE, center, { size, angle: 0, off: [0, 0] }, 0, 0); // без detail: место не должно зависеть от настроек
    gl.readPixels(0, 0, PROBE, PROBE, gl.RGBA, gl.FLOAT, probeData);
    const mu = new Float32Array(PROBE * PROBE), out = [];
    for (let i = 0; i < mu.length; i++) { mu[i] = probeData[i * 4]; if (mu[i] >= 0) out.push(mu[i]); }
    if (out.length < mu.length * 0.25) return null;
    out.sort((a, b) => a - b);
    const q = (p) => out[Math.floor(p * (out.length - 1))];
    if (q(0.95) - q(0.05) < (f.minRange || 3)) return null; // слишком однообразно
    // «Пыль»: соседние точки слишком разные, на экране это шум. Такие места пропускаем.
    let dust = 0;
    for (let i = 0; i < mu.length - PROBE; i++)
      if (mu[i] >= 0 && Math.abs(mu[i] - mu[i + 1]) + Math.abs(mu[i] - mu[i + PROBE]) > 4) dust++;
    if (size < f.height && dust > mu.length * 0.4) return null;
    return { mu, lo: q(0.6), hi: q(0.93) };
  }
  function pickPoint(p, center, size, rand) {
    let best = null;
    for (let tries = 0, found = 0; tries < 4000 && found < 14; tries++) {
      const x = 6 + Math.floor(rand() * (PROBE - 12)), y = 6 + Math.floor(rand() * (PROBE - 12));
      const m = p.mu[y * PROBE + x];
      if (m < p.lo || m > p.hi) continue;
      let inside = 0, sum = 0, sq = 0, n = 0;
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
        const v = p.mu[(y + j) * PROBE + x + i];
        if (v < 0) inside++; else { sum += v; sq += v * v; n++; }
      }
      if (inside > 24) continue;
      found++;
      const spread = Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) / (1 + sum / n);
      const score = spread * (0.5 + rand());
      if (!best || score > best.score) best = { score, x, y };
    }
    return best && [
      center[0] + ((best.x + 0.5) / PROBE - 0.5) * size,
      center[1] + ((best.y + 0.5) / PROBE - 0.5) * size,
    ];
  }
  function* findTarget(s) {
    const { f } = s;
    let best = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const path = [{ center: f.home, size: f.height }];
      for (let step = 0; step < 60; step++) {
        const cur = path[path.length - 1];
        const p = probe(s, cur.center, cur.size);
        const next = p && pickPoint(p, cur.center, cur.size, s.rand);
        if (next) {
          if (!best || cur.size < best.size) best = cur;
          if (cur.size <= f.end) break;
          path.push({ center: next, size: Math.max(f.end * 0.999, cur.size * 0.33) });
        } else if (path.length > 1) path.pop(); // тупик — шаг назад и другая точка
        else break;
        yield;
      }
      if (best && best.size < f.end * 30) break;
    }
    return best && best.size < f.height / 20 ? best : null;
  }

  // Готовит показ по шагам, чтобы не останавливать текущую картинку
  function* build(s) {
    const { f } = s;
    const p = programOf(f);
    while (!s.hurry && !E.ready(p)) yield;
    if (f.deep) s.orbit = makeOrbit();
    if (!s.goal) s.goal = yield* findTarget(s);
    if (!s.goal) { s.failed = true; s.goal = { center: f.home, size: f.height / 20 }; }
    if (f.deep) setOrbit(s, s.goal.center[0], s.goal.center[1]);
    s.depth = Math.log2(f.height / s.goal.size);
    s.rate = f.deep ? 0.42 : 0.27; // удвоений в секунду
  }

  function viewOf(s) {
    const { f, goal } = s;
    const size = f.height * Math.pow(2, -s.zoom);
    const k = Math.pow(size / f.height, 1.5); // цель плавно приходит в центр
    return {
      size, angle: s.turn,
      off: [(f.home[0] - goal.center[0]) * k, (f.home[1] - goal.center[1]) * k],
    };
  }

  function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

  function render(s, { cur, hist, g, frame, time, detail }) {
    const { w, h } = cur, view = viewOf(s);
    const ji = (frame % 16) + 1, jx = halton(ji, 2) - 0.5, jy = halton(ji, 3) - 0.5;
    // Тяжёлой формуле даём меньше точек, каждый кадр в новых местах
    const gw = Math.round(w * s.quality), gh = Math.round(h * s.quality);
    drawFractal(s, g.fb, gw, gh, s.goal.center, view, jx, jy, detail);
    pass(shade, cur.fb, w, h);
    bind(shade, 'uG', 0, g.tex); bind(shade, 'uHist', 1, hist.tex);
    gl.uniform2f(shade.u.uGRes, gw, gh);
    gl.uniform2f(shade.u.uJitter, jx, jy);
    gl.uniform3fv(shade.u.uPal, s.palette);
    gl.uniform1f(shade.u.uTime, time);
    gl.uniform1f(shade.u.uPhase, s.phase);
    gl.uniform1f(shade.u.uDensity, s.density);
    gl.uniform1f(shade.u.uBlend, s.prev ? Math.max(0.14, 1 / ++s.frames) : 1);
    if (s.prev) {
      // где эта точка была в прошлом кадре
      const a = view.angle - s.prev.angle, k = view.size / s.prev.size;
      const c = Math.cos(a) * k, n = Math.sin(a) * k;
      const dx = (view.off[0] - s.prev.off[0]) / s.prev.size, dy = (view.off[1] - s.prev.off[1]) / s.prev.size;
      const pc = Math.cos(s.prev.angle), ps = Math.sin(s.prev.angle);
      gl.uniformMatrix2fv(shade.u.uRepM, false, [c, n, -n, c]);
      gl.uniform2f(shade.u.uRepT, pc * dx + ps * dy, -ps * dx + pc * dy);
    } else s.frames = 1;
    draw();
    s.prev = view;
  }

  // stay — сцену не сменят: дойдя до края, плавно возвращаемся и приближаемся снова
  function advance(s, dt, speed, stay) {
    s.turn += s.spin * dt;
    if (stay && (s.way > 0 ? s.zoom >= s.depth - 0.01 : s.zoom <= 0.01)) { s.done = true; s.way = -s.way; s.from = s.age + 2; }
    const left = s.way > 0 ? s.depth - s.zoom : s.zoom, brake = stay ? Math.min(1, left + 0.02) : 1;
    const ramp = Math.min(1, Math.max(0, s.age - s.from) / 5); // сначала даём рассмотреть фрактал целиком
    s.velocity = left <= 0 ? 0 : s.way * brake * s.rate * speed * ramp * ramp * (3 - 2 * ramp);
    s.zoom = Math.max(0, Math.min(s.depth, s.zoom + s.velocity * dt));
  }

  return {
    build, render, advance,
    iterations: (s, detail) => iterations(s.f, s.f.height * Math.pow(2, -s.zoom), detail),
    dispose(s) { if (s.orbit) { gl.deleteTexture(s.orbit.tex); s.orbit = null; } },
  };
};
