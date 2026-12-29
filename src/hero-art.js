// Рисунки сцены «Полёт в космосе»: герой, мусор, камни и Нян-кэт, по пикселям. Готовых картинок нет.
// Все лежат в одной текстуре клетками 40 × 40. Число в четвёртом канале: 0 — пусто, 1 — цвет как есть, 2 — цвет из палитры (яркость, доля белого)
(function () {
  'use strict';
  const CELL = 40, COLS = 8, ROWS = 4;
  const INK = { k: [0.004, 0.016, 0.022], K: [0.02, 0.05, 0.062], w: [0.95, 0.97, 1], g: [0.32, 0.34, 0.38], G: [0.1, 0.11, 0.14], r: [0.8, 0.06, 0.07], R: [0.35, 0.02, 0.04], b: [0.04, 0.16, 0.6], B: [0.12, 0.42, 0.95], y: [0.95, 0.6, 0.08], o: [0.42, 0.17, 0.05], O: [0.2, 0.07, 0.025], e: [0.9, 0.62, 0.3], p: [0.88, 0.27, 0.56], m: [0.8, 0.06, 0.35], s: [0.9, 0.24, 0.26], Y: [0.6, 0.26, 0.02], a: [0.85, 0.2, 0.02], c: [0.03, 0.12, 0.24] };
  const TINT = { 1: [0.06, 0], 2: [0.15, 0], 3: [0.31, 0.05], 4: [0.56, 0.18], 5: [0.78, 0.8] };

  // Мусор: строка — ряд пикселей, точка — пусто
  const CAN = '.gwwwwg. gGGGGGGg gwwwwwwg rrrrrrrR rwrrrrrR rwwwwwwR rwrrrrrR rwwwwwwR rrrrrrrR gwwwwwwg .gGGGGg.';
  const BOOT = '.oooooo..... .oeeeeO..... .ooooeO..... .ooooOO..... .ooooeO..... .ooooOO..... .oooooooo... .oooooooooo. .oooooooooOO .OOOOOOOOOOO .kkk.kkkkkkk';
  const WRENCH = '.gg....gg. gwg....gwg gwg....gwg gwwg..gwwg .gwwwwwwg. ..gwwwwg.. ...gwwg... ...gwGg... ...gwGg... ...gwGg... ...gwGg... ...gwwg... ..gwwwwg.. ..gwGGwg.. ..gwwwwg.. ...gggg...';
  const SATELLITE = '............ww............ ...........wrrw........... ............gg............ bbbbbbbb..gwwwwg..bbbbbbbb bBbBbBbB..wwyyyg..bBbBbBbB bBbBbBbBggwyyyyGggbBbBbBbB bbbbbbbb..wwyyyG..bbbbbbbb bBbBbBbB..gwwwgG..bBbBbBbB bBbBbBbBggwwwggGggbBbBbBbB bbbbbbbb..gGGGGg..bbbbbbbb ............gg............ ..........gwwwwg.......... ...........gwwg........... ............yy............';
  const STAR = '.....4..... .....4..... ....454.... ....454.... 34445554443 .345555543. ..3455543.. ..3455543.. .345444543. .343...343. .3.......3.';
  const STAR2 = '........... .....4..... .....5..... ....454.... .344555443. ..3455543.. ...35553... ..3455543.. ..343.343.. ..3.....3.. ...........';
  // То, что зритель ставит щелчком: пёсик в скафандре, банка колы, резиновая уточка, а пончик рисуется формулой
  const DOG = '......ggggggg...... ....ggcccccccgg.... ...gcoocccccoocg... ..gccoeocccoeoccg.. ..gccoeeeeeeeoccg.. .gcccoeeeeeeeocccg. .gcwceekeeekeecccg. .gcwceeeeeeeeecccg. .gccceewwkwweecccg. ..gccewwkkkwweccg.. ..gcccewwswwecccg.. ...gcccewswecccg... ....ggcccccccgg.... ...wwgggggggggww... ..wwwwwwwwwwwwwww.. .wwgwwBBBBBBBwwgww. .wwgwwBrByBwBwwgww. .kkgwwBBBBBBBwwgkk. ....wwwwwwwwwww.... ....wwwwgggwwww.... ....gwwg...gwwg.... ....kkkk...kkkk....';
  const COLA = '..gggggggg.. .gwwwwwwwwg. .GGGGGGGGGG. rwrrrrrrrrrR rwrrrrrrrwwR rwrrrrrwwwwR rwrrrwwwwwrR rwrwwwwwrrrR rrwwwwwrrrrR rwwwwrrrrrrR rwwrrrrrrrrR rwrrrrrrrrrR rwrrrrrrrrrR .GGGGGGGGGG. .gwwwwwwwwg. ..gggggggg..';
  const DUCK = '......yyyyy..... .....yyyyyyy.... .....ykyyyyy.... ..aaayyyyyyy.... ...aayyyyyyy.... .....yyyyyy....y ....yyyyyyyy..yy ..yyyyyyyyyyyyyy .yyyyyyYYYYyyyyy .yyyyyyyyyyYyyyy .yyyyyyYYYYyyyyy ..yyyyyyyyyyyyY. ...YYYYYYYYYYY..';
  // Глаза: крестик и черта, как на рисунке
  const EYES = '..www...www.. .wkkkw.wkkkw. wkwkwkwkkkkkw wkkwkkwwwwwww wkwkwkwkkkkkw .wkkkw.wkkkw. ..www...www..';
  const CAT = '..kk........kk.. .kggk......kggk. .kgggk....kgggk. .kggggkkkkggggk. .kggggggggggggk. kggggggggggggggk kgggwkggggwkgggk kgggkkggkgkkgggk kgssggggggggssgk kgssgkggkggkssgk .kgggkkkkkkkggk. ..kggggggggggk.. ...kkkkkkkkkk...';

  function build() {
    const a = new Float32Array(CELL * COLS * CELL * ROWS * 4), index = {}; let count = 0;
    const cell = (name, paint) => { // paint(put): put(x, y, буква) — от центра клетки, y вниз
      const n = count++, x0 = n % COLS * CELL, y0 = Math.floor(n / COLS) * CELL; index[name] = n;
      const at = (x, y) => (x < -20 || y < -20 || x > 19 || y > 19 ? -1 : ((y0 + 19 - y) * CELL * COLS + x0 + x + 20) * 4);
      const put = (x, y, ch) => { const i = at(x, y); if (i < 0) return; if (TINT[ch]) a.set([...TINT[ch], 0, 2], i); else a.set([...INK[ch], 1], i); };
      put.busy = (x, y) => { const i = at(x, y); return i >= 0 && a[i + 3] > 0; }; paint(put);
    };
    const stamp = (put, art, x0, y0) => art.split(' ').forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') put(x0 + x, y0 + y, ch); }));
    const middle = (art) => (put) => { const rows = art.split(' '); stamp(put, art, -Math.floor(rows[0].length / 2), -Math.floor(rows.length / 2)); };
    const rim = (put, ch) => { const list = []; for (let y = -20; y < 20; y++) for (let x = -20; x < 20; x++) if (!put.busy(x, y) && (put.busy(x - 1, y) || put.busy(x + 1, y) || put.busy(x, y - 1) || put.busy(x, y + 1))) list.push([x, y]); for (const [x, y] of list) put(x, y, ch); };
    const noise = (x, y, k = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };

    // Герой: круглая голова, куча угольной пыли вместо тела, толстые руки. pose — насколько руки прижаты потоком
    const hero = (pose) => (put) => {
      const coal = (x, y) => put(x, y, noise(x, y) > 0.86 ? 'K' : 'k');
      const arm = (x0, y0, x1, y1) => { for (let i = 0; i <= 24; i++) { const x = x0 + (x1 - x0) * i / 24, y = y0 + (y1 - y0) * i / 24; for (let b = -2; b <= 1; b++) for (let c = -2; c <= 1; c++) if (!((b === -2 || b === 1) && (c === -2 || c === 1))) coal(Math.round(x + b), Math.round(y + c)); } };
      const lx = -16 + pose * 2, ly = 1 + pose * 2, rx = 16 - pose * 2, ry = -2 + pose * 2;
      arm(-9, -11, lx, ly); arm(9, -12, rx, ry);
      for (let y = 0; y <= 13; y++) { const half = 5 + 11 * Math.pow(y / 13, 0.85) - (y > 11 ? (y - 11) * 2.5 : 0); for (let x = -18; x <= 17; x++) if (Math.abs(x + 0.5) < half + (noise(x, y, 1) - 0.5) * (y > 2 ? 1.8 : 0)) coal(x, y); }
      for (let y = -17; y <= 0; y++) for (let x = -9; x <= 8; x++) if (Math.hypot(x + 0.5, y + 8.5) < 8.4) coal(x, y);
      rim(put, '5');
      stamp(put, EYES, -7, -12);
      for (let x = -5; x <= 4; x++) put(x, x < -3 ? 0 : 1, 'w'); stamp(put, '.w. www www .ww .ww', -1, 2); // ворот и белый кулон
      const wx = Math.round(9 + (rx - 9) * 0.6), wy = Math.round(-12 + (ry + 12) * 0.6); for (const [i, j] of [[-2, 1], [-1, 1], [0, 0], [1, -1], [2, -1], [1, 0], [1, 1], [1, 2]]) put(wx + i, wy + j, 'w'); // повязка на руке
      for (const [x, y] of [[-19, 11], [-17, 13], [17, 12], [-12, 15], [-5, 16], [3, 15], [10, 16]]) put(x, y, '3');
    };
    for (let i = 0; i < 3; i++) cell('hero' + i, hero(i));

    // Камни: неровный круг, свет слева сверху, кратеры
    for (const [name, r] of [['pebble', 4], ['rock', 7], ['boulder', 11]]) for (let k = 0; k < 4; k++) cell(name + k, (put) => {
      const holes = Array.from({ length: Math.round(r / 2.4) }, (_, i) => { const t = noise(i, k, r) * 6.28, d = noise(i, k, r + 1) * r * 0.65; return [Math.cos(t) * d, Math.sin(t) * d, 0.8 + noise(i, k, r + 2) * r * 0.2]; });
      for (let y = -15; y < 15; y++) for (let x = -15; x < 15; x++) {
        const u = x + 0.5, v = y + 0.5, t = Math.atan2(v, u), edge = r * (1 + 0.1 * Math.sin(t * 3 + k * 2) + 0.08 * Math.sin(t * 5 + k * 5 + r)), d = Math.hypot(u, v); if (d > edge) continue;
        let light = 2.6 - (u + v) / r * 0.9 + (noise(x, y, k) - 0.5) * 0.6; if (d > edge - 1) light -= 0.7;
        for (const [hx, hy, hr] of holes) { const q = Math.hypot(u - hx, v - hy); if (q < hr) light -= 1.2; else if (q < hr + 1 && u + v > hx + hy) light += 0.6; }
        put(x, y, Math.max(1, Math.min(4, Math.round(light))));
      }
    });
    cell('star0', middle(STAR)); cell('star1', middle(STAR2));
    cell('comet', (put) => { for (let y = -5; y < 5; y++) for (let x = -5; x < 5; x++) { const d = Math.hypot(x + 0.5, y + 0.5); if (d < 4.6) put(x, y, d < 2.6 ? 5 : 4); } });
    cell('can', middle(CAN)); cell('boot', middle(BOOT)); cell('wrench', middle(WRENCH)); cell('satellite', middle(SATELLITE));
    const gift = (name, paint) => cell(name, (put) => { paint(put); rim(put, '5'); }); // светлый край, как у героя: сразу видно, что предмет ваш
    gift('dog', middle(DOG)); gift('cola', middle(COLA)); gift('duck', middle(DUCK));
    gift('donut', (put) => { for (let y = -9; y < 9; y++) for (let x = -9; x < 9; x++) { const u = x + 0.5, v = y + 0.5, d = Math.hypot(u, v), wave = 0.7 * Math.sin(Math.atan2(v, u) * 7); if (d > 8.7 || d < 2.8) continue; put(x, y, d > 7.4 + wave ? (v > 2 ? 'o' : 'e') : d < 3.7 ? 'o' : noise(x, y, 5) > 0.84 ? 'wyBr'[Math.floor(noise(x, y, 6) * 4)] : 'p'); } });
    // Нян-кэт летит вправо: печенье с глазурью, голова, хвост и лапы
    for (let f = 0; f < 2; f++) cell('cat' + f, (put) => {
      const box = (x, y, w, h, ch) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, ch); };
      stamp(put, f ? 'kk.... kggk.. .kggkk ..kkgg ....kk' : '....kk ..kkgg .kggkk kggk.. kk....', -18, f ? -3 : -1);
      for (const x of [-12, -6, 3, 9]) { box(x + f, 7, 4, 4, 'k'); box(x + 1 + f, 7, 2, 3, 'g'); }
      box(-12, -10, 21, 18, 'k'); box(-13, -9, 23, 16, 'k'); box(-12, -9, 21, 16, 'e'); box(-10, -8, 17, 14, 'p'); box(-11, -6, 19, 10, 'p');
      for (const [x, y] of [[-8, -6], [-3, -7], [2, -5], [-9, -1], [-5, -3], [-6, 2], [-2, 1], [-9, 4], [-1, 4]]) put(x, y, 'm');
      stamp(put, CAT, 1, -5 + f);
    });
    return { array: a, w: CELL * COLS, h: CELL * ROWS, index };
  }
  window.HERO_ART = { CELL, COLS, build };
})();
