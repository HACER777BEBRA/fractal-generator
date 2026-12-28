// Шейдеры. Кадр собирается за четыре прохода:
//  1. фрактал  -> «высота» mu, ловушка, фаза            (RGBA32F)
//                 (тяжёлые формулы — не в каждой точке, см. uGRes)
//  2. цвет     -> палитра, рельеф, свечение границы,
//                 накопление с прошлыми кадрами (сглаживание) (RGBA16F)
//  3. bloom    -> цепочка уменьшений и увеличений        (RGBA16F)
//  4. вывод    -> тональная кривая, виньетка, затемнение
(function () {
  'use strict';

  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;

  const VERT = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2)*2. - 1., 0., 1.); }`;

  const MATH = `
uniform vec2 uRes, uJitter, uCenter, uOffset;
uniform mat2 uView;
uniform int uMaxIter;
out vec4 outColor;
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b){ return vec2(dot(a,b), a.y*b.x - a.x*b.y) / max(dot(b,b), 1e-20); }
vec2 cpow(vec2 z, float p){
  float r = length(z); if (r < 1e-12) return vec2(0);
  float a = atan(z.y, z.x)*p; return pow(r, p)*vec2(cos(a), sin(a));
}
vec2 csin(vec2 z){
  float y = clamp(z.y, -40., 40.);
  return vec2(sin(z.x)*cosh(y), cos(z.x)*sinh(y));
}
// Гладкий номер итерации: убегание за |z| = 1000 при степени p
float smoothIter(int n, float r2, float p){ return float(n) + 1. - log(.5*log(r2)/6.9077553)/log(p); }
// Доля шага, на которой величина пересекла порог (в логарифмической шкале)
float cross01(float a, float b, float lim){
  return clamp(log(lim/max(a,1e-20)) / log(max(b,1e-20)/max(a,1e-20)), 0., 1.);
}
`;

  const MAIN = `
void main(){
  vec2 uv = (gl_FragCoord.xy + uJitter - .5*uRes) / uRes.y;
  vec4 g = fractal(uOffset + uView*uv);
  if (!(g.x > -1e6 && g.x < 1e6)) g = vec4(-1., 0., 0., 0.);
  if (!(g.y > -1e6 && g.y < 1e6)) g.y = 0.;
  if (!(abs(g.z) < 1e6)) g.z = 0.;
  outColor = g;
}`;

  // Один шаг метода возмущений: отклонение d от опорной орбиты Z
  function deltaStep(f) {
    if (f.power === 3) return 'd = cmul(d, 3.*cmul(Z,Z) + 3.*cmul(Z,d) + cmul(d,d));';
    if (f.power === 4) return `{ vec2 Z2 = cmul(Z,Z), d2 = cmul(d,d);
        d = cmul(d, 4.*cmul(Z2,Z) + 6.*cmul(Z2,d) + 4.*cmul(Z,d2) + cmul(d2,d)); }`;
    const im = {
      'xy': 'Z.x*d.y + d.x*Z.y + d.x*d.y',
      '|xy|': 'diffabs(Z.x*Z.y, Z.x*d.y + d.x*Z.y + d.x*d.y)',
      '|x|y': 'diffabs(Z.x, d.x)*(Z.y + d.y) + abs(Z.x)*d.y',
      'x|y|': 'diffabs(Z.y, d.y)*(Z.x + d.x) + abs(Z.y)*d.x',
    }[f.im];
    let re = '(2.*Z.x + d.x)*d.x - (2.*Z.y + d.y)*d.y';
    if (f.absRe) re = `diffabs((Z.x - Z.y)*(Z.x + Z.y), ${re})`;
    return `d = vec2(${re}, ${(2 * f.sign).toFixed(1)}*(${im}));`;
  }

  // Строка 0 текстуры — орбита цели, строка 1 — орбита критической точки 0.
  // Когда |z| < |d|, точность падает: переходим на строку 1 (rebasing).
  // f.settles — ранний выход для множеств Жюлиа с притягивающим циклом: орбита нуля лежит
  // глубоко внутри, и точка, которая с ней слилась, уже точно не убежит.
  // mark — ранний выход для степеней 3 и 4: состояние повторилось в точности, значит, точка ходит по кругу и не убежит.
  // Для степени 2 проверка дороже выигрыша.
  const deepFractal = (f) => `
