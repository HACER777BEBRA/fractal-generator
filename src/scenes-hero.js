// «Полёт в космосе»: герой из угольной пыли летит вверх, а нейросеть уводит его от камней, звёздочек и мусора.
// Правила, сеть и обучение — в hero-game.js, рисунки — в hero-art.js, веса — в hero-data.js, здесь ход полёта и показ.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, figures, push } = KIT, { CELL, COLS } = HERO_ART;
  const EVERY = 2, LESSONS = 240; // такт полёта — раз в 2 шага; тактов учёбы на шаг
  const DEAD = 120, HEAL = 25 * 60, CLIMB = 100, BITS = 700, ROWS = 30, HALF = 20; // шагов до новой попытки; шагов без ударов, чтобы вернуть жизнь; высота за секунду, км; частиц; строк в графике решений (15 в секунду) и половина его ширины
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ru = (v, n = 0) => v.toLocaleString('ru', { minimumFractionDigits: n, maximumFractionDigits: n });
  const RAINBOW = [[0.95, 0.03, 0.03], [1, 0.32, 0.01], [1, 0.85, 0.02], [0.08, 0.85, 0.05], [0.02, 0.35, 1], [0.24, 0.07, 0.85]];
  // Цифры 3 × 5 и подпись «КМ»: каждая строка — число, биты слева направо
  const DIGITS = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71222', '75757', '75717'].map((g) => [...g].map(Number));
  const PERCENT = [5, 1, 2, 4, 5];
  const HEAP = '...##... ..####.. .######. ########'.split(' ');

  // Обратная сторона кривой из FINAL (shaders.js): она осветляет середину и выбеливает яркое, и рисунки выгорали бы. С film() цвет выходит на экран таким, каким задуман
  const FILM = 'vec3 film(vec3 y){ y = clamp(y, 0., .82); vec3 a = 2.51 - 2.43*y, b = .59*y - .03; return (b + sqrt(b*b + .56*a*y))/(2.2*a); }';

  push({ id: 'coal-flight', name: 'Полёт в космосе', group: 'learn', duration: 90, glow: 0.12 }, {
    // Небо считается в тех же крупных пикселях, что и рисунки, переходы — шахматными точками. Яркость палитры выравниваем: светлая не должна слепить
    back: [FRAG + NOISE + `uniform float uScroll; uniform vec4 uPlanet; void main(){
      ivec2 g = ivec2(gl_FragCoord.xy); vec2 p = vec2(g);
      int bx = g.x & 3, by = g.y & 3, m = bx ^ by; float dith = (float(((m & 1) << 3) | ((by & 1) << 2) | (m & 2) | ((by & 2) >> 1)) + .5)/16.;
      vec2 q = (p + vec2(0., floor(uScroll*.12)))/110. + uSeed*20.; float n = fbm(q, 3., 4) + .5, k = fbm(q*1.7 + 9., 8., 3);
      float lv = floor(clamp(n*1.6 - .3, 0., 1.)*6. + dith)/6.; vec3 c = palette(uPhase + .15 + .25*floor(k*5. + dith)/5.); c *= .5/(.35 + dot(c, vec3(.3, .6, .1)))*(.03 + .16*lv*lv)*(1. + .6*uBass);
      for (int i = 0; i < 3; i++) { float f = float(i), cell = 17. + f*13.; vec2 r = p + vec2(0., floor(uScroll*(.2 + .28*f))), id = floor(r/cell); vec3 h = hash3(vec3(id, f + 40.));
        vec2 d = abs(r - id*cell - 2. - floor(h.xy*(cell - 5.))); float tw = .6 + .4*sin(uTime*(1. + 4.*h.z) + h.x*40.), on = step(d.x + d.y, i == 2 && h.z > .8 ? 1. : 0.);
        c += mix(bright(uPhase + h.z), vec3(1.), .6)*on*(.12 + .16*f)*tw*(1. + 1.5*uTreble); }
      vec2 e = (p + .5 - uPlanet.xy)/uPlanet.z; float l = length(e);
      if (l < 1.) { vec3 N = vec3(e, sqrt(1. - l*l)); float s = floor(clamp(dot(N, normalize(vec3(-.6, .6, .5))), 0., 1.)*5. + dith)/5., b = floor(fbm(vec2(e.x*.6, e.y*3.5) + uSeed*9., 1., 3)*6. + dith)/6.; c = palette(uPhase + uPlanet.w + b*.5)*(.02 + .4*s); }
      outColor = vec4(c, 1.); }`],
    // vB: номер клетки, сдвиг цвета, доля белого (вспышка; меньше нуля — сам светится), видимость; отрицательный номер — рисунок в зеркале
    sprite: sprites(`float id = abs(vB.x) - 1.; if (vB.x < 0.) u.x = -u.x; ivec2 q = clamp(ivec2(floor((u*.5 + .5)*${CELL}.)), 0, ${CELL - 1}) + ivec2(int(id) % ${COLS}, int(id)/${COLS})*${CELL};
      vec4 t = texelFetch(uAtlas, q, 0); if (t.a < .5) discard; vec3 c = t.a > 1.5 ? mix(bright(uPhase + vB.y), vec3(1.), t.g)*t.r : t.rgb; outColor = vec4(film(mix(c, vec3(1.), max(vB.z, 0.)))*(1. - min(vB.z, 0.))*vB.w, vB.w);`, '', 'uniform sampler2D uAtlas; ' + FILM),
    // vB: сдвиг цвета, доля белого, яркость (больше 1 — светится), видимость; сдвиг от 10 до 15 — полосы радуги
    dot: sprites('vec3 c = mix(vB.x > 9. ? uBow[int(vB.x + .5) - 10] : bright(uPhase + vB.x), vec3(1.), vB.y); outColor = vec4(film(c*min(vB.z, 1.))*max(vB.z, 1.)*vB.w, vB.w);', '', 'uniform vec3 uBow[6]; ' + FILM),
    // Увеличение до экрана: пиксели чёткие, а края не дрожат при дробном масштабе
    show: [FRAG + `uniform sampler2D uTex; uniform vec2 uShake; void main(){ vec2 sz = vec2(textureSize(uTex, 0)), q = gl_FragCoord.xy/uRes*sz + uShake, i = floor(q), f = q - i, w = max(sz/uRes, vec2(1e-4));
      outColor = vec4(texture(uTex, (i + clamp(f/w, 0., .5) + clamp((f - 1.)/w + .5, 0., .5))/sz).rgb, 1.); }`],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, level = clamp(Math.round(s.knob('level', 3)) - 1, 0, 3), LIVES = Math.round(s.knob('lives', 3));
    // Отдельные ряды случайных чисел: включили обучение или прилетел кот — мусор всё тот же
    const own = () => HERO.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forSpace = own(), forSchool = own(), forLook = own(), forCat = own(), forGift = own();
    const knobs = () => ({ dense: s.knob('dense', 1), swift: s.knob('swift', 1), learn: s.knob('learn', 1) > 0.5, gaze: s.knob('gaze', 1) > 0.5, cat: s.knob('cat', 0.1) }); let K = knobs();
    const rules = {}, lesson = {}; let mind = level ? Float64Array.from(HERO_LEVELS[level - 1]) : HERO.newborn(forNet);
    const tune = () => { K = knobs(); HERO.tune(rules, lesson, school ? school.pace : 1, flown, K.dense, K.swift); if (school) pace += (school.pace - pace) * 0.02; };
    let W, lives, flown = 0, best = 0, tries = 1, step = 0, dead = 0, calm = 0, flash = 0, shake = 0, scroll = 0, hits = 0, bow = 0, met = 0, cat = null, gift = '', bits = [], wishes = [], pull = 0, pace = 1, high = 0, school = null;
    tune(); school = HERO.school({ w: mind, asp, rand: forSchool, rules: lesson, rate: HERO.RATES[level] });
    const start = () => { W = HERO.space({ asp, rand: forSpace, rules }); lives = LIVES; flown = calm = high = 0; pull = 0; wishes = []; W.me.y = W.me.py = -W.h / 2 - 25; W.me.safe = 2.5; };
    start(); const { w, h } = W, art = HERO_ART.build(), atlas = ctx.data(art.w, art.h, art.array), low = ctx.target(w, h), under = figures(ctx, 3072), bodies = figures(ctx, 256), over = figures(ctx, 2048);
    const planet = { x: (forLook() - 0.5) * w * 0.8, r: 18 + forLook() * 26, hue: forLook(), at: 0.15 + forLook() * 0.5 };
    let nu = 0, nb = 0, no = 0;

    const R = (a, b) => a + forLook() * (b - a);
    const bit = (x, y, vx, vy, life, hue, size = 1, white = 0) => { if (bits.length < BITS) bits.push({ x, y, vx, vy, age: 0, life, hue, size, white }); };
    const burst = (x, y, n, hue, power, rainbow = false) => { for (let i = 0; i < n; i++) { const a = R(0, 6.283), v = R(0.15, 1) * power; bit(x, y, Math.cos(a) * v, Math.sin(a) * v, R(0.4, 1.1), rainbow ? 10 + i % 6 : hue + R(-0.06, 0.06), R(0, 1) < 0.3 ? 2 : 1, rainbow ? 0 : 0.2); } };

    function hit(b) {
      const { me } = W; hits++; lives--; calm = 0; flash = shake = 1; burst(b.x, b.y, 26, b.hue, 70); burst(me.x, me.y - 4, 20, 0.1, 55);
      if (lives <= 0) { best = Math.max(best, high); dead = 1; burst(me.x, me.y, 90, 0.1, 85); }
    }
    // Нян-кэт безобиден: мусор рассыпается о него и о радугу, а герою радуга возвращает жизнь
    function kitty() {
      if (!cat) { if (forCat() < K.cat / 3600) { cat = { dir: forCat() < 0.5 ? 1 : -1, y: (forCat() * 0.35 - 0.02) * h, t: 0, trail: [], done: false }; cat.x = -cat.dir * (w / 2 + 26); met++; } return; }
      cat.t++; cat.x += cat.dir * 1.15; const y = cat.y + Math.sin(cat.t * 0.05) * 7; cat.now = y;
      if (cat.t % 2 === 0 && Math.abs(cat.x) < w / 2 + 30) cat.trail.push({ x: cat.x - cat.dir * 13, y, wave: Math.floor(cat.t / 9) % 2 });
      for (const p of cat.trail) p.y -= 0.22; while (cat.trail.length && cat.trail[0].y < -h / 2 - 10) cat.trail.shift();
      const near = (x, y0, r) => Math.hypot(x - cat.x, y0 - y) < r + 15 || cat.trail.some((p) => Math.abs(p.x - x) < 2 + r * 0.7 && Math.abs(p.y - y0) < 6 + r);
      W.items = W.items.filter((b) => { if (!near(b.x, b.y, b.r)) return true; burst(b.x, b.y, 14, 0, 55, true); return false; });
      if (!dead && !cat.done && near(W.me.x, W.me.y, 8)) { cat.done = true; bow = 480; lives = Math.min(LIVES, lives + 1); burst(W.me.x, W.me.y, 40, 0, 80, true); }
      if (Math.abs(cat.x) > w / 2 + 40 && !cat.trail.length) cat = null;
    }

    // ---------- Рисование: всё в целых пикселях маленькой картинки ----------
    const snap = (v) => Math.round(v) / h;
    const dot = (list, i, x, y, size, hue, white, lum, on) => list.put(i, (Math.floor(x) + size / 2) / h, (Math.floor(y) + size / 2) / h, 0, size / 2 / h, hue, white, lum, on);
    const below = (...a) => { if (nu < under.max) dot(under, nu++, ...a); }, above = (...a) => { if (no < over.max) dot(over, no++, ...a); };
    const body = (name, x, y, turn, hue, white = 0, on = 1, flip = false, size = 1) => { if (nb < bodies.max) bodies.put(nb++, snap(x), snap(y), turn, CELL / 2 / h * size, (art.index[name] + 1) * (flip ? -1 : 1), hue, white, on); };
    function dashed(ax, ay, bx, by, care) { // от предмета к герою: чем сильнее сеть за ним следит, тем ярче
      const d = Math.hypot(bx - ax, by - ay), n = Math.floor((d - 20) / 5); for (let i = 1; i <= n; i++) below(ax + (bx - ax) * i * 5 / d, ay + (by - ay) * i * 5 / d, 1, 0.5, 0.3, 1, care);
    }
    function board() {
      const top = h / 2 - 12, left = -w / 2 + 8; let x = left;
      for (const ch of String(Math.floor(high))) { DIGITS[+ch].forEach((row, r) => { for (let c = 0; c < 3; c++) if (row >> 2 - c & 1) above(x + c, top - r, 1, 0, 1, 0.9, 1); }); x += 4; }
      ['#.#.#...#', '#.#.##.##', '##..#.#.#', '#.#.#...#', '#.#.#...#'].forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') above(x + 2 + c, top - r, 1, 0.5, 0.3, 0.8, 1); }));
      x += 15; for (const [c, r] of [[0, 1], [2, 1], [1, 2], [0, 3], [2, 3]]) above(x + c, top - r, 1, 0.5, 0.3, 0.8, 1); // во сколько раз уже ускорились
      const [a, b] = pace.toFixed(1).split('.'); number(a, x + 4, top, 1, 0.9); above(x + 8, top - 4, 1, 0.5, 1, 0.9, 1); number(b, x + 10, top, 1, 0.9);
      for (let i = 0; i < LIVES; i++) HEAP.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') above(left + c + i % 10 * 10, top - 9 - r - Math.floor(i / 10) * 6, 1, 0.5, i < lives ? 0.6 : 0, i < lives ? 0.95 : 0.16, 1); }));
    }
    // Куда сеть хочет лететь: сверху проценты «влево» и «вправо», ниже полосы от середины. Верхняя полоса — решение сейчас, прошлые уплывают вниз, как звёзды
    const number = (text, x, y, white, lum) => { for (const ch of text) { (ch === '%' ? PERCENT : DIGITS[+ch]).forEach((row, r) => { for (let c = 0; c < 3; c++) if (row >> 2 - c & 1) above(x + c, y - r, 1, 0.5, white, lum, 1); }); x += 4; } };
    function graph() {
      const cx = w / 2 - 20 - HALF, top = h / 2 - 12, right = Math.round(50 + 50 * pull), first = top - 9;
      for (let x = cx - 28; x < cx + 28; x += 4) for (let y = first - ROWS - 1; y < top + 4; y += 4) above(x, y, 4, 0, 0, 0, 0.8); // тёмная подложка: график виден и поверх камней
      for (const d of [-1, 1]) {
        const share = d > 0 ? right : 100 - right, more = share > 50, text = share + '%';
        number(text, d < 0 ? cx - HALF : cx + HALF + 2 - text.length * 4, top, more ? 1 : 0.3, more ? 0.95 : 0.45);
        for (let c = 0; c < 3; c++) for (let r = -2 + c; r <= 2 - c; r++) above(cx + d * (HALF + 3 + c), top - 2 - r, 1, 0.5, more ? 1 : 0.3, more ? 0.95 : 0.3, 1);
      }
      for (let i = 0; i < ROWS; i += 2) above(cx, first - i, 1, 0.5, 0.5, 0.35, 1);
      wishes.forEach((v, i) => { const n = Math.round(v * HALF), k = 1 - i / ROWS; for (let c = 1; c <= Math.abs(n); c++) above(cx + Math.sign(n) * c, first - i, 1, n < 0 ? 0.1 : 0.6, c === Math.abs(n) ? 0.8 : 0.1, c === Math.abs(n) ? 0.95 : 0.6, 0.3 + 0.7 * k); });
    }

    return {
      // Нажали: на этом месте появится случайный предмет, но не тот же, что в прошлый раз
      tap(x, y) {
        const list = Object.keys(HERO.GIFTS).filter((k) => k !== gift); gift = list[Math.floor(forGift() * list.length)];
        const b = W.place(gift, clamp(x * h, -w / 2, w / 2), clamp(y * h, -h / 2, h / 2), forGift); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; bit(b.x, b.y, Math.cos(a) * 45, Math.sin(a) * 45, 0.45, b.hue, 1, 0.5); }
      },
      step() {
        tune(); step++;
        if (step % EVERY === 0) {
          const b = W.step(mind, !dead, !dead); if (b && !dead) hit(b);
          if (K.gaze && !dead) HERO.weigh(mind, W.me, W.items, W);
          if (!dead && W.tick % 2) { const v = Math.sign(W.me.gx) * Math.sqrt(Math.abs(W.me.gx)); wishes.unshift(v); pull += (v - pull) * 0.35; /* корень, чтобы и слабое желание было заметно */ wishes.length = Math.min(wishes.length, ROWS); }
        }
        scroll += (dead ? 0.35 : 1) * (1.1 + 0.8 * ctx.audio.bass) * K.swift * pace;
        if (dead) { if (++dead > DEAD) { dead = 0; tries++; start(); } }
        else {
          flown++; high += CLIMB / 60 * pace; if (++calm > HEAL && lives < LIVES) { lives++; calm = 0; }
          const { me } = W; for (let i = 0; i < 2; i++) bit(me.x + R(-11, 11), me.y - 13 + R(-2, 1), me.vx * 0.2 + R(-9, 9), R(-95, -45) * pace, R(0.35, 1) / pace, bow > 0 ? 10 + Math.floor(R(0, 6)) : R(0.05, 0.2), R(0, 1) < 0.35 ? 2 : 1, 0.1); // пыль и искры снизу
        }
        for (const b of W.items) if (b.kind === 'comet' && step % 2) bit(b.x + R(-3, 3), b.y + R(-1, 4), b.vx * 0.25, b.vy * 0.25, R(0.3, 0.7), b.hue, R(0, 1) < 0.5 ? 2 : 1, 0.4);
        let live = 0; for (const p of bits) { p.age += 1 / 60; p.x += p.vx / 60; p.y += p.vy / 60; if (p.age < p.life) bits[live++] = p; } bits.length = live;
        kitty(); flash *= 0.9; shake *= 0.88; if (bow > 0) bow--;
        if (K.learn) for (let i = 0; i < LESSONS; i++) if (school.work()) mind = Float64Array.from(school.w); // новое поколение сразу управляет героем
      },
      draw(out) {
        const part = (step % EVERY) / EVERY, { me } = W, X = (b) => b.px + (b.x - b.px) * part, Y = (b) => b.py + (b.y - b.py) * part, x = X(me), y = Y(me); nu = nb = no = 0;
        ctx.run('back', low, { uSeed: s.seed, uScroll: scroll, uPlanet: [w / 2 + planet.x, h + planet.r + (planet.at * 900 - scroll) * 0.09, planet.r, planet.hue] });
        if (K.gaze && !dead) for (const b of W.items) if (b.care > 0.08) dashed(X(b), Y(b), x, y, Math.min(0.9, 0.3 + b.care));
        if (cat) for (const p of cat.trail) for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) below(p.x + k * 1.15 - 1, p.y + 5 - i * 2 + p.wave, 2, 10 + i, 0, 0.9, 1);
        for (const p of bits) { const k = 1 - p.age / p.life; below(p.x, p.y, p.size, p.hue, p.white, p.hue > 9 ? 0.4 + 0.6 * k : 0.25 + 1.6 * k * k, k > 0.3 ? 1 : 0.6); }
        for (const b of W.items) {
          const still = b.kind === 'star' || b.kind === 'comet', name = b.kind === 'star' ? 'star' + Math.floor(s.age * 3 + b.look * 9) % 2 : art.index[b.kind] === undefined ? b.kind + Math.floor(b.look * 4) : b.kind;
          body(name, X(b), Y(b), still ? 0 : Math.round(b.turn / Math.PI * 12) / 12 * Math.PI, b.hue, b.kind === 'comet' ? -1.2 : b.kind === 'star' ? -0.5 : 0, 1, false, b.wait > 0 ? Math.min(1, Math.ceil((HERO.WAIT - b.wait) * 20) / 6 + 0.17) : 1);
        }
        if (!dead && !(me.safe > 0 && lives < LIVES && Math.floor(step / 5) % 2)) body('hero' + clamp(Math.round(1 + Math.sin(s.age * 7) * 0.7 + me.vy / 90), 0, 2), x, y + Math.sin(s.age * 3) * 0.8, 0, 0.5, flash * 0.7);
        if (cat && Math.abs(cat.x) < w / 2 + 30) body('cat' + Math.floor(cat.t / 9) % 2, cat.x, cat.now, 0, 0, 0, 1, cat.dir < 0);
        board(); if (K.gaze && !dead) graph();
        if (nu) ctx.run('dot', low, { uBow: { vec3: RAINBOW.flat() } }, { uState: under.send() }, { blend: 'over', tris: nu * 6 });
        if (nb) ctx.run('sprite', low, {}, { uState: bodies.send(), uAtlas: atlas }, { blend: 'over', tris: nb * 6 });
        if (no) ctx.run('dot', low, { uBow: { vec3: RAINBOW.flat() } }, { uState: over.send() }, { blend: 'over', tris: no * 6 });
        ctx.run('show', out.color, { uShake: [Math.sin(step * 1.9) * shake * 3, Math.cos(step * 2.3) * shake * 3] }, { uTex: low });
      },
      facts: () => [`Высота ${ru(high)} км, лучшая ${ru(Math.max(best, high))} км`, `Скорость ×${ru(pace, 1)}`, `Попытка ${tries}, жизней ${Math.max(0, lives)} из ${LIVES}, ударов ${hits}`, `Уровень: ${['с нуля', 'немного умная', 'уже неплоха', 'отлично летает'][level]}, ${K.learn ? `за показ поколений: ${school.age}` : 'обучение остановлено'}`, `Предметов рядом: ${W.items.length}`, met ? `Нян-кэт прилетал: ${met}` : 'Нян-кэт пока не прилетал'],
    };
  });
})();
