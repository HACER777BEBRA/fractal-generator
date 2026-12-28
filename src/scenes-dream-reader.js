// «Сон: сообщение»: Читатель — крошечная сеть, которая по словам решает, какие картины приснятся и насколько бурно.
// Рисует сон та же пара сетей, что и в «Сон: живопись». Обучение — в tools/dream/reader.py, веса — в dream-reader-data.js.
(function () {
  'use strict';
  const R = window.READER, { buckets: N, dim: DIM, hidden: H, dreams: KEYS } = R.shape, LIMIT = 200;
  const FADE = 1.6; // за сколько секунд новый сон сменяет прежний

  // ---------- Читатель ----------
  let net = null; // распаковываем при первом чтении
  function unpack() {
    if (net) return net;
    const raw = atob(R.table), table = new Float32Array(raw.length);
    for (let i = 0; i < table.length; i++) table[i] = (raw.charCodeAt(i) << 24 >> 24) * R.scale[i % (DIM + 1)];
    return net = { table, ...Object.fromEntries(['a', 'ab', 'b', 'bb'].map((k) => [k, DREAM_PAINT.half(R[k])])) };
  }
  // FNV-1a. Разбор слов и номера кусочков — те же, что в grams() из reader.py
  function number(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
    return (h ^ h >>> 15) >>> 0;
  }
  const words = (text) => (text.toLowerCase().replace(/ё/g, 'е').match(/[a-zа-я0-9]+|[!?]+|\.{2,}|…|\)+|\(+|[\u{1f300}-\u{1faff}\u2600-\u27bf]/gu) || []).slice(0, 24);
  function pieces(text) {
    let last = '';
    return words(text).map((w) => {
      if ('!?.()'.includes(w[0])) w = w.slice(0, 3); // «!!!!!» и «!!!» — одно и то же
      const full = [...`<${w}>`], parts = [`=${w}`];
      if (last) parts.push(`${last}_${w}`);
      for (const n of [3, 4, 5]) if (full.length > n) for (let i = 0; i + n <= full.length; i++) parts.push(full.slice(i, i + n).join(''));
      last = w; return parts.slice(0, 28);
    });
  }
  const softmax = (v) => { const top = Math.max(...v), e = v.map((x) => Math.exp(x - top)), sum = e.reduce((a, b) => a + b, 0); return e.map((x) => x / sum); };
  const layer = (x, w, b) => Array.from(b, (sum, r) => { for (let i = 0; i < x.length; i++) sum += w[r * x.length + i] * x[i]; return sum; });
  // Сообщение → вероятности картин и сила движения от 0 до 9
  function read(text) {
    const { table, a, ab, b, bb } = unpack(), mean = new Float32Array(DIM); let all = 0.3;
    for (const list of pieces(text)) {
      const v = new Float32Array(DIM + 1);
      for (const p of list) for (let i = 0, at = number(p) % N * (DIM + 1); i <= DIM; i++) v[i] += table[at + i];
      const k = 1 / Math.sqrt(list.length), weight = Math.exp(v[DIM] * k); all += weight;
      for (let i = 0; i < DIM; i++) mean[i] += v[i] * k * weight;
    }
    const y = layer(layer(mean.map((v) => v / all), a, ab).map((v) => Math.max(v, 0)), b, bb), move = softmax(y.slice(KEYS.length));
    return { dreams: softmax(y.slice(0, KEYS.length)), move: move.reduce((sum, p, i) => sum + p * i, 0) };
  }

  window.DREAM_READER = { read }; // для сверки с обучением: tools/dream/check-reader.mjs

  // ---------- Сон ----------
  const order = DREAM_PAINTINGS.map(({ key }) => KEYS.indexOf(key)); // порядок картин в двух файлах весов может разойтись
  // Случайность сна берём из самих слов: одно сообщение — всегда один сон, а регистр и лишние пробелы не важны
  function luck(text) {
    let a = number(words(text).join(' '));
    return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function plan(text) {
    const { dreams, move } = read(text), p = order.map((i) => dreams[i]), top = [...p].sort((a, b) => b - a);
    // Слабые догадки не показываем: с ними любой сон превращался бы в одинаковую пестроту
    const usual = p.map((v) => (v >= top[0] * 0.18 && v >= top[3] ? v : 0)), rand = luck(text);
    return { rand, start: Math.floor(rand() * 4096), usual, move };
  }

  const ASK = ['мне снится море', 'за окном гроза, и мне страшно', 'бабушка связала шарф', 'мы победили!', 'спокойной ночи', 'я тебя люблю', 'пожар в старом доме', 'заблудился в джунглях', 'теорема Пифагора', 'пахнет корицей', 'первый снег', 'мне одиноко'];

  // ---------- Поле для сообщения ----------
  const FORM = (() => {
    let form, input, seen = -1e4, tell = null;
    function build() {
      const css = document.createElement('style');
      css.textContent = `#tell { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); display: flex; gap: 6px; width: min(620px, calc(100vw - 300px)); min-width: 260px; box-sizing: border-box; padding: 6px; border-radius: 10px; background: var(--glass); transition: opacity .3s; }
        #tell[hidden] { display: none; }
        #tell input { flex: 1; min-width: 0; font: inherit; color: #fff; background: rgba(255, 255, 255, .09); border: 1px solid var(--line); border-radius: 7px; padding: 6px 10px; }
        #tell button { padding: 6px 12px; border-radius: 7px; font-size: 14px; } #tell button:hover { background: rgba(255, 255, 255, .13); }
        body.idle #tell:not(:focus-within), body.menu #tell { opacity: 0; pointer-events: none; }
        @media (max-width: 760px) { #tell { top: calc(64px + env(safe-area-inset-top)); width: calc(100vw - 24px); } }`;
      form = document.createElement('form'); form.id = 'tell'; form.hidden = true; form.autocomplete = 'off';
      input = Object.assign(document.createElement('input'), { placeholder: 'Напишите сообщение, и оно приснится', maxLength: LIMIT, enterKeyHint: 'go' }); input.setAttribute('aria-label', 'Сообщение для сна');
      form.append(input, Object.assign(document.createElement('button'), { textContent: 'Приснись' }));
      form.onsubmit = (e) => { e.preventDefault(); if (words(input.value).length && tell) { tell(input.value.trim()); input.blur(); } };
      input.onkeydown = (e) => { if (e.key === 'Escape') input.blur(); e.stopPropagation(); }; // иначе буквы сообщения нажимали бы клавиши показа
      document.head.append(css); document.body.append(form);
    }
    // Поле видно, только пока сцена на экране: draw() отмечается здесь каждый кадр
    setInterval(() => { const on = performance.now() - seen < 1500 || (form && !form.hidden && form.contains(document.activeElement)); if (on && !form) build(); if (form && form.hidden === on) form.hidden = !on; }, 300);
    return { typing: () => !!form && document.activeElement === input, seen(f) { seen = performance.now(); tell = f; } };
  })();

  KIT.push({ id: 'dream-reader', name: 'Сон: сообщение', group: 'dream', duration: 60 }, DREAM_PAINT.programs, (ctx, s) => {
    const example = ASK[Math.floor(s.rand() * ASK.length)];
    let text, dream, clock = 0, last = 0, next = false; // clock — возраст сна; у показа свой отсчёт, он начинается заново с каждым сообщением
    function begin() {
      text = typeof s.pinned.message === 'string' ? s.pinned.message.slice(0, LIMIT) : example; // сообщение хранится вместе с параметрами и попадает в избранное
      const p = plan(text), options = { ...p, turn: () => s.knob('swirl', 0.7 + p.move * 0.12), pace: 0.4 + p.move * 0.3 };
      if (dream) dream.restart(options); else dream = DREAM_PAINT.canvas(ctx, s, options);
      clock = 0; next = false;
    }
    const tell = (message) => { s.pinned.message = message; s.age = last = 0; next = true; };
    begin();
    return {
      busy: FORM.typing, // не сменять сцену, пока человек пишет
      step(t) {
        clock += Math.max(0, t - last); last = t;
        if (next && t > FADE / 2) begin();
        dream.step(clock);
      },
      draw(out) { FORM.seen(tell); dream.draw(out, next ? Math.max(0, 1 - s.age / FADE * 2) : Math.min(1, 0.02 + clock / FADE * 2)); },
      facts: () => [`Сообщение: «${text}»`, ...dream.facts()],
    };
  });
})();
