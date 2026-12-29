// Server Surfers: логотипы Android и Linux бегут по дата-центру, а управляет ими обученная нейросеть.
// Правила, сеть и обучение — в surf-game.js, веса — в surf-data.js, здесь ход забега и показ.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, figures, push } = KIT, { WIDE, TOP, HANG } = SURF;
  const EVERY = 2, LESSONS = 240, DEAD = 120; // такт бега — раз в 2 шага; тактов учёбы на шаг; шагов до новой попытки
  const FAR = 95, BOXES = 64, BITS = 64, DUST = 500, GATE = 420; // насколько далеко рисуем; сколько коробок и битов помещается; частиц; метров между переключателями
  const RACK = 0, RAMP = 1, RAM = 2, CABLE = 3, CARD = 4, POST = 5, ARCH = 6, KIND = { rack: RACK, ramp: RAMP, low: RAM, bar: CABLE, wall: CARD };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ru = (v, n = 0) => v.toLocaleString('ru', { minimumFractionDigits: n, maximumFractionDigits: n });
  const WALLS = ['серверы', 'матрица', 'оптоволокно'];
  const PERCENT = [5, 1, 2, 4, 5], DIGITS = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71222', '75757', '75717'].map((g) => [...g].map(Number)); // цифры 3 × 5, каждая строка — биты слева направо
  const COLORS = [[[0.012, 0.42, 0.09]], [[0.03, 0.035, 0.05], [0.8, 0.8, 0.8], [0.95, 0.5, 0.02]]]; // из чего рассыпаются Android и Tux

  // Мир — коробки, стены и пол, поэтому пересечения считаются точно, без шагов вдоль луча. Шагами считается только сам бегун.
  // Всё в координатах от бегуна: z = 0 — он сам. uState: в первой строке коробки по два числа-четвёрки, во второй — биты
  const WORLD = `uniform sampler2D uState; uniform mat3 uCam; uniform vec3 uEye; uniform float uFocus, uZ, uMany, uCoins, uShow; uniform vec2 uMe; uniform vec3 uWall;
#define HALL 4.7
#define ROOF 7.6
float h1(vec2 p){ return hash3(vec3(p, 7.)).x; }
struct Hit { float t; vec3 n; int id; vec4 a, b; };
// a: x середины, низ, z начала, вид; b: полуширина, верх, z конца, случайное число
Hit trace(vec3 o, vec3 d){
  Hit h; h.t = 200.; h.n = vec3(0., 0., -1.); h.id = -1; h.a = h.b = vec4(0);
  float t = d.y < 0. ? -o.y/d.y : (ROOF - o.y)/max(d.y, 1e-5); if (t < h.t) { h.t = t; h.n = vec3(0., d.y < 0. ? 1. : -1., 0.); h.id = d.y < 0. ? 10 : 12; }
  t = (HALL*sign(d.x) - o.x)/(abs(d.x) < 1e-5 ? 1e-5 : d.x); if (t > 0. && t < h.t) { h.t = t; h.n = vec3(-sign(d.x), 0., 0.); h.id = 11; }
  for (int i = 0; i < int(uMany); i++) {
    vec4 a = texelFetch(uState, ivec2(i*2, 0), 0); if (a.z - o.z > h.t*d.z) break; // коробки идут от ближних к дальним
    vec4 b = texelFetch(uState, ivec2(i*2 + 1, 0), 0); vec3 inv = 1./(d + vec3(1e-6)), p = (vec3(a.x - b.x, a.y, a.z) - o)*inv, q = (vec3(a.x + b.x, b.y, b.z) - o)*inv, lo = min(p, q), hi = max(p, q);
    float s = max(lo.x, max(lo.y, lo.z)), e = min(hi.x, min(hi.y, hi.z)); vec3 n = -sign(d)*step(lo.yzx, lo)*step(lo.zxy, lo);
    if (int(a.w) == ${RAMP}) { float k = b.y/(b.z - a.z), f = o.y - (o.z - a.z)*k, g = d.y - k*d.z, u = -f/g; if (g < 0.) { if (u > s) { s = u; n = normalize(vec3(0., 1., -k)); } } else e = min(e, u); }
    if (s < e && s > 0. && s < h.t) { h.t = s; h.n = n; h.id = int(a.w); h.a = a; h.b = b; }
  }
  return h;
}
float box2(vec2 p, vec2 b){ p = abs(p) - b; return length(max(p, 0.)) + min(max(p.x, p.y), 0.); }
// Лицо серверов: u — вдоль стойки и вверх, w — размер пикселя на поверхности. rgb — свой свет, a — сколько света отражает
vec4 servers(vec2 u, float seed, vec2 w){
  vec2 c = vec2(1.3, .2), id = floor(u/c), f = u - id*c; float r = h1(id + seed), fine = smoothstep(.12, .03, w.x), row = smoothstep(.14, .05, w.y);
  float gap = smoothstep(.0, .05 + w.x, min(f.x, c.x - f.x))*mix(.8, smoothstep(.0, .02 + w.y, min(f.y, c.y - f.y)), row), mesh = mix(.75, .55 + .45*step(.5, fract(f.x*14.)), fine*step(.45, r));
  float far = smoothstep(.12, .5, max(w.x, w.y*3.)); // вдали отдельные блоки мельче пикселя: вместо ряби — ровный тон
  vec3 e = vec3(0); float blink = step(.35, fract(r*9. + floor(uTime*(2. + 6.*r))*.381)); vec2 q = f - vec2(.16, .1);
  vec3 tone = r > .93 ? vec3(1., .12, .03) : bright(uPhase + .12*floor(r*4.) + .45);
  e += tone*blink*mix(.045, 2.2*smoothstep(.035, .02, abs(q.x))*smoothstep(.035, .02, abs(q.y)), fine*row);
  e += bright(uPhase + .5)*mix(.03, .9*step(.3, f.x)*step(f.x, .3 + .7*fract(r*37.))*smoothstep(.016, .008, abs(q.y)), row*fine)*step(.55, fract(r*17.))*(.7 + uBass);
  return vec4(mix(e, bright(uPhase + .5)*.02, far), mix((.045 + .05*fract(r*5.))*gap*mesh, .045, far));
}
// Дождь символов: u — поперёк столбцов и вдоль них, капли бегут к меньшему u.y
vec3 rain(vec2 u, float seed, vec2 w){
  vec2 c = vec2(.5, .57), id = floor(u/c), f = u/c - id; float r = h1(vec2(id.x, seed)), q = h1(vec2(id.x, seed + 9.)), fall = 1. - fract(id.y*c.y/(5. + 6.*r) + uTime*(.25 + .35*q) + r*17.);
  vec2 k = floor(f*vec2(6., 7.)); float same = floor(uTime*(.7 + 3.*q) + 7.*h1(id + seed)), ink = step(.5, h1(id*vec2(7., 11.) + k + same*5. + seed))*step(k.x, 4.)*step(k.y, 5.); // знак — случайный узор 5 × 6, время от времени меняется
  float near = smoothstep(.13, .04, max(w.x, w.y)), b = pow(fall, 2.5)*step(.12, q), head = smoothstep(.88, .97, fall);
  b = mix(.28, b, smoothstep(.9, .3, max(w.x, w.y)));
  return mix(vec3(.02, .75, .16), vec3(.55, 1., .65), head*near)*b*mix(.42, ink*(1. + 1.2*head), near)*1.05*(1. + uBass);
}
// Оптоволокно: u — вдоль бега и поперёк нитей
vec3 fibre(vec2 u, float seed, vec2 w){
  float c = .24, id = floor(u.y/c), r = h1(vec2(id, seed)), d = abs(u.y/c - id - .5)*c, go = fract(u.x*(.012 + .02*r) - uTime*(.5 + 1.1*fract(r*7.)) + r*9.), line = mix(.16, smoothstep(.028 + w.y, .012, d), smoothstep(.2, .06, w.y));
  return bright(uPhase + .15*floor(r*5.) + .3)*line*(.09 + 2.2*pow(go, 7.))*(1. + uBass);
}
vec3 floorLook(vec2 p, vec2 w, out float shine){
  vec2 g = vec2(p.x, p.y + uZ); float fine = smoothstep(.16, .04, w.y), ix = floor(g.x/.275), iz = floor(g.y/4.), r = h1(vec2(ix, iz)); shine = 1.;
  // Дорожки платы: прямые, с изломом под 45° в начале каждого куска
  float z = g.y - iz*4., jog = (r > .6 ? .275 : 0.)*clamp((z - 1.)/.275, 0., 1.), x = g.x - (ix + .5)*.275, on = step(.3, r), line = min(abs(x + jog - (r > .6 ? .275 : 0.)), abs(x - jog)), wire = on*smoothstep(.03 + w.x, .03, line);
  vec3 c = mix(vec3(.004, .035, .024), palette(uPhase + .3)*.06, .35)*(.8 + .4*h1(floor(g/2.2))), copper = vec3(.05, .2, .11);
  c = mix(c, copper, wire*.8); float via = smoothstep(.09, .07, length(vec2(x, z - .6)))*fine*on; c = mix(c, vec3(.5, .33, .08), via);
  float pulse = pow(fract(g.y*.045 - uTime*(.5 + r) + r*7.), 14.)*step(.62, fract(r*13.)); c += bright(uPhase + r*.4)*wire*pulse*(1.4 + 2.*uTreble);
  float lane = abs(abs(g.x) - ${(WIDE / 2).toFixed(2)}), edge = abs(abs(g.x) - ${(WIDE * 1.5).toFixed(2)}); c += bright(uPhase + .5)*(.5*smoothstep(.03 + w.x, .02, edge) + .16*smoothstep(.025 + w.x, .015, lane)*mix(.5, step(.5, fract(g.y*.5)), fine))*(1. + uBass);
  if (abs(g.x) > ${(WIDE * 1.5 + 0.1).toFixed(2)}) { vec2 k = vec2(1.1, 2.4), id = floor(vec2(abs(g.x) - 3.4, g.y)/k), f = vec2(abs(g.x) - 3.4, g.y) - (id + .5)*k; float s = h1(id + 31.*sign(g.x)); // микросхемы по краям
    if (s > .35) { float d = box2(f, vec2(.3, .5 + .4*s)); c = mix(c, vec3(.35, .3, .2), step(d, .1)*step(.5, fract(g.y*6.))*fine); c = mix(vec3(.012), c, smoothstep(.0, .02 + w.x, d)); } }
  return c;
}
vec3 fog(){ return palette(uPhase + .55)*.035 + vec3(.002, .004, .008); }
// Цвет точки, куда попал луч: свет ламп потолка, собственный свет, тени у подножия
vec3 shade(Hit h, vec3 o, vec3 d, out float shine){
  vec3 p = o + d*h.t, n = h.n, e = vec3(0), c = vec3(.05); shine = 0.; float px = h.t/uRes.y/uFocus, slant = max(abs(dot(d, n)), .02); vec2 w = vec2(px/slant, px);
  if (h.id == 10) {
    c = floorLook(p.xz, vec2(px, px/slant), shine); float dark = 1.;
    for (int i = 0; i < int(uMany); i++) { vec4 a = texelFetch(uState, ivec2(i*2, 0), 0); if (a.z - p.z > 2.) break; vec4 b = texelFetch(uState, ivec2(i*2 + 1, 0), 0);
      vec2 q = max(abs(p.xz - vec2(a.x, .5*(a.z + b.z))) - vec2(b.x, .5*(b.z - a.z)), 0.); dark *= 1. - (a.y > .1 ? .3 : .65)*exp(-length(q)*3.2); }
    c *= dark; shine *= .4 + .6*dark;
    e += bright(uPhase + .35)*1.5*smoothstep(.16, .1, abs(p.z - uWall.z)); // порог между участками
  } else if (h.id > 10 && (p.z < uWall.z ? uWall.x : uWall.y) > .5) { // стены и потолок из огоньков
    bool side = h.id == 11; vec2 u = vec2(p.z + uZ, side ? p.y : p.x); float seed = 3. + sign(p.x)*float(side)*20.; c = vec3(.008);
    e = (p.z < uWall.z ? uWall.x : uWall.y) < 1.5 ? (side ? rain(u, seed, w) : rain(u.yx, seed, w.yx)) : fibre(u, seed, w);
    e += bright(uPhase + .35)*1.5*smoothstep(.16, .1, abs(p.z - uWall.z)); if (side) e += bright(uPhase + .5)*.5*smoothstep(.05, .03, abs(p.y - .12));
  } else if (h.id == 11) { vec4 s = servers(vec2(p.z + uZ, p.y), sign(p.x)*50., w); c = vec3(s.a)*vec3(.8, .9, 1.1)*smoothstep(0., .5, p.y); e = s.rgb*smoothstep(6., 4., p.y); e += bright(uPhase + .5)*.5*smoothstep(.05, .03, abs(p.y - .12)); }
  else if (h.id == 12) { float z = fract((p.z + uZ)/9.), l = smoothstep(.0, .01, z)*smoothstep(.32, .31, z); c = vec3(.01); e = mix(vec3(1.), bright(uPhase + .5), .35)*l*smoothstep(.55, .5, abs(abs(p.x) - 1.9))*1.8; }
  else {
    vec3 a = vec3(h.a.x - h.b.x, h.a.y, h.a.z), b = vec3(h.a.x + h.b.x, h.b.y, h.b.z), q = p - a, z = b - a; float r = h.b.w; bool rush = fract(h.a.w) > .2;
    vec3 near = min(q, z - q) + abs(n)*9.; float rim = min(near.x, min(near.y, near.z)), line = smoothstep(.045 + px, .03, rim); vec2 f = vec2(p.x - h.a.x, q.y); // f — на лицевой стороне: от середины и от низа
    if (h.id == ${RACK}) {
      if (abs(n.x) > .5) { vec4 s = servers(q.zy, r*90., w); c = vec3(s.a*1.5); e = s.rgb; }
      else if (n.y > .5) { c = vec3(.07, .075, .09)*(.7 + .3*step(.5, fract(q.z*3.))*step(abs(f.x), .7)); float arrow = fract(q.z*.35 + abs(f.x)*.35); e = bright(uPhase + .35)*.35*step(.8, arrow)*step(abs(f.x), .5); }
      else { vec4 s = servers(vec2(f.x*.8 + .65, q.y), r*70., vec2(px)); c = vec3(s.a*2.); e = s.rgb; float grid = smoothstep(.02, .0, abs(fract(f.x*4.) - .5)*.25 - .1); c *= .7 + .5*grid; }
      vec3 tone = rush ? vec3(1., .1, .02) : bright(uPhase + .5); e += tone*line*(rush ? 1.6 : .55);
      if (rush && n.z < -.5) { float lamp = length(vec2(abs(f.x) - .55, f.y - .5)); e += vec3(1., .85, .6)*(5.*smoothstep(.2, .16, lamp) + .5*exp(-lamp*4.)); e = mix(e, vec3(.9, .35, .0)*step(.5, fract((f.x + f.y)*2.5)), step(1.0, f.y)*step(f.y, 1.3)); c *= .6; }
    } else if (h.id == ${RAMP}) { // плоский шлейф: по нему забегают на стойку
      float k = fract(f.x*6.); vec3 t = bright(uPhase + floor(f.x*6.)*.11); c = n.y > .2 ? t*.16*(.35 + .65*sin(k*3.1416)) : vec3(.03); float up = fract(q.z*.55 - uTime*1.2 + abs(f.x)*.55); e = n.y > .2 ? t*.7*step(.78, up)*step(abs(f.x), .8) : vec3(0); e += bright(uPhase + .35)*line*.8;
    } else if (h.id == ${RAM}) { // планка памяти с подсветкой
      c = vec3(.01, .09, .05); if (abs(n.z) > .5) { float chip = box2(vec2((fract((f.x + .95)/.38) - .5)*.38, f.y - .42), vec2(.14, .2)); c = mix(vec3(.012), c, smoothstep(0., .015, chip)); if (f.y < .14) c = vec3(.75, .48, .1)*step(.3, fract(f.x*12.)); }
      e = bright(uPhase + f.x*.25 + uTime*.35)*1.1*smoothstep(.70, .74, q.y)*(1. + uBass);
    } else if (h.id == ${CABLE}) { // пучок кабелей: лежит на стойках, под ним можно проскользнуть
      float k = q.y/z.y*6. + .3*sin(f.x*2.5 + r*20.), v = fract(k) - .5, m = floor(k); vec3 t = bright(uPhase + m*.17 + r); c = t*.22*sqrt(max(1. - 4.*v*v, .03)); float go = fract(f.x*.6 - uTime*(1. + .3*m) + m*.37); e = t*1.6*smoothstep(.12, .0, abs(v))*pow(go, 10.);
      e += vec3(1., .55, .05)*1.4*smoothstep(.09, .06, q.y)*step(.5, fract(f.x*2.6 - uTime*.6)); if (n.y < -.5) c *= .3;
    } else if (h.id == ${CARD}) { // видеокарта во весь рост: только обходить
      c = vec3(.035, .037, .045); if (n.z < -.5) { vec2 v = vec2(f.x, (fract(f.y/1.2) - .5)*1.2); float l = length(v), an = atan(v.y, v.x) + uTime*9.*(f.y > 1.2 ? 1. : -1.) + l*2.5, blade = smoothstep(.2, .5, abs(fract(an*9./6.2832) - .5)*2.);
        if (l < .52) { c = vec3(.012) + vec3(.06, .065, .08)*blade; if (l < .15) c = vec3(.09); } e = bright(uPhase + .15)*1.5*smoothstep(.03, .01, abs(l - .545)); }
      else c *= .5 + .7*step(.4, fract(q.y*9.)); e += vec3(1., .12, .05)*line*.9;
    } else if (h.id == ${POST}) c = vec3(.16, .17, .2);
    else { e = mix(bright(uPhase + .2 + p.y*.1 - uTime*.3), vec3(1.), .25)*(.35 + 1.4*step(.5, fract((p.y + abs(p.x))*1.2 - uTime*2.))); }
  }
  if (n.y > .5) { float k = length(vec2(p.x - uMe.x, p.z)*vec2(1., 1.1)); c *= 1. - uShow*.75*smoothstep(.75, .1, k)*exp(-max(uMe.y - p.y, 0.)*.7)*step(p.y, uMe.y + .3); }
  float lamp = .55 + .45*cos((p.z + uZ - 1.4)*.698); // под лампами светлее
  vec3 lit = vec3(.35) + vec3(.95, 1., 1.1)*1.5*lamp*max(n.y, 0.) + vec3(.8, .9, 1.)*1.1*max(-n.z, 0.) + .4*abs(n.x);
  return mix(fog(), c*lit + e, exp(-h.t*h.t/2300.));
}`;

  // Бегуны — фигуры из простых тел. Ответ: расстояние и номер цвета
  const RUNNER = `
float cap(vec3 p, vec3 a, vec3 b, float r){ p -= a; b -= a; return length(p - b*clamp(dot(p, b)/dot(b, b), 0., 1.)) - r; }
float egg(vec3 p, vec3 r){ float k = length(p/r); return k*(k - 1.)/max(length(p/(r*r)), 1e-4); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.)/k; return min(a, b) - h*h*k*.25; }
vec2 pick(vec2 a, vec2 b){ return a.x < b.x ? a : b; }
vec2 bot(vec3 p){ // Android: 0 — зелёный, 1 — глаза
  float s = sign(p.x), sw = mix(sin(uRun)*s, .55*s, uAir), d; vec3 m = vec3(abs(p.x), p.yz);
  vec2 c = vec2(length(p.xz) - .34, abs(p.y - .74) - .29); d = min(max(c.x, c.y), 0.) + length(max(c, 0.)) - .04;
  float head = max(length(p - vec3(0, 1.12, 0)) - .38, 1.12 - p.y); d = min(d, head);
  d = min(d, cap(m, vec3(.17, 1.42, 0), vec3(.28, 1.62, 0), .022));
  float a = -sw*.9 - uAir*1.6*step(0., s); vec3 q = m - vec3(.49, .97, 0); q.yz = rot(a)*q.yz; d = min(d, cap(q, vec3(0), vec3(0, -.38, 0), .09));
  q = m - vec3(.16, .45, 0); q.yz = rot(sw*.95)*q.yz; d = min(d, cap(q, vec3(0), vec3(0, -.33, 0), .1));
  return pick(vec2(d, 0.), vec2(length(m - vec3(.15, 1.29, .31)) - .042, 1.));
}
vec2 tux(vec3 p){ // Tux: 2 — чёрный, 3 — белый, 4 — клюв и лапы, 5 — зрачки
  float s = sign(p.x), sw = mix(sin(uRun)*s, .5*s, uAir); p.xy = rot(.09*sin(uRun)*(1. - uAir))*p.xy; vec3 m = vec3(abs(p.x), p.yz);
  float d = smin(egg(p - vec3(0, .62, 0), vec3(.44, .56, .38)), egg(p - vec3(0, 1.22, .02), vec3(.27, .32, .27)), .22);
  vec3 q = m - vec3(.36, .95, 0); q.xy = rot(-.45 - uAir*1.1 - .25*abs(sin(uRun)))*q.xy; q.yz = rot(-sw*.6)*q.yz; float wing = egg(q - vec3(0, -.3, 0), vec3(.075, .36, .16)); d = min(d, wing);
  float white = egg(p - vec3(0, .58, .13), vec3(.34, .46, .3)); white = min(white, egg(m - vec3(.1, 1.27, .2), vec3(.085, .11, .09)));
  vec2 r = pick(vec2(d, 2.), vec2(white, 3.)); r = pick(r, vec2(egg(p - vec3(0, 1.13, .3), vec3(.13, .055, .15)), 4.)); r = pick(r, vec2(length(m - vec3(.085, 1.27, .285)) - .032, 5.));
  q = m - vec3(.2, .08 + .16*max(sw, 0.), .08 - .3*sw*(1. - uAir)); return pick(r, vec2(egg(q, vec3(.17, .085, .27)), 4.));
}
vec2 runner(vec3 p){ // p — от точки под ногами; в кувырке фигура сжимается и крутится
  float k = mix(1., .6, smoothstep(0., .12, uTuck)*smoothstep(1., .88, uTuck)); p.xz = rot(uTurn)*p.xz;
  if (k < 1.) { p.y -= .5; p.yz = rot(-6.2832*uTuck)*p.yz; p = p/k + vec3(0, .8, 0); }
  vec2 r = uWho < .5 ? bot(p) : tux(p); r.x *= k*.85; return r;
}`;
  // Мир и бегун — два прохода: один общий шейдер Direct3D не собирает. Расстояние до мира лежит в альфе, по нему бегун прячется за помехи
  const VIEW = FRAG + NOISE + WORLD + `
void main(){
  vec3 o = uEye, d = normalize(uCam*vec3(UV, uFocus)); float shine, none; Hit h = trace(o, d); vec3 c = shade(h, o, d, shine);
  if (shine > .01) { vec3 p = o + d*h.t + vec3(0., .002, 0.), r = reflect(d, vec3(0., 1., 0.)); float f = .06 + .6*pow(1. - abs(d.y), 4.); Hit g = trace(p, r); c += shade(g, p, r, none)*f*shine*exp(-h.t*h.t/2300.); }
  // Биты: монетки с нулём и единицей
  for (int i = 0; i < int(uCoins); i++) { vec4 b = texelFetch(uState, ivec2(i, 1), 0); float t = (b.z - o.z)/d.z; if (t < 0. || t > h.t) continue; vec2 q = o.xy + d.xy*t - b.xy; if (dot(q, q) > .4) continue;
    float a = cos(uTime*3.2 + b.w*2.), pix = t/uRes.y/uFocus, wide = max(abs(a), .14); q.x /= wide; float l = length(q), on = smoothstep(.34, .34 - 2.*pix/wide, l); if (on <= 0.) { c += bright(uPhase + .15)*.10*exp(-max(l - .34, 0.)*9.); continue; }
    float ring = smoothstep(.05, .03, abs(l - .3)), sign_ = b.w > .5 ? box2(q, vec2(.035, .14)) : abs(length(q*vec2(1.35, 1.)) - .12) - .03; vec3 gold = mix(bright(uPhase + .15), vec3(1., .5, .04), .8); c = mix(c, gold*(.45 + .9*ring + 1.6*smoothstep(.02, .0, sign_)), on); h.t = t; }
  outColor = vec4(min(max(c, 0.), 6.), h.t);
}`;
  const BODY = FRAG + `uniform sampler2D uTex; uniform mat3 uCam; uniform vec3 uEye; uniform float uFocus, uWho, uRun, uTurn, uTuck, uAir, uFade, uFlash, uShow; uniform vec2 uMe;` + RUNNER + `
void main(){
  vec3 o = uEye, d = normalize(uCam*vec3(UV, uFocus)); vec4 back = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); vec3 c = back.rgb; float wall = back.a;
  vec3 at = vec3(uMe, 0), m = o - at - vec3(0, .85, 0); float b = dot(m, d), k = b*b - dot(m, m) + 1.5;
  if (uShow > .5 && k > 0. && -b + sqrt(k) > 0.) {
    float t = max(-b - sqrt(k), 0.), far = min(-b + sqrt(k), wall), last = 9., pix = 1./uRes.y/uFocus; vec2 s = vec2(9);
    for (int i = 0; i < 56 && t < far; i++) { s = runner(o + d*t - at); last = min(last, s.x/(t*pix)); if (s.x < .5*pix*t) break; t += s.x; }
    if (t < far && s.x < 2.*pix*t) {
      vec3 p = o + d*t - at, n = vec3(0); for (int i = 0; i < 4; i++) { vec3 e = .5773*(2.*vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.); n += e*runner(p + e*.002).x; } n = normalize(n);
      int id = int(s.y + .5); vec3 a = id == 0 ? vec3(.012, .36, .075) : id == 1 || id == 3 ? vec3(.8) : id == 4 ? vec3(.95, .42, .015) : vec3(.014, .016, .022);
      float key = max(dot(n, normalize(vec3(-.35, .8, -.55))), 0.), rim = pow(1. - max(dot(n, -d), 0.), 3.), gloss = pow(max(dot(n, normalize(normalize(vec3(-.35, .8, -.55)) - d)), 0.), 40.);
      c = a*(.35 + 1.05*key + .25*n.y) + rim*mix(bright(uPhase + .5), vec3(1.), .3)*(id == 0 ? .25 : .5) + gloss*.3;
    }
  }
  c = mix(c, vec3(1.), uFlash)*uFade; outColor = vec4(min(max(c, 0.), 6.), 1.);
}`;
  // Сглаживание лесенок: ищем границу по яркости и усредняем вдоль неё (FXAA)
  const SMOOTH = FRAG + `uniform sampler2D uTex; vec3 T(vec2 p){ return texture(uTex, p).rgb; } float Y(vec3 c){ float l = dot(c, vec3(.3, .59, .11)); return sqrt(l/(l + .4)); }
void main(){
  vec2 e = 1./uRes, q = gl_FragCoord.xy*e; vec3 c = T(q); float m = Y(c), a = Y(T(q + e*vec2(-1,-1))), b = Y(T(q + e*vec2(1,-1))), f = Y(T(q + e*vec2(-1,1))), g = Y(T(q + e)), lo = min(m, min(min(a, b), min(f, g))), hi = max(m, max(max(a, b), max(f, g)));
  if (hi - lo > max(.03, hi*.1)) {
    vec2 d = vec2(f + g - a - b, a + f - b - g); d = clamp(d/(min(abs(d.x), abs(d.y)) + max((a + b + f + g)*.03, .008)), -8., 8.)*e;
    vec3 u = .5*(T(q + d*(1./3. - .5)) + T(q + d*(2./3. - .5))), v = u*.5 + .25*(T(q - d*.5) + T(q + d*.5)); float y = Y(v); c = y < lo || y > hi ? u : v;
  }
  outColor = vec4(c, 1.);
}`;
  // vB: цвет и видимость; красное меньше нуля — цвет из палитры со сдвигом −r, тогда g — яркость
  const INK = 'vec3 c = vB.x < 0. ? bright(uPhase - vB.x)*vB.y : vB.rgb; ';

  push({ id: 'server-surf', name: 'Server Surfers', group: 'learn', duration: 90, glow: 0.3 }, {
    view: [VIEW], body: [BODY], smooth: [SMOOTH],
    dot: sprites(INK + 'outColor = vec4(c*vB.w, vB.w);'),
    // Кнопка со стрелкой: угол vA.z поворачивает её целиком. vB: желание сети, выбрана ли, видимость
    pad: sprites(`vec2 a = abs(u); float d = length(max(a - .62, 0.)) - .3, in_ = smoothstep(pix, -pix, d), rim = smoothstep(.07 + pix, .07, abs(d + .05)); float head = max(abs(u.x) + u.y - .55, -u.y + .0), stem = max(abs(u.x) - .17, abs(u.y + .22) - .3), arrow = smoothstep(pix, -pix, min(head, stem));
      vec3 t = bright(uPhase + .5); vec3 c = mix(vec3(.01), t*.5, vB.x*.7) + rim*t*(.25 + vB.x) + arrow*mix(vec3(.25), vec3(1.), max(vB.x, vB.y)) + vB.y*t*.6; float on = in_*vB.z*max(.6, max(rim, arrow)); outColor = vec4(c*on, on);`),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, level = clamp(Math.round(s.knob('level', 4)) - 1, 0, 3), FOCUS = clamp(0.2 + asp * 0.6, 0.5, 1.15);
    // Отдельные ряды случайных чисел: включили обучение или бросили помеху — дорога дальше та же
    const own = () => SURF.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forRoad = own(), forSchool = own(), forLook = own(), forGift = own(), first = s.rand() < 0.5 ? 0 : 1, forWalls = own();
    const rules = {}, tune = () => { rules.dense = s.knob('dense', 1); rules.swift = s.knob('swift', 1); }; tune();
    const learns = () => s.knob('learn', 1) > 0.5, shows = () => s.knob('gaze', 1) > 0.5, chosen = () => Math.round(s.knob('who', 0)); learns(); shows(); chosen();
    const wall = () => Math.round(s.knob('walls', 0)); wall();
    let mind = level ? Float64Array.from(SURF_LEVELS[level - 1]) : SURF.newborn(forNet); const school = SURF.school({ w: mind, rand: forSchool, rules, rate: SURF.RATES[level] });
    const list = new Float32Array(BOXES * 2 * 2 * 4), uState = ctx.data(BOXES * 2, 2, list), world = ctx.sized(1), scene = ctx.sized(1), dots = figures(ctx, 1536), pads = figures(ctx, 256);
    let W, step = 0, dead = 0, tries = 0, best = 0, total = 0, who = first, gate = GATE, flash = 0, shake = 0, turn = 0, twist = 0, run = 0, lift = 0, camX = 0, dust = [], born = 0, picked = [0, 0, 0, 0], will = [0, 0, 0, 0], cam = null, gifts = 0, zone = [0, 1, 0];
    const start = () => { W = SURF.road({ rand: forRoad, rules }); tries++; dead = turn = twist = run = born = 0; gate = GATE; lift = camX = 0; zone = [0, 1 + Math.floor(forWalls() * 2), 110 + forWalls() * 60]; }; // начинаем с серверов
    start();
    const hero = () => (chosen() ? chosen() - 1 : who), R = (a, b) => a + forLook() * (b - a);
    const speck = (x, y, z, vx, vy, vz, life, size, r, g, b) => { if (dust.length < DUST) dust.push({ x, y, z, vx, vy, vz, life, age: 0, size, r, g, b }); };
    const burst = (n, power) => { const set = COLORS[hero()], { me } = W; for (let i = 0; i < n; i++) { const c = set[Math.floor(R(0, set.length))]; speck(me.x + R(-0.4, 0.4), me.y + R(0.1, 1.5), me.z + R(-0.3, 0.3), R(-1, 1) * power, R(0.2, 1.3) * power, R(-1, 0.4) * power, R(0.8, 2), R(0.035, 0.085), ...c); } };

    // Камера позади и сверху. axes — вправо, вверх, вперёд, по столбцам
    function look() {
      const eye = [camX * 0.6 + Math.sin(step * 1.9) * shake * 0.15, 3.75 + lift * 0.55 + Math.cos(step * 2.3) * shake * 0.12, -5.7], to = [camX * 0.75, 0.1 + lift * 0.6, 5.2], f = to.map((v, i) => v - eye[i]), l = Math.hypot(...f); f.forEach((v, i) => { f[i] = v / l; });
      const q = Math.hypot(f[0], f[2]), r = [f[2] / q, 0, -f[0] / q], u = [f[1] * r[2], f[2] * r[0] - f[0] * r[2], -f[1] * r[0]]; cam = { eye, axes: [...r, ...u, ...f] };
    }
    function project(x, y, z) { // z — от бегуна; ответ: место на экране и масштаб
      const { eye, axes: a } = cam, d = [x - eye[0], y - eye[1], z - eye[2]], w = d[0] * a[6] + d[1] * a[7] + d[2] * a[8]; if (w < 0.3) return null;
      return [(d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) / w * FOCUS, (d[0] * a[3] + d[1] * a[4] + d[2] * a[5]) / w * FOCUS, FOCUS / w];
    }
    function crash(b) {
      W.items.push(b); // тренировка убирает помеху после удара, а здесь она остаётся на месте
      best = Math.max(best, W.me.z); dead = 1; shake = 1; flash = 0.12; burst(170, 5.5);
    }
    function fill(z, part) { // коробки и биты для шейдера, от ближних к дальним
      const boxes = []; const box = (x, y0, z0, kind, half, y1, z1, look) => { if (z1 > -7 && z0 < FAR) boxes.push([x, y0, z0, kind, half, y1, z1, look]); };
      for (const b of W.items) {
        const x = b.lane * WIDE, shift = (b.pz0 - b.z0) * (1 - part), a = b.z0 + shift - z, e = b.z1 + shift - z;
        if (b.kind === 'bar') { box(x, HANG, a, CABLE, 0.98, TOP, e, b.look); for (const k of [-1, 1]) box(x + k * 0.98, 0, a + 0.15, POST, 0.05, TOP + 0.1, e - 0.15, 0); } else box(x, 0, a, KIND[b.kind] + (b.rush ? 0.5 : 0), 0.98, b.h, e, b.look);
      }
      const g = gate - z; if (!chosen()) { for (const k of [-1, 1]) box(k * 4.2, 0, g, ARCH, 0.2, 6, g + 0.5, 0); box(0, 5.7, g, ARCH, 4, 6.2, g + 0.5, 0); }
      boxes.sort((p, q) => p[2] - q[2]); boxes.length = Math.min(boxes.length, BOXES); boxes.forEach((b, i) => list.set(b, i * 8));
      let n = 0; const row = BOXES * 8; for (const c of W.bits) if (c.z - z > -5 && c.z - z < 60 && n < BITS) list.set([c.lane * WIDE, c.y, c.z - z, c.look], row + 4 * n++);
      ctx.write(uState, list); return [boxes.length, n];
    }

    // ---------- Надписи и кнопки ----------
    let nd = 0; const dot = (x, y, size, r, g, b, on, spin = 0) => { if (nd < dots.max) dots.put(nd++, x, y, spin, size / 2, r, g, b, on); };
    function number(v, x, y, p, r, g, b) { for (const ch of String(v)) { (ch === '%' ? PERCENT : DIGITS[+ch]).forEach((row, i) => { for (let c = 0; c < 3; c++) if (row >> 2 - c & 1) dot(x + (c + 0.5) * p, y - (i + 0.5) * p, p * 1.02, r, g, b, 1); }); x += 4 * p; } return x; }
    function board(z) {
      const p = asp > 1 ? 0.0075 : 0.006, x = -asp / 2 + 0.05, y = 0.4; /* выше — кнопка «Меню» */ let e = number(Math.floor(z), x, y, p, 1, 1, 1);
      ['#...#', '##.##', '#.#.#', '#...#', '#...#'].forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') dot(e + (c + 1.5) * p, y - (r + 0.5) * p, p * 1.02, -0.5, 0.8, 0, 1); }));
      const q = y - 7.5 * p; [[1, 0], [2, 0], [0, 1], [3, 1], [0, 2], [3, 2], [0, 3], [3, 3], [1, 4], [2, 4]].forEach(([c, r]) => dot(x + (c + 0.5) * p, q - (r + 0.5) * p, p * 1.02, 1, 0.6, 0.08, 1)); number(total + W.got, x + 6 * p, q, p, 1, 0.75, 0.3); // монетка и сколько собрано
    }

    // Кнопки: чего хочет сеть. На широком экране — в углу, на телефоне — внизу посередине
    const wide = asp > 1, SIZE = wide ? 0.034 : 0.03, STEP = SIZE * 2.25, PX = wide ? asp / 2 - 0.23 : 0, PY = wide ? 0.4 : -0.33, KEYS = [[0, Math.PI / 2], [3, Math.PI], [2, 0], [1, -Math.PI / 2]]; // влево, вниз, вверх, вправо
    function chances() {
      const p = SIZE * 0.13, y = PY - SIZE * 1.35, back = STEP * 4 / 9, max = Math.max(...will); // тёмная подложка: всё видно и поверх «матрицы»
      for (let i = 0; i < 36; i++) dot(PX + (i % 9 - 4) * back, y - 2.5 * p + Math.floor(i / 9) * back, back, 0, 0, 0, 0.85);
      KEYS.forEach(([i], k) => { const text = Math.round(will[i] * 100) + '%', c = will[i] === max ? 1 : 0.45; number(text, PX + (k - 1.5) * STEP - (text.length * 4 - 1) * p / 2, y, p, c, c, c); });
    }

    return {
      // Нажали: впереди на этой дорожке вырастет планка памяти или пучок кабелей
      tap(x) {
        if (dead || !cam) return; let lane = 0, near = 9; for (let k = -1; k <= 1; k++) { const p = project(k * WIDE, 0.5, W.v * 1.3), d = p ? Math.abs(p[0] - x) : 9; if (d < near) { near = d; lane = k; } }
        const b = W.place(lane, forGift() < 0.5 ? 'low' : 'bar'); if (!b) return; gifts++; for (let i = 0; i < 24; i++) speck(lane * WIDE + R(-1, 1), R(0, 2), b.z0, R(-2, 2), R(1, 5), R(-1, 1), R(0.4, 0.9), 0.07, -0.5, 1.5, 0);
      },
      step() {
        tune(); step++; born++; const { me } = W;
        if (step % EVERY === 0 && !dead) {
          const lane = me.lane, air = !me.ground, b = W.step(mind); if (!air && !me.ground && me.vy > 5) twist = 1; // в прыжке бегун оборачивается, и видно лицо
          if (W.act >= 0 && W.tick % 2) picked[W.act] = lane !== me.lane || W.act > 1 ? 1 : picked[W.act];
          if (W.took) for (const c of W.took) for (let i = 0; i < 4; i++) speck(c.lane * WIDE + (i % 2 ? 0.5 : -0.5), c.y, c.z + 0.4, (i % 2 ? 1 : -1) * R(1, 3), R(0, 3.5), W.v * 0.75, R(0.2, 0.4), 0.03, 1, 0.6, 0.08);
          if (b) crash(b); else if (!chosen() && me.z > gate) { gate += GATE; who = 1 - who; flash = 0.55; burst(50, 3); }
        }
        if (me.z > zone[2] + 12) zone = [zone[1], (zone[1] + 1 + Math.floor(forWalls() * 2)) % 3, zone[2] + 130 + forWalls() * 110]; // порог уже за камерой: готовим следующий участок. Впереди видно меньше 130 м, поэтому хватает двух
        if (dead) { if (dead++ > DEAD) { total += W.got; who = 1 - who; start(); } }
        else {
          run += 0.2 + W.v * 0.0055; if (twist > 0) twist = Math.max(0, twist - 1 / 38);
          const back = Math.sin(step / 60 * 0.7); turn = (back > 0.93 && me.ground && !twist ? 1 : 0) * 0.09 + turn * 0.91; // изредка оглядывается на зрителя
        }
        // Желания в вероятности переводит softmax. Пятый вариант — ничего не менять, его желание всегда 0, поэтому вместе стрелки дают не больше 100 %
        const top = Math.max(0, ...W.want); let all = Math.exp(-top); for (const v of W.want) all += Math.exp(v - top);
        for (let i = 0; i < 4; i++) { picked[i] *= 0.88; will[i] += (Math.exp(W.want[i] - top) / all - will[i]) * 0.2; }
        camX += (W.me.x - camX) * 0.12; lift += (W.me.y - lift) * 0.08; flash *= 0.9; shake *= 0.92;
        let live = 0; for (const q of dust) { q.age += 1 / 60; q.vy -= 12 / 60; q.x += q.vx / 60; q.y += q.vy / 60; q.z += q.vz / 60; if (q.y < 0.05) { q.y = 0.05; q.vy *= -0.45; q.vx *= 0.8; q.vz *= 0.8; } if (q.age < q.life) dust[live++] = q; } dust.length = live;
        if (learns()) for (let i = 0; i < LESSONS; i++) if (school.work()) mind = Float64Array.from(school.w); // новое поколение сразу управляет бегуном
      },
      draw(out) {
        const { me } = W, part = dead ? 1 : (step % EVERY) / EVERY, x = me.px + (me.x - me.px) * part, y = me.py + (me.y - me.py) * part, z = me.pz + (me.z - me.pz) * part; nd = 0; look();
        const [uMany, uCoins] = fill(z, part), tuck = me.roll > 0 && !dead ? clamp(1 - (me.roll + (1 - part) * SURF.DT) / SURF.ROLL, 0.001, 1) : 0, ease = twist ? 1 - twist : 0;
        const eye = { uCam: { mat3: cam.axes }, uEye: cam.eye, uFocus: FOCUS, uShow: dead ? 0 : 1, uMe: [x, y] };
        ctx.run('view', world, { ...eye, uZ: z % 3960, uMany, uCoins, uWall: wall() ? [wall() - 1, wall() - 1, -99] : [zone[0], zone[1], zone[2] - z] }, { uState });
        ctx.run('body', scene, { ...eye, uWho: hero(), uRun: run, uTurn: turn * 2.6 + ease * ease * (3 - 2 * ease) * 6.2832, uTuck: tuck, uAir: me.ground ? 0 : clamp(Math.min(y, 0.5) * 2, 0, 1), uFlash: flash, uFade: Math.min(1, born / 30) * (dead ? clamp((DEAD - dead) / 25, 0, 1) : 1) }, { uTex: world });
        ctx.run('smooth', out.color, {}, { uTex: scene });
        for (const q of dust) { const p = project(q.x, q.y, q.z - z), k = 1 - q.age / q.life; if (p) dot(p[0], p[1], q.size * 2 * p[2] * (0.4 + 0.6 * k), q.r, q.g, q.b, Math.min(1, k * 3), q.age * 5); }
        board(z); if (shows()) chances();
        ctx.run('dot', out.color, {}, { uState: dots.send() }, { blend: 'over', tris: nd * 6 });
        if (shows()) {
          KEYS.forEach(([i, a], k) => pads.put(k, PX + (k - 1.5) * STEP, PY, a, SIZE * (1 + 0.12 * picked[i]), will[i], picked[i], dead ? 0.35 : 0.95, 0));
          ctx.run('pad', out.color, {}, { uState: pads.send() }, { blend: 'over', tris: 24 });
        }
      },
      facts: () => { const m = school.marks.slice(-5); return [`Стены: ${WALLS[wall() ? wall() - 1 : zone[W.me.z > zone[2] ? 1 : 0]]}`, `Бежит ${hero() ? 'Tux, пингвин Linux' : 'робот Android'}, пройдено ${ru(W.me.z)} м`, `Скорость ${ru(W.v * 3.6)} км/ч`, `Попытка ${tries}, лучшая — ${ru(Math.max(best, W.me.z))} м, битов собрано ${ru(total + W.got)}`, `Уровень: ${['с нуля', 'немного умная', 'уже неплоха', 'отлично бегает'][level]}, ${learns() ? `за показ поколений: ${ru(school.age)}` : 'обучение остановлено'}`, ...(m.length ? [`Ученики врезаются ${ru(m.reduce((a, b) => a + b) / m.length, 1)} раза в минуту`] : []), ...(gifts ? [`Ваших помех: ${gifts}`] : [])]; },
    };
  });
})();
