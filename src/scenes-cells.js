// Самоорганизация, часть 2: клеточные автоматы, рост, согласие.
(function () {
  'use strict';
  const { HEAD, FRAG, RANDOM, NOISE, LIT, BICUBIC, swap, push, grid } = KIT;

  // --- Светлячки: каждый чуть подстраивает свой ритм под соседей ------------------------------
  push({ id: 'fireflies', name: 'Светлячки', group: 'life', duration: 55 }, {
    live: [FRAG + RANDOM + NOISE + `uniform sampler2D uState; uniform float uLink;
      void main(){ ivec2 me = ivec2(gl_FragCoord.xy), n = textureSize(uState, 0); vec4 s = texelFetch(uState, me, 0); seedRandom();
        if (uFrame < 2.) { outColor = vec4(rnd(), pow(rnd(), 1.5), rnd(), .92 + .16*rnd()); return; } // x, глубина, фаза, свой ритм
        vec2 pull = vec2(0); for (int i = 0; i < 160; i++) { vec4 o = texelFetch(uState, ivec2(rnd()*float(n.x), rnd()*float(n.y)), 0); vec2 d = (o.xy - s.xy)*vec2(1.8, 1.); float w = exp(-dot(d,d)*70.), a = 6.2831853*(o.z - s.z); pull += w*vec2(sin(a), 1.); }
        s.z = fract(s.z + s.w/60./2.1 + uLink*pull.x/max(pull.y, .5)/60.);
        s.xy += .00035*vec2(noise(vec3(s.xy*9., uTime*.3 + s.w*90.)), noise(vec3(s.xy*9. + 7., uTime*.3 + s.w*90.))); s.x = fract(s.x); s.y = clamp(s.y, 0., 1.); outColor = s; }`],
    night: [FRAG + NOISE + `void main(){ vec2 u = UV; vec3 c = mix(palette(uPhase + .02)*.1 + .004, bright(uPhase + .3)*.05, smoothstep(.35, -.1, u.y));
      vec2 i = floor(u*90.); vec3 h = hash3(vec3(i, 4.)); if (h.z < .03 && u.y > .12) c += .5*exp(-dot(fract(u*90.) - .5, fract(u*90.) - .5)*30.)*h.x;
      float hill = .1 + .06*noise(vec3(u.x*1.7 + uSeed.x, 1., 2.)) + .035*abs(noise(vec3(u.x*9. + uSeed.x, 3., 2.))) + .02*abs(noise(vec3(u.x*40., 5., 2.))); if (u.y < hill) c = mix(palette(uPhase + .1)*.012, bright(uPhase + .3)*.022, smoothstep(hill, -.5, u.y));
      outColor = vec4(c, 1.); }`],
    glow: [FRAG + 'in vec3 vCol; void main(){ float r = length(gl_PointCoord - .5)*2.; outColor = vec4(vCol*(1.6*smoothstep(.22, .05, r) + .3*exp(-r*r*6.)*(1. - r)), 1.)*step(r, 1.); }',
      HEAD + `uniform sampler2D uState; uniform float uAspect; out vec3 vCol;
      void main(){ int w = textureSize(uState, 0).x; vec4 s = texelFetch(uState, ivec2(gl_VertexID % w, gl_VertexID / w), 0); float z = s.y; // 0 — близко, 1 — у холмов
        float lift = fract(s.w*91.7), y = mix(-.56, .07, pow(z, .55)) + lift*mix(.3, .05, z); float f = exp(-s.z*4.5)*smoothstep(1., .985, s.z) + .03;
        vCol = bright(uPhase + .42 + .1*fract(s.w*37.))*f*mix(1.3, .55, z); gl_Position = vec4((s.x*2. - 1.)*1.08, y*2., 0., 1.); gl_PointSize = mix(.05, .009, pow(z, .4))*uRes.y; }`],
    grass: [FRAG + NOISE + `void main(){ vec2 u = UV; float y = u.y + .5, a = 0.; for (int k = 0; k < 3; k++) { float f = 26. + 15.*float(k), x = u.x*f + 7.*float(k) + (y*y*14.)*(noise(vec3(u.x*3., uTime*.25, float(k))) + .2); float i = floor(x); vec3 h = hash3(vec3(i, float(k), 8.)); float top = .05 + .17*h.x*h.x; a = max(a, step(y, top)*smoothstep(.42*(1. - y/top) + .03, .42*(1. - y/top), abs(x - i - .5))); } outColor = vec4(palette(uPhase)*.006*a, a); }`],
  }, (ctx, s) => {
    const f = swap(() => ctx.target(64, 48, { full: true })), n = 64 * 48; ctx.clear(f.a);
    let frame = 0; const link = () => s.knob('uLink', Math.min(2.4, 0.1 + s.age * 0.07));
    return {
      step(t) { ctx.run('live', f.b, { uFrame: ++frame, uLink: link() }, { uState: f.a }, { time: t }); f.flip(); },
      draw(out) {
        ctx.run('night', out.color, { uSeed: s.seed });
        ctx.run('glow', out.color, { uAspect: ctx.w / ctx.h }, { uState: f.a }, { blend: 'add', points: n });
        ctx.run('grass', out.color, {}, {}, { blend: 'over' });
      },
      facts: () => [`${n.toLocaleString('ru')} светлячков`, `внимание к соседям: ${Math.round(link() / 2.4 * 100)} %`],
    };
  });

  // --- Снежинка: шестиугольная сетка, модель Райтера ---------------------------------------------
  // x — вода в клетке, y — клетка принимает пар, z — когда замёрзла
  const HEX = 'vec4 hex(int k){ return k == 0 ? at(1,0) : k == 1 ? at(-1,0) : k == 2 ? at(0,1) : k == 3 ? at(0,-1) : k == 4 ? at(1,-1) : at(-1,1); }\nfloat far(vec2 p){ vec2 q = p - .5*uRes; return length(vec2(q.x + .5*q.y, .8660254*q.y)); }\n';
  grid({
    id: 'snowflake', name: 'Рождение снежинки', group: 'life', duration: 50, h: 760, square: true, relief: 0.012,
    params: (s) => {
      const uWet = s.knob('uWet', 0.3 + s.rand() * 0.22); // во влажном воздухе лёд растёт быстрее: число шагов подобрано, чтобы снежинка успевала вырасти
      return { uWet, uGain: 0.0002 + s.rand() * 0.0007, turn: [s.rand(), s.rand()], rate: 0.25 / (0.023 * Math.pow(uWet / 0.3, 2.53)) };
    },
    tick(p, t) { // погода меняется — меняется и форма лучей
      p.uNow = p.uGain * (1 + 0.95 * Math.sin(t * (0.5 + 0.5 * p.turn[0]) + p.turn[1] * 6.28)) + 0.0001;
      if (t > 50) p.rate = 1e-9; // выросла: дальше просветы зарастут и останется сплошной круг
    },
    init: 'uniform float uWet; void main(){ vec2 p = floor(gl_FragCoord.xy); bool c = p == floor(uRes*.5); outColor = vec4(c ? 1. : uWet, c ? 1. : 0., c ? .001 : 0., 0.); }',
    step: HEX + `uniform float uWet, uNow;
      void main(){ BEGIN
        if (mod(uFrame, 2.) < .5) { // кто граничит со льдом
          float r = step(1., c.x); for (int k = 0; k < 6; k++) r = max(r, step(1., hex(k).x)); if (far(gl_FragCoord.xy) > .45*uRes.y) r = step(1., c.x); c.y = r; outColor = c; return; }
        float u = c.x*(1. - c.y), m = 0.; for (int k = 0; k < 6; k++) { vec4 h = hex(k); m += h.x*(1. - h.y); }
        float x = u + .5*(m/6. - u) + c.y*(c.x + uNow); if (far(gl_FragCoord.xy) > .47*uRes.y) x = uWet;
        if (x >= 1. && c.z == 0.) c.z = 1. + uTime; c.x = min(x, 3.); outColor = c; }`,
    look: `void main(){ vec2 u = rot(.06*uTime)*UV*uRes.y/(uRes.y*1.)*.86; float n = float(textureSize(uTex, 0).y); vec2 q = vec2(u.x - u.y*.57735, u.y*1.1547005) + .5 + .5/n;
      vec4 s = texture(uTex, q); float r = length(u), ice = smoothstep(.9, 1.02, s.x), age = max(uTime + 1. - s.z, 0.); if (s.z < .5 || any(lessThan(q, vec2(0))) || any(greaterThan(q, vec2(1)))) ice *= 0.;
      float fog = .02*(1. - ice), th = 1. - exp(-max(s.x - 1., 0.)*1.3);
      outColor = vec4(ice*(.35 + .5*th), uPhase + .45 + .5*r + .18*th, ice*(.3 + .4*th) + .03, ice*(.2 + .2*th*th) + .5*ice*exp(-age*.7) + fog*exp(-r*2.5)); }`,
    facts: (p) => [`влажность воздуха ${Math.round(p.uWet * 100)} %`, 'все шесть лучей растут по одному правилу и потому одинаковы'],
  });

  // --- Молния: ветвящийся разряд ------------------------------------------------------------------
  push({ id: 'lightning-storm', name: 'Гроза', group: 'physics', duration: 48 }, {
    sky: [FRAG + NOISE + `uniform vec4 uFlash[3];
      void main(){ vec2 u = UV; vec2 p = vec2(u.x*.9, u.y*1.7)/(1.15 - .5*u.y) + uSeed + vec2(uTime*.02, 0.); float q = fbm(p*1.3, uTime*.03, 4), d = fbm(p*1.5 + 1.8*q, uTime*.04, 6), e = fbm((p + vec2(.03,.05))*1.5 + 1.8*q, uTime*.04, 4);
        float low = smoothstep(-.32, .12, u.y); vec3 c = (palette(uPhase + .06)*.1 + .008)*(.55 + 1.5*d)*(.35 + .8*low) + bright(uPhase + .35)*.02*exp(-pow((u.y + .36)*8., 2.));
        for (int i = 0; i < 3; i++) { vec2 v = u - uFlash[i].xy; float g = uFlash[i].z*(exp(-dot(v,v)*5.) + .12); c += bright(uPhase + .5)*g*(.1 + max(.55 + 1.7*d + 1.6*(d - e), 0.))*(.12 + .5*low)*.8; }
        float land = -.4 + .025*noise(vec3(u.x*2. + uSeed.x, 1., 1.)) + .012*noise(vec3(u.x*9., 2., 1.)) + .008*abs(noise(vec3(u.x*60., 3., 1.))); if (u.y < land) { float f = uFlash[0].z + uFlash[1].z + uFlash[2].z; c = palette(uPhase)*.004 + bright(uPhase + .5)*.012*f*smoothstep(land - .1, land, u.y); }
        float rain = noise(vec3(u.x*140. + u.y*22., u.y*5. + uTime*9., 3.)); c += .02*max(rain - .15, 0.)*(1. + 3.*(uFlash[0].z + uFlash[1].z + uFlash[2].z)); outColor = vec4(c, 1.); }`],
    bolt: [FRAG + 'in float vD, vK; in vec3 vCol; void main(){ float d = abs(vD); outColor = vec4(vCol*vK*(exp(-d*d*90.)*3. + .16*exp(-d*5.)*(1. - d)), 1.); }',
      HEAD + `uniform sampler2D uState; uniform vec2 uWhen; out float vD, vK; out vec3 vCol; // uWhen: рост 0..1, яркость вспышки
      void main(){ int i = gl_VertexID/6, k = gl_VertexID % 6, w = textureSize(uState, 0).x/2; ivec2 t = ivec2(i % w*2, i / w); vec4 s = texelFetch(uState, t, 0), q = texelFetch(uState, t + ivec2(1,0), 0);
        vec2 o = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5 ? 1. : -1.), d = normalize(s.zw - s.xy + 1e-6); float r = .03*q.y + .006;
        vD = o.y; float on = step(q.x, uWhen.x), tip = exp(-max(uWhen.x - q.x, 0.)*14.); vK = on*(q.z > .5 ? .1 + .6*tip*step(uWhen.x, 1.) + uWhen.y : (.07 + .5*tip)*step(uWhen.x, 1.02) + .5*uWhen.y*q.y);
        vCol = mix(vec3(1.), bright(uPhase + .5), .55); vec2 p = mix(s.xy, s.zw, o.x) + vec2(-d.y, d.x)*o.y*r; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
  }, (ctx, s) => {
    const R = (a, b) => a + s.rand() * (b - a), asp = ctx.w / ctx.h, strikes = [], mess = s.knob('mess', 0.75), branch = s.knob('branch', 0.085);
    for (let at = 0.8; at < 47; at += R(1.3, 3.6)) {
      const seg = [], x0 = R(-0.42, 0.42) * asp;
      const walk = (x, y, dir, born, size, depth) => {
        let lean = R(-0.5, 0.5);
        for (let i = 0; i < 400 && y > -0.41; i++) {
          const len = R(0.006, 0.016), a = dir + lean + R(-mess, mess), nx = x + Math.sin(a) * len, ny = y - Math.cos(a) * len;
          lean = lean * 0.94 + R(-0.17, 0.17); born += len * (depth ? 1.25 : 1.1);
          seg.push([x, y, nx, ny, born, size, depth ? 0 : 1, 0]); x = nx; y = ny;
          if (depth < 4 && s.rand() < (depth ? 0.045 : branch)) walk(x, y, dir + R(0.35, 1) * (s.rand() < 0.5 ? -1 : 1), born, size * R(0.35, 0.6), depth + 1);
          if (depth) { size *= 0.982; if (s.rand() < 0.02 || size < 0.05) break; } else dir *= 0.97;
        }
        return born;
      };
      const y0 = R(0.3, 0.46), end = walk(x0, y0, R(-0.4, 0.4), 0, 1, 0);
      seg.forEach((v) => { v[4] = v[4] / end; if (!v[6]) v[4] = Math.min(v[4], 0.999); });
      const list = seg.slice(0, 128 * 24), h = Math.ceil(list.length / 128), a = new Float32Array(256 * h * 4); list.forEach((v, i) => a.set(v, i * 8));
      strikes.push({ at, n: list.length, tex: ctx.data(256, h, a), pos: [x0, y0 - 0.15], again: Math.floor(R(1, 4)), gap: R(0.09, 0.17) });
    }
    const LEAD = 0.42; // лидер идёт к земле, потом обратный удар
    const flash = (k, t) => { let g = 0; for (let i = 0; i < k.again; i++) { const d = t - LEAD - i * k.gap; if (d > 0) g += Math.exp(-d * (i === k.again - 1 ? 5 : 16)) * (i ? 0.75 : 1); } return g; };
    return {
      draw(out) {
        const now = strikes.map((k) => [k, s.age - k.at]).filter(([, t]) => t > 0 && t < 2).slice(-3), u = [];
        for (const [k, t] of now) u.push(...k.pos, flash(k, t) + (t < LEAD ? 0.05 * t / LEAD : 0), 0);
        while (u.length < 12) u.push(0, 0, 0, 0);
        ctx.run('sky', out.color, { uSeed: s.seed, uFlash: { vec4: u } });
        for (const [k, t] of now) ctx.run('bolt', out.color, { uWhen: [t / LEAD, 1.5 * flash(k, t)] }, { uState: k.tex }, { blend: 'add', tris: k.n * 6 });
      },
      facts: () => { const k = strikes.filter((x) => x.at < s.age); return [`ударов: ${k.length}`, ...(k.length ? [`у последнего ${k[k.length - 1].n.toLocaleString('ru')} отрезков`] : [])]; },
    };
  });

  // --- Игра «Жизнь» со следами ---------------------------------------------------------------------
  grid({
    id: 'conway', name: 'Игра «Жизнь»', group: 'life', duration: 50, h: 216, rate: 0.34,
    init: 'void main(){ seedRandom(); vec2 p = gl_FragCoord.xy; float a = noise(vec3(p*.035 + uSeed, 1.)); outColor = vec4(step(rnd(), uFull*smoothstep(-.12, .1, a)), 0., 0., 0.); }',
    step: `void main(){ BEGIN seedRandom(); float n = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (x != 0 || y != 0) n += at(x,y).x;
      float a = n == 3. || (n == 2. && c.x > .5) ? 1. : 0.; vec2 q = gl_FragCoord.xy - uRes*hash3(vec3(floor(uFrame/28.), uSeed)).xy; if (mod(uFrame, 28.) < 1. && dot(q,q) < 90.*uSow) a = step(rnd(), .4); // новые семена
      if (uNoise > 0. && rnd() < uNoise) a = 1. - a;
      outColor = vec4(a, max(c.y*.965, a), a > .5 ? min(c.z + .02, 1.) : c.z*.97, 0.); }`,
    look: `void main(){ ivec2 n = textureSize(uTex, 0); vec2 p = gl_FragCoord.xy/uRes*vec2(n), i = floor(p), f = p - i - .5; vec4 c = texelFetch(uTex, ivec2(i), 0), b = texture(uTex, gl_FragCoord.xy/uRes);
      float px = float(n.y)/uRes.y, box = smoothstep(.43 + px, .43 - px, max(abs(f.x), abs(f.y)));
      vec3 o = palette(uPhase + .02)*.02 + palette(uPhase + .15 + .5*(1. - b.y))*b.y*b.y*.42; o = mix(o, bright(uPhase + .45 + .4*c.z)*(.95 - .45*c.z), c.x*box); outColor = vec4(o, 1.); }`,
    facts: (p, t, w, h) => [`поле ${w} × ${h} клеток`, `поколение ${Math.floor(t * 20.4).toLocaleString('ru')}`],
  });

  // --- Циклический автомат: каждый цвет съедает предыдущий ---------------------------------------------
  grid({
    id: 'cyclic', name: 'Круговорот цветов', group: 'life', duration: 48, h: 432, rate: 0.5, relief: 0.012,
    params: (s) => ({ uN: [8, 9][Math.floor(s.rand() * 2)] }),
    init: 'uniform float uN; void main(){ seedRandom(); outColor = vec4(floor(rnd()*uN), 0., 0., 0.); }',
    step: `uniform float uN; void main(){ BEGIN float next = mod(c.x + 1., uN), n = 0.; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) n += float(at(x,y).x == next);
      if (n >= uNeed) { c.x = next; c.y = 1.; } else c.y *= .9; if (uNoise > 0.) { seedRandom(); if (rnd() < uNoise) c.x = floor(rnd()*uN); } float a = 6.2831853*c.x/uN; c.zw = mix(c.zw, vec2(cos(a), sin(a)), .22); outColor = c; }`,
    look: `void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float a = atan(c.w, c.z)/6.2831853, k = length(c.zw), s = .5 + .5*sin(a*6.2831853);
      outColor = vec4(.5*s*k, uPhase + a, .12 + .75*min(k*1.3, 1.)*(.45 + .55*s), .3*pow(s, 7.)*k); }`,
    facts: (p) => [`цветов в круге: ${p.uN}`],
  });

  // --- Модель Изинга: магнит вблизи точки Кюри ---------------------------------------------------------
  grid({
    id: 'ising', name: 'Магнит у точки Кюри', group: 'physics', duration: 48, h: 540, rate: 10, warm: 240, relief: 0.016,
    params: (s) => ({ uT: 2.27, start: s.rand() * 6.28 }),
    tick(p, t) { p.uT = 2.32 + 0.13 * Math.sin(t * 0.26 + p.start); },
    init: 'void main(){ seedRandom(); outColor = vec4(rnd() < .5 ? -1. : 1., 0., 0., 0.); }',
    step: `uniform float uT; void main(){ BEGIN seedRandom(); if (mod(gl_FragCoord.x + gl_FragCoord.y + uFrame, 2.) < 1.) { float e = 2.*c.x*(at(1,0).x + at(-1,0).x + at(0,1).x + at(0,-1).x); if (e <= 0. || rnd() < exp(-e/uT)) c.x = -c.x; }
      c.y = mix(c.y, c.x, .06); c.z = mix(c.z, .25*(at(1,0).z + at(-1,0).z + at(0,1).z + at(0,-1).z)*.97 + .03*c.x, .9); outColor = c; }`,
    look: `void main(){ vec4 s = bicubic(uTex, gl_FragCoord.xy/uRes); float m = .6*s.y + .7*s.z, a = abs(m), wall = 1. - smoothstep(0., .5, a);
      outColor = vec4(m, uPhase + (m > 0. ? .12 : .55) + .22*s.z, .06 + .46*a, .42*wall*wall*smoothstep(.0, .3, a + .2) + .1*a*a); }`,
    facts: (p) => [`температура ${(p.uT / 2.269).toFixed(2)} от критической`, p.uT < 2.24 ? 'холодно: соседи выстраиваются заодно' : p.uT > 2.36 ? 'жарко: порядок рассыпается' : 'у самой границы: острова любых размеров'],
  });

  // --- Эрозия: дождь, реки и осадок (модель «виртуальных труб») -------------------------------------------
  push({ id: 'erosion', name: 'Реки режут горы', group: 'life', duration: 52 }, {
    init: [FRAG + NOISE + `void main(){ vec2 p = gl_FragCoord.xy/uRes.y*2.1 + uSeed; vec2 q = vec2(fbm(p, 1., 4), fbm(p + 5., 2., 4)); float h = fbm(p + .6*q, 3., 7), r = 1. - abs(noise(vec3(p*1.2 + q, 7.)))*2.2; outColor = vec4(26. + 40.*h + 15.*r*r, 0., 0., 0.); }`],
    flux: [FRAG + `uniform sampler2D uTex, uFlux; float H(ivec2 p, vec4 c){ if (any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, ivec2(uRes)))) return c.x - .6; vec4 t = texelFetch(uTex, p, 0); return t.x + t.y; }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uTex, p, 0), f = texelFetch(uFlux, p, 0); float h = c.x + c.y;
        f = max(vec4(0), f*.996 + .16*(h - vec4(H(p - ivec2(1,0), c), H(p + ivec2(1,0), c), H(p - ivec2(0,1), c), H(p + ivec2(0,1), c)))); f *= min(1., c.y/max(dot(f, vec4(.16)), 1e-6)); outColor = f; }`],
    flow: [FRAG + RANDOM + NOISE + `uniform sampler2D uTex, uFlux, uMove; vec4 F(ivec2 p){ return any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, ivec2(uRes))) ? vec4(0) : texelFetch(uFlux, p, 0); }
      float B(ivec2 p){ return texelFetch(uTex, clamp(p, ivec2(0), ivec2(uRes) - 1), 0).x; }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); seedRandom(); vec4 c = texelFetch(uTex, p, 0), f = F(p); float inl = F(p - ivec2(1,0)).y, inr = F(p + ivec2(1,0)).x, inb = F(p - ivec2(0,1)).w, inu = F(p + ivec2(0,1)).z;
        float old = c.y; c.y = max(c.y + .16*(inl + inr + inb + inu - dot(f, vec4(1))), 0.); float d = max(.5*(old + c.y), .004); vec2 v = .5*vec2(inl - f.x + f.y - inr, inb - f.z + f.w - inu)/d; v = clamp(v, -5., 5.);
        vec2 g = .5*vec2(B(p + ivec2(1,0)) - B(p - ivec2(1,0)), B(p + ivec2(0,1)) - B(p - ivec2(0,1))); float s = length(g)/sqrt(1. + dot(g,g)), can = uCut*.055*max(s, .04)*length(v)*min(c.y*22., 1.), k = can - c.z, m = k > 0. ? .32*k : .12*k;
        float mean = .25*(B(p + ivec2(1,0)) + B(p - ivec2(1,0)) + B(p + ivec2(0,1)) + B(p - ivec2(0,1))); c.x -= m; c.z += m; c.x += (mean - c.x)*.0025*smoothstep(.8, 2., length(g)); // крутые склоны осыпаются
        c.y = c.y*.9965 + uRain*.00042*(1. + noise(vec3(gl_FragCoord.xy*.02, uTime*.3))); c.w = mix(c.w, length(v)*min(c.y*4., 1.), .02); outColor = c; }`],
    speed: [FRAG + `uniform sampler2D uFlux, uTex; vec4 F(ivec2 p){ return texelFetch(uFlux, clamp(p, ivec2(0), ivec2(uRes) - 1), 0); }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 f = F(p); float d = max(texelFetch(uTex, p, 0).y, .004); outColor = vec4(clamp(.5*vec2(F(p - ivec2(1,0)).y - f.x + f.y - F(p + ivec2(1,0)).x, F(p - ivec2(0,1)).w - f.z + f.w - F(p + ivec2(0,1)).z)/d, -5., 5.), 0., 0.); }`],
    carry: [FRAG + 'uniform sampler2D uTex, uMove; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uTex, p, 0); c.z = texture(uTex, (gl_FragCoord.xy - texelFetch(uMove, p, 0).xy*.16)/uRes).z; outColor = c; }'],
    look: [FRAG + BICUBIC + NOISE + `uniform sampler2D uTex; void main(){ vec4 c = bicubic(uTex, .5 + (gl_FragCoord.xy/uRes - .5)*.96); float h = c.x/60., w = smoothstep(.02, .14, c.y), run = clamp(c.w*1.3, 0., 1.);
      outColor = vec4(h*(1. - .5*w), mix(uPhase + .12 + .55*h, uPhase + .62 + .1*c.y, w), mix(.28 + .75*h, .28, w), w*(.07 + .36*run) + .16*run*run); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const h = 380, w = Math.round(h * ctx.w / ctx.h), T = swap(() => ctx.target(w, h, { full: true, linear: true })), F = swap(() => ctx.target(w, h, { full: true })), uMove = ctx.target(w, h, { full: true });
    ctx.run('init', T.a, { uSeed: s.seed }); ctx.clear(F.a); ctx.clear(uMove);
    let n = 0;
    const go = (t) => {
      ctx.run('flux', F.b, {}, { uTex: T.a, uFlux: F.a }); F.flip();
      ctx.run('flow', T.b, { uFrame: ++n }, { uTex: T.a, uFlux: F.a }, { time: t }); T.flip();
      ctx.run('speed', uMove, {}, { uFlux: F.a, uTex: T.a }); ctx.run('carry', T.b, {}, { uTex: T.a, uMove }); T.flip();
    };
    return {
      warm: [60, () => { for (let i = 0; i < 4; i++) go(0); }], step(t) { for (let i = 0; i < 9; i++) go(t); },
      draw(out) { ctx.run('look', out.g, {}, { uTex: T.a }); ctx.run('lit', out.color, { uRelief: 0.12 }, { uG: out.g }); },
      facts: () => [`прошло ${(n / 1000).toFixed(1)} тысячи шагов дождя`, 'светится вода: чем быстрее течёт, тем ярче'],
    };
  });

  // --- Многомасштабные узоры Тьюринга ---------------------------------------------------------------------
  push({ id: 'turing', name: 'Живой орнамент', group: 'life', duration: 50 }, {
    init: [FRAG + RANDOM + 'void main(){ seedRandom(); outColor = vec4(rnd()*2. - 1., 0., 0., 0.); }'],
    grow: [FRAG + RANDOM + `uniform sampler2D uTex; uniform float uSpin, uFold; float avg(vec2 q, float r){ float l = max(log2(r) - .7, 0.), s = textureLod(uTex, q, l).x; for (int i = 0; i < 12; i++) { float a = float(i)*.5236 + uSpin, k = mod(float(i), 2.) < .5 ? .85 : .45; s += textureLod(uTex, q + k*r*vec2(cos(a), sin(a))/uRes, l).x; } return s/13.; }
      void main(){ vec2 q = gl_FragCoord.xy/uRes; vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); float R = uBig, best = 9., add = 0., hue = 0., g = uPace;
        for (int i = 0; i < 6; i++) { float a = avg(q, R), b = avg(q, R*2.), v = abs(a - b); if (v < best) { best = v; add = a > b ? g : -g; hue = float(i)/5.; } R *= .5; g *= .82; }
        float top = max(textureLod(uTex, vec2(.5), 12.).z*2.2, .2); outColor = vec4(clamp((c.x + add)/max(top, .9), -1.4, 1.4), mix(c.y, hue, .06), abs(c.x), 0.); }`],
    look: [FRAG + BICUBIC + `uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes; vec4 c = bicubic(uTex, q); float a = c.x*.5 + .5; outColor = vec4(a*.8, uPhase + .55*c.y + .3*a + uTime*.004, .08 + .8*a, .4*pow(clamp(a, 0., 1.), 5.) + .1*smoothstep(.35, .0, abs(c.x))); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const h = 512, w = Math.round(h * ctx.w / ctx.h), f = swap(() => ctx.target(w, h, { mips: true, repeat: true }));
    ctx.run('init', f.a, { uFrame: Math.floor(s.rand() * 9999) });
    const go = () => { ctx.mips(f.a); ctx.run('grow', f.b, { uSpin: s.rand() * 6.28 }, { uTex: f.a }); f.flip(); };
    return { warm: [70, go], step: go, facts: () => ['шесть размеров узора спорят за каждую точку'],
      draw(out) { ctx.mips(f.a); ctx.run('look', out.g, {}, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.02 }, { uG: out.g }); } };
  });

  // --- Лес и пожары -----------------------------------------------------------------------------------------
  grid({
    id: 'forest', name: 'Лес и пожары', group: 'life', duration: 50, h: 400, rate: 0.75, warm: 160, relief: 0.012,
    params: (s) => ({ uWind: [(s.rand() - 0.5) * 0.7, (s.rand() - 0.5) * 0.7] }),
    init: 'void main(){ seedRandom(); outColor = vec4(rnd() < .55 ? .2 + .8*rnd() : 0., 0., 0., rnd()); }', // x дерево, y огонь, z пепел
    step: `uniform vec2 uWind; void main(){ BEGIN seedRandom(); float heat = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) heat += step(.35, at(x,y).y)*max(1. - uBlow*dot(uWind, vec2(x,y)), .1);
      float grow = .008*(1. + 1.6*noise(vec3(gl_FragCoord.xy*.022 + uSeed, 1.)));
      if (c.y > .02) { c.y -= .085; c.x = max(c.x - .13, 0.); c.z = 1.; if (c.y <= .02) { c.y = 0.; c.x = 0.; } }
      else if (c.x > .12 && (rnd() < 1. - exp(-heat*.34*smoothstep(.05, .5, c.x)) || rnd() < 7e-7*uSpark)) c.y = 1.;
      else if (c.x > 0.) c.x = min(c.x + .008, 1.); else if (rnd() < grow*2.4*uGrow) c.x = .03;
      c.z *= .985; outColor = c; }`,
    look: `void main(){ vec2 q = gl_FragCoord.xy/uRes; vec4 c = bicubic(uTex, q), n = texelFetch(uTex, ivec2(q*vec2(textureSize(uTex, 0))), 0); float tree = c.x*(.75 + .5*n.w), hill = noise(vec3(UV*3. + uSeed, 1.));
      outColor = vec4(tree*.5 + .5*hill, mix(uPhase + .62, uPhase + .16 + .22*tree + .1*n.w, smoothstep(.0, .2, c.x)), .07 + 1.05*tree*(1. - .8*c.z) , c.y*1.3*(.7 + .6*n.w) + .13*c.z*c.z); }`,
    facts: () => ['лес растёт, случайная молния поджигает его, и всё повторяется'],
  });
})();
