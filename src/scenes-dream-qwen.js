// Сны нейросети: веса рисующей сети — мысли настоящей языковой модели Qwen4.
// Слой N рисующей сети задан состоянием слоя N модели. Мысли берутся из записи (dream-qwen-data.js),
// а если страницу отдал tools/qwen/server.py — у модели, запущенной на этом компьютере.
(function () {
  'use strict';
  const LAYERS = 40, PER = 72, SIZE = LAYERS * PER;
  const WORD = 0.8, REST = 8, BREAK = 3; // секунды: слово, показ готовой картинки, распад в шум перед новым ответом
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

  // Каждый кадр — среднее мыслей всех слов до него. change — насколько слово его повернуло: 1 — всё заново, 0 — ничего не изменило
  function append(answer, word) {
    const raw = atob(word.w), last = answer.frames.at(-1), sum = new Float32Array(SIZE), mean = new Float32Array(SIZE);
    let power = 0, change = 0;
    for (let i = 0; i < SIZE; i++) { sum[i] = (raw.charCodeAt(i) << 24 >> 24) / 32 + (last ? last.sum[i] : 0); power += sum[i] * sum[i]; }
    // Среднее бледнее отдельных мыслей, поэтому возвращаем ему обычный разброс весов
    power = Math.sqrt(power / SIZE) || 1;
    for (let i = 0; i < SIZE; i++) { mean[i] = sum[i] / power; if (last) change += (mean[i] - last.mean[i]) ** 2; }
    answer.frames.push({ sum, mean, change: last ? Math.min(1, Math.sqrt(change / SIZE / 2)) : 1, text: word.text });
  }
  const make = (q, words, live) => { const a = { q, live, frames: [] }; for (const w of words) append(a, w); return a; };

  // Живая модель. С диска и в приложении страница никуда не обращается: спрашиваем, только если нас отдал свой же сервер
  const LIVE = (() => {
    if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return null;
    let id = 0, answer = null, seen = 0, form, input, note, busy = false, ready = false;
    async function poll() {
      try {
        const r = await fetch(`/thought?id=${id}&from=${answer ? answer.frames.length : 0}`), o = r.ok ? await r.json() : null;
        if (!o) return;
        ready = o.ready;
        if (o.id && o.id !== id) { id = o.id; answer = make(o.q, [], true); }
        if (answer && o.from === answer.frames.length) for (const w of o.words) append(answer, w);
        busy = !o.done; say(!ready ? 'Модель загружается' : busy ? 'Qwen4 думает' : '');
      } catch { ready = false; say('Сервер Qwen4 не отвечает'); }
    }
    function say(text) { if (note && note.textContent !== text) note.textContent = text; if (form) form.elements.ask.disabled = !ready || busy; }
    async function ask(e) {
      e.preventDefault(); const prompt = input.value.trim(); if (!prompt || busy || !ready) return;
      busy = true; say('Qwen4 думает'); input.blur();
      try {
        const r = await fetch('/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, max_tokens: 300, temp: 0.3, brief: true }) });
        if (!r.ok) { say((await r.json()).error); return; }
        // Слова сцена забирает через /thought, а этот поток надо дочитать: оборванный останавливает модель
        for (const rd = r.body.getReader(); !(await rd.read()).done;);
      } catch { say('Сервер Qwen4 не отвечает'); } finally { busy = false; }
    }
    function build() {
      const css = document.createElement('style');
      css.textContent = `#ask { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; width: min(780px, calc(100vw - 300px)); min-width: 260px; box-sizing: border-box; padding: 6px; border-radius: 10px; background: var(--glass); transition: opacity .4s; }
        #ask input { flex: 1 1 180px; min-width: 0; font: inherit; color: #fff; background: rgba(255, 255, 255, .09); border: 1px solid var(--line); border-radius: 7px; padding: 6px 10px; }
        #ask button, #ask a { padding: 6px 12px; border-radius: 7px; font-size: 14px; color: inherit; text-decoration: none; } #ask :is(button, a):hover { background: rgba(255, 255, 255, .13); } #ask button:disabled { opacity: .5; }
        #ask span:not(:empty) { flex: 1 0 100%; padding: 0 10px 2px; font-size: 13px; color: var(--dim); }
        body.idle #ask:not(:focus-within), body.menu #ask { opacity: 0; pointer-events: none; }`;
      form = document.createElement('form'); form.id = 'ask'; form.hidden = true;
      input = Object.assign(document.createElement('input'), { placeholder: 'Спросить Qwen4', maxLength: 1000 }); input.setAttribute('aria-label', 'Спросить Qwen4');
      const go = Object.assign(document.createElement('button'), { name: 'ask', textContent: 'Спросить' }), map = Object.assign(document.createElement('a'), { href: '/qwen', target: '_blank', textContent: 'Карта слоёв' });
      note = document.createElement('span'); note.setAttribute('role', 'status');
      form.append(input, go, map, note); form.onsubmit = ask;
      input.onkeydown = (e) => { if (e.key === 'Escape') input.blur(); e.stopPropagation(); }; // иначе буквы вопроса нажимали бы клавиши показа
      document.head.append(css); document.body.append(form);
    }
    // Поле видно, только пока сцена на экране: draw() отмечается здесь каждый кадр
    setInterval(() => { const on = performance.now() - seen < 1500 || (form && form.contains(document.activeElement)); if (on) { if (!form) build(); poll(); } if (form) form.hidden = !on; }, 400);
    return { seen() { seen = performance.now(); }, answer: () => (answer && answer.frames.length ? answer : null), busy: () => busy };
  })();

  KIT.push({ id: 'dream-qwen', name: 'Сон: мысли Qwen4', group: 'dream', duration: 60 }, {
    field: [KIT.FRAG + `uniform sampler2D uThought; uniform float uNoise, uGrain, uZoom, uWild;
      vec4 w(int l, int i){ return texelFetch(uThought, ivec2(i, l), 0); }
      vec4 wake(vec4 x){ return vec4(sin(x.xy*1.3), tanh(x.zw)); }
      vec3 chance(vec3 p){ p = fract(p*vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx)*p.zyx); }
      void main(){
        // Шум: точка смотрит не в своё место, а в случайное рядом. Мысль устоялась — все точки на местах
        vec3 h = chance(vec3(gl_FragCoord.xy, uGrain)); float a = 6.2831853*h.x;
        vec2 u = UV*2. + vec2(cos(a), sin(a))*sqrt(-2.*log(1. - h.y*.9999))*uNoise; float r = length(u), k = uZoom*1.35;
        vec4 x = vec4(u*k, r*k*1.1 - 1.1, sin(u.x*k*1.5 + u.y*k*.9 + uTime*.07)), y = vec4(cos(u.y*k*1.7 - uTime*.05), sin(u.x*k*1.1 - u.y*k*1.5), u.x*u.y*k, .7*sin(uTime*.13));
        float relief = 0., g = .42*uWild;
        // Остаточная сеть, как в «Акварельных далях»: слой прибавляет к прошлому свою поправку
        for (int l = 0; l < ${LAYERS}; l++) {
          vec4 dx = wake((w(l,0)*x.x + w(l,1)*x.y + w(l,2)*x.z + w(l,3)*x.w + w(l,4)*y.x + w(l,5)*y.y + w(l,6)*y.z + w(l,7)*y.w)*g + w(l,16)*.6);
          vec4 dy = wake((w(l,8)*x.x + w(l,9)*x.y + w(l,10)*x.z + w(l,11)*x.w + w(l,12)*y.x + w(l,13)*y.y + w(l,14)*y.z + w(l,15)*y.w)*g + w(l,17)*.6);
          x += .26*dx; y += .26*dy; relief += dx.z*dy.w;
        }
        // Оттенок чуть сдвигает и сама мысль: у разных ответов разные цвета одной палитры
        float hue = uPhase + .12*w(${LAYERS - 1}, 16).x + .13*sin(x.x*1.3 + y.y*.8) + .03*relief;
        float lit = .5 + .5*sin(x.z*1.5 + y.w*1.2 + .2*relief + uBass*.6), edge = pow(.5 + .5*sin(x.w*2.6 + y.x*1.8), 12.);
        vec3 c = mix(palette(hue), bright(hue), .35)*(.06 + .8*lit*lit) + bright(hue + .3)*edge*(.08 + .5*lit)*(1. + uBass);
        outColor = vec4(c*(1. + min(uNoise, .5)*(h.z - .5)), 1.);
      }`],
    show: [KIT.FRAG + 'uniform sampler2D uTex; void main(){ outColor = vec4(texture(uTex, gl_FragCoord.xy/uRes).rgb, 1.); }'],
  }, (ctx, s) => {
    const tape = window.QWEN_DREAMS, p = s.link({ uZoom: 0.8 + s.rand() * 0.7 }), done = [];
    let which = Math.floor(s.rand() * tape.length), order = 0;
    const recorded = () => { const i = which++ % tape.length; return done[i] = done[i] || make(tape[i].q, tape[i].words, false); };
    let now = (LIVE && LIVE.answer()) || recorded(), k = 0, t0 = 0, from = null, noise = 1, rest = 0;
    const mix = new Float32Array(SIZE), tex = ctx.data(PER / 4, LAYERS, new Float32Array(SIZE)), small = ctx.sized(0.75);
    const begin = (next, t) => { from = { mean: mix.slice(), noise }; now = next; k = 0; t0 = t; rest = 0; order++; };
    function step(t) {
      const live = LIVE && LIVE.answer();
      if (live && live !== now) begin(live, t);
      const f = now.frames[k], fresh = k === 0 && from, behind = now.live ? now.frames.length - 1 - k : 0, x = (t - t0) / (fresh ? BREAK : Math.max(0.15, WORD / (1 + behind * 0.2))); // живая модель быстрее показа: чем больше отстали, тем короче слово
      if (fresh) { // старая картинка рассыпается, и из того же шума собирается новая
        const out = ease(x * 2), swap = ease(x * 2 - 1); noise = from.noise + (1 - from.noise) * out;
        for (let i = 0; i < SIZE; i++) mix[i] = from.mean[i] * (1 - swap) + f.mean[i] * swap;
      } else {
        const a = k ? now.frames[k - 1] : null, e = ease(x); noise = a ? a.change + (f.change - a.change) * e : 1;
        for (let i = 0; i < SIZE; i++) mix[i] = a ? a.mean[i] + (f.mean[i] - a.mean[i]) * e : f.mean[i];
      }
      if (x < 1) return;
      if (k + 1 < now.frames.length) { k++; t0 = t; rest = 0; return; }
      if (now.live) return; // ответ живой модели держим до следующего вопроса
      rest = rest || t; if (t - rest > REST) begin(recorded(), t);
    }
    return {
      step,
      draw(out) {
        if (LIVE) LIVE.seen();
        s.link(p); ctx.write(tex, mix);
        ctx.run('field', small, { uSeed: s.seed, uNoise: 0.9 * noise * noise, uGrain: order % 50 + 1, ...p }, { uThought: tex });
        ctx.run('show', out.color, {}, { uTex: small });
      },
      facts: () => [`${now.live ? 'Qwen4 отвечает сейчас' : 'записанный ответ Qwen4'}: «${now.q}»`, now.frames.slice(0, k + 1).map((f) => f.text).join('').replace(/\*\*/g, ''),
        `последнее слово сдвинуло мысль на ${Math.round(now.frames[k].change * 100)}%`, `в рисующей сети ${SIZE.toLocaleString('ru')} чисел из 40 слоёв модели`],
    };
  });
})();
