// Сны нейросети: каждый нейрон — синус (SIREN). Показ — переливчатый шёлк: нити идут по линиям уровня ответа сети.
(function () {
  'use strict';
  // Первый слой: 3 матрицы (место и дрейф → 12 нейронов), три слоя по 9 матриц, сдвиги 4 × 3, выход 3 матрицы и сдвиг
  DREAM.net({
    id: 'dream-sines', name: 'Сон: шёлк из волн', hold: 4, morph: 12, blocks: [[12, 1], [108, 0.4], [12, 1.6], [12, 0.4], [1, 0.8]],
    body: `// Вместе со значением каждого нейрона несём его наклон по x и y: он нужен и свету, и сглаживанию, а fwidth дал бы квадратики 2 × 2
      struct Wave { vec4 v, x, y; };
      Wave wave(vec4 a, vec4 x, vec4 y){ vec4 c = cos(a); return Wave(sin(a), c*x, c*y); }
      Wave next(int i, int bias, Wave a, Wave b, Wave c, float k){
        return wave((mul(i, a.v) + mul(i + 4, b.v) + mul(i + 8, c.v))*k + uW[bias], (mul(i, a.x) + mul(i + 4, b.x) + mul(i + 8, c.x))*k, (mul(i, a.y) + mul(i + 4, b.y) + mul(i + 8, c.y))*k); }
      Wave first(int i, int bias, vec4 p, float f){ return wave(mul(i, p) + uW[bias], uW[i]*f, uW[i + 1]*f); }
      void main(){
        float f = uZoom*1.5, k = .35 + .85*uWild; vec4 p = vec4(sight()*f, .7*sin(uTime*.19) + .35*uBass, .7*cos(uTime*.14));
        Wave a = first(0, 120, p, f), b = first(4, 121, p, f), c = first(8, 122, p, f);
        for (int l = 0; l < 3; l++) { int i = 12 + l*36, s = 123 + l*3; Wave n = next(i, s, a, b, c, k), m = next(i + 12, s + 1, a, b, c, k); c = next(i + 24, s + 2, a, b, c, k); a = n; b = m; }
        vec4 o = mul(132, a.v) + mul(136, b.v) + mul(140, c.v) + uW[144], ox = mul(132, a.x) + mul(136, b.x) + mul(140, c.x), oy = mul(132, a.y) + mul(136, b.y) + mul(140, c.y);
        // Складки ткани и свет вдоль нитей
        vec2 g = vec2(ox.x, oy.x), h = g*.22; vec3 N = normalize(vec3(-h, 1.)), L = normalize(vec3(cos(uTime*.13 + 2.2), sin(uTime*.13 + 2.2), .9)), H = normalize(L + vec3(0, 0, 1));
        // На вершинах складок у нитей нет направления: там оно сходит на нет, иначе блик собирается в острую точку
        vec2 d = vec2(-g.y, g.x)/sqrt(dot(g, g) + 6.); float dif = max(dot(N, L), 0.), th = dot(d, H.xy), sheen = pow(max(1. - th*th, 0.), 18.)*pow(max(dot(N, H), 0.), 9.);
        // Два полотна с чуть разным шагом нитей. Нить мельче пикселя гаснет, а муар — биение двух полотен — считаем отдельно, он остаётся
        float A = 6.2831853*17.*o.x, B = A + 6.2831853*2.6*o.z; vec2 ga = 106.8*g, gb = ga + 16.3*vec2(ox.z, oy.z);
        float px = 1./uRes.y, fa = smoothstep(2.4, .9, length(ga)*px), fb = smoothstep(2.4, .9, length(gb)*px), fm = smoothstep(2.4, .9, length(gb - ga)*px);
        float thread = .5*(cos(A)*fa + cos(B)*fb), moire = cos(B - A)*fm;
        float hue = uPhase + o.y*.22; vec3 base = mix(palette(hue), bright(hue), .45), shot = bright(hue + .22 + .1*o.w);
        vec3 col = mix(base, shot, smoothstep(-.6, .9, moire*.6 + o.w*.5))*(.1 + .72*dif*dif)*(1. + .38*thread)*(1. + .24*moire);
        col += mix(shot, vec3(1), .2)*sheen*(.3 + .5*uBass)*(.4 + .6*fm)*(1. + .5*thread);
        // Светлые палитры придерживаем: в белом пятне не видно ни нитей, ни цвета
        outColor = vec4(col/(1. + .55*dot(col, vec3(.3, .55, .15))), 1.);
      }`,
    facts: () => ['48 нейронов в четырёх слоях, каждый — волна'],
  });
})();
