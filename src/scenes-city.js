// Архитектура: города, собор, лестница, купол, лабиринт, микросхема.
(function () {
  'use strict';
  const { FRAG, NOISE, LIT, space, frameOf, V, push, plate, solid, netPrograms, netData } = KIT;

  // --- Ночной город: полёт над проспектом ---------------------------------------------------------------
  // Квартал — клетка 1×1, дома отступают от края, поэтому над проспектами лететь безопасно
  const TOWERS = `
vec4 info; // номер дома, высота, случайное число
float exit_(vec3 p){ if (RAY == vec3(0)) return 9.; vec2 r = RAY.xz + vec2(equal(RAY.xz, vec2(0)))*1e-5, k = (step(0., r) - fract(p.xz))/r; return min(k.x, k.y) + .055; } // дальше соседний дом, перескакивать нельзя
float box(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.); }
`;
  space('night-city', 'Ночной город', { group: 'city', duration: 52, march: solid(TOWERS + `
float tall(vec2 i){ vec3 h = hash3(vec3(i, 5.)); float mid = .5 + .5*noise(vec3(i*.16, 3.)); return .35 + 1.1*h.x*h.x + 3.*pow(h.y, 5.)*(.6 + mid) + 1.1*mid*mid*h.z; }
float map(vec3 p){ vec2 i = floor(p.xz); vec3 q = vec3(fract(p.x) - .5, p.y, fract(p.z) - .5); float d = p.y; if (p.y > 5.2) return p.y - 5.; vec3 h = hash3(vec3(i, 5.)), g = hash3(vec3(i, 6.)); float H = tall(i);
  vec2 w = .3 + .08*g.xy; float b = box(q - vec3(0., H*.36, 0.), vec3(w.x, H*.36, w.y)); b = min(b, box(q - vec3(0., H*.44, 0.), vec3(w.x*.78, H*.44, w.y*.78))); b = min(b, box(q - vec3(0., H*.5, 0.), vec3(w.x*.5, H*.5, w.y*.55)));
  if (H > 2.4) b = min(b, max(length(q.xz) - .012, q.y - H - .5)); info = vec4(i, H, h.z); return min(min(d, b), exit_(p)); }
vec3 lamps(vec3 p, float t){ // улицы сверху: фонари и машины
  vec2 e = abs(fract(p.xz) - .5), i = floor(p.xz); vec3 c = vec3(0); float road = smoothstep(.4, .43, max(e.x, e.y)); c += (palette(uPhase + .5)*.06 + bright(uPhase + .42)*.05)*road;
  for (int k = 0; k < 2; k++) { vec2 q = k == 0 ? p.xz : p.zx; float lane = fract(q.x + .5) - .5, s = lane > 0. ? 1. : -1.; if (abs(lane) > .085) continue; float line = floor(q.x + .5), sp = 1.1 + .7*hash3(vec3(line, s, float(k))).x, y = q.y*3. - s*uTime*sp*1.6, n = floor(y); vec3 h = hash3(vec3(n, line*2. + s, float(k))); if (h.x < .62) { vec2 f = vec2((abs(lane) - .045)/.02, (fract(y) - .5)*5.); float dot_ = exp(-dot(f, f)*2.) + .25*exp(-f.x*f.x)*smoothstep(1.8, 0., -f.y*s)*step(0., -f.y*s); c += (s > 0. ? vec3(1.,.9,.7) : vec3(1.,.12,.05))*dot_*(1.2 + 1.5*uBass); } }
  vec2 l = abs(fract(p.xz*vec2(4., 4.)) - .5); float near = min(abs(e.x - .43), abs(e.y - .43)); c += bright(uPhase + .42)*.5*exp(-near*near*4000.)*exp(-dot(l, l)*22.); return c; }
vec3 sky(vec3 rd){ float y = max(rd.y, 0.); vec3 c = mix(bright(uPhase + .42)*.13, palette(uPhase + .04)*.05, smoothstep(0., .35, y)); vec3 k = rd*140., i = floor(k), h = hash3(i); if (h.z < .012) c += .4*h.x*smoothstep(.35, .1, length(k - i - .5))*smoothstep(.1, .35, y); vec3 M = normalize(vec3(.35, .33, 1.)); c += vec3(1.,.95,.85)*(smoothstep(.9988, .9991, dot(rd, M))*.8 + .05*pow(max(dot(rd, M), 0.), 90.)); return c; }
vec3 shade(vec3 p, vec3 N, vec3 rd, float t, float ao){ map(p - N*.002); vec4 b = info; vec3 amb = palette(uPhase + .06)*.05 + .004; if (p.y < .004) return amb*ao + lamps(p, t);
  float street = exp(-p.y*3.2); vec3 c = palette(uPhase + .1 + .2*b.w)*(.05*max(dot(N, normalize(vec3(.35,.33,1.))), 0.) + .03*ao) + amb*.5 + bright(uPhase + .42)*.3*street*ao; float top = step(.5, N.y);
  if (top < .5) { float u = abs(N.x) > .5 ? p.z : p.x; vec2 n = vec2(24., 19.), q = vec2(u, p.y)*n, i = floor(q), f = fract(q); vec3 h = hash3(vec3(i.x + 131.*(b.x + (abs(N.x) > .5 ? 17. : 0.)), i.y, b.y)), fl = hash3(vec3(i.y, b.xy)); float lit = step(h.x, .28 + .35*b.w*step(fl.x, .5)), fade = smoothstep(12., 5., t);
      lit *= step(.03, fract(h.y*7. + uTime*.012)); float pane = smoothstep(.12, .2, f.x)*smoothstep(.9, .8, f.x)*smoothstep(.18, .28, f.y)*smoothstep(.86, .76, f.y); vec3 warm = mix(vec3(1.,.72,.38), bright(uPhase + .3 + .4*h.z), .55); c += warm*mix(.3*(.3 + .5*b.w), lit*pane*(.4 + 1.3*h.y*h.y), fade); }
  else { vec2 e = abs(fract(p.xz) - .5); c += bright(uPhase + .55 + .4*b.w)*.16*smoothstep(.02, .0, abs(max(e.x, e.y) - .27))*step(b.w, .35); }
  if (b.z > 2.4 && p.y > b.z + .42) c += vec3(1.,.08,.04)*3.*step(.5, fract(uTime*.6 + b.w)); return c; }
vec3 air(vec3 c, vec3 rd, float t){ float f = exp(-t*t*.009); return mix(bright(uPhase + .42)*.1 + palette(uPhase + .04)*.05, c, max(f, rd.y > .02 ? smoothstep(20., 26., t) : 0.)); }
`, { far: '26.', steps: 170, safe: '.95', ao: '.02', near: '.05' }),
    pilot(s) {
      const x0 = Math.floor(s.rand() * 300), z0 = Math.floor(s.rand() * 300), a = s.rand() * 6.28, p = { fov: 1.25 }; let y = 0;
      p.step = (t) => {
        y = 2.1 + 1.5 * Math.cos(t * 0.12); const sway = 0.03 * Math.sin(t * 0.3 + a), z = z0 + t * 0.42; p.cam = [x0 + sway, y, z];
        const look = V.norm([0.42 * Math.sin(t * 0.09 + a), -0.16 - 0.16 * (y - 1), 1]); p.rot = frameOf(look, [-0.12 * Math.sin(t * 0.09 + a + 1.5), 1, 0]).mat;
      };
      p.step(0); p.facts = () => [`высота полёта около ${Math.round(y * 120)} м`, 'каждое окно и каждая машина — просто число из формулы']; return p;
    } });

  // --- Растущий город: дома поднимаются волнами ----------------------------------------------------------------
  space('grow-city', 'Растущий город', { group: 'city', duration: 50, march: solid(TOWERS + `
float tall(vec2 i, out float age){ vec3 h = hash3(vec3(i, 15.)); float r = length(i + .5), at = uTime + 1.5 - r*.95 - h.x*4., cyc = floor(at/34.); age = at - cyc*34.; vec3 g = hash3(vec3(i, 20. + cyc)); float k = smoothstep(0., 3.5, age), core = exp(-r*r*.006); k += .12*sin(min(age, 5.)*3.)*exp(-age*1.2)*step(.5, age); k *= 1. - smoothstep(31.5, 34., age); if (cyc < 0.) k = 0.;
  float H = g.x < .16 ? .06 : .25 + g.y*.9 + 3.6*pow(g.z, 3.)*core; return max(H*k, .02); }
float map(vec3 p){ vec2 i = floor(p.xz); if (p.y > 5.4) return p.y - 5.1; vec3 q = vec3(fract(p.x) - .5, p.y, fract(p.z) - .5); vec3 g = hash3(vec3(i, 6.)); float age, H = tall(i, age), w = .36 + .05*g.x, b; info = vec4(i, H, g.y); b = box(q - vec3(0., H*.5 - .5, 0.), vec3(w, H*.5 + .5, w) - .02) - .02;
  if (g.z < .4) b = min(b, box(q - vec3(0., H*.62, 0.), vec3(w*.62, H*.62, w*.62) - .015) - .015); else if (g.z < .55 && H > .3) b = min(b, max(length(q.xz) - w*.7*clamp((H*1.45 - q.y)/(H*.45), 0., 1.), max(H - .02 - q.y, q.y - H*1.4))*.7); else if (g.z < .7) b = max(b, -(length(q.xz) - w*.55 + 0.*q.y)*1. - (q.y < H*.35 ? 9. : 0.)); return min(min(p.y, b), exit_(p)); }
vec3 sky(vec3 rd){ return mix(palette(uPhase + .5)*.35 + .03, bright(uPhase + .45)*.2, .4); }
vec3 shade(vec3 p, vec3 N, vec3 rd, float t, float ao){ map(p - N*.002); vec4 b = info; vec3 L = normalize(vec3(.6,.75,-.45)); RAY = L; float sh = 1., s = .03; for (int i = 0; i < 28; i++) { float d = map(p + N*.006 + L*s); sh = min(sh, 14.*d/s); s += clamp(d*.6, .02, .22); if (sh < .02 || s > 6.) break; } RAY = vec3(0); map(p - N*.002); sh = clamp(sh, 0., 1.); float dif = max(dot(N, L), 0.)*sh;
  bool ground = p.y < .004; float hue = uPhase + .12 + .5*b.w + .05*b.z; vec3 a = ground ? palette(uPhase + .5)*.22 + .05 : palette(hue)*.55 + bright(hue)*.12 + .02;
  if (ground) { vec2 e = abs(fract(p.xz) - .5); a *= .8 + .5*smoothstep(.43, .45, max(e.x, e.y)); float mark = step(.492, max(e.x, e.y))*step(.5, fract((e.x > e.y ? p.z : p.x)*8.)); a += .12*mark; }
  vec3 c = a*(dif*vec3(1.25,1.12,.92) + (.3 + .25*N.y)*ao*(vec3(.7,.85,1.1)*.8 + sky(N)*.5)); if (!ground && N.y < .4) { float u = abs(N.x) > abs(N.z) ? p.z : p.x; vec2 q = vec2(u*13., p.y*11.), f = fract(q); vec3 h = hash3(vec3(floor(q), b.x*37. + b.y)); float w = smoothstep(.18, .26, f.x)*smoothstep(.82, .74, f.x)*smoothstep(.2, .28, f.y)*smoothstep(.8, .72, f.y); c = mix(c, c*.4, w*.8); c += bright(uPhase + .4)*w*step(h.x, .13)*(.45 + .8*uBass); } return c; }
vec3 air(vec3 c, vec3 rd, float t){ return mix(sky(rd), c, exp(-pow(max(t - 13., 0.)*.055, 1.6))); }`, { far: '46.', steps: 190, safe: '.92', ao: '.05', near: '2.' }),
    pilot(s) {
      const a0 = s.rand() * 6.28, w = s.rand() < 0.5 ? -1 : 1, p = { fov: 0.62, facts: () => ['дома растут от центра кругами, а отжившие уступают место новым'] };
      p.step = (t) => { const a = a0 + w * t * 0.055, D = 17 + 3.5 * Math.sin(t * 0.06), h = 12 + 2.5 * Math.sin(t * 0.08 + a0); p.cam = [Math.sin(a) * D, h, Math.cos(a) * D]; p.rot = frameOf(V.norm(V.add([0, 0.6, 0], p.cam, -1)), [0, 1, 0]).mat; };
      p.step(0); return p;
    } });

  // --- Готический собор ------------------------------------------------------------------------------------------
  space('cathedral', 'Готический собор', { group: 'city', duration: 52, march: solid(`
const float W = 1.15, B = 1.05, SIDE = 2.5, SP = 2.3; float mat_; // W — полуширина нефа, B — половина пролёта, SP — высота, откуда растут арки
float arc(float x, float y, float w){ float c = w*.55; return y < 0. ? abs(x) - w : length(vec2(abs(x) + c, y)) - w - c; } // стрельчатая арка: меньше нуля — внутри
float map(vec3 p){ float ax = abs(p.x), z = mod(p.z + B, 2.*B) - B, y = p.y - SP, n = arc(p.x, y, W), k = arc(z, y, B), sk = arc(ax - (W + SIDE)*.5, y + .9, (SIDE - W)*.5 - .02); float d;
  float win = arc(z, p.y - 1.9, .55), solid_ = -min(n, max(k, ax - SIDE - (win < 0. ? .12 : 0.))); d = solid_; mat_ = 0.; // своды: два ряда арок крест-накрест
  float groin = length(vec2(n, k)) - .045; if (y > -.05) { if (groin < d) { d = groin; mat_ = 1.; } float e = length(vec2(n, B - abs(z))) - .065; if (e < d) { d = e; mat_ = 1.; } e = length(vec2(n, z)) - .03; if (e < d) { d = e; mat_ = 1.; } }
  vec2 q = vec2(ax - W, B - abs(z)); float col = length(q) - .13; float a = atan(q.y, q.x); vec2 r = q; r = abs(r); if (r.x < r.y) r = r.yx; col = min(col, length(r - vec2(.145, 0.)) - .042); r = abs(rot(.7853982)*q); if (r.x < r.y) r = r.yx; col = min(col, length(r - vec2(.13, 0.)) - .03);
  float cap = max(length(q) - .2 - .06*smoothstep(-.18, 0., y), abs(y + .07) - .07); cap = min(cap, max(length(q) - .24, p.y - .22)); col = min(col, max(cap, -9.)); if (y < .15 && col < d) { d = col; mat_ = 1.; }
  float wall = SIDE - ax; if (win < 0.) wall += .12; if (wall < d) { d = wall; mat_ = win < -.02 ? 2. : 0.; } if (win < 0.) { float tr = min(abs(z), abs(abs(z) - .27)) - .018; tr = max(tr, SIDE - ax - .06); tr = max(tr, p.y - 1.9 - .55); float ring = max(abs(length(vec2(z, p.y - 2.25)) - .22) - .018, SIDE - ax - .06); tr = min(tr, ring); if (tr < d) { d = tr; mat_ = 0.; } }
  if (p.y < d) { d = p.y; mat_ = 3.; } return d; }
vec3 glass(vec2 q, float id){ // витраж: q.x вдоль стены, q.y высота
  float in_ = smoothstep(.0, -.03, arc(q.x, q.y - 1.9, .55)); vec2 g = q*vec2(11., 11.); g.x += .5*mod(floor(g.y), 2.); vec2 i = floor(g), f = fract(g) - .5; vec3 h = hash3(vec3(i, id)); float r = length(vec2(q.x, q.y - 2.25)); float hue = r < .22 ? .45 + r*1.5 : h.x*.8; vec3 c = bright(uPhase + hue)*(.35 + .9*h.y); c = c*c*1.3; float lead = smoothstep(.5, .43, max(abs(f.x), abs(f.y))); lead *= smoothstep(.016, .026, min(abs(q.x), abs(abs(q.x) - .27)))*smoothstep(.012, .022, abs(r - .22)); return c*lead*in_; }
vec3 SUN(){ return normalize(vec3(.82, .62, .22 + .15*sin(uTime*.03))); }
vec3 beam(vec3 p){ vec3 L = SUN(); float t = (SIDE - p.x)/L.x; if (t < 0.) return vec3(0); vec3 q = p + L*t; float z = mod(q.z + B, 2.*B) - B, id = floor((q.z + B)/(2.*B)); if (q.y > 3. || q.y < .4) return vec3(0); return glass(vec2(z, q.y), id); }
vec3 sky(vec3 rd){ return palette(uPhase + .1)*.05; }
vec3 shade(vec3 p, vec3 N, vec3 rd, float t, float ao){ map(p); float m = mat_, z = mod(p.z + B, 2.*B) - B, id = floor((p.z + B)/(2.*B)); if (m > 1.5 && m < 2.5) return glass(vec2(z, p.y), id)*(p.x > 0. ? 1.5 : .5)*(1. + .6*uBass);
  float st = noise(p*7.)*.5 + noise(p*23.)*.25; vec3 a = mix(palette(uPhase + .32)*.5 + .12, vec3(.5,.46,.4), .5)*(.85 + .5*st); if (m < .5) { vec2 g = vec2(p.z*3.2 + p.x*3.2, p.y*5.); g.x += .5*mod(floor(g.y), 2.); vec2 f = abs(fract(g) - .5); a *= .82 + .18*smoothstep(.5, .46, max(f.x, f.y)); }
  if (m > 2.5) { vec2 g = p.xz*2.4; float ch = mod(floor(g.x) + floor(g.y), 2.); a = mix(palette(uPhase + .1)*.25 + .03, a*.9, ch); }
  vec3 L = SUN(); vec3 sun = beam(p + N*.01); float vis = 1.; if (dot(sun, sun) > .001) { float s = .05; for (int i = 0; i < 16; i++) { float d = map(p + N*.02 + L*s); if (d < .004) { vis = 0.; break; } s += max(d, .03); if (p.x + L.x*s > SIDE - .14) break; } }
  vec3 fill = mix(vec3(.5,.6,.8), bright(uPhase + .45), .5); vec3 c = a*(sun*max(dot(N, L), 0.)*2.6*vis + fill*ao*(.26 + .24*max(dot(N, -rd), 0.) + .22*max(N.x, 0.) + .1*N.y)); // свечи у колонн
  vec3 lamp = vec3(sign(p.x)*W, 1.55, (id + (z > 0. ? .5 : -.5))*2.*B); lamp.x -= sign(p.x)*.3; vec3 l = lamp - p; float r2 = dot(l, l); c += a*vec3(1.,.6,.28)*max(dot(N, l)/sqrt(r2), 0.)*.3/(r2 + .06)*(.9 + .1*sin(uTime*9. + id*3.)); if (m > 2.5) { vec3 r = reflect(rd, N); c += .1*bright(uPhase + .4)*pow(max(r.z, 0.), 2.)*.3; } return c; }
vec3 air(vec3 c, vec3 rd, float t){ float n = 22., len = min(t, 13.), s = len*dither()/n; vec3 g = vec3(0); for (int i = 0; i < 22; i++) { g += beam(uCam + rd*s); s += len/n; } c = mix(palette(uPhase + .45)*.12 + bright(uPhase + .4)*.1, c, exp(-pow(t*.06, 1.7))); return c + g*len/n*.13*(1. + .8*uBass); }`, { far: '30.', steps: 130, safe: '.75', ao: '.04' }),
    pilot(s) {
      const a = s.rand() * 6.28, z0 = Math.floor(s.rand() * 90) * 2.1, p = { fov: 1.45, facts: () => ['рёбра свода — линии, где пересекаются два ряда арок', 'цвет пятен на полу посчитан через сами витражи'] };
      p.step = (t) => { const y = 1.35 + 0.5 * Math.sin(t * 0.08 + a), x = 0.45 * Math.sin(t * 0.07 + a); p.cam = [x, y, z0 + t * 0.32]; p.rot = frameOf(V.norm([0.3 + 0.38 * Math.sin(t * 0.11 + a), 0.2 + 0.2 * Math.sin(t * 0.1), 1]), [0.05 * Math.sin(t * 0.1), 1, 0]).mat; };
      p.step(0); return p;
    } });

  // --- Бесконечная лестница -------------------------------------------------------------------------------------------
  space('stairwell', 'Бесконечная лестница', { group: 'city', duration: 50, march: solid(`
const float P = 1.7, NS = 26.; float mat_; // P — высота витка, NS — ступеней на виток
float map(vec3 p){ float r = length(p.xz), a = atan(p.z, p.x)/6.2831853, da = 1./NS, k = floor(a/da), ac = a - (k + .5)*da, y = p.y - a*P; float R1 = .95, R2 = 2.05; mat_ = 0.;
  float ys = p.y - (k + .5)*da*P; ys = mod(ys + P*.5, P) - P*.5; float yh = mod(y + P*.5, P) - P*.5; // ступень и ровный уклон
  float d = max(abs(ys + .05) - .045, max(R1 - r, r - R2 - .1)); d = max(d, -9.); float un = max(abs(yh + .17) - .07, max(R1 - r, r - R2 - .1))*.8; if (un < d) { d = un; mat_ = 1.; }
  float w = R2 - r; if (w < d) { d = w; mat_ = 2.; } float st = max(abs(r - R1) - .035, abs(yh + .12) - .16)*.85; if (st < d) { d = st; mat_ = 1.; }
  float rail = length(vec2(r - R1, yh - .42)) - .028; if (rail < d) { d = rail; mat_ = 3.; } vec2 q = vec2(r - R1, ac*6.2831853*r); float bal = max(length(q) - .012 - .006*sin(ys*30.), abs(yh - .2) - .22); if (bal < d) { d = bal; mat_ = 3.; }
  return d; }
vec3 lampAt(vec3 p){ float a = atan(p.z, p.x)/6.2831853, k = (floor(a*4.) + .5)/4., y = k*P + P*.55; y += P*floor((p.y - y)/P + .5); return vec3(cos(k*6.2831853)*1.93, y, sin(k*6.2831853)*1.93); }
vec3 sky(vec3 rd){ return bright(uPhase + .42)*.3; }
vec3 shade(vec3 p, vec3 N, vec3 rd, float t, float ao){ map(p); float m = mat_, r = length(p.xz), a = atan(p.z, p.x)/6.2831853, lev = p.y/P - a, hue = uPhase + .08*p.y/P + .1; vec3 A = m < .5 ? palette(hue + .1)*.6 + .06 : m < 1.5 ? palette(hue + .3)*.5 + .04 : m < 2.5 ? palette(hue)*.4 + .03 : bright(uPhase + .5)*.5;
  if (m > 1.5 && m < 2.5) { vec2 g = vec2(a*52., p.y*7.); g.x += .5*mod(floor(g.y), 2.); vec2 f = abs(fract(g) - .5); A *= .7 + .3*smoothstep(.5, .42, max(f.x, f.y)); }
  vec3 q = lampAt(p), l = q - p; float r2 = dot(l, l); vec3 warm = mix(vec3(1.,.7,.4), bright(uPhase + .45), .5); vec3 c = A*(warm*max(dot(N, l)/sqrt(r2), 0.)*.42/(r2 + .12) + ao*(.1 + .16*max(dot(N, -rd), 0.)) + ao*bright(uPhase + .42)*.12*max(-N.y, 0.));
  if (m > 2.5) c += warm*pow(max(dot(N, normalize(normalize(l) - rd)), 0.), 30.)*.6; if (m > 1.5 && m < 2.5) c += warm*(1.6 + 1.5*uBass)*smoothstep(.1, .05, length(p - q - vec3(0.,0.,0.))*.75); return c; }
vec3 air(vec3 c, vec3 rd, float t){ return mix(bright(uPhase + .42)*.32 + palette(uPhase + .4)*.1, c, exp(-pow(t*.055, 1.8))); }`, { far: '40.', steps: 170, safe: '.55', ao: '.04' }),
    pilot(s) {
      const a0 = s.rand() * 6.28, w = s.rand() < 0.5 ? -1 : 1, down = s.rand() < 0.75 ? -1 : 1, p = { fov: 1.35 }; let y = 0;
      p.step = (t) => { y = down * t * 0.3; const a = a0 + w * t * 0.11, o = 0.3 + 0.18 * Math.sin(t * 0.09); p.cam = [Math.cos(a) * o, y, Math.sin(a) * o]; const tilt = 0.3 + 0.24 * Math.sin(t * 0.07 + a0); p.rot = frameOf(V.norm([-Math.cos(a + 0.6) * tilt, down, -Math.sin(a + 0.6) * tilt]), [Math.cos(a * 1.4), 0, Math.sin(a * 1.4)]).mat; };
      p.step(0); p.facts = () => [`пройдено ступеней: ${Math.floor(Math.abs(y) / 1.7 * 26).toLocaleString('ru')}`, 'конца у лестницы нет: формула повторяет виток за витком']; return p;
    } });

  // --- Резной купол: взгляд вверх ---------------------------------------------------------------------------------------
  plate({ id: 'dome', name: 'Резной купол', group: 'city', duration: 48, relief: 0.045,
    params: (s) => ({ uN: [8, 10, 12, 16][Math.floor(s.rand() * 4)], uKind: s.rand() * 10 }),
    body: `uniform float uN, uKind;
      float arch(vec2 q){ q.x = abs(q.x); return q.y < 0. ? q.x - .42 : length(vec2(q.x + .34, q.y)) - .76; } // меньше нуля — внутри ниши
      void main(){ vec2 u = UV*(1.12 - .16*sin(uTime*.07)); u = rot(uTime*.018)*u; float r = length(u), a = atan(u.y, u.x)/6.2831853, px = 1.5/uRes.y;
        float s = log(r/.085)/.36, k = floor(s), f = s - k; vec3 g = hash3(vec3(k, uKind, 4.)); float n = uN*(k < 1. ? 1. : k < 4. ? 2. : 4.), odd = mod(k, 2.), x = a*n + .5*odd; float id = floor(x), fx = x - id - .5; float asp = 6.2831853*r/n/(r*.36); // пропорции ниши
        float hue = uPhase + .1 + .13*k + .2*g.x, h, z, w = 0.;
        if (r < .085) { float m = uN, b = abs(fract(a*m) - .5), star = r/.085*(1.25 - .75*b*2.); h = .45 + .3*smoothstep(1., .2, star); hue = uPhase + .5; z = .35; w = .75*smoothstep(1., .5, star)*(1. + uBass) + .3*smoothstep(.07, .02, abs(star - .95)); }
        else { vec2 q = vec2(fx, (f - .5)*1.15); float d = arch(q), deep = smoothstep(.02, -.42, d); h = -.5*k/6. + .30*(d > 0. ? 1. : 1. - sqrt(clamp(1. - pow(1. + d*2.2, 2.), 0., 1.))*.95) ; z = .28 + .55*smoothstep(.0, .06, d) + .12*g.y; hue += d < 0. ? .3 : 0.;
          // узор внутри ниши и золотые кромки
          float t = floor(3. + 4.*g.y), pat = sin(d*38. + 0.) , star = abs(fract(atan(q.x, q.y + .1)*t/3.14159) - .5)*2., orn = smoothstep(.25, .1, abs(length(q + vec2(0.,.08))*(3.2 - star*1.1) - .55)); if (d < 0.) { h += .05*orn; w += .35*orn*deep; z += .25*orn; h += .012*pat*(1. - deep); }
          float band = abs(d), gold = smoothstep(.045 + px*20., .02, band) + smoothstep(.05, .025, min(f, 1. - f))*.8; w += .28*min(gold, 1.); h += .06*min(gold, 1.); hue = mix(hue, uPhase + .45, min(gold, 1.)*.8);
          vec2 v = vec2(fract(fx*4. + .5) - .5, fract(f*4.) - .5); if (d > .04) { float l = length(v); h -= .04*smoothstep(.34, .1, l); w += .12*smoothstep(.16, .05, l); } }
        float light = exp(-r*r*1.5); outColor = vec4(h*.55, hue, z*(.35 + .8*light), w*(.35 + .85*light)); }`,
    facts: (p) => [`симметрия ${p.uN}-го порядка`, 'ярусы уменьшаются к центру в одно и то же число раз'] });

  // --- Лабиринт: сам строится и сам решается ------------------------------------------------------------------------------
  push({ id: 'maze', name: 'Лабиринт', group: 'city', duration: 50 }, {
    look: [FRAG + `uniform sampler2D uTex; uniform float uNow, uWave, uEnd, uLong; uniform vec2 uHead; void main(){ vec2 n = vec2(textureSize(uTex, 0)), p = .5*n + UV*n.y*1.04; ivec2 i = ivec2(floor(p)); vec2 f = fract(p) - .5; vec4 c = any(lessThan(i, ivec2(0))) || any(greaterThanEqual(i, ivec2(n))) ? vec4(0) : texelFetch(uTex, i, 0); // x — когда прорыт, y — путь от входа, z — путь по решению
        float px = n.y/uRes.y, open = step(.5, c.x), fresh = exp(-max(uNow - c.x, 0.)*.035)*open, wet = open*step(c.y, uWave)*step(.5, uWave), front = wet*exp(-(uWave - c.y)*.035), win = c.z > 0. && c.z <= uEnd ? 1. : 0.;
        float far = c.y/uLong, tile = 1. - .25*smoothstep(.36, .5, max(abs(f.x), abs(f.y))); vec2 h = p - uHead; float hue = open > .5 ? uPhase + .12 + .75*far*wet : uPhase + .55;
        float z = open > .5 ? .03 + .32*wet : .3*tile, w = open > .5 ? .045 + fresh*.35 + front*.55 + win*(.65 + .5*exp(-abs(uEnd - c.z)*.05) + .3*uBass) + .03*wet : 0.; w += exp(-dot(h, h)*.8)*.9*step(.5, uHead.x); outColor = vec4(open > .5 ? 0. : 1., win > .5 ? uPhase + .45 : hue, z, w); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, sizes = [17, 27], uTexs = [], jobs = sizes.map((H, r) => {
      const h = H * 2 + 1, w = Math.round(H * asp) * 2 + 1, a = new Float32Array(w * h * 4), at = (x, y) => (y * w + x) * 4, stack = [[1, 1]], order = []; a[at(1, 1)] = 1;
      // копаем: идём наугад, из тупика возвращаемся
      while (stack.length) {
        const [x, y] = stack[stack.length - 1], go = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([u, v]) => x + u > 0 && y + v > 0 && x + u < w && y + v < h && !a[at(x + u, y + v)]);
        if (!go.length) { stack.pop(); continue; }
        const [u, v] = go[Math.floor(s.rand() * go.length)]; order.push([x + u / 2, y + v / 2], [x + u, y + v]); a[at(x + u / 2, y + v / 2)] = a[at(x + u, y + v)] = 1; stack.push([x + u, y + v]);
      }
      const total = order.length; order.forEach(([x, y], i) => { a[at(x, y)] = i + 2; });
      // несколько лишних проходов, чтобы путей было больше одного
      for (let k = 0; k < H; k++) { const x = 2 + 2 * Math.floor(s.rand() * ((w - 3) / 2)), y = 1 + 2 * Math.floor(s.rand() * (H - 1)); if (!a[at(x, y)]) a[at(x, y)] = total + 2; }
      // волна от входа до выхода
      const from = new Map(), end = at(w - 2, h - 2); let wave = [[1, 1]], dist = 1; a[at(1, 1) + 1] = 1;
      while (wave.length) { dist++; const next = []; for (const [x, y] of wave) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = at(x + u, y + v); if (a[k] && !a[k + 1]) { a[k + 1] = dist; from.set(k, at(x, y)); next.push([x + u, y + v]); } } wave = next; }
      let k = end, len = 0; const path = []; while (k !== undefined) { path.push(k); k = from.get(k); } path.reverse().forEach((q, i) => { a[q + 2] = i + 1; }); len = path.length;
      return { w, h, tex: ctx.data(w, h, a), total, long: dist, reach: a[end + 1], len, order, path };
    });
    const T = [[0, 6, 11.5, 15, 18], [18, 30, 40, 46, 99]], ease = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))); let r = 0, m;
    const state = () => { const t = s.age; r = t < 18 ? 0 : 1; m = jobs[r]; return [ease(t, T[r][0], T[r][1]), ease(t, T[r][1] + 0.4, T[r][2]), ease(t, T[r][2], T[r][3])]; };
    return {
      draw(out) {
        const [dig, wave, solve] = state(), n = Math.floor(dig * m.total), head = dig < 1 ? m.order[Math.min(n, m.total - 1)] : [-9, -9];
        const q = m.path[Math.min(m.len - 1, Math.floor(solve * m.len))] / 4, end = solve > 0 && solve < 1 ? [q % m.w, Math.floor(q / m.w)] : head;
        ctx.run('look', out.g, { uNow: n + 2, uWave: wave * m.long, uEnd: solve * m.len, uLong: m.long, uHead: [end[0] + 0.5, end[1] + 0.5], uDig: dig }, { uTex: m.tex }); ctx.run('lit', out.color, { uRelief: 0.006 }, { uG: out.g });
      },
      facts() { const [dig, wave, solve] = state(); return [`лабиринт ${(m.w - 1) / 2} × ${(m.h - 1) / 2}`, dig < 1 ? 'сейчас роются ходы' : wave < 1 ? 'волна ищет выход сразу по всем ходам' : `кратчайший путь — ${Math.floor(m.len / 2)} клеток`]; },
    };
  });
  { // клетка существует, только когда до неё дошёл «землекоп»
    const p = SCENES[SCENES.length - 1].programs; p.look[0] = p.look[0].replace('open = step(.5, c.x)', 'open = step(.5, c.x)*step(c.x, uNow)');
  }

  // --- Микросхема: дорожки прокладывают себя сами -------------------------------------------------------------------------
  push({ id: 'chip', name: 'Микросхема', group: 'city', duration: 50 }, {
    back: [FRAG + NOISE + `uniform vec4 uBox[7]; uniform vec3 uCam; uniform mat3 uRot; uniform float uFov; void main(){ vec3 rd = uRot*vec3(UV*uFov, 1.); float t = -uCam.z/rd.z; vec2 p = uCam.xy + rd.xy*t; vec3 c = palette(uPhase + .55)*(.085 + .02*noise(vec3(p*9., 1.))) + .003; vec2 g = abs(fract(p*20.) - .5); c *= .9 + .2*smoothstep(.47, .5, max(g.x, g.y));
        for (int i = 0; i < 7; i++) { vec2 q = abs(p - uBox[i].xy) - uBox[i].zw; float d = max(q.x, q.y); if (d < .0) { c = palette(uPhase + .05)*.05 + .012; float e = smoothstep(-.012, .0, d); c += bright(uPhase + .4)*.12*e; vec2 v = (p - uBox[i].xy)*46.; vec2 k = floor(v), f = abs(fract(v) - .5); vec3 h = hash3(vec3(k, float(i))); float core = step(d, -.05); // блоки кристалла
              float on = step(h.x, .35)*step(.35, fract(h.y + uTime*(.2 + h.z*.6))); c += core*smoothstep(.46, .36, max(f.x, f.y))*(palette(uPhase + .3 + .4*h.y)*.14 + bright(uPhase + .3 + .4*h.y)*on*(.22 + .5*uBass)); } else c *= 1. - .5*exp(-d*30.); }
        outColor = vec4(c, 1.); }`], ...netPrograms,
  }, (ctx, s) => {
    const R = (a, b) => a + s.rand() * (b - a), W = 200, H = 120, S = 0.025, busy = new Uint8Array(W * H), box = [], seg = [], D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const pos = (x, y) => [(x - W / 2) * S, (y - H / 2) * S, 0], taken = (x, y) => x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || busy[y * W + x];
    for (let i = 0, n = 0; i < 500 && n < 7; i++) { const w = Math.floor(n ? R(5, 11) : 17), h = Math.floor(n ? R(5, 11) : 14), x = Math.floor(n ? R(16, W - 16) : W / 2 + R(-12, 12)), y = Math.floor(n ? R(15, H - 15) : H / 2 + R(-8, 8)); if (box.every((b) => Math.abs(b[0] - x) > b[2] + w + 10 || Math.abs(b[1] - y) > b[3] + h + 10)) { box.push([x, y, w, h]); n++; for (let v = y - h; v <= y + h; v++) for (let u = x - w; u <= x + w; u++) busy[v * W + u] = 1; } }
    let id = 0; const starts = [];
    box.forEach(([x, y, w, h]) => { for (let u = x - w + 1; u < x + w; u += 1) { starts.push([u, y + h + 1, 2], [u, y - h - 1, 6]); } for (let v = y - h + 1; v < y + h; v += 1) starts.push([x + w + 1, v, 0], [x - w - 1, v, 4]); });
    const lay = (x, y, d, min) => { // одна дорожка: прямо, пока свободно, иначе поворот на 45°
      if (taken(x, y)) return; const pts = [[x, y]], own = [[x, y]]; let last = d, left = Math.floor(R(4, 26)), bend = 0; busy[y * W + x] = 1;
      for (let k = 0; k < 150; k++) {
        const free = (q) => { const [u, v] = D[(q + 800) % 8]; return !taken(x + u, y + v) && !(u && v && busy[y * W + x + u] && busy[(y + v) * W + x]); };
        if (--left <= 0) { const q = last + (bend = bend ? -bend : s.rand() < 0.5 ? -1 : 1); if (Math.abs(q - d) < 3 && free(q)) last = q; left = Math.floor(R(4, 26)); }
        if (!free(last)) { const q = [last + 1, last - 1, last + 2, last - 2].find(free); if (q === undefined) break; last = q; }
        const [u, v] = D[(last + 800) % 8]; x += u; y += v; busy[y * W + x] = 1; own.push([x, y]); if (pts.length > 1 && pts.dir === last) pts[pts.length - 1] = [x, y]; else pts.push([x, y]); pts.dir = last;
      }
      if (own.length < min) { own.forEach(([u, v]) => { busy[v * W + u] = 0; }); return; }
      const hue = 0.12 + 0.3 * s.rand() * s.rand() + (id % 9 === 0 ? 0.3 : 0), P = pts.map(([u, v]) => pos(u, v)); let way = 0;
      for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push([...P[i - 1], 0.0058, ...P[i], 0.0058, way, way + l, hue, id]); way += l; }
      seg.push([...P[0], 0.0095, ...P[0], 0.0095, 0, 0, hue + 0.2, id], [...P[P.length - 1], 0.0115, ...P[P.length - 1], 0.0115, way, way, hue + 0.2, id]); id++;
    };
    for (let i = starts.length - 1; i > 0; i--) { const j = Math.floor(s.rand() * (i + 1)); [starts[i], starts[j]] = [starts[j], starts[i]]; }
    starts.filter((_, i) => i % 5 < 3).forEach(([x, y, d]) => lay(x, y, d, 6)); for (let k = 0; k < 2600; k++) lay(Math.floor(R(2, W - 2)), Math.floor(R(2, H - 2)), Math.floor(s.rand() * 8), 14);
    const uState = netData(ctx, seg), fw = 64, fh = Math.ceil(id / fw), fires = new Float32Array(fw * fh * 4).fill(-99), uFire = ctx.data(fw, fh, fires), a0 = s.rand() * 6.28; let sent = 0;
    return {
      step(t) { for (let k = 0; k < 3; k++) if (s.rand() < 0.75 + ctx.audio.bass) { const i = Math.floor(s.rand() * id); if (t - fires[i * 4] > 0.35) { fires.copyWithin(i * 4 + 1, i * 4, i * 4 + 3); fires[i * 4] = t; sent++; } } },
      draw(out) {
        const t = s.age, D = 1.5 + 0.55 * Math.cos(t * 0.09), cam = [1.25 * Math.sin(t * 0.055 + a0), 0.62 * Math.sin(t * 0.043 + a0 * 2) - 0.35, -D], F = frameOf(V.norm([0.1 * Math.sin(t * 0.06), 0.35, 1]), [Math.sin(0.25 * Math.sin(t * 0.03 + a0)), 1, 0]).mat, view = { uCam: cam, uRot: { mat3: F }, uFov: 0.95 };
        ctx.write(uFire, fires); ctx.run('back', out.color, { ...view, uBox: { vec4: [...box, ...Array(7 - box.length).fill([99, 99, 1, 1])].flatMap(([x, y, w, h]) => box.length && x !== 99 ? [(x - W / 2) * S, (y - H / 2) * S, (w + 0.4) * S, (h + 0.4) * S] : [99, 99, 0.01, 0.01]) } });
        ctx.run('net', out.color, { ...view, uFog: 0.02, uRun: 1.3, uSolid: 1, uTail: 13 }, { uState, uFire }, { blend: 'over', tris: seg.length * 6 });
      },
      facts: () => [`дорожек ${id.toLocaleString('ru')}, и ни одна не пересекает другую`, `отправлено сигналов: ${sent.toLocaleString('ru')}`],
    };
  });
})();
