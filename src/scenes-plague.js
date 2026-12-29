// «Нейровирус»: сеть придумывает вирус признак за признаком, а люди закрывают границы и ищут лекарство.
// Правила и сеть — в plague-game.js, веса — в plague-data.js. Вирус на рисунке — тот же, что в партии:
// каждый признак выращивает на нём свои отростки, а сила признака задаёт их длину.
(function () {
  'use strict';
  const { FRAG, NOISE, figures, strokes, sprites, push } = KIT, P = PLAGUE, { PLACES, DOTS, TRAITS, T, N } = P;
  const DAYS = 6, REST = 210, HOLD = 90, HELD = 3; // дней в секунду; шагов между партиями; дней карантина; карантинов сразу
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // ---------- Значки признаков: контуры в квадрате от −0,5 до 0,5, y вниз. Дырка — круг, обойдённый в обратную сторону ----------
  const f = (v) => +v.toFixed(3), dot = (x, y, r, back) => `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 ${back ? 0 : 1} ${f(2 * r)} 0a${r} ${r} 0 1 ${back ? 0 : 1} ${f(-2 * r)} 0z`;
  const bar = (x, y, u, v, r) => { const l = Math.hypot(u - x, v - y), a = (v - y) / l * r, b = (u - x) / l * r; return `M${f(x + a)} ${f(y - b)}A${r} ${r} 0 0 0 ${f(x - a)} ${f(y + b)}L${f(u - a)} ${f(v + b)}A${r} ${r} 0 0 0 ${f(u + a)} ${f(v - b)}z`; };
  const drop = (x, y, r) => `M${f(x)} ${f(y - 2 * r)}C${f(x + 0.4 * r)} ${f(y - r)} ${f(x + r)} ${f(y - 0.5 * r)} ${f(x + r)} ${f(y + 0.1 * r)}A${r} ${r} 0 0 1 ${f(x - r)} ${f(y + 0.1 * r)}C${f(x - r)} ${f(y - 0.5 * r)} ${f(x - 0.4 * r)} ${f(y - r)} ${f(x)} ${f(y - 2 * r)}z`;
  const ray = (n, a, b, r, turn = 0) => Array.from({ length: n }, (_, i) => { const q = i / n * 6.2831853 + turn, c = Math.cos(q), s = Math.sin(q); return bar(c * a, s * a, c * b, s * b, r); }).join('');
  const helix = (w) => { let d = ''; const at = (k, m) => [m * Math.sin(k * 0.9) * w, -0.4 + k * 0.1]; for (const m of [-1, 1]) for (let k = 0; k < 8; k++) d += bar(...at(k, m), ...at(k + 1, m), 0.04); for (const k of [1, 2, 5, 6]) d += bar(...at(k, -1), ...at(k, 1), 0.022); return d; };
  const ICONS = {
    air: bar(-0.4, -0.2, 0.2, -0.2, 0.05) + bar(0.2, -0.2, 0.3, -0.32, 0.05) + bar(-0.3, 0, 0.4, 0, 0.05) + bar(-0.4, 0.2, 0.15, 0.2, 0.05) + bar(0.15, 0.2, 0.25, 0.32, 0.05),
    air2: [[-0.28, -0.2, 0.09], [0.05, -0.32, 0.06], [0.28, -0.14, 0.1], [0, 0, 0.13], [-0.34, 0.12, 0.05], [0.32, 0.18, 0.06], [-0.15, 0.3, 0.09], [0.14, 0.34, 0.05]].map((q) => dot(...q)).join(''),
    water: drop(0, 0.13, 0.27), water2: drop(-0.12, 0.17, 0.22) + dot(0.24, 0.22, 0.08) + dot(0.3, -0.02, 0.06) + dot(0.18, -0.24, 0.09),
    touch: bar(-0.02, 0.12, 0.02, 0.26, 0.17) + bar(-0.15, 0.1, -0.2, -0.24, 0.05) + bar(-0.05, 0.05, -0.06, -0.36, 0.05) + bar(0.05, 0.05, 0.08, -0.34, 0.05) + bar(0.13, 0.1, 0.21, -0.22, 0.05) + bar(0.1, 0.24, 0.34, 0.03, 0.055),
    bugs: bar(0, -0.08, 0, 0.34, 0.06) + dot(0, -0.18, 0.1) + bar(0, -0.2, 0, -0.44, 0.02) + bar(-0.06, -0.04, -0.33, 0.14, 0.075) + bar(0.06, -0.04, 0.33, 0.14, 0.075) + bar(-0.05, -0.1, -0.36, -0.28, 0.02) + bar(0.05, -0.1, 0.36, -0.28, 0.02) + bar(-0.04, 0.1, -0.26, 0.4, 0.02) + bar(0.04, 0.1, 0.26, 0.4, 0.02),
    birds: 'M-0.46 -0.16C-0.28 -0.3 -0.1 -0.2 0 0.04C0.1 -0.2 0.28 -0.3 0.46 -0.16C0.3 -0.14 0.16 0 0.08 0.2L0 0.32L-0.08 0.2C-0.16 0 -0.3 -0.14 -0.46 -0.16z',
    cough: dot(-0.18, 0, 0.24) + bar(0.14, 0, 0.4, 0, 0.04) + bar(0.12, -0.13, 0.34, -0.24, 0.04) + bar(0.12, 0.13, 0.34, 0.24, 0.04),
    sneeze: dot(-0.26, 0, 0.18) + [[0.02, 0, 0.05], [0.08, -0.16, 0.05], [0.08, 0.16, 0.05], [0.22, -0.07, 0.06], [0.22, 0.08, 0.05], [0.26, -0.28, 0.06], [0.26, 0.28, 0.06], [0.4, 0, 0.06], [0.42, -0.17, 0.05], [0.42, 0.17, 0.05]].map((q) => dot(...q)).join(''),
    rash: dot(0, 0, 0.42) + dot(0, 0, 0.34, true) + dot(-0.12, -0.13, 0.08) + dot(0.14, -0.08, 0.06) + dot(0.05, 0.14, 0.09) + dot(-0.17, 0.12, 0.05),
    sleep: 'M-0.45 0Q0 -0.5 0.45 0Q0 0.5 -0.45 0z' + dot(0, 0, 0.18, true) + dot(0, 0, 0.09),
    fever: bar(0, -0.34, 0, 0.15, 0.08) + dot(0, 0.25, 0.17) + bar(0.17, -0.3, 0.28, -0.3, 0.025) + bar(0.17, -0.16, 0.28, -0.16, 0.025) + bar(0.17, -0.02, 0.28, -0.02, 0.025),
    lungs: bar(0, -0.42, 0, -0.12, 0.04) + 'M-0.07 -0.16C-0.2 -0.34 -0.42 0.02 -0.42 0.3C-0.4 0.42 -0.12 0.36 -0.07 0.22zM0.07 -0.16C0.2 -0.34 0.42 0.02 0.42 0.3C0.4 0.42 0.12 0.36 0.07 0.22z',
    organs: 'M-0.03 0.4C-0.6 0.02 -0.44 -0.38 -0.2 -0.36C-0.1 -0.35 -0.05 -0.3 -0.02 -0.22L-0.1 -0.06L0 0.06L-0.08 0.2zM0.04 0.38C0.6 0.02 0.44 -0.38 0.2 -0.36C0.12 -0.35 0.08 -0.32 0.05 -0.24L-0.02 -0.07L0.08 0.06L0 0.22z',
    cold: ray(6, 0, 0.42, 0.035) + Array.from({ length: 6 }, (_, i) => { const a = i * 1.0471976, p = (r, q) => [Math.cos(a + q) * r, Math.sin(a + q) * r]; return bar(...p(0.24, 0), ...p(0.36, 0.38), 0.025) + bar(...p(0.24, 0), ...p(0.36, -0.38), 0.025); }).join(''),
    heat: dot(0, 0, 0.2) + ray(8, 0.3, 0.42, 0.04),
    drug: 'M-0.4 0.12L-0.12 -0.16L0.13 0.09L-0.15 0.37A0.177 0.177 0 0 1 -0.4 0.12zM-0.06 -0.22L0.12 -0.4A0.177 0.177 0 0 1 0.37 -0.15L0.19 0.03z',
    shuffle: helix(0.2), shuffle2: helix(0.2) + dot(-0.36, 0, 0.05) + dot(0.36, 0, 0.05) + dot(-0.36, -0.28, 0.05) + dot(0.36, -0.28, 0.05) + dot(-0.36, 0.28, 0.05) + dot(0.36, 0.28, 0.05),
  };
  window.PLAGUE_VIEW = { icons: ICONS }; // те же значки в справке plague-guide.js
  // Картинки значков рисует браузер один раз, как буквы в kit.js
  const CELL = 96; let sheet = null;
  function icons() {
    if (sheet) return sheet;
    const c = Object.assign(document.createElement('canvas'), { width: CELL * T, height: CELL }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff';
    TRAITS.forEach((t, i) => { g.setTransform(CELL * 0.92, 0, 0, CELL * 0.92, (i + 0.5) * CELL, CELL / 2); g.fill(new Path2D(ICONS[t.key])); });
    const d = g.getImageData(0, 0, c.width, CELL).data, a = new Float32Array(d.length); for (let i = 0; i < d.length; i += 4) a[i] = d[i + 3] / 255;
    return (sheet = a);
  }

  // Отростки признака: сколько, длина, толщина, головка, форма (0 — шарик, 1 — чаша, 2 — три лепестка, 3 — жгутик без головки), цвет
  const ORGANS = [
    [16, 0.26, 0.016, 0.05, 0, 0.06], [22, 0.38, 0.011, 0.034, 0, 0.12], [12, 0.2, 0.03, 0.07, 1, 0.5], [14, 0.32, 0.024, 0.06, 1, 0.56], [12, 0.24, 0.034, 0.08, 2, 0.2], [9, 0.62, 0.012, 0, 3, 0.3], [8, 0.48, 0.02, 0.06, 2, 0.4],
    [14, 0.14, 0.03, 0.05, 0, 0.9], [14, 0.22, 0.024, 0.055, 2, 0.95], [26, 0.05, 0.05, 0.06, 0, 0.02], [9, 0.42, 0.014, 0.05, 1, 0.7], [12, 0.3, 0.03, 0.075, 0, 0], [14, 0.4, 0.034, 0.085, 2, 0.98], [16, 0.52, 0.036, 0.1, 1, 0.94],
    [18, 0.1, 0.05, 0.075, 0, 0.62], [18, 0.12, 0.05, 0.07, 1, 0.16], [16, 0.16, 0.05, 0.085, 2, 0.8], [8, 0.7, 0.015, 0, 3, 0.75], [10, 0.85, 0.013, 0, 3, 0.85],
  ];
  const SPOTS = 288; // мест на поверхности: хватает на все признаки сразу

  // Больное горячее, лечебное холодное в любой палитре: иначе не понять, что происходит
  const COLORS = `vec3 ill(){ return mix(bright(uPhase + .1), vec3(1., .1, .07), .65); } vec3 heal(){ return mix(bright(uPhase + .6), vec3(.12, .72, 1.), .65); }
vec3 land(){ vec3 c = palette(uPhase + .35); return mix(vec3(dot(c, vec3(.3, .6, .1))), c, .7)*.2 + .075; }
`;
  const tint = ([a, b]) => [a.replace('void main', COLORS + 'void main'), b];

  push({ id: 'neurovirus', name: 'Нейровирус', group: 'learn', duration: 80, glow: 0.4 }, {
    // Океан: глубина и едва заметная сетка широт. Возле вируса темнее, чтобы отростки читались
    back: [FRAG + NOISE + COLORS + `uniform vec3 uBug; uniform float uIll; void main(){ float n = fbm(UV*2.2 + uSeed, uTime*.01, 4); vec3 c = palette(uPhase + .55 + .1*n)*(.028 + .022*n)*(1.2 - dot(UV, UV)*.5);
      float r = length(UV - uBug.xy)/uBug.z; c += ill()*(.05 + .05*uIll)*exp(-r*r*.7); outColor = vec4(max(c, 0.), 1.); }`],
    // Точка суши. vB: болезнь, смерть, лечение; дробь w — закрытая граница, целая часть — карантин зрителя
    dot: tint(sprites(`float r = length(u), m = smoothstep(.8 + pix, .8 - pix, r), shut = fract(vB.w)*1.02, hold = floor(vB.w); vec3 c = mix(land(), heal()*.5, vB.z); c = mix(c, ill()*(.75 + .35*uBass), vB.x);
      c = mix(c, vec3(.035, .03, .035) + ill()*.05, vB.y); float rim = smoothstep(.42 - pix, .42 + pix, r); c = mix(c, heal()*.45, rim*shut*.5*(1. - vB.y)); c = mix(c, heal(), hold*rim*(.7 + .3*sin(uTime*3.))); outColor = vec4(c*m, m);`)),
    // Дороги. vA.w — цвет: 0 обычная, 1 — едет больной; vB.w — яркость
    way: tint(strokes('vec3 c = mix(bright(uPhase + .35)*.5 + .1, ill(), vA.w); float a = cover*vB.w*way*way; outColor = vec4(c*a, a);')),
    // Самолёт, корабль и пешеход. vB: вид, болен ли, яркость
    ride: tint(sprites(`float d; vec2 q = vec2(u.x, abs(u.y)); if (vB.x < .5) d = length(u) - .4; else if (vB.x < 1.5) { d = max(q.y - .13, abs(u.x) - .85); d = min(d, max(abs(u.x + .75*q.y - .12) - .2, q.y - .85)); d = min(d, max(abs(u.x + .7*q.y + .62) - .12, q.y - .4)); }
      else d = max(q.y - .32*smoothstep(1., .2, u.x), abs(u.x) - .85); float m = smoothstep(pix, -pix, d)*vB.z; vec3 c = mix(vec3(.8) , ill()*1.5, vB.y); outColor = vec4(c*m, m);`)),
    // Тело вируса: шар с буграми. vB: поворот, злость, рост
    body: tint(sprites(`float r = length(u)*1.12; if (r > 1.1) discard; float m = smoothstep(1. + pix, 1. - pix, r); float z = sqrt(max(1. - r*r, 0.)); vec3 n = vec3(u*1.12, z), q = n; q.xz = rot(-vB.x)*q.xz;
      float e = .02, a = noise(q*3.2 + vB.w) + .5*noise(q*7. + vB.w); vec3 g = vec3(noise((q + vec3(e,0,0))*3.2 + vB.w), noise((q + vec3(0,e,0))*3.2 + vB.w), noise((q + vec3(0,0,e))*3.2 + vB.w)) - noise(q*3.2 + vB.w); g.xz = rot(vB.x)*g.xz;
      vec3 k = normalize(n - g/e*.12), L = normalize(vec3(-.5, .7, .6)); float l = max(dot(k, L), 0.), rim = pow(1. - z, 2.5); vec3 c = mix(palette(uPhase + .75 + a*.12), ill(), .35 + .4*vB.y)*(.1 + .55*l + .12*a);
      c += ill()*rim*(.35 + .4*uBass) + pow(max(dot(k, normalize(L + vec3(0,0,1))), 0.), 30.)*.35; outColor = vec4(max(c, 0.)*m, m);`)),
    // Ножка и головка отростка. Цвет — hue, свет — чем ближе к зрителю, тем ярче
    stem: strokes('float l = sqrt(max(1. - dist*dist/(r*r), 0.)); vec3 c = palette(uPhase + vA.w)*.6 + bright(uPhase + vA.w)*.3; outColor = vec4(c*(.25 + .75*l)*vB.w*(.5 + .5*way)*cover, cover);'),
    head: sprites(`float a = atan(u.y, u.x), r = length(u), e = vB.x > 1.5 ? .62 + .25*cos(a*3.) : .85; float m = smoothstep(e + pix, e - pix, r); vec2 q = u/e; float l = max(dot(vec3(q, sqrt(max(1. - dot(q, q), 0.))), normalize(vec3(-.5, .7, .7))), 0.);
      vec3 c = (palette(uPhase + vB.y)*.5 + bright(uPhase + vB.y)*.5)*(.2 + .8*l); if (vB.x > .5 && vB.x < 1.5) c *= .35 + .65*smoothstep(.3, .55, r); outColor = vec4(c*vB.z*m, m);`),
    // Кольцо лекарства: замыкается вокруг вируса. vB.x — готовность
    ring: tint(sprites(`float r = length(u), a = fract(atan(u.x, u.y)/6.2831853), w = 1.6*pix + .008; float line = smoothstep(w + pix, w, abs(r - .95)), on = step(a, vB.x); vec3 c = mix(vec3(.12), heal()*1.2, on); float k = line*mix(.35, 1., on); outColor = vec4(c*k, k);`)),
    // Клетка признака: значок в шестиугольнике. vB: номер, есть ли, желание, сколько накоплено
    cell: tint(sprites(`vec2 q = abs(u); float d = max(q.x*.866 + q.y*.5, q.y) - .84; float m = smoothstep(pix, -pix, d), rim = m*smoothstep(-.09 - pix, -.09, d);
      vec2 at = vec2(u.x, -u.y)/1.2 + .5; float ink = 0.; if (all(greaterThan(at, vec2(.01))) && all(lessThan(at, vec2(.99)))) { float s = pix*.85*${CELL}.; for (int k = 0; k < 9; k++) { vec2 p = at*${CELL}. + (vec2(k % 3, k/3) - 1.)*s/2. - .5; p = clamp(p, 0., ${CELL - 1.001}); ivec2 i = ivec2(p); vec2 f = p - vec2(i); ivec2 o = ivec2(int(vB.x)*${CELL}, 0) + i;
        ink += mix(mix(texelFetch(uFont, o, 0).r, texelFetch(uFont, o + ivec2(1,0), 0).r, f.x), mix(texelFetch(uFont, o + ivec2(0,1), 0).r, texelFetch(uFont, o + ivec2(1,1), 0).r, f.x), f.y)/9.; } }
      float full = step((u.y/.84 + 1.)*.5, vB.w); vec3 base = mix(vec3(.035), ill()*.3, max(vB.y, full*.75)); vec3 c = base + rim*mix(vec3(.05) + ill()*.9*vB.z, ill()*.55, vB.y); c = mix(c, mix(vec3(.2 + .5*vB.z), vec3(.82), vB.y), ink); outColor = vec4(c*m, m)*.95;`, '', 'uniform sampler2D uFont;\n')),
    // Полоса мира: здоровые, больные, вылеченные, погибшие. vA.w — цвет
    bar: tint(strokes('vec3 c = vA.w < .5 ? land()*1.6 : vA.w < 1.5 ? ill() : vA.w < 2.5 ? heal()*.8 : vec3(.05); outColor = vec4(c*cover, cover);')),
  }, (ctx, s) => {
    const own = () => P.random(Math.floor(s.rand() * 2 ** 32)), forGame = own(), forNet = own(), forLook = own(), asp = ctx.w / ctx.h, tall = asp < 1.15;
    const level = Math.round(s.knob('level', 4)), human = () => s.knob('human', 1), swift = () => s.knob('swift', 1); human(); swift();
    const net = level === 1 ? P.newborn(forNet) : Float64Array.from(PLAGUE_LEVELS[level - 2]);

    // Карта и расстановка. На узком экране вирус под картой, на широком — в пустом углу Тихого океана
    const wide = Math.min(asp * 0.97, 1.78), z = wide / 360, high = z * 1.2, top = tall ? 0.45 : 0.475, X = (lon) => lon * z, Y = (lat) => top - (81 - lat) * high, foot = Y(-55);
    const per = tall ? 7 : T + 1, size = Math.min(wide / per / 2, 0.046), bugR = tall ? Math.min(asp * 0.19, (foot + 0.5 - size * 8) * 0.2) : Math.min(0.088, wide * 0.052), bug = tall ? [0, (foot - 0.5 + size * 8) / 2] : [X(-134), Y(-24)], strip = tall ? foot - 0.02 : foot - 0.012;
    const spotOf = (t) => { const g = TRAITS[t].group, first = TRAITS.findIndex((q) => q.group === g), many = TRAITS.filter((q) => q.group === g).length; return tall ? [(t - first - (many - 1) / 2) * size * 2, -0.485 + size * (5.6 - g * 2.1)] : [(t - (T - 1) / 2 + (g - 1) * 0.5) * size * 2, (strip - 0.5) / 2]; };
    const cells = TRAITS.map((_, t) => spotOf(t));

    // Порядок, в котором точки страны заболевают: от середины вспышки к краям, с рваной границей
    const rank = new Float32Array(DOTS.length), groups = PLACES.map(() => []); DOTS.forEach((d, i) => groups[d.place].push(i));
    for (const g of groups) { const c = DOTS[g[Math.floor(forLook() * g.length)]], far = g.map((i) => [Math.hypot((DOTS[i].lon - c.lon) * 0.8, DOTS[i].lat - c.lat) * (0.75 + 0.5 * forLook()), i]).sort((a, b) => a[0] - b[0]); far.forEach(([, i], k) => { rank[i] = (k + 0.5) / g.length; }); }
    const spots = Array.from({ length: SPOTS }, (_, i) => { const y = 1 - 2 * (i + 0.5) / SPOTS, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return [r * Math.cos(a), y, r * Math.sin(a)]; }); for (let i = SPOTS - 1; i > 0; i--) { const j = Math.floor(forLook() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }

    const land = figures(ctx, DOTS.length), ways = figures(ctx, 1024), rides = figures(ctx, 256), one = figures(ctx, 1), halo = figures(ctx, 1), stems = [figures(ctx, 1536), figures(ctx, 1536)], heads = [figures(ctx, SPOTS), figures(ctx, SPOTS)], tiles = figures(ctx, T), strips = figures(ctx, 4), font = ctx.data(CELL * T, CELL, icons());
    const seen = { ever: new Float32Array(N), d: new Float32Array(N), r: new Float32Array(N), shut: new Float32Array(N) }, grown = new Float32Array(T), lit = new Float32Array(T), wins = [0, 0], flights = [], share = [1, 0, 0, 0];
    let G, debt = 0, rest = 0, spin = 0, look = 0, cure = 0, held = [];
    const begin = () => { G = P.game({ rand: P.random(Math.floor(forGame() * 2 ** 32)), w: net }); G.base = G.human; look = forLook() * 50; debt = 0; held = []; };
    begin();
    const kinds = P.WAYS.filter((w) => w[3] === 1);

    // Место на дуге от a к b. Через Тихий океан короче уйти за край карты и выйти с другого
    function arc(a, b, k, bend) {
      const A = PLACES[a], B = PLACES[b]; let dx = B.lon - A.lon; if (dx > 180) dx -= 360; else if (dx < -180) dx += 360;
      const dy = B.lat - A.lat, l = Math.hypot(dx, dy) + 1e-6, up = bend * 4 * k * (1 - k) * Math.min(l * 0.22, 14); let lon = A.lon + dx * k; const lat = A.lat + dy * k + up * Math.abs(dx) / l;
      if (lon > 180) lon -= 360; else if (lon < -180) lon += 360; return [X(lon), Y(lat)];
    }
    let wn = 0, rn = 0;
    function ride(a, b, k, kind, sick, light) {
      const bend = kind === 1 ? 1 : kind ? -0.7 : 0.2, tail = kind === 1 ? 0.22 : 0.3, n = 7, from = Math.max(0, k - tail); let q = arc(a, b, from, bend);
      for (let i = 1; i <= n; i++) { const e = arc(a, b, from + (k - from) * i / n, bend); if (Math.abs(e[0] - q[0]) < wide / 2 && wn < ways.max) ways.put(wn++, q[0], q[1], sick ? 0.0011 : 0.0007, sick, e[0], e[1], sick ? 0.0011 : 0.0007, light * (sick ? 0.9 : 0.3) * i / n); q = e; }
      const e = arc(a, b, Math.min(1, k + 0.01), bend), p = arc(a, b, k, bend), turn = Math.abs(e[0] - p[0]) > wide / 2 ? 0 : Math.atan2(e[1] - p[1], e[0] - p[0]); if (rn < rides.max) rides.put(rn++, p[0], p[1], turn, (sick ? 0.0085 : 0.0055) * Math.min(1.2, wide / 1.4) * (kind ? 1 : 0.7), kind, sick, light, 0);
    }

    // Отросток: корень на шаре, стебель гнётся, дальние рисуются до тела, ближние после
    const sn = [0, 0], hn = [0, 0];
    function organ(o, spot, long, grow, id) {
      const [, , thick, head, shape, hue] = o, c = Math.cos(spin), q = Math.sin(spin), nx = spot[0] * c - spot[2] * q, nz = spot[0] * q + spot[2] * c, ny = spot[1], front = nz > 0 ? 1 : 0, light = 0.45 + 0.55 * clamp(nz * 0.6 + 0.5, 0, 1), R = bugR, bits = shape === 3 ? 8 : 2, list = stems[front];
      let x = bug[0] + nx * R * 0.9, y = bug[1] + ny * R * 0.9; const px = -ny, py = nx;
      for (let i = 1; i <= bits; i++) { const k = i / bits, w = (shape === 3 ? 0.13 : 0.025) * k * Math.sin(s.age * 2.6 + id * 1.7 - k * 5) * R, l = R * (0.9 + (long + 0.1) * k * grow), u = bug[0] + nx * l + px * w, v = bug[1] + ny * l + py * w, r = Math.max(0.0007, thick * R * (shape === 3 ? 1.2 - 0.8 * k : 1)); if (sn[front] < list.max) list.put(sn[front]++, x, y, r, hue, u, v, r, light); x = u; y = v; }
      if (head && hn[front] < SPOTS) heads[front].put(hn[front]++, x, y, Math.atan2(ny, nx), head * R * grow * 1.15, shape, hue, light, 0);
    }

    return {
      step() {
        G.human = G.base * human();
        if (G.over) { if (++rest > REST) { rest = 0; begin(); } }
        else { for (debt += DAYS / 60 * swift(); debt >= 1 && !G.over; debt--) P.step(G); if (G.over) wins[G.over === 2 ? 0 : 1]++; }
        held = held.filter((k) => G.hold[k] > 0); spin += 0.006;
        for (let k = 0; k < N; k++) { seen.ever[k] += (Math.pow(1 - G.s[k], 0.4) - seen.ever[k]) * 0.08; seen.d[k] += (G.d[k] / Math.max(1e-9, 1 - G.s[k]) - seen.d[k]) * 0.08; seen.r[k] += (G.r[k] / Math.max(1e-9, 1 - G.s[k]) - seen.r[k]) * 0.08; seen.shut[k] += (G.shut[k] - seen.shut[k]) * 0.1; }
        const wish = G.wishes ? P.soft(G.wishes) : null; for (let t = 0; t < T; t++) { grown[t] += (G.has[t] - grown[t]) * 0.05; lit[t] += ((wish ? wish[t] : 0) - lit[t]) * 0.1; }
        cure += (G.cure - cure) * 0.1; [1 - G.sum.ever, G.sum.i, G.sum.r, G.sum.d].forEach((v, i) => { share[i] += (v - share[i]) * 0.1; });
        // Обычные рейсы: их тем меньше, чем больше закрытых стран
        if (flights.length < 26 && forLook() < 0.12) { const w = kinds[Math.floor(forLook() * kinds.length)], turn = forLook() < 0.5; if (forLook() > Math.max(G.shut[w[0]], G.shut[w[1]]) * 1.3 && G.d[w[0]] < 0.5 && G.d[w[1]] < 0.5) flights.push([turn ? w[0] : w[1], turn ? w[1] : w[0], 0]); }
        for (const q of flights) q[2] += 0.006; while (flights.length && flights[0][2] >= 1) flights.shift();
      },
      tap(x, y) { // карантин ближайшей стране; четвёртый снимает самый старый
        let best = -1, far = 0.035; DOTS.forEach((d) => { const l = Math.hypot(X(d.lon) - x, Y(d.lat) - y); if (l < far) { far = l; best = d.place; } });
        if (best < 0 || G.over) return; held = held.filter((k) => k !== best); if (held.length >= HELD) G.hold[held.shift()] = 0; held.push(best); G.hold[best] = HOLD;
      },
      draw(out) {
        const anger = clamp((grown[11] + grown[12] + grown[13]) / 2, 0, 1), fade = G.over ? 1 - ease((rest - REST + 40) / 40) : 1, dying = G.over === 1 ? 1 - 0.75 * ease(rest / 120) : 1;
        ctx.run('back', out.color, { uSeed: s.seed, uBug: [bug[0], bug[1], bugR * 1.6], uIll: anger });
        const r = z * P.GRID * 0.56, edge = (a, b) => clamp((b - a) * 14 + 0.5, 0, 1);
        for (let i = 0; i < DOTS.length; i++) { const d = DOTS[i], k = d.place, e = seen.ever[k], q = rank[i], on = e > 0.012 ? edge(q, e * 1.08 - 0.04) : 0, dead = e * seen.d[k], well = dead + e * seen.r[k], D = seen.d[k] > 0.004 ? edge(q, dead) * on : 0, W = seen.r[k] > 0.004 ? edge(q, well * 1.05) * on * (1 - D) : 0; land.put(i, X(d.lon), Y(d.lat), 0, r, on * (1 - W) * fade, D * fade, W * fade, (G.hold[k] > 0 ? 1 : 0) + Math.min(0.97, seen.shut[k]) * fade); }
        ctx.run('dot', out.color, {}, { uState: land.send() }, { blend: 'over', tris: DOTS.length * 6 });

        wn = rn = 0; for (const [a, b, k] of flights) ride(a, b, k, 1, 0, Math.min(1, k * 8, (1 - k) * 8)); for (const t of G.trips) ride(t.from, t.to, clamp((t.all - t.left + Math.min(1, debt)) / t.all, 0, 1), t.kind, 1, fade);
        if (wn) ctx.run('way', out.color, {}, { uState: ways.send() }, { blend: 'over', tris: wn * 6 }); if (rn) ctx.run('ride', out.color, {}, { uState: rides.send() }, { blend: 'over', tris: rn * 6 });

        // Вирус
        halo.put(0, bug[0], bug[1], 0, bugR * (tall ? 2.2 : 1.95) / 0.95, cure, 0, 0, 0); ctx.run('ring', out.color, {}, { uState: halo.send() }, { blend: 'over', tris: 6 });
        sn[0] = sn[1] = hn[0] = hn[1] = 0; let at = 0; const life = dying * fade;
        for (let t = 0; t < T; t++) { const o = ORGANS[t]; if (grown[t] > 0.01) for (let i = 0; i < o[0]; i++) organ(o, spots[(at + i) % SPOTS], o[1] * (0.45 + 0.55 * G.power[t]), grown[t] * life, at + i); at += o[0]; }
        const side = (k) => { if (sn[k]) ctx.run('stem', out.color, {}, { uState: stems[k].send() }, { blend: 'over', tris: sn[k] * 6 }); if (hn[k]) ctx.run('head', out.color, {}, { uState: heads[k].send() }, { blend: 'over', tris: hn[k] * 6 }); };
        side(0); one.put(0, bug[0], bug[1], 0, bugR * 1.12 * (0.55 + 0.45 * life) * (1 + 0.012 * Math.sin(s.age * 2)), spin, anger, 0, look); ctx.run('body', out.color, {}, { uState: one.send() }, { blend: 'over', tris: 6 }); side(1);

        const goal = G.goal, full = goal < T && !G.has[goal] ? clamp(G.dna / P.cost(G, goal), 0, 1) : 0;
        cells.forEach(([x, y], t) => tiles.put(t, x, y, 0, size * 1.08, t, grown[t] * fade, clamp(lit[t] * 1.2, 0, 1), t === goal ? full : 0)); ctx.run('cell', out.color, {}, { uState: tiles.send(), uFont: font }, { blend: 'over', tris: T * 6 });
        let x = -wide / 2; const all = share.reduce((a, b) => a + b, 0); let n = 0; share.forEach((v, i) => { const w = v / all * wide; if (w > 0.002) strips.put(n++, x, strip, 0.0028, i, x + w, strip, 0.0028, 1); x += w; }); ctx.run('bar', out.color, {}, { uState: strips.send() }, { blend: 'over', tris: n * 6 });
      },
      game: () => G, // для справки «Признаки»
      facts: () => {
        const people = (v) => { const m = v * P.WORLD; return m >= 1000 ? `${(m / 1000).toLocaleString('ru', { maximumFractionDigits: 1 })} млрд` : m >= 1 ? `${Math.round(m).toLocaleString('ru')} млн` : m > 0 ? 'меньше миллиона' : 'нет'; }, pc = (v) => `${Math.floor(v * 100)} %`;
        const state = G.over === 2 ? 'Вирус победил' : G.over ? 'Люди выстояли' : G.cure >= 1 ? 'Лекарство найдено' : `Лекарство готово на ${pc(G.cure)}`;
        return [`День ${G.day}. ${state}`, `Вспышка началась здесь: ${PLACES[G.from].name}`, `Больных: ${people(G.sum.i)}, погибших: ${people(G.sum.d)}, вылечено: ${people(G.sum.r)}`, `Побед: у вируса ${wins[0]}, у людей ${wins[1]}`,
          `Признаков у вируса: ${G.order.length} из ${T}, подробнее — в справке «Признаки»`];
      },
    };
  });
})();
