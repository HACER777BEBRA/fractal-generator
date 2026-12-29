// Neurotale: сердечко с нейросетью внутри уклоняется от снарядов. Враги, реплики и рисунки свои.
// Правила боя, сеть и обучение — в neurotale-game.js, здесь ход сражения и рисование.
(function () {
  'use strict';
  const { FRAG, NOISE, strokes, sprites, figures, push } = KIT, { DT, TURN, DIRS, SEES, COS, SIN, COMES } = NEUROTALE;
  const LESSONS = 50, EVERY = 2; // тактов учёбы на шаг сцены (больше — сердечко проходило бы всех с первой попытки); такт боя — раз в 2 шага
  const TALK = 105, STRIKE = 50, DEAD = 130, WIN = 170; // длина пауз в шагах: реплика, удар по врагу, гибель, победа
  const ru = (v, n = 0) => v.toLocaleString('ru', { minimumFractionDigits: n, maximumFractionDigits: n }), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Буквы 5 × 7: семь строк, в каждой пять точек одним знаком 0–v
  const FONT = Object.fromEntries('Аehhvhhh Бvgguhhu Вuhhuhhu Гvgggggg Д6aaaavh Еvgguggv Ёavguggv Жlle4ell Зeh161he Иhhjlphh Йlhjlphh Кhikokih Л799999h Мhrllhhh Нhhhvhhh Оehhhhhe Пvhhhhhh Рuhhuggg Сehggghe Тv444444 Уhhhf1he Ф4ellle4 Хhha4ahh Цiiiiiv1 Чhhhf111 Шllllllv Щlllllv1 Ъo88e99e Ыhhhpllp Ьggguhhu Эeh171he Юilltlli Яfhhf59h 0ehjlphe 14c4444e 2eh1248v 3v2421he 426aiv22 5vgu11he 668guhhe 7v124888 8ehhehhe 9ehhf12c .00000cc ,0000c48 !4444404 ?eh12404 -000v000 *04lel40 /11248gg :0cc0cc0 Nhhpljhh Evgguggv Uhhhhhhe Ruhhukih Oehhhhhe Tv444444 Aehhvhhh Lggggggv Hhhhvhhh Puhhuggg'.split(' ').map((g) => [g[0], [...g.slice(1, 8)].map((c) => parseInt(c, 32))]));

  // Левая половина врага, правая — её отражение. # — тело, o — светлое, точка — пусто
  const FOES = [
    { name: 'ШУМ', kinds: ['rain', 'cross'], says: ['ШУМ ШУРШИТ. СМЫСЛА В ЭТОМ НЕТ.', 'ШУМ ПОВТОРИЛ СЕБЯ. СЛУЧАЙНО.'], art: '......## ....#### ...##### ..###### .###..## .###.o## .####### .####### .####o.o .#####o. .####### .####### .##.##.# .#...#..' },
    { name: 'ГРАДИЕНТ', kinds: ['walls', 'aimed'], says: ['ГРАДИЕНТ ЗНАЕТ, ГДЕ НИЗ. НИЗ ЗДЕСЬ.', 'ГРАДИЕНТ СДЕЛАЛ МАЛЕНЬКИЙ ШАГ К ТЕБЕ.'], art: '.......# .......# ......## ......## .....### .....#.. ....##.o ....##.o ....###. ...##### ..###ooo ..###### .####### ########' },
    { name: 'МИНИМУМ', kinds: ['ring', 'hunt'], says: ['ИЗ ЛОКАЛЬНОГО МИНИМУМА НЕ УХОДЯТ.', 'ТУТ УЮТНО. ОСТАНЬСЯ НАВСЕГДА.'], art: '##...... ##...... ##...... ###...oo ###..ooo ###..o.o ####.ooo ####..oo #####... ######## ##.##### ##..#### .####### ..######' },
    { name: 'ПЕРЕОБУЧЕНИЕ', kinds: ['fan', 'storm'], says: ['ОНО ВЫУЧИЛО ВСЕ ТВОИ ОШИБКИ НАИЗУСТЬ.', 'НОВОГО ОНО НЕ ВИДЕЛО. ПОРА УДИВИТЬ.'], art: '#..#...# ##.##.## ######## ###..### ##.oo.## ##.oo.## ###..### ######## #.##.### #.###### ##.o.o.o ###.o.o. .####### ..##..##' },
    { name: 'ВЫБРОС', kinds: ['giant', 'spike'], says: ['ОДИН ТАКОЙ, КАК Я, МЕНЯЕТ ВСЁ СРЕДНЕЕ.', 'РЕДКОЕ - НЕ ЗНАЧИТ НЕВОЗМОЖНОЕ. ЖДИ БЫСТРОГО.'], art: '.......# ......## .......# ........ .......# ...#..## ....#### .#.###.. ..####.o #####..o ..###### .#.####o ....#### ...#..##' },
    { name: 'ДРОПАУТ', kinds: ['blink', 'holes'], says: ['ПОГАСШИЙ СНАРЯД НЕ РАНИТ. НО ОН ЕЩЁ ЗАГОРИТСЯ.', 'НЕ ПРИВЫКАЙ К ОДНОМУ ПРОХОДУ. УЧИСЬ НАХОДИТЬ НОВЫЕ.'], art: '..###### .####### ######## ##...### ##.o.### ##...### ######## ####.### ###.oooo ######## .####### .##..##. .##..##. .##..##.' },
    { name: 'ВНИМАНИЕ', kinds: ['beams', 'stare'], says: ['Я СМОТРЮ ТОЛЬКО НА ВАЖНОЕ. СЕЙЧАС ВАЖНО ТЫ.', 'СНАЧАЛА ВЗГЛЯД, ПОТОМ УДАР. УСПЕЙ МЕЖДУ НИМИ.'], art: '...#..#. ....#..# ......## ....#### ..####.. .###...# ###..### ###..#oo .###.#oo ..####.# ....#### ......## ....#..# ...#..#.' },
    { name: 'РЕКУРСИЯ', kinds: ['split', 'back'], says: ['БОЛЬШАЯ БЕДА СОСТОИТ ИЗ МАЛЕНЬКИХ БЕД. СМОТРИ.', 'ОТ МЕНЯ НЕ УЙТИ ОДИН РАЗ. ВСЁ ВОЗВРАЩАЕТСЯ.'], art: '...##### ..###### .####### ###..### ###.o### ######## ###..... ##..#### ##.##o## ##.##### ##.##... ##..#### ###..... .#######' },
  ].map((f, id) => ({ ...f, id, hue: 0.1 + 0.17 * (id < 4 ? id : id - 3.5), dots: f.art.split(' ').flatMap((row, y) => [...row, ...[...row].reverse()].flatMap((c, x) => (c === '.' ? [] : [[x - 7.5, 6.5 - y, c === 'o' ? 1 : 0]]))) }));
  const HEART = '.##...##. ####.#### ######### ######### .#######. ..#####.. ...###... ....#....'.split(' ').flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [[x - 4, 3.5 - y]] : [])));
  const SHAPE = { rain: 0, cross: 1, walls: 2, aimed: 1, ring: 3, hunt: 4, fan: 0, storm: 2, giant: 0, spike: 1, blink: 2, holes: 2, stare: 1, split: 3, back: 4, hand: 5 };
  const LAST = 3; // «Переобучение» всегда в конце

  push({ id: 'neurotale', name: 'Neurotale', group: 'learn', duration: 90, pen: 'нажмите или проведите линию', glow: 0.12 }, {
    back: [FRAG + NOISE + 'uniform vec4 uBox; uniform float uHurt; void main(){ vec2 u = UV; float n = fbm(u*2.6 + uSeed, uTime*.05, 4), inside = step(abs(u.x - uBox.x), uBox.z)*step(abs(u.y - uBox.y), uBox.w); vec3 c = palette(uPhase + .1 + .08*n)*(.02 + .015*n)*(1. + uBass); outColor = vec4(mix(c, vec3(.004), inside*.92) + vec3(.35, .02, .04)*uHurt*smoothstep(.2, 1.1, length(u)), 1.); }'],
    // Квадратные точки: буквы, враги, сердечко. vB: цвет (меньше −1 — красный), доля белого, видимость, мерцание (меньше нуля — просто темнее)
    dot: sprites('vec3 c = vB.x < -1. ? vec3(.85, .0, .03) : bright(uPhase + vB.x); c = mix(c, vec3(1.), vB.y); c *= vB.w < 0. ? 1. + vB.w : 1. - vB.w*(.5 + .5*noise(vec3(vA.xy*90., uTime*9.))); outColor = vec4(c*vB.z, vB.z);'),
    // Снаряды собраны из крупных точек, как и всё остальное. vB: цвет, форма, видимость
    shot: sprites(`vec2 q = (floor(u*4.5) + .5)/4.5, a = abs(q); float r = length(q), k = vB.y, m = k < .5 ? step(r, .95) : k < 1.5 ? step(a.x + a.y, 1.02) : k < 2.5 ? step(max(a.x, a.y), .85) : k < 3.5 ? step(r, .98)*step(.42, r) : k < 4.5 ? step(min(a.x, a.y), .3)*step(max(a.x, a.y), .95) : step(r, .92);
      vec3 c = mix(bright(uPhase + vB.x), vec3(1.), k > 4.5 ? .15 : .62 - .4*step(.6, r)); outColor = vec4(c*m*vB.z, m*vB.z);`),
    // Прямоугольники: удары зрителя и лучи. vB.w — видимость
    slab: strokes('float m = step(0., vAt.x)*step(vAt.x, vLen)*step(abs(vAt.y), r), edge = min(min(vAt.x, vLen - vAt.x), r - abs(vAt.y)); vec3 c = mix(bright(uPhase + vA.w), vec3(1.), .7*step(3.*pix, edge)); outColor = vec4(c*m*vB.w, m*vB.w);'),
    ink: strokes('vec3 c = vA.w < -1. ? vec3(.85, .0, .03) : vA.w > 5. ? vec3(1.) : bright(uPhase + vA.w); outColor = vec4(c*cover*vB.w, cover*vB.w);'),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, wide = asp > 1.35; // на широком экране приборы по бокам, на узком — внизу
    const HALF = wide ? 0.22 : Math.min(0.19, asp * 0.42), CY = wide ? -0.1 : 0.06, FOE = wide ? 0.31 : 0.39, SIDE = (asp / 2 + 0.24) / 2, SPEECH = wide ? Math.min(0.385, SIDE - 0.2) : asp * 0.46; // SIDE — середина приборов; рамка с репликой не должна на них налезать
    // Отдельные ряды случайных чисел: включили обучение или нет, снаряды те же
    const own = () => NEUROTALE.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forFight = own(), forSchool = own(), forLook = own();
    const rules = {}, tune = () => { rules.dense = s.knob('dense', 1); rules.swift = s.knob('swift', 1); }; tune(); // один объект на бой и школу: сеть учится на тех снарядах, что летят в неё
    const learns = () => s.knob('learn', 1) > 0.5, LIVES = Math.round(s.knob('lives', 4)); learns();
    const school = NEUROTALE.school({ w: NEUROTALE.newborn(forNet), rand: forSchool, rules }); let mind = Float64Array.from(school.w);
    const dots = figures(ctx, 6144), shots = figures(ctx, 1024), ink = figures(ctx, 1024), slabs = figures(ctx, 256); let nd = 0, ni = 0;
    let B, lineup, line0 = null, foe = 0, move = 0, round = 1, lives = LIVES, tries = 1, phase = 'talk', at = 0, tick = 0, hurt = 0, room = SPEECH, best = 0, beaten = 0, ghosts = [], shards = [], says = '', fierce = 0;

    const enemy = () => FOES[lineup[foe]];
    const gather = () => { const rest = FOES.map((f) => f.id).filter((id) => id !== LAST); lineup = [0, 1, 2].map(() => rest.splice(Math.floor(forFight() * rest.length), 1)[0]).concat(LAST); }; // трое случайных и последний
    const enter = (name) => { phase = name; at = 0; };
    const clear = () => { ghosts = B ? B.shots.map((b) => ({ ...b, t: 1 })) : []; if (B) { B.shots.length = 0; B.begin(null); } };
    const talk = () => { says = enemy().says[move]; enter('talk'); };
    function restart() { B = NEUROTALE.box({ rand: forFight, rules }); gather(); foe = move = 0; round = 1; lives = LIVES; talk(); }
    restart();
    function fight() {
      B.step(mind, phase === 'turn');
      if (phase !== 'turn') { // между ходами сердечко возвращается вниз, под реплику
        const { me } = B; if (phase === 'talk') { me.x += (0 - me.x) * 0.12; me.y += (-0.45 - me.y) * 0.12; } return;
      }
      const lost = B.hits - B.seen; B.seen = B.hits;
      if (lost > 0) { lives--; hurt = 1; }
      if (lives <= 0) {
        const { me } = B; shards = HEART.map(([x, y]) => ({ x, y, vx: Math.sign(x || 1) * 0.05 + (forLook() - 0.5) * 0.35, vy: forLook() * 0.35, half: Math.sign(x || 1), cx: me.x, cy: me.y }));
        best = Math.max(best, beaten); clear(); says = ['ОШИБКА УЧТЕНА. ЕЩЁ РАЗ!', 'СЕРДЕЧКО СТАЛО УМНЕЕ.', 'ЭТО БЫЛ УЧЕБНЫЙ ПРИМЕР.'][tries % 3]; enter('dead');
      } else if (at > TURN * 60) { clear(); beaten++; best = Math.max(best, beaten); enter('strike'); }
    }
    function flow() {
      at++;
      if (phase === 'talk' && at > TALK) { enter('turn'); B.seen = B.hits; B.begin(enemy().kinds[move], 0.88 + 0.06 * foe + 0.12 * (round - 1)); }
      else if (phase === 'strike' && at > STRIKE) { if (++move < 2) talk(); else { move = 0; if (++foe < lineup.length) talk(); else { foe = lineup.length - 1; says = 'ВСЕ ВРАГИ ПОБЕЖДЕНЫ. ОНИ ВЕРНУТСЯ БЫСТРЕЕ.'; enter('win'); } } }
      else if (phase === 'win' && at > WIN) { gather(); foe = move = 0; round++; lives = LIVES; talk(); }
      else if (phase === 'dead' && at > DEAD) { tries++; beaten = 0; restart(); }
    }

    // ---------- Рисование ----------
    const dot = (x, y, size, hue, white, on, flick = 0) => { if (nd < dots.max) dots.put(nd++, x, y, 0, size / 2, hue, white, on, flick); };
    const line = (ax, ay, bx, by, r, hue, on) => { if (ni < ink.max) ink.put(ni++, ax, ay, r, hue, bx, by, r, on); };
    const long = (text, p) => text.length * 6 * p - p;
    function write(text, x, y, p, hue, white, on = 1) { // x — левый край, y — верх, p — размер точки
      for (const ch of text) { const g = FONT[ch]; if (g) for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] >> 4 - c & 1) dot(x + (c + 0.5) * p, y - (r + 0.5) * p, p, hue, white, on); x += 6 * p; }
    }
    const middle = (text, x, y, p, hue, white, on) => write(text, x - long(text, p) / 2, y, p, hue, white, on);
    function speak(text, shown) { // реплика печатается по букве и сама переносится по словам
      const p = wide ? 0.0036 : Math.min(0.0032, asp * 0.0052), fits = Math.floor((SPEECH * 2 - 0.05) / (6 * p)), rows = ['*']; let left = Math.floor(shown);
      for (const w of text.split(' ')) { if ((rows[rows.length - 1] + ' ' + w).length > fits) rows.push(' '); rows[rows.length - 1] += ' ' + w; }
      rows.forEach((row, i) => { if (left > 0) write(row.slice(0, left), -SPEECH + 0.03, CY + HALF - 0.035 - i * 11 * p, p, 0, 1); left -= row.length; });
    }
    function monster() {
      const f = enemy(), { id, hue } = f, p = (wide ? 0.0125 : 0.0085) * (1 + 0.05 * ctx.audio.bass), t = s.age, hit = phase === 'strike' ? 1 - at / STRIKE : 0, gone = phase === 'win' ? 1 : phase === 'strike' && move === 1 ? clamp((at - 18) / (STRIKE - 18), 0, 1) : 0; // побеждённый рассыпается вверх
      if (gone >= 1) return;
      const shake = hit * 0.02 * Math.sin(at * 1.3);
      f.dots.forEach(([x, y, light], i) => {
        if (id === 5 && !light && (Math.sin(i * 12.99 + Math.floor(t * 2.5) * 78.2) * 43758.5 % 1 + 1) % 1 < 0.14) return; // у Дропаута выпадают клетки
        const sway = id === 0 ? 0.35 * Math.sin(t * 5 + y * 1.7) : id === 6 && light ? 1.1 * Math.sin(t * 1.3) : id === 7 ? 0.3 * Math.sin(t * 3 + y * 0.8) : id === 2 ? 0.25 * Math.sin(t * 2 + y * 0.6) : 0, up = Math.sin(t * 2.2) * 0.35 + (id === 3 ? 0.2 * Math.sin(t * 4 + x) : 0), fly = gone * gone * (6 + i * 7 % 13);
        dot((x + sway + (i * 5 % 7 - 3) * gone) * p + shake, FOE + (y + up + fly) * p, p * 1.02, hue + (id === 1 ? y * 0.02 : 0), light ? 0.9 : 0.8 * hit, 1 - gone, light ? 0 : id === 0 ? 0.8 - 0.6 * hit : 0.3 * hit - 0.35);
      });
      // Здоровье врага: ход пережит — половина долой
      const w = wide ? 0.1 : 0.07, y = FOE - 8.6 * p, full = clamp((2 - move - (phase === 'strike' ? Math.min(1, at / 20) : 0)) / 2, 0, 1);
      line(-w, y, w, y, 0.003, 0.15, 0.25); if (full > 0) line(-w, y, -w + 2 * w * full, y, 0.003, hue, 0.95);
      if (phase === 'strike' && at < 22) { const k = Math.min(1, at / 8), l = 1 - at / 22; line(-0.09, FOE + 0.09, -0.09 + 0.18 * k, FOE + 0.09 - 0.18 * k, 0.006 * l, 9, 1); }
    }
    function heart(part) {
      const { me } = B, p = 0.026 * HALF, X = (v) => v * HALF, Y = (v) => CY + v * HALF;
      if (phase === 'dead') { // сначала трещина, потом осколки
        const crack = Math.min(1, at / 30), t = Math.max(0, at - 38) / 60;
        for (const q of shards) dot(X(q.cx) + (q.x + q.half * crack * 0.9) * p + q.vx * t, Y(q.cy) + q.y * p + q.vy * t - 0.45 * t * t, p * 1.02, -2, 0, Math.max(0, 1 - t / 1.3)); return;
      }
      const x = me.px + (me.x - me.px) * part, y = me.py + (me.y - me.py) * part, blink = phase === 'turn' && me.safe > 0 && Math.floor(s.age * 14) % 2 ? 0.3 : 1, beat = 1 + 0.12 * ctx.audio.bass;
      for (const [a, b] of HEART) dot(X(x) + a * p * beat, Y(y) + b * p * beat, p * beat * 1.02, -2, hurt * 0.6, blink);
    }
    // Слева — что сеть видит и куда хочет, справа — сколько ударов пропускают ученики
    function panels() {
      const r = wide ? 0.115 : Math.min(0.065, asp * 0.13), lx = wide ? -SIDE : -asp / 4, rx = -lx, y = wide ? -0.1 : -0.345, p = wide ? 0.0026 : Math.min(0.002, asp * 0.0036), on = phase === 'turn' ? 1 : 0.35, { me, eye, score } = B;
      middle('ВЗГЛЯД СЕТИ', lx, y + r * 1.75, p, 0.15, 0.5, 0.8);
      for (let d = 0; d < DIRS; d++) {
        const c = COS[d], q = SIN[d], danger = eye[d * SEES + COMES], want = score[d];
        line(lx + c * r * 0.45, y + q * r * 0.45, lx + c * r * (0.45 + 0.42 * danger), y + q * r * (0.45 + 0.42 * danger), r * 0.045, -2, on * (0.12 + 0.88 * danger));
        line(lx + c * r * 1.05, y + q * r * 1.05, lx + c * r * (1.05 + 0.3 * want), y + q * r * (1.05 + 0.3 * want), r * 0.05, 0.5, on * (0.12 + 0.88 * want));
      }
      line(lx, y, lx + me.dx * r * 0.38, y + me.dy * r * 0.38, r * 0.035, 9, on);
      write('ОПАСНО', lx - r * 1.3, y - r * 1.62, p, -2, 0, 0.9); write('ХОЧЕТ', lx + r * 1.3 - long('ХОЧЕТ', p), y - r * 1.62, p, 0.5, 0, 0.9);
      const m = school.marks, n = m.length, w = r * 1.5, base = y - r, tall = r * 2, high = 8;
      middle('УДАРОВ ЗА 10 СЕКУНД', rx, y + r * 1.75, p, 0.15, 0.5, 0.8); line(rx - w, base, rx + w, base, 0.0008, 0.15, 0.4);
      const span = Math.max(60, n), GX = (i) => rx - w + 2 * w * i / span, step = Math.max(1, Math.ceil(n / 120)); let was = null;
      for (let i = 0; i < n; i += step) { let v = 0, k = 0; for (let j = Math.max(0, i - 3); j < Math.min(n, i + step); j++) { v += m[j]; k++; } const now = base + tall * clamp(v / k / high, 0, 1); if (was !== null) line(GX(i - step), was, GX(i), now, 0.0016, 0.5, 0.95); was = now; }
      middle(`ПОКОЛЕНИЕ ${school.age}`, rx, y - r * 1.62, p, 0.5, 0, 0.9);
    }
    function board() {
      const p = wide ? 0.003 : Math.min(0.0026, asp * 0.0042), y = CY - HALF - 0.03, w = Math.max(HALF, wide ? 0.27 : Math.min(0.24, asp * 0.45)), left = `ПОПЫТКА ${tries}`, right = `${lives}/${LIVES}`, x0 = -w + long(left, p) + 0.02, x1 = w - long(right, p) - 0.02, cy = y - 3.5 * p;
      write(left, -w, y, p, 0, 1); write(right, w - long(right, p), y, p, 0, 1); line(x0, cy, x1, cy, 3.2 * p, -2, 0.25); if (lives > 0) line(x0, cy, x0 + (x1 - x0) * lives / LIVES, cy, 3.2 * p, 0.5, 1);
      if (wide) { write('NEUROTALE', -asp / 2 + 0.05, 0.4, 0.0052, 0.1, 0.6); const t = `${enemy().name}${round > 1 ? ` - КРУГ ${round}` : ''}`; write(t, asp / 2 - 0.05 - long(t, 0.0036), 0.4, 0.0036, enemy().hue, 0.3); }
    }

    return {
      // Удары зрителя: нажатие — сгусток, линия — прямоугольник. Между атаками нажатие не берём, и оно, как везде, закрывает окна
      pen(kind, x, y) {
        const u = x / HALF, v = (y - CY) / HALF;
        if (kind === 'down') { if (phase !== 'turn') return false; line0 = [u, v, u, v]; } else if (!line0) return false;
        else { line0[2] = u; line0[3] = v; if (kind === 'up') { if (phase === 'turn') B.strike(...line0); line0 = null; } }
        return true;
      },
      busy: () => !!line0,
      tap() {}, // частые нажатия не должны разворачивать экран
      step() {
        tune(); tick++;
        if (tick % EVERY === 0) fight();
        flow(); hurt *= 0.92; fierce += ((phase === 'turn' ? 1 : 0) - fierce) * 0.12; room = SPEECH + (HALF - SPEECH) * fierce;
        for (const g of ghosts) g.t -= 0.06; ghosts = ghosts.filter((g) => g.t > 0);
        if (learns()) for (let i = 0; i < LESSONS; i++) if (school.work()) mind = Float64Array.from(school.w); // новое поколение сразу управляет сердечком
      },
      draw(out) {
        const part = (tick % EVERY) / EVERY; nd = ni = 0; let n = 0;
        ctx.run('back', out.color, { uSeed: s.seed, uBox: [0, CY, room, HALF], uHurt: hurt * 0.2 });
        monster(); panels(); board();
        for (const [ax, ay, bx, by] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) line(ax * (room + 0.004), CY + ay * (HALF + 0.004), bx * (room + 0.004), CY + by * (HALF + 0.004), 0.004, 9, 1);
        let q = 0; const slab = (b, x, y, r, on) => { const c = Math.cos(b.ang) * b.hl, v = Math.sin(b.ang) * b.hl; if (q < slabs.max) slabs.put(q++, (x - c) * HALF, CY + (y - v) * HALF, r * HALF, b.kind === 'beams' ? enemy().hue : 0.5, (x + c) * HALF, CY + (y + v) * HALF, r * HALF, on); };
        const put = (b, t, k) => { // за рамкой снаряд виден бледно: сеть его уже замечает
          const x = b.px + (b.x - b.px) * k, y = b.py + (b.y - b.py) * k, far = Math.max(Math.abs(x), Math.abs(y)), grown = b.arm ? clamp(b.age / b.arm, 0, 1) : 1, seen = b.kind === 'hand' ? 1 : clamp((1.2 + b.r - far) / 0.18, 0, 1), on = seen * clamp((b.life - b.age) * 6, 0, 1) * (grown < 1 ? 0.3 + 0.3 * grown : 1) * (NEUROTALE.lit(b) ? 1 : 0.15); // ещё не ранит — бледный
          if (b.hl) { slab(b, x, y, b.r * t * (b.kind === 'beams' && grown < 1 ? 0.12 : 0.4 + 0.6 * grown), on); return; }
          if (n < shots.max) shots.put(n++, x * HALF, CY + y * HALF, 0, b.r * 1.12 * HALF * t * (0.4 + 0.6 * grown), b.kind === 'hand' ? 0.5 : enemy().hue, SHAPE[b.kind] || 0, on, 0);
        };
        for (const b of B.shots) put(b, 1, part); for (const g of ghosts) put(g, g.t, 1);
        if (line0) { const b = NEUROTALE.slab(...line0); if (b.hl) slab(b, b.x, b.y, NEUROTALE.SLAB, 0.35); }
        if (phase === 'talk' || phase === 'dead' || phase === 'win') speak(says, at * 0.75);
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: ni * 6 });
        if (n) ctx.run('shot', out.color, {}, { uState: shots.send() }, { blend: 'over', tris: n * 6 });
        if (q) ctx.run('slab', out.color, {}, { uState: slabs.send() }, { blend: 'over', tris: q * 6 });
        if (phase !== 'win') heart(phase === 'turn' ? part : 1);
        ctx.run('dot', out.color, {}, { uState: dots.send() }, { blend: 'over', tris: nd * 6 });
      },
      facts: () => { const m = school.marks.slice(-5); return [`Враг: ${enemy().name.toLowerCase()}, атака «${NEUROTALE.ATTACKS[enemy().kinds[move]].name}»`, `Попытка ${tries}, пережито атак подряд: ${beaten}, лучший результат ${best}`, `Поколение ${ru(school.age)}, ${learns() ? 'учится' : 'обучение остановлено'}`, ...(m.length ? [`Ученики пропускают ${ru(m.reduce((a, b) => a + b) / m.length, 1)} удара за 10 секунд`] : [])]; },
    };
  });
})();