uniform sampler2D uOrbit;
uniform ivec2 uOrbitLen;
float diffabs(float c, float d){
  return c >= 0. ? (c + d >= 0. ? d : -(2.*c + d)) : (c + d > 0. ? 2.*c + d : -d);
}
vec4 fractal(vec2 p){
  vec2 dc = ${f.julia ? 'vec2(0)' : 'p'}, d = ${f.julia ? 'p' : 'vec2(0)'};
  int row = 0, i = 0;
  vec2 Z = texelFetch(uOrbit, ivec2(0,0), 0).xy;
  float trap = 1e9;${f.power > 2 ? ' vec2 mark = vec2(1e9); int wait = 32;' : ''}
  for (int n = 0; n < uMaxIter; n++) {
    ${deltaStep(f)}
    d += dc; i++;
    Z = texelFetch(uOrbit, ivec2(i,row), 0).xy;
    vec2 z = Z + d;
    float r2 = dot(z,z);
    trap = min(trap, r2);
    if (r2 > 1e6) return vec4(smoothIter(n, r2, ${f.power.toFixed(1)}), sqrt(trap), 0., 0.);
    ${f.settles ? 'if (row == 1 && uOrbitLen.y >= 4096 && dot(d,d) < 1e-10) break;' : ''}
    if (r2 < dot(d,d) || i >= (row == 0 ? uOrbitLen.x : uOrbitLen.y) - 1) {
      d = z; Z = vec2(0); row = 1; i = 0;
      ${f.power > 2 ? 'if (d == mark) break; if (n >= wait) { mark = d; wait = 2*n; }' : ''}
    }
  }
  return vec4(-1., sqrt(trap), 0., 0.);
}`;

  const SHADE = HEAD + `
uniform sampler2D uG, uHist;
uniform vec2 uRes, uGRes, uJitter; // uGRes — сколько точек посчитано на самом деле
uniform vec3 uPal[6];
uniform float uTime, uPhase, uDensity, uBlend;
uniform mat2 uRepM; uniform vec2 uRepT;
out vec4 outColor;

vec3 palette(float t){
  t = fract(t)*6.; int i = int(t); float f = t - float(i); f = f*f*(3. - 2.*f);
  return mix(uPal[i % 6], uPal[(i + 1) % 6], f);
}
vec4 G(ivec2 p){ return texelFetch(uG, clamp(p, ivec2(0), ivec2(uGRes) - 1), 0); }

void main(){
  // Ближайшая посчитанная точка и расстояние до неё в пикселях экрана
  float part = uGRes.y/uRes.y; vec2 at = gl_FragCoord.xy/uRes*uGRes - uJitter;
  ivec2 px = ivec2(floor(at)); vec2 off = (at - floor(at) - .5)/part;
  vec4 g = G(px);
  vec2 uv = (gl_FragCoord.xy - .5*uRes) / uRes.y;
  float la = uTime*.13 + 2.2;
  vec3 L = normalize(vec3(cos(la), sin(la), .85));
  vec3 col;

  if (g.x < 0.) {
    // Внутренность: приглушённый свет от орбитальной ловушки
    float t = clamp(g.y, 0., 2.);
    col = palette(t*.9 + uPhase + .15 + uTime*.01) * (.015 + .16*t*t);
  } else {
    vec4 l = G(px - ivec2(1,0)), r = G(px + ivec2(1,0)), b = G(px - ivec2(0,1)), u = G(px + ivec2(0,1));
    vec4 m = vec4(l.x, r.x, b.x, u.x);
    m = mix(m, vec4(g.x), lessThan(m, vec4(0.)));
    vec2 grad = .5*part*vec2(m.y - m.x, m.w - m.z);
    float gl = length(grad);
    // mu растёт примерно как log2(1/расстояние), отсюда расстояние до границы в пикселях
    float dist = 1.4427 / max(gl, 1e-6);
    float k = uRes.y / 1000.;

    float t = sqrt(g.x + 1.)*uDensity + g.z + uPhase + uTime*.012;
    col = palette(t);

    // Рельеф и блик
    vec2 slope = grad*k*9.; slope /= 1. + .55*length(slope);
    vec3 N = normalize(vec3(-slope, 1.));
    float dif = max(dot(N, L), 0.);
    float spec = pow(max(dot(N, normalize(L + vec3(0,0,1))), 0.), 42.);
    col = col*(.12 + .62*dif) + vec3(1., .95, .88)*spec*.14;

    // Фон вдали от фрактала гасим, чтобы силуэт светился на тёмном
    col *= 1. - exp(-max(g.x, 0.)*.09);

    // Светящаяся кромка: ореол и яркая нить
    vec3 glow = palette(t + .42) + .03;
    glow = max(mix(vec3(dot(glow, vec3(.3,.5,.2))), glow, 1.6), 0.);
    glow /= max(max(glow.r, max(glow.g, glow.b)), .2);
    col += glow*(.3*exp(-dist/(12.*k)) + .8*exp(-dist/(2.2*k)));
    // Детали мельче пикселя: ровный свет вместо шума
    vec3 fill = palette(t*.35 + uPhase + .42);
    col = mix(col, fill*.3 + glow*.06, smoothstep(2.2, .4, dist)*.85);
  }
  col = min(col, vec3(6.));

  // Накопление: прошлый кадр сдвигаем вслед за камерой
  vec2 q = (uRepM*uv + uRepT)*uRes.y/uRes + .5;
  if (uBlend < 1. && all(greaterThan(q, vec2(0))) && all(lessThan(q, vec2(1))))
  {
    // чем дальше посчитанная точка, тем меньше ей веры: детали копятся за несколько кадров
    float trust = part > .999 ? 1. : min(1.25*exp(-2.2*dot(off, off)), 1.);
    vec3 was = texture(uHist, q).rgb; // испорченная точка (не число) иначе осталась бы в накоплении навсегда
    if (was.r + was.g + was.b >= 0. && was.r + was.g + was.b < 1e4) col = mix(was, col, uBlend*trust);
  }
  outColor = vec4(col, 1.);
}`;

  const DOWN = HEAD + `
