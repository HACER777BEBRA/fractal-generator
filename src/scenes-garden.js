// «Нейронки против растений»: луг держит оборону от роботов, за каждую сторону играет своя маленькая сеть.
// Правила и обучение — в garden-game.js, веса уровней 2–4 — в garden-data.js, рисунки бойцов — в garden-art.js.
// Всё рисуется в кадр высотой от 624 точек и увеличивается с ровными краями: так точки одинаковы на любом экране.
// Координаты — в единицах разметки, в каждой единице K×K точек.
(function () {
  'use strict';
  const { FRAG, sprites, figures, push } = KIT, { ROWS, COLS, TIME, LEAP, DT } = GARDEN, { K, SIZE, FOOT, LOOPS, list } = GARDEN_ART, UNIT = SIZE / K, { trap: TRAP, puff: PUFF } = Object.fromEntries(GARDEN.KINDS.flat().map((k) => [k.id, k]));
  const LEVELS = ['с нуля', 'немного умные', 'уже неплохи', 'отлично играют'], RATES = [0.05, 0.02, 0.015, 0.01]; // чем лучше сеть, тем осторожнее её менять
  const EVERY = 6, LESSONS = 75, FPS = 12, CW = 58, CH = 50, ACROSS = 16, NAMES = Object.fromEntries(list); // такт игры — раз в 6 шагов сцены; тактов школы на шаг; кадров рисованной анимации в секунду; клетка поля
  const BLAST = Math.ceil(PUFF.blast * CW); // облако спор — ровно там, где взрыв ранит
  const WIDE = 566, HIGH = 312, SKY = 56, ru = (n) => Math.round(n).toLocaleString('ru');
  // Где в общей текстуре лежат кадры каждого бойца
  const JOBS = [], START = {};
  for (const [id] of list) START[id] = LOOPS[id].map(([name, n, time, state]) => { const first = JOBS.length; for (let i = 0; i < n; i++) JOBS.push([name, time * i / n, state && state(i)]); return { first, n, time }; });
  // Кадры одинаковы для всех сидов, второй раз не рисуем. Цвет точки упакован в одно число, поэтому в текселе четыре точки: −1 — пусто, −2 — контур
  const DOWN = Math.ceil(JOBS.length / ACROSS), done = new Set(); let sheet = null;

  // Кадр для справки: какой рисунок показать в момент t и на сколько он подпрыгнул. Берём готовые из сцены: рисовать их заново дорого
  const ready = new Map();
  function picture(i) {
    if (!done.has(i)) return null; if (ready.has(i)) return ready.get(i);
    const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), g = c.getContext('2d'), image = g.createImageData(SIZE, SIZE), ox = i % ACROSS * SIZE, oy = Math.floor(i / ACROSS) * SIZE;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const n = sheet[(oy + y) * ACROSS * SIZE + ox + x], k = (y * SIZE + x) * 4; if (n >= 0) image.data.set([n >> 16, n >> 8 & 255, n & 255, 255], k); else if (n < -1.5) image.data.set([16, 22, 30, 215], k); }
    g.putImageData(image, 0, 0); ready.set(i, c); return c;
  }
  GARDEN_ART.pose = (id, t) => {
    const f = START[id], turn = (l) => l.first + (l.time ? Math.floor(t / l.time % 1 * l.n) : 0); let i = turn(f[0]), lift = 0;
    if (id === 'spit' && t % 1 * FPS < 3) i = f[1].first + Math.floor(t % 1 * FPS); // показываем выстрел
    if (id === 'shelf') i = turn(f[Math.min(3, Math.floor(t / 1.6 % 5))]); // от целого к раненому
    if (id === 'beam' && t % 1.2 * FPS < 3) i = f[1].first + Math.floor(t % 1.2 * FPS);
    if ((id === 'trap' || id === 'weld') && t % 5 > 2.5) i = turn(f[1]); // захлопнута, чинит
    if (id === 'puff' && t % 6 < 2.4) i = turn(f[1 + Math.floor(t % 6 / 0.8)]); // созревает
    if (id === 'hopper' && t % 3 < LEAP) { i = f[1].first; lift = Math.sin(Math.PI * (t % 3) / LEAP) * 14; }
    return { pixels: picture(i), lift };
  };

  // Цвета рисунка — обычные экранные, а движок ждёт яркость до своей тональной кривой, поэтому переводим обратно
  const BACK = `vec3 back(vec3 c){ c = pow(clamp(c, 0., .97), vec3(2.2)); vec3 a = 2.51 - 2.43*c, b = .03 - .59*c; return (-b + sqrt(b*b + .56*a*c))/(2.*a)/1.1; }`;
  const PIXEL = `float hash(ivec2 p){ uint h = uint(p.x)*374761393u + uint(p.y)*668265263u; h = (h ^ (h >> 13))*1274126177u; return float((h ^ (h >> 16)) >> 8)/16777216.; }
    float hash(int x, int y){ return hash(ivec2(x, y)); }
    float soft(float x, float y){ vec2 p = vec2(x, y); ivec2 i = ivec2(floor(p)); vec2 f = p - vec2(i); f = f*f*(3. - 2.*f); return mix(mix(hash(i), hash(i + ivec2(1,0)), f.x), mix(hash(i + ivec2(0,1)), hash(i + 1), f.x), f.y); }`;
  const ramp = (colors) => { const c = colors.split(' ').map((h) => `vec3(${[0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(',')})`); return [c.length, `vec3[${c.length}](${c.join(',')})`]; };
  // Яркость с узором Байера → цвет из короткой палитры, как в старых играх
  const shade = (colors, v) => { const [n, a] = ramp(colors); return `${a}[clamp(int(floor((${v} + dith)*${n}.)), 0, ${n - 1})]`; };

  const withPixel = ([look, place]) => [look.replace('void main', PIXEL + ' void main'), place];
  const withAtlas = ([look, place]) => [look.replace('void main', 'uniform sampler2D uAtlas; void main'), place];

  push({ id: 'garden', name: 'Нейронки против растений', group: 'learn', duration: 170 }, {
    // uRow: граница каждой дорожки в клетках. uRain: 0 — ясно, 1 — тучи закрыли небо. at — точка поля, как в эскизе: левый верх дорожек в (46, 56)
    ground: [FRAG + PIXEL + `uniform sampler2D uRow; uniform vec2 uFrom; uniform float uRain, uPour, uAge, uSeason; void main(){
      ivec2 at = ivec2(int(gl_FragCoord.x), int(uRes.y) - 1 - int(gl_FragCoord.y)) - ivec2(uFrom)*${K} + ivec2(46, ${SKY})*${K}; float fx = float(at.x)/${K}., fy = float(at.y)/${K}.; int x = int(floor(fx)), y = int(floor(fy)); // at — точки, x, y и fx, fy — единицы разметки
      const int B[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float dith = ((float(B[(at.y & 3)*4 + (at.x & 3)]) + .5)/16. - .5)*.1; vec3 c; float s = uSeason;
      if (y < ${SKY - 6}) {
        int b = int(floor(fx/27.)); float roof = 12. + hash(b, 6)*22., sun = length(vec2(fx - 296., fy - 18.)), far = 30. + soft(fx*.025 + s, 3.)*14., near = 42. + soft(fx*.04 + 7. + s, 8.)*9. - soft(fx*.45, 2.)*4. - soft(fx*1.3, 9.)*2., go = floor(uAge*2.);
        float cloud = soft((fx + go)*.035 + s, fy*.11 + 20.)*.64 + soft((fx + go*1.5)*.11, fy*.25 + s)*.26 + soft((fx + go*1.5)*.33, fy*.6 + s)*.1 - abs(fy - 17.)*.008*(1. - uRain) + uRain*.34;
        bool town = x > 325 && fy > 50. - roof; ivec2 win = ivec2(floor(vec2(fx/7., fy/6.))); int hue = ((b % 3) + 3) % 3; float side = x - b*27 < 20 ? .8 : .2;
        if (town && y % 6 > 3 && x - win.x*7 > 3) c = ${shade('b98f58 e3bd7c', 'hash(win)')};
        else if (town) c = hue == 0 ? ${shade('6b5450 7a605a', 'side')} : hue == 1 ? ${shade('4f626c 5c717a', 'side')} : ${shade('75664f 857459', 'side')};
        else if (x < 318 && fy > near) c = ${shade('2c4438 36523e 456446 58754c', '.35 + (near + 10. - fy)*.03 + (hash(at) - .5)*.35')};
        else if (fy > far) c = ${shade('667f7e 768d86 8a9b8c', '.7 - (fy - far)*.03')};
        else if (cloud > .56) c = mix(${shade('a9a9a4 c9bfa9 e6d6b4', '(cloud - .5)*5.')}, ${shade('4d5662 5b6570 6d7780', '(cloud - .55)*2.2')}, smoothstep(.25, .75, uRain));
        else if (sun < 10.) c = ${shade('e8b968 f3d08a fae6b4', '1. - sun/12.')};
        else c = ${shade('5c7488 71889a 8c9ca3 aeb0a6 cdbf9f e3cd9c', '.12 + fy/80. + max(0., .4 - sun/90.)')};
        c *= .86; // иначе облака светятся сильнее бойцов
      } else {
        int r = clamp((y - ${SKY})/${CH}, 0, ${ROWS - 1}), cy = y - ${SKY} - r*${CH}, cx = x - 46 - int(floor((fx - 46.)/${CW}.))*${CW}; float reach = texelFetch(uRow, ivec2(r, 0), 0).r, bare = 46. + reach*${CW}., rim = (soft(fy*.22, 5.) - .5)*14. + (soft(fy*.9, 8.) - .5)*5. + float(hash(at >> 1) > .5)*2. - 1.;
        if (reach <= .02) rim = -60.; if (reach >= 8.98) rim = 600.; // вся дорожка у одной стороны
        float pool = .12*max(0., 1. - length(vec2(fx - 296., (fy - 60.)*1.4))/330.), line = y >= ${SKY} && y < ${SKY + ROWS * CH} && x >= 46 && x < ${46 + COLS * CW} && (cy == 0 || cx == 0) ? .1 : 0.;
        if (fx < bare + rim) {
          c = ${shade('23352c 2b4031 344b35 3e5739 4a643e 5a7346 6d8450', '.4 + pool + (soft(fx*.16 + s, fy*.3) - .5)*.2 + (soft(fx*.9, fy*.55 + s) - .5)*.12 + (hash(at) - .5)*.05 - line')};
          // Травинки: в каждом клочке 11×13 точек не больше одной, она может заходить в клочок выше
          for (int k = 0; k < 2; k++) { ivec2 t = ivec2(floor(vec2(at)/vec2(11., 13.))) + ivec2(0, k); float a = hash(t + 70); if (a > .62) continue; int bx = t.x*11 + 2 + int(hash(t + 31)*7.), by = t.y*13 + int(hash(t + 47)*12.), up = by - at.y; float lean = hash(t) - .5; if (up >= 0 && up < 3 + int(a*15.) && at.x == bx + int(floor(float(up*up)*.07*lean + float(up)*(.3*lean + .06*sin(uAge*1.3 + fx*.05)) + .5))) c = ${shade('23352c 2b4031 344b35 3e5739 4a643e 5a7346 6d8450', '.5 + float(up)*.035')}; }
          ivec2 f = ivec2(floor(vec2(at)/vec2(64., 46.))); if (hash(f + 90) > .7) { vec2 q = vec2(at - f*ivec2(64, 46)) - floor(vec2(6. + hash(f + 12)*50., 6. + hash(f + 13)*32.)); float d = length(q); int kind = int(hash(f + 14)*4.); if (d < 1.2) c = vec3(.62, .5, .26); else if (d < 2.3 + .9*cos(atan(q.y, q.x)*5. + float(kind))) c = ${ramp('b9b9a4 b5a45c a87f84 8f86a0')[1]}[kind]*(q.y > 0. ? .82 : 1.); }
        } else {
          ivec2 g = ivec2(((at.x % 58) + 58) % 58, (at.y - ${SKY * 2} + 200) % 50); vec2 near = min(vec2(g), vec2(58, 50) - vec2(g)) - vec2(9., 9.); float stain = soft(fx*.07 + 40. + s, fy*.12)*.88 + soft(fx*.4, fy*.5 + s)*.12, seam = g.x == 0 || g.y == 0 ? -.24 : length(near) < 2.2 ? (near.x + near.y > .5 ? -.12 : .2) : g.x == 1 || g.y == 1 ? .12 : g.x == 57 || g.y == 49 ? -.08 : 0.; // стык, заклёпки, фаска
          c = ${shade('2c333b 353d45 3f474f 495159 545b61 62686b 757a79', '.5 + pool + (stain - .5)*.2 + (hash(at) - .5)*.06 + (soft(fx*.12, fy*2.2 + s) - .5)*.07 + seam - line')};
          if (stain > .68 && hash(at) > .45) c = ${shade('4a3a36 5a4338 6c4f3e', 'stain - .25 + hash(at.yx)*.2')};
          // Корни ползут с живой земли на металл
          if (reach > .02) for (int j = 0; j < 7; j++) { float span = 14. + hash(j, r)*24., go = fx - bare; if (go > span) continue; int py = (${SKY} + r*${CH} + 5)*2 + int(float(j)*13. + (soft(fx*.17, float(j + r*9)) - .5)*18.); if (at.y == py || (at.y == py - 1 && go < span*.5)) c = ${shade('2c3f2e 48603a 6f8449', '.8 - go*.016')}; else if (at.y == py + 1) c *= .72; }
        }
        c *= 1. - .2*uRain;
      }
      if (uPour > 0.) { int k = at.x*2 + at.y, lane = k >> 3; float fall = fract(hash(lane, 5) + fy/90. - uAge*2.6); if (fall < .1 && (k & 7) < 2 && hash(lane, 9) < .55*uPour) c = mix(c, vec3(.72, .82, .9), .5); }
      outColor = vec4(c, 1.); }`],
    // vA: место, размер. vB: номер кадра, вспышка от удара (+2 — ноги спутаны), здоровье (меньше нуля — замысел сети), высота прыжка
    unit: withAtlas(sprites(`ivec2 p = ivec2(floor(vec2(u.x*.5 + .5, .5 - u.y*.5)*${SIZE}.)); if (p.x < 0 || p.y < 0 || p.x > ${SIZE - 1} || p.y > ${SIZE - 1}) discard; vec2 v = vec2(p)/${K}.; int id = int(vB.x + .5), up = int(vB.w + .5); ivec2 q = p + ivec2(0, up); bool plan = vB.z < 0.;
      vec4 c = vec4(0.); if (q.y < ${SIZE}) { ivec2 k = ivec2(id % ${ACROSS}, id/${ACROSS})*${SIZE} + q; float n = texelFetch(uAtlas, ivec2(k.x >> 2, k.y), 0)[k.x & 3]; if (n > -.5) { int m = int(n); c = vec4(vec3(m >> 16, (m >> 8) & 255, m & 255)/255., 1.); } else if (n < -1.5) c = vec4(.063, .086, .118, .84); }
      if (plan) { if (c.a < .5 || ((p.x + p.y) & 1) == 1) discard; float l = dot(c.rgb, vec3(.3, .6, .1)); outColor = vec4(mix(c.rgb, (vB.z < -1.5 ? vec3(1., .72, .42) : vec3(.75, .95, .5))*(.4 + l), .6), 1.)*.8; return; }
      bool bound = vB.y > 1.5; float hit = bound ? vB.y - 2. : vB.y; c.rgb = mix(c.rgb, vec3(1., .95, .85), hit*.6*step(.9, c.a)); vec4 o = vec4(c.rgb*c.a, c.a);
      vec2 e = (v - vec2(33., ${FOOT}.))/vec2(24., 3.6); if (dot(e, e) < 1.) { float a = .42*(1. - o.a); o += vec4(vec3(.04, .06, .08)*a, a); }
      if (bound && v.y > 47. && v.y < 62.) { float wide = 1. - pow(abs(v.x - 32.)/17., 2.), w = 57.5 - 2.6*wide*sin(v.x*.5 + float(id)), z = 56.5 - 3.4*wide*sin(v.x*.31 + 2.); if (wide > 0. && (abs(v.y - w) < .8 || abs(v.y - z) < .7)) o = vec4(v.y < w || (p.x & 7) < 2 ? vec3(.7, .84, .42) : vec3(.33, .5, .25), 1.); }
      if (vB.z < .995 && v.y > 61. && v.x > 18. && v.x < 46.) o = v.y < 62. || v.y > 63. || v.x < 19. || v.x > 45. ? vec4(.06, .08, .11, 1.) : vec4((v.x - 19.)/26. < vB.z ? (vB.z > .5 ? vec3(.62, .78, .4) : vB.z > .25 ? vec3(.9, .68, .3) : vec3(.86, .36, .26)) : vec3(.17, .2, .23), 1.);
      outColor = o;`)),
    // Мелочь: vB.x — что это (0 семя, 1 брызги, 2 обломки и листья, 3 рамка замысла, 4 заряд лучемёта, 5 споры, 6 крестик починки или лечения), vB.y — возраст 0–1, vB.z — своё число, vB.w — сторона
    bits: withPixel(sprites(`ivec2 p = ivec2(floor(u*vec2(1., -1.)*32.)); int kind = int(vB.x + .5); float t = vB.y; vec3 c = vec3(0.); float a = 0.; bool robot = vB.w > .5;
      if (kind == 0) { vec2 q = floor(u*vec2(1., -1.)*64.) + .5; float d = length(q/vec2(6., 3.6)); if (d < 1.) { a = 1.; c = d > .72 ? vec3(.5, .33, .12) : q.y < -.6 && q.x > -2. ? vec3(1., .96, .75) : q.y > 1. ? vec3(.8, .6, .2) : vec3(.94, .8, .33); } else if (q.x < -4. && q.x > -20. && abs(q.y) < 1. + (q.x + 20.)*.08) { a = .15 + (q.x + 20.)*.03; c = vec3(.85, .66, .24); } }
      else if (kind < 3) for (int i = 0; i < (kind == 1 ? 6 : 26); i++) { float h = hash(i, int(vB.z)), g = hash(i + 40, int(vB.z)), w = h*6.2832, far = (kind == 1 ? 9. : 26.)*(.3 + g)*(1. - (1. - t)*(1. - t)); ivec2 at = ivec2(vec2(cos(w), sin(w)*.8 - (kind == 2 ? .5 : 0.))*far + vec2(0., t*t*(kind == 2 ? 24. : 5.))); ivec2 d = p - at; int big = kind == 2 && i < 12 ? 3 : 2; if (d.x < 0 || d.y < 0 || d.x >= big || d.y >= big || g < t - .25) continue;
        a = 1.; c = kind == 1 ? (i < 3 ? vec3(1., .94, .7) : vec3(.95, .68, .28)) : robot ? (i % 3 == 0 ? vec3(.93, .55, .24) : i % 3 == 1 ? vec3(.55, .63, .7) : vec3(.2, .24, .31)) : (i % 3 == 0 ? vec3(.68, .82, .36) : i % 3 == 1 ? vec3(.3, .54, .27) : vec3(.46, .33, .24)); }
      else if (kind == 4) { vec2 q = floor(u*vec2(1., -1.)*64.) + .5; float d = length(q/vec2(9., 3.)); if (d < 1.) { a = 1.; c = d < .5 ? vec3(.96, 1., 1.) : vec3(.45, .74, 1.); } else if (q.x > 6. && q.x < 26. && abs(q.y) < 1. + (26. - q.x)*.06) { a = .1 + (26. - q.x)*.03; c = vec3(.3, .52, .95); } }
      else if (kind == 5) { vec2 q = floor(u*vec2(1., -1.)*${BLAST}.); float grow = 1. - (1. - t)*(1. - t), d = length(q*vec2(1., 1.1))/${BLAST}., n = soft(q.x*.09 + vB.z, q.y*.09 + t*2.)*.65 + soft(q.x*.3, q.y*.3 + vB.z)*.35, edge = grow*(.55 + .42*n); if (d < edge && n > t*.95 - .15 && hash(ivec2(q)) > t*t*.8) { a = .92; float v = floor((n*.7 + (1. - d/edge)*.25 + .1*float((int(q.x) + int(q.y)) & 1))*5.)/5.; c = mix(vec3(.38, .3, .27), vec3(.98, .92, .74), clamp(v*1.25, 0., 1.)); } }
      else if (kind == 6) { ivec2 q = abs(p + ivec2(0, int(t*14.))); if (max(q.x, q.y) < 5 && min(q.x, q.y) < 2) { a = 1. - t*.6; c = robot ? vec3(.62, .85, 1.) : vec3(.72, 1., .62); } }
      else { ivec2 q = abs(p); if (max(q.x, q.y) < 28 && (q.x > 25 || q.y > 25) && q.x > 15 && q.y > 15) { a = .85; c = robot ? vec3(1., .72, .42) : vec3(.75, .95, .5); } }
      outColor = vec4(c, 1.)*a;`)),
    text: [FRAG + `uniform sampler2D uText; uniform float uTop; void main(){ ivec2 p = ivec2(int(gl_FragCoord.x), int(uRes.y) - 1 - int(gl_FragCoord.y)) - ivec2(0, int(uTop)*${K}); if (p.y < 0) discard; p /= ${K}; ivec2 n = textureSize(uText, 0); if (p.y < 0 || p.y >= n.y || p.x >= n.x) discard; vec4 c = texelFetch(uText, p, 0); outColor = vec4(c.rgb, 1.)*c.a; }`],
    // Увеличение: точка остаётся ровным квадратом, сглажена только её граница. Если экран мельче кадра — берём уменьшенную копию, чтобы не рябило
    show: [FRAG + BACK + `uniform sampler2D uSmall; uniform float uAsp; void main(){ vec2 n = vec2(textureSize(uSmall, 0)), p = (UV/vec2(uAsp, 1.) + .5)*n, w = max(fwidth(p), 1e-4), i = floor(p), f = p - i; float big = max(w.x, w.y); vec3 c = big > 1. ? textureLod(uSmall, p/n, log2(big)).rgb : textureLod(uSmall, (i + .5 + clamp((f - .5)/w, -.5, .5))/n, 0.).rgb; outColor = vec4(back(c)*(1. + .12*uBass), 1.); }`],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, fit = Math.min(ctx.h / HIGH, ctx.w / WIDE) / K, zoom = fit >= 2 ? Math.floor(fit) : fit, FH = Math.round(ctx.h / zoom), FW = Math.round(ctx.w / zoom), H = FH / K, W = FW / K, from = [Math.floor((W - COLS * CW) / 2), SKY + Math.floor((H - HIGH) * 0.45)]; // на больших экранах точка — ровно 2×2, 3×3… пикселя, остаток занимают небо и земля. // на узком экране поле умещается по ширине, а неба и земли становится больше
    const level = (key) => Math.min(3, Math.max(0, Math.round(s.knob(key, 2 + Math.floor(s.rand() * 3))) - 1)), levels = [level('plants'), level('robots')];
    // Отдельные ряды случайных чисел: включили обучение или нет, первая партия начинается одинаково
    const own = () => GARDEN.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forGame = own(), forSchool = own(), season = Math.floor(s.rand() * 90);
    const minds = levels.map((l, r) => { const w = GARDEN.newborn(forNet); return l ? Float64Array.from(GARDEN_LEVELS[r][l - 1]) : w; });
    const rules = { income: 1 }, tune = () => { rules.income = s.knob('income', 1); }; tune();
    const G = GARDEN.match({ rand: forGame, brains: minds, rules }), lessons = GARDEN.school({ minds, rand: forSchool, rates: levels.map((l) => RATES[l]), rules }), learns = () => s.knob('learn', 1) > 0.5; learns();
    sheet = sheet || new Float32Array(ACROSS * SIZE * DOWN * SIZE);
    const small = ctx.target(FW, FH, { mips: true }), atlas = ctx.data(ACROSS * SIZE / 4, DOWN * SIZE, sheet), rowList = new Float32Array(ROWS * 4), rowTex = ctx.data(ROWS, 1, rowList), units = figures(ctx, 256), bits = figures(ctx, 256);
    const TH = 16, TW = Math.ceil(W), words = new Float32Array(TW * TH * 4), text = ctx.data(TW, TH, words), edge = Float64Array.from(G.front); let step = 0, written = '', loaded = false, rain = 0, pour = 0;

    // ---------- Надписи: цифры 3×5 точек, увеличенные вдвое ----------
    const GLYPH = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111'];
    const ICON = { drop: ['0001000', '0011100', '0011100', '0111110', '0111110', '0101110', '0110110', '0011100'], bolt: ['0001110', '0011100', '0011000', '0111110', '0001100', '0011000', '0010000', '0100000'], life: ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000', '0011000', '0001000'], none: ['0010100', '0000000', '1000001', '0000000', '0100010', '0000000', '0001000', '0000000'] };
    const dot = (x, y, c, a = 1) => { if (x >= 0 && y >= 0 && x < TW && y < TH) words.set([c[0], c[1], c[2], a], (y * TW + x) * 4); };
    const stamp = (x, y, rows, c, k) => { for (const [dx, dy, col] of [[1, 1, [0.05, 0.07, 0.09]], [0, 0, c]]) rows.forEach((row, j) => [...row].forEach((v, i) => { if (v === '1') for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) dot(x + i * k + a + dx, y + j * k + b + dy, col); })); };
    const digits = (x, y, str, c) => { for (const ch of str) { if (ch === ':') { stamp(x, y, ['0', '1', '0', '1', '0'], c, 2); x += 4; continue; } const g = GLYPH[+ch]; stamp(x, y, [0, 3, 6, 9, 12].map((i) => g.slice(i, i + 3)), c, 2); x += 8; } return x; };
    const GREEN = [0.75, 0.9, 0.5], BLUE = [0.62, 0.9, 0.98], AMBER = [1, 0.76, 0.42], PALE = [0.95, 0.93, 0.84];
    function label() {
      const left = Math.max(0, Math.ceil(TIME - G.clock)), key = [Math.floor(G.money[0]), Math.floor(G.money[1]), left, G.lives].join(); if (key === written) return; written = key; for (let i = 0; i < words.length; i += 4) { words[i] = 0.05; words[i + 1] = 0.07; words[i + 2] = 0.09; words[i + 3] = 0.72; } // тёмная полоска: на светлых облаках цифр не видно
      const L = Math.max(4, from[0]), R = Math.min(TW - 4, from[0] + COLS * CW); stamp(L, 3, ICON.drop, BLUE, 1); const x = digits(L + 11, 2, String(Math.floor(G.money[0])), GREEN);
      for (let i = 0; i < GARDEN.LIVES; i++) stamp(Math.max(x + 8, L + 48) + i * 10, 3, i < G.lives ? ICON.life : ICON.none, i < G.lives ? [0.95, 0.56, 0.62] : [0.6, 0.62, 0.6], 1);
      const m = String(Math.floor(G.money[1])); digits(R - m.length * 8, 2, m, AMBER); stamp(R - m.length * 8 - 11, 3, ICON.bolt, AMBER, 1);
      digits(Math.round(W / 2) - 14, 2, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, PALE); ctx.write(text, words);
    }

    // ---------- Кадры ----------
    const loop = (f, t) => f.first + (f.time ? Math.floor(((t / f.time) % 1 + 1) % 1 * f.n) : 0);
    function frameOf(u, now, t) {
      const f = START[u.k.id], own = t + u.id * 0.37; if (G.over && G.over.win === GARDEN.PLANTS && u.side) return loop(f[0], u.id * 0.37); // дождь замкнул роботов
      if (u.k.id === 'spit') { const k = (now - u.shot) * DT * FPS; if (k >= 0 && k < 3) return f[1].first + Math.floor(k); }
      if (u.k.id === 'beam') { const k = (now - u.shot) * DT * FPS; if (k >= 0 && k < 3) return f[1].first + Math.floor(k); }
      if (u.k.id === 'trap' && (now - u.shot) * DT < TRAP.every) return loop(f[1], own); // переваривает
      if (u.k.id === 'puff') { const ripe = (now - u.born) * DT / PUFF.ripe; if (ripe < 1) return loop(f[1 + Math.max(0, Math.floor(ripe * 3))], own); }
      if (u.k.id === 'weld' && now - u.works < 3) return loop(f[1], own);
      if (u.k.id === 'shelf') return loop(f[Math.min(3, Math.floor((1 - u.hp / u.k.hp) * 4))], own);
      if (u.k.id === 'hopper' && u.leap > 0) return f[1].first;
      return loop(f[0], u.slow ? own * 0.6 : own);
    }
    // Место бойца на мелком кадре: x — в клетках, y — земля дорожки. Округляем до целой точки, иначе рисунок дрожит
    const put = (list, i, x, y, half, ...o) => list.put(i, (Math.round(x * K) - FW / 2) / FH, (FH / 2 - Math.round(y * K)) / FH, 0, half / H, ...o);
    const X = (x) => from[0] + x * CW, Y = (r) => from[1] + (r + 1) * CH - 6;
    return {
      warm: [JOBS.length, (i) => {
        if (!done.has(i)) {
          const p = GARDEN_ART.draw(...JOBS[i]), ox = i % ACROSS * SIZE, oy = Math.floor(i / ACROSS) * SIZE; done.add(i);
          for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const k = (y * SIZE + x) * 4; sheet[(oy + y) * ACROSS * SIZE + ox + x] = !p[k + 3] ? -1 : p[k + 3] < 255 ? -2 : p[k] << 16 | p[k + 1] << 8 | p[k + 2]; }
        }
        if (i === JOBS.length - 1) { ctx.write(atlas, sheet); loaded = true; }
      }],
      step() {
        tune(); if (++step % EVERY === 0) G.step();
        if (learns()) for (let i = 0; i < LESSONS; i++) if (lessons.work()) lessons.w.forEach((w, r) => minds[r].set(w)); // новое поколение сразу выходит на поле
        const lost = G.over && G.over.win === GARDEN.ROBOTS, won = G.over && !lost; for (let r = 0; r < ROWS; r++) edge[r] += ((lost ? 0 : won ? 9 : G.front[r]) - edge[r]) * (G.over ? 0.03 : 0.12); // победитель забирает всё поле
        const wet = Math.max(0, G.clock / TIME - 0.35) / 0.65; rain += ((G.over && lost ? 0 : wet * wet) - rain) * 0.02; pour += ((won ? 1 : 0) - pour) * 0.05;
      },
      draw(out) {
        const part = (step % EVERY) / EVERY, now = G.tick + part, t = Math.floor(s.age * FPS) / FPS, mix = (a, b) => a + (b - a) * part;
        for (let r = 0; r < ROWS; r++) rowList[r * 4] = edge[r] < 0.03 ? 0 : edge[r] > 8.97 ? 9 : edge[r]; ctx.write(rowTex, rowList); label();
        ctx.run('ground', small, { uFrom: from, uRain: rain, uPour: pour, uAge: t, uSeason: season }, { uRow: rowTex });
        let n = 0, m = 0;
        // Замысел сети: полупрозрачный боец и рамка там, где она хочет его поставить
        if (!G.over) G.plan.forEach((p, side) => { if (!p || p.col < 0) return; const x = X(Math.min(COLS - 0.5, p.col + 0.5)), y = Y(p.row); put(bits, m++, x, from[1] + (p.row + 0.5) * CH, 32, 3, 0, 0, side); put(units, n++, x, y - FOOT + UNIT / 2, UNIT / 2, START[GARDEN.KINDS[side][p.kind].id][0].first, 0, side ? -2 : -1, 0); });
        const order = [...G.units].sort((a, b) => a.row - b.row || a.side - b.side || a.id - b.id);
        for (const u of order) { if (n > 250) break; const up = u.leap > 0 ? Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - (u.leap - part * DT) / LEAP))) * 22 * K : 0, shake = u.eats ? (Math.floor(now * 1.2) % 2) * 2 : 0, x = u.px + (u.x - u.px) * (G.over ? 1 : part); put(units, n++, X(x) - shake, Y(u.row) - FOOT + UNIT / 2, UNIT / 2, frameOf(u, now, t), Math.max(0, 1 - (now - u.hurt) / 2) * (u.side ? 1 : 0.35) + (u.slow && u.leap <= 0 ? 2 : 0), Math.max(0, u.hp / u.k.hp), up); if (now - u.mended < 3 && m < 120) put(bits, m++, X(x) + 15, Y(u.row) - 34, 32, 6, (now * DT + u.id * 0.37) % 1, 0, u.side); }
        for (const q of G.seeds) if (m < 180) put(bits, m++, X(mix(q.px, q.x)), Y(q.row) - 31, 32, q.bolt ? 4 : 0, 0, 0, q.bolt ? 1 : 0);
        for (const e of G.events) { if (e.what === 'burst') { if (m < 250) put(bits, m++, X(e.x), Y(e.row) - 20, BLAST, 5, Math.min(1, Math.max(0, now - e.at) / 12), e.at % 97, 0); continue; } const age = (now - e.at) / (e.what === 'hit' ? 3 : 9); if (age < 1 && m < 250 && e.what !== 'leap') put(bits, m++, X(e.x), Y(e.row) - (e.what === 'hit' ? 31 : 22), 32, e.what === 'hit' ? 1 : 2, Math.floor(age * 6) / 6, e.at % 997, e.side); }
        if (loaded) ctx.run('unit', small, {}, { uState: units.send(), uAtlas: atlas }, { blend: 'over', tris: n * 6 });
        ctx.run('bits', small, {}, { uState: bits.send() }, { blend: 'over', tris: m * 6 });
        ctx.run('text', small, { uTop: Math.max(2, from[1] - SKY + 2) }, { uText: text }, { blend: 'over' });
        ctx.mips(small); ctx.run('show', out.color, { uAsp: asp }, { uSmall: small });
      },
      facts: () => {
        const leaf = 'M0,.45C-.45,.2,-.4,-.3,0,-.45C.4,-.3,.45,.2,0,.45Z', plate = 'M-.4,-.25L-.25,-.4H.25L.4,-.25V.25L.25,.4H-.25L-.4,.25Z', count = (side) => { const c = {}; for (const u of G.units) if (u.side === side) c[u.k.id] = (c[u.k.id] || 0) + 1; return list.filter(([id]) => c[id]).map(([id, name]) => `${name} ${c[id]}`).join(', ') || 'никого'; };
        const idea = (side) => { const p = G.plan[side]; return p ? `${p.enough ? 'ставит' : 'копит'}: ${NAMES[GARDEN.KINDS[side][p.kind].id]}` : 'выжидает'; };
        return [{ icon: leaf, label: 'растения', hue: 0.3, text: `растения, ${LEVELS[levels[0]]}, ${idea(0)}. ${count(0)}` }, { icon: plate, label: 'роботы', hue: 0.05, text: `роботы, ${LEVELS[levels[1]]}, ${idea(1)}. ${count(1)}` },
          G.over ? (G.over.win ? `Роботы прорвались на ${ru(G.over.clock)}-й секунде` : 'Пошёл дождь, растения устояли') : `Партия ${G.round}, до дождя ${ru(Math.max(0, TIME - G.clock))} с, жизней у луга: ${G.lives}`, `Победы: растения ${G.wins[0]}, роботы ${G.wins[1]}`, `Обучение ${learns() ? 'идёт' : 'остановлено'}, поколение ${ru(lessons.age)}`];
      },
    };
  });
})();
