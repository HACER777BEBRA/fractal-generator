// Самоорганизация: простые местные правила, из которых узор вырастает сам.
(function () {
  'use strict';
  const { HEAD, FRAG, RANDOM, NOISE, LIT, BICUBIC } = KIT;
  const pick = (s, a) => a[Math.floor(s.rand() * a.length)];

  // --- Реакция-диффузия (Грей — Скотт) -------------------------------------------
  SCENES.push({
    id: 'reaction', name: 'Реакция-диффузия', group: 'life', duration: 50,
    programs: {
      init: [FRAG + RANDOM + `
        void main(){ seedRandom(); vec2 p = gl_FragCoord.xy; float v = 0.;
          for (int i = 0; i < 46; i++) { st = uint(i)*7717u + uint(uSeed.x*9973.); rnd(); rnd();
            vec2 c = vec2(rnd(), rnd())*uRes; float r = 3. + rnd()*7.; if (length(p - c) < r) v = 1.; }
          outColor = vec4(1. - .5*v, .25*v, 0., 0.); }`],
      react: [FRAG + `uniform sampler2D uTex; uniform vec4 uKinds;
        vec2 T(ivec2 p, ivec2 n){ return texelFetch(uTex, (p + n) % n, 0).xy; }
        void main(){
          ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes); vec2 c = T(p, n);
          vec2 l = .2*(T(p + ivec2(1,0), n) + T(p - ivec2(1,0), n) + T(p + ivec2(0,1), n) + T(p - ivec2(0,1), n))
                 + .05*(T(p + ivec2(1,1), n) + T(p + ivec2(-1,1), n) + T(p + ivec2(1,-1), n) + T(p + ivec2(-1,-1), n)) - c;
          vec2 q = gl_FragCoord.xy/uRes.y*3.; // правила плавно меняются по полю: рядом живут разные узоры
          float m = .5 + .5*sin(q.x*1.3 + uTime*.05 + 1.7*sin(q.y*1.1 - uTime*.04) + uSeed.x);
          vec2 fk = mix(uKinds.xy, uKinds.zw, smoothstep(.2, .8, m)); fk.x += uFeed; float r = c.x*c.y*c.y;
          outColor = vec4(clamp(c + vec2(l.x - r + fk.x*(1. - c.x), .5*l.y + r - (fk.x + fk.y)*c.y), 0., 1.), 0., 0.);
        }`],
      look: [FRAG + BICUBIC + `uniform sampler2D uTex;
        void main(){ vec2 c = bicubic(uTex, gl_FragCoord.xy/uRes).xy; float h = smoothstep(.05, .36, c.y);
          outColor = vec4(h, uPhase + .5*c.x + .55*c.y + .15*UV.x + uTime*.006, .1 + .85*h, .6*pow(smoothstep(.24, .42, c.y), 2.) + .25*h*(1. - h)*2.); }`],
      lit: [LIT],
    },
    create(ctx, s) {
      const h = 480, w = Math.round(h * ctx.w / ctx.h);
      let a = ctx.target(w, h, { full: true, linear: true }), b = ctx.target(w, h, { full: true, linear: true });
      const coral = [0.0545, 0.062], maze = [0.029, 0.057], cells = [0.0367, 0.0649], worms = [0.046, 0.063], waves = [0.026, 0.055];
      const pairs = [[coral, maze], [cells, coral], [worms, cells], [maze, worms], [coral, waves]];
      const uKinds = pairs[s.knob('pair', Math.floor(s.rand() * 5), ['кораллы и лабиринт', 'клетки и кораллы', 'черви и клетки', 'лабиринт и черви', 'кораллы и волны'])].flat();
      ctx.run('init', a, { uSeed: s.seed });
      const react = (t, n) => { for (let i = 0; i < n; i++) { ctx.run('react', b, { uKinds, uSeed: s.seed }, { uTex: a }, { time: t }); [a, b] = [b, a]; } };
      return {
        warm: [700, () => react(0, 1)],
        step(t) { react(t, 14); },
        draw(out) { ctx.run('look', out.g, {}, { uTex: a }); ctx.run('lit', out.color, { uRelief: 0.035 }, { uG: out.g }); },
      };
    },
  });

  // --- Physarum: агенты идут по следам друг друга -----------------------------------
  SCENES.push({
    id: 'physarum', name: 'Слизевик', group: 'life', duration: 55,
    programs: {
      agents: [FRAG + RANDOM + `uniform sampler2D uState, uField; uniform vec4 uRule; uniform vec2 uSize2;
        float at(vec2 p, float a, float d){ // слишком людные тропы не привлекают — сеть остаётся тонкой
          float v = textureLod(uField, fract((p + d*vec2(cos(a), sin(a)))/uSize2), 0.).x; return v*exp(-v*.8); }
        void main(){
          vec4 s = texelFetch(uState, ivec2(gl_FragCoord.xy), 0); seedRandom();
          if (uFrame < 2.) { s = vec4(vec2(rnd(), rnd())*uSize2, rnd()*6.2831853, 0.); }
          float k = .5 + .5*sin(uTime*.12), SD = uRule.x*mix(.55, 1.5, k), SA = uRule.y, RA = uRule.z*mix(1.25, .8, k);
          float f = at(s.xy, s.z, SD), l = at(s.xy, s.z + SA, SD), r = at(s.xy, s.z - SA, SD);
          if (f < l && f < r) s.z += rnd() < .5 ? RA : -RA; else if (l > r && l > f) s.z += RA; else if (r > f) s.z -= RA;
          s.z += (rnd() - .5)*.12;
          s.xy = mod(s.xy + uRule.w*vec2(cos(s.z), sin(s.z)), uSize2);
          if (rnd() < .0004) s = vec4(vec2(rnd(), rnd())*uSize2, rnd()*6.2831853, 0.);
          outColor = s;
        }`],
      deposit: [FRAG + 'void main(){ outColor = vec4(.12); }', HEAD + `uniform sampler2D uState;
        void main(){ int w = textureSize(uState, 0).x; vec2 p = texelFetch(uState, ivec2(gl_VertexID % w, gl_VertexID / w), 0).xy;
          gl_Position = vec4(p/uRes*2. - 1., 0., 1.); gl_PointSize = 1.; }`],
      // x — быстрый след (по нему идут агенты), y — медленная память (по ней цвет)
      diffuse: [FRAG + `uniform sampler2D uTex;
        void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes); vec2 s = vec2(0);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texelFetch(uTex, (p + ivec2(x,y) + n) % n, 0).xy;
          vec2 c = texelFetch(uTex, p, 0).xy; float v = mix(c.x, s.x/9., .55)*.9;
          outColor = vec4(v, mix(s.y/9., v, .02), 0., 0.); }`],
      look: [FRAG + BICUBIC + `uniform sampler2D uTex;
        void main(){ vec2 c = max(bicubic(uTex, gl_FragCoord.xy/uRes).xy, 0.); float v = log(1. + c.x*2.2), m = log(1. + c.y*2.2);
          outColor = vec4(v, uPhase + m*.42 + v*.1 + uTime*.005, .25*v + .1*m, .42*v*v/(1. + .55*v)); }`],
      lit: [LIT],
    },
    create(ctx, s) {
      const h = 800, w = Math.round(h * ctx.w / ctx.h), n = 1024, m = Math.round(w * h * 0.42 / n);
      let a = ctx.target(n, m, { full: true }), b = ctx.target(n, m, { full: true });
      let f = ctx.target(w, h, { repeat: true }), g = ctx.target(w, h, { repeat: true });
      ctx.clear(a, [0, 0, 0, 0]); ctx.clear(f, [0, 0, 0, 0]);
      const kind = pick(s, [[11, 0.45, 0.5, 1.1], [17, 0.6, 0.35, 1.3], [9, 0.8, 0.65, 1.0], [22, 0.35, 0.3, 1.4]]), rule = () => ['see', 'angle', 'turn', 'pace'].map((k, i) => s.knob(k, kind[i]));
      let frame = 0;
      return {
        step(t) {
          ctx.run('agents', b, { uFrame: ++frame, uRule: rule(), uSize2: [w, h] }, { uState: a, uField: f }, { time: t }); [a, b] = [b, a];
          ctx.run('deposit', f, {}, { uState: a }, { blend: 'add', points: n * m });
          ctx.run('diffuse', g, {}, { uTex: f }); [f, g] = [g, f];
        },
        draw(out) { ctx.run('look', out.g, {}, { uTex: f }); ctx.run('lit', out.color, { uRelief: 0.01 }, { uG: out.g }); },
      };
    },
  });

  // --- Жидкость: чернила в воде ------------------------------------------------------
  const FLUID = FRAG + 'uniform sampler2D uVel, uTex; uniform float uAspect;\n#define Q (gl_FragCoord.xy/uRes)\n#define E(x,y) (Q + vec2(x,y)/uRes)\n';
  SCENES.push({
    id: 'fluid', name: 'Чернила в воде', group: 'life', duration: 50,
    programs: {
      advect: [FLUID + 'uniform float uKeep; void main(){ vec2 v = texture(uVel, Q).xy; outColor = texture(uTex, Q - v/vec2(uAspect, 1.)/60.)*uKeep; }'],
      // струи: блуждающие источники добавляют скорость и краску
      jets: [FLUID + `uniform vec3 uJet[5]; uniform vec3 uPush[5]; uniform float uInk;
        void main(){ vec4 c = texture(uTex, Q); vec2 p = (Q - .5)*vec2(uAspect, 1.);
          for (int i = 0; i < 5; i++) { vec2 d = p - uJet[i].xy; float g = exp(-dot(d,d)/uJet[i].z)*uPush[i].z;
            c.rgb += uInk > .5 ? bright(uPhase + float(i)*.19 + uTime*.02)*g*.075 : vec3(uPush[i].xy, 0.)*g*uForce; }
          outColor = c; }`],
      curl: [FLUID + 'void main(){ outColor = vec4(texture(uVel, E(1,0)).y - texture(uVel, E(-1,0)).y - texture(uVel, E(0,1)).x + texture(uVel, E(0,-1)).x); }'],
      swirl: [FLUID + `void main(){ float c = texture(uTex, Q).x;
        vec2 f = vec2(abs(texture(uTex, E(0,1)).x) - abs(texture(uTex, E(0,-1)).x), abs(texture(uTex, E(-1,0)).x) - abs(texture(uTex, E(1,0)).x));
        f *= c*uCurl/(length(f) + 1e-4); vec2 q = min(Q, 1. - Q); float wall = smoothstep(0., .03, min(q.x, q.y));
        outColor = vec4(clamp((texture(uVel, Q).xy + f/60.)*wall, -4., 4.), 0., 0.); }`],
      div: [FLUID + 'void main(){ outColor = vec4(.5*(texture(uVel, E(1,0)).x - texture(uVel, E(-1,0)).x + texture(uVel, E(0,1)).y - texture(uVel, E(0,-1)).y)); }'],
      jacobi: [FLUID + 'void main(){ outColor = vec4((texture(uTex, E(1,0)).x + texture(uTex, E(-1,0)).x + texture(uTex, E(0,1)).x + texture(uTex, E(0,-1)).x - texture(uVel, Q).x)*.25); }'],
      project: [FLUID + 'void main(){ outColor = vec4(texture(uVel, Q).xy - .5*vec2(texture(uTex, E(1,0)).x - texture(uTex, E(-1,0)).x, texture(uTex, E(0,1)).x - texture(uTex, E(0,-1)).x), 0., 0.); }'],
      look: [FLUID + `float L(vec2 q){ vec3 c = texture(uTex, q).rgb; return log(1. + dot(c, vec3(.4,.4,.3))*2.); }
        void main(){ vec2 e = 1.5/vec2(textureSize(uTex, 0)), q = .5 + (Q - .5)*.92; vec3 c = texture(uTex, q).rgb;
          vec2 s = vec2(L(q + vec2(e.x,0)) - L(q - vec2(e.x,0)), L(q + vec2(0,e.y)) - L(q - vec2(0,e.y)))*4.;
          vec3 N = normalize(vec3(-s, 1.)), l = normalize(vec3(-.5, .7, .85));
          float m = max(c.r, max(c.g, c.b)); c *= 1.3/(1. + .75*m);
          c *= .3 + .85*max(dot(N, l), 0.); c += vec3(1.,.96,.9)*pow(max(dot(N, normalize(l + vec3(0,0,1))), 0.), 50.)*.3*min(m, 1.);
          outColor = vec4(c, 1.); }`],
    },
    create(ctx, s) {
      const uAspect = ctx.w / ctx.h, vh = 288, vw = Math.round(vh * uAspect), dh = Math.min(1080, ctx.h), dw = Math.round(dh * uAspect);
      const pair = (w, h) => [ctx.target(w, h), ctx.target(w, h)].map((t) => (ctx.clear(t, [0, 0, 0, 0]), t));
      let [v, v2] = pair(vw, vh), [p, p2] = pair(vw, vh), [ink, ink2] = pair(dw, dh);
      const tmp = ctx.target(vw, vh);
      const off = Array.from({ length: 5 }, () => [s.rand() * 6.28, s.rand() * 6.28, 0.5 + s.rand() * 0.5]);
      const where = (i, t) => { const [a, b, k] = off[i]; return [
        (0.33 * Math.sin(t * 0.31 * k + a) + 0.1 * Math.sin(t * 0.83 + b)) * uAspect, 0.32 * Math.sin(t * 0.43 * k + b) + 0.08 * Math.cos(t * 0.97 + a)]; };
      const step = (t) => {
        const jet = [], push = [];
        for (let i = 0; i < 5; i++) {
          const a = where(i, t), b = where(i, t + 0.05), on = Math.max(0, Math.sin(t * (0.5 + 0.13 * i) + off[i][0]) + 0.35);
          const dx = (b[0] - a[0]) / 0.05, dy = (b[1] - a[1]) / 0.05, l = Math.hypot(dx, dy) + 0.05, dir = 0.8 * Math.sin(t * 0.7 + i);
          jet.push(...a, 0.0011); push.push((dx * Math.cos(dir) - dy * Math.sin(dir)) / l * 0.16, (dx * Math.sin(dir) + dy * Math.cos(dir)) / l * 0.16, on);
        }
        const jets = { uAspect, uJet: { vec3: jet }, uPush: { vec3: push } };
        ctx.run('advect', v2, { uAspect, uKeep: 0.9985 }, { uVel: v, uTex: v }); [v, v2] = [v2, v];
        ctx.run('jets', v2, { ...jets, uInk: 0 }, { uTex: v }); [v, v2] = [v2, v];
        ctx.run('curl', tmp, {}, { uVel: v });
        ctx.run('swirl', v2, {}, { uVel: v, uTex: tmp }); [v, v2] = [v2, v];
        ctx.run('div', tmp, {}, { uVel: v });
        for (let i = 0; i < 22; i++) { ctx.run('jacobi', p2, {}, { uVel: tmp, uTex: p }); [p, p2] = [p2, p]; }
        ctx.run('project', v2, {}, { uVel: v, uTex: p }); [v, v2] = [v2, v];
        ctx.run('advect', ink2, { uAspect, uKeep: 0.9975 }, { uVel: v, uTex: ink }); [ink, ink2] = [ink2, ink];
        ctx.run('jets', ink2, { ...jets, uInk: 1 }, { uTex: ink }, { time: t }); [ink, ink2] = [ink2, ink];
      };
      const t0 = s.rand() * 100;
      return { warm: [150, (i) => step(t0 + i / 60)], step: (t) => step(t0 + 2.5 + t), draw(out) { ctx.run('look', out.color, {}, { uTex: ink }); } };
    },
  });

  // --- Дендриты: блуждающие частицы прилипают к кристаллу --------------------------------
  SCENES.push({
    id: 'dla', name: 'Ледяные дендриты', group: 'life', duration: 45,
    programs: {
      seed: [FRAG + RANDOM + `uniform float uKind;
        void main(){ seedRandom(); vec2 p = gl_FragCoord.xy; bool on = false;
          if (uKind < .5) on = length(p - .5*uRes) < 2.;
          else if (uKind < 1.5) on = p.y < 2.;
          else for (int i = 0; i < 5; i++) { st = uint(i)*7717u + uint(uSeed.x*9973.); rnd(); rnd(); if (length(p - uRes*(.12 + .76*vec2(rnd(), rnd()))) < 1.5) on = true; }
          outColor = on ? vec4(.001, 1., 0., 0.) : vec4(0); }`],
      walk: [FRAG + RANDOM + `uniform sampler2D uState, uField; uniform vec2 uSize2;
        bool ice(ivec2 p){ ivec2 n = ivec2(uSize2); return all(greaterThanEqual(p, ivec2(0))) && all(lessThan(p, n)) && texelFetch(uField, p, 0).y > .5; }
        void main(){
          vec4 s = texelFetch(uState, ivec2(gl_FragCoord.xy), 0); seedRandom();
          if (uFrame < 2.) s = vec4(floor(vec2(rnd(), rnd())*uSize2), 0., 0.);
          if (s.z > .5) { // примёрз — на его место с края приходит новый
            float e = rnd()*(uSize2.x + uSize2.y); vec2 q = e < uSize2.x ? vec2(e, uSize2.y - 1.) : vec2(rnd() < .5 ? 0. : uSize2.x - 1., e - uSize2.x);
            s = vec4(floor(q), 0., 0.);
          }
          ivec2 p = ivec2(s.xy);
          if (!ice(p)) {
            ivec2 d = ivec2(int(rnd()*3.), int(rnd()*3.)) - 1, n = ivec2(uSize2), q = (p + d + n) % n;
            if (!ice(q)) p = q;
            if (ice(p + ivec2(1,0)) || ice(p - ivec2(1,0)) || ice(p + ivec2(0,1)) || ice(p - ivec2(0,1))) s.z = step(rnd(), uStick);
          } else s.z = 1.;
          outColor = vec4(vec2(p), s.z, 0.);
        }`],
      freeze: [FRAG + 'void main(){ outColor = vec4(uTime/45., 1., 0., 0.); }', HEAD + `uniform sampler2D uState, uField;
        void main(){ int w = textureSize(uState, 0).x; vec4 s = texelFetch(uState, ivec2(gl_VertexID % w, gl_VertexID / w), 0);
          bool old = texelFetch(uField, ivec2(s.xy), 0).y > .5;
          gl_Position = s.z > .5 && !old ? vec4((s.xy + .5)/uRes*2. - 1., 0., 1.) : vec4(9., 9., 0., 1.); gl_PointSize = 1.; }`],
      copy: [FRAG + 'uniform sampler2D uTex; void main(){ outColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }'],
      look: [FRAG + BICUBIC + `uniform sampler2D uTex;
        void main(){ vec2 q = gl_FragCoord.xy/uRes; vec2 c = bicubic(uTex, q).xy; float a = clamp(c.y, 0., 1.), birth = c.x/max(c.y, .02);
          float fresh = exp(-max(uTime/45. - birth, 0.)*16.), halo = textureLod(uTex, q, 4.).y + textureLod(uTex, q, 5.5).y;
          outColor = vec4(sqrt(a), uPhase + birth*.85, .95*a + .05*halo, a*(.12 + 1.3*fresh) + .07*halo*halo); }`],
      lit: [LIT],
    },
    create(ctx, s) {
      const h = 640, w = Math.round(h * ctx.w / ctx.h), n = 512, m = Math.round(w * h * 0.145 / n);
      let a = ctx.target(n, m, { full: true }), b = ctx.target(n, m, { full: true });
      // пишем и читаем разные текстуры: шейдеру нельзя читать то, что он рисует
      const f = ctx.target(w, h, { mips: true }), g = ctx.target(w, h);
      const uKind = s.knob('uKind', Math.floor(s.rand() * 3), ['точка', 'дно', 'пять зёрен']);
      ctx.run('seed', f, { uKind, uSeed: s.seed }); ctx.run('copy', g, {}, { uTex: f });
      let frame = 0;
      return {
        step(t) {
          for (let i = 0; i < 6; i++) {
            ctx.run('walk', b, { uFrame: ++frame, uSize2: [w, h] }, { uState: a, uField: g }, { time: t }); [a, b] = [b, a];
            ctx.run('freeze', f, {}, { uState: a, uField: g }, { time: t, points: n * m });
            ctx.run('copy', g, {}, { uTex: f });
          }
        },
        draw(out) { ctx.mips(f); ctx.run('look', out.g, {}, { uTex: f }); ctx.run('lit', out.color, { uRelief: 0.012 }, { uG: out.g }); },
      };
    },
  });
})();