uniform sampler2D uTex; uniform vec2 uTexel, uRes, uCrop; uniform float uFirst; out vec4 outColor; // uCrop — видимая в окне доля картинки
void main(){
  vec2 q = .5 + (gl_FragCoord.xy/uRes - .5)*uCrop;
  vec3 c = texture(uTex, q).rgb*.5;
  c += .125*(texture(uTex, q + uTexel*vec2(1,1)).rgb + texture(uTex, q + uTexel*vec2(-1,1)).rgb
           + texture(uTex, q + uTexel*vec2(1,-1)).rgb + texture(uTex, q + uTexel*vec2(-1,-1)).rgb);
  if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.2, 1.1, l);
    if (!(c.r + c.g + c.b >= 0. && c.r + c.g + c.b < 1e4)) c = vec3(0); } // одна испорченная точка через свечение погасила бы весь экран
  outColor = vec4(c, 1.);
}`;

  const UP = HEAD + `
uniform sampler2D uTex; uniform vec2 uTexel, uRes; out vec4 outColor;
void main(){
  vec2 q = gl_FragCoord.xy/uRes; vec3 c = vec3(0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    c += texture(uTex, q + uTexel*vec2(x,y)).rgb * float((2 - abs(x))*(2 - abs(y)));
  outColor = vec4(c/16., 1.);
}`;

  // Сборка: свечение, отклик на музыку, растворение прошлой сцены в новой
  const MIX = HEAD + `
uniform sampler2D uTex, uBloom, uOld; uniform vec2 uRes, uCrop; uniform float uMix, uOldScale, uTime, uBass, uBeat, uGlow; out vec4 outColor;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime)*43758.5453); }
float blob(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3. - 2.*f);
  return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + 1.), f.x), f.y); }
void main(){
  vec2 q = gl_FragCoord.xy/uRes, z = .5 + (q - .5)*(1. - .014*uBeat);
  vec3 c = (texture(uTex, .5 + (z - .5)*uCrop).rgb + texture(uBloom, z).rgb*(.4 + .35*uBass)*uGlow)*(1. + .22*uBeat);
  if (uMix < 1.) {
    vec2 p = (q - .5)*vec2(uRes.x/uRes.y, 1.)*3.;
    float n = .65*blob(p + 7.) + .35*blob(p*2.7), k = smoothstep(0., 1., uMix*1.9 - .9*n);
    vec3 o = texture(uOld, .5 + (q - .5)*uOldScale).rgb;
    c = mix(o, c, k) + (o + c)*k*(1. - k)*.35; // граница растворения слегка светится
  }
  outColor = vec4(c, 1.);
}`;

  const FINAL = HEAD + `
uniform sampler2D uTex; uniform vec2 uRes; out vec4 outColor;
float hash(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
void main(){
  vec2 q = gl_FragCoord.xy/uRes, v = q - .5;
  vec3 c = texture(uTex, q).rgb*(1. - .75*dot(v,v))*1.1;
  c = clamp(c*(2.51*c + .03)/(c*(2.43*c + .59) + .14), 0., 1.);
  c = pow(c, vec3(1./2.2));
  outColor = vec4(c + (hash(gl_FragCoord.xy) - .5)/255., 1.);
}`;

  window.SHADERS = {
    VERT, SHADE, DOWN, UP, MIX, FINAL,
    fractal: (f) => HEAD + MATH + (f.deep ? deepFractal(f) : f.glsl) + MAIN,
  };
})();
