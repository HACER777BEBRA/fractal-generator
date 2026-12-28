// Живая клетка: растёт, возит грузы, делится. Камерой внутри неё можно управлять.
//
// Как устроен кадр:
//   grid    — объёмная сетка вокруг клетки (атлас слоёв): до каких тел из uPrim ближе всего в каждой ячейке
//   march   — крупные органеллы лучами; сетка избавляет от перебора всех тел на каждом шаге
//   resolve — накопление прошлых кадров, show — увеличение до экрана (как в KIT.space)
//   items   — тонкое и мелкое поверх: трубочки, пузырьки, моторы, молекулы. Глубину сверяют с march
//
// Масштаб: 1 единица — около 3,3 мкм, радиус клетки перед делением 3 единицы (поперечник 20 мкм).
(function () {
  'use strict';
  const { HEAD, FRAG, NOISE, RESOLVE, SHOW, halton, frameOf, V, push, swap } = KIT;
  const { add, dot, cross, norm } = V;

  // ---------- Расписание жизни, с. Настоящие сутки сжаты, а деление (около часа) растянуто ----------
  const S0 = 45, G2 = 72, PRO = 88, BREAK = 100, PLATE = 110, PART = 117, TELO = 128, CUT = 146, END = 152, START = 10;
  const CHROMS = 12, G = 72, TILES = 9, MOST = 200, ITEMS = 2560, PORES = 900, JOINTS = 12; // JOINTS — звеньев в трубочке
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ramp = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], size = (a) => Math.hypot(a[0], a[1], a[2]);
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const side = (n) => norm(cross(n, Math.abs(n[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])); // какой-нибудь перпендикуляр

  // ---------- Шейдеры ----------
  // Краска органеллы: оттенок из палитры, а яркость выровнена. Иначе в одних палитрах органелла была бы чёрной, в других — слепила
  const INK = `
vec3 ink(float t){ vec3 c = palette(uPhase + t) + .006; c /= max(c.r, max(c.g, c.b)); return c*.34/(.2 + dot(c, vec3(.25, .6, .15))); }
`;
  const COMMON = `
uniform sampler2D uPrim, uGrid; uniform vec3 uBox, uSize; // угол и размеры сетки
const int G = ${G}, TILES = ${TILES};
// Изогнутая капсула. d — до поверхности без мелкого рельефа; h — место вдоль оси, q — от оси
float body(vec3 p, int i, out vec4 A, out vec4 B, out vec4 C, out float h, out vec3 q, out float len){
  A = texelFetch(uPrim, ivec2(0, i), 0); B = texelFetch(uPrim, ivec2(1, i), 0); C = texelFetch(uPrim, ivec2(2, i), 0);
  vec3 ba = B.xyz - A.xyz, pa = p - A.xyz; float bb = max(dot(ba, ba), 1e-6); len = sqrt(bb); h = clamp(dot(pa, ba)/bb, 0., 1.);
  q = pa - C.xyz*4.*h*(1. - h) - ba*h; return (length(q) - A.w)/(1. + 1.2*length(C.xyz)/max(len, .05)); }
`;
  // Слой сетки: ближайшее расстояние, расстояние до шестого тела и номера пяти ближайших
  const GRID = FRAG + COMMON + `uniform float uCount;
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy); ivec3 c = ivec3(px % G, px.y/G*TILES + px.x/G); vec3 p = uBox + (vec3(c) + .5)/float(G)*uSize;
  float d[6]; int id[6]; for (int k = 0; k < 6; k++) { d[k] = 9.; id[k] = 255; }
  vec4 A, B, C; float h, len; vec3 q;
  for (int i = 0; i < int(uCount); i++) { float x = body(p, i, A, B, C, h, q, len) - .012; int n = i; if (x >= d[5]) continue;
    for (int k = 0; k < 6; k++) if (x < d[k]) { float t = d[k]; int m = id[k]; d[k] = x; id[k] = n; x = t; n = m; } }
  outColor = vec4(d[0], d[5], float(id[0] + id[1]*256 + id[2]*65536), float(id[3] + id[4]*256));
}`;

  const MARCH = FRAG + NOISE + INK + COMMON + `
uniform vec3 uCam, uAxis, uGolN[2]; uniform mat3 uRot; uniform vec2 uJitter; uniform float uFov, uNear, uChrom, uCore, uShut, uFog;
uniform vec4 uNuc[2], uGol[2], uEr[2], uCen[2], uCell, uMate, uHits[4]; uniform vec2 uEnv;
bool plain = false; // тела сплошные: для нормалей снаружи, иначе издалека сквозь стенку проступает нутро
int kind; float tone; // что задел луч и оттенок: 1 митохондрия, 2 её нутро, 3 лизосома, 4 хромосома, 5 оболочка ядра, 6 хроматин, 7 ядрышко, 8 ЭПС, 9 Гольджи, 10 центриоль
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.)/k; return min(a, b) - h*h*k*.25; }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
void take(inout float d, float x, int k, float t){ if (x < d) { d = x; kind = k; tone = t; } }

// Мембрана клетки: один шар, при делении — два с перетяжкой
float cell(vec3 p){
  float d = smin(length(p - uAxis*uCell.x) - uCell.y, length(p + uAxis*uCell.x) - uCell.y, uCell.z);
  return d + uCell.w*(sin(p.x*1.7 + uTime*.5)*sin(p.y*1.9 + 1. + uTime*.37) + .5*sin(p.z*2.3 + p.x + uTime*.43)); }

void prim(vec3 p, int i, inout float d){
  vec4 A, B, C; float h, len; vec3 q; float x = body(p, i, A, B, C, h, q, len), r = A.w, at = h*len; int k = int(B.w);
  if (k == 1) { x += .005*sin(at*31. + C.w*60.) + .003*sin(q.x*50. + q.y*43.);
    if (plain || x > -.004) take(d, x, 1, C.w);
    else { // внутри: складки внутренней мембраны (кристы), все растут примерно с одной стороны, вдоль другой остаётся проход
      vec3 e = normalize(cross(B.xyz - A.xyz, vec3(.31, .9, .22))), f = normalize(cross(B.xyz - A.xyz, e)); float s = (at + .12*dot(q, e))/.06, n = floor(s), a = C.w*9. + sin(n*1.7);
      take(d, min(-x - .008, smax(abs(fract(s) - .5)*.06 - .007, dot(q, e*cos(a) + f*sin(a)) - r*.05, .01)), 2, C.w); } }
  else if (k == 3) { x += .012*sin(q.x*31. + C.w*40.)*sin(q.y*29.)*sin(q.z*33.); take(d, plain || x > -.006 ? x : -x - .012, 3, C.w); }
  else { x += r*.13*sin(at/r*4.2 + atan(q.y, q.x)*2.); take(d, x*.85, 4, C.w); }
}
float prims(vec3 p){
  vec3 g = (p - uBox)/uSize; if (any(lessThan(g, vec3(0))) || any(greaterThanEqual(g, vec3(1)))) return .1;
  ivec3 c = ivec3(g*float(G)); vec4 t = texelFetch(uGrid, ivec2(c.z % TILES, c.z/TILES)*G + c.xy, 0);
  float e = length(p - uBox - (vec3(c) + .5)/float(G)*uSize), d = t.x - e; if (d > .05) return d;
  d = max(t.y - e, .012); int a = int(t.z), b = int(t.w);
  for (int k = 0; k < 5; k++) { int i = k < 3 ? (a >> (8*k)) & 255 : (b >> (8*(k - 3))) & 255; if (i == 255) break; prim(p, i, d); }
  return d; }

// Ядро, его содержимое и листы шероховатой ЭПС вокруг
void nucleus(vec3 p, int i, inout float d){
  float rn = uNuc[i].w; vec3 q = p - uNuc[i].xyz; float r = length(q), wide = uEr[i].w*.52; if (r > rn + wide + .3) { d = min(d, r - rn - wide - .12); return; }
  vec3 n = q/max(r, 1e-4); float env = uEnv[i];
  if (env > .01) { float x = abs(r - rn - .012*sin(n.x*5. + 1.)*sin(n.y*6.)) - .011; // при делении в оболочке растут дыры, пока от неё ничего не останется
    if (env < .99) x = max(x, (sin(n.x*9. + 2.)*sin(n.y*8. + n.x*3.)*sin(n.z*9. + 1.) + 1.1 - env*2.2)*.09); take(d, x, 5, 0.); }
  if (r < rn) {
    if (uCore > .02) { vec3 c = q - rn*vec3(.2, -.18, .15); float x = length(c) - .3*rn*uCore; if (x < .1) x += .02*sin(c.x*19.)*sin(c.y*21. + 1.)*sin(c.z*18.); take(d, x*.9, 7, 0.); }
    if (uChrom > .02) { // нити хроматина — линии пересечения двух волнистых поверхностей
      vec3 w = q*8.6 + .7*sin(q.yzx*4.3 + uTime*.07) + float(i)*3.; float a = dot(sin(w), cos(w.yzx)), b = dot(sin(w*1.13 + 2.1), cos(w.zxy*1.13 + .7));
      float x = length(vec2(a, b))/17.5 - .0085*uChrom - .002*sin(dot(q, vec3(130., 170., 150.))); take(d, max(x, r - rn + .045), 6, .5 + .16*(sin(q.x*3.1 + 1.) + sin(q.y*2.7) + sin(q.z*3.3 + 2.))); } }
  if (uEr[i].w > .02 && r > rn) { // листы закручены вокруг оси, как пандус многоэтажной парковки: так они устроены и на самом деле
    vec3 ax = uEr[i].xyz, u = normalize(cross(ax, vec3(.2, .3, .93))), v = cross(ax, u); float co = dot(n, ax), per = .078;
    float s = (r - rn - .05)/per + atan(dot(n, u), dot(n, v))/6.2831853 + .35*sin(n.x*7. + 1.) + .3*sin(n.y*8. + n.z*5.);
    float x = abs(fract(s) - .5)*per - .0105, edge = max(r - rn - .06 - wide*(.8 + .2*sin(n.x*6. + n.y*9.)), rn + .035 - r);
    edge = smax(edge, (-.12 + .22*sin(n.y*7. + n.z*4.) - co)*r*.7, .03); edge = smax(edge, (sin(n.x*13. + s*.9)*sin(n.y*14. + 2.)*sin(n.z*12.) - .42)*.09, .02);
    take(d, smax(x, edge, .016)*.8, 8, .5); }
}
void golgi(vec3 p, int i, inout float d){
  float s = uGol[i].w; vec3 q = p - uGol[i].xyz; float l = length(q); if (l > .62*s) { d = min(d, l - .52*s); return; }
  q /= s; l /= s; float y = dot(q, uGolN[i]), x = sqrt(max(l*l - y*y, 0.)); vec3 w = q - uGolN[i]*y; y += .85*x*x + .012*sin(q.x*15.)*sin(q.z*13. + q.y*9.);
  float k0 = clamp(floor(y/.07), -2., 2.); for (int j = 0; j < 2; j++) { float k = k0 + float(j), R = .37 - .018*k*k + .03*sin(w.x*17. + k*2.)*sin(w.z*15. + w.y*13. + k); // стопка чаш с раздутыми краями; соседний слой нужен, потому что край у него другой
    float e = length(vec2(max(x - R, 0.), y - k*.07)) - .013 - .012*smoothstep(R - .09, R, x); take(d, e*s*.62, 9, (k + 2.)/5.); } }
float barrel(vec3 q){ float r = length(q.xy); if (r > .075 || abs(q.z) > .11) return max(r - .055, abs(q.z) - .09); // девять троек трубочек по кругу
  float a = atan(q.y, q.x), w = 6.2831853/9.; a = mod(a, w) - .5*w; vec2 u = r*vec2(cos(a), sin(a));
  float x = min(min(length(u - vec2(.029, -.007)), length(u - vec2(.0345, -.001))), length(u - vec2(.040, .005))) - .0046; return max(x, abs(q.z) - .075); }
void centriole(vec3 p, int i, inout float d){
  float s = uCen[i].w; vec3 q = p - uCen[i].xyz; float l = length(q); if (l > .3) { d = min(d, l - .22); return; } q /= s;
  q.xz *= rot(.6); take(d, min(barrel(q), barrel((q - vec3(.115, 0., .02)).zyx))*s*.9, 10, .5); }

float map(vec3 p){
  float d = prims(p);
  for (int i = 0; i < 2; i++) { if (uNuc[i].w > .01) nucleus(p, i, d); if (uGol[i].w > .05) golgi(p, i, d); if (uCen[i].w > .05) centriole(p, i, d); }
  return d; }

// Ближайшая ядерная пора: точки уложены по спирали, как семена подсолнуха (обращение решётки Фибоначчи)
vec3 pore(vec3 n){
  const float N = ${PORES}., PHI = 1.61803398875, TAU = 6.2831853; float k = max(2., floor(log(N*TAU*.5*sqrt(5.)*(1. - n.z*n.z) + 1e-4)/log(PHI*PHI))), f = pow(PHI, k)/sqrt(5.);
  vec2 F = vec2(round(f), round(f*PHI)), ka = 2.*F/N, kb = TAU*(fract((F + 1.)*PHI) - (PHI - 1.)); mat2 M = mat2(ka.y, -ka.x, kb.y, -kb.x)/(ka.y*kb.x - ka.x*kb.y);
  vec2 c = floor(M*vec2(atan(n.y, n.x), n.z - (1. - 1./N))); float best = 9.; vec3 at = n;
  for (int s = 0; s < 4; s++) { vec2 uv = vec2(s & 1, s >> 1); float z = (1. - 1./N) - dot(ka, uv + c); z = clamp(z, -1., 1.)*2. - z; float i = floor(N*.5 - z*N*.5), a = TAU*fract(i*PHI); z = 1. - (2.*i + 1.)/N;
    vec3 q = vec3(sqrt(max(1. - z*z, 0.))*vec2(cos(a), sin(a)), z); float d = dot(q - n, q - n); if (d < best) { best = d; at = q; } }
  return at; }
// Мелкие шарики на поверхности: сдвигает нормаль, возвращает закраску
float beads(vec3 p, float scale, float r, float few, inout vec3 N, float px){
  float seen = smoothstep(.6, .15, px*scale); if (seen <= 0.) return 0.; vec3 g = p*scale, c = floor(g), h = hash3(c); if (h.z > few) return 0.;
  vec3 o = g - c - .5 - (h - .5)*(1. - 2.*r); float l = length(o)/r, on = smoothstep(1., .8, l)*seen; N = normalize(mix(N, normalize(o + N*.35*r), on*.8)); return on; }

const vec3 SUN = vec3(.48, .76, .44);
vec3 haze(){ return palette(uPhase + .1)*.06 + bright(uPhase + .17)*.022; }
vec3 lit(vec3 a, vec3 glow, vec3 N, vec3 rd, float ao, float gloss){ // мягкий свет: ткань слегка просвечивает
  float sun = clamp(dot(N, SUN)*.65 + .35, 0., 1.), head = max(dot(N, -rd), 0.), rim = pow(1. - head, 3.);
  return a*(sun*sun*1.05 + .42*head + .16)*ao + glow*rim*.5*(.3 + .7*ao) + gloss*pow(max(dot(N, normalize(SUN - rd)), 0.), 42.)*ao*.5; }
vec3 paint(float h, float pale){ return mix(ink(h), vec3(.55), pale); }

vec3 shade(vec3 p, vec3 rd, vec3 N, float ao, float px){
  int k = kind; float t = tone; vec3 a, g; float gloss = .35;
  // Шум и бусины считаем по разу, с числами для своего вида: каждый лишний вызов удлиняет сборку шейдера
  int i = uNuc[1].w > .01 && length(p - uNuc[1].xyz) < length(p - uNuc[0].xyz) ? 1 : 0; vec3 q = p - uNuc[i].xyz, n = normalize(q);
  vec3 dot3 = k == 1 ? vec3(95., .3, .35) : k == 2 ? vec3(120., .36, .5) : k == 4 ? vec3(80., .4, .8) : k == 6 ? vec3(75., .42, .95) : k == 7 ? vec3(60., .42, .8) : k == 8 ? vec3(44., .27, .5) : vec3(1., .3, -1.);
  float grain = noise(k == 1 ? p*38. : k == 3 ? p*24. + t*9. : k == 4 ? p*46. : k == 5 ? n*9. : k == 7 ? p*15. : p*22.), b = beads(p, dot3.x, dot3.y, dot3.z, N, px);
  if (k == 1) { a = paint(.66 + .07*(t - .5), .05); g = bright(uPhase + .7); a *= .85 + .3*grain; }
  else if (k == 2) { a = paint(.6 + .05*t, .12); g = bright(uPhase + .74); a = mix(a, paint(.3, .4), b); g += bright(uPhase + .74)*b*(.6 + .6*sin(uTime*9. + hash3(floor(p*120.)).x*40.)); gloss = .5; } // шарики — АТФ-синтазы
  else if (k == 3) { a = paint(.42 + .16*t, .06); g = bright(uPhase + .45 + .16*t); a *= .75 + .6*smoothstep(-.1, .3, grain); gloss = .7; }
  else if (k == 4) { a = paint(.3 + .3*t, .1); g = bright(uPhase + .34 + .3*t); a *= .8 + .35*grain; }
  else if (k == 5) { vec3 c = pore(n); float r = uNuc[i].w; vec3 o = (n - c)*r; float l = length(o);
    a = paint(.24, .04)*(.6 + .3*grain); g = bright(uPhase + .28)*.5; float seen = smoothstep(.03, .008, px);
    vec3 u = side(c), v = cross(c, u); float ang = atan(dot(o, u), dot(o, v)), eight = .5 + .5*cos(ang*8.), ring = exp(-pow((l - .021)/.0065, 2.)); // у поры восьмилучевое кольцо
    N = normalize(N + seen*sign(dot(N, n))*normalize(o + 1e-5)*(l - .021)*ring*70.); a = mix(a, paint(.5, .3)*(.6 + .6*eight), ring*seen*.9); a *= 1. - .9*seen*smoothstep(.015, .008, l); g += bright(uPhase + .5)*seen*ring*.3; }
  else if (k == 6) { a = paint(t*.6 + .25, .03)*.75; g = bright(uPhase + t*.6 + .25)*.6; }
  else if (k == 7) { a = paint(.41, .03)*(.4 + .5*smoothstep(-.3, .4, grain)); g = bright(uPhase + .41)*.6; }
  else if (k == 8) { a = paint(.13, .04); g = bright(uPhase + .18); a = mix(a, paint(.36, .35), b); } // шарики — рибосомы
  else if (k == 9) { a = paint(.48 + .1*t, .08); g = bright(uPhase + .52); a *= .85 + .3*grain; }
  else { a = paint(.8, .45); g = bright(uPhase + .8); }
  return lit(a, g*.8, N, rd, ao, gloss); }

// Мембрана клетки на пути луча: изнутри — стена, снаружи — полупрозрачная плёнка
vec4 film(vec3 p, vec3 rd, vec3 N, bool inside, float px, float shut){
  if (dot(N, rd) > 0.) N = -N; float raft = noise(p*2.7), fine = noise(p*11.); vec3 M = N; float hit = 0.; for (int i = 0; i < 4; i++) { float age = uHits[i].w, l = length(p - uHits[i].xyz); if (age < 2.) hit += exp(-pow((l - age*.38)*13., 2.))*exp(-age*1.7) + exp(-l*l*90.)*exp(-age*3.); }
  float b = beads(p, 17., .33, .3, M, px), s = beads(p + 3., 62., .27, .5, M, px), nv = max(dot(M, -rd), 0.);
  vec3 a = paint(.19 + .07*raft, .03)*(.65 + .3*fine); a = mix(a, paint(.44, .2), b*.85); a = mix(a, paint(.24, .25), s*.35);
  vec3 c = lit(a, bright(uPhase + .24), M, rd, .85, .5) + bright(uPhase + .5)*hit*.8;
  return vec4(c, mix(clamp((inside ? .78 : .1 + .75*pow(1. - nv, 2.2)) + (b*.5 + s*.08)*(inside ? .2 : .6) + hit*.3, 0., 1.), 1., shut)); }

vec3 sky(vec3 rd){ float n = noise(rd*1.7 + uSeed.x), m = noise(rd*4.1 + uSeed.y + uTime*.01); vec3 c = palette(uPhase + .06)*(.05 + .05*n) + bright(uPhase + .12)*.014;
  for (int i = 0; i < 5; i++) { vec3 h = hash3(vec3(float(i), uSeed*9.)), d = normalize(h - .5); float r = .28 + .3*h.x, l = acos(clamp(dot(rd, d), -1., 1.)); c += bright(uPhase + .1 + .25*h.y)*(.011*smoothstep(r, r*.45, l) + .012*exp(-pow((l - r*.75)*11., 2.))); } // размытые соседки
  return c*(1. + .6*m); }

vec3 corner4(int j){ return vec3(((j + 3) >> 1) & 1, (j >> 1) & 1, j & 1)*2. - 1.; }
void main(){
  vec2 uv = (gl_FragCoord.xy + uJitter - .5*uRes)/uRes.y; vec3 rd = normalize(uRot*vec3(uv*uFov, 1.)); float cone = uFov/uRes.y, far = 26.;
  float t = uNear, t0 = t, m0 = cell(uCam + rd*t), left = 1., path = 0., in0 = t, tEnd = far, tm = 1e9; vec3 acc = vec3(0); bool hit = false, inside = m0 < 0.;
  if (uMate.w > 0.) { vec3 o = uCam - uMate.xyz; float b = dot(o, rd), h = b*b - dot(o, o) + uMate.w*uMate.w; if (h > 0. && b < 0. && dot(o, o) > uMate.w*uMate.w) tm = -b - sqrt(h); }
  bool go = true; if (!inside) { float R = uCell.x + uCell.y + .25, b = dot(uCam, rd), h = b*b - dot(uCam, uCam) + R*R; if (h < 0. || -b + sqrt(h) < 0.) go = false; else t = t0 = max(t, -b - sqrt(h)); }
  bool blind = false; float shutT = far; // камера оказалась внутри чего-то сплошного: выходим из него
  if (go) for (int i = 0; i < 150; i++) {
    vec3 p = uCam + rd*t; float m = cell(p), d; if (i == 0) m0 = m;
    if ((m < 0.) != (m0 < 0.)) { float tt = mix(t0, t, m0/(m0 - m)); if (tt < tm) { vec3 q = uCam + rd*tt; vec3 N = vec3(0); for (int j = 0; j < 4; j++) { vec3 k = corner4(j); N += k*cell(q + k*.012); } N = normalize(N);
        float shut = uShut == 0. ? 0. : smoothstep(0., .1, dot(q, uAxis)*sign(uShut))*abs(uShut); vec4 f = film(q, rd, N, m0 < 0., cone*tt, shut); if (m0 < 0.) path += tt - in0; else in0 = tt;
        f.rgb = mix(haze(), f.rgb, exp(-path*uFog)); acc += left*f.a*f.rgb; left *= 1. - f.a; if (left < .4 && shutT == far) shutT = tt; if (left < .02) { go = false; break; } } }
    if (t > tm || t > far) break; if (m > 0. && m > m0 && m > .3) break; m0 = m; t0 = t;
    if (m > 0.) d = m*.85 + .02;
    else { d = map(p); if (i == 0) blind = inside && d < 0.; if (blind) { if (d > 0.) blind = false; d = max(abs(d), .008); } else if (d < cone*t*.8 + 2e-4) { hit = true; break; } d = min(d*.85, -m*.85 + .025); }
    t += d; }
  vec3 c; float px = cone*t;
  if (hit) { vec3 p = uCam + rd*t, N = vec3(0); float e = max(px, 5e-4)*1.3, ao = 0., w = 1., r = .018, d = 0., own = 0.; int k = 0;
    // Проба вида, нормаль и затенение — одним циклом: map() огромная, и каждое её упоминание добавляет секунды к сборке шейдера
    for (int j = 0; j < 9; j++) { vec3 o = vec3(0), q = corner4(max(j - 1, 0)); if (j > 4) o = N*r; else if (j > 0) o = q*e; d = map(p + o);
      if (j == 0) { k = kind; own = tone; plain = k == 1 || k == 3; } else if (j < 5) { N += q*d; if (j == 4) { N = normalize(N); if (dot(N, rd) > 0.) N = normalize(N - rd*dot(N, rd)*1.05); } } else { ao += w*clamp(d/r, 0., 1.); r *= 2.1; w *= .7; } }
    kind = k; tone = own;
    c = shade(p, rd, N, .12 + .88*ao/2.533, px); path += t - in0; c = mix(haze(), c, exp(-path*uFog)); tEnd = t; }
  else if (go && t < min(tm, far) && cell(uCam + rd*t) < 0.) { c = haze(); tEnd = t; }
  else { c = sky(rd); if (tm < far) { vec3 q = uCam + rd*tm; vec4 f = film(q, rd, normalize(q - uMate.xyz), false, cone*tm, 1.); c = mix(f.rgb, c, smoothstep(5., 17., tm)); tEnd = tm; } }
  if (left < .4) tEnd = min(tEnd, shutT);
  c = acc + left*c; if (!(c.r + c.g + c.b < 1e4)) c = vec3(0); outColor = vec4(clamp(c, 0., 6.), tEnd);
}`.replace('vec3 u = side(c)', 'vec3 u = normalize(cross(c, vec3(.31, .2, .93)))');

  // Капсулы в пространстве: [начало, толщина], [конец, толщина], [цвет, свет, вид, плотность]. Шар — капсула нулевой длины
  const ITEM = [FRAG + NOISE + INK + `in vec2 vAt; in vec3 vDeep; in float vR; flat in vec4 vC; flat in float vLen; uniform sampler2D uDepth; uniform float uFov, uFog, uSkip;
void main(){
  float x = clamp(vAt.x, 0., vLen), l = length(vec2(vAt.y, vAt.x - x)), pix = 1.2/uRes.y, d = l/vR; if (d > 1.) discard;
  vec2 uv = UV*uFov; float ray = vDeep.x*sqrt(1. + dot(uv, uv)), wall = texelFetch(uDepth, ivec2(gl_FragCoord.xy/uRes*vec2(textureSize(uDepth, 0))), 0).a, a = smoothstep(1., 1. - min(pix/vR, .6), d)*vC.w*vDeep.y*smoothstep(-.004, .002, wall - ray + .004*ray); if (a < .004) discard;
  vec3 N = vec3(vAt.y/vR, (vAt.x - x)/vR, sqrt(max(1. - d*d, 0.))), h = ink(vC.x)*1.5, b = h*.55; float k = vC.z;
  if (k == 1.) b = h*(.5 + .5*smoothstep(-.2, .2, sin(vDeep.z*420.)*smoothstep(.004, .0008, pix*ray))); // чередование субъединиц трубочки
  if (k == 2.) b = mix(b, ink(vC.x + .12), .7*smoothstep(.1, .3, noise(N*4.5 + vC.x*70.)));
  vec3 c = b*(.22 + .75*N.z*N.z + .25*max(N.x*.6 + N.y*.5, 0.)) + h*(vC.y*(.35 + .9*N.z*N.z) + .22*pow(1. - N.z, 2.)) + .25*pow(max(dot(N, normalize(vec3(.4, .5, 1.))), 0.), 40.);
  c = mix(palette(uPhase + .1)*.06 + bright(uPhase + .17)*.022, c, exp(-max(ray - uSkip, 0.)*uFog)); outColor = vec4(c*a, a); }`,
  HEAD + `uniform sampler2D uState; uniform vec3 uCam; uniform mat3 uRot; uniform float uFov; out vec2 vAt; out vec3 vDeep; out float vR; flat out vec4 vC; flat out float vLen;
void main(){ int i = gl_VertexID/6, k = gl_VertexID % 6; ivec2 q = ivec2(i % 256*3, i/256); vec4 a = texelFetch(uState, q, 0), b = texelFetch(uState, q + ivec2(1, 0), 0); vC = texelFetch(uState, q + ivec2(2, 0), 0);
  vec2 o = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5 ? 1. : -1.); vec3 A = (a.xyz - uCam)*uRot, B = (b.xyz - uCam)*uRot; gl_Position = vec4(9, 9, 0, 1); vAt = vec2(0); vDeep = vec3(0); vLen = vR = 0.; float len = length(b.xyz - a.xyz), w0 = 0., w1 = 1., cut = .04; if (max(A.z, B.z) < cut) return;
  if (A.z < cut) { w0 = (cut - A.z)/(B.z - A.z); A = mix(A, B, w0); } else if (B.z < cut) { w1 = (cut - A.z)/(B.z - A.z); B = mix(A, B, w1); } // часть за спиной обрезаем
  vec2 p = A.xy/(A.z*uFov), n = B.xy/(B.z*uFov) - p; vLen = length(n); n = vLen > 1e-7 ? n/vLen : vec2(1, 0); float z = mix(A.z, B.z, o.x), r = mix(a.w/A.z, b.w/B.z, o.x)/uFov, pix = 1.1/uRes.y;
  vDeep = vec3(z, min(r/pix, 1.)*smoothstep(.04, .1, z), mix(w0, w1, o.x)*len); vR = max(r, pix); vAt = vec2(mix(-vR, vLen + vR, o.x), o.y*vR); p += n*vAt.x + vec2(-n.y, n.x)*vAt.y; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`];

  // ---------- Сама клетка ----------
  function makeCell(s) {
    const R = (a = -1, b = 1) => a + s.rand() * (b - a), any = () => norm([R(), R(), R()]), N_TUBES = Math.round(s.knob('tubes', 46)), pace = () => s.knob('pace', 1);
    const from = s.knob('from', 0, ['Молодая клетка', 'Удвоение ДНК', 'Начало деления']);
    const w = {
      cyc: [START, S0 + 8, PRO - 3][from], time: 0, born: 1, sent: 0, taken: 0, made: 0, fused: 0, split: 0, // часы и счётчики для панели
      axis: any(), home: any(), nuc: [{ c: [0, 0, 0], r: 0.9, env: 1 }, { c: [0, 0, 0], r: 0, env: 0 }], cen: [], gol: [], er: [], shut: 0, mate: null, hits: [], shift: null, near: [0, 0, 9],
    };
    w.er0 = norm(add(mul(w.home, -1), any(), 0.5)); w.split2 = any();
    const phase = () => (w.cyc < S0 ? 0 : w.cyc < G2 ? 1 : w.cyc < PRO ? 2 : w.cyc < BREAK ? 3 : w.cyc < PLATE ? 4 : w.cyc < PART ? 5 : w.cyc < TELO ? 6 : 7);
    const wob = (p) => w.wob * (Math.sin(p[0] * 1.7 + w.time * 0.5) * Math.sin(p[1] * 1.9 + 1 + w.time * 0.37) + 0.5 * Math.sin(p[2] * 2.3 + p[0] + w.time * 0.43));
    const hub = (p) => mul(w.axis, dot(p, w.axis) >= 0 ? w.sep : -w.sep); // центр той половины, где точка
    function depth(p) { // меньше нуля — внутри клетки; то же, что cell() в шейдере
      const a = size(add(p, w.axis, -w.sep)) - w.r, b = size(add(p, w.axis, w.sep)) - w.r, h = Math.max(w.neck - Math.abs(a - b), 0) / w.neck;
      return Math.min(a, b) - h * h * w.neck * 0.25 + wob(p);
    }
    // Радиус ядра вместе с листами ЭПС в направлении q: листы закрывают только одну его сторону
    const skin = (i, q, l) => w.nuc[i].r + (w.er[i].on > 0.05 ? (0.06 + 0.52 * w.er[i].on) * ramp(-0.62, -0.32, dot(q, w.er[i].d) / (l || 1)) : 0);
    // Расстояние до отрезка a–b и вектор от него к p
    function away(p, a, b) { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], h = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y + (p[2] - a[2]) * z) / (x * x + y * y + z * z || 1e-9)); return [p[0] - a[0] - x * h, p[1] - a[1] - y * h, p[2] - a[2] - z * h]; }
    // Свободное место вокруг точки: сколько до ближайшей крупной органеллы. skip — что не считать: сама цель, 'gol' или 'nuc'
    function room(p, skip) {
      let d = 9;
      for (const m of w.mito) if (m !== skip) { if (size(sub(p, m.m)) - m.len > d) continue; d = Math.min(d, size(away(p, m.a, m.m)) - m.r, size(away(p, m.m, m.b)) - m.r); }
      for (const x of w.sacs) d = Math.min(d, size(sub(p, x.p)) - x.r);
      if (skip !== 'gol') for (const g of w.gol) if (g.on > 0.1) d = Math.min(d, size(sub(p, g.p)) - 0.43 * g.on);
      if (skip !== 'nuc') w.nuc.forEach((n, i) => { if (n.r > 0.01 && n.env > 0.3) { const q = sub(p, n.c), l = size(q); d = Math.min(d, l - skin(i, q, l)); } });
      if (w.cond > 0.3 && w.env < 0.3 && skip !== 'nuc') for (const x of w.chroms) for (const c of x.parts) d = Math.min(d, size(away(p, c.a, c.b)) - c.r);
      return d;
    }
    // Обогнуть Гольджи, ядро и листы ЭПС
    function skirt(p, gap) {
      for (const g of w.gol) if (g.on > 0.05) { const q = sub(p, g.p), l = size(q), e = (0.43 + gap) * g.on; if (l < e) p = add(g.p, q, e / (l || 1)); }
      w.nuc.forEach((n, i) => { if (n.r > 0.01 && n.env > 0.4) { const q = sub(p, n.c), l = size(q), e = skin(i, q, l) + gap; if (l < e) p = add(n.c, q, e / (l || 1)); } });
      return p;
    }
    // Не выпустить наружу и не впустить в ядро
    function keep(p, r, k = 1) {
      const d = depth(p) + r; if (d > 0) { const n = norm(sub(p, hub(p))); p = add(p, n, -d * k); if (w.sep > 1.5) p = add(p, mul(w.axis, dot(p, w.axis) >= 0 ? 1 : -1), d * k * 0.7); }
      w.nuc.forEach((n, i) => { if (n.r > 0.01 && n.env > 0.3) { const q = sub(p, n.c), l = size(q), e = skin(i, q, l) + r + 0.02 - l; if (e > 0) p = add(p, q, e * k / (l || 1)); } });
      return p;
    }

    // Форма, ядра, центросомы — всё, что прямо следует из времени цикла
    function frame(first) {
      const c = w.cyc, A = w.axis, grown = Math.cbrt(0.5 + 0.5 * clamp(c / PRO)), k = ramp(TELO - 5, CUT, c);
      w.r = 3 * grown * (1 - k) + 2.381 * k; w.sep = 2.45 * k; w.neck = 0.02 + 1.3 * ramp(0, 0.35, k) * (1 - ramp(TELO + 6, CUT, c)); w.wob = 0.065 * (1 - ramp(PRO, BREAK, c)) * ramp(-1, 8, c) + 0.012;
      w.cond = ramp(PRO - 2, BREAK - 1, c) * (1 - ramp(TELO + 3, TELO + 15, c)); w.core = 1 - ramp(PRO, BREAK - 3, c) + ramp(TELO + 10, CUT, c); w.env = 1 - ramp(BREAK - 3, BREAK + 4, c);
      const [n, m] = w.nuc, rn = 0.35 * w.r, back = ramp(TELO, TELO + 12, c), pole = c < PLATE ? 1.55 : 1.55 + 0.65 * ramp(PART, TELO, c);
      if (c < TELO) { n.c = mix(n.c, [0, 0, 0], first ? 1 : 0.01); n.r = rn; n.env = w.env; m.r = 0; m.env = 0; if (c > BREAK + 5) n.r = 0; }
      else [n, m].forEach((x, i) => { x.c = mul(A, (i ? -1 : 1) * (1.25 + (w.sep - 1.25) * ramp(TELO, CUT, c))); x.r = 0.42 + (0.833 - 0.42) * ramp(TELO + 2, CUT, c); x.env = back; });
      // Центросомы: вторая вырастает рядом с первой, перед делением они расходятся к полюсам
      const twin = ramp(S0 + 12, G2, c), away = ramp(PRO, BREAK, c), out = ramp(BREAK, PLATE - 3, c), late = ramp(TELO, TELO + 14, c);
      w.cen = [0, 1].map((i) => {
        const goal = mul(A, i ? -1 : 1), was = norm(add(w.home, w.split2, i ? 0.2 : 0)), dir = norm(add(mix(was, goal, away), w.split2, Math.sin(away * Math.PI) * 0.5));
        let p = mix(add(n.c, dir, rn + 0.24), mul(goal, pole), out); if (late > 0) p = mix(p, add(w.nuc[i].c, goal, w.nuc[i].r + 0.24), late);
        return { p: c < BREAK && i === 1 ? mix(w.cen[0] ? w.cen[0].p : p, p, twin) : p, on: i ? (c > S0 + 12 ? Math.max(0.1, twin) : 0) : 1 };
      });
      if (c < S0 + 12) w.cen[1].on = 0;
      const whole = 1 - ramp(PRO + 1, BREAK - 1, c), again = ramp(TELO + 8, CUT + 2, c);
      w.gol = [0, 1].map((i) => { const x = w.nuc[i], d = again > 0 ? mul(A, i ? -1 : 1) : w.home, n2 = norm(add(d, side(d), 0.75)); return { p: add(x.c, n2, Math.max(x.r, 0.3) + 0.5), n: n2, on: again > 0 ? again : i ? 0 : whole }; });
      w.er = [0, 1].map((i) => ({ d: again > 0 ? mul(A, i ? 1 : -1) : w.er0, on: again > 0 ? again : i ? 0 : whole }));
      w.shut = c > CUT - 5 ? ramp(CUT - 5, CUT + 1, c) : 0; if (c > CUT - 5 && !w.lost) w.lost = dot(w.near, A) >= 0 ? -1 : 1; // остаёмся в той дочерней клетке, что ближе к камере
    }
    frame(true);

    // --- Митохондрии и лизосомы ---
    const mito = [], sacs = [];
    const spot = (r) => { for (let i = 0; i < 60; i++) { const p = mul(any(), w.r * Math.cbrt(s.rand())); if (depth(p) < -r - 0.1 && size(p) > skin(0, p, size(p)) + r * 0.5 && size(sub(p, w.gol[0].p)) > 0.5) return p; } return mul(any(), w.r * 0.65); };
    const addMito = (p, d, len) => mito.push({ a: add(p, d, -len / 2), m: p, b: add(p, d, len / 2), len, hue: s.rand(), dir: any(), r: 0.088 + 0.02 * s.rand(), id: s.rand() });
    for (let i = 0, n = s.knob('mito', 13); i < n; i++) addMito(spot(0.3), any(), R(0.45, 0.95));
    const addSac = (r) => sacs.push({ p: spot(0.15), r, full: R(0.05, 0.12), hue: s.rand(), dir: any() }); for (let i = 0; i < 9; i++) addSac(0.09);
    let pair = null, pairAt = 4;
    function live(dt) {
      const calm = w.cyc > PRO + 4 && w.cyc < TELO + 8, spindle = calm ? ramp(PRO + 4, BREAK + 4, w.cyc) : 0;
      const push1 = (p, r) => { // веретено занимает середину: остальное отодвигается к краям
        if (spindle) { const x = dot(p, w.axis), q = add(p, w.axis, -x), l = size(q) || 1e-3, need = (1.35 * Math.sqrt(Math.max(0, 1 - (x / 2) ** 2)) + r) * spindle; if (l < need) p = add(p, q, (need - l) * 0.03 / l); }
        for (const g of w.gol) if (g.on > 0.2) { const q = sub(p, g.p), l = size(q), e = 0.46 * g.on + r - l; if (e > 0) p = add(p, q, e * 0.1 / (l || 1)); }
        if (w.clear) { const q = sub(p, w.near), l = size(q), e = 0.95 + r - l; if (e > 0) p = add(p, q, e * 0.05 / (l || 1)); } // не заслонять деление от камеры
        return keep(p, r, 0.12);
      };
      for (const m of mito) {
        m.dir = norm(add(m.dir, [R(), R(), R()], 0.07)); m.len += m.len * dt * (w.cyc < PRO ? 0.0079 : 0); const go = dt * (calm ? 0.02 : 0.075), h = m.len / 2;
        m.a = push1(add(m.a, m.dir, go), m.r); m.b = push1(add(m.b, m.dir, go * 0.55), m.r); m.m = push1(add(m.m, m.dir, go * 0.75), m.r);
        for (const e of ['a', 'b']) { const q = sub(m[e], m.m), l = size(q) || 1e-3; m[e] = add(m[e], q, (h - l) * 0.3 / l); m.m = add(m.m, q, -(h - l) * 0.15 / l); }
        const straight = sub(mix(m.a, m.b, 0.5), m.m); if (size(straight) > m.len * 0.2) m.m = add(m.m, straight, 0.03);
      }
      // w.guest — митохондрия, в которой камера: к ней соседи близко не подходят
      for (let i = 0; i < mito.length; i++) for (let j = i + 1; j < mito.length; j++) {
        const x = mito[i], y = mito[j], join = pair && pair.includes(x) && pair.includes(y) ? (pair[0] === x ? pair[2] + pair[3] : pair[3] + pair[2]) : ''; // срастаются только концами
        for (const e of ['a', 'm', 'b']) for (const f of ['a', 'm', 'b']) { if (e + f === join) continue; const q = sub(y[f], x[e]), l = size(q), need = x === w.guest || y === w.guest ? 0.32 : 0.24; if (l < need && l > 1e-4) { const k = (need - l) * 0.05 / l; x[e] = add(x[e], q, -k); y[f] = add(y[f], q, k); } }
      }
      // Уступить дорогу трубочкам и грузам: иначе моторы шли бы сквозь органеллы. Трубочек много, поэтому за шаг проверяем четверть тел
      const dodge = (p, r) => {
        let x = 0, y = 0, z = 0;
        const from = (q, need) => { const l = size(q), e = need - l; if (e > 0 && l > 1e-5) { x += q[0] * e / l; y += q[1] * e / l; z += q[2] * e / l; } };
        for (const o of tubes) for (let j = 0; j < o.pts.length - 1; j++) { const a = o.pts[j]; if (Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]) + Math.abs(a[2] - p[2]) < 1) from(away(p, a, o.pts[j + 1]), r + 0.05); }
        for (const l of loads) if (l.p) from(sub(p, l.p), r + l.r + 0.04);
        const v = [x, y, z], l = size(v); return l > 0.05 ? mul(v, 0.05 / l) : v;
      };
      w.turnNo = ((w.turnNo || 0) + 1) % 4;
      if (loads) {
        mito.forEach((m, i) => { if (i % 4 !== w.turnNo || (pair && pair.includes(m))) return; const c = mix(m.a, m.b, 0.5), v = (e) => dodge(m[e], m.r), a = v('a'), mid = v('m'), b = v('b'), q1 = dodge(add(mix(m.a, m.m, 0.5), sub(m.m, c), 0.25), m.r), q3 = dodge(add(mix(m.b, m.m, 0.5), sub(m.m, c), 0.25), m.r);
          m.a = add(add(m.a, a, 0.5), q1, 0.4); m.b = add(add(m.b, b, 0.5), q3, 0.4); m.m = add(add(add(m.m, mid, 0.5), q1, 0.3), q3, 0.3); });
        sacs.forEach((x, i) => { if (i % 4 === w.turnNo) x.p = add(x.p, dodge(x.p, x.r), 0.6); });
      }
      // Деление: парабола режется точно пополам, поэтому рывка не видно
      for (const m of [...mito]) if (m.len > (w.cyc > PRO && w.cyc < TELO ? 0.72 : 1.05) && mito.length < 60 && !(pair && pair.includes(m))) {
        const q1 = add(mul(add(m.a, m.m), 0.5), sub(m.m, mix(m.a, m.b, 0.5)), 0.25), q3 = add(mul(add(m.b, m.m), 0.5), sub(m.m, mix(m.a, m.b, 0.5)), 0.25), cut = norm(sub(m.b, m.a));
        mito.push({ ...m, a: add(m.m, cut, 0.05), m: q3, b: m.b, len: m.len / 2, dir: cut, id: s.rand() }); Object.assign(m, { b: add(m.m, cut, -0.05), m: q1, len: m.len / 2, dir: mul(cut, -1) }); w.split++;
      }
      // Слияние: концы двух соседок сближаются и срастаются
      if ((pairAt -= dt) < 0 && !calm) {
        if (!pair) { let best = 0.7; for (const x of mito) for (const y of mito) if (x !== y && x.len + y.len < 1.02) for (const [e, f] of [['a', 'a'], ['a', 'b'], ['b', 'b']]) { const l = size(sub(x[e], y[f])); if (l < best) { best = l; pair = [x, y, e, f]; } } pairAt = pair ? 0 : 3; if (pair) pair.left = 7; }
        else {
          const [x, y, e, f] = pair, q = sub(y[f], x[e]), l = size(q); pair.left -= dt; x[e] = add(x[e], q, 0.02); y[f] = add(y[f], q, -0.02);
          if (l < 0.05) { const o = e === 'a' ? 'b' : 'a', g = f === 'a' ? 'b' : 'a'; Object.assign(x, { a: x[o], m: mix(x[e], y[f], 0.5), b: y[g], len: x.len + y.len }); mito.splice(mito.indexOf(y), 1); w.fused++; pair = null; pairAt = 5; } else if (pair.left < 0 || !mito.includes(x) || !mito.includes(y)) { pair = null; pairAt = 4; }
        }
      }
      for (const x of sacs) { x.dir = norm(add(x.dir, [R(), R(), R()], 0.1)); x.p = push1(add(x.p, x.dir, dt * 0.07), x.r); x.r += (x.full - x.r) * 0.01; }
      if (w.cyc < PRO && sacs.length < 9 + 9 * w.cyc / PRO) addSac(0.01);
    }

    // --- Хромосомы ---
    const chroms = Array.from({ length: CHROMS }, (_, i) => {
      const a = i * 2.39996, r = Math.sqrt((i + 0.5) / CHROMS) * 0.78, u = norm([Math.cos(a), Math.sin(a), 0]);
      return { home: mul(any(), 0.35 + 0.35 * s.rand()), flat: [Math.cos(a) * r, Math.sin(a) * r], arm: any(), out: u, len: R(0.2, 0.34), hue: (i + 0.5) / CHROMS, p: null, late: s.rand() * 4, sway: s.rand() * 6 };
    });
    function chromosomes() {
      const A = w.axis, u = side(A), v = cross(A, u), c = w.cyc; w.kin = [];
      for (const x of chroms) {
        const inNuc = add(w.nuc[0].c, x.home, 0.35 * w.r), swing = 0.09 * Math.sin(w.time * 1.1 + x.sway) * (1 - ramp(PART - 3, PART, c)), plate = add(add(mul(u, x.flat[0]), v, x.flat[1]), A, swing), k = ramp(BREAK + x.late * 0.7, PLATE - 3 + x.late, c);
        const p = mix(inNuc, plate, k), apart = ramp(PART, TELO, c), tel = ramp(TELO, TELO + 12, c), arm = norm(mix(x.arm, norm(add(add(mul(u, x.out[0]), v, x.out[1]), x.arm, 0.35)), k));
        const rad = 0.018 + 0.047 * w.cond, l = x.len * (1.7 - 0.7 * w.cond); x.parts = [];
        for (const sgn of [1, -1]) {
          let m = add(p, A, sgn * (0.04 * w.cond + 1.28 * apart)); if (apart) m = add(m, sub(m, mul(A, dot(m, A))), -0.42 * apart); if (tel) m = mix(m, add(w.nuc[sgn > 0 ? 0 : 1].c, x.home, w.nuc[0].r), tel);
          const trail = 0.045 * w.cond * (1 - apart) - 0.24 * Math.sin(apart * Math.PI * 0.75), a = add(add(m, arm, l), A, sgn * trail), b = add(add(m, arm, -l * 0.8), A, sgn * trail); // плечи отстают от середины, её тянут трубочки
          x.parts.push({ a, b, m, r: rad * ramp(0, 0.12, w.cond) }); w.kin.push(m);
        }
      }
    }

    // --- Микротрубочки: растут, потом внезапно рассыпаются и растут в другую сторону ---
    const tubes = Array.from({ length: N_TUBES }, (_, i) => ({ i, cen: 0, role: 0, dir: any(), bow: any(), len: R(0.2, 1), grow: 1, speed: R(0.7, 1.3), pts: [] }));
    function retarget(t) {
      const c = w.cyc; t.dir = any(); t.bow = any(); t.cen = c > PRO + 3 ? t.i % 2 : 0; t.role = 0; t.speed = R(0.7, 1.3); t.grow = 1;
      if (c > BREAK - 1 && c < TELO) { const j = t.i >> 1; if (j < CHROMS) { t.role = 1; t.k = j; } else if (j < CHROMS + 5) { t.role = 2; t.dir = any(); } }
    }
    function moveTubes(dt) {
      const c = w.cyc, reform = (c > PRO + 3 && c < PRO + 3.4) || (c > BREAK && c < BREAK + 0.4) || (c > TELO + 2 && c < TELO + 2.4);
      for (const t of tubes) {
        if (reform) t.grow = -1;
        if (t.role === 1 && t.grow > 0) t.len += (1 - t.len) * dt * 1.2; else t.len += t.grow * dt * t.speed * (t.grow > 0 ? 0.13 : 0.75);
        if (t.len > 1) { t.len = 1; if (t.role === 0 && s.rand() < dt * 0.09) t.grow = -1; } else if (t.role === 0 && t.grow > 0 && s.rand() < dt * 0.012) t.grow = -1;
        if (t.len < 0.05 && t.grow < 0) { t.len = 0.05; retarget(t); }
        const o = w.cen[t.cen], A = w.axis, sg = t.cen ? -1 : 1, start = add(o.p, t.dir, 0.06); let end, bend = 0.25;
        if (t.role === 1) { end = chroms[t.k].parts[t.cen].m; bend = 0.1; } else if (t.role === 2) { const q = add(t.dir, A, -dot(t.dir, A)); end = add(mul(A, -sg * (w.sep > 0.6 ? 0.25 : 0.55)), q, 0.75 * (1 - ramp(TELO - 4, CUT, c)) + 0.02); bend = 0.02; }
        else { const h = c > BREAK ? mul(A, sg * w.sep) : [0, 0, 0]; end = add(h, t.dir, w.r * 0.955); }
        const L = size(sub(end, start)); t.long = Math.max(L, 0.3); t.pts.length = 0;
        for (let j = 0; j <= JOINTS; j++) { const x = t.len * j / JOINTS; t.pts.push(add(mix(start, end, x), t.bow, bend * L * 0.5 * x * (1 - x) * 4 * 0.5)); }
        if (t.role === 0) for (let n = 0; n < 5; n++) { // обошли препятствие — сгладили изгиб: настоящая трубочка упругая и углов не делает
          if (n % 2 === 0) t.pts.forEach((p, j) => { if (j) t.pts[j] = skirt(p, 0.045); });
          else for (let k = 0; k < 2; k++) for (let j = 1, a = t.pts[0]; j < JOINTS; j++) { const p = t.pts[j]; t.pts[j] = mix(p, mix(a, t.pts[j + 1], 0.5), 0.5); a = p; }
        }
      }
    }
    const along = (t, u) => { const x = clamp(u / Math.max(t.len, 1e-3)) * JOINTS, j = Math.min(JOINTS - 1, Math.floor(x)); return mix(t.pts[j], t.pts[j + 1], x - j); };

    // --- Грузы: кинезин несёт пузырёк к мембране, динеин — от неё к центру ---
    const loads = Array.from({ length: 26 }, (_, i) => ({ out: i % 2 === 0, p: null, wait: i * 0.35, r: 0, full: R(0.032, 0.055), hue: s.rand(), turn: s.rand() * 6.28 }));
    const working = () => w.cyc < PRO + 2 || w.cyc > CUT;
    function hop(l) { let best = null, top = 1e9; for (const t of tubes) if (t.role === 0 && t.grow > 0 && t.len > 0.6 && t.long > 1) { const u = l.out ? 0.14 : t.len * 0.97, d = l.p ? size(sub(along(t, u), l.p)) : 0, x = l.p ? d + s.rand() * 0.4 : s.rand(); if (x < top) { top = x; best = t; } } l.tube = best; l.u = best ? (l.out ? 0.14 : best.len * 0.97) : 0; }
    function carry(dt) {
      for (const l of loads) if (l.p && !l.end) for (const o of loads) if (o !== l && o.p) { const q = sub(l.p, o.p), d = size(q), e = l.r + o.r + 0.02 - d; if (e > 0 && d > 1e-5) l.p = add(l.p, q, e * 0.3 / d); } // встречные грузы расходятся
      for (const l of loads) {
        l.wait -= dt; l.foot = null;
        if (!l.p) { if (l.wait > 0 || !working()) continue; if (l.out) l.p = add(w.gol[0].p, any(), 0.48); hop(l); if (!l.tube) { l.p = null; l.wait = 1; continue; } if (!l.out) { l.p = add(along(l.tube, l.u), l.tube.dir, 0.08); w.taken++; } l.r = 0.004; }
        if (l.end) { l.end -= dt; const n = norm(sub(l.p, hub(l.p))); if (l.out) l.p = add(l.p, n, Math.max(-depth(l.p), 0) * dt * 3); l.r *= Math.exp(-dt * (l.end < 0.6 ? 6 : 0.5)); if (l.end < 0) { if (l.out) w.sent++; Object.assign(l, { end: 0, p: null, wait: R(0.5, 3), out: !l.out, hue: s.rand(), full: R(0.032, 0.055) }); } else if (l.out && l.end < 0.6 && !l.rung) { l.rung = true; w.hits.unshift({ p: l.p, t: w.time }); w.hits.length = Math.min(4, w.hits.length); } continue; }
        l.rung = false; l.r += (l.full - l.r) * 0.03; const t = l.tube;
        if (!t || t.role !== 0 || l.u > t.len + 0.02 || t.pts.length <= JOINTS) { l.tube = null; l.p = keep(add(l.p, any(), dt * 0.12), 0.06, 0.2); if (working() && s.rand() < dt * 0.8) hop(l); continue; }
        l.u += (l.out ? 1 : -1) * dt * 0.27 / t.long; const at = along(t, clamp(l.u, 0, t.len)), ahead = along(t, clamp(l.u + 0.03, 0, t.len)), dir = norm(sub(ahead, along(t, clamp(l.u - 0.03, 0, t.len)))), a = side(dir), b = cross(dir, a), hang = (g) => add(mul(a, Math.cos(g)), b, Math.sin(g));
        // Груз висит с той стороны трубочки, где просторнее
        const free = (g) => room(add(at, hang(g), l.full + 0.062)); if (free(l.turn) < l.full + 0.03) { const x = free(l.turn + 0.35), y = free(l.turn - 0.35); l.turn += (x > y ? 1 : -1) * dt * 2.5; }
        const nn = hang(l.turn);
        const q = sub(add(at, nn, l.full + 0.062), l.p), d = size(q); l.p = add(l.p, q, Math.min(0.12, dt * 0.9 / (d || 1))); if (d < 0.07) l.foot = [at, nn, dir];
        if (l.out && l.u > t.len - 0.02) { if (t.len > 0.9) l.end = 1.3; else l.u = t.len - 0.02; } else if (!l.out && l.u < 0.06) l.end = 0.9;
      }
    }

    // --- Перелёты: белок из ЭПС в Гольджи и РНК из ядра наружу. Искры АТФ у митохондрий ---
    const trips = Array.from({ length: 22 }, (_, i) => ({ rna: i > 8, t: 1, wait: s.rand() * 6, seed: s.rand() * 40 })), atp = Array.from({ length: 90 }, () => ({ t: s.rand() * 3, p: null }));
    function porePoint(i) { const z = 1 - (2 * i + 1) / PORES, a = 6.2831853 * ((i * 1.61803398875) % 1), q = Math.sqrt(1 - z * z); return [q * Math.cos(a), q * Math.sin(a), z]; }
    function travel(dt) {
      const n = w.nuc[0], ok = w.cyc < PRO || w.cyc > CUT + 2;
      for (const x of trips) {
        if (x.t >= 1) { x.wait -= dt; if (x.wait > 0 || !ok) { x.p = null; continue; }
          if (x.rna) { x.n = porePoint(Math.floor(s.rand() * PORES)); x.from = mul(x.n, 0.75); x.to = add(mul(x.n, 1.45), any(), 0.25); x.dur = R(7, 11); w.made++; } else { const q = norm(add(w.er[0].d, any(), 0.8)); x.from = mul(q, skin(0, q, 1) / w.nuc[0].r + 0.03); x.dur = R(5, 8); } x.t = 0; x.wait = R(0.5, 5); }
        x.t += dt / x.dur; const k = x.rna ? x.t : x.t * x.t * (3 - 2 * x.t); let p;
        if (x.rna) p = add(n.c, mix(x.from, x.to, k), n.r); else { p = mix(add(n.c, x.from, n.r), w.gol[0].p, k); const q = sub(p, n.c), l = size(q); if (l < n.r + 0.1) p = add(n.c, q, (n.r + 0.1) / l); }
        x.p = p;
      }
      for (const x of atp) { x.t -= dt; if (x.t < 0 || !x.p) { const m = mito[Math.floor(s.rand() * mito.length)]; x.p = add(mix(s.rand() < 0.5 ? m.a : m.b, m.m, s.rand()), any(), m.r); x.v = any(); x.t = R(1, 3.4); x.all = x.t; } x.v = norm(add(x.v, [R(), R(), R()], 0.25)); x.p = add(x.p, x.v, dt * 0.16); }
    }

    // --- Гладкая ЭПС: сеть трубок с тройными стыками ---
    const knots = Array.from({ length: 84 }, () => ({ d: any(), f: R(0.25, 0.95), ph: s.rand() * 6 })), at0 = (k) => mul(k.d, 1 + 1.75 * k.f), links = new Set();
    knots.forEach((k, i) => knots.map((q, j) => [size(sub(at0(k), at0(q))), j]).filter(([, j]) => j !== i).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, j]) => links.add(Math.min(i, j) * 1000 + Math.max(i, j))));
    const net = [...links].map((x) => [Math.floor(x / 1000), x % 1000]);

    // Клетка разделилась: остаёмся в одной из дочерних, она снова в начале координат
    function reset() {
      const A = w.axis, keepSide = -w.lost, i = keepSide > 0 ? 0 : 1, move = mul(A, keepSide * w.sep), ours = (p) => p && dot(p, A) * keepSide > 0, go = (p) => sub(p, move);
      w.mate = { p: mul(A, -2 * keepSide * w.sep), v: mul(A, -keepSide), r: w.r, t: 0 }; w.shift = move; w.lost = 0; w.shut = 0; w.cyc -= END; w.born++;
      for (let k = mito.length; k--;) { const m = mito[k]; if (!ours(m.m)) mito.splice(k, 1); else { m.a = go(m.a); m.m = go(m.m); m.b = go(m.b); } }
      for (let k = sacs.length; k--;) if (!ours(sacs[k].p)) sacs.splice(k, 1); else sacs[k].p = go(sacs[k].p);
      pair = null; w.home = mul(A, keepSide); w.split2 = side(A); w.axis = norm(add(cross(A, any()), A, 0.1)); // следующее деление — примерно поперёк этого
      w.er0 = mul(w.home, -1); w.nuc[0] = { ...w.nuc[i], c: go(w.nuc[i].c) }; w.nuc[1] = { c: [0, 0, 0], r: 0, env: 0 }; w.cen = [];
      while (mito.length < 5) addMito(spot(0.3), any(), 0.4);
      for (const l of loads) if (l.p) { if (ours(l.p)) { l.p = go(l.p); l.tube = null; } else Object.assign(l, { p: null, end: 0, wait: R(0, 4) }); }
      for (const x of atp) x.p = null;
      for (const t of tubes) { if (t.cen !== i) t.len = 0.05; t.cen = 0; t.role = 0; }
      w.hits = [];
    }
    function step(dt) {
      dt *= pace(); w.time += dt; w.cyc += dt; if (w.cyc >= END) reset();
      frame(); chromosomes(); live(dt); moveTubes(dt); carry(dt); travel(dt);
      if (w.mate) { w.mate.t += dt; w.mate.p = add(w.mate.p, w.mate.v, dt * Math.min(1.1, 0.12 + w.mate.t * 0.09)); if (w.mate.t > 20) w.mate = null; }
    }
    chromosomes(); moveTubes(0);
    return Object.assign(w, { step, depth, room, skin, skirt, phase, mito, sacs, chroms, tubes, loads, trips, atp, knots, net, hub });
  }

  // ---------- Камера ----------
  const STOPS = ['Вся клетка', 'Мембрана', 'Моторы', 'Гольджи', 'ЭПС', 'Оболочка ядра', 'Внутри ядра', 'Митохондрия', 'Центриоли'];
  const TOUR = [[0, 14], [1, 21], [2, 34], [3, 43], [4, 52], [5, 60], [6, 68], [7, 80], [8, PRO], [6, PRO + 5], [9, TELO - 2], [0, END + 1]]; // до какой секунды цикла где быть
  function makePilot(w, s) {
    const a0 = s.rand() * 6.28, first = norm([Math.sin(a0), 0.25, Math.cos(a0)]), F0 = frameOf(mul(first, -1), [0, 1, 0]);
    const c = { mode: 'auto', stop: -1, tau: 0, p: mul(first, 7.6), r: F0.right, u: F0.up, f: mul(first, -1), v: [0, 0, 0], idle: 0, off: null, look: null, dodge: [0, 0, 0], view: null, viewIn: 0 };
    // Просвет между целью и камерой: наименьшее расстояние до органелл вдоль луча. start — откуда считать, чтобы не мешала сама цель
    function sight(a, b, start, skip) { const v = sub(b, a), L = size(v); let least = 1; for (let x = start; x < L;) { const g = w.room(add(a, v, x / L), skip); least = Math.min(least, g); if (g < 0) return g; x += Math.max(0.03, g * 0.8); } return Math.min(least, w.room(b, skip)); }
    const DIRS = Array.from({ length: 40 }, (_, i) => { const y = 1 - (2 * i + 1) / 40, a = i * 2.39996, q = Math.sqrt(1 - y * y); return [q * Math.cos(a), y, q * Math.sin(a)]; });
    // Откуда смотреть на цель: заданное место, а если его что-то закрывает — ближайшее открытое. Без нужды ракурс не меняем
    function openView(g, dt) {
      const want = norm(g.p), L = size(g.p);
      if (c.view && (c.viewIn -= dt) > 0) return mul(c.view.d || want, L * c.view.k);
      c.viewIn = 0.2;
      const rate = (d, k) => { const p = add(g.anchor, d, L * k); if (w.depth(p) > -0.1) return -9; const now = c.view ? c.view.d || want : want; let open = sight(g.anchor, p, g.start, g.skip); if (g.ahead) open = Math.min(open, sight(add(g.anchor, g.ahead), add(p, g.ahead), g.start, g.skip) + 0.03); // груз движется: смотрим, что будет через секунду
        return 6 * clamp(open, -0.1, 0.1) / 0.1 + 0.6 * dot(d, want) + 1.2 * dot(d, now) - 1.5 * (1 - k); };
      let best = c.view || { d: null, k: 1 }, top = rate(best.d || want, best.k) + 1; // запас в пользу нынешнего ракурса
      for (const k of [1, 0.7, 0.5]) for (const d of [null, ...DIRS]) { const x = rate(d || want, k); if (x > top) { top = x; best = { d, k }; } }
      c.view = best; return mul(best.d || want, L * best.k);
    }
    // Вокруг цели камера летит по дуге: по прямой она прошла бы сквозь неё
    function swing(a, b, k) { const A = size(a), B = size(b), n = norm(a), m = norm(b); let d = mix(n, m, k); if (dot(n, m) < -0.8) d = add(d, side(n), k); return mul(norm(d), A + (B - A) * k); }
    // Отодвинуть камеру от того, что оказалось вплотную. Сдвиг держится, пока он нужен, поэтому она скользит вдоль стенки
    function slide(p, skip, dt) {
      c.dodge = mul(c.dodge, Math.exp(-dt * 0.9)); let q = add(p, c.dodge); const NEAR = 0.11, h = 0.01;
      for (let i = 0; i < 5; i++) { const g = w.room(q, skip); if (g >= NEAR) break; const n = norm([w.room(add(q, [h, 0, 0]), skip) - g, w.room(add(q, [0, h, 0]), skip) - g, w.room(add(q, [0, 0, h]), skip) - g]); q = add(q, n, Math.min(NEAR - g, dt * 1.6)); }
      c.dodge = sub(q, p);
    }
    const around = (d, tilt, k, base = a0) => { const a = base + c.tau * k; return [Math.sin(a) * Math.cos(tilt) * d, Math.sin(tilt) * d, Math.cos(a) * Math.cos(tilt) * d]; };
    const tight = (p) => 4 * Math.max(0, w.nuc[0].r + 0.95 - size(sub(p, w.nuc[0].c))) + 3 * Math.max(0, dot(norm(sub(p, w.nuc[0].c)), w.er[0].d)); // у ядра камере мешают листы ЭПС
    // Куда лететь: anchor — за чем следим, p и at — место камеры и точка взгляда относительно него
    function goal(i) {
      const n = w.nuc[0], g = w.gol[0], mitotic = w.cyc > BREAK - 2 && w.cyc < TELO + 6;
      if ((i === 6 || i === 5 || i === 3 || i === 4) && mitotic) i = 9; // этих органелл сейчас нет, на их месте — деление
      if (i === 1) { const d = norm([Math.sin(a0 + 2 + c.tau * 0.02), 0.35, Math.cos(a0 + 2 + c.tau * 0.02)]), t = side(d), k = w.hub(d); return { anchor: k, p: mul(d, w.r * 0.8), at: add(mul(d, w.r), t, 0.55) }; }
      if (i === 2) { let l = c.load; if (!l || !l.p || l.end || !l.foot) { const cost = (x) => size(sub(x.p, c.p)) + tight(x.p) + (sight(x.p, c.p, x.full + 0.05) < 0 ? 2 : 0) + (x.out ? 1 - x.u : x.u); // ближний, видный отсюда и с дорогой впереди
          l = w.loads.filter((x) => x.p && x.foot && !x.end).map((x) => [cost(x), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1])[0] || (l && l.p ? l : null); if (l !== c.load) { c.load = l; c.off = null; } }
        if (!l) return goal(8); const [, up, dir] = l.foot || c.seen || [0, [0, 1, 0], [1, 0, 0]]; c.seen = [0, up, dir]; let sd = cross(up, dir); if (dot(sd, sub(l.p, n.c)) < 0) sd = mul(sd, -1); return { anchor: l.p, p: add(add(mul(sd, 0.36), up, 0.1), dir, -0.12), at: mul(up, -0.03), start: l.full + 0.05, ahead: mul(dir, l.out ? 0.3 : -0.3), quick: 1.7 }; }
      if (i === 3) { const q = side(g.n), v = cross(g.n, q), a = c.tau * 0.07 + 1; return { anchor: g.p, p: add(add(mul(q, Math.cos(a) * 0.78), v, Math.sin(a) * 0.78), g.n, 0.3), at: [0, 0, 0], start: 0.45, skip: 'gol' }; }
      if (i === 4) { const d = w.er[0].d, q = side(d), v = cross(d, q), a = c.tau * 0.05; return { anchor: n.c, p: mul(norm(add(add(d, q, Math.cos(a) * 0.75), v, Math.sin(a) * 0.75)), n.r + 0.8), at: mul(norm(add(d, q, -0.1)), n.r + 0.22) }; }
      if (i === 5) { const d = norm(add(add(mul(w.er[0].d, -1), side(w.er[0].d), 0.62 + 0.006 * c.tau), w.home, 0.1)), t = cross(d, side(d)); return { anchor: n.c, p: mul(d, n.r + 0.27), at: add(mul(d, n.r), t, 0.2) }; }
      if (i === 6) return { anchor: n.c, p: around(n.r * 0.72, 0.3, 0.09), at: [0, 0, 0], skip: 'nuc' };
      if (i === 7) { if (!w.mito.includes(c.pick)) { c.pick = [...w.mito].sort((x, y) => size(sub(x.m, c.p)) - y.len * 0.5 - size(sub(y.m, c.p)) + x.len * 0.5 + tight(x.m) - tight(y.m))[0]; c.off = null; } const m = c.pick, d = norm(sub(m.b, m.a)), mid = m.m, away = norm(sub(mid, n.c)), q = norm(add(add(away, d, -dot(away, d)), side(d), 0.5));
        const inside = c.tau > 6.5 && c.tau % 26 < 18; if (!inside) return { anchor: mid, p: add(mul(q, 0.46), d, 0.25 * Math.sin(c.tau * 0.2)), at: [0, 0, 0], start: m.r + 0.03, skip: m };
        const e = norm(cross(d, [0.31, 0.9, 0.22])), h = norm(cross(d, e)), free = add(mul(e, -Math.cos(m.hue * 9)), h, -Math.sin(m.hue * 9)), x = m.len * (0.28 * ramp(6.5, 24, c.tau % 26) - 0.2); // те же оси, что в шейдере: летим по проходу вдоль крист
        return { anchor: mid, p: add(mul(d, x), free, m.r * 0.5), at: add(mul(d, x + 0.2), free, -m.r * 0.1), slow: 0.8, skip: m, tight: true }; }
      if (i === 8) { const o = w.cen[0]; return { anchor: o.p, p: around(0.46, 0.5, 0.1), at: [0.03, 0, 0], start: 0.12 }; }
      if (i === 9) { const A = w.axis, q = side(A), v = cross(A, q), a = 0.6 + c.tau * 0.035, D = 1.8 + 0.55 * ramp(PART - 1, PART + 6, w.cyc); return { anchor: [0, 0, 0], p: add(add(mul(q, Math.cos(a) * D), v, Math.sin(a) * D), A, 0.25), at: [0, 0, 0] }; }
      const A = w.axis, split = ramp(TELO - 8, TELO + 6, w.cyc), q = norm(add(around(1, 0.25, 0.05), A, -0.8 * split * dot(around(1, 0.25, 0.05), A))); return { anchor: [0, 0, 0], p: mul(q, 7.4 + 1.8 * split - 1.2 * ramp(2, 12, c.tau) * (1 - split)), at: [0, 0, 0] };
    }
    function turn(yaw, pitch) { // вокруг собственных осей: внутри клетки нет «верха», и упереться в полюс нельзя
      const cy = Math.cos(yaw), sy = Math.sin(yaw), f = add(mul(c.f, cy), c.r, sy), cp = Math.cos(pitch), sp = Math.sin(pitch); c.f = norm(add(mul(f, cp), c.u, sp)); square();
    }
    const square = () => { c.r = norm(cross(c.u, c.f)); c.u = cross(c.f, c.r); };
    function go(i) { if (c.stop !== i) { c.tau = 0; c.off = null; c.load = null; c.pick = null; } c.stop = i; c.idle = 0; }
    function move(dt, input, frozen) {
      if (input && (input.yaw || input.pitch || input.push.some((x) => x))) { c.mode = 'free'; c.idle = 0; turn(-input.yaw * 0.42, -input.pitch * 0.42); }
      if (!dt) return;
      if (c.mode !== 'auto' && !frozen && (c.idle += dt) > 60) { c.mode = 'auto'; c.off = null; } // забыли про камеру — дальше летит сама
      if (c.mode === 'free') {
        const k = input ? input.push : [0, 0, 0], fast = input && input.fast ? 3.2 : 1, want = add(add(mul(c.r, k[0]), c.u, k[1]), c.f, k[2]);
        const pace = (0.55 + 0.5 * Math.max(0, w.depth(c.p))) * fast; c.v = mix(c.v, mul(want, pace), 1 - Math.exp(-dt * 5)); c.p = add(c.p, c.v, dt); const l = size(c.p); if (l > 13) c.p = mul(c.p, 13 / l);
        return;
      }
      if (frozen && c.mode === 'auto') return;
      if (c.mode === 'auto') go(TOUR.find(([, till]) => w.cyc < till)[0]);
      const within = w.nuc[0].env > 0.3 && size(sub(c.p, w.nuc[0].c)) < w.nuc[0].r; // камера уже в ядре: выпустить её сквозь оболочку
      c.tau += dt; const g = goal(c.stop); c.v = [0, 0, 0];
      // Цель перескочила (митохондрия разделилась, Гольджи разобрался) — камера остаётся на месте и плавно летит к новой
      if (c.off && c.anchor && size(sub(g.anchor, c.anchor)) > 0.04) { const d = sub(c.anchor, g.anchor); c.off = add(c.off, d); c.aim = add(c.aim, d); c.look = add(c.look, d); c.ease = Math.min(c.ease, 0.3); c.view = null; } c.anchor = g.anchor;
      if (!c.off) { c.off = sub(c.p, g.anchor); c.aim = c.off; c.look = sub(add(c.p, c.f, Math.max(0.3, size(c.off) * 0.6)), g.anchor); c.ease = 0; c.dodge = [0, 0, 0]; c.view = null; }
      c.ease = Math.min(1, c.ease + dt * 0.5); const k = 1 - Math.exp(-dt * 2.3 * (g.slow || g.quick || 1) * c.ease); // двойное сглаживание: плавно и трогаемся, и тормозим
      const to = g.start ? openView(g, dt) : g.p; if (g.start) { c.aim = swing(c.aim, to, k); c.off = swing(c.off, c.aim, k); } else { c.aim = mix(c.aim, to, k); c.off = mix(c.off, c.aim, k); } c.look = mix(c.look, g.at, 1 - Math.exp(-dt * 2 * c.ease)); c.p = add(g.anchor, c.off);
      if (g.tight) c.dodge = mul(c.dodge, Math.exp(-dt * 3)); else if (w.depth(c.p) < 0.2) slide(c.p, within && !g.start ? 'nuc' : g.skip, dt); c.p = add(c.p, c.dodge);
      const f = norm(sub(add(g.anchor, c.look), c.p)), t = 1 - Math.exp(-dt * 3.5 * c.ease); c.f = norm(add(mul(c.f, 1 - t), f, t + 1e-4)); if (Math.abs(c.f[1]) < 0.9) c.u = norm(add(c.u, [0, 1, 0], dt * 0.6)); square();
    }
    return Object.assign(c, { move, choose(i) { if (i < 0) { c.mode = 'auto'; c.off = null; c.idle = 0; } else { c.mode = 'stop'; c.stop = -1; go(i); } }, shifted(m) { c.p = sub(c.p, m); c.off = c.anchor = null; } });
  }

  const PHASES = ['клетка растёт (G1)', 'удваивает ДНК (S)', 'готовится к делению (G2)', 'профаза: хромосомы уплотняются', 'прометафаза: оболочка ядра распалась', 'метафаза: хромосомы выстроились', 'анафаза: копии расходятся к полюсам', 'телофаза: клетка перетягивается пополам'];
  push({ id: 'living-cell', name: 'Живая клетка', group: 'micro', duration: END, turns: [-1e9, 1e9], fly: true }, {
    grid: [GRID], march: [MARCH], resolve: [RESOLVE], show: [SHOW], items: ITEM,
  }, (ctx, s) => {
    const w = makeCell(s), cam = makePilot(w, s);
    const raw = ctx.sized(0.75, { max: 760 }), hist = swap(() => ctx.sized(0.75, { max: 760, keep: true })), prim = new Float32Array(3 * MOST * 4), uPrim = ctx.data(3, MOST, prim), uGrid = ctx.target(G * TILES, G * Math.ceil(G / TILES), { full: true });
    const list = new Float32Array(ITEMS * 12), sorted = new Float32Array(ITEMS * 12), keys = new Float64Array(ITEMS), uState = ctx.data(768, ITEMS / 256, sorted);
    const crowd = Array.from({ length: 900 }, () => [s.rand(), s.rand(), s.rand(), s.rand()]);
    let frame = 0, was = null, count = 0, n = 0, turned = null, flown = false, lastAge = 0;

    const put = (a, ra, b, rb, hue, glow, kind, alpha) => {
      if (n >= ITEMS || alpha <= 0.01 || ra <= 0) return; const { p, f } = cam, z = ((a[0] + b[0]) / 2 - p[0]) * f[0] + ((a[1] + b[1]) / 2 - p[1]) * f[1] + ((a[2] + b[2]) / 2 - p[2]) * f[2]; if (z < -0.6) return;
      const i = n * 12; list[i] = a[0]; list[i + 1] = a[1]; list[i + 2] = a[2]; list[i + 3] = ra; list[i + 4] = b[0]; list[i + 5] = b[1]; list[i + 6] = b[2]; list[i + 7] = rb; list[i + 8] = hue; list[i + 9] = glow; list[i + 10] = kind; list[i + 11] = alpha;
      keys[n] = Math.round((40 - z) * 1e5) * 4096 + n; n++; // дальние — первыми, номер спрятан в младших разрядах
    };
    const ball = (p, r, hue, glow, kind = 0, alpha = 1) => put(p, r, p, r, hue, glow, kind, alpha);
    function bodies() {
      count = 0; const one = (a, b, m, r, kind, hue) => { if (count >= MOST || r < 0.004) return; prim.set([...a, r, ...b, kind, ...sub(m, mix(a, b, 0.5)), hue], count++ * 12); };
      for (const m of w.mito) one(m.a, m.b, m.m, m.r, 1, m.hue); for (const x of w.sacs) one(x.p, add(x.p, [0.001, 0, 0]), x.p, x.r, 3, x.hue);
      if (w.cond > 0.01) for (const x of w.chroms) for (const c of x.parts) one(c.a, c.b, c.m, c.r, 4, x.hue);
      ctx.write(uPrim, prim);
    }
    function details() {
      n = 0; const t = w.time, spindle = w.cyc > BREAK && w.cyc < TELO;
      for (const x of w.tubes) { if (x.len < 0.06) continue; const r = x.role === 1 ? 0.011 : 0.0065; for (let j = 0; j < JOINTS; j++) put(x.pts[j], r, x.pts[j + 1], r, x.role === 1 ? 0.86 : 0.8, spindle ? 0.12 : 0.05, 1, 1); if (x.grow > 0 && x.len < 0.99) ball(x.pts[JOINTS], r * 1.7, 0.5, 0.7); } // светлая шапочка — конец растёт
      for (const l of w.loads) if (l.p && l.r > 0.003) {
        ball(l.p, l.r, 0.36 + 0.2 * l.hue, 0.06, 2); if (!l.foot) continue;
        const [at, up, dir] = l.foot, walk = l.u * l.tube.long / 0.045, sd = cross(up, dir), hip = add(at, up, 0.04), h = l.out ? 0.56 : 0.02; put(add(l.p, up, -l.r * 0.9), 0.0035, hip, 0.0035, h, 0.15, 0, 1); // ножка мотора и две шагающие головки
        for (const k of [0, 1]) { const g = walk + k, step = Math.floor(g / 2) * 2, q = clamp((g - step - 1) * 1.6), x = (step - g + 1 + 2 * ramp(0, 1, q)) * 0.045 * (l.out ? 1 : -1) * 0.5, foot = add(add(add(at, dir, x * (l.out ? 1 : 1)), up, 0.012 + 0.02 * Math.sin(q * Math.PI)), sd, (k - 0.5) * 0.012); put(hip, 0.003, foot, 0.003, h, 0.1, 0, 1); ball(foot, 0.0085, h, 0.25); }
      }
      const whole = 1 - ramp(PRO, BREAK - 2, w.cyc), grown = w.cyc > PRO + 20 ? 0 : whole * ramp(0, 7, w.cyc); // сеть гладкой ЭПС на время деления разбирается
      if (grown > 0.02) { const pt = w.knots.map((k) => { const nr = w.skin(0, k.d, 1); return add(w.nuc[0].c, k.d, nr + 0.1 + (w.r * 0.93 - nr - 0.15) * k.f + 0.05 * Math.sin(t * 0.4 + k.ph)); }); pt.forEach((p, i) => { p[0] += 0.06 * Math.sin(t * 0.31 + i); p[1] += 0.06 * Math.sin(t * 0.27 + i * 2); pt[i] = w.skirt(p, 0.03); });
        for (const [i, j] of w.net) { // трубка слегка провисает и дышит
          const q = side(norm(sub(pt[j], pt[i]))), l = size(sub(pt[j], pt[i])) * 0.16; let a = pt[i]; for (let k = 1; k <= 5; k++) { const u = k / 5, b = w.skirt(add(add(mix(pt[i], pt[j], u), q, l * Math.sin(u * Math.PI) * Math.sin(i + j)), [0, 1, 0], l * 0.5 * Math.sin(u * 6.28) * Math.cos(i * 2 + t * 0.3)), 0.03), r = (0.0075 + 0.004 * (2 * Math.abs(u - 0.5)) ** 2) * grown; put(a, r, b, r, 0.15, 0.03, 0, 0.92); a = b; } } }
      for (const x of w.trips) if (x.p) { const a = clamp(x.t * 8) * clamp((1 - x.t) * 8); if (!x.rna) { ball(x.p, 0.024, 0.2, 0.08, 2, a); continue; }
        let q = x.p; for (let j = 0; j < 6; j++) { const e = add(q, norm([Math.sin(j * 1.7 + x.seed + t), Math.sin(j * 2.3 + x.seed * 2 + t * 1.2), Math.cos(j * 1.9 + x.seed)]), 0.022); put(q, 0.0036, e, 0.0036, 0.62, 0.45, 0, a); if (x.t > 0.55 && j % 2) ball(add(e, [0, 0.008, 0]), 0.0095, 0.36, 0.1, 0, a); q = e; } } // снаружи на РНК садятся рибосомы
      for (const x of w.atp) if (x.p) ball(x.p, 0.0052, 0.7, 1.1, 0, clamp(x.t * 2) * clamp((x.all - x.t) * 4));
      if (w.cond > 0.6 && w.cyc < TELO + 4) for (const p of w.kin) ball(p, 0.022, 0.92, 0.5, 0, ramp(0.6, 0.9, w.cond));
      // Рибосомы и белки вокруг камеры: облако повторяется, поэтому хватает нескольких сотен
      const many = Math.round(s.knob('crowd', 380)), W = 1.7, P = cam.p; if (w.depth(P) < 0.5) for (let i = 0; i < many; i++) { const h = crowd[i], p = [0, 1, 2].map((k) => { const x = h[k] * W + 0.02 * Math.sin(t * (1.3 + h[3]) + i * (k + 1.3)); return P[k] + ((x - P[k]) % W + W) % W - W / 2; });
        const far = size(sub(p, P)); if (far > W / 2 || w.depth(p) > -0.03) continue; const nuc = w.nuc.some((x) => x.env > 0.5 && size(sub(p, x.c)) < x.r + 0.03); if (nuc && i % 3) continue; ball(p, i % 4 ? 0.0036 + 0.003 * h[3] : 0.0085, i % 4 ? 0.25 + 0.6 * h[3] : 0.36, 0.05, 0, clamp((W / 2 - far) * 5) * 0.9); }
      const order = keys.subarray(0, n).sort(); for (let i = 0; i < n; i++) { const k = (order[i] % 4096) * 12; for (let j = 0; j < 12; j++) sorted[i * 12 + j] = list[k + j]; }
      ctx.write(uState, sorted);
    }
    function frameCam(dt, input, frozen) {
      if (w.shift) { cam.shifted(w.shift); if (was) was.p = sub(was.p, w.shift); w.shift = null; }
      if (!turned) turned = [...s.view]; const yaw = s.view[0] - turned[0], pitch = s.view[1] - turned[1]; turned = [...s.view];
      cam.move(dt, { yaw, pitch, push: input ? input.push : [0, 0, 0], fast: input && input.fast }, frozen); w.near = cam.p; w.guest = cam.stop === 7 ? cam.pick : null; w.clear = cam.mode !== 'free' && w.cyc > PRO + 4 && w.cyc < TELO;
    }
    const four = (f) => ({ vec4: [0, 1].flatMap(f) });
    return {
      stops: STOPS, get stop() { return cam.mode === 'auto' ? -1 : cam.mode === 'stop' ? cam.stop : null; }, go: cam.choose,
      busy: () => cam.mode !== 'auto', // камеру взял человек: сцену не сменять
      warm: [90, () => w.step(1 / 60)],
      fly(dt, input, frozen) { flown = true; frameCam(dt, input, frozen); },
      step() { w.step(1 / 60); },
      draw(out) {
        if (!flown) for (let left = Math.min(2, s.age - lastAge); left > 0; left -= 1 / 60) frameCam(Math.min(left, 1 / 60)); flown = false; lastAge = s.age;
        if (w.shift) frameCam(0);
        bodies(); details();
        const uFov = s.knob('uFov', 1.15), rot = [...cam.r, ...cam.u, ...cam.f], view = { uCam: [...cam.p], uRot: { mat3: rot }, uFov, uTime: w.time }, reach = w.axis.map((a) => Math.abs(a) * w.sep + w.r + 0.12), box = { uBox: mul(reach, -1), uSize: mul(reach, 2) };
        const j = (frame % 16) + 1, uFog = 0.21, hits = [0, 1, 2, 3].flatMap((i) => (w.hits[i] ? [...w.hits[i].p, w.time - w.hits[i].t] : [0, 0, 0, 99]));
        ctx.run('grid', uGrid, { ...box, uCount: count }, { uPrim });
        ctx.run('march', raw, { ...view, ...box, uSeed: s.seed, uJitter: [halton(j, 2) - 0.5, halton(j, 3) - 0.5], uNear: 0.035, uFog, uAxis: w.axis, uCell: [w.sep, w.r, w.neck, w.wob], uChrom: 1 - w.cond, uCore: w.core, uShut: w.shut ? w.lost * w.shut : 0,
          uMate: w.mate ? [...w.mate.p, w.mate.r] : [0, 0, 0, 0], uHits: { vec4: hits }, uNuc: four((i) => [...w.nuc[i].c, w.nuc[i].r]), uEnv: [w.nuc[0].env, w.nuc[1].env], uEr: four((i) => [...w.er[i].d, w.er[i].on]),
          uGol: four((i) => [...w.gol[i].p, w.gol[i].on]), uGolN: { vec3: [...w.gol[0].n, ...w.gol[1].n] }, uCen: four((i) => [...w.cen[i].p, w.cen[i].on]) }, { uPrim, uGrid });
        ctx.run('resolve', hist.b, { ...view, uCam0: was ? was.p : cam.p, uRot0: { mat3: was ? was.rot : rot }, uFirst: frame++ ? 0 : 1 }, { uTex: raw, uHist: hist.a });
        hist.flip(); was = { p: [...cam.p], rot }; ctx.run('show', out.color, {}, { uTex: hist.a });
        if (n) ctx.run('items', out.color, { ...view, uFog, uSkip: Math.max(0, w.depth(cam.p)) }, { uState, uDepth: hist.a }, { blend: 'over', tris: n * 6 });
      },
      facts() {
        const c = w.cyc, h = c < PRO ? 23 * clamp(c / PRO) : 23 + (c - PRO) / (END - PRO), num = (x) => x.toLocaleString('ru', { maximumFractionDigits: 1 });
        return [`Сейчас: ${PHASES[w.phase()]}`, `Камера: ${cam.mode === 'free' ? 'управляете вы' : cam.stop === 9 ? 'деление' : (STOPS[cam.stop] || STOPS[0]).toLowerCase()}`, `Возраст клетки: ${num(Math.max(0, h))} ч из 24`, `Поперечник: ${num(w.r * 6.7)} мкм`,
          `Митохондрий: ${w.mito.length}. Слияний: ${w.fused}, делений: ${w.split}`, `Пузырьков выпущено наружу: ${w.sent}, принято внутрь: ${w.taken}`, `Молекул РНК вышло из ядра: ${w.made}`];
      },
    };
  });
})();
