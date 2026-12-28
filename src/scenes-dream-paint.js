// «Сон: живопись»: сеть, обученная на картинах. Сновидец выращивает рисунок из шума клетка за клеткой,
// Художник кладёт поверх мазки. Обучение и проверка — в tools/dream, веса — в dream-paint-data.js.
(function () {
  'use strict';
  const M = window.DREAMER, { channels: C, hidden: H, rules: R } = M.shape, { hands: HANDS, wide: WIDE, inputs: IN } = M.artist;
  const T = C / 4, W = WIDE / 4, I = IN / 4, CELLS = 192, INPUTS = C * 4; // CELLS² — сколько всего клеток, INPUTS — что клетка видит вокруг себя
  // Ключи попадают в избранное, поэтому они свои у каждой картины и не зависят от порядка в файле весов
  const KEYS = {
    'Ван Гог: тополя': 'poplars', 'Ван Гог: автопортрет': 'selfportrait', 'Ван Гог: поле': 'field', 'Уистлер: ноктюрн': 'nocturne', 'Моне: мостик': 'bridge', 'Моне: закат': 'sunset',
    'Моне: сад': 'garden', 'Моне: Венеция': 'venice', 'Тёрнер: пожар': 'fire', 'Тёрнер: Венеция': 'lagoon', 'Хокусай: красная Фудзи': 'fuji', 'Хокусай: гроза': 'storm',
    'Климт: колыбель': 'cradle', 'Климт: Мэда': 'mada', 'Сёра: море': 'sea', 'Редон: Руссель': 'redon', 'Гоген: у моря': 'shore', 'Гоген: стога': 'haystacks', 'Руссо: джунгли': 'jungle',
    'Кросс: облако': 'cloud', 'Кросс: скалы': 'rocks', 'Марк: ласки': 'weasels', 'Прендергаст: бухта': 'cove', 'Хассам: флаги': 'flags', 'Синьяк: кипарисы': 'cypresses',
    'Тиффани: окно': 'tiffany', 'Витраж': 'stained', 'Мозаика: козерог': 'mosaic', 'Моррис: тюльпаны': 'tulips', 'Моррис: фиалки': 'violets', 'Моррис: павлины': 'peacocks',
    'Шаль': 'shawl', 'Гобелен': 'tapestry', 'Вышивка: журавль': 'crane', 'Вышивка: кантха': 'kantha', 'Бархат: гвоздики': 'velvet', 'Лоскутное одеяло': 'quilt', 'Саронг': 'sarong',
    'Изразцы': 'tiles', 'Эмаль: лотос': 'enamel',
  };
  const DREAMS = window.DREAM_PAINTINGS = M.artists.map((name) => { if (!KEYS[name]) throw new Error(`Нет ключа для картины «${name}»`); return { key: KEYS[name], name }; });

  // ---------- Веса ----------
  // Записаны половинной точностью (16 бит), чтобы файл был вдвое меньше
  function half(text) {
    const raw = atob(text), out = new Float32Array(raw.length / 2);
    for (let i = 0; i < out.length; i++) {
      const v = raw.charCodeAt(i * 2) | raw.charCodeAt(i * 2 + 1) << 8, e = v >> 10 & 31, m = v & 1023;
      out[i] = (v & 32768 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m / 1024 * 2 ** -14);
    }
    return out;
  }
  let weights = null; // распаковываем при первом показе: страница не ждёт
  const unpack = () => weights || (weights = Object.fromEntries([...['w1', 'b1', 'w2', 'mix', 'film'].map((k) => [k, half(M[k])]), ...['d1', 'e1', 'd2', 'e2', 'd3', 'e3', 'flow', 'amix', 'afilm'].map((k) => [k, half(M.artist[k])])]));
  // Сумма наборов по n чисел, взятых с долями part
  function blend(all, n, part) {
    const out = new Float32Array(n);
    part.forEach((p, k) => { if (p > 1e-4) for (let i = 0, at = k * n; i < n; i++) out[i] += all[at + i] * p; });
    return out;
  }
  function shares(all, n, part) { const e = blend(all, n, part).map(Math.exp), sum = e.reduce((a, b) => a + b, 0); return e.map((v) => v / sum); }
  // Матрица построчно, как в PyTorch, → подряд идущие mat4
  function put(to, at, m, rows, cols) {
    const stride = cols / 4;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) to[at + ((r >> 2) * stride + (c >> 2)) * 16 + (c & 3) * 4 + (r & 3)] = m[r * cols + c];
  }
  const tuned = (m, film, cols) => m.map((v, i) => v * (1 + film[i / cols | 0])), moved = (b, film, n) => b.map((v, i) => v * (1 + film[i]) + film[n + i]);
  // Доли картин → готовые числа одной сети для видеокарты
  function rule(part) {
    const w = unpack(), mix = shares(w.mix, R, part), film = blend(w.film, H * 2, part), hands = shares(w.amix, HANDS, part), touch = blend(w.afilm, WIDE * 2, part);
    const first = new Float32Array(H * INPUTS), last = new Float32Array(C * H + H), paint = new Float32Array(WIDE * IN + WIDE * WIDE + WIDE * 4 + WIDE * 2 + 4);
    put(first, 0, tuned(blend(w.w1, H * INPUTS, mix), film, INPUTS), H, INPUTS);
    // Последний слой сложен по нейронам: шейдер прибавляет их по одному
    const w2 = blend(w.w2, C * H, mix);
    for (let c = 0; c < C; c++) for (let h = 0; h < H; h++) last[((h >> 2) * T + (c >> 2)) * 16 + (h & 3) * 4 + (c & 3)] = w2[c * H + h];
    last.set(moved(blend(w.b1, H, mix), film, H), C * H);
    let at = 0;
    put(paint, at, tuned(blend(w.d1, WIDE * IN, hands), touch, IN), WIDE, IN); at += WIDE * IN;
    put(paint, at, blend(w.d2, WIDE * WIDE, hands), WIDE, WIDE); at += WIDE * WIDE;
    put(paint, at, blend(w.d3, WIDE * 3, hands), 3, WIDE); at += WIDE * 4;
    paint.set(moved(blend(w.e1, WIDE, hands), touch, WIDE), at); paint.set(blend(w.e2, WIDE, hands), at + WIDE); paint.set(blend(w.e3, 3, hands), at + WIDE * 2);
    return { a: first.subarray(0, first.length / 2), b: first.subarray(first.length / 2), c: last, paint, flow: blend(w.flow, C * 2, hands) };
  }

  // ---------- Шейдеры ----------
  const list = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');
  const FIELD = `${list(T, (i) => `uniform sampler2D uS${i};`)} uniform sampler2D uLand0, uLand1; uniform vec4 uPick0, uPick1;\n`, OUTS = list(T, (i) => `layout(location = ${i}) out vec4 o${i};`);
  const MINE = (uv) => `float mine = dot(texture(uLand0, ${uv}), uPick0) + dot(texture(uLand1, ${uv}), uPick1); if (mine <= 0.) discard;`; // чужие клетки ничего не стоят
  const HASH = 'uint hash(uvec3 v) { v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v.z; }\n';
  const CHANCE = `${HASH}vec4 chance(uint k){ uvec2 p = uvec2(gl_FragCoord.xy); vec4 v; for (int i = 0; i < 4; i++) v[i] = float(hash(uvec3(p, uint(uFrame) + k*4u + uint(i))) >> 8)/16777216.; return v; }\n`;
  const LOOK = `uniform float uHue;
    vec3 look(vec3 c){ // «Сдвиг цвета» поворачивает краски картины по кругу, не трогая светлоту
      float a = uHue*6.2831853; vec3 k = vec3(.57735); c = c*cos(a) + cross(k, c)*sin(a) + k*dot(k, c)*(1. - cos(a));
      // Общая сборка кадра осветляет и сжимает яркость. Считаем обратно, чтобы на экран вышли краски самой картины
      vec3 y = .82*pow(clamp(c, 0., 1.), vec3(2.2)), k2 = 2.51 - 2.43*y, k1 = .59*y - .03;
      return (k1 + sqrt(k1*k1 + .56*k2*y))/(2.2*k2)*(1. + .3*uBass); }\n`;
  // Кубический B-сплайн четырьмя обычными чтениями: клетки поля не видны
  const SOFT = `vec4 lo, hi; float ky, kx;
    void prepare(vec2 uv, vec2 size){ vec2 q = uv*size - .5, f = fract(q), b = floor(q) + .5, n = 1. - f;
      vec2 w0 = n*n*n/6., w1 = 2./3. - f*f + f*f*f*.5, w3 = f*f*f/6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, c = w2 + w3;
      vec2 l = (b - 1. + w1/a)/size, h = (b + 1. + w3/c)/size; lo = vec4(l, h.x, l.y); hi = vec4(l.x, h.y, h); kx = c.x; ky = c.y; }
    vec4 soft(sampler2D s){ return mix(mix(textureLod(s, lo.xy, 0.), textureLod(s, lo.zw, 0.), kx), mix(textureLod(s, hi.xy, 0.), textureLod(s, hi.zw, 0.), kx), ky); }\n`;

  const STEP = `${KIT.HEAD}${FIELD}${OUTS}${HASH}
    layout(std140) uniform A { mat4 a[${H / 8 * C}]; }; layout(std140) uniform B { mat4 b[${H / 8 * C}]; }; layout(std140) uniform D { mat4 c[${H / 4 * T}]; vec4 bias[${H / 4}]; };
    uniform vec4 uWave[5]; // kx, ky, сдвиг, сила
    void sense(sampler2D s, ivec2 p, ivec2 size, out vec4 me, out vec4 gx, out vec4 gy, out vec4 lap){
      ivec2 l = (p - 1 + size) % size, r = (p + 1) % size; me = texelFetch(s, p, 0);
      vec4 q = texelFetch(s, l, 0), w = texelFetch(s, ivec2(p.x, l.y), 0), e = texelFetch(s, ivec2(r.x, l.y), 0), k = texelFetch(s, ivec2(l.x, p.y), 0), d = texelFetch(s, ivec2(r.x, p.y), 0),
        z = texelFetch(s, ivec2(l.x, r.y), 0), x = texelFetch(s, ivec2(p.x, r.y), 0), v = texelFetch(s, r, 0);
      gx = (e + 2.*d + v - q - 2.*k - z)/8.; gy = (z + 2.*x + v - q - 2.*w - e)/8.; lap = (q + e + z + v + 2.*(w + k + d + x) - 12.*me)/8.; }
    void main(){
      ${MINE('gl_FragCoord.xy/uRes')}
      ivec2 p = ivec2(gl_FragCoord.xy), size = ivec2(uRes); vec4 f[${C}], y[${T}];
      // Зрение клеток плавно повёрнуто: без этого рисунок со временем слипается в ровные полосы
      float turn = 0.; for (int i = 0; i < 5; i++) turn += uWave[i].w*sin(6.2831853*dot(uWave[i].xy, gl_FragCoord.xy/uRes) + uWave[i].z);
      float ct = cos(turn), st = sin(turn);
${list(T, (i) => `      sense(uS${i}, p, size, f[${i}], f[${T + i}], f[${2 * T + i}], f[${3 * T + i}]); y[${i}] = vec4(0.);
      { vec4 q = f[${T + i}]; f[${T + i}] = ct*q + st*f[${2 * T + i}]; f[${2 * T + i}] = ct*f[${2 * T + i}] - st*q; }`)}
      // За шаг меняется случайная половина клеток, как при обучении: иначе поле мерцает в такт
      if ((hash(uvec3(p, uint(uFrame))) >> 16 & 1u) == 1u) for (int h = 0; h < ${H / 4}; h++) {
        vec4 v = bias[h];
        if (h < ${H / 8}) for (int i = 0; i < ${C}; i++) v += a[h*${C} + i]*f[i];
        else for (int i = 0; i < ${C}; i++) v += b[(h - ${H / 8})*${C} + i]*f[i];
        v = max(v, 0.); for (int i = 0; i < ${T}; i++) y[i] += c[h*${T} + i]*v;
      }
${list(T, (i) => `      o${i} = clamp(f[${i}] + y[${i}], -4., 4.)*mine;`)}
    }`;
  // Куда класть мазок в каждой клетке
  const FLOW = `${KIT.HEAD}${FIELD} uniform vec4 uFlow[${T * 2}]; out vec4 o;
    void main(){ ${MINE('gl_FragCoord.xy/uRes')} ivec2 size = ivec2(uRes), p = ivec2(gl_FragCoord.xy), l = (p - 1 + size) % size, r = (p + 1) % size; vec2 way = vec2(0.); vec4 a, b, c, d, gx, gy;
${list(T, (i) => `      a = texelFetch(uS${i}, l, 0); b = texelFetch(uS${i}, ivec2(r.x, l.y), 0); c = texelFetch(uS${i}, ivec2(l.x, r.y), 0); d = texelFetch(uS${i}, r, 0);
      gx = b + d - a - c + 2.*(texelFetch(uS${i}, ivec2(r.x, p.y), 0) - texelFetch(uS${i}, ivec2(l.x, p.y), 0));
      gy = c + d - a - b + 2.*(texelFetch(uS${i}, ivec2(p.x, r.y), 0) - texelFetch(uS${i}, ivec2(p.x, l.y), 0));
      way += vec2(dot(uFlow[${T + i}], gx) - dot(uFlow[${i}], gy), dot(uFlow[${T + i}], gy) + dot(uFlow[${i}], gx));`)}
      o = vec4(way*mine, 0., 1.); }`;
  // Все размеры — в точках: на клетку приходится 5 × 5. Те же числа в fibres() из tools/dream/artist.py
  const PAINT = `${KIT.FRAG}${FIELD}${SOFT}${LOOK}
    uniform sampler2D uWay, uNoise;
    layout(std140) uniform P { mat4 a[${W * I}]; mat4 b[${W * W}]; mat4 c[${W}]; vec4 ea[${W}]; vec4 eb[${W}]; vec4 ec; };
    vec4 grain(vec2 p){ return textureLod(uNoise, (p + .5)/256., 0.)*2. - 1.; }
    vec2 turned(vec2 p, vec2 w){ return vec2(dot(p, w), p.y*w.x - p.x*w.y); }
    // Точку накрывают четыре мазка и плавно переходят друг в друга, внутри каждого волокна прямые
    vec4 strokes(vec2 g, vec2 size){
      vec4 sum = vec4(0.); float power = 0.; vec2 j = floor(g/15.);
      for (int k = 0; k < 4; k++) {
        vec2 n = j + vec2(k & 1, k >> 1), d = g - n*15., t = 1. - abs(d)/15.; t = t*t*(3. - 2.*t); float w = t.x*t.y;
        vec2 way = textureLod(uWay, n*15./(size*5.), 0.).xy; way /= sqrt(dot(way, way) + 1e-6);
        vec4 luck = texelFetch(uNoise, ivec2(n) & 255, 0); vec2 q = turned(d, way), s = luck.xy*255.;
        sum += w*vec4(grain(q/vec2(14., 2.) + s).r, grain(q/vec2(28., 4.) + s).g, grain(q/vec2(8., 1.3) + s).b, luck.z*2. - 1.); power += w*w;
      }
      return sum/sqrt(power); }
    void main(){
      vec2 uv = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y)/uRes, size = vec2(textureSize(uS0, 0)), g = uv*size*5.; ${MINE('uv')} prepare(uv, size);
      vec4 f[${I}]; f[0] = soft(uS0);
      if (uFine < .8) { outColor = vec4(look(clamp(f[0].rgb + .5, 0., 1.))*mine, 1.); return; } // на низком качестве хватает одного Сновидца
      vec4 y[${W}], z = ec;
${list(T - 1, (i) => `      f[${i + 1}] = soft(uS${i + 1});`)}
      f[${T}] = vec4(grain(g/1.5).r, grain(g/4. + 71.).g, grain(g/9. + 143.).b, grain(turned(g, vec2(.939373, .342898))/2.5 + 37.).a);
      f[${T + 1}] = strokes(g, size);
      for (int h = 0; h < ${W}; h++) { vec4 v = ea[h]; for (int i = 0; i < ${I}; i++) v += a[h*${I} + i]*f[i]; y[h] = max(v, 0.); }
      for (int h = 0; h < ${W}; h++) { vec4 v = eb[h]; for (int i = 0; i < ${W}; i++) v += b[h*${W} + i]*y[i]; z += c[h]*max(v, 0.); }
      outColor = vec4(look(clamp(f[0].rgb + .5 + z.rgb, 0., 1.))*mine, 1.);
    }`;

  // ---------- Сцена ----------
  const WAVES = [[1, 0], [0, 1], [1, 1], [2, -1], [-1, 2]]; // целые, поэтому на краях поля нет шва
  // Карта высот у каждого места — сумма трёх волн. Те же числа считает шейдер LAND
  const SEATS = 8, SHARP = 9, HILLS = [[1, 1], [2, -1], [1, 2]];
  const height = (v, x, y, t) => v.hills.reduce((q, m) => q + Math.sin(6.2832 * (m.x * x + m.y * y) + m.at + m.speed * t), 0) * 0.6;
  // Доля каждого места в клетке. Картины не смешиваются в одну сеть, а живут рядом: усреднённая сеть таких снов не видела и пачкает краски
  const LAND = `${KIT.HEAD}uniform vec4 uHill[${SEATS * 3}]; uniform float uBias[${SEATS}]; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
    void main(){
      vec2 p = gl_FragCoord.xy/uRes; p += .035*sin(6.2831853*(p.yx*2. + uTime*.012)) + .012*sin(6.2831853*(p.yx*5. - uTime*.017)); // берег неровный
      float v[${SEATS}], top = -1e9, sum = 0.;
      for (int i = 0; i < ${SEATS}; i++) { v[i] = uBias[i]; for (int k = 0; k < 3; k++) v[i] += .6*sin(6.2831853*dot(uHill[i*3 + k].xy, p) + uHill[i*3 + k].z); top = max(top, v[i]); }
      for (int i = 0; i < ${SEATS}; i++) { v[i] = max(exp((v[i] - top)*${SHARP}.) - .02, 0.); sum += v[i]; }
      o0 = vec4(v[0], v[1], v[2], v[3])/sum; o1 = vec4(v[4], v[5], v[6], v[7])/sum;
    }`;
  const PROGRAMS = {
    init: [`${KIT.HEAD}${OUTS}${CHANCE}void main(){\n${list(T, (i) => `o${i} = (chance(${i}u) - .5)*.2;`)}\n}`],
    grain: [`${KIT.HEAD}${CHANCE}out vec4 o; void main(){ o = chance(9u); }`],
    land: [LAND], step: [STEP], flow: [FLOW], paint: [PAINT],
    show: [KIT.FRAG + 'uniform sampler2D uTex; uniform float uShow; void main(){ outColor = vec4(texture(uTex, gl_FragCoord.xy/uRes).rgb*uShow, 1.); }'],
  };
  // Один холст со снами. rand — случайность сна, usual — доли картин, turn и pace — сила вихрей и скорость их движения.
  // Им пользуется и «Сон: сообщение» (scenes-dream-reader.js)
  function canvas(ctx, s, options) {
    const k = Math.sqrt(ctx.w / ctx.h), w = Math.round(CELLS * k), h = Math.round(CELLS / k);
    let start, usual, share, turn, waves, seats, n, half;
    if (!('phase' in s.pinned)) s.phase = 0; // краски у картин свои: сдвигаем их, только если попросили
    const layers = { layers: T, repeat: true };
    let now = ctx.target(w, h, layers), next = ctx.target(w, h, layers);
    const land = ctx.target(w, h, { layers: 2, repeat: true }), way = ctx.target(w, h), grain = ctx.target(256, 256, { repeat: true }), small = ctx.sized(1, { max: 720 });
    const field = () => ({ ...Object.fromEntries(now.texs.map((tex, i) => [`uS${i}`, { tex }])), uLand0: { tex: land.texs[0] }, uLand1: { tex: land.texs[1] } });

    // Новый сон на том же холсте: снова шум и свободные места
    function restart({ rand, start: from, usual: parts, share: get = () => usual, turn: power = () => 1, pace = 1 }) {
      start = from; usual = parts; share = get; turn = power; n = 0; half = false;
      waves = WAVES.map(([x, y]) => ({ x, y, at: rand() * 6.2832, speed: (rand() - 0.5) * 0.1 * pace }));
      // Места: у каждого своя картина и своя карта высот. Точкой владеет тот, чья карта в ней выше.
      // Случайные числа берём сразу для всех мест, чтобы они не зависели от ползунков
      seats = Array.from({ length: SEATS }, (_, i) => ({
        dream: -1, area: 0, bias: 0, flow: null, pick: { uPick0: [0, 1, 2, 3].map((c) => +(c === i)), uPick1: [0, 1, 2, 3].map((c) => +(c + 4 === i)) },
        hills: HILLS.map(([x, y]) => ({ x: rand() < 0.5 ? x : -x, y, at: rand() * 6.2832, speed: (rand() - 0.5) * 0.16 * pace })),
        blocks: seats ? seats[i].blocks : null,
      }));
      ctx.run('init', now, { uFrame: start }); ctx.run('grain', grain, { uFrame: start });
      settle(1); divide(0, 60);
    }
    const taken = () => seats.filter((v) => v.dream >= 0);
    function wish() { // чего просят ползунки; все на нуле — сон, выбранный сидом
      let v = share(); if (!v.some((x) => x > 0.001)) v = usual;
      const list = v.map((x, i) => [x, i]).filter(([x]) => x > 0.001).sort((a, b) => b[0] - a[0]).slice(0, SEATS), sum = list.reduce((q, [x]) => q + x, 0);
      return new Map(list.map(([x, i]) => [i, x / sum]));
    }
    function settle(speed) {
      const to = wish();
      for (const v of taken()) {
        v.area += ((to.get(v.dream) || 0) - v.area) * speed;
        if (!to.has(v.dream) && v.area < 0.01) v.dream = -1; else to.delete(v.dream);
      }
      for (const [dream, area] of to) { // новой картине — свободное место; если нет, подождёт, пока уйдёт прежняя
        const v = seats.find((x) => x.dream < 0); if (!v) break;
        const r = rule(DREAMS.map((_, i) => +(i === dream)));
        if (!v.blocks) v.blocks = { A: ctx.block(r.a.length), B: ctx.block(r.b.length), D: ctx.block(r.c.length), P: ctx.block(r.paint.length) };
        ctx.write(v.blocks.A, r.a); ctx.write(v.blocks.B, r.b); ctx.write(v.blocks.D, r.c); ctx.write(v.blocks.P, r.paint);
        Object.assign(v, { dream, area: speed === 1 ? area : 0.011, bias: speed === 1 ? 0 : -1.5, flow: r.flow });
      }
    }
    // Поднимаем и опускаем карты, пока площади не станут такими, как просят ползунки
    function divide(t, times) {
      const list = taken(), all = list.reduce((q, v) => q + v.area, 0);
      if (list.length > 1) {
        const high = list.map((v) => Float32Array.from({ length: 24 * 14 }, (_, i) => height(v, (i % 24 + 0.5) / 24, (Math.floor(i / 24) + 0.5) / 14, t)));
        for (; times > 0; times--) {
          const got = list.map(() => 0);
          for (let i = 0; i < 24 * 14; i++) {
            const e = list.map((v, j) => Math.exp((high[j][i] + v.bias) * SHARP)), sum = e.reduce((a, b) => a + b, 0); e.forEach((x, j) => { got[j] += x / sum / 336; });
          }
          list.forEach((v, j) => { v.bias += 0.12 * Math.max(-3, Math.min(3, Math.log((v.area / all + 0.002) / (got[j] + 0.002)))); });
          const mean = list.reduce((q, v) => q + v.bias, 0) / list.length; list.forEach((v) => { v.bias = Math.max(-6, Math.min(6, v.bias - mean)); });
        }
      }
      ctx.run('land', land, { uHill: { vec4: seats.flatMap((v) => v.hills.flatMap((q) => [q.x, q.y, q.at + q.speed * t, 0])) }, uBias: { float: seats.map((v) => (v.dream < 0 ? -99 : v.bias)) } });
    }
    restart(options);
    return {
      restart,
      step(t) {
        half = !half; if (half) return; // сеть живёт в 30 шагов в секунду
        settle(0.06); divide(t, 2); ctx.clear(next);
        const see = { uFrame: start + n++, uWave: { vec4: waves.flatMap((v) => [v.x, v.y, v.at + v.speed * t, turn()]) } }, from = field();
        for (const v of taken()) ctx.run('step', next, { ...see, ...v.pick }, from, { blocks: v.blocks, blend: 'add' });
        [now, next] = [next, now];
      },
      draw(out, show = 1) { // show — яркость: ею «Сон: сообщение» прячет смену снов
        const from = { ...field(), uWay: way, uNoise: grain };
        ctx.clear(way); ctx.clear(small);
        for (const v of taken()) ctx.run('flow', way, { uFlow: { vec4: v.flow }, ...v.pick }, from, { blend: 'add' });
        for (const v of taken()) ctx.run('paint', small, { uHue: s.phase, ...v.pick }, from, { blocks: v.blocks, blend: 'add' });
        ctx.run('show', out.color, { uShow: show }, { uTex: small });
      },
      facts() {
        const seen = taken().sort((a, b) => b.area - a.area), all = seen.reduce((q, v) => q + v.area, 0);
        return [seen.length > 1 ? `Вместе: ${seen.map((v) => `${DREAMS[v.dream].name} — ${Math.round(v.area / all * 100)} %`).join(', ')}` : DREAMS[seen[0].dream].name, `Клеток: ${(w * h).toLocaleString('ru')}, прошло шагов: ${n.toLocaleString('ru')}`];
      },
    };
  }
  window.DREAM_PAINT = { programs: PROGRAMS, canvas, half };

  KIT.push({ id: 'dream-paint', name: 'Сон: живопись', group: 'dream', duration: 60 }, PROGRAMS, (ctx, s) => {
    // Каждый третий сон — из двух картин
    const one = Math.floor(s.rand() * DREAMS.length), two = (one + 1 + Math.floor(s.rand() * (DREAMS.length - 1))) % DREAMS.length, part = s.rand() < 0.35 ? 0.3 + s.rand() * 0.4 : 1;
    const usual = DREAMS.map((_, i) => (i === one ? part : i === two ? 1 - part : 0));
    return canvas(ctx, s, { rand: s.rand, start: Math.floor(s.seed[0] * 4096), usual, share: () => DREAMS.map((d, i) => s.knob(d.key, usual[i])), turn: () => s.knob('swirl', 1) });
  });
})();
