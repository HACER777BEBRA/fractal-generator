// «Штольня»: десять бойцов, Шелли и Буллы, остаются один на один с дымом и друг с другом. Каждым управляет нейросеть.
// Правила, сеть и обучение — в mine-game.js, веса уровней 2–4 — в mine-data.js, их обучает tools/mine/train.mjs.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, figures, push } = KIT, { N, KINDS, DIRS, AMMO, GAS } = MINE;
  const LEVELS = ['с нуля', 'немного умные', 'уже неплохи', 'отлично играют'], EVERY = 3, FX = 700, TALL = 0.55; // такт игры — раз в 3 шага сцены; сколько частиц и вспышек сразу; высота стен в клетках
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Обратная сторона кривой из FINAL (shaders.js), как в scenes-hero.js: цвет выходит на экран таким, каким задуман.
  // paint — цвет с экрана, tint — он же, слегка окрашенный палитрой показа
  const FILM = `uniform float uTint; vec3 film(vec3 y){ y = clamp(y, 0., .82); vec3 a = 2.51 - 2.43*y, b = .59*y - .03; return (b + sqrt(b*b + .56*a*y))/(2.2*a); }
    vec3 paint(vec3 c){ return film(pow(max(c, 0.), vec3(2.2))); }
    vec3 tint(vec3 c, float k){ vec3 b = bright(uPhase + k); return mix(c, b*dot(c, vec3(.35, .5, .15))/max(dot(b, vec3(.35, .5, .15)), .25), uTint); }`;
  // Карта: тексель на клетку. where — точка карты под пикселем, y растёт вниз
  const WORLD = `uniform sampler2D uMap; uniform vec3 uCam; const float TALL = ${TALL};
    int cell(vec2 p){ ivec2 c = ivec2(floor(p)); return any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, ivec2(${N}))) ? 1 : int(texelFetch(uMap, c, 0).r + .5); }
    bool block(int k){ return k == 1 || k > 3; }
    vec2 where(){ vec2 p = (gl_FragCoord.xy - .5*uRes)/uRes.y; return uCam.xy + vec2(p.x, -p.y)*uCam.z; }`;
  const DIGIT = `const int GLYPH[10] = int[10](${['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71222', '75757', '75717'].map((g) => parseInt(g, 8)).join(', ')});
    float digit(vec2 g, int n){ ivec2 c = ivec2(floor(g)); return c.x < 0 || c.x > 2 || c.y < 0 || c.y > 4 ? 0. : float((GLYPH[n] >> (c.y*3 + 2 - c.x)) & 1); }`; // g: клетки 3 × 5, начало слева внизу
  // Боец за стеной прячет ноги: стена ниже него на экране ближе к зрителю
  const HIDDEN = 'vec2 w = where(); if (block(cell(w + vec2(0., TALL))) && floor(w.y + TALL) >= base) discard;';

  push({ id: 'mine-brawl', name: 'Штольня', group: 'learn', duration: 100, glow: 0.12 }, {
    ground: [FRAG + NOISE + FILM + WORLD + `void main(){ vec2 p = where(); float pix = uCam.z/uRes.y; vec2 up = p + vec2(0., TALL); int here = cell(p), top = cell(up); vec3 c;
      if (block(top)) { vec2 f = fract(up), i = floor(up), e = min(f, 1. - f); float h = hash3(vec3(i, 2.)).x;
        if (top == 1) { float line = smoothstep(.05 + pix, .05, min(e.x, e.y)); vec2 g = abs(fract(f*2.) - .5); c = tint(vec3(.93, .5, .4)*(.93 + .1*h), .0); c = mix(c, c*.8, smoothstep(.44 - pix, .46 + pix, max(g.x, g.y))*.6); c = mix(c, c*.66, line); c *= 1. + .14*smoothstep(.16, .05, f.y)*(1. - line); }
        else if (top == 4) { float r = length(f - .5); c = mix(vec3(.62, .36, .2), vec3(.86, .56, .32), smoothstep(.5, .46, r)); c = mix(c, vec3(.45, .25, .15), smoothstep(.31, .29, r)); c = mix(c, vec3(.7, .43, .25), smoothstep(.26, .24, r)); }
        else { float hp = texelFetch(uMap, ivec2(i), 0).g, rim = step(min(e.x, e.y), .13); c = mix(vec3(.98, .66, .25), vec3(.8, .42, .12), rim); float d = abs(f.x - .5) + abs(f.y - .5); c = mix(c, vec3(.35, .95, .45), smoothstep(.27, .24, d)); c = mix(c, vec3(.85, 1., .8), smoothstep(.12, .08, d)); c *= .6 + .4*hp; } }
      else if (block(here)) { float z = (floor(p.y) + 1. - p.y)/TALL, x = fract(p.x); // передняя грань
        if (here == 1) { c = tint(vec3(.55, .29, .23), .0)*(.75 + .35*z); c *= 1. - .3*step(.94, max(x, 1. - x)) - .22*smoothstep(.1, .0, abs(z - .5)); } else if (here == 4) c = vec3(.6, .35, .2)*(.7 + .4*z)*(.65 + .7*x*(1. - x)*2.); else { c = vec3(.72, .4, .13)*(.7 + .4*z); c *= 1. - .3*step(.87, max(x, 1. - x)); } }
      else if (here == 3) { float n = noise(vec3(p*1.6, uTime*.4)) + .5*noise(vec3(p*3.7, uTime*.7)); vec2 f = fract(p); c = vec3(.12, .55, .88) + .12*n; c = mix(c, vec3(.75, .95, 1.), smoothstep(.03, .0, abs(n - .12))*.7);
        if (cell(p + vec2(0., -1.)) != 3) c = mix(vec3(.45, .3, .24), c, smoothstep(.28, .32, f.y)); }
      else { ivec2 i = ivec2(floor(p)); float n = noise(vec3(p*.7, 3.)), odd = float((i.x + i.y) & 1); c = tint(vec3(.78, .55, .43)*(1. - .055*odd + .06*n), .06); vec3 h = hash3(vec3(i, 7.)); c *= 1. - .14*smoothstep(.09, .05, length(fract(p) - .2 - .6*h.xy))*step(.8, h.z);
        float shade = 0.; for (int k = 1; k < 4; k++) shade += block(cell(p + vec2(-.13, -.1)*float(k))) ? 1. : 0.; c *= 1. - .09*shade; }
      if (min(min(p.x, p.y), min(${N}. - p.x, ${N}. - p.y)) < -TALL) c *= .45;
      outColor = vec4(paint(c), 1.); }`],
    // Круг под ногами. vB: боец, готов ли супер, следит ли камера, ряд в таблице желаний сети
    ring: sprites(`vec2 q = u*2.1; float r = length(q*vec2(1., 1.25)), p = pix*2.1; vec3 own = vB.x < .5 ? vec3(.75, .4, 1.) : vec3(1., .42, .25); vec4 o = vec4(vec3(0.), smoothstep(.6, .35, r)*.45);
      float ring = smoothstep(.05 + p, .05, abs(r - .56)); vec3 c = mix(own, vec3(1., .85, .2)*(1. + .2*sin(uTime*9.)), vB.y); o = mix(o, vec4(paint(c), 1.), ring*(.55 + .45*vB.y));
      if (vB.z > .5) { float a = atan(-q.y, q.x)/6.2831853*${DIRS}., i = floor(a + .5), v = texelFetch(uWish, ivec2((int(i) + ${DIRS}) % ${DIRS}, 0), 0).r, w = abs(a - i); float ray = step(.72, r)*smoothstep(.72 + .85*v + p, .72 + .95*v, r)*smoothstep(.36, .3, w)*smoothstep(.03, .1, v); o = mix(o, vec4(paint(mix(vec3(.3, .75, 1.), vec3(1., 1., .75), v)), 1.), ray*(.45 + .5*v)); }
      outColor = vec4(o.rgb*o.a, o.a);`, '', 'uniform sampler2D uWish; ' + FILM),
    // Боец целиком из формул. vA.z — куда целится, vB: боец (+0,5 — ранен только что), фаза шага, y ног на карте, видимость
    body: sprites(`float base = vB.z; ${HIDDEN} vec2 q = u*1.25 + vec2(0., .82); float px = pix*1.25, bull = step(1., vB.x + .01), hurt = step(.25, fract(vB.x + .01)), step1 = sin(vB.y), step2 = -step1; vec2 to = vec2(cos(vA.z), -sin(vA.z)), aim = to*vec2(1., .72);
      vec3 col = vec3(0.); float al = 0.; q.y -= abs(step1)*.05; float wide = mix(.8, 1.12, bull), back = step(.45, to.y), side = to.x;
      vec3 INK = vec3(.13, .07, .12);
      #define P(d, c) { float D = (d); float A = smoothstep(.045 + px, .045 - px, D); col = mix(col, INK, A); al = max(al, A); col = mix(col, (c), smoothstep(px, -px, D)); }
      vec3 skin = mix(vec3(1., .78, .62), vec3(.93, .66, .48), bull), hair = mix(vec3(.5, .22, .72), vec3(.16, .12, .16), bull), cloth = mix(vec3(.98, .8, .25), vec3(.62, .22, .16), bull), pants = mix(vec3(.25, .42, .78), vec3(.24, .27, .38), bull);
      vec2 hand = vec2(.0, .5) + aim*.3, tip = hand + aim*.62; vec3 steel = vec3(.62, .66, .74), wood = mix(vec3(.75, .42, .2), vec3(.5, .28, .16), bull);
      #define GUN { P(seg(q, hand - aim*.25, hand + aim*.05, .075), wood) P(seg(q, hand + aim*.05, tip, mix(.055, .085, bull)), steel) P(seg(q, hand + aim*.22, hand + aim*.36, .085), wood) P(length(q - hand) - .085, skin) }
      if (back > .5) GUN
      P(seg(q, vec2(-.15*wide, .28), vec2(-.17*wide, .08 + .09*max(step1, 0.)), .1), pants) P(seg(q, vec2(.15*wide, .28), vec2(.17*wide, .08 + .09*max(step2, 0.)), .1), pants)
      if (bull < .5 && back < .5) P(seg(q, vec2(-side*.12, .95), vec2(-side*.24, .55), .2), hair*.85)
      P(box(q - vec2(0., .5), vec2(.2, .17)*vec2(wide, 1.)) - .09, cloth) if (bull > .5 && back < .5) P(box(q - vec2(side*.08, .5), vec2(.07, .16)) - .03, vec3(.95))
      P(seg(q, vec2(-.3*wide, .6), vec2(-.36*wide, .42), .08), skin) P(seg(q, vec2(.3*wide, .6), vec2(.36*wide, .42), .08), skin)
      vec2 h = q - vec2(side*.04, 1.02); P(length(h*vec2(1., 1.06)) - mix(.3, .33, bull), back > .5 ? hair : skin)
      if (back < .5) { vec2 f = h - vec2(side*.13, -.03); for (int k = -1; k < 2; k += 2) { vec2 e = f - vec2(.115*float(k), .03); float white = smoothstep(px, -px, length(e*vec2(1., .8)) - .07); col = mix(col, vec3(1.), white); col = mix(col, INK, smoothstep(px, -px, length(e - vec2(side*.025, -.005)) - .04)); col = mix(col, INK, smoothstep(px, -px, seg(e, vec2(-.07, .09 + .02*float(k)*(bull*2. - 1.)), vec2(.07, .09 - .02*float(k)*(bull*2. - 1.)), .02))); }
        if (bull > .5) { float r = abs(length(f - vec2(0., -.13)) - .05) - .017; col = mix(col, vec3(1., .85, .3), smoothstep(px, -px, r)); col = mix(col, INK, smoothstep(px, -px, seg(f, vec2(-.09, -.23), vec2(.09, -.23), .016))); } else col = mix(col, vec3(.75, .2, .25), smoothstep(px, -px, seg(f, vec2(-.05, -.15), vec2(.06, -.13), .018))); }
      if (bull < .5) { if (back < .5) P(max(length(h) - .345, -(h.y - .1 - .35*abs(h.x + side*.12))), hair) P(max(abs(length(h) - .34) - .035, .13 - h.y), vec3(1., .83, .25)) if (back > .5) P(seg(h, vec2(0., -.05), vec2(0., -.35), .2), hair) }
      else { P(seg(h, vec2(-.2, .24), vec2(.17, .27), .11), hair) P(length(h - vec2(side*.12 + .02, .36)) - .15, hair) }
      if (back < .5) GUN
      col = mix(col, vec3(1., .95, .9), .65*hurt); outColor = vec4(paint(col)*al, al)*vB.w;`, 'turn = 0.;', '').map((x, i) => (i ? x : x.replace('void main', `${FILM}${WORLD} float seg(vec2 p, vec2 a, vec2 b, float r){ vec2 d = b - a; return length(p - a - d*clamp(dot(p - a, d)/max(dot(d, d), 1e-5), 0., 1.)) - r; } float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
      void main`))),
    // Кусты поверх бойцов: рядом с тем, кто внутри, листва прозрачнее, чтобы зрителю было видно засаду
    grass: [FRAG + NOISE + FILM + WORLD + `uniform sampler2D uMen; void main(){ vec2 p = where(), up = p + vec2(0., .3); float pix = uCam.z/uRes.y, wave = .05*sin(uTime*1.6 + floor(p.x*3.)*1.7 + p.y); up.x += wave*.6; float tooth = abs(fract(up.x*3.) - .5)*.36; int a = cell(up - vec2(0., tooth)), b = cell(p);
      if (a != 2 && b != 2) discard; vec3 c; float v = fract(up.y*2. + tooth*1.6), h = hash3(vec3(floor(up*vec2(3., 2.)), 5.)).x; if (a == 2) c = mix(vec3(.93, .55, .08), vec3(1., .8, .22), smoothstep(.75, .1, v))*(.93 + .1*h); else c = vec3(.72, .38, .07);
      float al = 1.; for (int i = 0; i < 10; i++) { vec4 m = texelFetch(uMen, ivec2(i, 0), 0); if (m.w > .5) al = min(al, mix(.27, 1., smoothstep(.7, 1.5, length(p - m.xy + vec2(0., .4))))); }
      outColor = vec4(paint(tint(c, .13))*al, al); }`],
    // Всё мелкое. vB: вид, возраст 0–1, оттенок, свой номер. Вид: 0 дробинка, 1 вспышка, 2 попадание, 3 обломок, 4 кольцо, 5 куб силы, 6 дробинка супера
    bit: sprites(`float t = vB.y, r = length(u); vec3 own = vB.z < .5 ? vec3(.8, .5, 1.) : vB.z < 1.5 ? vec3(1., .55, .25) : vB.z < 2.5 ? vec3(1., .75, .15) : vB.z < 3.5 ? vec3(.45, 1., .5) : vec3(.88, .47, .38); vec3 c = own; float m = 0., k = 1.; int id = int(vB.x + .5);
      if (id == 0 || id == 6) { float d = length(u*vec2(1., 2.2)); k = 1.6; m = smoothstep(1., .3, d); c = mix(own, vec3(1., 1., .85), smoothstep(.75, .35, d)); }
      else if (id == 1) { float w = .08 + .42*max(u.x + .5, 0.)*(1. - .6*max(u.x, 0.)); m = (1. - t)*smoothstep(1., .2, abs(u.y)/w)*smoothstep(-.5, -.35, u.x)*smoothstep(.95, .1, u.x); c = mix(vec3(1., .6, .15), vec3(1., 1., .75), m); k = 1.8; }
      else if (id == 2) { float a = atan(u.y, u.x); m = (1. - t)*smoothstep(.95, .1, r/(.45 + .55*abs(cos(a*2.5 + vB.w*6.)))); c = mix(vec3(1.), own, t); k = 1.5; }
      else if (id == 3) { vec2 e = abs(u); m = smoothstep(.62 + pix, .62, max(e.x, e.y))*(1. - t*t); c = own*(.75 + .35*step(0., u.y)); }
      else if (id == 4) { m = (1. - t)*smoothstep(.16, .0, abs(r - .15 - .75*sqrt(t))); k = 1.5; }
      else { vec2 q = u*1.25; float d = max(abs(q.x)*.87 + abs(q.y)*.5, abs(q.y)) , glow = exp(-r*r*5.)*.45*(1. + .3*sin(uTime*5. + vB.w*6.)); m = smoothstep(.62 + pix, .62, d); c = q.y > abs(q.x)*.58 ? vec3(.75, 1., .7) : q.x < 0. ? vec3(.3, .85, .4) : vec3(.15, .62, .32); c = mix(c, vec3(.05, .3, .15), smoothstep(.54, .57, d)); c = mix(vec3(.4, 1., .5), c, m); m = max(m, glow); }
      outColor = vec4(paint(c)*k*m, m);`, '', FILM),
    // Ядовитый дым наступает от краёв карты
    smoke: [FRAG + NOISE + FILM + WORLD + `uniform float uGas; void main(){ vec2 p = where(); float d = min(min(p.x, p.y), min(${N}. - p.x, ${N}. - p.y)) - uGas; if (uGas <= 0. || d > 1.2) discard; float n = fbm(p*.32 + vec2(uTime*.05, uTime*.03), uTime*.12, 4), n2 = fbm(p*.8 - uTime*.07, uTime*.2 + 9., 3); float a = smoothstep(.35, -1.3, d + n*2.2);
      vec3 c = mix(vec3(.13, .5, .2), vec3(.55, .95, .4), clamp(.45 + n*.9 + n2*.6, 0., 1.)); a *= .72 + .22*n; float edge = exp(-abs(d)*3.); c += vec3(.35, .5, .1)*edge; outColor = vec4(paint(c)*a, a); }`],
    // Полоска над бойцом. vB: здоровье, патроны, боец + 2 × кубы, супер
    bar: sprites(`vec2 q = u; float n = floor(vB.z*.5 + .01), kind = vB.z - n*2.; vec4 o = vec4(0.); vec3 own = kind < .5 ? vec3(.74, .42, 1.) : vec3(1., .4, .28);
      #define BOX(x0, x1, y0, y1) (step(x0, q.x)*step(q.x, x1)*step(y0, q.y)*step(q.y, y1))
      o = mix(o, vec4(.1, .05, .1, 1.), BOX(-.8, .8, -.05, .25)*.9); float x = (q.x + .75)/1.5; o = mix(o, vec4(x < vB.x ? own*(q.y > .12 ? 1.15 : .9) : vec3(.3, .16, .2), 1.), BOX(-.75, .75, .0, .2));
      float a = x*3., f = fract(a); o = mix(o, vec4(.1, .05, .1, 1.), BOX(-.8, .8, -.22, -.05)*.9); o = mix(o, vec4(a < vB.y ? vec3(1., .72, .2) : vec3(.35, .22, .15), 1.), BOX(-.75, .75, -.18, -.07)*step(.04, f)*step(f, .96));
      o = mix(o, vec4(1., .95, .3, 1.), BOX(-.75, -.75 + 1.5*vB.w, -.3, -.24));
      if (n > .5) { int v = int(n); vec2 g = (q - vec2(v > 9 ? -.22 : -.05, .36))/.085; float ink = v > 9 ? max(digit(g, v/10 % 10), digit(g - vec2(4., 0.), v % 10)) : digit(g, v); vec2 e = abs(q - vec2(-.42, .56)); o = mix(o, vec4(.4, 1., .5, 1.), smoothstep(.2, .17, max(e.x*.87 + e.y*.5, e.y))); o = mix(o, vec4(1.), ink); }
      outColor = vec4(paint(o.rgb)*o.a, o.a);`, 'turn = 0.;', FILM + DIGIT),
    // Карта в углу: стены, кусты, дым, бойцы, рамка камеры, под ней — кто ещё жив
    chart: [FRAG + FILM + WORLD + `uniform sampler2D uMen; uniform vec4 uBox; uniform float uGas, uAspect; void main(){ vec2 q = (UV - uBox.xy)/uBox.z; q.y = 1. - q.y; float pix = 1./(uRes.y*uBox.z); if (q.x < -.03 || q.x > 1.03 || q.y < -.03 || q.y > 1.14) discard;
      vec3 c = vec3(.12, .07, .1); float al = .72; vec2 p = q*${N}.;
      if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { int k = cell(p); c = k == 1 ? vec3(.72, .38, .31) : k == 2 ? vec3(.85, .62, .15) : k == 3 ? vec3(.2, .6, .9) : k == 5 ? vec3(.5, 1., .5) : vec3(.33, .22, .2); al = .85; float d = min(min(p.x, p.y), min(${N}. - p.x, ${N}. - p.y)); if (d < uGas) c = mix(c, vec3(.3, .8, .3), .65);
        vec2 e = abs(p - uCam.xy) - .5*uCam.z*vec2(uAspect, 1.); float f = max(e.x, e.y); c = mix(c, vec3(1.), .8*smoothstep(1.5*pix*${N}., 0., abs(f))); }
      for (int i = 0; i < 10; i++) { vec4 m = texelFetch(uMen, ivec2(i, 0), 0); vec3 own = fract(m.z) < .25 ? vec3(.8, .5, 1.) : vec3(1., .45, .3); bool live = m.z < 5.; float d = length(q*${N}. - m.xy); if (live) { c = mix(c, vec3(.05), smoothstep(2.1, 1.7, d)); c = mix(c, own, smoothstep(1.5, 1.2, d)); }
        d = length((q - vec2(.05 + .1*float(i), 1.075))*${N}.); c = mix(c, live ? own : vec3(.28, .2, .25), smoothstep(1.9, 1.6, d)); }
      outColor = vec4(paint(c)*al, al); }`],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, level = (key) => clamp(Math.round(s.knob(key, 4)) - 1, 0, 3), levels = [level('shelly'), level('bull')];
    // Отдельные ряды случайных чисел: другой уровень бойцов не меняет, кто где появится
    const own = () => MINE.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forGame = own();
    const minds = levels.map((l, k) => { const w = MINE.newborn(forNet); return l ? Float64Array.from(MINE_LEVELS[k][l - 1]) : w; });
    const bulls = Math.round(s.knob('bulls', 5)), kinds = Array.from({ length: 10 }, (_, i) => (i < bulls ? 1 : 0)), rules = { gas: s.knob('gas', 1) };
    const W = MINE.match({ rand: forGame, kinds, brain: (p) => minds[p.kind], rules });
    const cells = new Float32Array(N * N * 4), map = ctx.data(N, N, cells), menList = new Float32Array(40), men = ctx.data(10, 1, menList), wishList = new Float32Array(DIRS * 4), wishes = ctx.data(DIRS, 1, wishList);
    const rings = figures(ctx, 10), bodies = figures(ctx, 10), bars = figures(ctx, 10), under = figures(ctx, FX), over = figures(ctx, FX), stride = new Float32Array(10), score = [0, 0];
    let step = 0, star = W.players[0], hold = null, since = 0, round = 1, told = false;
    const wide = () => s.knob('cam', 0) > 0.5, near = asp < 1 ? 15 / Math.max(asp, 0.5) : 17, cam = { x: star.x, y: star.y, v: near };

    // Режиссёр: держит в кадре того, у кого бой, но не прыгает чаще раза в четыре секунды
    function heat(p) { let v = Math.max(0, 3 - p.calm) + p.cubes * 0.12 + (p.super >= 1 ? 0.4 : 0); for (const q of W.players) if (q !== p && !q.dead) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 9) v += 1.6 - d / 9; } return v; }
    function direct(k = 0.045) {
      const alive = W.players.filter((p) => !p.dead);
      if (hold && hold.dead) hold = null;
      if (W.winner) star = W.winner; else if (hold) star = hold;
      else if (alive.length && ((star.dead && step - since > 50) || (!star.dead && step - since > 240))) { let best = star.dead ? null : star, top = star.dead ? -1 : heat(star) + 1.2; for (const p of alive) { const v = heat(p); if (v > top) { top = v; best = p; } } if (best !== star) since = step; star = best; }
      const v = wide() ? (N + 1.5) / Math.min(1, asp) : W.winner ? near * 0.7 : near, hx = v * asp / 2, hy = v / 2;
      const edge = (c, h) => (h * 2 > N + 2 ? N / 2 : clamp(c, h - 1, N + 1 - h)), x = edge(star.x, hx), y = edge(star.y - 0.4, hy);
      cam.v += (v - cam.v) * k; cam.x += (x - cam.x) * k; cam.y += (y - cam.y) * k;
    }
    direct(1);
    return {
      // Щелчок по бойцу — следить за ним, ещё раз — снова за всеми; по земле — подбросить куб силы
      tap(x, y) {
        const X = cam.x + x * cam.v, Y = cam.y - y * cam.v; let best = null, top = Math.max(1.3, cam.v * 0.03);
        for (const p of W.players) { const d = Math.hypot(p.x - X, p.y - 0.6 - Y); if (!p.dead && d < top) { top = d; best = p; } }
        if (best) { hold = hold === best ? null : best; star = best; since = step; } else if (W.over <= 0) W.gift(X, Y);
      },
      step() {
        if (++step % EVERY === 0) { W.step(); if (W.round !== round) { round = W.round; told = false; star = W.players[0]; hold = null; since = step; direct(1); } if (W.winner && !told) { told = true; score[W.winner.kind]++; } }
        for (const p of W.players) if (!p.dead && Math.hypot(p.x - p.px, p.y - p.py) > 0.02) stride[p.id] += 0.24; else stride[p.id] = Math.round(stride[p.id] / Math.PI) * Math.PI;
        direct(); if (star.wishes) for (let d = 0; d < DIRS; d++) wishList[d * 4] += (star.wishes[d] - wishList[d * 4]) * 0.12; // без сглаживания лучи дрожат
      },
      draw(out) {
        const part = (step % EVERY) / EVERY, now = W.tick + part, mix = (a, b) => a + (b - a) * part, X = (x) => (x - cam.x) / cam.v, Y = (y) => -(y - cam.y) / cam.v, S = 1 / cam.v, uCam = [cam.x, cam.y, cam.v];
        for (let i = 0; i < N * N; i++) { cells[i * 4] = W.cell[i]; cells[i * 4 + 1] = W.box[i] / 6000; } ctx.write(map, cells);
        let a = 0, b = 0, n = 0; const low = (x, y, turn, size, ...v) => { if (a < FX) under.put(a++, X(x), Y(y), turn, size * S, ...v); }, high = (x, y, turn, size, ...v) => { if (b < FX) over.put(b++, X(x), Y(y), turn, size * S, ...v); };
        const live = W.players.filter((p) => !p.dead).sort((p, q) => p.y - q.y); // нижние ближе к зрителю
        menList.fill(0); W.players.forEach((p) => menList.set([mix(p.px, p.x), mix(p.py, p.y), p.kind * 0.5 + (p.dead ? 8 : 0), !p.dead && W.inBush(p) ? 1 : 0], p.id * 4)); ctx.write(men, menList);
        const gaze = s.knob('gaze', 1) > 0.5; ctx.write(wishes, wishList);
        for (const p of live) {
          const x = mix(p.px, p.x), y = mix(p.py, p.y), turn = p.pa + Math.atan2(Math.sin(p.a - p.pa), Math.cos(p.a - p.pa)) * part, hurt = W.tick - p.hurtAt < 3 ? 0.5 : 0;
          rings.put(n, X(x), Y(y), 0, 2.1 * S, p.kind, p.super >= 1 ? 1 : 0, p === star && gaze && !wide() ? 1 : 0, 0); bodies.put(n, X(x), Y(y - 0.82), turn, 1.25 * S, p.kind + hurt, stride[p.id], y, 1);
          bars.put(n, X(x), Y(y - 1.95), 0, Math.max(0.95, cam.v * 0.022) * S, Math.max(0, p.hp / p.max), p.ammo, p.kind + 2 * p.cubes, Math.min(1, p.super)); n++;
          if (p.dash > 0) for (let i = 1; i < 5; i++) low(x - Math.cos(p.da) * i * 0.35, y - Math.sin(p.da) * i * 0.35, 0, 0.45, 4, i * 0.18, 1, 0);
        }
        for (const q of W.cubes) { const t = Math.min(1, (now - q.tick) / 8); low(q.fx + (q.x - q.fx) * t, q.fy + (q.y - q.fy) * t - Math.sin(t * Math.PI) * 0.8 - 0.25 - 0.06 * Math.sin(s.age * 3 + q.x * 5), 0, 0.42, 5, 0, 3, q.x % 1); }
        for (const f of W.fx) {
          const t = (now - f.tick) / 20, id = (f.x * 7.7 + f.y * 3.3 + f.tick * 0.37) % 1; if (t < 0 || t >= 1) continue;
          if (f.kind === 'flash' || f.kind === 'boom') { const k = f.kind === 'boom' ? 2 : 1; if (t * 4 < 1) high(f.x + Math.cos(f.a) * 0.4, f.y - 0.5 + Math.sin(f.a) * 0.3, -f.a, 0.75 * k, 1, t * 4, f.hue, id); if (k > 1) high(f.x, f.y - 0.3, 0, 2.2, 4, t, 2, id); }
          else if (f.kind === 'hit' || f.kind === 'spark' || f.kind === 'chip') { if (t * 3 < 1) high(f.x, f.y - 0.45, 0, f.kind === 'hit' ? 0.5 : 0.28, 2, t * 3, f.kind === 'spark' ? 4 : 2, id); }
          else if (f.kind === 'gain') high(f.x, f.y - 0.5, 0, 1.2, 4, t, 3, id);
          else { const many = f.kind === 'death' ? 16 : 7, hue = f.kind === 'death' ? f.hue : f.hue === 1 ? 2 : f.hue === 2 ? 2 : 4; for (let i = 0; i < many; i++) { const g = i / many * 6.283 + id * 6, v = 0.7 + ((i * 0.618 + id) % 1) * 1.2; high(f.x + Math.cos(g) * v * t, f.y - 0.3 + Math.sin(g) * v * t - Math.sin(t * 3.1) * 0.7, g + t * 5, 0.17, 3, t, hue, id); } if (f.kind === 'death') high(f.x, f.y - 0.4, 0, 2.4, 4, t, f.hue, id); }
        }
        for (const q of W.shots) high(mix(q.px, q.x), mix(q.py, q.y) - 0.45, Math.atan2(-q.dy, q.dx), q.big ? 0.42 : 0.3, q.big ? 6 : 0, 0, q.by.kind, 0);

        ctx.run('ground', out.color, { uCam }, { uMap: map });
        const quads = (name, list, count, textures = {}) => { if (count) ctx.run(name, out.color, { uCam }, { uState: list.send(), ...textures }, { blend: 'over', tris: count * 6 }); };
        quads('ring', rings, n, { uWish: wishes }); quads('bit', under, a); quads('body', bodies, n, { uMap: map });
        ctx.run('grass', out.color, { uCam }, { uMap: map, uMen: men }, { blend: 'over' });
        quads('bit', over, b);
        if (W.gas > 0) ctx.run('smoke', out.color, { uCam, uGas: W.gas }, { uMap: map }, { blend: 'over' });
        quads('bar', bars, n);
        if (!wide()) { const size = asp < 1 ? 0.2 : 0.24; ctx.run('chart', out.color, { uCam, uGas: W.gas, uAspect: asp, uBox: [asp / 2 - size - 0.03, 0.47 - size, size, 0] }, { uMap: map, uMen: men }, { blend: 'over' }); }
      },
      facts: () => {
        const left = [0, 1].map((k) => W.players.filter((p) => !p.dead && p.kind === k).length), secs = Math.ceil(GAS.start - W.clock);
        return [`Живы: ${left[0]} Шелли и ${left[1]} ${left[1] === 1 ? 'Булл' : left[1] > 1 && left[1] < 5 ? 'Булла' : 'Буллов'}`, W.winner ? `Победитель матча — ${KINDS[W.winner.kind].name}` : `В кадре ${KINDS[star.kind].name}: кубов силы ${star.cubes}, побед над соперниками ${star.kills}, супер ${star.super >= 1 ? 'готов' : `${Math.round(star.super * 100)} %`}`,
          secs > 0 ? `Дым пойдёт через ${secs} с` : `Дым прошёл клеток: ${Math.min(30, Math.floor(W.gas))} из 30`, `Матч ${W.round}, счёт побед: Шелли ${score[0]}, Буллы ${score[1]}`, `Обученность: Шелли — ${LEVELS[levels[0]]}, Буллы — ${LEVELS[levels[1]]}`];
      },
    };
  });
})();
