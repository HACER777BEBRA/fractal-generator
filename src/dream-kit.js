// Общее у «Снов нейросети»: случайные веса, смена снов и симметрия. Устройство сети каждая сцена пишет сама.
(function () {
  'use strict';
  const SIGHTS = ['как получится', 'зеркало', 'калейдоскоп'];
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
  const GLSL = (size) => `uniform vec4 uW[${size}]; uniform float uSight, uZoom;
      // Матрица 4 × 4 из четырёх vec4, начиная с i
      vec4 mul(int i, vec4 v){ return uW[i]*v.x + uW[i + 1]*v.y + uW[i + 2]*v.z + uW[i + 3]*v.w; }
      vec2 sight(){ vec2 u = UV*rot(.05*sin(uTime*.11)); if (uSight > 1.5) { float r = length(u), k = 6.2831853/6., a = abs(mod(atan(u.y, u.x) + uTime*.02, k) - .5*k); return r*vec2(cos(a), sin(a)); }
        if (uSight > .5) u.x = sqrt(u.x*u.x + .0004); return u; }
`;
  // blocks — куски весов по порядку: [сколько vec4, разброс]. Вместе не больше 200 vec4: видеокарта обязана вместить только 224.
  // hold и morph — сколько секунд сон стоит и сколько превращается в следующий
  function net(d) {
    const size = d.blocks.reduce((n, b) => n + b[0], 0), hold = d.hold || 5, morph = d.morph || 6, long = hold + morph;
    KIT.plate({
      ...d, group: 'dream', duration: d.duration || 55, body: GLSL(size) + d.body,
      params: (s) => {
        const gauss = () => Math.sqrt(-2 * Math.log(1 - s.rand())) * Math.cos(Math.PI * 2 * s.rand());
        const dream = () => { const w = new Float32Array(size * 4); let i = 0; for (const [n, spread] of d.blocks) for (let k = 0; k < n * 4; k++) w[i++] = gauss() * spread; return w; };
        const luck = s.rand();
        return { uSight: s.knob('uSight', luck < 0.45 ? 0 : luck < 0.8 ? 1 : 2, SIGHTS), uZoom: 1.5 + s.rand() * 0.9, ...(d.params ? d.params(s) : {}), uW: { vec4: new Float32Array(size * 4) }, sleep: { a: dream(), b: dream(), n: 0, way: 0, dream } };
      },
      // Два набора весов складываем по дуге: разброс посередине тот же, и картинка не блёкнет на полпути
      tick: (p, t) => {
        const z = p.sleep, n = Math.floor(t / long); while (z.n < n) { z.a = z.b; z.b = z.dream(); z.n++; }
        z.way = ease((t - n * long - hold) / morph); const c = Math.cos(z.way * Math.PI / 2), k = Math.sin(z.way * Math.PI / 2), w = p.uW.vec4;
        for (let i = 0; i < w.length; i++) w[i] = z.a[i] * c + z.b[i] * k;
        if (d.tick) d.tick(p, t);
      },
      facts: (p) => [`сон № ${p.sleep.n + 1}${p.sleep.way > 0.02 && p.sleep.way < 0.98 ? ' превращается в следующий' : ''}`, `в сети ${(size * 4).toLocaleString('ru')} случайных чисел`, ...(d.facts ? d.facts(p) : [])],
    });
  }
  window.DREAM = { net };
})();
