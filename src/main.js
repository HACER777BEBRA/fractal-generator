// Показ: выбор сцен, подготовка следующей, цикл кадров, сборка картинки.
// Ошибку ловим сами: у страницы с диска браузер в событии error скрывает её текст
try { (function () {
  'use strict';

  // ---------- Настройки (можно задать в адресе: index.html?fps=30&scale=0.7) ----------
  const params = new URLSearchParams(location.search);
  const num = (k, def, lo, hi) => {
    const v = parseFloat(params.get(k));
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  };
  const touch = matchMedia('(pointer: coarse)').matches;
  const cfg = {
    fps: num('fps', 0, 5, 240),            // 0 = частота монитора
    scale: num('scale', touch ? 0.5 : 1, 0.25, 1), // доля от полного разрешения; у телефона точки мельче, а видеокарта слабее
    points: num('points', 1, 0.25, 4),     // во сколько раз больше точек в потоках частиц
    detail: num('detail', 1, 0.5, 2),      // качество шейдеров: шаги луча, повторения формулы, размер тяжёлого расчёта
    glow: num('glow', 1, 0, 3),            // сила свечения; 0 — не считать совсем
    auto: params.get('auto') !== '0',      // снижать чёткость, когда видеокарта не успевает
    speed: num('speed', 1, 0.2, 5),        // скорость приближения
    only: params.get('only') || params.get('fractal'), // показывать только эту сцену
    groups: params.get('show') ? params.get('show').split(',') : null, // какие группы показывать
    wallpaper: params.get('wallpaper') === '1', // без подписи, курсора и клавиш
    stay: false,                           // повторять текущую сцену с новыми числами
    lock: false,                           // кнопка «Не менять»: сцена идёт, пока её не сменят вручную
    hold: false,                           // не уходить со сцены, пока открыты «Параметры»
    stats: false,                          // показатели для отладки в углу экрана
  };
  try { // выбранное в меню; то, что задано в адресе, важнее
    const saved = JSON.parse(localStorage.getItem('settings')) || {};
    for (const k of ['fps', 'scale', 'points', 'detail', 'glow', 'speed']) if (!params.has(k) && Number.isFinite(saved[k])) cfg[k] = saved[k];
    if (!cfg.groups && Array.isArray(saved.groups)) cfg.groups = saved.groups;
    cfg.stats = saved.stats === true;
    if (!params.has('auto')) cfg.auto = saved.auto !== false;
  } catch { /* память браузера недоступна */ }

  // Палитры: по 6 цветов, замкнуты в кольцо
  const COLORS = [
    ['#00052e', '#0b3fb5', '#4fc3ff', '#fff3d6', '#ff9a1f', '#5a1030'],
    ['#12002b', '#5b1bb8', '#ff3fa4', '#ffc46b', '#ff5a36', '#3a0647'],
    ['#00131a', '#006d77', '#3df5c4', '#f1ffd8', '#1f9ed8', '#052a5c'],
    ['#1a0500', '#8f1d06', '#ff6a00', '#ffe08a', '#d9305c', '#33021d'],
    ['#03001e', '#3a1fd1', '#00d4ff', '#c8fff4', '#b15cff', '#2a0845'],
    ['#021208', '#0c6b3c', '#9be564', '#fff6b0', '#f2994a', '#4a1d0c'],
    ['#0a0a18', '#36507a', '#a9c9ff', '#fff0e6', '#e58fb0', '#3e2352'],
    ['#050014', '#1746a2', '#29e6d3', '#ffe45e', '#ff477e', '#4a0a55'],
    ['#0d0208', '#7a1040', '#ff2e63', '#ffd1b3', '#28c2ff', '#0a2a66'],
    ['#080500', '#5c3a00', '#e0a82e', '#fff8dc', '#6fb7c9', '#0d2b3a'],
  ];
  const PALETTES = COLORS.map((p) => new Float32Array(p.flatMap((h) =>
    [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)))));

  // Группы и их доля в показе: фракталов больше, поэтому сначала выбираем группу
  const GROUPS = {
    fractal: { name: 'Фрактал', weight: 3 },
    physics: { name: 'Космос и физика', weight: 2 },
    space: { name: 'Объёмный мир', weight: 2 },
    micro: { name: 'Микромир', weight: 2 },
    city: { name: 'Архитектура', weight: 2 },
    noise: { name: 'Случайный шум', weight: 1 },
    dream: { name: 'Сны нейросети', weight: 1 },
    learn: { name: 'Обучение нейросетей', weight: 1 },
    chance: { name: 'Случай и расчёт', weight: 1 },
    flow: { name: 'Поток частиц', weight: 2 },
    life: { name: 'Самоорганизация', weight: 3 },
    wave: { name: 'Волны и свет', weight: 1 },
    geometry: { name: 'Геометрия', weight: 2 },
  };
  for (const f of FRACTALS) f.group = 'fractal';
  const CATALOG = [...FRACTALS, ...SCENES];

  const MIX_TIME = 2.4, QUICK = 0.7; // длительность перехода между сценами и при смене параметров, с

  const canvas = document.getElementById('view');
  REPORT.stage('подключение к видеокарте');
  const E = createEngine(canvas);
  if (!E) {
    REPORT.show('Нужна видеокарта с WebGL 2. Проверьте, что в браузере включено аппаратное ускорение.');
    return;
  }
  // Видеокарта сбрасывается, когда кадр слишком тяжёлый. Начинаем заново без этой сцены и с меньшей чёткостью
  let crashes = { count: 0, ids: [] }, lost = false;
  try { crashes = JSON.parse(sessionStorage.getItem('crashes')) || crashes; } catch { /* память браузера недоступна */ }
  if (crashes.count) Object.assign(cfg, { auto: true, points: Math.min(1, cfg.points), detail: Math.min(1, cfg.detail) }); // до закрытия вкладки; сохранённый выбор не трогаем
  const broken = new Set(crashes.ids); // сцены, которые эта видеокарта не смогла показать
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); lost = true;
    const id = (scene || first || {}).f?.id;
    crashes.count++; if (id && !crashes.ids.includes(id)) crashes.ids.push(id);
    try { sessionStorage.setItem('crashes', JSON.stringify(crashes)); } catch { /* память браузера недоступна */ }
    if (crashes.count > 3) REPORT.show('Видеокарта не справляется и сбрасывается', `Сцены: ${crashes.ids.join(', ')}`);
    else setTimeout(() => location.reload(), 4000); // событие о восстановлении приходит не всегда
  });
  canvas.addEventListener('webglcontextrestored', () => { if (!REPORT.shown) location.reload(); });
  REPORT.stage('сборка основных шейдеров');
  const zoom = createZoom(E);
  const audio = createAudio();
  const [down, up, mix, final] = ['DOWN', 'UP', 'MIX', 'FINAL'].map((k) => E.finish(E.program(SHADERS[k])));

  // ---------- Буферы кадра ----------
  let buffers = null;
  function ensureBuffers() {
    const k = (window.devicePixelRatio || 1) * cfg.scale;
    const w = Math.max(16, Math.round(innerWidth * k)), h = Math.max(16, Math.round(innerHeight * k));
    if (buffers && buffers.w === w && buffers.h === h) return;
    if (buffers) [buffers.comp, buffers.old, ...buffers.bloom, ...inner()].forEach(E.free);
    canvas.width = w; canvas.height = h;
    const bloom = [];
    for (let i = 1; i <= 6 && Math.min(w, h) >> i > 4; i++) bloom.push(E.target(w >> i, h >> i));
    buffers = {
      w, h, bloom, g: null, color: [],
      comp: E.target(w, h), old: E.target(w, h), // собранный кадр и последний кадр прошлой сцены
    };
    E.clear(buffers.old);
    mixing = Math.min(mixing, 0);
  }
  // Сетки сцены рассчитаны на пропорции окна, при которых она создана. Когда окно меняется (например, полный экран),
  // сцена идёт дальше в своих пропорциях, а края, которые не помещаются, обрезаются. Здесь — видимая доля по ширине и высоте
  function crop(s) {
    if (!s.sim) return [1, 1];
    const k = buffers.w / buffers.h / s.aspect;
    return [Math.min(1, k), Math.min(1, 1 / k)];
  }
  function sizeOf(fw, fh, part, max, k) {
    const fine = Math.sqrt(cfg.detail); // корень: число точек растёт вместе с качеством, а не как его квадрат
    part = Math.min(1, part * fine); max *= fine;
    const cut = Math.min(1, max / Math.round(fh * part)) * k; // max — предел высоты: дальше чётче не станет, только тяжелее
    return [Math.max(1, Math.round(fw * part * cut)), Math.max(1, Math.round(fh * part * cut))];
  }
  // Буферы самой сцены. Фрактал меняет только число посчитанных точек, остальные — разрешение
  const inner = () => (buffers.g ? [buffers.g, ...buffers.color] : []);
  function ensureInner() {
    let fw = buffers.w, fh = buffers.h, k = 1;
    // Сцена с fit() раскладывает себя заново под любое окно, обрезать у неё нечего
    if (scene.sim && scene.sim.fit && Math.abs(scene.aspect - fw / fh) > 1e-4) scene.sim.fit(scene.aspect = fw / fh);
    if (scene.sim) {
      fh = Math.max(fh, fw / scene.aspect); fw = fh * scene.aspect; // закрывает всё окно, лишнее срежет crop()
      // Сцена с ctx.sized() считает основное там: уменьшаем этот расчёт, а готовый кадр оставляем полным
      if (scene.sized.length) for (const { t, part, max } of scene.sized) E.resize(t, ...sizeOf(fw, fh, part, max, scene.quality));
      else k = scene.quality;
    }
    const w = Math.round(fw * k), h = Math.round(fh * k);
    if (buffers.g && buffers.g.w === w && buffers.g.h === h) return;
    inner().forEach(E.free);
    buffers.g = E.target(w, h, { full: true });
    buffers.color = [E.target(w, h), E.target(w, h)];
    scene.prev = null;
  }

  // ---------- Чёткость ----------
  // Подстраивается под видеокарту в обе стороны: тяжёлой сцене меньше точек, лёгкой — все
  const quality = {}; // с чего начинать следующую сцену этой группы
  let spent = 0, samples = 0;
  function adapt(raw) {
    const s = scene, BUDGET = 0.78 * 1000 / Math.min(60, cfg.fps || 60); // мс видеокарты на кадр
    let ms = null;
    if (E.timer) {
      for (let v; (v = E.timer.read()) !== null;) { ms = v; meter.draw.push(v); }
    } else if (raw < 250) { // точного времени нет, судим по частоте кадров
      const plan = 1000 / Math.min(60, cfg.fps || 60);
      ms = raw > plan * 1.4 ? BUDGET * raw / plan : BUDGET * (s.lowered ? 0.85 : 0.6);
    }
    if (ms === null || !cfg.auto) return;
    if (s.sampled !== s.quality) { s.sampled = s.quality; spent = samples = 0; s.skip = 6; } // ответы ещё про старое
    if (s.skip > 0) { s.skip--; return; }
    spent += ms;
    if (++samples < 12) return;
    const mean = spent / samples; spent = samples = 0;
    if (mean < BUDGET && (mean > BUDGET * 0.72 || s.quality === 1)) return;
    // работа растёт как квадрат чёткости; вверх поднимаемся осторожнее, чем вниз
    let q = s.quality * Math.min(1.15, Math.sqrt(BUDGET * 0.88 / mean));
    q = Math.min(1, Math.max(s.sim ? 0.5 : 0.4, Math.round(q * 32) / 32));
    if (q < s.quality) s.lowered = true;
    s.quality = quality[s.f.group] = q;
  }

  // ---------- Сцена: создание и подготовка ----------
  // Всё случайное берётся из s.rand, поэтому номер (seed) точно повторяет показ
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const COMMON = ['phase', 'density', 'spin', 'tempo'];
  function newScene(f, saved = {}) {
    const number = saved.number === undefined ? Math.floor(Math.random() * 2 ** 32) : saved.number;
    const rand = random(number);
    const s = {
      f, number, rand, zoom: 0, depth: 0, age: 0, way: 1, from: 0, debt: 0, velocity: 0, prev: null,
      paletteIndex: Math.floor(rand() * PALETTES.length),
      phase: rand(), seed: [rand() * 60 + 5, rand() * 60 + 5],
      density: 0.2 + rand() * 0.12, quality: 1,
      spin: (rand() < 0.5 ? -1 : 1) * (0.008 + rand() * 0.01),
      goal: saved.goal || null, turn: 0, tempo: 1,
      view: [...(saved.view || [0, 0])], glide: [0, 0], blur: 1, calm: 1, lag: 0, // поворот мышью, его инерция, ускоренное затухание следа; ход автоповорота (0 — стоит) и насколько он отстал от s.age
      // Параметры: pinned — выбранное человеком, values — какие числа сейчас, names — имена вариантов
      asked: saved.number !== undefined, pinned: { ...saved.knobs }, values: {}, names: {},
    };
    for (const k of f.knobs) if (k.def !== undefined) s.values[k.key] = k.def;
    s.fill = { ...s.values };
    s.knob = (key, usual, names) => {
      s.values[key] = usual; if (names) s.names[key] = names;
      return key in s.pinned ? s.pinned[key] : usual;
    };
    s.link = (p) => { s.linked = p; for (const k in s.pinned) if (typeof p[k] === 'number') p[k] = s.pinned[k]; return p; };
    for (const k in s.pinned) apply(s, k, s.pinned[k]);
    Object.assign(s, saved.look); // темп, вращение и цвет ровно такие, как были при сохранении
    s.speed = saved.speed || 0; // своя скорость приближения; 0 — общая из настроек
    s.repaint = saved.palette !== undefined && saved.palette !== s.paletteIndex; // палитру выбрал человек
    if (saved.palette !== undefined) s.paletteIndex = saved.palette;
    s.palette = PALETTES[s.paletteIndex];
    s.zoom = saved.zoom || 0;
    s.saved = saved;
    s.task = build(s);
    return s;
  }
  // Параметр, который действует сразу
  function apply(s, key, v) {
    if (COMMON.includes(key)) s[key] = v;
    if (s.linked && typeof s.linked[key] === 'number') s.linked[key] = v;
  }
  function makeSim(s) {
    ensureBuffers();
    const { w, h } = buffers, own = (t) => { s.owned.push(t); return t; };
    s.owned = []; s.sized = []; s.aspect = w / h;
    return s.f.create({
      w, h, clear: E.clear, mips: E.mips, write: E.write, audio,
      target: (tw, th, o) => own(E.target(tw, th, o)),
      // Буфер тяжёлого расчёта: part — доля от окна. Его размер меняют чёткость и окно, см. ensureInner()
      sized(part, { max = Infinity, ...o } = {}) {
        const t = own(E.target(...sizeOf(w, h, part, max, 1), o));
        s.sized.push({ t, part, max });
        return t;
      },
      data: (tw, th, a) => own(E.data(tw, th, a)),
      block: (n) => own(E.block(n)),
      // Сколько строк частиц взять с учётом «Количества точек» из меню
      many(rows) { s.counted = true; return Math.max(1, Math.round(rows * cfg.points)); },
      // Один проход: программа, куда рисуем, числа, текстуры
      run(name, dst, uniforms, textures, o = {}) {
        for (const { key } of s.f.knobs) if (uniforms && typeof uniforms[key] === 'number' && !(key in s.pinned)) s.values[key] = uniforms[key];
        if (o.keep !== undefined) o = { ...o, keep: s.knob('keep', o.keep) * s.blur };
        E.run(E.program(...s.f.programs[name]), dst, {
          uTime: o.time === undefined ? s.age : o.time, uPhase: s.phase, uPal: { vec3: s.palette },
          uFine: cfg.detail, uBass: audio.bass, uTreble: audio.treble, uGaze: s.view, uLag: s.lag, ...s.fill, ...uniforms, ...s.pinned,
        }, textures, o);
      },
    }, s);
  }
  // Подготовка по шагам: выполняется по одному за кадр, пока идёт предыдущая сцена
  function* build(s) {
    if (s.f.group === 'fractal') { yield* zoom.build(s); return; }
    const programs = Object.values(s.f.programs).map((src) => E.program(...src));
    while (!s.hurry && !programs.every(E.ready)) yield;
    for (const p of programs) { const fresh = !p.u; E.finish(p); if (fresh) yield; }
    s.sim = makeSim(s);
    if (s.sim.warm) {
      const [n, step] = s.sim.warm, chunk = Math.ceil(n / 70);
      let began = performance.now(); // тяжёлый разгон делим и по времени: иначе дёргается сцена, которая идёт сейчас
      for (let i = 0; i < n; i++) { step(i); if (i % chunk === chunk - 1 || performance.now() - began > 4) { yield; began = performance.now(); } }
    }
  }
  function complete(s) {
    s.hurry = true;
    while (!s.task.next().done);
    s.task = null;
  }
  function dispose(s) {
    if (!s) return;
    if (s.owned) s.owned.forEach(E.free);
    s.owned = null;
    zoom.dispose(s);
  }

  // ---------- Выбор ----------
  // «Мешок»: случайный порядок без повторов, пока не показаны все
  function makeBag(items) {
    let bag = [], last = null;
    return () => {
      if (!bag.length) {
        bag = items.slice();
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        if (bag[bag.length - 1] === last) bag.reverse();
      }
      return (last = bag.pop());
    };
  }
  const only = CATALOG.find((f) => f.id === cfg.only);
  let bags, nextGroup;
  function fillBags() {
    bags = {};
    for (const g in GROUPS) {
      const items = CATALOG.filter((f) => f.group === g);
      if (items.length && (!cfg.groups || cfg.groups.includes(g))) bags[g] = makeBag(items);
    }
    if (!Object.keys(bags).length) bags.fractal = makeBag(FRACTALS);
    nextGroup = makeBag(Object.keys(bags).flatMap((g) => Array(GROUPS[g].weight).fill(g)));
  }
  fillBags();
  let favoriteBag = null; // если задан — показываем только избранное
  function chooseNext() {
    if (cfg.stay && scene) return newScene(scene.f, tuned(scene)); // выбранные параметры остаются
    if (favoriteBag) {
      const fav = favoriteBag(), f = CATALOG.find((x) => x.id === fav.id);
      if (f) return newScene(f, fav);
    }
    if (only) return newScene(only);
    let f = bags[nextGroup()]();
    for (let i = 0; i < 40 && broken.has(f.id); i++) f = bags[nextGroup()]();
    return newScene(f);
  }

  // ---------- Смена сцен ----------
  let scene = null, first = null, upcoming = null, frame = 0, time = 0, paused = false;
  let mixing = 0;          // сколько ещё длится переход, с
  let mixTime = MIX_TIME;
  let oldRate = 0, oldScale = 1; // прошлый кадр продолжает приближаться с той же скоростью

  // Выбранное в «Параметрах»; номер добавляется отдельно
  const tuned = (s) => ({ knobs: { ...s.pinned }, speed: s.speed, ...(s.repaint ? { palette: s.paletteIndex } : {}) });
  // Та же сцена с новыми числами строится рядом и сменяет текущую, когда готова
  let draft = null, draftAt = 0;
  function remake(number = scene.number, wait = 0) {
    scene.wanted = number; draftAt = performance.now() + wait;
  }
  function workDraft() {
    if (draftAt && performance.now() >= draftAt) {
      dispose(draft); draftAt = 0;
      draft = newScene(scene.f, { ...tuned(scene), number: scene.wanted });
    }
    if (!draft) return;
    const until = performance.now() + 8;
    for (let i = 0; i < 4 && draft.task && performance.now() < until; i++) if (draft.task.next().done) draft.task = null;
    if (!draft.task) { const s = draft; draft = null; s.view = scene.view; show(s, QUICK); }
  }

  function show(s, mixLength = MIX_TIME) {
    dispose(draft); draft = null; draftAt = 0;
    if (opening !== s) dispose(opening);
    opening = null;
    if (s.task) complete(s);
    if (s.failed && !only && !favoriteBag && !s.asked) { // не нашлось, куда приближаться
      dispose(s); s = newScene(FRACTALS[0]); complete(s);
    }
    ensureBuffers();
    [buffers.comp, buffers.old] = [buffers.old, buffers.comp];
    oldRate = scene ? Math.max(scene.velocity, 0.015) : 0; oldScale = 1;
    dispose(scene);
    scene = s; scene.prev = null; seen = [...s.view];
    s.quality = !cfg.auto ? 1 : quality[s.f.group] || (touch ? 0.6 : 1) * (crashes.count ? 0.7 : 1); // телефону безопаснее начать с малого, чёткость поднимется сама
    if (upcoming === s) upcoming = null;
    mixing = mixTime = mixLength;
    ui.sceneChanged();
  }
  function next() { show(upcoming || chooseNext()); }
  function open(saved) {
    const f = CATALOG.find((x) => x.id === saved.id);
    if (!f) return false;
    // Шейдеры ещё не собраны: готовим сцену в фоне, а текущая идёт дальше. Иначе окно замерло бы на секунды
    if (scene && !paused && f.programs && !Object.values(f.programs).map((src) => E.program(...src)).every((p) => p.u)) {
      dispose(opening); opening = newScene(f, saved);
      return true;
    }
    show(newScene(f, saved));
    return false;
  }
  let opening = null; // сцена, которую выбрали вручную, пока она собирается
  function workOpening() {
    const until = performance.now() + 8, s = opening;
    for (let i = 0; i < 4 && s.task && performance.now() < until; i++) if (s.task.next().done) s.task = null;
    if (!s.task) show(s);
  }

  // Расчёт идёт шагами по 1/60 с, при низкой частоте кадров — по несколько за кадр
  function stepSim(s, dt) {
    if (!s.sim.step) return;
    s.debt = Math.min(3, s.debt + dt * 60);
    let n = Math.floor(s.debt + 0.25);
    s.debt -= n;
    for (; n > 0; n--) s.sim.step(s.age);
  }

  // ---------- Поворот сцены мышью или пальцем ----------
  const ACTIVE = 1200, WAIT = 5000; // сколько после поворота рисовать кадры на паузе и не сменять сцену, мс
  let held = false, turnedAt = -WAIT;
  function rotate(dx, dy) {
    const { view, f } = scene, [lo, hi] = Array.isArray(f.turns) ? f.turns : [-1.5, 1.5]; // дальше верх и низ поменялись бы местами
    view[0] += dx; view[1] = Math.min(hi, Math.max(lo, view[1] + dy));
    turnedAt = performance.now();
  }
  let seen = [0, 0];
  function glide(dt) {
    const s = scene, g = s.glide;
    if (!s.f.turns || !dt) return;
    if (!held && Math.hypot(...g) > 0.01) { rotate(g[0] * dt, g[1] * dt); g[0] *= Math.exp(-2.5 * dt); g[1] *= Math.exp(-2.5 * dt); }
    // Следы точек копятся на экране: при повороте старые гасим быстрее, иначе картинка смажется
    s.blur = Math.exp(-Math.hypot(s.view[0] - seen[0], s.view[1] - seen[1]) / (dt * 60) / 0.08);
    seen = [...s.view];
  }

  // ---------- Полёт камерой: сцены с полем fly ----------
  // push — куда лететь [вправо, вверх, вперёд] от −1 до 1, surge — толчок от колеса или щипка, он сам затухает
  const input = { push: [0, 0, 0], fast: false };
  let surge = 0;
  function fly(dt) {
    const { sim } = scene;
    if (!sim || !sim.fly) return;
    const push = [input.push[0], input.push[1], input.push[2] + surge];
    surge = Math.abs(surge) > 0.05 ? surge * Math.exp(-4 * dt) : 0;
    if (push.some((x) => x)) turnedAt = performance.now();
    sim.fly(dt, { push, fast: input.fast }, paused);
  }

  function advance(dt) {
    glide(dt);
    fly(dt);
    audio.update(dt);
    const s = scene, live = dt * s.tempo * (1 + 0.8 * audio.bass); // под музыку всё движется быстрее
    time += dt; s.age += live;
    // Пока сцену держат, автоповорот стоит, потом не спеша разгоняется. Всё остальное в сцене идёт своим ходом
    s.calm += ((held ? 0 : 1) - s.calm) * (1 - Math.exp(-dt * (held ? 12 : 1.2)));
    s.lag += live * (1 - s.calm);
    s.phase += audio.mid * dt * 0.05;
    mixing -= dt;
    oldScale *= Math.pow(2, -oldRate * dt);
    if (s.sim) {
      if (Math.min(...crop(s)) < 0.5) { // видно меньше половины (повернули телефон): лучше начать заново
        s.owned.forEach(E.free); s.age = s.lag = 0; s.sim = makeSim(s);
        if (s.sim.warm) for (let i = 0; i < s.sim.warm[0]; i++) s.sim.warm[1](i);
      }
      stepSim(s, live);
    } else zoom.advance(s, live, s.speed || cfg.speed, cfg.lock || cfg.hold);

    if (resizedAt && performance.now() - resizedAt > 300) { // окно больше не тянут: следующую сцену готовим уже под него
      resizedAt = 0;
      if (upcoming && upcoming.sim && Math.min(...crop(upcoming)) < 1) {
        const { f, saved, number } = upcoming;
        dispose(upcoming); upcoming = newScene(f, { ...saved, number });
      }
    }
    if (opening) { workOpening(); return; }
    if (draft || draftAt) { workDraft(); return; }
    if (mixing < 0 && !upcoming) upcoming = chooseNext();
    if (upcoming && upcoming.task && upcoming.task.next().done) {
      upcoming.task = null;
      if (upcoming.failed && !only && !favoriteBag) { dispose(upcoming); upcoming = null; }
    }
    if (s.sim ? s.age > s.f.duration : s.zoom >= s.depth) s.done = true;
    if (s.done && !cfg.hold && !cfg.lock && !held && performance.now() - turnedAt > WAIT && !(s.sim && s.sim.busy && s.sim.busy())) next();
  }

  // ---------- Кадр ----------
  function render() {
    ensureBuffers();
    ensureInner();
    frame++;
    const s = scene, { g, color, bloom, comp, old } = buffers;
    const cur = color[frame & 1], uCrop = crop(s);
    if (s.sim) s.sim.draw({ color: cur, g });
    else zoom.render(s, { cur, hist: color[(frame + 1) & 1], g, frame, time, detail: cfg.detail });

    let src = cur;
    if (cfg.glow) bloom.forEach((b, i) => {
      E.run(down, b, { uTexel: [1 / src.w, 1 / src.h], uFirst: i === 0 ? 1 : 0, uCrop: i === 0 ? uCrop : [1, 1] }, { uTex: src });
      src = b;
    });
    if (cfg.glow) for (let i = bloom.length - 1; i > 0; i--)
      E.run(up, bloom[i - 1], { uTexel: [1 / bloom[i].w, 1 / bloom[i].h] }, { uTex: bloom[i] }, { blend: 'add' });

    E.run(mix, comp, {
      uMix: Math.min(1, 1 - mixing / mixTime), uOldScale: oldScale, uTime: s.number % 1000,
      uBass: audio.bass, uBeat: audio.beat, uCrop, uGlow: cfg.glow * (s.f.glow ?? 1),
    }, { uTex: cur, uBloom: bloom[0], uOld: old });
    E.run(final, null, {}, { uTex: comp });
  }

  // ---------- Показатели для отладки ----------
  // Средние за полсекунды: числа каждого кадра мелькали бы и не читались
  const newMeter = () => ({ frames: 0, time: 0, worst: 0, cpu: 0, draw: [], step: [] });
  let meter = newMeter(), stats = null;
  let gap = true; // перед этим кадром показ не шёл (запуск, вкладка была скрыта) — не выдавать перерыв за долгий кадр
  document.addEventListener('visibilitychange', () => { gap = true; });
  function measure(raw, cpu) {
    if (E.stepTimer) for (let v; (v = E.stepTimer.read()) !== null;) meter.step.push(v);
    if (gap) { gap = false; meter = newMeter(); return; }
    const m = meter, mean = (list) => (list.length ? list.reduce((a, b) => a + b) / list.length : 0);
    m.frames++; m.time += raw; m.cpu += cpu; m.worst = Math.max(m.worst, raw);
    if (m.time < 500) return;
    stats = { fps: 1000 * m.frames / m.time, frame: m.time / m.frames, worst: m.worst, cpu: m.cpu / m.frames, gpu: m.draw.length ? mean(m.draw) + mean(m.step) : null };
    meter = newMeter();
  }

  // ---------- Цикл ----------
  let last = 0, due = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (cfg.fps) {
      if (now < due - 1) return;
      due = Math.max(due + 1000 / cfg.fps, now - 1000 / cfg.fps);
    }
    const raw = now - last; last = now;
    if (lost || REPORT.shown) return;
    try {
      if (paused) { // время стоит, но рассмотреть сцену с другой стороны можно
        if (scene.f.turns && now - turnedAt < ACTIVE) {
          glide(Math.min(raw, 50) / 1000);
          fly(Math.min(raw, 50) / 1000);
          if (scene.sim.still) scene.sim.step(scene.age);
          render();
        }
        return;
      }
      const began = performance.now(), stepTimer = cfg.stats && E.stepTimer;
      if (stepTimer) stepTimer.begin();
      advance(Math.min(raw, 50) / 1000);
      if (stepTimer) stepTimer.end();
      if (E.timer) E.timer.begin();
      render();
      if (E.timer) E.timer.end();
      adapt(raw);
      measure(raw, performance.now() - began);
      ui.tick(now);
      if (++smooth === 1) REPORT.stage('');
      if (smooth === 150) { failures = 0; if (touch) lookForBlack(); }
    } catch (e) { trouble(e); }
  }
  // Сцена не собралась или упала: показываем другую. Если не идёт ни одна — отчёт
  let smooth = 0, failures = 0;
  function trouble(e) {
    if (E.timer) { E.timer.end(); E.stepTimer.end(); }
    if (lost || E.gl.isContextLost()) return; // об этом позаботится webglcontextlost
    console.error(e);
    const bad = opening || draft || upcoming || scene || first;
    if (bad) broken.add(bad.f.id);
    smooth = 0;
    if (++failures > 4) { REPORT.show('Сцены не запускаются', `${[...broken].join(', ')}\n${e.stack || e}`); return; }
    if (opening) { dispose(opening); opening = null; } else if (draft) { dispose(draft); draft = null; } else if (upcoming) { dispose(upcoming); upcoming = null; } else if (scene) {
      try { next(); } catch (again) { REPORT.show('Сцены не запускаются', `${[...broken].join(', ')}\n${again.stack || again}`); }
    }
  }
  // Ошибок нет, но на экране пусто: отчёт показывает, на каком проходе пропала картинка
  function lookForBlack() {
    const { gl } = E, px = new Float32Array(4 * 64), { g, comp, bloom } = buffers;
    const light = (t) => {
      let sum = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      for (let i = 0; i < 16; i++) {
        gl.readPixels(Math.floor((t.w - 8) * ((i % 4) + 0.5) / 4), Math.floor((t.h - 8) * (Math.floor(i / 4) + 0.5) / 4), 8, 8, gl.RGBA, gl.FLOAT, px);
        for (let k = 0; k < px.length; k += 4) sum += Math.abs(px[k]) + Math.abs(px[k + 1]) + Math.abs(px[k + 2]);
      }
      return sum;
    };
    const all = light(comp);
    if (all > 0) return;
    REPORT.show('Картинка получается чёрной', `Сцена ${scene.f.id}, холст ${canvas.width}×${canvas.height}, чёткость ${scene.quality}\nсборка ${all}, цвет ${light(buffers.color[frame & 1])}, высота ${light(g)}, свечение ${light(bloom[0])}, ошибка GL ${gl.getError()}`);
  }

  // ---------- Управление (вызывает ui.js) ----------
  const app = {
    canvas, audio, cfg, GROUPS, CATALOG, COLORS, next, open,
    get scene() { return scene; },
    get paused() { return paused; },
    get buffers() { return buffers; },
    get stats() { return stats; },
    iterations: () => zoom.iterations(scene, cfg.detail),
    togglePause() { paused = !paused; },
    nextPalette() { app.setPalette((scene.paletteIndex + 1) % PALETTES.length); },
    setPalette(i) {
      scene.paletteIndex = i; scene.palette = PALETTES[i]; scene.repaint = true;
      if (draft) Object.assign(draft, { paletteIndex: i, palette: PALETTES[i], repaint: true });
      refresh();
    },
    // Число сейчас: выбранное или то, с которым работает сцена
    knob: (key) => (key === 'phase' ? ((scene.phase % 1) + 1) % 1 : COMMON.includes(key) ? scene[key] : key in scene.pinned ? scene.pinned[key] : scene.values[key]),
    setKnob(key, v, fresh) {
      scene.pinned[key] = v; apply(scene, key, v);
      if (draft) { draft.pinned[key] = v; apply(draft, key, v); }
      if (fresh) remake(draftAt || draft ? scene.wanted : scene.number, 200); else refresh();
    },
    setNumber(n) { remake(n >>> 0); },
    get number() { return draftAt || draft ? scene.wanted : scene.number; },
    resetKnobs() { scene.pinned = {}; scene.repaint = false; remake(app.number); },
    faster(k) { cfg.speed = Math.min(5, Math.max(0.2, (scene.speed || cfg.speed) * k)); scene.speed = 0; },
    // Поворот: углы в радианах; release — отпустили, дальше сцена крутится по инерции (радиан в секунду)
    get turnable() { return !!(scene && scene.f.turns); },
    grab() { if (!app.turnable) return; held = true; scene.glide = [0, 0]; },
    rotate(dx, dy) { if (app.turnable) rotate(dx, dy); },
    release(vx, vy) { held = false; turnedAt = performance.now(); if (app.turnable) scene.glide = [vx, vy]; },
    // Нажатие на сцену: tap(x, y) получает точку в её координатах — центр в нуле, высота 1, y вверх
    get tappable() { return !!(scene && scene.sim && scene.sim.tap); },
    tap(x, y) {
      if (!app.tappable) return;
      const [cw, ch] = crop(scene); // края могут быть обрезаны, и точка окна — не та же доля картинки
      scene.sim.tap((x / innerWidth - 0.5) * cw * scene.aspect, (0.5 - y / innerHeight) * ch);
      turnedAt = performance.now(); // человек занят сценой: сразу не сменяем
      if (paused) for (let i = 0; i < 2; i++) render();
    },
    // Рисование: сцена с полем pen получает весь путь указателя в тех же координатах. kind: down, move или up; ответ true — нажатие пришлось на то, что можно трогать
    get drawable() { return !!(scene && scene.f.pen); },
    pen(kind, x, y) {
      if (!app.drawable || !scene.sim) return false;
      const [cw, ch] = crop(scene), took = scene.sim.pen(kind, (x / innerWidth - 0.5) * cw * scene.aspect, (0.5 - y / innerHeight) * ch);
      if (took) { turnedAt = performance.now(); if (paused) for (let i = kind === 'move' ? 1 : 12; i > 0; i--) render(); } // на паузе плавные изменения доводим до конца сами
      return took;
    },
    // Полёт: направление от клавиш, толчок колесом, места с кнопок (−1 — камера летит сама)
    get flying() { return !!(scene && scene.f.fly); },
    drive(push, fast) { input.push = push; input.fast = fast; turnedAt = performance.now(); },
    thrust(k) { surge = Math.max(-3, Math.min(3, surge + k)); turnedAt = performance.now(); },
    goTo(i) { if (app.flying) { surge = 0; scene.glide = [0, 0]; scene.sim.go(i); turnedAt = performance.now() + 3000; } }, // на паузе хватит времени долететь
    // Описание показа, по которому его можно повторить
    snapshot() {
      const soon = draft || draftAt; // сцена перестраивается: цвет и место у новой будут свои
      return {
        id: scene.f.id, number: app.number,
        ...(soon && !scene.repaint ? {} : { palette: scene.paletteIndex }),
        ...(soon ? {} : { look: Object.fromEntries(COMMON.map((k) => [k, scene[k]])) }),
        ...(scene.sim ? {} : { speed: scene.speed || cfg.speed }),
        ...(Object.keys(scene.pinned).length ? { knobs: { ...scene.pinned } } : {}),
        ...(!scene.f.fly && scene.view.some((v) => v) ? { view: scene.view.map((v) => +v.toFixed(3)) } : {}),
        ...(scene.goal && !soon ? { goal: scene.goal, zoom: Math.max(0, scene.zoom - 0.5) } : {}),
      };
    },
    thumbnail(tw, th) {
      render(); // картинка холста доступна только сразу после отрисовки
      const c = Object.assign(document.createElement('canvas'), { width: tw, height: th });
      const k = Math.max(tw / canvas.width, th / canvas.height), iw = canvas.width * k, ih = canvas.height * k;
      c.getContext('2d').drawImage(canvas, (tw - iw) / 2, (th - ih) / 2, iw, ih);
      return c.toDataURL('image/jpeg', 0.72);
    },
    // Настройки из меню. fresh — следующую сцену надо выбрать заново
    configure(change, fresh) {
      Object.assign(cfg, change); due = 0;
      if (change.speed) scene.speed = 0;
      if (change.auto === false) { scene.quality = 1; for (const g in quality) delete quality[g]; }
      if (change.points) { // частицы заводятся при создании сцены, поэтому её надо построить заново
        if (scene.counted) remake(app.number);
        dispose(upcoming); upcoming = null;
      }
      if (paused && ['points', 'detail', 'glow', 'auto'].some((k) => k in change)) refresh();
      if (!fresh) return;
      fillBags(); dispose(upcoming); upcoming = null;
    },
    playFavorites(list) {
      favoriteBag = list && list.length ? makeBag(list) : null;
      dispose(upcoming); upcoming = null;
    },
  };
  // Следующая сцена с повтором уже могла собраться со старыми параметрами; на паузе кадр надо нарисовать самим
  function refresh() {
    if (cfg.stay) { dispose(upcoming); upcoming = null; }
    if (paused) { scene.prev = null; for (let i = 0; i < 6; i++) render(); }
  }
  const ui = createUI(app);
  let resizedAt = 0;
  addEventListener('resize', () => {
    resizedAt = performance.now();
    if (paused && scene && !lost) refresh(); // на паузе кадры не идут, и картинка растянулась бы
  });

  // Для проверки: открыть сцену id на доле пути part (0..1), нарисовать frames кадров с чёткостью q.
  // fresh — построить заново, можно с описанием: { id, number, knobs }
  window.debugShow = (id, part, frames = 24, q = 1, fresh = false) => {
    paused = true; frame = 0;
    const f = CATALOG.find((x) => x.id === id);
    if (!scene || scene.f !== f || fresh) show(newScene(f, fresh.id ? fresh : {}));
    mixing = 0; scene.quality = q;
    if (scene.sim) {
      while (scene.age < f.duration * part) { scene.age += 1 / 60; stepSim(scene, 1 / 60); if (scene.age % 0.5 < 1 / 60) render(); }
      for (let i = 0; i < 12; i++) render();
    } else {
      scene.age = 5; scene.turn = 5 * scene.spin; scene.prev = null;
      const v = scene.rate / 60; // камера движется, как при показе
      for (let i = 1 - frames; i <= 0; i++) { scene.zoom = Math.max(0, scene.depth * part + i * v); render(); }
    }
    return { canvas, depth: scene.depth, scene };
  };

  // Первая сцена тоже собирается по частям: иначе на слабой видеокарте страница надолго замирает
  function start(now) {
    if (!scene && !lost) {
      try {
        if (!first) { first = chooseNext(); REPORT.stage(`подготовка сцены ${first.f.id}`); }
        const until = performance.now() + 12;
        while (first.task && performance.now() < until) if (first.task.next().done) first.task = null;
        if (!first.task) { REPORT.stage(`первый кадр сцены ${first.f.id}`); show(first); }
      } catch (e) { scene = null; trouble(e); dispose(first); first = null; }
    }
    if (REPORT.shown) return;
    if (!scene) { requestAnimationFrame(start); return; }
    if (first !== scene) dispose(first); // сцену уже открыли через debugShow
    first = null; last = now; document.body.classList.remove('starting');
    loop(now);
  }
  requestAnimationFrame(start);
})(); } catch (e) { REPORT.show('Не удалось запустить', e.stack || e); throw e; }
