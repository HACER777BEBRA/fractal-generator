// Волны и свет.
(function () {
  'use strict';
  const { HEAD, FRAG, NOISE, LIT, BICUBIC, swap } = KIT;

  // Фигуры Хладни: песчинки прыгают там, где пластина дрожит, и замирают в узлах.
  // Без музыки фигуры сменяются сами, с музыкой каждую вызывает звучащий тон.
  // Собственная частота фигуры m × n растёт как m² + n², поэтому низкий звук даёт простой узор, высокий — сложный
  const FIGURES = [];
  for (let n = 2; n <= 14; n++) for (let m = 1; m < n; m++) FIGURES.push({ m, n, k: m * m + n * n });
  function listen(p, t, audio, s) {
    const step = 1 / 60, tones = audio.tones(), fine = s.knob('uModes', 5) / 5;
    p.uSound += ((audio.on ? 1 : 0) - p.uSound) * step / 0.4;
    p.uLoud = tones.length ? Math.max(audio.bass, audio.mid) : 0;
    p.main = tones[0];
    if (!tones.length) return; // в паузе песок лежит, как лежал
    const want = new Map();
    for (const { hz, level } of tones) {
      const k = hz / 12 * fine, f = FIGURES.reduce((a, b) => (Math.abs(b.k - k) < Math.abs(a.k - k) ? b : a));
      want.set(f, Math.max(want.get(f) || 0, level * level)); // квадрат: главный тон должен быть виден, а не тонуть в смеси
    }
    for (const f of want.keys()) if (!p.heard.has(f)) p.heard.set(f, 0);
    for (const [f, w] of p.heard) { // песку нужно время, чтобы перебежать: на каждый призвук он бы только рассыпался
      const to = want.get(f) || 0, now = w + (to - w) * step / (to > w ? 0.1 : 0.2);
      if (now < 0.004 && !to) p.heard.delete(f); else p.heard.set(f, now);
    }
    const best = [...p.heard].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((a, b) => a + b[1], 0) || 1;
    p.uTones.vec3.fill(0); best.forEach(([f, w], i) => p.uTones.vec3.set([f.m, f.n, w / sum], i * 3));
  }
  const PLATE = `
    uniform vec3 uTones[4]; uniform float uSound, uLoud;
    vec2 mode(float k){ vec2 r = fract(sin(vec2(k*12.9 + uSeed.x, k*78.2 + uSeed.y))*vec2(4375.85, 2317.13)); return 2. + floor(r*vec2(uModes, uModes + 1.)) + vec2(0., 1.); }
    float shape(vec2 p, vec2 m){ const float P = 3.14159265; if (m.x == m.y) m.y += 2.;
      return cos(m.x*P*p.x)*cos(m.y*P*p.y) - cos(m.y*P*p.x)*cos(m.x*P*p.y); }
    float tones(vec2 p){ float a = 0.; for (int i = 0; i < 4; i++) if (uTones[i].z > 0.) a += uTones[i].z*shape(p + .5, uTones[i].xy); return a; }
    float still(vec2 p){ float t = uTime/9., k = floor(t), f = smoothstep(.72, 1., t - k); return mix(shape(p + .5, mode(k)), shape(p + .5, mode(k + 1.)), f); }
    float plate(vec2 p){ return uSound < .01 ? still(p) : uSound > .99 ? tones(p) : mix(still(p), tones(p), uSound); }`;
  KIT.particles({
    id: 'chladni', name: 'Фигуры Хладни', group: 'wave', duration: 54, keep: 0.93, gain: 1.2, gamma: 1.15, bright: 1.7, count: [640, 512], warmup: 200,
    lib: PLATE, tick: listen,
    params: () => ({ uSound: 0, uLoud: 0, uTones: { vec3: new Float32Array(12) }, heard: new Map(), main: null }),
    facts: (p) => {
      if (p.uSound < 0.5) return [];
      if (!p.main) return ['Тишина: песок лежит'];
      const [m, n] = p.uTones.vec3;
      return [`Громче всего звучит ${KIT.note(p.main.hz)}: ${Math.round(p.main.hz).toLocaleString('ru')} Гц`, `Главная фигура: ${m} × ${n}`];
    },
    update: `uniform float uAspect;
      void main(){ vec4 s = SELF; seedRandom();
        if ((uTime == 0. && uFrame < 2.) || rnd() < .002) s.xy = vec2((rnd() - .5)*uAspect, rnd() - .5)*1.02;
        float a = plate(s.xy), e = .002; vec2 g = vec2(plate(s.xy + vec2(e,0)) - a, plate(s.xy + vec2(0,e)) - a)/e;
        s.xy += disc()*(abs(a)*uShake*mix(1., .1 + .5*uLoud, uSound) + .0006) - g*a*.000025;
        vec2 run = g*a/(dot(g, g) + 4.)*.1*uSound*uLoud; s.xy -= run*min(1., .008/max(length(run), 1e-6)); // под музыку песок сам бежит к линиям, иначе не успеет за нотами
        s.z = a; s.w = length(g);
        outColor = s; }`,
    place: 'void place(vec4 s, out vec2 p, out vec3 c){ p = s.xy; c = bright(uPhase + .35*abs(s.z) + .012*s.w + .1*p.x + uTime*.005); }',
  });

  // Каустика: волнистая поверхность преломляет лучи, на дне они собираются в сеть
  SCENES.push({
    id: 'caustics', name: 'Каустика', group: 'wave', duration: 45,
    programs: {
      // Сетка лучей: треугольник, сжатый преломлением, во столько же раз ярче
      rays: [FRAG + 'in vec2 vOld; uniform vec3 uInk; void main(){ vec2 a = dFdx(vOld), b = dFdy(vOld); float d = abs(a.x*b.y - a.y*b.x)*uRes.y*uRes.y; outColor = vec4(uInk*min(d, 9.), 1.); }',
        HEAD + NOISE + `uniform vec2 uGrid; uniform float uAspect, uBend; out vec2 vOld;
        float surface(vec2 p){ float t = uTime*.3; return .55*noise(vec3(p*2.6 + uSeed + t*.3, t)) + uRipple*.3*noise(vec3(rot(.8)*p*5.4 - t*.4, t*1.4)) + uRipple*.05*noise(vec3(rot(2.)*p*12. + t*.3, t*2.)); }
        void main(){ int w = int(uGrid.x), q = gl_VertexID/6, k = gl_VertexID % 6; vec2 i = vec2(q % w, q / w) + vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5);
          vec2 p = (i/uGrid - .5)*vec2(uAspect, 1.)*1.25; float e = .006, h = surface(p); vec2 g = vec2(surface(p + vec2(e,0)) - h, surface(p + vec2(0,e)) - h)/e;
          vOld = p; gl_Position = vec4((p - g*uBend*uDeep)*2.*vec2(1./uAspect, 1.), 0., 1.); }`],
      look: [FRAG + NOISE + `uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes; vec3 l = texture(uTex, q).rgb;
        vec2 u = UV; float sand = .8 + .5*fbm(u*8. + uSeed, 1., 5); vec3 deep = palette(uPhase + .17)*.4 + bright(uPhase + .25)*.12;
        outColor = vec4(min(deep*sand*(.1 + .5*l) + (bright(uPhase + .4)*.5 + .5)*.03*pow(l, vec3(1.5)), 6.), 1.); }`],
    },
    create(ctx, s) {
      const gh = 200, gw = Math.round(gh * ctx.w / ctx.h), img = ctx.target(ctx.w, ctx.h);
      return {
        draw(out) {
          ctx.clear(img);
          [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((uInk, i) => // цвета преломляются чуть по-разному
            ctx.run('rays', img, { uInk, uGrid: [gw, gh], uAspect: ctx.w / ctx.h, uBend: 0.075 * (1 + 0.045 * (i - 1)) * (1 + 0.4 * ctx.audio.bass), uSeed: s.seed }, {}, { blend: 'add', tris: gw * gh * 6 }));
          ctx.run('look', out.color, { uSeed: s.seed }, { uTex: img });
        },
        facts: () => [`${(gw * gh * 2).toLocaleString('ru')} пучков света в каждом из трёх цветов`],
      };
    },
  });

  // Интерференция: настоящее волновое уравнение на сетке
  SCENES.push({
    id: 'interference', name: 'Интерференция', group: 'wave', duration: 50,
    programs: {
      wave: [FRAG + `uniform sampler2D uTex; uniform vec4 uSrc[6]; uniform float uKind; float T(ivec2 p){ return texelFetch(uTex, clamp(p, ivec2(0), ivec2(uRes) - 1), 0).x; }
        void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uTex, p, 0);
          float l = T(p + ivec2(1,0)) + T(p - ivec2(1,0)) + T(p + ivec2(0,1)) + T(p - ivec2(0,1)) - 4.*c.x, u = c.x + (c.x - c.y)*.9975 + .25*l;
          vec2 q = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy); float edge = smoothstep(0., 52., min(q.x, q.y));
          u *= mix(.9, 1., pow(edge, .35)); // берег гасит волны, его прячет обрезка кадра
          for (int i = 0; i < 6; i++) { vec2 d = gl_FragCoord.xy - uSrc[i].xy; u += uSrc[i].z*exp(-dot(d,d)/uSrc[i].w); }
          if (uKind > .5) { // преграда с двумя щелями
            float y = abs(gl_FragCoord.y - uRes.y*.5), x = gl_FragCoord.x - uRes.x*.3; if (abs(x) < 3. && (y < 26. || y > 40.)) u = 0.; }
          outColor = vec4(u, c.x, mix(c.z, u*u, .012), 0.); }`],
      look: [FRAG + BICUBIC + `uniform sampler2D uTex; uniform float uKind; void main(){ vec2 q = .5 + (gl_FragCoord.xy/uRes - .5)*.84; vec3 c = bicubic(uTex, q).xyz; float e = sqrt(max(c.z, 0.)), k = 1./(.12 + e), u = c.x*k*.9; e = e*k*.55 + min(e, 1.)*.3; // тихие места подтягиваем
        float wall = uKind > .5 && abs(q.x - .3)*uRes.x/uRes.y*540. < 3. && (abs(q.y - .5)*540. < 26. || abs(q.y - .5)*540. > 40.) ? 1. : 0.;
        outColor = vec4(u, uPhase + .3 + .16*u + .22*e + uTime*.004, .1 + .55*min(e, 1.4) + .25*max(u, 0.), .5*pow(clamp(u*.75, 0., 1.4), 3.) + .25*e*e + wall*.6); }`],
      lit: [LIT],
    },
    create(ctx, s) {
      const h = 540, w = Math.round(h * ctx.w / ctx.h), f = swap(() => ctx.target(w, h, { full: true, linear: true }));
      ctx.clear(f.a);
      const names = ['блуждающие источники', 'опыт с двумя щелями', 'капли дождя'], kind = s.knob('kind', Math.floor(s.rand() * 3), names);
      const off = Array.from({ length: 12 }, () => s.rand() * 6.28);
      let n = 0, drops = [];
      const step = (t) => {
        for (let k = 0; k < 4; k++) {
          n++;
          let src = []; const often = s.knob('often', 1);
          const push = 1 + ctx.audio.bass;
          if (kind === 0) for (let i = 0; i < 3; i++) src.push(w * (0.5 + 0.3 * Math.sin(t * 0.13 * (1 + i * 0.21) + off[i])), h * (0.5 + 0.28 * Math.sin(t * 0.11 * (1 + i * 0.17) + off[i + 4])), 0.05 * push * Math.sin(n * often * (0.09 + 0.006 * i)), 30);
          else if (kind === 1) for (let i = 0; i < 6; i++) src.push(w * 0.06, h * (0.1 + 0.16 * i), 0.012 * push * Math.sin(n * often * 0.11), 1600);
          else {
            if (s.rand() < 0.012 * push) drops.push([s.rand() * w, s.rand() * h, 0, 0.5 + s.rand()]);
            drops = drops.filter((d) => d[2]++ < 50).slice(-6);
            for (const d of drops) src.push(d[0], d[1], 0.05 * d[3] * Math.sin(d[2] * often * 0.126), 30);
          }
          while (src.length < 24) src.push(-999, -999, 0, 1);
          ctx.run('wave', f.b, { uSrc: { vec4: src }, uKind: kind === 1 ? 1 : 0 }, { uTex: f.a }); f.flip();
        }
      };
      return { step, warm: [200, () => step(0)], facts: () => [names[kind]],
        draw(out) { ctx.run('look', out.g, { uKind: kind === 1 ? 1 : 0 }, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.03 }, { uG: out.g }); } };
    },
  });
})();
