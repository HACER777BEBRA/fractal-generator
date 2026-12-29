// Общие детали для всех сцен, кроме приближаемых фракталов.
//
// Сцена: { id, name, group, duration, programs, create(ctx, s) }
//   programs — { имя: [фрагментный, вершинный?] }, компилируются заранее
//   create() возвращает { step(t)?, draw(out), warm: [число шагов, шаг(i)]?, facts()? }
//     warm — разгон до показа, facts() — строки «сейчас на экране» для панели
//   ресурсы из ctx.target() и ctx.data() освобождает main.js
//   s.rand() — случайные числа показа (не Math.random: иначе избранное не повторится)
//   s.knob(ключ, обычное значение, имена?) — число, которое можно менять в «Параметрах»; список — в knobs.js
//   s.view — поворот мышью [вбок, вверх] в радианах, в шейдерах uGaze; у сцены должно быть поле turns
//   fly: true — камерой управляет человек: create() возвращает ещё fly(dt, input, paused), go(i), stops, stop и busy()
//   pen: 'что рисовать' — по сцене можно рисовать: create() возвращает ещё pen(kind, x, y)
//   glow: 0.2 — доля обычного свечения: для сцен, где важны чёткие края
//   s.link(p) — подставить в p то, что выбрано в «Параметрах»
(function () {
  'use strict';

  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 uRes; uniform float uTime, uPhase, uFrame, uBass, uTreble, uFine; uniform vec2 uSeed; uniform vec3 uPal[6];
vec3 palette(float t){
  t = fract(t)*6.; int i = int(t); float f = t - float(i); f = f*f*(3. - 2.*f);
  return mix(uPal[i % 6], uPal[(i + 1) % 6], f);
}
// Цвет палитры без тёмных провалов — для всего, что светится
vec3 bright(float t){ vec3 c = palette(t) + .03; return c / max(max(c.r, max(c.g, c.b)), .3); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
`;
  const FRAG = HEAD + `out vec4 outColor;
#define UV ((gl_FragCoord.xy - .5*uRes)/uRes.y)
`;

  // Генератор случайных чисел на пиксель и кадр
  const RANDOM = `
uint st;
float rnd(){ st = st*747796405u + 2891336453u; uint w = ((st >> ((st >> 28u) + 4u)) ^ st)*277803737u;
  return float((w >> 22u) ^ w)/4294967296.; }
void seedRandom(){ uvec2 p = uvec2(gl_FragCoord.xy); st = p.x*1973u + p.y*9277u + uint(uFrame)*26699u; rnd(); st ^= p.y*7919u; rnd(); }
vec2 disc(){ float a = rnd()*6.2831853, r = sqrt(rnd()); return r*vec2(cos(a), sin(a)); }
`;

  const NOISE = `
uvec3 pcg(uvec3 v){ v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
  v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v; }
vec3 hash3(vec3 p){ return vec3(pcg(uvec3(ivec3(p) + 65536)))/4294967295.; }
float corner(vec3 i, vec3 f, vec3 o){ return dot(hash3(i + o)*2. - 1., f - o); }
float noise(vec3 p){
  vec3 i = floor(p), f = p - i, u = f*f*f*(f*(f*6. - 15.) + 10.); vec2 e = vec2(0,1);
  return mix(mix(mix(corner(i,f,e.xxx), corner(i,f,e.yxx), u.x), mix(corner(i,f,e.xyx), corner(i,f,e.yyx), u.x), u.y),
             mix(mix(corner(i,f,e.xxy), corner(i,f,e.yxy), u.x), mix(corner(i,f,e.xyy), corner(i,f,e.yyy), u.x), u.y), u.z);
}
float fbm(vec2 p, float z, int oct){
  float s = 0., a = .5;
  for (int i = 0; i < oct; i++) { s += a*noise(vec3(p, z)); p = rot(.62)*p*2.03 + 17.3; z += 5.1; a *= .5; }
  return s;
}
`;

  // Рельеф и свечение. Вход: x — высота, y — цвет, z — яркость, w — собственный свет
  const LIT = FRAG + `
uniform sampler2D uG; uniform float uRelief;
vec4 G(ivec2 p){ return texelFetch(uG, clamp(p, ivec2(0), ivec2(uRes) - 1), 0); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 g = G(p);
  vec2 s = vec2(G(p + ivec2(1,0)).x - G(p - ivec2(1,0)).x, G(p + ivec2(0,1)).x - G(p - ivec2(0,1)).x)*.5*uRes.y*uRelief;
  s /= 1. + .4*length(s);
  vec3 N = normalize(vec3(-s, 1.)), L = normalize(vec3(cos(uTime*.13 + 2.2), sin(uTime*.13 + 2.2), .85));
  vec3 c = palette(g.y)*g.z*(.15 + .85*max(dot(N, L), 0.));
  c += vec3(1., .95, .88)*pow(max(dot(N, normalize(L + vec3(0,0,1))), 0.), 40.)*min(max(c.r, max(c.g, c.b))*.5, .2);
  c += bright(g.y + .12)*g.w;
  outColor = vec4(min(max(c, 0.), 6.), 1.);
}`;

  // Плотность точек -> свет. Яркость нормируется по средней плотности кадра.
  const TONE = FRAG + `
uniform sampler2D uTex; uniform float uGain, uGamma, uBright;
void main(){
  vec2 q = gl_FragCoord.xy/uRes;
  float avg = max(textureLod(uTex, vec2(.5), 14.).a, 1e-6);
  vec4 a = textureLod(uTex, q, 0.), b = textureLod(uTex, q, 1.5);
  a = mix(b, a, smoothstep(0., 2., b.a/avg)*.7 + .3); // редкие точки слегка размываем
  float v = log(1. + a.a/avg*uGain)/log(1. + 40.*uGain);
  outColor = vec4(min(a.rgb/max(a.a, 1e-6)*pow(v, uGamma)*uBright, vec3(6.)), 1.);
}`;

  const FADE = FRAG + 'void main(){ outColor = vec4(0); }';

  // Плавное увеличение маленькой сетки до экрана (B-сплайн)
  const BICUBIC = `
vec4 bicubic(sampler2D t, vec2 q){
  vec2 sz = vec2(textureSize(t, 0)), p = q*sz - .5, i = floor(p), f = p - i;
  vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4. - 6.*f*f + 3.*f*f*f)/6., w3 = f*f*f/6., w2 = 1. - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, x0 = (i - .5 + w1/a)/sz, x1 = (i + 1.5 + w3/b)/sz;
  return (texture(t, x0)*a.x + texture(t, vec2(x1.x, x0.y))*b.x)*a.y
       + (texture(t, vec2(x0.x, x1.y))*a.x + texture(t, x1)*b.x)*b.y;
}
`;

  // Чётное обновление состояния: читаем a, пишем b, меняем местами
  const swap = (make) => { const p = { a: make(), b: make() }; p.flip = () => { [p.a, p.b] = [p.b, p.a]; }; return p; };

  window.SCENES = [];
  const push = (d, programs, create) => SCENES.push({ id: d.id, name: d.name, group: d.group, duration: d.duration || 45, turns: d.turns, fly: d.fly, pen: d.pen, glow: d.glow, programs, create });

  // ---------- Заготовки сцен. params(s) — числа показа, tick(p, t) меняет их по ходу ----------
  // Картинка-формула. relief — через LIT, part — считать в уменьшенном размере
  function plate(d) {
    push(d, {
      field: [FRAG + NOISE + d.body], ...(d.relief ? { lit: [LIT] } : {}),
      ...(d.part ? { grow: [FRAG + BICUBIC + 'uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes; vec4 a = texture(uTex, q), b = bicubic(uTex, q); outColor = ' + (d.relief ? 'b' : 'vec4(max(a + (a - b)*.5, 0.).rgb, 1.)') + '; }'] } : {}),
    }, (ctx, s) => {
      const p = s.link(d.params ? d.params(s) : {});
      const small = d.part ? ctx.sized(d.part) : null;
      return {
        facts: d.facts && (() => d.facts(p, s.age)),
        draw(out) {
          if (d.tick) { d.tick(p, s.age); s.link(p); }
          ctx.run('field', small || (d.relief ? out.g : out.color), { uSeed: s.seed, ...p });
          if (small) ctx.run('grow', d.relief ? out.g : out.color, {}, { uTex: small });
          if (d.relief) ctx.run('lit', out.color, { uRelief: d.relief }, { uG: out.g });
        },
      };
    });
  }

  // Клеточная сетка: init, step (at(dx, dy) — сосед, края замкнуты), look
  const CELLS = FRAG + RANDOM + NOISE + `uniform sampler2D uTex; ivec2 me, dim;
vec4 at(int x, int y){ return texelFetch(uTex, (me + ivec2(x,y) + dim) % dim, 0); }
#define BEGIN me = ivec2(gl_FragCoord.xy); dim = ivec2(uRes); vec4 c = at(0,0);
`;
  function grid(d) {
    push(d, {
      init: [FRAG + RANDOM + NOISE + d.init], step: [CELLS + d.step],
      look: [FRAG + BICUBIC + NOISE + 'uniform sampler2D uTex;\n' + d.look], ...(d.relief ? { lit: [LIT] } : {}),
    }, (ctx, s) => {
      const h = d.h, w = d.square ? h : Math.round(h * ctx.w / ctx.h), p = s.link(d.params ? d.params(s) : {});
      const f = swap(() => ctx.target(w, h, { full: true, linear: true, repeat: !d.square }));
      let n = Math.floor(s.rand() * 5e4) * 2, debt = 0;
      ctx.run('init', f.a, { uSeed: s.seed, uFrame: n, ...p });
      const go = (t) => { ctx.run('step', f.b, { uSeed: s.seed, uFrame: ++n, ...p }, { uTex: f.a }, { time: t }); f.flip(); };
      return {
        warm: d.warm ? [Math.ceil(d.warm / 8), () => { for (let i = 0; i < 8; i++) go(0); }] : null,
        facts: d.facts && (() => d.facts(p, s.age, w, h)),
        step(t) { if (d.tick) { d.tick(p, t); s.link(p); } for (debt += d.rate || p.rate || 1; debt >= 1; debt--) go(t); },
        draw(out) {
          ctx.run('look', d.relief ? out.g : out.color, { uSeed: s.seed, ...p }, { uTex: f.a });
          if (d.relief) ctx.run('lit', out.color, { uRelief: d.relief }, { uG: out.g });
        },
      };
    });
  }

  // Ломаная: fill(a, t, p, asp) пишет в a по 4 числа на точку: x, y, цвет, толщина (0 — разрыв)
  function polyline(d) {
    push(d, {
      back: [FRAG + 'void main(){ outColor = vec4(palette(uPhase + .05)*.03*(1. - dot(UV, UV)), 1.); }'],
      line: [FRAG + `in vec2 vAt; in float vLen, vHue, vR, vK; void main(){ float d = length(vec2(vAt.x - clamp(vAt.x, 0., vLen), vAt.y))/vR; float a = smoothstep(1., .75, d)*vK;
          vec3 c = palette(vHue)*.5 + bright(vHue)*(.12 + .5*(1. - d*d)); outColor = vec4(c*a, a); }`,
        HEAD + `uniform sampler2D uState; out vec2 vAt; out float vLen, vHue, vR, vK;
        vec4 point(int i){ int w = textureSize(uState, 0).x; return texelFetch(uState, ivec2(i % w, i / w), 0); }
        void main(){ int i = gl_VertexID/6, k = gl_VertexID % 6; vec4 a = point(i), b = point(i + 1); vec2 o = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5 ? 1. : -1.);
          vec2 d = b.xy - a.xy; vLen = length(d); d = vLen > 1e-7 ? d/vLen : vec2(1,0); float r = min(a.w, b.w), pix = 1.2/uRes.y; vK = min(r/pix, 1.); vR = max(r, pix); vHue = a.z;
          vAt = vec2(mix(-vR, vLen + vR, o.x), o.y*vR); vec2 p = a.xy + d*vAt.x + vec2(-d.y, d.x)*vAt.y; if (a.w <= 0. || b.w <= 0.) p = vec2(9);
          gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
    }, (ctx, s) => {
      const n = d.count, h = Math.ceil((n + 1) / 256), a = new Float32Array(256 * h * 4), p = s.link(d.params ? d.params(s) : {});
      const uState = ctx.data(256, h, a);
      return {
        facts: d.facts && (() => d.facts(p, s.age)),
        draw(out) {
          d.fill(a, s.age, p, ctx.w / ctx.h, ctx.audio); ctx.write(uState, a);
          ctx.run('back', out.color);
          ctx.run('line', out.color, {}, { uState }, { blend: 'over', tris: (n - 1) * 6 });
        },
      };
    });
  }

  // ---------- Много мелких фигур из чисел JS. Координаты: y от −0,5 до 0,5, x — в тех же единицах ----------
  // Список по 8 чисел на фигуру; send() отправляет его видеокарте
  function figures(ctx, max) {
    const h = Math.ceil(max / 256), a = new Float32Array(2048 * h), tex = ctx.data(512, h, a);
    // Числа по одному, а не массивом: put вызывают тысячи раз за кадр
    return { a, tex, max, put(i, p, q, r, s, t, u, v, w) { i *= 8; a[i] = p; a[i + 1] = q; a[i + 2] = r; a[i + 3] = s; a[i + 4] = t; a[i + 5] = u; a[i + 6] = v; a[i + 7] = w; }, send() { ctx.write(tex, a); return tex; } };
  }
  const CORNER = `uniform sampler2D uState; flat out vec4 vA, vB; out vec2 vAt;
void place(vec2 p){ gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }
vec2 fetch(){ int id = gl_VertexID/6, k = gl_VertexID % 6; ivec2 at = ivec2(id % 256*2, id/256); vA = texelFetch(uState, at, 0); vB = texelFetch(uState, at + ivec2(1,0), 0);
  return vec2(k == 1 || k == 2 || k == 4 ? 1. : -1., k == 2 || k == 4 || k == 5 ? 1. : -1.); }
`;
  // Отрезки: [x, y, толщина, a], [x, y, толщина, b]. В body: dist — до оси, r — толщина здесь, way — доля пути, cover — закраска
  const strokes = (body, wide = '1.') => [FRAG + NOISE + `flat in vec4 vA, vB; in vec2 vAt; flat in float vLen, vWide; void main(){
  float way = clamp(vAt.x/max(vLen, 1e-6), 0., 1.), r = mix(vA.z, vB.z, way)*vWide, pix = 1./uRes.y, dist = length(vec2(vAt.x - clamp(vAt.x, 0., vLen), vAt.y)), cover = smoothstep(r + .8*pix, r - .8*pix, dist)*min(1., r/pix*1.4);
  ${body} }`,
  HEAD + CORNER + `flat out float vLen, vWide; void main(){ vec2 o = fetch(), d = vB.xy - vA.xy; vLen = length(d); d = vLen > 1e-6 ? d/vLen : vec2(1,0); vWide = ${wide};
  float r = max(vA.z, vB.z)*vWide; if (r <= 0.) { gl_Position = vec4(9); return; } r += 1.5/uRes.y; vAt = vec2(o.x < 0. ? -r : vLen + r, o.y*r); place(vA.xy + d*vAt.x + vec2(-d.y, d.x)*vAt.y); }`];
  // Квадраты: [x, y, угол, размер], [четыре своих числа]. move может менять p, turn и size
  const sprites = (body, move = '', extra = '') => [FRAG + NOISE + `flat in vec4 vA, vB; in vec2 vAt; flat in float vPix; ${extra.replace(/\bout\b/g, 'in')} void main(){ vec2 u = vAt; float pix = vPix; ${body} }`,
    HEAD + CORNER + `flat out float vPix; ${extra} void main(){ vec2 o = fetch(), p = vA.xy; float turn = vA.z, size = vA.w; ${move} vAt = o; vPix = 1./max(size*uRes.y, .01);
  if (size <= 0.) gl_Position = vec4(9); else place(p + o.x*size*vec2(cos(turn), sin(turn)) + o.y*size*vec2(-sin(turn), cos(turn))); }`];

  // Подписи. Буквы один раз рисует браузер системным шрифтом в сетку CELL × CELL, дальше это обычные картинки.
  // Нужен новый знак — добавьте в CHARS
  const CHARS = ' 0123456789АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюяё.,:+−—?%×', CELL = 48, COLS = 12, EM = 34;
  let font = null;
  function alphabet() {
    if (font) return font;
    const c = Object.assign(document.createElement('canvas'), { width: CELL * COLS, height: CELL * Math.ceil(CHARS.length / COLS) }), g = c.getContext('2d', { willReadFrequently: true }), glyphs = {};
    g.font = `600 ${EM}px "Segoe UI", Roboto, system-ui, sans-serif`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    [...CHARS].forEach((ch, i) => { glyphs[ch] = [i, g.measureText(ch).width / EM]; g.fillText(ch, (i % COLS + 0.5) * CELL, (Math.floor(i / COLS) + 0.5) * CELL); });
    const d = g.getImageData(0, 0, c.width, c.height).data, a = new Float32Array(d.length); for (let i = 0; i < d.length; i += 4) a[i] = d[i + 3] / 255;
    return (font = { a, glyphs, w: c.width, h: c.height });
  }
  // Программа для подписей: color — цвет буквы, в vB.y лежит tint из say(). Девять проб на пиксель: иначе мелкие буквы рябят
  const letter = (color = 'vec3(.86)', extra = '') => sprites(`vec2 at = (vec2(u.x, -u.y)*.5 + .5)*${CELL}., o = vec2(mod(vB.x, ${COLS}.), floor(vB.x/${COLS}.))*${CELL}.; float wide = pix*${CELL / 2}., m = 0.;
    for (int k = 0; k < 9; k++) { vec2 q = clamp(at + (vec2(k % 3, k/3) - 1.)*wide/3. - .5, 0., ${CELL - 1.001}), i = floor(q), f = q - i; ivec2 b = ivec2(o + i);
      m += mix(mix(texelFetch(uFont, b, 0).r, texelFetch(uFont, b + ivec2(1,0), 0).r, f.x), mix(texelFetch(uFont, b + ivec2(0,1), 0).r, texelFetch(uFont, b + ivec2(1,1), 0).r, f.x), f.y)/9.; }
    vec3 c = ${color}; outColor = vec4(c*m*vB.z, m*min(1., vB.z));`, '', extra + 'uniform sampler2D uFont;\n');
  // Писарь: say() копит подписи, draw() рисует их программой letter. side: −1 — от x вправо, 0 — посередине, 1 — до x.
  // Длинная подпись сжимается до ширины fit
  function writer(ctx, wide, max = 512) {
    const F = alphabet(), list = figures(ctx, max), tex = ctx.data(F.w, F.h, F.a), blank = F.glyphs[' ']; let n = 0;
    const width = (text) => { let w = 0; for (const ch of text) w += (F.glyphs[ch] || blank)[1]; return w; };
    return {
      say(text, x, y, h, tint = 0, light = 1, side = 0, fit = wide) {
        const w = width(text), z = Math.min(h, fit / w); x -= w * z * (side + 1) / 2;
        for (const ch of text) { const [i, a] = F.glyphs[ch] || blank; if (i && n < max) list.put(n++, x + a * z / 2, y, 0, z * CELL / EM / 2, i, tint, light, 0); x += a * z; }
      },
      // То же по центру, но если фраза не влезает, делит её на две строки: на телефоне одна вышла бы слишком мелкой
      wrap(text, x, y, h, tint = 0, light = 1) {
        if (width(text) * h * 0.8 <= wide) return this.say(text, x, y, h, tint, light);
        let cut = -1; for (let i = 0; i < text.length; i++) if (text[i] === ' ' && Math.abs(i - text.length / 2) < Math.abs(cut - text.length / 2)) cut = i;
        this.say(text.slice(0, cut), x, y, h, tint, light); this.say(text.slice(cut + 1), x, y - h * 1.2, h, tint, light);
      },
      draw(name, out) { ctx.run(name, out, {}, { uState: list.send(), uFont: tex }, { blend: 'over', tris: n * 6 }); n = 0; },
    };
  }

  // Название ноты по частоте
  const NOTES = ['до', 'до-диез', 'ре', 'ре-диез', 'ми', 'фа', 'фа-диез', 'соль', 'соль-диез', 'ля', 'ля-диез', 'си'];
  const note = (hz) => NOTES[((Math.round(12 * Math.log2(hz / 440)) + 9) % 12 + 12) % 12];

  window.KIT = { note, figures, strokes, sprites, letter, writer, HEAD, FRAG, RANDOM, NOISE, LIT, TONE, FADE, BICUBIC, swap, push, plate, grid, polyline };
})();