// --- Живые существа, стаи, волны возбуждения и песок ------------------------------------
(function () {
  'use strict';
  const { HEAD, FRAG, RANDOM, NOISE, LIT, BICUBIC, FADE, swap } = KIT;
  const FETCH = 'uniform sampler2D uState; ivec2 cell(int i){ int w = textureSize(uState, 0).x; return ivec2(i % w, i / w); }\n';

  // Lenia: каждая клетка смотрит на кольцо соседей и растёт, только если их «в самый раз»
  const ORBIUM = [ // известное устойчивое существо, 20 × 20, в сотых долях
    [0,0,0,0,0,0,10,14,10,0,0,3,3,0,0,30,0,0,0,0], [0,0,0,0,0,8,24,30,30,18,14,15,16,15,9,20,0,0,0,0],
    [0,0,0,0,0,15,34,44,46,38,18,14,11,13,19,18,45,0,0,0], [0,0,0,0,6,13,39,50,50,37,6,0,0,0,2,16,68,0,0,0],
    [0,0,0,11,17,17,33,40,38,28,14,0,0,0,0,0,18,42,0,0], [0,0,9,18,13,6,8,26,32,32,27,0,0,0,0,0,0,82,0,0],
    [27,0,16,12,0,0,0,25,38,44,45,34,0,0,0,0,0,22,17,0], [0,7,20,2,0,0,0,31,48,57,60,57,0,0,0,0,0,0,49,0],
    [0,59,19,0,0,0,0,20,57,69,76,76,49,0,0,0,0,0,36,0], [0,58,19,0,0,0,0,0,67,83,90,92,87,12,0,0,0,0,22,7],
    [0,0,46,0,0,0,0,0,70,93,100,100,100,61,0,0,0,0,18,11], [0,0,82,0,0,0,0,0,47,100,100,98,100,96,27,0,0,0,19,10],
    [0,0,46,0,0,0,0,0,25,100,100,84,92,97,54,14,4,10,21,5], [0,0,0,40,0,0,0,0,9,80,100,82,80,85,63,31,18,19,20,1],
    [0,0,0,36,10,0,0,0,5,54,86,79,74,72,60,39,28,24,13,0], [0,0,0,1,30,7,0,0,8,36,64,70,64,60,51,39,29,19,4,0],
    [0,0,0,0,10,24,14,10,15,29,45,53,52,46,40,31,21,8,0,0], [0,0,0,0,0,8,21,21,22,29,36,39,37,33,26,18,9,0,0,0],
    [0,0,0,0,0,0,3,13,19,22,24,24,23,18,13,5,0,0,0,0], [0,0,0,0,0,0,0,0,2,6,8,9,7,5,1,0,0,0,0,0]];
  SCENES.push({
    id: 'lenia', name: 'Lenia', group: 'life', duration: 60,
    programs: {
      stamp: [FRAG + `uniform sampler2D uTex, uBody; uniform vec3 uAt; uniform float uForce;
        void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes); vec4 c = texelFetch(uTex, p, 0);
          vec2 d = gl_FragCoord.xy - uAt.xy; d -= uRes*round(d/uRes); vec2 q = rot(uAt.z)*d + 10.;
          if (all(greaterThan(q, vec2(0))) && all(lessThan(q, vec2(20)))) {
            float busy = 0.; // подселяем только на свободное место
            for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) busy += texelFetch(uTex, (ivec2(uAt.xy) + ivec2(x,y)*9 + n) % n, 0).x;
            if (busy < .05 || uForce > .5) c.x = max(c.x, texture(uBody, q/20.).x);
          }
          outColor = c; }`],
      grow: [FRAG + `uniform sampler2D uTex, uKernel, uCrowd; uniform float uSigma;
        void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes); float u = 0.;
          for (int y = -12; y <= 12; y++) for (int x = -12; x <= 12; x++) {
            float k = texelFetch(uKernel, ivec2(x,y) + 12, 0).x; if (k > 0.) u += k*texelFetch(uTex, (p + ivec2(x,y) + n) % n, 0).x; }
          vec4 c = texelFetch(uTex, p, 0); float g = 2.*exp(-(u - .15)*(u - .15)/(2.*uSigma*uSigma)) - 1., crowd = textureLod(uCrowd, gl_FragCoord.xy/uRes, 5.6).x;
          float a = clamp(c.x + .1*g - .3*smoothstep(.06, .09, crowd), 0., 1.); // сросшиеся колонии вымирают от тесноты
          outColor = vec4(a, u, max(c.z*.985, a), a - c.x); }`], // z — тающий след
      look: [FRAG + BICUBIC + NOISE + `uniform sampler2D uTex;
        void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float a = clamp(c.x, 0., 1.), ring = smoothstep(.02, .15, c.y)*smoothstep(.34, .12, c.y);
          float water = .5 + fbm(UV*3. + uSeed, uTime*.05, 4);
          outColor = vec4(a*1.2 + .06*water, uPhase + .38*a + .25*c.y + .08*c.z, .035*water + 1.1*smoothstep(.02, .6, a) + .06*c.z,
                          .75*a*a*a + .16*ring + 2.5*max(c.w, 0.) + .05*c.z*c.z); }`],
      lit: [LIT],
    },
    create(ctx, s) {
      const h = 230, w = Math.round(h * ctx.w / ctx.h), R = 13;
      const f = swap(() => ctx.target(w, h, { full: true, linear: true }));
      const kernel = new Float32Array(25 * 25 * 4);
      let sum = 0;
      for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) {
        const r = Math.hypot(x, y) / R, k = r > 0 && r < 1 ? Math.exp(4 - 1 / (r * (1 - r))) : 0;
        kernel[((y + 12) * 25 + x + 12) * 4] = k; sum += k;
      }
      const uKernel = ctx.data(25, 25, kernel.map((v) => v / sum));
      const raw = ctx.data(20, 20, new Float32Array(ORBIUM.flat().flatMap((v) => [v / 100, 0, 0, 0])));
      const uBody = ctx.target(20, 20), uCrowd = ctx.target(w, h, { mips: true, repeat: true });
      ctx.run('copy', uBody, {}, { uTex: raw });
      ctx.clear(f.a);
      const stamp = (x, y, a, force) => { ctx.run('stamp', f.b, { uAt: [Math.round(x), Math.round(y), a], uForce: force ? 1 : 0 }, { uTex: f.a, uBody }); f.flip(); };
      const cols = Math.round(w / 58);
      for (let i = 0; i < cols; i++) for (let j = 0; j < 4; j++)
        if (s.rand() < 0.6) stamp((i + 0.5) * w / cols, (j + 0.5) * h / 4, s.rand() * 6.28, true);
      let n = 0;
      return {
        step() {
          if (n++ % 40 === 0) stamp(s.rand() * w, s.rand() * h, s.rand() * 6.28);
          if (n % 3 === 1) { ctx.run('copy', uCrowd, {}, { uTex: f.a }); ctx.mips(uCrowd); }
          ctx.run('grow', f.b, { uSigma: s.knob('uSigma', 0.015) }, { uTex: f.a, uKernel, uCrowd }); f.flip();
        },
        draw(out) { ctx.run('look', out.g, { uSeed: s.seed }, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.02 }, { uG: out.g }); },
        facts: () => [`правило: рост при плотности соседей 0,15 ± ${s.knob('uSigma', 0.015).toFixed(4).replace('.', ',')}`],
      };
    },
  });
  SCENES[SCENES.length - 1].programs.copy = [FRAG + 'uniform sampler2D uTex; void main(){ outColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }'];

  // Частицы шести «пород» со случайными симпатиями
  SCENES.push({
    id: 'particle-life', name: 'Жизнь частиц', group: 'life', duration: 55,
    programs: {
      move: [FRAG + RANDOM + FETCH + `uniform float uLove[36], uAspect, uCount;
        void main(){
          int me = int(gl_FragCoord.x) + int(gl_FragCoord.y)*int(uRes.x), kind = me % 6; vec4 s = texelFetch(uState, ivec2(gl_FragCoord.xy), 0); seedRandom();
          if (uFrame < 2.) { outColor = vec4(rnd()*uAspect, rnd(), 0., 0.); return; }
          vec2 world = vec2(uAspect, 1.), f = vec2(0); float R = uReach;
          for (int i = 0; i < int(uCount); i++) {
            vec2 d = texelFetch(uState, cell(i), 0).xy - s.xy; d -= world*round(d/world); float r2 = dot(d,d);
            if (r2 > R*R || r2 < 1e-9) continue;
            float r = sqrt(r2), q = r/R, a = uWild*uLove[kind*6 + i % 6];
            f += d/r*(q < .3 ? 3.2*(q/.3 - 1.) : a*(1. - abs(2.*q - 1.3)/.7));
          }
          s.zw = s.zw*.86 + f*R*.14*(1. + .8*uBass)*.16;
          s.zw *= min(1., .45/max(length(s.zw), 1e-6)); s.xy = mod(s.xy + s.zw*.016, world);
          outColor = s;
        }`],
      dots: [FRAG + 'in vec3 vCol; void main(){ float r = length(gl_PointCoord - .5)*2.; outColor = vec4(vCol*(1.1*smoothstep(.42, .25, r) + .12*exp(-r*r*5.)*(1. - r)), 1.)*step(r, 1.); }',
        HEAD + FETCH + `uniform float uAspect, uSize; out vec3 vCol; void main(){ vec4 s = texelFetch(uState, cell(gl_VertexID), 0);
          vCol = bright(uPhase + float(gl_VertexID % 6)/6.); gl_Position = vec4(s.x/uAspect*2. - 1., s.y*2. - 1., 0., 1.); gl_PointSize = uSize; }`],
      fade: [FADE],
      show: [FRAG + `uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes; vec3 c = texture(uTex, q).rgb;
        outColor = vec4(palette(uPhase)*.012 + c*.95/(1. + .3*max(c.r, max(c.g, c.b))), 1.); }`],
    },
    create(ctx, s) {
      const n = 4096, uAspect = ctx.w / ctx.h, p = swap(() => ctx.target(64, 64, { full: true }));
      const img = ctx.target(ctx.w, ctx.h);
      ctx.clear(p.a); ctx.clear(img);
      const love = Array.from({ length: 36 }, (_, i) => (i % 7 === 0 ? 0.05 + 0.5 * s.rand() : s.rand() * 2 - 1));
      let frame = 0;
      const move = (t) => { ctx.run('move', p.b, { uFrame: ++frame, uAspect, uCount: n, uLove: { float: love } }, { uState: p.a }, { time: t }); p.flip(); };
      return {
        warm: [120, () => move(0)],
        step(t) {
          move(t);
          ctx.run('fade', img, {}, {}, { blend: 'fade', keep: 0.72 });
          ctx.run('dots', img, { uAspect, uSize: ctx.h / 72 }, { uState: p.a }, { blend: 'add', points: n });
        },
        draw(out) { ctx.run('show', out.color, {}, { uTex: img }); },
        facts: () => { const k = love.map((v, i) => [v, i]).filter(([, i]) => i % 7).sort((a, b) => a[0] - b[0]);
          const one = ([, i]) => love[(i % 6) * 6 + Math.floor(i / 6)];
          return [`${n.toLocaleString('ru')} частиц, 6 пород`, `погонь (одна тянется, другая убегает): ${k.filter((x) => x[0] > 0.2 && one(x) < -0.2).length}`]; },
      };
    },
  });

  // Стая: каждая птица следит лишь за немногими соседями
  SCENES.push({
    id: 'murmuration', name: 'Стая скворцов', group: 'life', duration: 55,
    programs: {
      steer: [FRAG + RANDOM + NOISE + `uniform sampler2D uState, uVel; uniform vec3 uHawk;
        void main(){
          ivec2 me = ivec2(gl_FragCoord.xy), size = textureSize(uState, 0); vec3 p = texelFetch(uState, me, 0).xyz, v = texelFetch(uVel, me, 0).xyz; seedRandom();
          if (uFrame < 2.) { outColor = vec4(normalize(vec3(rnd(), rnd(), rnd()) - .5)*.3, 0.); return; }
          vec3 mean = vec3(0), dir = vec3(0), away = vec3(0); float n = 0.; int total = size.x*size.y, start = int(rnd()*float(total));
          for (int k = 0; k < 900; k++) { // каждый раз смотрим на случайную часть стаи
            int i = (start + k*7919) % total; ivec2 c = ivec2(i % size.x, i / size.x); vec3 q = texelFetch(uState, c, 0).xyz, d = q - p; float r2 = dot(d,d);
            if (r2 > .02 || r2 < 1e-9) continue;
            n += 1.; mean += d; dir += texelFetch(uVel, c, 0).xyz; float r = sqrt(r2); away -= d/r*max(0., 1. - r/.05);
          }
          vec3 a = vec3(0);
          if (n > 0.) a = mean/n*clamp(uTogether*(1. - n/16.), -9., 4.) + (dir/n - v)*uAlign + away*.9; // в тесноте расходятся
          vec3 home = vec3(.2*sin(uTime*.21 + uSeed.x), .1*sin(uTime*.33 + uSeed.y) + .06, .16*sin(uTime*.17 + 2.) + .1);
          a -= (p - home)*(.7 + 6.*dot(p - home, p - home)); a.y -= (p.y - home.y)*.8;
          vec3 h = p - uHawk; a += h/(dot(h,h) + .004)*uFear*smoothstep(.35, .1, length(h)); // хищник
          a += 1.1*vec3(noise(vec3(p.xy*2.2, uTime*.25)), .6*noise(vec3(p.yz*2.2 + 9., uTime*.25)), noise(vec3(p.zx*2.2 + 17., uTime*.25)));
          v += a*.016; float l = length(v); v *= clamp(l, .24, .5)/max(l, 1e-6);
          outColor = vec4(v, 0.);
        }`],
      fly: [FRAG + RANDOM + `uniform sampler2D uState, uVel; void main(){ ivec2 c = ivec2(gl_FragCoord.xy); seedRandom();
          outColor = uFrame < 2. ? vec4((vec3(rnd(), rnd(), rnd()) - .5)*vec3(.7, .3, .5), 0.) : texelFetch(uState, c, 0) + texelFetch(uVel, c, 0)*.016; }`],
      birds: [FRAG + 'in float vA; void main(){ outColor = vec4(vA); }', HEAD + FETCH + `uniform sampler2D uVel; uniform float uSize; out float vA;
        void main(){ vec3 p = texelFetch(uState, cell(gl_VertexID/6), 0).xyz, v = normalize(texelFetch(uVel, cell(gl_VertexID/6), 0).xyz); float z = 1.35 + p.z;
          vec2 c = p.xy/z*1.35, d = v.xy + 1e-4, n = normalize(vec2(-d.y, d.x)); int k = gl_VertexID % 6; // вытянутый ромб с крыльями
          float flap = .55 + .45*sin(uTime*14. + float(gl_VertexID/6)*1.7), s = uSize/z;
          vec2 o = k == 0 || k == 3 ? d*1.5 : k == 1 || k == 5 ? n*1.25*flap - d*.35 : k == 2 ? -d*.9 : -d*.9; if (k == 4) o = -n*1.25*flap - d*.35; if (k == 5) o = -d*.9;
          if (k == 3) o = d*1.5; vA = clamp(1.15 - .5*(p.z + .4), .35, 1.);
          gl_Position = vec4((c + o*s)*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
      sky: [FRAG + NOISE + `uniform sampler2D uTex;
        void main(){ vec2 q = gl_FragCoord.xy/uRes, u = UV; float y = q.y;
          vec3 top = palette(uPhase + .02)*.35 + .01, low = bright(uPhase + .42), mid = bright(uPhase + .3);
          vec3 c = mix(low*.4, mid*.26, smoothstep(.05, .5, y)); c = mix(c, top, smoothstep(.4, 1.05, y));
          vec2 w = vec2(u.x*1.1 + uTime*.004, u.y*4.2) + uSeed; float cl = fbm(w + .6*fbm(w*1.4, 2., 3), uTime*.008, 5);
          c = mix(c, mix(low*.65, top*1.6, smoothstep(.2, .8, y)), smoothstep(.02, .45, cl)*.6);
          c += low*.45*exp(-dot(u - vec2(.25, -.36), u - vec2(.25, -.36))*9.);
          float land = .055 + .035*noise(vec3(u.x*2.4 + uSeed.x, 1., 5.)) + .008*noise(vec3(u.x*30., 3., 5.)) + .006*max(noise(vec3(u.x*90., 7., 5.)), 0.);
          c *= 1. - .93*clamp(texture(uTex, q).a, 0., 1.); if (y < land) c = top*.05;
          outColor = vec4(c, 1.); }`],
    },
    create(ctx, s) {
      const make = () => ctx.target(128, 72, { full: true }), pos = swap(make), vel = swap(make), n = 128 * 72;
      const img = ctx.target(ctx.w, ctx.h);
      [pos.a, vel.a, img].forEach((t) => ctx.clear(t));
      let frame = 0;
      const step = (t) => {
        frame++;
        const uHawk = [0.5 * Math.sin(t * 0.47 + s.seed[0]), 0.2 * Math.sin(t * 0.61), 0.45 * Math.cos(t * 0.39)];
        ctx.run('steer', vel.b, { uFrame: frame, uSeed: s.seed, uHawk }, { uState: pos.a, uVel: vel.a }, { time: t }); vel.flip();
        ctx.run('fly', pos.b, { uFrame: frame }, { uState: pos.a, uVel: vel.a }); pos.flip();
      };
      return {
        warm: [260, (i) => step(i / 60 - 260 / 60)], step,
        draw(out) {
          ctx.clear(img);
          ctx.run('birds', img, { uSize: 0.0042 }, { uState: pos.a, uVel: vel.a }, { blend: 'over', tris: n * 6 });
          ctx.run('sky', out.color, { uSeed: s.seed }, { uTex: img });
        },
        facts: () => [`${n.toLocaleString('ru')} птиц и один невидимый хищник`],
      };
    },
  });

  // Спиральные волны: возбуждение бежит, а за ним тянется зона усталости
  SCENES.push({
    id: 'spirals-bz', name: 'Спиральные волны', group: 'life', duration: 50,
    programs: {
      init: [FRAG + NOISE + `void main(){ vec2 p = gl_FragCoord.xy/uRes.y*3.2 + uSeed; float a = noise(vec3(p, 1.)), b = noise(vec3(p*.8 + 20., 4.));
        outColor = vec4(smoothstep(.0, .02, a), .42*smoothstep(-.05, .05, b), 0., 0.); }`],
      wave: [FRAG + `uniform sampler2D uTex; uniform vec2 uRule; vec2 T(ivec2 p, ivec2 n){ return texelFetch(uTex, (p + n) % n, 0).xy; }
        void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes); vec2 c = T(p, n);
          float l = (T(p + ivec2(1,0), n).x + T(p - ivec2(1,0), n).x + T(p + ivec2(0,1), n).x + T(p - ivec2(0,1), n).x)*.6667
            + (T(p + ivec2(1,1), n).x + T(p + ivec2(-1,1), n).x + T(p + ivec2(1,-1), n).x + T(p - 1, n).x)*.1667 - c.x*3.3333;
          float u = c.x + .4*c.x*(1. - c.x)*(c.x - (c.y + uRule.y)/uRule.x) + .11*l, v = c.y + .008*(c.x - c.y);
          outColor = vec4(clamp(u, 0., 1.), v, 0., 0.); }`],
      look: [FRAG + BICUBIC + `uniform sampler2D uTex; void main(){ vec2 c = bicubic(uTex, gl_FragCoord.xy/uRes).xy; float front = c.x*(1. - smoothstep(0., .45, c.y));
        outColor = vec4(c.y*1.4 + .3*c.x, uPhase + .75*c.y + .18*c.x + uTime*.006, .06 + 1.15*c.y + .3*c.x, .9*front*front); }`],
      lit: [LIT],
    },
    create(ctx, s) {
      const h = 420, w = Math.round(h * ctx.w / ctx.h), f = swap(() => ctx.target(w, h, { full: true, linear: true }));
      const kind = [[0.75, 0.01], [0.8, 0.02], [0.7, 0.01], [0.9, 0.06]][Math.floor(s.rand() * 4)];
      ctx.run('init', f.a, { uSeed: s.seed });
      const go = (n) => { const uRule = [s.knob('tire', kind[0]), s.knob('gate', kind[1])]; for (let i = 0; i < n; i++) { ctx.run('wave', f.b, { uRule }, { uTex: f.a }); f.flip(); } };
      return { warm: [140, () => go(8)], step: () => go(7),
        draw(out) { ctx.run('look', out.g, {}, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.03 }, { uG: out.g }); } };
    },
  });

  // Песчаная куча: в клетке с четырьмя песчинками — обвал на четырёх соседей
  SCENES.push({
    id: 'sandpile', name: 'Песчаная куча', group: 'life', duration: 60,
    programs: {
      fall: [FRAG + `uniform sampler2D uTex; uniform vec4 uDrop[4]; float T(ivec2 p){ return any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, ivec2(uRes))) ? 0. : floor(texelFetch(uTex, p, 0).x*.25); }
        void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uTex, p, 0);
          float z = c.x - 4.*floor(c.x*.25) + T(p + ivec2(1,0)) + T(p - ivec2(1,0)) + T(p + ivec2(0,1)) + T(p - ivec2(0,1));
          for (int i = 0; i < 4; i++) if (p == ivec2(uDrop[i].xy)) z += uDrop[i].z;
          outColor = vec4(z, max(c.y*.997, step(4., z)), max(c.z, step(.5, z)), 0.); }`],
      look: [FRAG + `uniform sampler2D uTex; uniform float uView;
        vec4 one(ivec2 p){ vec4 s = texelFetch(uTex, p, 0); float k = min(s.x, 4.);
          vec3 c = k < .5 ? bright(uPhase)*.02 : k < 1.5 ? bright(uPhase + .17)*.16 : k < 2.5 ? bright(uPhase + .5)*.5 : bright(uPhase + .8)*.3;
          return vec4((c + bright(uPhase + .5)*.14*step(3.5, s.x))*s.z, s.z); }
        void main(){ vec2 n = vec2(textureSize(uTex, 0)), p = UV*n.y*uView + n*.5 + .5; if (any(lessThan(p, vec2(1))) || any(greaterThan(p, n - 1.))) { outColor = vec4(palette(uPhase)*.01, 1.); return; }
          vec2 a = p - .5, i = floor(a), f = a - i, w = max(vec2(uRes.y), 1.)/(n.y*uView); f = clamp((f - .5)*w + .5, 0., 1.); if (w.x < 1.) f = a - i;
          vec4 c = mix(mix(one(ivec2(i)), one(ivec2(i) + ivec2(1,0)), f.x), mix(one(ivec2(i) + ivec2(0,1)), one(ivec2(i) + 1), f.x), f.y);
          outColor = vec4(c.rgb*.8 + palette(uPhase)*.01, 1.); }`],
    },
    create(ctx, s) {
      const h = 560, w = Math.round(h * ctx.w / ctx.h), f = swap(() => ctx.target(w, h, { full: true }));
      ctx.clear(f.a);
      const cx = Math.floor(w / 2), cy = Math.floor(h / 2), many = s.knob('many', +(s.rand() < 0.5), ['в одну точку', 'в четыре точки']) === 1, d = 46;
      const at = many ? [[cx - d, cy], [cx + d, cy], [cx, cy - d], [cx, cy + d]] : [[cx, cy], [-9, -9], [-9, -9], [-9, -9]];
      const grain = many ? 1 : 4;
      const uDrop = { vec4: at.flatMap((p) => [...p, grain, 0]) };
      let grains = 0, view = 0.1;
      return {
        step() {
          for (let i = 0; i < 36; i++) { ctx.run('fall', f.b, { uDrop }, { uTex: f.a }); f.flip(); grains += 4; }
          const r = Math.sqrt(grains / 2.1 / Math.PI) + (many ? d * 0.5 : 0); // радиус кучи по числу песчинок
          view += (Math.min(1, Math.max(0.12, r * 2.5 / h)) - view) * 0.01;
        },
        draw(out) { ctx.run('look', out.color, { uView: view }, { uTex: f.a }); },
        facts: () => [`насыпано ${grains.toLocaleString('ru')} песчинок`],
      };
    },
  });
})();
