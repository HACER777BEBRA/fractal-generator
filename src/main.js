// Показ: выбор сцен, подготовка следующей, цикл кадров, сборка картинки.
(function () {
  'use strict';

  // ---------- Настройки (можно задать в адресе: index.html?fps=30&scale=0.7) ----------
  const params = new URLSearchParams(location.search);
  const num = (k, def, lo, hi) => {
    const v = parseFloat(params.get(k));
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  };
  const cfg = {
    fps: num('fps', 0, 5, 240),            // 0 = частота монитора
    scale: num('scale', 1, 0.25, 1),       // доля от полного разрешения
    speed: num('speed', 1, 0.2, 5),        // скорость приближения
    only: params.get('only') || params.get('fractal'), // показывать только эту сцену
    groups: params.get('show') ? params.get('show').split(',') : null, // какие группы показывать
    wallpaper: params.get('wallpaper') === '1', // без подписи, курсора и клавиш
    stay: false,                           // повторять текущую сцену с новыми числами
  };
  try { // выбранное в меню; то, что задано в адресе, важнее
    const saved = JSON.parse(localStorage.getItem('settings')) || {};
    for (const k of ['fps', 'scale', 'speed']) if (!params.has(k) && Number.isFinite(saved[k])) cfg[k] = saved[k];
    if (!cfg.groups && Array.isArray(saved.groups)) cfg.groups = saved.groups;
  } catch { /* память браузера недоступна */ }

  // Палитры: по 6 цветов, замкнуты в кольцо
  const PALETTES = [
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
  ].map((p) => new Float32Array(p.flatMap((h) =>
    [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)))));

  // Группы и их доля в показе: фракталов больше, поэтому сначала выбираем группу
  const GROUPS = {
    fractal: { name: 'Фрактал', weight: 3 },
    physics: { name: 'Космос и физика', weight: 2 },
    space: { name: 'Объёмный мир', weight: 2 },
    micro: { name: 'Микромир', weight: 2 },
    city: { name: 'Архитектура', weight: 2 },
    noise: { name: 'Случайный шум', weight: 1 },
    flow: { name: 'Поток частиц', weight: 2 },
    life: { name: 'Самоорганизация', weight: 3 },
    wave: { name: 'Волны и свет', weight: 1 },
    geometry: { name: 'Геометрия', weight: 2 },
  };
  for (const f of FRACTALS) f.group = 'fractal';
  const CATALOG = [...FRACTALS, ...SCENES];

  const MIX_TIME = 2.4; // длительность перехода между сценами, с

  const canvas = document.getElementById('view');
  const E = createEngine(canvas);
  if (!E) {
    document.getElementById('error').textContent =
      'Нужна видеокарта с WebGL 2. Проверьте, что в браузере включено аппаратное ускорение.';
    return;
  }
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());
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
  // Буферы самой сцены. Фрактал меняет только число посчитанных точек, остальные — разрешение
  const inner = () => (buffers.g ? [buffers.g, ...buffers.color] : []);
  function ensureInner() {
    const k = scene.sim ? scene.quality : 1;
    const w = Math.round(buffers.w * k), h = Math.round(buffers.h * k);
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
      for (let v; (v = E.timer.read()) !== null;) ms = v;
    } else if (raw < 250) { // точного времени нет, судим по частоте кадров
      const plan = 1000 / Math.min(60, cfg.fps || 60);
      ms = raw > plan * 1.4 ? BUDGET * raw / plan : BUDGET * (s.lowered ? 0.85 : 0.6);
    }
    if (ms === null) return;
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
  function newScene(f, saved = {}) {
    const number = saved.number === undefined ? Math.floor(Math.random() * 2 ** 32) : saved.number;
    const rand = random(number);
    const s = {
      f, number, rand, zoom: 0, depth: 0, age: 0, debt: 0, velocity: 0, prev: null,
      paletteIndex: Math.floor(rand() * PALETTES.length),
      phase: rand(), seed: [rand() * 60 + 5, rand() * 60 + 5],
      density: 0.2 + rand() * 0.12, quality: 1,
      spin: (rand() < 0.5 ? -1 : 1) * (0.008 + rand() * 0.01),
      goal: saved.goal || null,
    };
    if (saved.palette !== undefined) s.paletteIndex = saved.palette;
    s.palette = PALETTES[s.paletteIndex];
    s.zoom = saved.zoom || 0;
    s.task = build(s);
    return s;
  }
  function makeSim(s) {
    ensureBuffers();
    const { w, h } = buffers, own = (t) => { s.owned.push(t); return t; };
    s.owned = []; s.aspect = w / h;
    return s.f.create({
      w, h, clear: E.clear, mips: E.mips, write: E.write, audio,
      target: (tw, th, o) => own(E.target(tw, th, o)),
      data: (tw, th, a) => own(E.data(tw, th, a)),
      // Один проход: программа, куда рисуем, числа, текстуры
      run(name, dst, uniforms, textures, o = {}) {
        E.run(E.program(...s.f.programs[name]), dst, {
          uTime: o.time === undefined ? s.age : o.time, uPhase: s.phase, uPal: { vec3: s.palette },
          uBass: audio.bass, uTreble: audio.treble, ...uniforms,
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
      for (let i = 0; i < n; i++) { step(i); if (i % chunk === chunk - 1) yield; }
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
    if (cfg.stay && scene) return newScene(scene.f);
    if (favoriteBag) {
      const fav = favoriteBag(), f = CATALOG.find((x) => x.id === fav.id);
      if (f) return newScene(f, fav);
    }
    return newScene(only || bags[nextGroup()]());
  }

  // ---------- Смена сцен ----------
  let scene = null, upcoming = null, frame = 0, time = 0, paused = false;
  let mixing = 0;          // сколько ещё длится переход, с
  let oldRate = 0, oldScale = 1; // прошлый кадр продолжает приближаться с той же скоростью

  function show(s) {
    if (s.task) complete(s);
    if (s.failed && !only && !favoriteBag) { // не нашлось, куда приближаться
      dispose(s); s = newScene(FRACTALS[0]); complete(s);
    }
    ensureBuffers();
    [buffers.comp, buffers.old] = [buffers.old, buffers.comp];
    oldRate = scene ? Math.max(scene.velocity, 0.015) : 0; oldScale = 1;
    dispose(scene);
    scene = s; scene.prev = null;
    s.quality = quality[s.f.group] || 1;
    if (upcoming === s) upcoming = null;
    mixing = MIX_TIME;
    ui.sceneChanged();
  }
  function next() { show(upcoming || chooseNext()); }
  function open(saved) {
    const f = CATALOG.find((x) => x.id === saved.id);
    if (f) show(newScene(f, saved));
  }

  // Расчёт идёт шагами по 1/60 с, при низкой частоте кадров — по несколько за кадр
  function stepSim(s, dt) {
    if (!s.sim.step) return;
    s.debt = Math.min(3, s.debt + dt * 60);
    let n = Math.floor(s.debt + 0.25);
    s.debt -= n;
    for (; n > 0; n--) s.sim.step(s.age);
  }

  function advance(dt) {
    audio.update(dt);
    const s = scene, live = dt * (1 + 0.8 * audio.bass); // под музыку всё движется быстрее
    time += dt; s.age += live;
    s.phase += audio.mid * dt * 0.05;
    mixing -= dt;
    oldScale *= Math.pow(2, -oldRate * dt);
    if (s.sim) {
      if (Math.abs(s.aspect - buffers.w / buffers.h) > 0.03) { // сетки рассчитаны на пропорции окна
        s.owned.forEach(E.free); s.age = 0; s.sim = makeSim(s);
        if (s.sim.warm) for (let i = 0; i < s.sim.warm[0]; i++) s.sim.warm[1](i);
      }
      stepSim(s, live);
    } else zoom.advance(s, live, cfg.speed);

    if (mixing < 0 && !upcoming) upcoming = chooseNext();
    if (upcoming && upcoming.task && upcoming.task.next().done) {
      upcoming.task = null;
      if (upcoming.failed && !only && !favoriteBag) { dispose(upcoming); upcoming = null; }
    }
    if (s.sim ? s.age > s.f.duration : s.zoom >= s.depth) next();
  }

  // ---------- Кадр ----------
  function render() {
    ensureBuffers();
    ensureInner();
    frame++;
    const s = scene, { g, color, bloom, comp, old } = buffers;
    const cur = color[frame & 1];
    if (s.sim) s.sim.draw({ color: cur, g });
    else zoom.render(s, { cur, hist: color[(frame + 1) & 1], g, frame, time });

    let src = cur;
    bloom.forEach((b, i) => {
      E.run(down, b, { uTexel: [1 / src.w, 1 / src.h], uFirst: i === 0 ? 1 : 0 }, { uTex: src });
      src = b;
    });
    for (let i = bloom.length - 1; i > 0; i--)
      E.run(up, bloom[i - 1], { uTexel: [1 / bloom[i].w, 1 / bloom[i].h] }, { uTex: bloom[i] }, { blend: 'add' });

    E.run(mix, comp, {
      uMix: Math.min(1, 1 - mixing / MIX_TIME), uOldScale: oldScale, uTime: s.number % 1000,
      uBass: audio.bass, uBeat: audio.beat,
    }, { uTex: cur, uBloom: bloom[0], uOld: old });
    E.run(final, null, {}, { uTex: comp });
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
    if (paused) return;
    advance(Math.min(raw, 50) / 1000);
    if (E.timer) E.timer.begin();
    render();
    if (E.timer) E.timer.end();
    adapt(raw);
    ui.tick(now);
  }

  // ---------- Управление (вызывает ui.js) ----------
  const app = {
    canvas, audio, cfg, GROUPS, CATALOG, next, open,
    get scene() { return scene; },
    get paused() { return paused; },
    get buffers() { return buffers; },
    iterations: () => zoom.iterations(scene),
    togglePause() { paused = !paused; },
    nextPalette() {
      scene.paletteIndex = (scene.paletteIndex + 1) % PALETTES.length;
      scene.palette = PALETTES[scene.paletteIndex];
    },
    faster(k) { cfg.speed = Math.min(5, Math.max(0.2, cfg.speed * k)); },
    // Описание показа, по которому его можно повторить
    snapshot: () => ({
      id: scene.f.id, number: scene.number, palette: scene.paletteIndex,
      ...(scene.goal ? { goal: scene.goal, zoom: Math.max(0, scene.zoom - 0.5) } : {}),
    }),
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
      if (!fresh) return;
      fillBags(); dispose(upcoming); upcoming = null;
    },
    playFavorites(list) {
      favoriteBag = list && list.length ? makeBag(list) : null;
      dispose(upcoming); upcoming = null;
    },
  };
  const ui = createUI(app);

  // Для проверки: открыть сцену id на доле пути part (0..1), нарисовать frames кадров с чёткостью q
  window.debugShow = (id, part, frames = 24, q = 1, fresh = false) => {
    paused = true; frame = 0;
    const f = CATALOG.find((x) => x.id === id);
    if (scene.f !== f || fresh) show(newScene(f));
    mixing = 0; scene.quality = q;
    if (scene.sim) {
      while (scene.age < f.duration * part) { scene.age += 1 / 60; stepSim(scene, 1 / 60); if (scene.age % 0.5 < 1 / 60) render(); }
      for (let i = 0; i < 12; i++) render();
    } else {
      scene.age = 5; scene.prev = null;
      const v = scene.rate / 60; // камера движется, как при показе
      for (let i = 1 - frames; i <= 0; i++) { scene.zoom = Math.max(0, scene.depth * part + i * v); render(); }
    }
    return { canvas, depth: scene.depth, scene };
  };

  show(chooseNext());
  requestAnimationFrame((t) => { last = t; loop(t); });
})();
