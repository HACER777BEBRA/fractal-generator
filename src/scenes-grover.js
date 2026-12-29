// «Алгоритм Гровера»: честная эмуляция квантового поиска. Состояние n кубитов — 2ⁿ амплитуд, и каждая
// точка поля — одна из них: высота показывает размер волны, цвет — её знак.
// Амплитуды считает JS вентиль за вентилем: их немного, зато измерение берёт вероятности прямо из них.
(function () {
  'use strict';
  const { FRAG, HEAD, push } = KIT, FAR = 3.4, TALL = 0.56; // расстояние до поля и высота волны, у которой вся вероятность
  const ease = (t) => t * t * (3 - 2 * t);

  // Общее для точек, стеблей и колец: номер варианта, его волна и место на экране. То же самое считает place() ниже
  const POINT = HEAD + `uniform sampler2D uState; uniform vec4 uCam; uniform vec3 uFit; uniform float uMix; out vec2 vAt; flat out float vH, vPix, vMark;
vec3 look(vec3 p){ float x = p.x*uCam.x + p.z*uCam.y, z = p.z*uCam.x - p.x*uCam.y, d = ${FAR.toFixed(1)} - p.y*uCam.w - z*uCam.z; return vec3(x*uFit.x/d, (p.y*uCam.z - z*uCam.w)*uFit.x/d + uFit.y, uFit.x/d); }
void show(vec2 p){ gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }
vec2 corner(){ int k = gl_VertexID % 6; return vec2(k == 1 || k == 2 || k == 4 ? 1. : -1., k == 2 || k == 4 || k == 5 ? 1. : -1.); }
vec3 base(){ ivec2 n = textureSize(uState, 0); int i = gl_VertexID/6; ivec2 c = ivec2(i % n.x, i/n.x); vec4 s = texelFetch(uState, c, 0); vH = mix(s.x, s.y, uMix); vMark = s.z;
  vec2 q = (vec2(c) + .5 - .5*vec2(n))*uFit.z; return vec3(q.x, 0., q.y); }
`;
  // Цвета знаков раздвигаются: в блёклых палитрах вверх и вниз иначе не различить. Если всё равно похожи — голубой и оранжевый
  const SIGN = `vec3 pure(vec3 c){ c = max(c, .06); return c/max(c.r, max(c.g, c.b)); }
vec3 sign2(float up){ vec3 a = bright(uPhase + .15), b = bright(uPhase + .62), d = a - b; d *= .8/max(length(d), .1); a = pure(a + d); b = pure(b - d);
  float same = smoothstep(.8, .4, length(a - b)); return mix(mix(b, vec3(1., .35, .08), same), mix(a, vec3(.12, .7, 1.), same), up); }
vec3 tone(float h){ return sign2(smoothstep(-.012, .012, h)); }
`;
  const IN = FRAG + SIGN + 'in vec2 vAt; flat in float vH, vPix, vMark;\n';

  push({ id: 'grover', name: 'Алгоритм Гровера', group: 'physics', duration: 57, glow: 0.6, turns: [-0.8, 0.5] }, {
    back: [FRAG + 'uniform float uFlash; void main(){ vec2 u = UV + vec2(0, .12); outColor = vec4(palette(uPhase + .05)*(.06 + .2*uFlash)*exp(-dot(u, u)*2.5), 1.); }'],
    bead: [IN + `void main(){ float r = length(vAt), m = smoothstep(1., 1. - min(1., 2.*vPix), r), a = abs(vH), l = .05 + .3*smoothstep(0., .02, a) + 1.3*a;
        outColor = vec4(mix(tone(vH), vec3(1.), .55*smoothstep(.3, 1., a)*(1. - r))*l*m*(1.15 - .6*r*r)*(1. + .25*uBass), 0.); }`,
      POINT + `void main(){ vec3 b = base(); b.y = vH*${TALL}; vec3 p = look(b); float r = uFit.z*.34*(1. + 2.2*smoothstep(.25, 1., abs(vH)))*p.z; r = max(r, .8/uRes.y); vPix = 1./(r*uRes.y); vAt = corner(); show(p.xy + vAt*r); }`],
    // Стебель от поля до точки: без него высоту не понять
    stem: [IN + 'void main(){ outColor = vec4(tone(vH)*(1. - vAt.x*vAt.x)*(.06 + 1.3*abs(vH))*(.35 + .65*vAt.y), 0.); }',
      POINT + `void main(){ vec3 b = base(); vec2 o = corner(); float t = o.y*.5 + .5; vPix = 0.; vAt = vec2(o.x, t); b.y = vH*${TALL}*t; vec3 p = look(b); show(p.xy + vec2(o.x*max(uFit.z*(.12 + .3*smoothstep(.25, 1., abs(vH)))*p.z, .8/uRes.y), 0.)); }`],
    // Кольцо на поле вокруг искомого варианта
    ring: [IN + 'void main(){ float r = length(vAt); outColor = vec4(vec3(.75)*smoothstep(.16, .04, abs(r - .8)), 0.); }',
      POINT + 'void main(){ vec3 b = base(); vPix = 0.; vAt = corner(); vec2 o = vAt*max(uFit.z*1.5, .012); vec3 p = look(b + vec3(o.x, 0., o.y)); show(vMark > .5 ? p.xy : vec2(9)); }'],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, n = Math.round(s.knob('qubits', 13)), want = Math.round(s.knob('marks', 1)), swift = () => s.knob('swift', 1), N = 2 ** n;
    swift(); // «Параметрам» нужно обычное значение до первого шага
    const bits = Math.min(n - 2, Math.max(2, Math.round((n + Math.log2(asp * 1.15)) / 2))), cols = 2 ** bits, rows = N / cols, cell = 2 / Math.max(cols, rows), X = cols * cell / 2, Z = rows * cell / 2;
    const theta = Math.asin(Math.sqrt(want / N)), best = Math.max(1, Math.round(Math.PI / 4 / theta - 0.5)), lost = Math.max(best + 1, Math.round(Math.PI / 2 / theta - 0.5)); // сколько шагов до вершины и до дна
    const amp = new Float32Array(N), cells = new Float32Array(N * 4), uState = ctx.data(cols, rows, cells);
    let marks = [], tale, beat, t = 0, flash = 0, steps = 0, fresh = true, last = '';

    // ---------- Квантовый компьютер ----------
    const zero = () => { amp.fill(0); amp[0] = 1; steps = 0; };
    // Вентиль Адамара на кубите q: пары вариантов, которые отличаются только этим кубитом, складываются и вычитаются
    function hadamard(q) { const d = 1 << q, k = Math.SQRT1_2; for (let i = 0; i < N; i++) if (!(i & d)) { const a = amp[i], b = amp[i + d]; amp[i] = (a + b) * k; amp[i + d] = (a - b) * k; } }
    const all = () => { for (let q = 0; q < n; q++) hadamard(q); };
    const oracle = () => { for (const m of marks) amp[m] = -amp[m]; };
    const flip = () => { for (let i = 1; i < N; i++) amp[i] = -amp[i]; };
    const mirror = () => { all(); flip(); all(); steps++; }; // отражение от среднего
    const chance = () => marks.reduce((p, m) => p + amp[m] * amp[m], 0);
    function measure() {
      let sum = 0, got = 0; for (const a of amp) sum += a * a;
      for (let r = s.rand() * sum; got < N - 1 && (r -= amp[got] * amp[got]) > 0;) got++;
      amp.fill(0); amp[got] = 1; flash = 1;
    }

    // ---------- Рассказ: каждый yield — сколько секунд держать состояние, оно к нему уже посчитано ----------
    const percent = () => { const p = chance() * 100; return p > 99.5 ? 'почти 100 %' : p < 0.05 ? 'почти 0 %' : `${p < 10 ? p.toFixed(1).replace('.', ',') : Math.round(p)} %`; };
    const hide = (first) => { const set = new Set(first === undefined ? [] : [first]); while (set.size < want) set.add(Math.floor(s.rand() * N)); marks = [...set]; };
    function* story(chosen) {
      for (;; chosen = undefined) {
        hide(chosen); zero();
        if (chosen === undefined) {
          yield 1.4;
          for (let q = 0; q < n; q++) { hadamard(q); yield 0.24; }
        } else all();
        yield 1.1;
        for (let i = 0; i < Math.min(2, best); i++) { // первые шаги — по одному вентилю
          const k = i ? 0.5 : 1;
          oracle(); yield 1.7 * k;
          for (let q = 0; q < n; q++) { hadamard(q); yield 0.13 * k; }
          flip(); yield 1.1 * k;
          for (let q = 0; q < n; q++) { hadamard(q); yield 0.13 * k; }
          steps++; yield 1.1 * k;
        }
        while (steps < Math.min(6, best)) {
          oracle(); yield 0.45;
          mirror(); yield 0.6;
        }
        const quick = Math.min(0.5, Math.max(0.05, 12 / Math.max(1, best - 6)));
        while (steps < best) { oracle(); mirror(); yield quick; }
        yield 2;
        measure(); yield 3.4;

        // Второй заход: что будет, если не остановиться вовремя
        hide(); zero(); all(); yield 1.6;
        const run = Math.min(0.5, Math.max(0.05, 13 / lost));
        while (steps < lost) { oracle(); mirror(); yield run; }
        yield 1.4;
        measure(); yield 3;
      }
    }
    // Высота — корень из амплитуды: иначе слабых волн не видно, они в сотню раз ниже главной
    function next() {
      beat = tale.next().value; fresh = true; last = percent();
      for (let i = 0; i < N; i++) { const a = amp[i], j = i * 4; cells[j] = cells[j + 1]; cells[j + 1] = Math.sign(a) * Math.sqrt(Math.abs(a)); cells[j + 2] = 0; }
      for (const m of marks) cells[m * 4 + 2] = 1;
    }
    const start = (chosen) => { tale = story(chosen); t = 0; next(); };
    start(); for (let i = 0; i < N; i++) cells[i * 4] = cells[i * 4 + 1];

    const pitch = asp < 1 ? 0.9 : 0.6;
    function camera() {
      const yaw = (asp < 1 ? 0.1 : 0.24) * Math.sin((s.age - s.lag) * 0.11) + s.view[0], p = pitch - s.view[1], near = FAR - Z * Math.cos(pitch), f = Math.min(2.45, asp * (asp < 1 ? 0.42 : 0.47) * near / X, 0.33 * near / (Z * Math.sin(pitch))); // поле влезает и вширь, и вниз
      return { cam: [Math.cos(yaw), Math.sin(yaw), Math.cos(p), Math.sin(p)], fit: [f, asp < 1 ? -0.06 : -0.12, cell] };
    }
    function place(i, { cam: [cy, sy, cp, sp], fit: [f, up] }) {
      const x = (i % cols + 0.5 - cols / 2) * cell, z = (Math.floor(i / cols) + 0.5 - rows / 2) * cell, w = z * cy - x * sy, k = f / (FAR - w * cp);
      return [(x * cy + z * sy) * k, -w * sp * k + up];
    }
    return {
      // Щелчок по полю выбирает, что искать
      tap(x, y) {
        const c = camera(); let near = 0.05, pick = -1;
        for (let i = 0; i < N; i++) { const p = place(i, c), d = Math.hypot(p[0] - x, p[1] - y); if (d < near) { near = d; pick = i; } }
        if (pick >= 0) start(pick);
      },
      step() { flash *= 0.95; for (t += swift() / 60; t >= beat;) { t -= beat; next(); } },
      draw(out) {
        if (fresh) { ctx.write(uState, cells); fresh = false; }
        const { cam, fit } = camera(), part = Math.min(1, t / beat / (beat > 1 ? 0.6 : 1)), o = { blend: 'add', tris: N * 6 }, u = { uCam: cam, uFit: fit, uMix: beat < 0.3 ? part : ease(part) };
        ctx.run('back', out.color, { uFlash: flash });
        for (const name of ['stem', 'bead', 'ring']) ctx.run(name, out.color, u, { uState }, o);
      },
      facts: () => [`Кубитов: ${n}, вариантов: ${N.toLocaleString('ru')}`, `Сделано шагов: ${steps}, лучше всего остановиться на ${best}`, `Шанс найти, если измерить сейчас: ${last}`, `Обычному перебору нужно проверок, в среднем: ${Math.round((N + 1) / (want + 1)).toLocaleString('ru')}`],
    };
  });
})();
