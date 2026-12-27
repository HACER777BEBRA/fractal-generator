// Клеточные автоматы, часть 4: мозг Брайана, провода, песок, голосование, рост, копировальщик, ковёр, черви, пробки, акулы.
(function () {
  'use strict';
  const { FRAG, RANDOM, NOISE, LIT, BICUBIC, swap, push, grid } = KIT;
  const pick = (s, list) => list[Math.floor(s.rand() * list.length)];

  // --- Мозг Брайана: зажглась — погасла — отдохнула ------------------------------------------------------------
  // x — горит, y — отдыхает, z — след, w — цвет следа
  grid({
    id: 'brain', name: 'Мозг Брайана', group: 'life', duration: 48, h: 200, rate: 0.26, warm: 24,
    init: 'void main(){ seedRandom(); vec2 p = gl_FragCoord.xy; outColor = vec4(step(rnd(), uFull*step(.12, noise(vec3(p*.05 + uSeed, 2.)))), 0., 0., 0.); }',
    step: `void main(){ BEGIN float n = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (x != 0 || y != 0) n += at(x,y).x;
      float on = c.x + c.y < .5 && n == 2. ? 1. : 0.; if (uNoise > 0.) { seedRandom(); if (rnd() < uNoise && c.x + c.y < .5) on = 1.; } vec2 way = vec2(at(-1,0).x - at(1,0).x, at(0,-1).x - at(0,1).x); // откуда пришла искра
      outColor = vec4(on, c.x, max(c.z*uTrail, on), on > .5 ? .5 + .5*sin(atan(way.y, way.x + .001)) : c.w); }`,
    look: `void main(){ vec2 n = vec2(textureSize(uTex, 0)), q = gl_FragCoord.xy/uRes, p = q*n, i = floor(p), f = p - i - .5; vec4 c = texelFetch(uTex, ivec2(i), 0), b = bicubic(uTex, q); float px = n.y/uRes.y, r = length(f);
      float dot_ = smoothstep(.44 + px, .44 - px, r), hue = uPhase + .1 + .35*c.w; vec3 o = palette(uPhase + .04)*.02 + palette(hue + .1)*b.z*b.z*.2 + palette(hue)*c.z*c.z*.5*dot_;
      o = mix(o, bright(hue + .08)*(1. + .8*uBass), c.x*dot_); outColor = vec4(o + bright(hue)*c.y*dot_*.22, 1.); }`,
    facts: (p, t, w, h) => [`поле ${w} × ${h} клеток`, 'след показывает, куда летит искра'],
  });

  // --- Проводной мир: электроны бегут по проводам ----------------------------------------------------------------
  push({ id: 'wireworld', name: 'Проводной мир', group: 'life', duration: 48 }, {
    look: [FRAG + `uniform sampler2D uTex; uniform vec3 uView; // x — провод, y — заряд, z — след, w — цвет
      void main(){ vec2 n = vec2(textureSize(uTex, 0)), p = n*.5 + uView.xy + UV*n.y*uView.z, i = floor(p), f = p - i - .5; ivec2 I = ivec2(i), N = ivec2(n); vec4 c = texelFetch(uTex, (I + N) % N, 0); float px = n.y*uView.z/uRes.y, glow = 0., wire = 1e3;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec4 a = texelFetch(uTex, (I + ivec2(x,y) + N) % N, 0); vec2 d = f - vec2(x,y); glow += a.z*a.z*exp(-dot(d,d)*.7); if (a.x > .5 && abs(x) + abs(y) == 1 && c.x > .5) { vec2 e = vec2(x,y); wire = min(wire, length(f - e*clamp(dot(f, e), 0., .5))); } }
        if (c.x > .5) wire = min(wire, length(f)); float line = smoothstep(.2 + px, .2 - px, wire), hue = uPhase + .12 + .3*c.w; vec3 o = palette(uPhase + .04)*.025*(1.2 - dot(UV, UV));
        o += palette(hue)*line*.3 + bright(hue)*line*(.04 + .9*c.z*c.z); o += bright(hue + .1)*glow*.13*(1. + uBass); o += (bright(hue + .1)*.6 + .5)*smoothstep(.42 + px, .3, length(f))*c.y; outColor = vec4(o, 1.); }`],
  }, (ctx, s) => {
    const G = 5, gh = 21, gw = Math.round(gh * ctx.w / ctx.h), h = gh * G, w = gw * G, a = new Float32Array(w * h * 4), uTex = ctx.data(w, h, a), wire = [], dense = s.knob('dense', 1 / 6);
    const lay = (x, y, hue) => { x = (x + w) % w; y = (y + h) % h; const i = (y * w + x) * 4; if (!a[i]) { a[i] = 1; a[i + 3] = hue; wire.push(y * w + x); } };
    for (let k = 0; k < gw * gh * dense; k++) { // схема — много прямоугольных колец, которые касаются друг друга
      const x = Math.floor(s.rand() * gw) * G + 2, y = Math.floor(s.rand() * gh) * G + 2, W = (1 + Math.floor(s.rand() * s.rand() * 8)) * G, H = (1 + Math.floor(s.rand() * s.rand() * 6)) * G, hue = s.rand();
      for (let j = 0; j <= W; j++) { lay(x + j, y, hue); lay(x + j, y + H, hue); } for (let j = 0; j <= H; j++) { lay(x, y + j, hue); lay(x + W, y + j, hue); }
    }
    const cell = new Uint8Array(w * h), next = new Uint8Array(w * h), near = wire.map((i) => { const x = i % w, y = (i / w) | 0, r = []; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const j = ((y + v + h) % h) * w + (x + u + w) % w; if (j !== i && a[j * 4]) r.push(j); } return r; });
    for (const i of wire) cell[i] = 1; // 1 — провод, 2 — голова электрона, 3 — хвост
    const spark = () => { const k = Math.floor(s.rand() * wire.length), i = wire[k], j = near[k].find((q) => cell[q] === 1); if (cell[i] === 1 && j !== undefined) { cell[i] = 2; cell[j] = 3; } };
    for (let k = 0; k < 16; k++) spark();
    let debt = 0, live = 0; const a0 = s.rand() * 6.28;
    return {
      step() {
        for (const i of wire) a[i * 4 + 2] *= 0.94;
        if ((debt += 0.4) < 1) return; debt--; live = 0;
        wire.forEach((i, k) => { const c = cell[i]; let n = 0; if (c === 1) for (const j of near[k]) n += cell[j] === 2; next[i] = c === 2 ? 3 : c === 3 ? 1 : n === 1 || n === 2 ? 2 : 1; });
        for (const i of wire) { cell[i] = next[i]; const on = cell[i] === 2; a[i * 4 + 1] = +on; if (on) { a[i * 4 + 2] = 1; live++; } }
        if (s.rand() < (live < wire.length * 0.02 ? 0.5 : s.knob('spark', 0.01))) spark();
      },
      draw(out) { const t = s.age; ctx.write(uTex, a); ctx.run('look', out.color, { uView: [6 * Math.sin(t * 0.05 + a0), 4 * Math.cos(t * 0.06 + a0), 0.72 - 0.16 * Math.cos(t * 0.09)] }, { uTex }); },
      facts: () => [`клеток провода: ${wire.length.toLocaleString('ru')}`, `электронов сейчас: ${live}`],
    };
  });

  // --- Падающий песок: блоки 2×2, верхние песчинки ищут место внизу -------------------------------------------------
  // x — 0 пусто, 1 песок, 2 камень; y — цвет, z — давно ли двигалась, w — зерно яркости
  const SHELF = `uniform vec4 uShelf[6]; float shelf(vec2 p){ float d = 9.; for (int i = 0; i < 6; i++) { vec2 q = rot(uShelf[i].z)*(p - uShelf[i].xy); q.y += q.x*q.x*uShelf[i].w; q.x -= clamp(q.x, -.17, .17); d = min(d, length(q) - .011); } return d; }\n`;
  grid({
    id: 'sand', name: 'Падающий песок', group: 'life', duration: 52, h: 288, rate: 5, relief: 0.006,
    params: (s) => ({ uShelf: { vec4: Array.from({ length: 6 }, (_, i) => [(i % 3 - 1) * 0.52 + (s.rand() - 0.5) * 0.25, (i < 3 ? 0.16 : -0.15) + (s.rand() - 0.5) * 0.16, (s.rand() - 0.5) * 1.1, (s.rand() - 0.6) * 3]).flat() } }),
    init: SHELF + 'void main(){ outColor = vec4(shelf(UV) < 0. ? 2. : 0., 0., 0., 0.); }',
    step: `vec4 cell(ivec2 p){ return p.x < 0 || p.y < 0 || p.x >= dim.x || p.y >= dim.y ? vec4(2.,0.,0.,0.) : texelFetch(uTex, p, 0); }
      void main(){ BEGIN int odd = int(uFrame) & 1; ivec2 o = ((me + odd) & ~1) - odd, l = me - o; vec4 v[4]; for (int i = 0; i < 4; i++) v[i] = cell(o + ivec2(i & 1, i >> 1)); vec3 h = hash3(vec3(o, uFrame)); vec4 e; // 0, 1 — низ, 2, 3 — верх
        for (int i = 0; i < 4; i++) v[i].z *= .985;
        #define FALL(a, b) if (v[a].x == 1. && v[b].x == 0. && h.x < .97) { e = v[a]; e.z = 1.; v[a] = v[b]; v[b] = e; }
        FALL(2, 0) FALL(3, 1) if (h.y < uLoose) { if (v[3].x != 2.) { FALL(2, 1) } if (v[2].x != 2.) { FALL(3, 0) } }
        c = v[l.x + 2*l.y]; seedRandom();
        if (me.y > dim.y - 3 && c.x == 0.) for (int i = 0; i < 3; i++) { float k = float(i), x = (.5 + .44*sin(uTime*(.13 + .05*k) + k*2.1 + uSeed.x))*float(dim.x); if (abs(gl_FragCoord.x - x) < 3.5 && rnd() < uPour) c = vec4(1., uTime*.022 + .2*k, 1., rnd()); }
        outColor = c; }`,
    look: `void main(){ vec2 n = vec2(textureSize(uTex, 0)), p = gl_FragCoord.xy/uRes*n, f = fract(p) - .5; vec4 c = texelFetch(uTex, ivec2(p), 0); float v = -UV.y;
      if (c.x < .5) { outColor = vec4(0., uPhase + .04, .02 + .03*(v + .5), 0.); return; } if (c.x > 1.5) { outColor = vec4(.8, uPhase + .3, .16, .03); return; }
      outColor = vec4(.35 + .5*c.w*(1. - dot(f, f)), uPhase + .1 + c.y + .03*c.w, .4 + .4*c.w, .05 + .4*c.z*c.z*(1. + uBass)); }`,
    facts: () => ['слои — это время: каждый цвет сыпался в свою минуту показа', 'песчинка умеет только падать и скатываться'],
  });

  // --- День и ночь: живое и мёртвое равноправны -----------------------------------------------------------------------
  grid({
    id: 'day-night', name: 'День и ночь', group: 'life', duration: 48, h: 330, rate: 0.55, warm: 40, relief: 0.022,
    init: 'void main(){ seedRandom(); outColor = vec4(step(rnd(), uDay + .22*noise(vec3(gl_FragCoord.xy*.018 + uSeed, 3.))), .5, .5, 0.); }',
    step: `void main(){ BEGIN int n = 0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (x != 0 || y != 0) n += int(at(x,y).x);
      float a = float(((c.x > .5 ? 472 : 456) >> n) & 1); if (uNoise > 0.) { seedRandom(); if (rnd() < uNoise) a = 1. - a; } c.w = a != c.x ? 1. : c.w*.93; c.x = a; c.y = mix(c.y, a, .16); c.z = mix(c.z, .25*(at(1,0).z + at(-1,0).z + at(0,1).z + at(0,-1).z), .8); c.z = mix(c.z, a, .03); outColor = c; }`, // 472 и 456 — двоичные записи правил 34678 и 3678
    look: `void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float v = smoothstep(.2, .8, c.y), edge = 4.*v*(1. - v);
      outColor = vec4(v + .25*c.z, mix(uPhase + .52, uPhase + .08, v) + .16*c.z, mix(.13 + .1*c.z, .62, v), .3*edge*edge + .6*c.w*c.w*(.5 + uBass)); }`,
    facts: () => ['поменяйте день и ночь местами, и правило не изменится'],
  });

  // --- Рост из зерна: клетка, раз появившись, почти не умирает -----------------------------------------------------------
  // маски: бит n — «при n соседях»; рождение, выживание, соседей 4 или 8, шагов за кадр, зёрен, начальная густота
  const GROW = [['коралл', 8, 0x1f0, 8, 1.5, 3], ['лабиринт', 8, 0x03e, 8, 0.5, 3], ['жизнь без смерти', 8, 0x1ff, 8, 0.35, 2], ['ветка Улама', 2, 0x1ff, 4, 0.13, 1]];
  grid({
    id: 'growth', name: 'Рост из зерна', group: 'life', duration: 48, h: 300, relief: 0.012,
    params: (s) => { const g = GROW[s.knob('kind', Math.floor(s.rand() * GROW.length), GROW.map((x) => x[0]))]; return { g, rate: g[4], uRule: g.slice(1, 4), uMany: s.knob('uMany', g[5]) }; },
    init: 'uniform float uMany; uniform vec3 uRule; void main(){ seedRandom(); float d = 1e3; for (int i = 0; i < int(uMany); i++) { vec2 q = uMany < 1.5 ? vec2(0) : (hash3(vec3(float(i), uSeed*9.)).xy - .5)*vec2(.9, .6) + vec2(float(i) - uMany*.5 + .5, 0.)*.35; d = min(d, length((UV - q)*uRes.y)); } outColor = vec4(uRule.z < 5. ? step(d, .8) : step(d, 9.)*step(rnd(), .5), 0., 0., rnd()); }',
    step: `uniform vec3 uRule; void main(){ BEGIN int n = 0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if ((x != 0 || y != 0) && (uRule.z > 5. || x*y == 0)) n += int(at(x,y).x);
      float a = float((int(c.x > .5 ? uRule.y : uRule.x) >> n) & 1); if (uNoise > 0.) { seedRandom(); if (rnd() < uNoise) a = 1.; } if (a > .5 && c.y == 0.) c.y = uTime + .02; c.x = a; c.z = mix(c.z, a, .2); outColor = c; }`,
    look: `void main(){ vec2 q = gl_FragCoord.xy/uRes, n = vec2(textureSize(uTex, 0)); vec4 c = texelFetch(uTex, ivec2(q*n), 0), b = bicubic(uTex, q); float v = smoothstep(.2, .7, b.z), born = c.y > 0. ? c.y : uTime, fresh = exp(-(uTime - born)*1.6)*v;
      outColor = vec4(v, uPhase + .08 + born*.024 + .05*c.w, .025 + v*(.5 + .25*c.w), fresh*(.8 + uBass) + .05*v); }`,
    facts: (p) => [`правило: ${p.g[0]}`, 'цвет показывает, когда клетка родилась'],
  });

  // --- Копировальщик Фредкина: сложить соседей по кругу --------------------------------------------------------------------
  const SHAPES = ['сердце', 'звезда', 'шестерёнка', 'рыбка', 'полумесяц'];
  grid({
    id: 'fredkin', name: 'Копировальщик', group: 'life', duration: 50, h: 300,
    params: (s) => ({ uP: [2, 3, 5][s.knob('mod', [0, 0, 1, 2][Math.floor(s.rand() * 4)], ['2', '3', '5'])], uShape: s.knob('uShape', Math.floor(s.rand() * SHAPES.length), SHAPES), uAll: s.knob('uAll', +(s.rand() < 0.5), ['четыре', 'восемь']), n: 0, rate: 0 }),
    tick(p, t) { // задерживаемся там, где сложились копии: на степенях двойки (тройки, пятёрки)
      const big = p.uP === 2 ? 32 : p.uP === 3 ? 27 : 25;
      p.rate = t < 2.5 ? 0 : Math.floor(p.n) % big === 0 && p.n >= 1 ? 0.006 : 0.42; p.n += p.rate;
    },
    init: `uniform float uP, uShape; void main(){ vec2 u = UV*uRes.y/24.; float r = length(u), a = atan(u.x, u.y), v = 0.;
      if (uShape < .5) { vec2 q = vec2(abs(u.x), u.y + .12)*1.45; v = step(q.x*q.x + pow(q.y*1.05 - .75*sqrt(q.x), 2.), .42); } else if (uShape < 1.5) v = step(r, .27 + .2*cos(5.*a)); else if (uShape < 2.5) v = step(r, .4 + .08*sign(cos(8.*a)))*step(.16, r);
      else if (uShape < 3.5) { vec2 q = u + vec2(.1, 0.); v = max(step(length(q*vec2(1., 1.7)), .36), step(abs(u.y), (u.x - .16)*.9)*step(u.x, .48)); v *= step(.05, length(u - vec2(-.28, .05))); } else v = step(r, .45)*step(.4, length(u - vec2(.2, .08)));
      outColor = vec4(v*(1. + mod(floor(r*8.), max(uP - 1., 1.))), 0., 0., 0.); }`,
    step: `uniform float uP, uAll; void main(){ BEGIN float s = at(1,0).x + at(-1,0).x + at(0,1).x + at(0,-1).x; if (uAll > .5) s += at(1,1).x + at(-1,1).x + at(1,-1).x + at(-1,-1).x; c.w = c.x; c.x = mod(s, uP); c.y = max(c.y*.8, step(.5, c.x)); outColor = c; }`,
    look: `uniform float uP; void main(){ vec2 n = vec2(textureSize(uTex, 0)), q = gl_FragCoord.xy/uRes, p = q*n, i = floor(p), f = p - i - .5; vec4 c = texelFetch(uTex, ivec2(i), 0), b = bicubic(uTex, q); float px = n.y/uRes.y, box = smoothstep(.46 + px, .46 - px, max(abs(f.x), abs(f.y))), r = length(UV);
      float hue = uPhase + .1 + .55*(c.x - 1.)/uP + .28*r, on = step(.5, c.x); vec3 o = palette(uPhase + .04)*.02 + palette(uPhase + .3 + .28*r)*(.05*min(b.x, 1.) + .1*b.y*b.y); o = mix(o, bright(hue)*(.72 + .5*uBass) + palette(hue)*.15, on*box); outColor = vec4(o, 1.); }`,
    facts: (p) => [`фигура: ${SHAPES[p.uShape]}`, `считаем по модулю ${p.uP}, шаг ${Math.floor(p.n)}`],
  });

  // --- Ковёр Ракера: среднее по соседям плюс один ------------------------------------------------------------------------------
  grid({
    id: 'rug', name: 'Ковёр из среднего', group: 'life', duration: 50, h: 300, rate: 1, relief: 0.01, warm: 160,
    params: (s) => ({ uAdd: pick(s, [1, 2, 3, 5]), uBands: 1 + s.rand() * 1.5 }),
    init: 'void main(){ outColor = vec4(0); }',
    step: `uniform float uAdd; void main(){ BEGIN if (me.x == 0 || me.y == 0 || me.x == dim.x - 1 || me.y == dim.y - 1) { outColor = vec4(0); return; } // край всегда ноль: оттуда и растёт узор
      float s = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (x != 0 || y != 0) s += at(x,y).x; c.x = mod(floor(s/8.) + uAdd, 256.); float a = c.x/256.*6.2831853; c.yz = mix(c.yz, vec2(cos(a), sin(a)), .25); outColor = c; }`,
    look: `uniform float uBands; void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float a = atan(c.z, c.y)/6.2831853, k = min(length(c.yz)*1.1, 1.), w = .5 + .5*cos(a*6.2831853*3.);
      outColor = vec4(.35*w*k + .3*k, uPhase + a*floor(uBands + .5), (.1 + .6*k*(.45 + .55*w)), .26*pow(w, 6.)*k*(1. + uBass)); }`,
    facts: (p) => [`к среднему прибавляется ${p.uAdd}, после 255 снова 0`, 'случайности здесь нет совсем, узор задают края экрана'],
  });

  // --- Черви: сеть из девяти чисел ------------------------------------------------------------------------------------------------
  grid({
    id: 'worms', name: 'Черви', group: 'life', duration: 48, h: 300, rate: 0.5, warm: 60, relief: 0.02,
    params: (s) => ({ uK: [0.68, -0.9, -0.66], uBend: 0.6 + (s.rand() - 0.5) * 0.03 }),
    init: 'void main(){ seedRandom(); outColor = vec4(rnd(), 0., 0., 0.); }',
    step: `uniform vec3 uK; uniform float uBend; void main(){ BEGIN float x = uK.z*c.x + uK.x*(at(1,1).x + at(-1,1).x + at(1,-1).x + at(-1,-1).x) + uK.y*(at(1,0).x + at(-1,0).x + at(0,1).x + at(0,-1).x);
      float v = clamp(1. - exp2(-uBend*x*x), 0., 1.); if (uNoise > 0.) { seedRandom(); if (rnd() < uNoise) v = rnd(); } c.y = mix(c.y, v, .25); c.z = mix(c.z, .25*(at(2,0).z + at(-2,0).z + at(0,2).z + at(0,-2).z), .9); c.z = mix(c.z, v, .08); c.w = max(c.w*.96, abs(v - c.x)); c.x = v; outColor = c; }`,
    look: `void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float v = smoothstep(.15, .75, c.y); outColor = vec4(v, uPhase + .1 + .9*c.z + .12*v, .04 + .75*v, .14*v*v + .35*c.w*c.w*v*(1. + uBass)); }`,
    facts: () => ['всё поведение задано тремя числами: 0,68, −0,9 и −0,66'],
  });

  // --- Пробки: одни едут вправо, другие вверх ----------------------------------------------------------------------------------------
  // x — машина (1 вправо, 2 вверх), y и z — средняя густота тех и других, w — сколько стоит
  grid({
    id: 'traffic', name: 'Пробки', group: 'life', duration: 50, h: 270, rate: 2, warm: 400, relief: 0.012,
    params: (s) => ({ uFull: 0.3 + s.rand() * 0.075 }),
    init: 'uniform float uFull; void main(){ seedRandom(); float r = rnd(); outColor = vec4(r < uFull*.5 ? 1. : r < uFull ? 2. : 0., 0., 0., 0.); }',
    step: `void main(){ BEGIN bool side = mod(uFrame, 2.) < 1.; float me_ = side ? 1. : 2., back = side ? at(-1,0).x : at(0,-1).x, front = side ? at(1,0).x : at(0,1).x;
      if (c.x == 0. && back == me_) { c.x = me_; c.w = 0.; } else if (c.x == me_) { if (front == 0.) { c.x = 0.; c.w = 0.; } else c.w = min(c.w + .02, 1.); }
      c.y = mix(c.y, float(c.x == 1.), .06); c.z = mix(c.z, float(c.x == 2.), .06); outColor = c; }`,
    look: `void main(){ vec2 q = gl_FragCoord.xy/uRes; vec4 b = bicubic(uTex, q), c = texelFetch(uTex, ivec2(q*vec2(textureSize(uTex, 0))), 0); float a = b.y + b.z, k = b.z/max(a, .001), jam = smoothstep(.2, .9, b.w);
      outColor = vec4(a, mix(uPhase + .08, uPhase + .52, smoothstep(.2, .8, k)), .03 + .75*a*(1. - .25*jam), .5*a*a*(1. - jam)*(.6 + uBass) + .16*jam*a); }`,
    facts: (p) => [`машинами занято ${Math.round(p.uFull * 100)} % клеток`, 'вправо и вверх едут по очереди, как на светофоре'],
  });

  // --- Акулы и рыбы: Ва-Тор ---------------------------------------------------------------------------------------------------------------
  push({ id: 'wator', name: 'Акулы и рыбы', group: 'life', duration: 50 }, {
    blur: [FRAG + 'uniform sampler2D uTex, uNew; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); ivec2 n = ivec2(uRes); vec4 v = vec4(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) v += texelFetch(uNew, (p + ivec2(x,y) + n) % n, 0)/9.; outColor = mix(texelFetch(uTex, p, 0), v, vec4(.12, .12, .02, 1.)); }'],
    look: [FRAG + BICUBIC + NOISE + `uniform sampler2D uTex; void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float f = smoothstep(.04, .6, c.x), s = smoothstep(.02, .3, c.y), sea = noise(vec3(UV*4., uTime*.1));
      outColor = vec4(.5*f + .8*s + .03*sea, mix(uPhase + .06 + .16*f + .1*c.z, uPhase + .55, clamp(s*1.6 - f*.4, 0., 1.)), .05 + .02*sea + .72*f + .4*s, .12*f*f + .34*s*s*(1. + uBass)); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const h = 180, w = Math.round(h * ctx.w / ctx.h), n = w * h, kind = new Uint8Array(n), age = new Uint8Array(n), food = new Uint8Array(n), moved = new Uint8Array(n), a = new Float32Array(n * 4), uNew = ctx.data(w, h, a), f = swap(() => ctx.target(w, h, { linear: true, full: true, repeat: true }));
    const own = [4 + Math.floor(s.rand() * 2), 9 + Math.floor(s.rand() * 4), 4 + Math.floor(s.rand() * 2)], ways = () => ['fish', 'shark', 'hunger'].map((k, i) => s.knob(k, own[i]));
    let [FISH, SHARK, HUNGER] = ways(); const cx = [], order = [0, 0, 0, 0];
    for (let k = 0; k < 7; k++) cx.push([s.rand() * w, s.rand() * h, 12 + s.rand() * 24]);
    for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if (s.rand() < 0.25) { kind[i] = 1; age[i] = s.rand() * FISH; } if (cx.some(([u, v, r]) => Math.hypot(x - u, y - v) < r * 0.3) && s.rand() < 0.4) { kind[i] = 2; age[i] = s.rand() * SHARK; food[i] = HUNGER; } }
    let turn = 1, from = 0, fish = 0, sharks = 0, nf = 0, ns = 0; const STRIDE = 7919, PART = Math.ceil(n / 4); ctx.clear(f.a);
    const live = (i) => {
      const k = kind[i]; if (!k || moved[i] === turn) return;
      const x = i % w, y = i - x; order[0] = y + (x + 1) % w; order[1] = y + (x + w - 1) % w; order[2] = (i + w) % n; order[3] = (i + n - w) % n;
      let to = -1; const r = Math.floor(s.rand() * 4);
      if (k === 2) for (let q = 0; q < 4 && to < 0; q++) if (kind[order[(r + q) & 3]] === 1) to = order[(r + q) & 3]; // сначала охота
      const ate = to >= 0; for (let q = 0; q < 4 && to < 0; q++) if (!kind[order[(r + q) & 3]]) to = order[(r + q) & 3];
      age[i]++; if (k === 2) { if (ate) food[i] = HUNGER; else if (--food[i] === 0) { kind[i] = 0; return; } ns++; } else nf++;
      moved[i] = turn; if (to < 0) return;
      const born = age[i] >= (k === 1 ? FISH : SHARK); kind[to] = k; food[to] = food[i]; age[to] = born ? 0 : age[i]; moved[to] = turn;
      if (born) { age[i] = 0; food[i] = HUNGER; } else kind[i] = 0;
    };
    const part = () => { // четверть моря за раз, в перемешанном порядке
      [FISH, SHARK, HUNGER] = ways();
      for (let j = 0, i = (from * STRIDE) % n; j < PART && from < n; j++, from++) { live(i); i = (i + STRIDE) % n; }
      if (from < n) return; from = 0; turn = turn === 250 ? 1 : turn + 1; fish = nf; sharks = ns; nf = ns = 0; if (turn === 1) moved.fill(0);
      if (!sharks || !fish) for (let k = 0; k < 60; k++) { const i = Math.floor(s.rand() * n); kind[i] = sharks ? 1 : 2; age[i] = 0; food[i] = HUNGER; }
      for (let i = 0, j = 0; i < n; i++, j += 4) { a[j] = +(kind[i] === 1); a[j + 1] = +(kind[i] === 2); a[j + 2] = a[j]; }
    };
    while (!(turn > 1)) part();
    return {
      warm: [160, part], step: part,
      draw(out) { ctx.write(uNew, a); ctx.run('blur', f.b, {}, { uTex: f.a, uNew }); f.flip(); ctx.run('look', out.g, {}, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.02 }, { uG: out.g }); },
      facts: () => [`рыб ${fish.toLocaleString('ru')}, акул ${sharks.toLocaleString('ru')}`, `акула без еды живёт ${HUNGER} хода`.replace(/(5) хода/, '$1 ходов')],
    };
  });
})();
