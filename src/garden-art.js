// «Нейронки против растений»: пиксельные рисунки бойцов. Размечены на поле 64×64, земля на y = 59, а точек вдвое больше: 128×128.
// Картинки не лежат в файлах: каждая собирается из объёмных кусков, а свет раскладывается на несколько цветов палитры.
// Поэтому у листьев и металла есть фактура, а любое движение можно нарисовать на ходу. Растения смотрят вправо, роботы влево.
(function () {
  'use strict';
  const K = 2, S = 64 * K, N = S * S, // K — точек на единицу разметки
     TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Материал: цвета от тени к свету, блеск, сила фактуры
  const rgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4), 16)];
  // Между соседними цветами добавляем средний: переходы мельче, а палитра та же
  const mat = (colors, shine = 0, rough = 0.1) => { const c = colors.split(' ').map(rgb); return { ramp: c.flatMap((a, i) => (i ? [a.map((v, k) => Math.round((v + c[i - 1][k]) / 2)), a] : [a])), shine, rough }; };
  const M = {
    leaf: mat('0e2524 163e34 215e3a 3a813e 64a643 9dc653 d6e47e', 0.1, 0.14), moss: mat('122a28 1e4739 366843 5d8b4a 91af57 c6d179', 0, 0.35),
    stem: mat('1b2822 2e4530 496737 6f8d40 a0b455 d4d780', 0.1, 0.12), red: mat('2f0f24 5b1834 92263d c44244 e97455 f8b481', 0.2, 0.1),
    bark: mat('22171e 3c2728 5c3e34 815d46 a6845e c9ae83 e6d6ae', 0, 0.42), fruit: mat('143124 25532e 427934 6e9e3c a2be50 d3da74 f4f0b3', 0.35, 0.12),
    bloom: mat('231545 402374 6639a4 9158c8 bc84e2 e0b6f1 f9e6f8', 0.1, 0.08), steel: mat('151b28 263245 3e5066 60768a 8aa0aa bacaca ecede7', 0.7, 0.13),
    dark: mat('0e111c 192032 2a354d 414f6a 627389 94a2ae', 0.4, 0.1), paint: mat('35131b 5e2323 923c28 be612c db8e3c eebb5e f9e4a1', 0.35, 0.24),
    copper: mat('30161c 5a2924 8f482b be713b e2a158 f5d08b fdf2ca', 0.8, 0.08), chrome: mat('1e2636 3d4c60 697d92 9db0bd ccdadc f5f6f1 ffffff', 1, 0.02),
    mint: mat('0c2a30 14443f 1f6a55 37936c 66b98a a2dcae e0f7d4', 0.15, 0.12), pale: mat('33272e 5d4a4a 8d7665 b99f80 d8c5a2 eee0c2 fbf5e2', 0.05, 0.22), maw: mat('3a0d20 651a30 962b40 c4475a e37a80 f6b3ac', 0.35, 0.1),
  };
  const GLOW = { dew: ['4fb8d8', 'a8ecf2', 'f2fffb'], amber: ['b8431c', 'f08a2c', 'ffe08a'], arc: ['3c6fd0', '8cc6ff', 'f4fbff'], seed: ['b88a2a', 'f0cc54', 'fff6c0'], red: ['7a1a1c', 'd8352a', 'ff9a6a'] };
  for (const k in GLOW) GLOW[k] = GLOW[k].map(rgb);
  const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const smooth = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

  // ---------- Лепка: у каждой точки глубина, наклон и материал ----------
  const Z = new Float32Array(N), NX = new Float32Array(N), NY = new Float32Array(N), ADD = new Float32Array(N), WHAT = new Array(N), LIT = new Array(N);
  // fine — одна точка рисунка, координаты в единицах разметки; dot — квадратик в целую единицу
  function fine(x, y, z, nx, ny, m, add) { const i = Math.round(y * K) * S + Math.round(x * K); if (z < Z[i]) return; Z[i] = z; NX[i] = nx; NY[i] = ny; ADD[i] = add; WHAT[i] = m; LIT[i] = null; }
  function dot(x, y, z, nx, ny, m, add) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= S / K || y >= S / K) return; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) fine(x + i / K, y + j / K, z, nx, ny, m, add); }
  const area = (x0, y0, x1, y1, f) => { const a = Math.max(0, Math.ceil(x0 * K)), b = Math.min(S - 1, Math.floor(x1 * K)), d = Math.min(S - 1, Math.floor(y1 * K)); for (let y = Math.max(0, Math.ceil(y0 * K)); y <= d; y++) for (let x = a; x <= b; x++) f(x / K, y / K); };
  const glow = (x, y, kind, power = 2) => { x = Math.round(x * K); y = Math.round(y * K); if (x < 0 || y < 0 || x >= S - 1 || y >= S - 1) return; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const n = (y + j) * S + x + i; Z[n] = 99; WHAT[n] = M.dark; LIT[n] = GLOW[kind][i + j > 1 ? Math.max(0, power - 1) : power]; } };
  // skin(u, v, x, y) — фактура куска: насколько светлее или темнее
  function ball(x, y, z, rx, ry, m, skin, turn = 0) {
    const r = Math.max(rx, ry), c = Math.cos(turn), s = Math.sin(turn);
    area(x - r, y - r, x + r, y + r, (px, py) => { const dx = px - x, dy = py - y, u = (dx * c + dy * s) / rx, v = (dy * c - dx * s) / ry, d = u * u + v * v; if (d > 1) return; fine(px, py, z + Math.sqrt(1 - d) * Math.min(rx, ry), u * c - v * s, u * s + v * c, m, skin ? skin(u, v, px, py) : 0); });
  }
  function rod(x, y, u, v, r, q, z, m, skin) {
    const dx = u - x, dy = v - y, l = dx * dx + dy * dy || 1, w = Math.max(r, q) + 1;
    area(Math.min(x, u) - w, Math.min(y, v) - w, Math.max(x, u) + w, Math.max(y, v) + w, (px, py) => { const k = clamp(((px - x) * dx + (py - y) * dy) / l, 0, 1), a = px - x - dx * k, b = py - y - dy * k, R = r + (q - r) * k, d = Math.hypot(a, b); if (d > R) return; fine(px, py, z + Math.sqrt(R * R - d * d), a / R, b / R, m, skin ? skin(k, d / R, px, py) : 0); });
  }
  const curve = (p, k) => { const j = 1 - k; return [j * j * p[0] + 2 * j * k * p[2] + k * k * p[4], j * j * p[1] + 2 * j * k * p[3] + k * k * p[5]]; };
  function vine(p, r, q, z, m, n = 10, skin) { let a = curve(p, 0); for (let i = 1; i <= n; i++) { const b = curve(p, i / n); rod(a[0], a[1], b[0], b[1], r + (q - r) * (i - 1) / n, r + (q - r) * i / n, z, m, skin); a = b; } }
  // Лист: две половины наклонены от средней жилки, поэтому свет ложится на них по-разному
  function leaf(x, y, a, len, wide, z, m, lobes = 0) {
    const c = Math.cos(a), s = Math.sin(a);
    area(x - len, y - len, x + len, y + len, (px, py) => { const k = ((px - x) * c + (py - y) * s) / len, w = (py - y) * c - (px - x) * s; if (k < 0 || k > 1) return; const half = wide * Math.sin(Math.PI * Math.pow(k, 0.7)) * (1 + lobes * Math.cos(k * 19)); if (Math.abs(w) > Math.max(half, 0.5)) return;
      const side = Math.sign(w) * 0.55, vein = Math.abs(w) < 0.55 ? 0.24 : ((k * len - Math.abs(w) * 0.8) % 4 + 4) % 4 < 1 ? -0.13 : 0; fine(px, py, z + k * 2, -s * side, c * side - 0.15, m, vein); });
  }
  // Плита: плоская, с фаской по краю, потёками и царапинами
  function plate(x, y, w, h, z, m, o = {}) {
    const cut = o.cut || 0;
    area(x, y, x + w - 1 / K, y + h - 1 / K, (px, py) => { const l = px - x, r = x + w - 1 / K - px, t = py - y, b = y + h - 1 / K - py; if (Math.min(l, r) + Math.min(t, b) < cut) return; let nx = o.round ? (px - x - w / 2 + 0.5) / (w / 2) * 0.95 : 0, ny = o.barrel ? (py - y - h / 2 + 0.5) / (h / 2) * 0.95 : 0; if (l < 1) nx = -0.7; if (r < 1) nx = 0.7; if (t < 1) ny = -0.8; if (b < 1) ny = 0.8;
      const streak = smooth(px * 0.9 + z * 7, py * 0.13) > 0.66 ? -0.14 : 0, chip = hash(px * K + z * 31, py * K) > 0.975 ? 0.2 : 0; fine(px, py, z, nx, ny, m, streak + chip + (o.skin ? o.skin(px - x, py - y) : 0)); });
  }
  function wheel(x, y, r, z, m, turn, o = {}) {
    const spokes = o.spokes || 0, hole = o.hole || 0;
    area(x - r - 2, y - r - 2, x + r + 2, y + r + 2, (px, py) => { const dx = px - x, dy = py - y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + turn, R = r + (o.teeth && Math.cos(a * o.teeth) > 0 ? 1.6 : 0); if (d > R) return; const k = d / r;
      if (hole && k > 0.3 && k < hole) { if (Math.abs(Math.sin(a * spokes / 2)) * d > 1.7) { if (!o.open) fine(px, py, z - 3, 0, 0, M.dark, -0.12); return; } fine(px, py, z, dx / r * 0.4, dy / r * 0.4, m, 0); return; }
      const rim = k > 0.82 ? 0.75 : k > 0.66 ? -0.55 : 0.2; fine(px, py, z + (1 - k) * 2, dx / (d + 0.1) * rim, dy / (d + 0.1) * rim, m, 0); });
  }
  const bolts = (list, z) => { for (const [x, y] of list) { dot(x, y, z, -0.6, -0.6, M.steel, 0.25); dot(x, y + 1, z, 0.6, 0.6, M.dark, -0.2); } };
  const wire = (p, z, m = M.dark, r = 0.8) => vine(p, r, r, z, m, 12);
  const grain = (k, p) => (u, v, x, y) => (smooth(x * k + 9, y * p + 4) - 0.5) * 0.9;

  const ART = {
    // Росянка: ленты листьев в красных ресничках, на каждой капля
    dew(t) {
      for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1, k = Math.floor((i + 1) / 2) / 4, sway = Math.sin(t * 1.3 + i * 1.7) * 1.2, back = i > 4, tip = [32 + side * (4 + k * 23) + sway, 16 + k * k * 24 + (back ? 3 : 0)];
        const p = [32 + side * k * 3, 57, 32 + side * (3 + k * 12), 30 + k * 4, tip[0], tip[1]]; vine(p, 2.4, 1.9, i, M.leaf, 14);
        for (let j = 3; j <= 9; j++) { const q = j / 9, [x, y] = curve(p, q), [u, v] = curve(p, q - 0.05), l = Math.hypot(x - u, y - v) || 1, h = 3.4 + 1.6 * Math.sin(q * 3); for (const w of [-1, 1]) { const ex = x - (y - v) / l * h * w, ey = y + (x - u) / l * h * w; rod(x, y, ex, ey, 0.6, 0.5, i + 2, M.red); if ((j + (w > 0 ? 1 : 0)) % 2) { glow(ex, ey, 'dew', 2); glow(ex, ey + 1, 'dew', 0); } } }
      }
      for (let i = 0; i < 5; i++) leaf(32, 57, -Math.PI + 0.25 + i * 0.66, 12, 3, 14 + i, M.leaf);
      ball(32, 58, 18, 8, 3, M.moss); const f = (t * 1.3 / TAU * 3) % 1; glow(16, 40 + f * 17, 'dew', 1); glow(46, 42 + ((f + 0.5) % 1) * 15, 'dew', 1);
    },
    // Огурец: шипастый плод, созревший бешеный огурец и в природе стреляет семенами. kick 0–1 — отдача
    spit(t, kick = 0) {
      const b = Math.sin(t * 2) * 0.7, x = 35 - kick * 4, y = 30 + b, a = -0.16;
      vine([14, 58, 2, 30, 18, 19], 1.7, 1.2, 1, M.stem, 14); vine([18, 19, 24, 16, 21, 27], 1.2, 1.4, 6, M.stem); wire([8, 44, 0, 38, 5, 33], 3, M.stem); wire([12, 26, 6, 16, 11, 12], 3, M.stem);
      leaf(16, 55, -0.35, 20, 7.5, 3, M.leaf, 0.28); leaf(18, 57, -2.5, 16, 6, 4, M.leaf, 0.28); leaf(34, 58, -0.25, 22, 6.5, 5, M.leaf, 0.28); leaf(14, 40, -2.4, 11, 4.5, 2, M.leaf, 0.25);
      ball(x, y, 8, 17, 10.5, M.fruit, (u, v, px, py) => (Math.sin(v * 9) * 0.13) + (hash(px >> 1, py >> 1) > 0.8 ? 0.2 : 0) - (hash(px >> 1, (py >> 1) + 50) > 0.82 ? 0.2 : 0), a);
      for (let i = 0; i < 22; i++) { const q = i / 22 * TAU, c = Math.cos(q), s = Math.sin(q), ex = c * 17, ey = s * 10.5, u = x + ex * Math.cos(a) - ey * Math.sin(a), v = y + ex * Math.sin(a) + ey * Math.cos(a); if (c > 0.9) continue; rod(u, v, u + c * 2.6, v + s * 2.8, 0.75, 0.5, 12, M.stem, () => 0.25); }
      for (let i = 0; i < 9; i++) { const u = x - 11 + i * 2.8, v = y - 4 + (i * 5) % 9; rod(u, v, u - 0.6, v - 1.6, 0.6, 0.5, 22, M.fruit, () => 0.35); }
      ball(x + 15.5, y - 2.6, 13, 3, 6, M.stem, (u, v) => (Math.sin(Math.atan2(v, u) * 9) > 0.3 ? 0.12 : -0.12), a); ball(x + 17, y - 2.8, 17, 1.9, 4.6, M.bark, () => -0.5, a); // тёмное рваное отверстие, а не глаз
      if (kick > 0.5) { glow(x + 18, y - 4, 'seed', 1); glow(x + 18, y - 2, 'seed', 2); }
      ball(x - 16, y + 2.5, 14, 3, 4, M.stem);
    },
    // Баобаб: ствол запасает воду и затягивает раны. hurt 0–1 — крона редеет, по коре идут разломы
    shelf(t, hurt = 0) {
      const w = Math.sin(t * 0.8) * 0.6, bark = (u, v, x, y) => (smooth(x * 0.75, y * 0.14) - 0.5) * 1.1 + (hash(x, y >> 1) - 0.5) * 0.12;
      for (const [x, y, r] of [[13, 16, 2.6], [23, 9, 2.4], [40, 8, 2.6], [51, 15, 2.6], [32, 7, 2]]) { vine([32 + (x - 32) * 0.35, 30, 32 + (x - 32) * 0.65, 24, x + w, y], 3.4, r * 0.5, 4, M.bark, 8, bark); }
      const crown = [[9, 15, 8, 5], [55, 15, 8, 5], [20, 8, 9, 5.5], [44, 8, 9, 5.5], [32, 6, 9, 5], [32, 15, 8, 4], [15, 21, 6, 3], [50, 21, 6, 3]];
      crown.slice(0, 8 - Math.round(hurt * 6)).forEach(([x, y, r, q], i) => { ball(x + w, y, 9 + i % 3, r, q, M.leaf, (u, v, px, py) => (hash(px >> 1, (py + (px >> 1)) >> 1) - 0.5) * 0.75); for (let k = 0; k < 9; k++) { const a = hash(k, i) * TAU; leaf(x + w + Math.cos(a) * r * 0.75, y + Math.sin(a) * q * 0.75, a, 4, 1.4, 13, M.leaf); } });
      ball(32, 45, 6, 15, 20, M.bark, bark); ball(26, 47, 9, 8, 13, M.bark, bark); ball(39, 48, 8, 8, 12, M.bark, bark);
      for (const [x, y] of [[8, 59], [18, 61], [31, 61], [45, 61], [56, 59]]) vine([32 + (x - 32) * 0.45, 50, 32 + (x - 32) * 0.7, 57, x, y], 4, 1.2, 14, M.bark, 8, bark);
      for (let i = 0; i < 26; i++) { const x = 18 + hash(i, 3) * 11, y = 44 + hash(i, 7) * 14; dot(x, y, 40, -0.4, -0.5, M.moss, 0.1); dot(x + 1, y, 40, 0, 0, M.moss, 0); }
      const rift = (x, y, n) => { for (let i = 0; i < n; i++) { dot(x, y, 41, 0, 0, M.dark, -0.3); dot(x + 1, y, 40, 0.6, 0, M.bark, 0.25); x += Math.round((hash(i, y) - 0.5) * 2.6); y++; } }; if (hurt > 0.15) rift(37, 32, 8 + hurt * 14); if (hurt > 0.5) rift(27, 38, hurt * 18);
      ball(35, 46, 20, 2.6, 4, M.dark, () => -0.2);
    },
    // Вьюнок: оплёл сухую корягу, усы ползут по дорожке и вяжут роботам ноги
    web(t) {
      const w = Math.sin(t * 1.1) * 0.8, bark = grain(0.8, 0.2); vine([30, 60, 27, 36, 35, 10], 3, 1.2, 4, M.bark, 12, bark); vine([31, 34, 40, 30, 45, 21], 1.7, 0.8, 4, M.bark, 8, bark); vine([30, 42, 20, 38, 17, 30], 1.6, 0.7, 4, M.bark, 8, bark);
      let old = null; for (let i = 0; i <= 44; i++) { const a = i * 0.52, p = [31 + Math.sin(a) * 5 + (44 - i) * 0.03, 57 - i]; if (old) rod(old[0], old[1], p[0], p[1], 1, 1, Math.cos(a) > 0 ? 9 : 0, M.stem); old = p; }
      for (const [x, y, z] of [[60, 57, 6], [62, 61, 8], [3, 59, 6]]) { vine([31, 58, (x + 31) / 2, y - 9, x, y], 1.1, 0.6, z, M.stem, 14); for (let i = 0; i < 9; i++) { const a = i * 0.8, r = 3 - i * 0.28; dot(x - 3 + Math.cos(a) * r, y - 5 + Math.sin(a) * r, z, 0, -0.5, M.stem, 0.2); } leaf((x + 31) / 2, y - 5, x > 31 ? -0.7 : -2.4, 7, 2.8, z + 2, M.leaf); }
      for (const [x, y, a, l] of [[35, 47, -0.2, 14], [27, 49, -2.9, 14], [36, 36, 0.1, 11], [26, 37, -2.7, 11], [37, 53, 0.25, 13], [25, 28, -2.6, 9], [38, 25, 0.4, 8], [24, 54, 2.9, 12]]) leaf(x, y, a + Math.sin(t * 1.1 + x) * 0.05, l, l * 0.36, 11, M.leaf);
      const bell = (x, y, r, z) => { rod(x - r * 0.5, y + r * 1.5, x, y, 0.9, r * 0.55, z, M.bloom, () => -0.1); ball(x, y, z + 3, r, r * 0.82, M.bloom, (u, v) => { const d = Math.hypot(u, v), a = Math.atan2(v, u); return (d < 0.28 ? 0.55 : 0.22 - d * 0.42) + (Math.abs(Math.sin(a * 2.5)) < 0.2 ? 0.2 : 0); }); ball(x, y + 0.5, z + 15, r * 0.16, r * 0.16, M.fruit, () => 0.4); };
      bell(43 + w, 17, 9, 16); bell(18 + w, 24, 6.5, 16); bell(33 + w, 8, 5, 14);
    },
    // Мухоловка: зубастая ловушка на стебле. shut 0–1 — насколько захлопнута, внутри шевелится добыча
    trap(t, shut = 0) {
      const w = shut ? 0 : Math.sin(t * 1.2) * 0.8, chew = shut ? Math.sin(t * 6) * 0.6 : 0;
      for (const [a, l, z] of [[-2.9, 20, 2], [-0.2, 21, 2], [-2.5, 17, 3], [-0.62, 16, 1], [2.95, 15, 6], [0.15, 17, 6]]) leaf(29, 57, a, l, l * 0.26, z, M.leaf);
      vine([29, 58, 14, 46, 21 + w, 31], 2.6, 2, 8, M.stem, 14); vine([28, 57, 10, 54, 9, 41], 1.5, 1.1, 5, M.stem); vine([31, 57, 46, 56, 50, 47], 1.5, 1.1, 5, M.stem);
      // Половинки: снаружи зелёные, внутри красные, по краю зубцы
      const jaw = (x, y, size, gap, turn, z) => { for (const side of [-1, 1]) {
        const a = turn + side * gap, c = Math.cos(a), s = Math.sin(a), cx = x + c * size, cy = y + s * size, nx = -s * side, ny = c * side, thick = size * 0.38;
        ball(cx + nx * thick * 0.5, cy + ny * thick * 0.5, z, size * 1.08, thick, M.leaf, (u, v) => (Math.sin(u * 13) > 0.75 ? -0.14 : 0), a);
        if (gap > 0.25) ball(cx - nx * thick * 0.15, cy - ny * thick * 0.15, z + 5, size * 0.95, thick * 0.62, M.maw, (u, v) => (hash(Math.floor(u * 9), Math.floor(v * 5)) > 0.8 ? 0.2 : 0), a);
        for (let i = 0; i < 9; i++) { const k = 0.35 + i * 0.205, long = size * (gap > 0.25 ? 0.34 : 0.26), bx = x + c * size * k - nx * 0.6, by = y + s * size * k - ny * 0.6; rod(bx, by, bx - nx * long + c * long * 0.45, by - ny * long + s * long * 0.45, 0.8, 0.4, z + 12, M.pale, () => 0.15); }
      } ball(x, y, z + 3, size * 0.24, size * 0.3, M.stem); };
      jaw(21 + w, 29, 16, 0.62 - 0.5 * shut + chew * 0.05, -0.16, 12); jaw(9, 40, 5.5, 0.5, -1.9, 7); jaw(50, 46, 5.5, 0.5, -0.9, 7);
      if (shut) { ball(37 + chew, 26, 15, 7, 6.5, M.leaf, () => 0.05, -0.16); glow(51, 30 + ((t * 6 / TAU) % 1) * 8, 'dew', 1); }
    },
    // Дождевик: гриб с порошком спор. ripe 0–1 — насколько созрел: растёт, белеет и начинает дымить
    puff(t, ripe = 1) {
      const swell = 1 + Math.sin(t * 2.4) * 0.025 * ripe, warts = (n) => (u, v) => { const a = Math.floor(u * n), b = Math.floor(v * n), d = Math.hypot(u * n - a - 0.5, v * n - b - 0.5); return d < 0.32 ? 0.16 : d < 0.45 ? -0.16 : 0; };
      ball(32, 58, 2, 24, 3, M.moss); for (let i = 0; i < 9; i++) leaf(12 + i * 5, 59, -1.57 + (i - 4) * 0.13 + Math.sin(t * 1.2 + i) * 0.05, 7 + hash(i, 4) * 8, 1.5, i % 2 ? 1 : 26, M.leaf);
      const body = (x, y, q, z) => { rod(x, 59, x, y + q * 0.5, q * 0.62, q * 0.7, z - 4, M.bark); ball(x, y, z, q, q * 0.92, ripe > 0.9 ? M.pale : M.moss, warts(5)); };
      const R = (8 + 10 * ripe) * swell; body(33, 57 - R * 0.95, R, 10); body(13, 53, 3 + 3.5 * ripe, 8); body(52, 52, 3 + 4.5 * ripe, 12);
      if (ripe > 0.9) { const y = 57 - R * 1.82; ball(33, y + 1.5, 30, 4, 1.9, M.bark, () => -0.45); for (let i = 0; i < 9; i++) { const p = (t * 2.4 / TAU + i / 9) % 1; if (p < 0.85) dot(33 + (hash(i, 1) - 0.5) * 15 * p, y - p * 13, 40, -0.3, -0.4, M.pale, 0.15 - p * 0.35); } for (const x of [27, 38]) { let y0 = 34; for (let i = 0; i < 7; i++) { dot(x + Math.round((hash(i, x) - 0.5) * 2), y0 + i, 36, 0, 0, M.bark, -0.1); } } }
    },
    // Мята: куст с зубчатыми листьями и сиреневыми колосками, над ним поднимается прохлада
    mint(t) {
      ball(32, 58, 0, 20, 3, M.moss);
      for (const [x, y, z] of [[14, 30, 2], [50, 28, 3], [23, 17, 6], [42, 15, 7], [32, 23, 14]]) {
        const w = Math.sin(t * 1.2 + x) * 1.2, p = [32 + (x - 32) * 0.35, 58, 32 + (x - 32) * 0.7, 42, x + w, y]; vine(p, 1.5, 0.9, z, M.stem, 10);
        for (let i = 1; i < 6; i++) { const [u, v] = curve(p, i / 6), l = 12.5 - i * 1.3; for (const s of [0, 1]) leaf(u, v, (s ? Math.PI + 0.25 : -0.25) + (s ? 1 : -1) * i * 0.05 + w * 0.03, l, l * 0.36, z + 3 + i, M.mint, 0.14); }
        for (let i = 0; i < 5; i++) for (const s of [-1, 0, 1]) ball(x + w + s * (2.6 - i * 0.4), y - i * 2.1 + Math.abs(s) * 0.6, z + 8 - Math.abs(s), 1.5, 1.2, M.bloom, () => 0.12 - i * 0.05);
      }
      for (let i = 0; i < 6; i++) { const p = (t * 1.2 / TAU * 2 + i / 6) % 1; if (p < 0.9) glow(12 + hash(i, 5) * 40 + Math.sin(p * 6 + i) * 2, 46 - p * 40, 'dew', p < 0.5 ? 2 : 1); }
    },

    // Динамо: полевой генератор — маховик, медные обмотки, изоляторы с дугой
    dynamo(t) {
      plate(6, 53, 52, 7, 6, M.dark, { cut: 2 }); plate(9, 51, 46, 4, 9, M.steel); bolts([[12, 56], [22, 56], [42, 56], [52, 56]], 20);
      plate(28, 25, 27, 27, 5, M.steel, { cut: 3 }); plate(31, 28, 21, 5, 8, M.dark); for (let i = 0; i < 6; i++) plate(32 + i * 3.4 | 0, 28, 1, 5, 10, M.steel); plate(32, 47, 20, 3, 8, M.paint, { skin: (x, y) => ((x + y) % 6 < 3 ? 0.35 : -0.4) });
      for (let k = 0; k < 2; k++) plate(32 + k * 11, 35, 9, 11, 9, M.copper, { round: true, skin: (x, y) => (y % 2 >= 1 ? -0.24 : y % 2 ? 0.02 : 0.14) });
      wheel(20, 38, 14, 14, M.steel, -t * TAU * 5 / 18, { hole: 0.72, spokes: 6 }); wheel(20, 38, 4, 20, M.paint, 0); dot(20, 38, 30, -0.5, -0.5, M.chrome, 0.2); plate(15, 49, 10, 5, 16, M.dark, { cut: 1 });
      wire([53, 44, 62, 50, 57, 57], 12, M.copper, 1); wire([54, 34, 63, 38, 58, 56], 11, M.dark, 1);
      for (const x of [35, 48]) { for (let i = 0; i < 4; i++) ball(x, 23 - i * 3, 9, 3 - i * 0.3, 1.5, M.chrome); rod(x, 12, x, 9, 1.2, 1.2, 9, M.copper); glow(x, 8, 'arc'); }
      let y = 8; for (let x = 36; x < 48; x++) { y = clamp(y + Math.round((hash(x, Math.floor(t * 14)) - 0.5) * 4), 3, 12); glow(x, y, 'arc', 2); glow(x, y + 1, 'arc', 0); } glow(51, 27, 'red', 1 + (Math.floor(t * 2) % 2));
      plate(10, 20, 4, 6, 3, M.dark); for (let i = 0; i < 3; i++) ball(11 + i, 19 - ((t * 5 + i * 5) % 15), 1, 1.5, 1.2, M.dark);
    },
    // Жестянка: дешёвый разведчик из бочки, колени назад, как у птицы
    tin(t) {
      const s = t * 9, bob = Math.abs(Math.sin(s)) * 1.4;
      for (const [p, z, x] of [[Math.PI, 1, 37], [0, 16, 32]]) { const f = Math.sin(s + p) * 8, h = Math.max(0, Math.cos(s + p)) * 5, hip = 37 - bob, kx = x + 7 + f * 0.35, ky = 46 - h * 0.4, ax = x + f, ay = 57 - h; rod(x, hip, kx, ky, 2.2, 1.6, z, M.steel); rod(kx, ky, ax + 1, ay - 1, 1.5, 1.1, z, M.dark); rod(x + 2, hip + 1, kx + 1, ky - 1, 0.7, 0.7, z + 3, M.chrome); ball(kx, ky, z + 2, 2.2, 2.2, M.paint); plate(Math.round(ax - 5), Math.round(ay), 8, 3, z + 2, M.steel, { cut: 1 }); }
      const y = Math.round(16 - bob);
      plate(23, y + 4, 21, 21, 8, M.steel, { round: true, cut: 2, skin: (x, v) => (v % 7 < 0.5 ? -0.3 : v % 7 < 1 ? 0.2 : 0) }); plate(23, y + 13, 21, 6, 9, M.paint, { round: true, skin: (x, v) => (smooth(x * 0.5, v * 0.6 + 3) > 0.62 ? -0.45 : 0) });
      plate(25, y, 17, 5, 7, M.dark, { round: true, cut: 2 }); plate(20, y + 6, 11, 5, 16, M.dark, { cut: 1 }); glow(22, y + 8, 'amber', 2); glow(23, y + 8, 'amber', 1); glow(24, y + 8, 'amber', 0); glow(21, y + 8, 'amber', 1);
      plate(42, y + 6, 7, 13, 5, M.dark, { cut: 1 }); plate(43, y + 8, 5, 2, 8, M.copper); wire([45, y + 18, 50, y + 25, 38, y + 24], 14); rod(41, y, 46, y - 11, 0.7, 0.5, 4, M.steel); glow(46, y - 12, 'red', 1);
      const c = Math.sin(s) * 1.5; rod(30, y + 16, 21, y + 21 + c, 1.8, 1.4, 20, M.steel); rod(21, y + 21 + c, 12, y + 17 + c, 1.4, 1.1, 20, M.dark); ball(21, y + 21 + c, 21, 2, 2, M.paint); rod(12, y + 17 + c, 6, y + 13 + c, 1.2, 0.6, 21, M.chrome); rod(12, y + 17 + c, 6, y + 20 + c, 1.2, 0.6, 21, M.chrome); bolts([[27, y + 23], [39, y + 23]], 30);
    },
    // Каток: гусеничный тяжеловес, вал с шипами ломает всё на пути
    roller(t) {
      plate(28, 45, 35, 15, 6, M.dark, { cut: 5 }); for (let i = 0; i < 4; i++) wheel(33 + i * 8.3, 53, 4, 10, M.steel, -t * TAU * 3 / 8, { hole: 0.65, spokes: 4 }); for (let i = 0; i < 8; i++) { const x = Math.floor(31 + (i + t) * 3.625 % 29); { dot(x, 45, 12, 0, -0.8, M.steel, 0.1); dot(x + 1, 45, 12, 0, -0.8, M.steel, 0); dot(x, 59, 12, 0, 0.3, M.steel, 0); } }
      const rust = (x, y) => (smooth(x * 0.28 + 2, y * 0.33) > 0.6 ? -0.42 : 0);
      plate(28, 24, 34, 21, 8, M.paint, { cut: 3, skin: rust }); plate(30, 40, 31, 4, 11, M.paint, { skin: (x, y) => ((x + y) % 8 < 4 ? 0.4 : -0.55) }); plate(48, 27, 11, 11, 11, M.dark, { cut: 1 }); for (let i = 0; i < 4; i++) plate(49, 29 + i * 2, 9, 1, 13, M.steel); dot(44, 27, 14, 0, 0, M.dark, -0.3); for (let y = 25; y < 40; y++) dot(45, y, 12, 0.7, 0, M.dark, 0); bolts([[31, 27], [42, 27], [31, 37], [42, 37], [60, 27]], 20);
      plate(32, 13, 17, 12, 10, M.steel, { cut: 3 }); plate(30, 17, 13, 4, 13, M.dark, { cut: 1 }); for (let i = 0; i < 6; i++) glow(32 + i, 18, 'amber', i < 2 ? 2 : i < 4 ? 1 : 0); plate(51, 8, 4, 17, 5, M.steel, { round: true }); plate(56, 11, 4, 14, 4, M.steel, { round: true }); plate(50, 7, 6, 2, 6, M.dark); plate(55, 10, 6, 2, 6, M.dark);
      for (let i = 0; i < 4; i++) { const p = (t * 0.5 + i / 4) % 1; for (let k = 0; k < 7; k++) if (hash(k, i) > p) dot(53 + p * 7 + hash(k, 8 + i) * 5 - 2, 6 - p * 8 + hash(i, k) * 3, 1, 0, -0.2, M.dark, 0.15); }
      rod(17, 43, 34, 32, 2.4, 2.8, 18, M.steel); rod(22, 45, 36, 40, 1.4, 1.8, 17, M.chrome); wheel(17, 43, 16, 14, M.steel, -t * TAU / 10, { teeth: 15 }); wheel(17, 43, 11, 16, M.dark, -t * TAU / 10, { hole: 0.85, spokes: 5 }); ball(17, 43, 22, 4, 4, M.paint); dot(16, 42, 40, -0.5, -0.5, M.chrome, 0.3);
      for (let i = 0; i < 40; i++) { const a = hash(i, 1) * TAU, r = 12 + hash(i, 2) * 4; dot(17 + Math.cos(a) * r, 43 + Math.sin(a) * r, 24, 0.2, 0.2, M.bark, -0.05); }
    },
    // Прыгун: узкий корпус на поршневых ногах. air 0–1 — насколько ноги распрямились
    hopper(t, air = 0.5 + 0.5 * Math.sin(t * 4)) {
      const y = Math.round(28 - air * 12);
      for (const [x, z] of [[40, 1], [33, 15]]) { const hx = x, hy = y + 9, fx = x - 2, fy = 57, kx = x + 14 - air * 7, ky = (hy + fy) / 2 - 3 + air * 2; rod(hx, hy, kx, ky, 3.4, 2.2, z, M.paint, (k, d, a, b) => (smooth(a * 0.4, b * 0.4) > 0.6 ? -0.35 : 0)); rod(kx, ky, fx + 3, fy - 3, 1.9, 1.5, z, M.steel); rod(hx + 1, hy + 5, (kx + fx) / 2 + 3, (ky + fy) / 2, 1, 1, z + 4, M.chrome); ball(kx, ky, z + 3, 2.8, 2.8, M.dark); dot(kx, ky, z + 9, -0.5, -0.5, M.chrome, 0.2); rod(fx + 3, fy - 2, fx - 7, fy + 1, 1.5, 1.1, z + 2, M.steel); rod(fx + 3, fy - 2, fx + 8, fy + 1, 1.4, 0.8, z + 2, M.steel); }
      ball(34, y + 3, 9, 16, 7.5, M.steel, (u, v, px) => (px % 8 < 0.5 ? -0.32 : px % 8 < 1 ? 0.15 : 0), -0.08); ball(38, y, 11, 11, 5, M.paint, (u, v, px, py) => (smooth(px * 0.35, py * 0.4) > 0.6 ? -0.4 : 0), -0.05); plate(15, y + 2, 11, 5, 24, M.dark, { cut: 2 }); for (let i = 0; i < 4; i++) glow(17 + i, y + 4, 'amber', i < 2 ? 2 : 1); glow(23, y + 5, 'red', 1);
      for (const k of [0, 1]) { plate(47, y - 1 + k * 5, 8, 4, 14, M.dark, { barrel: true }); if (air > 0.55) { glow(56, y + k * 5, 'amber', 1); glow(57, y + 1 + k * 5, 'amber', 0); } } wire([28, y + 9, 34, y + 16, 42, y + 9], 25); wire([30, y + 9, 38, y + 13, 46, y + 7], 25, M.copper); rod(43, y - 4, 49, y - 12, 0.6, 0.5, 6, M.steel); ball(33, y + 9, 26, 3, 3, M.dark); dot(32, y + 8, 40, -0.6, -0.6, M.chrome, 0.2);
    },
    // Дрон: четыре винта и захват под брюхом. Висит высоко, на земле только тень
    drone(t) {
      const y = 24 + Math.sin(t * 3) * 1.5, blade = (x, h, z, p) => { rod(x, h, x, h - 4, 1.2, 0.9, z, M.dark); const w = 11 * Math.abs(Math.cos(t * 21 + p)) + 2; rod(x - w, h - 5, x + w, h - 5, 0.8, 0.8, z + 1, M.chrome); rod(x - 12, h - 4.4, x + 12, h - 4.4, 0.35, 0.35, z, M.steel); ball(x, h - 5, z + 2, 1.7, 1.3, M.paint); };
      rod(32, y, 20, y - 7, 1.6, 1.3, 1, M.dark); rod(32, y, 47, y - 7, 1.6, 1.3, 1, M.dark); blade(20, y - 6, 1, 1); blade(46, y - 6, 1, 2);
      rod(30, y + 1, 15, y + 1, 1.9, 1.5, 12, M.steel); rod(36, y + 1, 50, y + 1, 1.9, 1.5, 12, M.steel); blade(14, y + 1, 14, 0); blade(50, y + 1, 14, 3);
      ball(33, y + 2, 9, 12, 7.5, M.steel, (u, v, px) => (px % 6 < 0.5 ? -0.3 : 0)); ball(35, y - 1.5, 13, 9, 4.5, M.paint, (u, v, px, py) => (smooth(px * 0.4, py * 0.4) > 0.6 ? -0.4 : 0)); bolts([[40, Math.round(y + 4)], [29, Math.round(y - 3)]], 30);
      ball(23, y + 4, 18, 4.2, 4.2, M.dark); glow(21, y + 4, 'amber', 2); glow(22, y + 4, 'amber', 2); glow(21, y + 5, 'amber', 1); glow(23, y + 5, 'amber', 0); glow(44, y + 2, 'red', 1 + Math.floor(t * 3 / TAU * 4) % 2);
      rod(34, y + 8, 34, y + 13, 1.3, 1.1, 8, M.dark); for (const s of [-1, 1]) { rod(34, y + 13, 34 + s * 5, y + 16, 1.2, 1, 9, M.steel); rod(34 + s * 5, y + 16, 34 + s * 3, y + 21, 1, 0.5, 9, M.chrome); } wire([28, y + 8, 27, y + 14, 33, y + 12], 12, M.copper);
    },
    // Сварщик: тележка с баллонами, маска и горелка. work — чинит, на конце горелки дуга
    weld(t, work) {
      const bob = Math.sin(t * 6) * 0.5, y = Math.round(27 + bob);
      for (const [x, z] of [[24, 14], [40, 14], [31, 1], [48, 1]]) wheel(x, 53, 6.5, z, M.dark, -t * 2, { hole: 0.65, spokes: 4 }); plate(19, 44, 34, 6, 10, M.steel, { cut: 2 }); plate(21, 46, 30, 2, 12, M.paint, { skin: (x, v) => ((x + v) % 6 < 3 ? 0.35 : -0.45) });
      for (const [x, m] of [[42, M.paint], [49, M.copper]]) { plate(x, y - 4, 7, 21, x > 45 ? 6 : 8, m, { round: true, cut: 2 }); plate(x + 2, y - 7, 3, 3, 8, M.chrome, { round: true }); plate(x, y + 4, 7, 2, 10, M.dark, { round: true }); }
      wire([45, y - 7, 34, y - 16, 27, y + 8], 22, M.dark, 0.9); wire([52, y - 7, 60, y + 6, 50, 47], 12, M.copper, 0.8);
      plate(25, y + 2, 17, 16, 9, M.steel, { round: true, cut: 2 }); plate(27, y + 12, 13, 5, 12, M.bark, { round: true });
      ball(32, y - 4, 12, 8, 8, M.dark); plate(22, y - 11, 11, 14, 22, M.steel, { cut: 3 }); plate(23, y - 7, 8, 4, 24, M.dark); for (let i = 0; i < 6; i++) glow(24 + i, y - 5, work ? 'arc' : 'amber', i < 3 ? 1 : 0);
      const h = work ? Math.sin(t * 12) * 0.8 : 1.5; rod(28, y + 7, 18, y + 12 + h, 2.2, 1.7, 26, M.steel); ball(18, y + 12 + h, 28, 2.3, 2.3, M.paint); rod(18, y + 12 + h, 10, y + 8 + h, 1.6, 1.3, 27, M.dark); rod(10, y + 8 + h, 5, y + 11 + h, 1.1, 0.6, 28, M.copper);
      if (work) { const k = Math.round(t * 24); for (let i = 0; i < 12; i++) { const a = hash(i, k) * TAU, d = hash(i + 20, k) * 6; glow(5 + Math.cos(a) * d, y + 13 + h + Math.sin(a) * d, i % 3 ? 'arc' : 'amber', i % 2 ? 2 : 1); } for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) glow(4 + i, y + 12 + h + j, 'arc', 2); } else glow(4, y + 12 + h, 'amber', 1);
    },
    // Лучемёт: линза на четырёх ногах, медная катушка копит заряд. fire 0–1 — вспышка выстрела
    beam(t, fire = 0) {
      const s = t * 7, bob = Math.sin(s * 2) * 0.6, y = 27 + bob, back = fire * 3;
      for (const [x, z, p] of [[40, 1, 0], [27, 1, Math.PI], [45, 15, Math.PI], [31, 15, 0]]) { const go = Math.sin(s + p) * 4, up = Math.max(0, Math.cos(s + p)) * 3, side = x > 35 ? 1 : -1, kx = x + side * 9 + go * 0.5, ky = y + 9 - up * 0.5, ax = x + side * 11 + go, ay = 58 - up; rod(x, y + 11, kx, ky, 2, 1.6, z, M.steel); rod(kx, ky, ax, ay, 1.6, 0.8, z, M.dark); ball(kx, ky, z + 2, 2.1, 2.1, M.paint); }
      ball(36, y + 9, 10, 11, 6, M.steel, (u, v, px) => (px % 7 < 0.5 ? -0.3 : 0)); plate(30, Math.round(y + 3), 12, 5, 12, M.dark, { cut: 1 });
      const x = 14 + back, v = Math.round(y - 9); plate(x + 14, v, 27, 14, 14, M.paint, { barrel: true, cut: 3, skin: (a, b) => (smooth(a * 0.35, b * 0.4) > 0.62 ? -0.4 : 0) }); for (let i = 0; i < 5; i++) plate(x + 17 + i * 3.4, v - 1, 2, 16, 17, M.copper, { barrel: true });
      plate(x + 4, v + 3, 12, 8, 13, M.steel, { barrel: true }); ball(x + 3, v + 7, 18, 3, 6.5, M.chrome); ball(x + 1.5, v + 7, 20, 2, 5, M.dark); const charge = Math.max(fire, 0.5 + 0.5 * Math.sin(s)); for (let i = -3; i <= 3; i++) { glow(x + 1, v + 7 + i, 'arc', Math.abs(i) < 1 + charge * 2 ? 2 : 0); glow(x, v + 7 + i, 'arc', Math.abs(i) < charge * 2 ? 1 : 0); }
      if (fire > 0.3) for (let i = 0; i < 16; i++) { const a = Math.PI + (hash(i, 3) - 0.5) * 2.2, d = hash(i, 7) * 11 * fire; glow(x - 1 + Math.cos(a) * d, v + 7 + Math.sin(a) * d, 'arc', d < 5 ? 2 : 1); }
      plate(48, v - 5, 6, 5, 12, M.dark, { cut: 1 }); glow(50, v - 3, 'red', 1); rod(38, v, 41, v - 9, 0.6, 0.5, 6, M.steel); wire([52, v + 9, 58, v + 20, 44, y + 11], 13, M.copper, 0.9);
    },
  };

  // Свет: вечернее солнце слева сверху. Яркость округляется до цвета палитры
  const LX = -0.5, LY = -0.68, LZ = 0.54;
  function draw(id, t, state) {
    Z.fill(-99); WHAT.fill(null); LIT.fill(null); ART[id](t, state);
    const out = new Uint8ClampedArray(N * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, m = WHAT[i]; if (!m) continue; let c = LIT[i];
      if (!c) {
        const nx = NX[i], ny = NY[i], nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)), lit = nx * LX + ny * LY + nz * LZ, n = m.ramp.length; let v = 0.25 + 0.54 * Math.max(0, lit) + ADD[i] * 0.62 + (smooth(x * 0.45 / K + 3, y * 0.45 / K) - 0.5) * m.rough + (hash(x, y) - 0.5) * m.rough * 0.3 - Math.max(0, y / K - 40) * 0.003;
        v += m.shine * 0.55 * Math.pow(Math.max(0, 2 * lit * nz - LZ), 9);
        const up = y ? Z[i - S] : -99, left = x ? Z[i - 1] : -99, right = x < S - 1 ? Z[i + 1] : -99, down = y < S - 1 ? Z[i + S] : -99, z = Z[i]; // у соседнего куска впереди — тень, у силуэта — контур и солнечная кромка
        if (up - z > 2.5 && up < 90) v -= 0.17; if (left - z > 2.5 && left < 90) v -= 0.13; if (right < -90 || down < -90) v -= 0.2; else if (up < -90 || left < -90) v += 0.09;
        c = m.ramp[clamp(Math.floor((v + BAYER[(y & 3) * 4 + (x & 3)] * 0.075) * n), 0, n - 1)];
      }
      out.set(c, i * 4); out[i * 4 + 3] = 255;
    }
    // Тёмный контур отделяет бойца от поля. Тонкие реснички не обводим: они слиплись бы в пятно
    for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; if (WHAT[i]) continue; for (const n of [i - 1, i + 1, i - S, i + S]) if (WHAT[n] && WHAT[n] !== M.red && !LIT[n]) { out.set([16, 22, 30, 215], i * 4); break; } }
    return out;
  }

  // Кадры для игры: [боец, сколько кадров, длина петли в секундах, состояние]. Движения подобраны так, что последний кадр переходит в первый
  const LOOPS = { dew: [['dew', 12, TAU / 1.3]], spit: [['spit', 10, Math.PI], ['spit', 3, 0, (i) => 1 - i / 3]], shelf: [0, 0.35, 0.65, 0.95].map((h) => ['shelf', 4, TAU / 0.8, () => h]), web: [['web', 12, TAU / 1.1]],
    trap: [['trap', 10, TAU / 1.2], ['trap', 6, TAU / 6, () => 1]], puff: [['puff', 10, TAU / 2.4], ...[0, 0.3, 0.6].map((k) => ['puff', 3, TAU / 1.2, () => k])], mint: [['mint', 12, TAU / 1.2]],
    dynamo: [['dynamo', 24, 3]], tin: [['tin', 10, TAU / 9]], roller: [['roller', 20, 2]], hopper: [['hopper', 10, TAU / 4], ['hopper', 1, 0, () => 1]],
    drone: [['drone', 12, TAU / 3]], weld: [['weld', 8, Math.PI / 2, () => 0], ['weld', 8, Math.PI / 2, () => 1]], beam: [['beam', 10, TAU / 7], ['beam', 3, 0, (i) => 1 - i / 3]] };

  window.GARDEN_ART = { LOOPS, K, SIZE: S, FOOT: 59, draw, hash, smooth, BAYER,
    list: [['dew', 'Росянка'], ['spit', 'Огурец'], ['shelf', 'Баобаб'], ['web', 'Вьюнок'], ['trap', 'Мухоловка'], ['puff', 'Дождевик'], ['mint', 'Мята'], ['dynamo', 'Динамо'], ['tin', 'Жестянка'], ['roller', 'Каток'], ['hopper', 'Прыгун'], ['drone', 'Дрон'], ['weld', 'Сварщик'], ['beam', 'Лучемёт']] };
})();
