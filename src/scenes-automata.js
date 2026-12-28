// Клеточные автоматы, часть 3: муравей, гладкая жизнь, кристаллы, обратимый газ, лента Вольфрама.
(function () {
  'use strict';
  const { FRAG, RANDOM, NOISE, LIT, BICUBIC, swap, push, grid } = KIT;

  // --- Муравей Лэнгтона: ходит по одной клетке, поэтому считается процессором ----------------------
  // правило, шагов за показ, высота поля в клетках
  const ANTS = [['RL', 12500, 84], ['LRRL', 2.4e6, 330], ['LLRR', 4.2e6, 180], ['RRLLLLRR', 4.8e6, 330], ['LRRRRRLLR', 4.1e5, 320],
    ['RRLLLRLLLRRR', 1.2e5, 500], ['LRRRRLLLRRR', 2.7e5, 330], ['LLRRRLRLRLLR', 44000, 330], ['LLRLRLL', 80000, 330]];
  push({ id: 'langton', name: 'Муравей Лэнгтона', group: 'life', duration: 46 }, {
    look: [FRAG + `uniform sampler2D uTex; uniform float uN; uniform vec2 uAnt; uniform vec3 uView; // середина и высота видимой части, в клетках
      void main(){ vec2 n = vec2(textureSize(uTex, 0)), p = uView.xy + UV*uView.z, i = floor(p), f = p - i - .5; ivec2 N = ivec2(n); vec4 c = texelFetch(uTex, (ivec2(i) + N*4) % N, 0); float px = uView.z/uRes.y;
        float gap = smoothstep(.0, .0 + 1.5*px + .1, .5 - max(abs(f.x), abs(f.y))); gap = mix(gap, .85, smoothstep(.12, .3, px)); float k = c.x/uN, was = min(c.y, 1.); vec2 a = (p - uAnt)/uView.z;
        outColor = vec4(was*(.35 + .65*k)*(.75 + .25*gap), uPhase + .08 + .8*k, was*(.2 + .75*sqrt(k + .04))*(.45 + .55*gap) + .006, .8*c.z*c.z*gap + .9*exp(-dot(a,a)*26000.) + .06*exp(-dot(a,a)*300.)); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const [rule, total, h] = ANTS[s.knob('kind', Math.floor(s.rand() * ANTS.length), ANTS.map((x) => x[0].replace(/L/g, 'Л').replace(/R/g, 'П')))], w = Math.round(h * ctx.w / ctx.h), n = rule.length;
    const a = new Float32Array(w * h * 4), uTex = ctx.data(w, h, a), turn = [...rule].map((c) => (c === 'R' ? 1 : 3));
    let x = w >> 1, y = h >> 1, d = Math.floor(s.rand() * 4), done = 0, heat = [];
    let x0 = x, x1 = x, y0 = y, y1 = y; const view = [x + 0.5, y + 0.5, 26];
    return {
      step(t) {
        for (const i of heat) a[i + 2] *= 0.93;
        heat = heat.filter((i) => a[i + 2] > 0.01 || (a[i + 2] = 0));
        const goal = Math.min(total * 1.15, 40 + total * Math.pow(t / 40, n === 2 ? 1.2 : 2.4)), end = Math.min(goal, done + 160000);
        for (; done < end; done++) {
          const i = (y * w + x) * 4, c = a[i];
          d = (d + turn[c]) & 3; a[i] = c + 1 === n ? 0 : c + 1; a[i + 1] = 1;
          if (a[i + 2] === 0) { heat.push(i); if (x < x0) x0 = x; else if (x > x1) x1 = x; if (y < y0) y0 = y; else if (y > y1) y1 = y; }
          a[i + 2] = 1;
          if (d === 0) y = y + 1 === h ? 0 : y + 1; else if (d === 1) x = x + 1 === w ? 0 : x + 1; else if (d === 2) y = y ? y - 1 : h - 1; else x = x ? x - 1 : w - 1;
        }
      },
      draw(out) {
        // камера отъезжает вместе с ростом узора
        const want = [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, Math.min(h, Math.max(26, 1.22 * Math.max(y1 - y0, (x1 - x0) / (w / h))))];
        if (want[2] === h) { want[0] = w / 2; want[1] = h / 2; }
        const k = s.age < 0.1 || want[2] > view[2] * 1.25 ? 1 : 0.03; want.forEach((v, i) => { view[i] += (v - view[i]) * k; });
        ctx.write(uTex, a); ctx.run('look', out.g, { uN: n, uAnt: [x + 0.5, y + 0.5], uView: view }, { uTex }); ctx.run('lit', out.color, { uRelief: 0.006 }, { uG: out.g }); },
      facts: () => [`правило ${rule.replace(/L/g, 'Л').replace(/R/g, 'П')}: Л — налево, П — направо, буква на каждый цвет`, `сделано ${Math.floor(done).toLocaleString('ru')} шагов`],
    };
  });

  // --- Гладкая жизнь (SmoothLife, Штефан Рафлер) -------------------------------------------------------
  grid({
    id: 'smoothlife', name: 'Гладкая жизнь', group: 'life', duration: 50, h: 300, rate: 0.5, relief: 0.03, warm: 24,
    params: (s) => ({ uBorn: [0.278, 0.365], uLive: [0.267, s.knob('crowd', 0.445 + s.rand() * 0.01)] }),
    init: 'void main(){ vec2 p = gl_FragCoord.xy; float a = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 i = floor(p/26.) + vec2(x,y); vec3 h = hash3(vec3(i, uSeed.x*99.)); if (h.z < .5) a = max(a, smoothstep(9.5, 8.5, length(p - (i + h.xy)*26.))); } outColor = vec4(a, a, 0., 0.); }',
    step: `uniform vec2 uBorn, uLive; float sig(float x, float a, float w){ return 1./(1. + exp(-(x - a)*4./w)); }
      void main(){ BEGIN float n = 0., m = 0., nw = 0., mw = 0.;
        for (int y = -12; y <= 12; y++) for (int x = -12; x <= 12; x++) { float r = length(vec2(x,y)); if (r > 12.5) continue; float v = at(x,y).x, i = clamp(4.5 - r, 0., 1.), o = (1. - i)*clamp(12.5 - r, 0., 1.); m += v*i; mw += i; n += v*o; nw += o; }
        n /= nw; m /= mw; float alive = sig(m, .5, .147), lo = mix(uBorn.x, uLive.x, alive), hi = mix(uBorn.y, uLive.y, alive), v = sig(n, lo, .028)*(1. - sig(n, hi, .028));
        vec3 h = hash3(vec3(floor(uFrame/90.), uSeed)); vec2 q = abs(gl_FragCoord.xy - h.xy*uRes); if (mod(uFrame, 90.) < 1. && length(q) < 9. && n < .02) v = 1.; // подсеваем в пустоту
        outColor = vec4(v, mix(c.y, v, .06), mix(c.z, n, .2), 0.); }`,
    look: `void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float v = smoothstep(.1, .9, c.x), edge = v*(1. - v)*4.;
      outColor = vec4(v, uPhase + .12 + .5*c.y + .5*c.z, .035 + .85*v + .3*c.y*(1. - v), .32*edge + .2*v*c.z + .08*c.y); }`,
    facts: () => ['каждая клетка смотрит на круг из 440 соседей'],
  });

  // --- Кристалл из кубиков: трёхмерный автомат -------------------------------------------------------------
  // x — жизнь 0..1, y — номер шага рождения, z — тает. Слои куба лежат рядом на одной текстуре
  const N = 80, CUBE = `const int N = ${N}; uniform sampler2D uTex;
    vec4 cell(ivec3 p){ return any(lessThan(p, ivec3(0))) || any(greaterThanEqual(p, ivec3(N))) ? vec4(0) : texelFetch(uTex, ivec2(p.x + (p.z % 10)*N, p.y + (p.z/10)*N), 0); }\n`;
  // m — сколько соседей считать; b — при скольких рождается; s — при скольких живёт (null — всегда); g — сколько шагов угасает
  const CRYSTALS = [
    { m: 6, b: [1], g: 1 }, { m: 6, b: [1, 3], g: 1 }, { m: 6, b: [1, 4], g: 1 }, { m: 6, b: [1, 3, 5], g: 1 }, { m: 6, b: [1, 5, 6], g: 1 },
    { m: 26, b: [1], g: 1 }, { m: 26, b: [1, 4], g: 1 }, { m: 26, b: [1, 3, 6], g: 1 }, { m: 6, b: [1, 3], s: [1, 2], g: 5 },
  ];
  push({ id: 'crystal', name: 'Кристалл из кубиков', group: 'life', duration: 50, turns: true }, {
    seed: [FRAG + RANDOM + `void main(){ ivec2 q = ivec2(gl_FragCoord.xy); vec3 p = abs(vec3(q.x % ${N}, q.y % ${N}, q.x/${N} + q.y/${N}*10) - ${N / 2}.); float r = max(p.x, max(p.y, p.z)); outColor = vec4(step(r, 0.), 0., 0., 0.); }`],
    step: [FRAG + RANDOM + CUBE + `uniform float uNear, uFade, uNow, uMelt, uBorn[27], uStay[27];
      void main(){ ivec2 q = ivec2(gl_FragCoord.xy); ivec3 p = ivec3(q.x % N, q.y % N, q.x/N + q.y/N*10); vec4 c = cell(p); int n = 0, open = 0;
        for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { int r = abs(x) + abs(y) + abs(z); if (r == 0 || (uNear < 7. && r > 1)) continue; float v = cell(p + ivec3(x,y,z)).x; n += int(v > .99); if (r == 1 && v < .01) open++; }
        if (uMelt > .5) { seedRandom(); if (c.x > 0. && open > 0 && rnd() < .16 + .1*float(open)) c.x = 0.; outColor = c; return; }
        if (c.x > .99) { if (uStay[n] < .5) c.x -= 1./uFade; } else if (c.x > 0.) c.x = max(c.x - 1./uFade, 0.); else if (uBorn[n] > .5) { c.x = 1.; c.y = uNow; }
        if (c.x < .02) c.x = 0.; outColor = c; }`],
    // uGrown — докуда кристалл мог дорасти: дальше пусто, и луч туда не идёт
    look: [FRAG + CUBE + `uniform vec3 uCam; uniform mat3 uRot; uniform float uNow, uPart, uSize, uGrown;
      float full(ivec3 p){ return step(.01, cell(p).x); }
      vec3 shoot(vec2 uv){ vec3 rd = normalize(uRot*vec3(uv, 1.35)), ro = uCam + float(N)*.5, inv = 1./(rd + vec3(equal(rd, vec3(0)))*1e-5), a = (float(N)*.5 - uGrown - ro)*inv, b = (float(N)*.5 + uGrown - ro)*inv, lo = min(a, b), hi = max(a, b);
        vec3 back = palette(uPhase + .04)*.05*(1. - dot(uv,uv)) + .002; float t = max(max(lo.x, max(lo.y, lo.z)), 0.), end = min(hi.x, min(hi.y, hi.z)); if (t >= end) return back;
        vec3 p = ro + rd*(t + 1e-3), s = sign(rd), nrm = vec3(0); ivec3 i = ivec3(floor(p)); vec3 side = (vec3(i) + step(0., rd) - ro)*inv, dt = abs(inv); float gone = t; nrm = -s*step(max(lo.yzx, lo.zxy), lo);
        for (int k = 0; k < ${N * 3}; k++) {
          if (gone >= end) break;
          vec4 c = cell(i);
          if (c.x > 0.) { float sz = .5*(c.y >= uNow && uNow > 0. ? uPart : 1.)*(.35 + .65*c.x); vec3 mid = vec3(i) + .5, A = (mid - sz - ro)*inv, B = (mid + sz - ro)*inv, l = min(A, B), h = max(A, B); float tn = max(l.x, max(l.y, l.z)), tf = min(h.x, min(h.y, h.z));
            if (tn < tf) { nrm = -s*step(l.yzx, l)*step(l.zxy, l); vec3 q = ro + rd*tn, f = q - vec3(i); ivec3 o = i + ivec3(nrm); vec3 u = abs(nrm.x) > .5 ? vec3(0,1,0) : vec3(1,0,0), v = cross(abs(nrm), u); v = abs(v); float x = dot(f, u), y = dot(f, v); ivec3 U = ivec3(u), V = ivec3(v);
              float l0 = full(o - U), r0 = full(o + U), d0 = full(o - V), u0 = full(o + V); vec4 k4 = vec4(max(full(o - U - V), .5*(l0 + d0)) + l0 + d0, max(full(o + U - V), .5*(r0 + d0)) + r0 + d0, max(full(o - U + V), .5*(l0 + u0)) + l0 + u0, max(full(o + U + V), .5*(r0 + u0)) + r0 + u0);
              float ao = 1. - .27*mix(mix(k4.x, k4.y, x), mix(k4.z, k4.w, x), y), e = min(min(x, 1. - x), min(y, 1. - y)), r = length(mid - float(N)*.5)/uSize;
              vec3 L = normalize(uRot*vec3(-.5, .75, -.55)); float dif = max(dot(nrm, L), 0.), deep = clamp(.25 + .95*r, 0., 1.15), hue = uPhase + .1 + .62*r + .03*mod(c.y, 2.), fresh = c.y >= uNow - 1. && uNow > 0. ? 1. : 0.;
              vec3 col = palette(hue) + .035; col *= .62/pow(max(dot(col, vec3(.3,.5,.2)), .02), .6)*.62; col *= (dif*1.1 + .3)*ao*deep*(.72 + .28*smoothstep(.0, .1, e)); col += bright(hue + .25)*(fresh*(.16 + .3*uBass) + (c.x < .99 ? .1*c.x : 0.)); return mix(back, col, exp(-tn*.0012)); } }
          gone = min(side.x, min(side.y, side.z));
          if (side.x < side.y && side.x < side.z) { side.x += dt.x; i.x += int(s.x); } else if (side.y < side.z) { side.y += dt.y; i.y += int(s.y); } else { side.z += dt.z; i.z += int(s.z); } }
        return back; }
      void main(){ vec2 u = UV, e = vec2(.125, .375)/uRes.y; outColor = vec4(.25*(shoot(u + e.xy) + shoot(u + vec2(-e.y, e.x)) + shoot(u - e.xy) + shoot(u + vec2(e.y, -e.x))), 1.); }`],
  }, (ctx, s) => {
    const f = swap(() => ctx.target(N * 10, N * 8, { full: true })), first = s.knob('kind', Math.floor(s.rand() * CRYSTALS.length), CRYSTALS.map((c) => `${c.b.join(', ')} из ${c.m}${c.s ? ', гаснет' : ''}`)), jump = 1 + Math.floor(s.rand() * (CRYSTALS.length - 1));
    const list = (a) => ({ float: Array.from({ length: 27 }, (_, i) => (a ? +a.includes(i) : 1)) }), PERIOD = 25, RATE = 2.3, LAST = N / 2 - 2;
    const tilt = 0.35 + s.rand() * 0.3, spin = s.rand() * 6.28, way = s.rand() < 0.5 ? -1 : 1;
    let round = -1, n = 0, melt = 0, u, rule, size = 3;
    const go = (uMelt) => { ctx.run('step', f.b, { ...u, uNow: n, uMelt, uFrame: 1000 * round + n + melt }, { uTex: f.a }); f.flip(); };
    const start = (r) => {
      round = r; n = melt = 0; rule = CRYSTALS[(first + r * jump) % CRYSTALS.length];
      u = { uNear: rule.m, uFade: rule.g, uBorn: list(rule.b), uStay: list(rule.s) };
      ctx.run('seed', f.a, {});
    };
    start(0);
    return {
      step(t) {
        const r = t < PERIOD ? 0 : 1, at = t - r * PERIOD; if (r !== round) start(r);
        for (; n < Math.min(LAST, Math.floor(at * RATE) + 1);) { n++; go(0); }
        for (const k = r ? 0 : Math.min(70, Math.floor((at - PERIOD + 5) * 7)); melt < k;) { melt++; go(1); }
      },
      draw(out) {
        const t = s.age, at = t - round * PERIOD, look = t - s.lag, a = spin + way * look * 0.16, b = tilt + 0.22 * Math.sin(look * 0.13), want = Math.min(LAST, at * RATE) + 4;
        size += (want - size) * (want < size ? 0.03 : 0.2); if (t < 0.1) size = want;
        const F = [-Math.sin(a) * Math.cos(b), -Math.sin(b), -Math.cos(a) * Math.cos(b)], R = [-Math.cos(a), 0, Math.sin(a)], U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]].map((x) => -x), D = 12 + size * 3.3;
        const { cam, mat } = KIT.orbit(s.view, F.map((x) => -x * D), [...R, ...(U[1] < 0 ? U.map((x) => -x) : U), ...F]);
        ctx.run('look', out.color, { uCam: cam, uRot: { mat3: mat }, uNow: n < LAST ? n : -1, uPart: Math.min(1, (at * RATE % 1) * 1.6), uSize: LAST, uGrown: Math.min(N / 2, n + 2) }, { uTex: f.a });
      },
      facts: () => [`кубик рождается, если соседей ${rule.b.join(', ').replace(/, (\d+)$/, ' или $1')} из ${rule.m}`, melt ? 'кристалл тает с поверхности' : `шаг ${n} из ${LAST}`],
    };
  });

  // --- Обратимый автомат: газ на блоках 2×2 (Марголус). Тот же шаг в обратном порядке собирает всё назад -------
  const FIGURES = ['роза', 'спираль', 'ковёр Серпинского', 'множество Мандельброта', 'кольца'];
  push({ id: 'margolus', name: 'Из пыли и обратно', group: 'life', duration: 48 }, {
    init: [FRAG + RANDOM + NOISE + `uniform float uKind, uLeaf; void main(){ seedRandom(); vec2 u = UV; float r = length(u), a = atan(u.y, u.x), v = 0., hue = r*1.6;
      if (uKind < .5) { float q = .27 + .15*cos(uLeaf*a); v = step(r, q)*step(.05, abs(r/q - .62)); hue = r/q*.55; }
      else if (uKind < 1.5) { v = step(r, .43)*step(-.1, sin(a*floor(uLeaf*.5) + log(r + .02)*6.)); hue = a/6.2831853 + r; }
      else if (uKind < 2.5) { vec2 p = (u/.84 + .5); v = step(max(abs(u.x), abs(u.y)), .42); hue = .4*(p.x + p.y); for (int i = 0; i < 4; i++) { p = fract(p)*3.; vec2 c = floor(p); if (c == vec2(1)) { v = 0.; } } }
      else if (uKind < 3.5) { vec2 c = u*2.75 - vec2(.65, 0.), z = vec2(0); int i = 0; for (; i < 60 && dot(z,z) < 16.; i++) z = vec2(z.x*z.x - z.y*z.y, 2.*z.x*z.y) + c; v = i == 60 ? 1. : 0.; hue = length(z)*.45 + .2*u.x; }
      else { v = step(r, .43)*step(0., sin(r*uLeaf*18.)); hue = floor(r*uLeaf*18./6.2831853)*.17; }
      outColor = vec4(v*step(rnd(), .9), hue, 0., step(rnd(), .0035)); }`], // w — неподвижный камешек
    step: [FRAG + `uniform sampler2D uTex; uniform int uOdd; void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes), l = (p + uOdd) & 1, o = p - l + n; // l — место в блоке
      vec4 a = texelFetch(uTex, o % n, 0), b = texelFetch(uTex, (o + ivec2(1,0)) % n, 0), c = texelFetch(uTex, (o + ivec2(0,1)) % n, 0), d = texelFetch(uTex, (o + 1) % n, 0), me = l == ivec2(0) ? a : l == ivec2(1,0) ? b : l == ivec2(0,1) ? c : d;
      if (a.w + b.w + c.w + d.w > 0.) { outColor = me; return; } // о камешек частица отскакивает
      bool hit = a.x + b.x + c.x + d.x == 2. && a.x == d.x; ivec2 s = hit ? ivec2(1 - l.x, l.y) : 1 - l; // лобовой удар — разлёт под прямым углом, иначе пролёт насквозь
      outColor = vec4((s == ivec2(0) ? a : s == ivec2(1,0) ? b : s == ivec2(0,1) ? c : d).xyz, me.w); }`],
    paint: [FRAG + 'uniform sampler2D uTex; void main(){ vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); outColor = vec4(bright(uPhase + .05 + c.y)*c.x, c.x) + .0*c.w; }'],
    look: [FRAG + BICUBIC + `uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes; vec4 a = bicubic(uTex, q), b = textureLod(uTex, q, 2.), d = textureLod(uTex, q, 4.);
      vec3 c = a.rgb*(.62 + .5*uBass) + b.rgb*.16 + d.rgb*d.a*.12; outColor = vec4(c*c*.55 + c*.35 + palette(uPhase + .03)*.02, 1.); }`],
  }, (ctx, s) => {
    const h = 400, w = Math.round(h * ctx.w / ctx.h / 2) * 2, f = swap(() => ctx.target(w, h, { full: true })), pic = ctx.target(w, h, { mips: true, linear: true });
    const uKind = s.knob('uKind', Math.floor(s.rand() * FIGURES.length), FIGURES), MAX = 700 + Math.floor(s.rand() * 300);
    ctx.run('init', f.a, { uKind, uLeaf: 3 + Math.floor(s.rand() * 6), uSeed: s.seed, uFrame: Math.floor(s.rand() * 9999) });
    let n = 0, back = false;
    return {
      step(t) {
        const k = Math.max(0, Math.min(1, (t - 2) / 42)), goal = Math.round(MAX * Math.pow(Math.sin(Math.PI * k), 1.6)); back = k > 0.5;
        for (let i = 0; i < 24 && n !== goal; i++) { const odd = goal > n ? n++ & 1 : --n & 1; ctx.run(odd ? 'odd' : 'even', f.b, {}, { uTex: f.a }); f.flip(); }
      },
      draw(out) { ctx.run('paint', pic, {}, { uTex: f.a }); ctx.mips(pic); ctx.run('look', out.color, {}, { uTex: pic }); },
      facts: () => [`фигура: ${FIGURES[uKind]}`, back ? `время идёт назад, до начала ${n} шагов` : `время идёт вперёд, шаг ${n}`],
    };
  });
  { // чётный и нечётный шаг — две программы: целое число в uniform движок не передаёт
    const p = SCENES[SCENES.length - 1].programs, src = p.step[0]; delete p.step;
    p.even = [src.replace('uniform int uOdd;', 'const int uOdd = 0;')]; p.odd = [src.replace('uniform int uOdd;', 'const int uOdd = 1;')];
  }

  // --- Лента Вольфрама: одна строка клеток, каждая следующая — её потомок -------------------------------------
  const RULES = [30, 90, 110, 126, 150, 182, 22, 54, 60, 124, 146, 62, 18, 86, 30, 110];
  push({ id: 'wolfram', name: 'Правило 30 и родня', group: 'life', duration: 50 }, {
    row: [FRAG + RANDOM + `uniform sampler2D uTex; uniform float uRule, uFresh, uHue, uMany; void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes);
      if (p.y > 0) { outColor = texelFetch(uTex, p - ivec2(0,1), 0); return; } // старые строки уезжают вверх
      vec4 a = texelFetch(uTex, ivec2((p.x + n.x - 1) % n.x, 0), 0), b = texelFetch(uTex, p, 0), c = texelFetch(uTex, ivec2((p.x + 1) % n.x, 0), 0); int k = int(a.x*4. + b.x*2. + c.x + .5); float v = float((int(uRule) >> k) & 1);
      seedRandom(); if (uFresh > .5) v = uMany > .5 ? step(rnd(), .5) : step(rnd(), 5./uRes.x);
      outColor = vec4(v, mix((a.y + b.y + c.y)/3., v, .22), uHue, uFresh > .5 ? 1. : 0.); }`],
    look: [FRAG + BICUBIC + `uniform sampler2D uTex; uniform float uSlide; void main(){ vec2 n = vec2(textureSize(uTex, 0)); vec2 u = UV; float a = asin(clamp(u.y/.68, -1., 1.)), v = a*.68*1.02, turn = cos(a); // лента идёт по барабану
      vec2 q = vec2(u.x*(1. + .1*(1. - turn))*uRes.y/uRes.x*.9 + .5, (.52 + v*.86) - uSlide/n.y);
      vec4 c = texture(uTex, q), s = bicubic(uTex, q); vec2 f = fract(q*n) - .5; vec4 e = texelFetch(uTex, ivec2(q*n), 0); float px = n.y/uRes.y, box = smoothstep(.5, .5 - .12 - px, max(abs(f.x), abs(f.y)));
      float d = clamp(s.y, 0., 1.), hue = uPhase + e.z + .55*d, on = e.x*box; outColor = vec4(.5*s.x + .4*d, hue, (.07 + .85*on*(.45 + .55*d) + .1*d)*(.25 + .75*turn), (.16*on*d*d + .55*e.w + .05*d*d)*turn); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const h = 300, w = Math.round(h * ctx.w / ctx.h), f = swap(() => ctx.target(w, h, { full: true, linear: true, repeat: true })), order = RULES.slice();
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(s.rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const base = Math.floor(s.rand() * 9999); let n = 0, slide = 0, k = -1, left = 0, hue = 0;
    const go = () => {
      const fresh = left <= 0; if (fresh) { k++; left = 110 + Math.floor(s.rand() * 90); hue = (hue + 0.31) % 1; }
      left--; const uRule = s.knob('rule', order[k % order.length]);
      ctx.run('row', f.b, { uRule, uFresh: +fresh, uHue: hue, uMany: +(uRule === 110 || uRule === 124 || uRule === 54), uFrame: base + n++ }, { uTex: f.a }); f.flip();
    };
    ctx.clear(f.a);
    return {
      warm: [Math.ceil(h / 10), () => { for (let i = 0; i < 10; i++) go(); }],
      step() { for (slide += 0.42; slide >= 1; slide--) go(); },
      draw(out) { ctx.run('look', out.g, { uSlide: slide }, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.006 }, { uG: out.g }); },
      facts: () => [`сейчас внизу рождается правило ${s.knob('rule', order[k % order.length])}`, `строк просчитано: ${n.toLocaleString('ru')}`],
    };
  });
})();
