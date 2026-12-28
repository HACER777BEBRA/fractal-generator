// Эбру: рисунок красками на воде.
(function () {
  'use strict';
  const { FRAG, NOISE, push } = KIT;
  const TAU = Math.PI * 2;
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

  // --- Эбру: краски на воде ----------------------------------------------------------------------------------------------
  // Каждое действие мастера — обратимая формула. Точка экрана идёт по ним от последнего к первому, пока не попадёт в свою каплю:
  // так рисунок остаётся чётким, сколько бы его ни растягивали
  const BATH = `uniform sampler2D uOps; uniform float uCount, uSway;
    float gId, gThin;
    // Пять родов красок: тёмная, глубокая, яркая, белила с оттенком; пятый, разбелённый, — для стеблей, чтобы не терялись на фоне
    vec3 ink(float hue, float tone){ vec3 c = bright(uPhase + hue); c = max(mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.45), .015);
      return tone < .5 ? c*.022 + .004 : tone < 1.5 ? c*.1 : tone < 2.5 ? c*.36 : tone < 3.5 ? mix(c, vec3(1., .96, .9), .72)*.42 : mix(c, vec3(1), .3)*.34; }
    vec3 paint(vec2 p){
      p += (.0025*uSway + .006*uBass)*vec2(sin(p.y*7. + uTime*.8), sin(p.x*6. - uTime*.7)); gId = gThin = 0.;
      for (int i = int(uCount) - 1; i >= 0; i--) {
        vec4 a = texelFetch(uOps, ivec2(0, i), 0), b = texelFetch(uOps, ivec2(1, i), 0);
        if (a.x < 1.5) { vec2 d = p - a.yz; float q = dot(d, d);
          if (q < a.w) { gId = b.z + gThin; float rim = sqrt(q/a.w), g = noise(vec3(d*22., gId)); return ink(b.x, b.y)*(.92 + .25*g + .16*smoothstep(.55, 1., rim)); } // к краю капли краски больше
          if (sqrt(q) - sqrt(a.w) < 1.5/uRes.y) gThin = .5; // у самого края чужой капли бывают прожилки тоньше пикселя, их сгладит второй проход
          p = a.yz + d*sqrt(1. - a.w/q); }
        else if (a.x < 2.5) { vec2 m = a.yz; float v = (dot(p, vec2(-m.y, m.x)) - b.y)/b.x;
          p -= m*a.w*(b.w > .5 ? sin(3.1415927*v) : exp(-abs(fract(v) - .5)*b.x/b.z)); }
        else if (a.x < 3.5) { vec2 d = p - a.yz; p = a.yz + rot(a.w*exp(-length(d)/b.x))*d; }
        else if (a.x < 4.5) { vec2 d = p - a.yz; float along = dot(d, b.xy)/b.w, side = dot(d, vec2(-b.y, b.x))/b.z; p -= b.xy*a.w*exp(-along*along - side*side); }
        // Палочка тащит каплю за собой: отрезок длиной b.y вытягивается до a.w по дуге с прогибом b.w и сходит на остриё
        else { vec2 e = vec2(cos(b.x), sin(b.x)), n = vec2(-e.y, e.x), d = p - a.yz; float x = dot(d, e), len = a.w, tail = .1; if (x <= 0. || x >= len + tail) continue;
          float bow = b.w/len, side = dot(d, n) - bow*x*max(len - x, 0.), to = x < len ? x*b.y/len : mix(b.y, len + tail, (x - len)/tail);
          to = mix(x, to, exp(-side*side/(b.z*b.z))); p = a.yz + e*to + n*(side + bow*to*max(len - to, 0.)); }
      }
      return vec3(.01);
    }
`;
  const PATTERNS = ['камень', 'гребень', 'перья', 'вихри', 'цветы'], BATHS = 58, WASH = 3.5;
  push({ id: 'ebru', name: 'Эбру', group: 'flow', duration: 54 }, {
    bath: [FRAG + NOISE + BATH + 'void main(){ vec3 c = paint(UV); outColor = vec4(c, gId); }'],
    // Лишние пробы только на границах красок: внутри пятна сглаживать нечего
    look: [FRAG + NOISE + BATH + `uniform sampler2D uTex; vec4 G(ivec2 p){ return texelFetch(uTex, clamp(p, ivec2(0), ivec2(uRes) - 1), 0); }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 g = G(p); vec3 c = g.rgb; vec2 u = UV;
        if (fract(g.a) > .2 || G(p + ivec2(1,0)).a != g.a || G(p - ivec2(1,0)).a != g.a || G(p + ivec2(0,1)).a != g.a || G(p - ivec2(0,1)).a != g.a) { float k = 1./uRes.y; c += paint(u + k*vec2(.4, .1)) + paint(u + k*vec2(-.3, .3)) + paint(u + k*vec2(-.1, -.4)); c *= .25; }
        float w = noise(vec3(u*3., uTime*.25)), wx = noise(vec3(u*3. + vec2(.03, 0.), uTime*.25)) - w, wy = noise(vec3(u*3. + vec2(0., .03), uTime*.25)) - w; vec3 N = normalize(vec3(-vec2(wx, wy)*3., 1.));
        c *= .96 + .9*dot(N.xy, vec2(-.5, .7)); c += .05*pow(max(dot(N, normalize(vec3(-.25, .35, 1.))), 0.), 90.); outColor = vec4(max(c, 0.), 1.); }`],
  }, (ctx, s) => {
    const MAX = 360, R = (a, b) => a + s.rand() * (b - a), I = (n) => Math.floor(s.rand() * n), asp = ctx.w / ctx.h, a = new Float32Array(MAX * 8), uOps = ctx.data(2, MAX, a);
    const kind = s.knob('kind', I(PATTERNS.length), PATTERNS), many = Math.round(s.knob('many', 95 + I(30))), teeth = s.knob('teeth', R(0.055, 0.1)), pull = () => s.knob('pull', 1);
    let ops = [], old = [], bath = -1, doing = '', drops = 0, id = 0;
    const plan = () => {
      const first = bath === 0, h0 = R(0, 1), way = s.rand() < 0.5 ? 1 : -1, hue = (i) => h0 + way * i / 6;
      old = ops; ops = []; const add = (t, len, name, f) => ops.push({ t, len, name, f });
      // Номер капли постоянный: по нему шейдер находит границы красок, и он не должен меняться при смене листа
      const drop = (t, x, y, r, [h, tone], len = 1.6, name = 'капает краска') => { const me = id = id % 1000 + 1; add(t, len, name, (k) => [1, x, y, r * r * k, h, tone, me, 0]); };
      const comb = (t, angle, force, gap, soft, name) => { const c = Math.cos(angle), d = Math.sin(angle), off = R(0, 1); add(t, 4.2, name, (k) => [2, c, d, force * k * pull(), gap, off, Math.max(soft, 0.001), soft ? 0 : 1]); };
      const whirl = (t, x, y, turn, r) => add(t, 3.2, 'палочка закручивает краску', (k) => [3, x, y, turn * k * pull(), r, 0, 0, 0]);
      const poke = (t, x, y, angle, force, side, along, name) => { const c = Math.cos(angle), d = Math.sin(angle); add(t, 0.8, name, (k) => [4, x, y, force * k * Math.min(1.25, pull()), c, d, side, along]); };
      const stem = (t, x, y, angle, r, len, wide, bow, paint, name) => { drop(t, x, y, r, paint, 0.7, name); add(t + 0.6, 1.6, name, (k) => [5, x, y, r + Math.max(0, len - r) * k * Math.min(1, pull()), angle, r, wide, bow]); };
      // Первая капля закрывает всю воду. Если это уже не первый лист, она вытесняет прошлый рисунок
      const flower = kind === 4; drop(first ? -9 : 0, 0, 0, Math.hypot(asp, 1) / 2 + 0.45, [hue(0), flower ? 1 : 0], WASH, 'чистая вода');
      // Краски идут слоями, каждая ложится по всей воде: ранние сжимаются в прожилки, поздние остаются пятнами
      const layers = flower ? [[1, 0], [5, 1], [0, 0], [2, 1], [1, 1]] : [[0, 3], [0, 0], [1, 1], [4, 2], [3, 3], [5, 1], [2, 2]], fine = Math.round(many * 0.25), n = many - fine;
      const from = first ? 0.3 : WASH * 0.6, span = kind === 0 ? 34 : flower ? 12 : 17, seen = [];
      const free = (own) => { let best, far = -1; for (let j = 0; j < 7; j++) { const x = R(-0.56, 0.56) * asp, y = R(-0.57, 0.57); let d = 9; for (const o of own) d = Math.min(d, Math.hypot(x - o[0], y - o[1])); if (d > far) { far = d; best = [x, y]; } } own.push(best); return best; };
      for (let i = 0; i < many; i++) {
        const l = Math.floor(i / n * layers.length), big = i < n, at = free(big ? (seen[l] = seen[l] || []) : (seen[99] = seen[99] || [])), [h, tone] = big ? layers[l] : flower ? [i % 5, 1] : [i % 2 ? 0 : 3, i % 3 ? 3 : 0];
        drop(from + span * Math.pow(i / many, 0.85), at[0], at[1], big ? Math.min(0.3, Math.sqrt(0.42 * asp * layers.length / n / Math.PI)) * R(0.55, 1.35) : R(0.008, 0.026), [hue(h), tone]);
      }
      const t = from + span + 1.5;
      if (kind === 0) for (let i = 0; i < 4; i++) whirl(t + i * 2.8, ((i + R(0.2, 0.8)) / 4 - 0.5) * asp, R(-0.3, 0.3), R(0.7, 1.4) * (i % 2 ? 1 : -1), R(0.12, 0.2));
      else {
        const side = kind < 3 || s.rand() < 0.5 ? 0 : Math.PI / 2; comb(t, side, flower ? 0.12 : kind === 3 ? 0.13 : 0.2, R(0.16, 0.26), 0, 'палочка ходит туда и обратно');
        if (kind === 1 || kind === 2 || flower) comb(t + 5, side + Math.PI / 2, Math.min(0.24, teeth * 3.5), teeth, teeth * 0.3, 'идёт частый гребень');
        if (kind === 2) { comb(t + 11, side - Math.PI / 2, Math.min(0.3, teeth * 4.5), teeth * 3, teeth * 0.55, 'редкий гребень идёт обратно'); comb(t + 16.5, side, 0.03, teeth * 6, 0, 'последний штрих'); }
        if (kind === 1) comb(t + 12, side, 0.05, teeth * 5, 0, 'гребень идёт волной');
        if (kind === 3) { const n = 6 + I(4); for (let i = 0; i < n; i++) whirl(t + 5 + i * 17 / n, ((i + R(0.3, 0.7)) / n - 0.5) * asp, (i % 2 ? 1 : -1) * R(0.08, 0.3), (s.rand() < 0.5 ? 1 : -1) * R(3, 5.5), R(0.08, 0.14)); }
        if (flower) {
          const n = asp > 2.4 ? 6 : asp > 1.2 ? 4 : 2, up = I(2), kinds = I(2);
          for (let i = 0; i < n; i++) {
            const x = ((i + 0.5) / n - 0.5) * asp * 0.88 + R(-0.03, 0.03), y = (i + up) % 2 ? R(0.17, 0.24) : R(-0.05, 0.02), at = t + 9.8 + i * 14 / n, z = 14 / n / 4, big = R(0.9, 1.15) * (asp < 0.8 ? 0.8 : 1), lean = -Math.PI / 2 + R(-0.12, 0.12), bow = R(0.08, 0.16) * (i % 2 ? 1 : -1), len = y + 0.44, green = [hue(3), 4], c = [2, 5, 1, 4][(i * 3 + up) % 4];
            stem(at, x, y, lean, 0.022, len, 0.011, bow, green, 'палочка тянет стебель');
            for (const j of [-1, 1]) { const q = 0.8 + j * 0.05; stem(at + z * (0.9 + j * 0.15), x + Math.cos(lean) * len * q, y + Math.sin(lean) * len * q, Math.PI / 2 - j * R(0.4, 0.65), 0.021, R(0.2, 0.27), 0.021, j * 0.3, green, 'палочка тянет листья'); }
            const f = at + z * 1.7;
            if ((i + kinds) % 2) { // тюльпан: чаша из двух красок, три зубца вверх
              [[0.082, 3, 3], [0.07, c, 2], [0.042, c, 1], [0.022, c, 3]].forEach(([r, h, tone], j) => drop(f + j * 0.35, x, y + 0.02 * big, r * big, [hue(h), tone], 0.8, 'капля в каплю'));
              [[-1, 0.62], [1, 0.62], [0, 0]].forEach(([j, b], k) => poke(f + 1.9 + k * 0.3, x + j * 0.05 * big, y + 0.075 * big, Math.PI / 2 - j * b * 0.35, (j ? 0.085 : 0.07) * big, 0.02 * big, 0.09 * big, 'палочка тянет лепестки'));
              for (const j of [-1, 1]) poke(f + 2.8, x + j * 0.026 * big, y + 0.1 * big, -Math.PI / 2, 0.045 * big, 0.011 * big, 0.06 * big, 'палочка тянет лепестки');
            } else { // ромашка: кольца, которые палочка стягивает к середине
              const petals = 6 + I(3), turn = R(0, TAU);
              [[0.1, 3, 3], [0.083, c, 2], [0.055, c, 1], [0.034, 0, 3], [0.018, c, 0]].forEach(([r, h, tone], j) => drop(f + j * 0.3, x, y, r * big, [hue(h), tone], 0.8, 'капля в каплю'));
              for (let j = 0; j < petals; j++) { const b = turn + j / petals * TAU, l = 0.135 * big; poke(f + 1.9 + j * 0.13, x + Math.cos(b) * l, y + Math.sin(b) * l, b + Math.PI, 0.075 * big, 0.021 * big, 0.085 * big, 'палочка тянет лепестки'); }
            }
          }
        }
      }
      ops.sort((p, q) => p.t - q.t);
    };
    return {
      step(t) { const k = Math.floor(t / BATHS); if (k !== bath) { bath = k; plan(); } },
      draw(out) {
        if (bath < 0) { bath = 0; plan(); }
        const t = s.age - bath * BATHS; let n = 0; drops = 0; doing = 'рисунок готов';
        // Пока большая капля растёт, под ней ещё лежит прошлый лист
        if (t < WASH) for (const o of old) a.set(o.f(1), n++ * 8);
        for (const o of ops) { if (o.t > t || n === MAX) break; const k = (t - o.t) / o.len, v = o.f(ease(k)); a.set(v, n++ * 8); if (v[0] === 1) drops++; if (k < 1) doing = o.name; }
        ctx.write(uOps, a); ctx.run('bath', out.g, { uCount: n }, { uOps }); ctx.run('look', out.color, { uCount: n }, { uOps, uTex: out.g });
      },
      facts: () => [`узор «${PATTERNS[kind]}», сейчас: ${doing}`, `капель на воде: ${drops}`],
    };
  });
})();
