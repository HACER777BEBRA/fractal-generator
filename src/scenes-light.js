// «На скорости света»: полёт по ночной улице, где вид искажает только теория относительности.
// Город неподвижен, поэтому хватает одной поправки к направлению луча (аберрации): запаздывание света от домов она уже учитывает.
// Машины едут, и для них время света в пути вычитаем отдельно. Щелчок тормозит или снова разгоняет.
(function () {
  'use strict';
  const { FRAG, NOISE, push } = KIT;
  const LIGHT = 1.4; // скорость света в этом городе, кварталов в секунду: с настоящей улица промелькнула бы мгновенно
  const SLOW = 0.15, UP = 14, DOWN = 5, HOLD = 9, REST = 2.5; // быстрота в начале; секунды разгона, торможения, полёта на пределе и передышки

  push({ id: 'light-speed', name: 'На скорости света', group: 'physics', duration: 48, turns: [-0.6, 0.9], glow: 0.5 }, {
    city: [FRAG + NOISE + `
uniform vec3 uCam; uniform float uBeta, uClock, uRoll; uniform vec2 uGaze;
const float FAR = 46., C = ${LIGHT.toFixed(2)};
float px; // сколько места в городе занимает точка экрана на расстоянии 1

// Дом: клетка 1×1, середина в нуле. Два ящика один на другом
float slab(vec3 o, vec3 k, vec3 b, inout vec3 N){ vec3 n = -o*k, w = abs(k)*b, a = n - w, z = n + w; float t = max(a.x, max(a.y, a.z)); if (t < 0. || t > min(z.x, min(z.y, z.z))) return 1e9; N = -sign(k)*step(a.yzx, a.xyz)*step(a.zxy, a.xyz); return t; }

// Луч идёт по клеткам. Возвращает расстояние, house — клетка, высота и случайное число дома; свет фонарей копится в glow
float trace(vec3 o, vec3 d, int steps, out vec3 N, out vec4 house, inout vec3 glow){
  vec3 k = 1./d; vec2 i = floor(o.xz), s = sign(d.xz), next = (i + max(s, 0.) - o.xz)*k.xz; float t = 0., best = 1e9, ground = d.y < 0. ? -o.y*k.y : 1e9; N = vec3(0,1,0); house = vec4(0);
  for (int n = 0; n < steps; n++) {
    if (t > min(ground, FAR) || (d.y > 0. && o.y + d.y*t > 4.6)) break;
    vec3 h = hash3(vec3(i, 5.)), g = hash3(vec3(i, 6.)), p = vec3(o.x - i.x - .5, o.y, o.z - i.y - .5), M;
    if (g.z < uDense) {
      float H = .5 + 1.1*h.x + 2.4*pow(h.y, 4.); vec2 w = .24 + .09*g.xy;
      float a = slab(p - vec3(0., H*.4, 0.), k, vec3(w.x, H*.4, w.y), M); if (a < best) { best = a; N = M; }
      a = slab(p - vec3(0., H*.5, 0.), k, vec3(w.x*.72, H*.5, w.y*.72), M); if (a < best) { best = a; N = M; }
      if (best < 1e8) house = vec4(i, H, h.z);
    }
    float stop = min(best, ground);
    for (int m = 0; m < 4; m++) { // фонари вдоль тротуара; далёкий не мельче точки экрана, но во столько же раз слабее
      vec3 l = vec3(m < 2 ? -.43 : .43, .2, m % 2 == 0 ? -.25 : .25) - p; float along = dot(l, d); if (along < 0. || along > stop) continue;
      float q = dot(l, l) - along*along, r = .009, R = max(r, px*along*.8); glow += (bright(uPhase + .42)*.6 + .4)*(3.2*exp(-q/(R*R))*r*r/(R*R) + .1*exp(-q/.0011))*exp(-along*.07)*(1. + .7*uBass);
    }
    if (best < 1e8) break;
    if (next.x < next.y) { t = next.x; next.x += abs(k.x); i.x += s.x; } else { t = next.y; next.y += abs(k.z); i.y += s.y; }
  }
  return best < ground ? best : (ground < FAR ? ground : 1e9);
}

vec3 haze(){ return bright(uPhase + .42)*.085 + palette(uPhase + .04)*.05; }
vec3 sky(vec3 d){
  float y = max(d.y, 0.); vec3 c = mix(haze(), palette(uPhase + .06)*.03, smoothstep(0., .45, y)), k = d*70., i = floor(k), h = hash3(i);
  if (h.z < .035) { float r = .1, R = max(r, px*70.*.7), q = length(k - i - .5); c += .8*h.x*exp(-q*q/(R*R))*r*r/(R*R)*smoothstep(.02, .25, y); }
  return c;
}
float lampsNear(vec2 p){ vec2 e = vec2(abs(fract(p.x) - .5) - .43, abs(abs(fract(p.y) - .5) - .25)); return exp(-dot(e, e)*55.); }

vec3 road(vec3 p, float t){
  vec2 e = abs(fract(p.xz) - .5); float pave = 1. - smoothstep(.4, .4 + .006 + px*t, max(e.x, e.y)), fade = smoothstep(.05, .012, px*t);
  vec3 c = palette(uPhase + .1)*.035 + .008 + (bright(uPhase + .42)*.6 + .3)*.3*lampsNear(p.xz)*(.7 + .5*pave);
  for (int k = 0; k < 2; k++) { vec2 q = k == 0 ? p.xz : p.zx; float lane = fract(q.x + .5) - .5, side = lane > 0. ? 1. : -1., line = floor(q.x + .5); if (abs(lane) > .09) continue;
    c += .22*fade*smoothstep(.0035, .0015, abs(lane))*step(.5, fract(q.y*8.))*step(.12, abs(fract(q.y + .5) - .5));
    float v = C*(.22 + .14*hash3(vec3(line, side, float(k))).x), y = q.y*2.2 - side*v*2.2*(uClock - t/C), n = floor(y); vec3 h = hash3(vec3(n, line*2. + side, float(k) + 3.)); if (h.x > .6) continue; // свет от машины шёл сюда t/C секунд
    vec2 f = vec2((abs(lane) - .05)/.02, (fract(y) - .5)*side*5.); float head = exp(-f.x*f.x)*smoothstep(1.7, 0., f.y)*step(0., f.y), lamp = exp(-pow(abs(f.x) - .6, 2.)*9. - f.y*f.y*14.);
    c += mix(vec3(.5,.45,.36), vec3(.02,.0,.0), step(f.y, 0.))*head + mix(vec3(1.,.9,.72), vec3(1.,.1,.04), step(f.y, 0.))*lamp*1.6; }
  return c;
}

vec3 wall(vec3 p, vec3 N, vec3 d, vec4 b, float t){
  vec3 amb = palette(uPhase + .12 + .25*b.w); float street = exp(-p.y*2.6); vec3 c = amb*(.035 + .05*max(dot(N, normalize(vec3(.5,.6,-.6))), 0.)) + bright(uPhase + .42)*.028*street;
  if (N.y > .5) return c + amb*.02;
  bool side = abs(N.x) > .5; float u = side ? p.z : p.x, z = abs(abs(fract(u) - .5) - .25);
  c += (bright(uPhase + .42)*.6 + .3)*(side ? .3 : .12)*exp(-(z*z + (p.y - .16)*(p.y - .16))*70.);
  float skew = max(abs(side ? d.x : d.z), .08); vec2 cell = vec2(34., 27.), w = min(px*t*cell*vec2(1./skew, 1.), 4.), q = vec2(u, p.y)*cell, i = floor(q), f = fract(q), o = .06 + w*.7;
  vec3 h = hash3(vec3(i.x + 131.*(b.x + (side ? 17. : 0.)), i.y, b.y)), fl = hash3(vec3(i.y, b.xy)); float share = .24 + .4*b.w*step(fl.x, .5), lit = step(h.x, share);
  vec2 e = smoothstep(.5 + o*.5, .5 - o*.5, abs(f - .5) + vec2(.2, .24)); float fade = smoothstep(1., .35, max(w.x, w.y))*smoothstep(.07, .078, p.y), rib = smoothstep(.5, .5 - o.y*.6, abs(f.y - .5)*1.06)*(.75 + .25*step(.5, fract(b.w*5. + i.x*.25))); // мелкие окна сливаются в ровный свет, иначе рябят
  vec3 warm = mix(vec3(1.,.7,.36), bright(uPhase + .3 + .45*mix(b.w, h.z, fade)), .6); float shop = smoothstep(.075, .07, p.y);
  c *= mix(.8, (.55 + .6*rib)*(1. - .55*e.x*e.y), fade); // перекрытия, простенки и тёмные стёкла
  c += warm*mix(.11*(.24 + .2*b.w)/.35, lit*e.x*e.y*(.25 + 1.1*h.y*h.y), fade)*(1. - shop);
  c += bright(uPhase + .55 + .5*b.w)*shop*.55*step(.3, fract(b.w*7.))*smoothstep(.0, .02, p.y);
  c += bright(uPhase + .55 + .5*b.w)*1.1*step(fract(b.w*13.), .3)*exp(-pow((p.y - b.z*.8)/max(.008, px*t), 2.))*min(1., .008/(px*t)); // светящийся карниз
  return c;
}

vec3 surface(vec3 o, vec3 d, float t, vec3 N, vec4 b){ if (t > 1e8) return sky(d); vec3 p = o + d*t; vec3 c = b.z > 0. && p.y > .0005 ? wall(p, N, d, b, t) : road(p, t); return mix(sky(normalize(vec3(d.x, max(d.y, 0.), d.z))), c, exp(-t*t*.0022)*smoothstep(FAR, FAR*.7, t)); }

vec3 view(vec3 o, vec3 d){
  d += vec3(equal(d, vec3(0)))*1e-6; vec3 N, M, glow = vec3(0); vec4 b, e; float t = trace(o, d, 64, N, b, glow); vec3 c = surface(o, d, t, N, b);
  if (t < 20. && d.y < 0. && o.y + d.y*t < .0005) { // мокрый асфальт
    vec3 p = o + d*t + vec3(0,.0006,0), r = vec3(d.x, -d.y, d.z), g2 = vec3(0); r.xz += .03*(vec2(noise(vec3(p.xz*13., 1.)), noise(vec3(p.xz*13., 9.))))*smoothstep(.05, .01, px*t); r = normalize(r);
    float s = trace(p, r, 22, M, e, g2); c += (surface(p, r, s, M, e) + g2)*(.1 + .6*pow(1. - r.y, 4.))*(.6 + .8*smoothstep(-.3, .3, noise(vec3(p.xz*3., 4.))))*exp(-t*.08);
  }
  return c + glow;
}

// Сдвиг частоты в D раз. Кроме трёх видимых полос, держим соседние: из инфракрасной свет приходит при полёте навстречу, из ультрафиолетовой — вдогонку
float band(vec3 c, float x){ float ir = .5*max(c.r, max(c.g, c.b)) + .25*c.r, uv = .3*c.b; return x < 1. ? mix(ir, c.r, clamp(x, 0., 1.)) : x < 2. ? mix(c.r, c.g, x - 1.) : x < 3. ? mix(c.g, c.b, x - 2.) : mix(c.b, uv, clamp(x - 3., 0., 1.)); }
vec3 doppler(vec3 c, float D){ float s = log2(D); s = uShift*s/(1. + .28*abs(s)); vec3 k = vec3(band(c, 1. - s), band(c, 2. - s), band(c, 3. - s)); return k*exp(s*(s < 0. ? vec3(-.25, .35, .6) : vec3(-.42, -.02, .5)))*exp2(s*.75); }

void main(){
  float gamma = 1./sqrt(1. - uBeta*uBeta); vec3 sum = vec3(0);
  for (int n = 0; n < 4; n++) { // вчетверо больше лучей: впереди в одну точку экрана попадает много домов
    vec2 j = vec2(n % 2 == 0 ? -.125 : .375, n < 2 ? -.375 : .125)*vec2(n < 2 ? 1. : -1., 1.), q = rot(uRoll)*(UV + j/uRes.y); vec3 v = normalize(vec3(q, .72));
    v.yz = rot(uGaze.y + .05)*v.yz; v.xz = rot(uGaze.x)*v.xz;
    float D = 1./(gamma*(1. - uBeta*v.z)); vec3 d = vec3(v.xy*D, (v.z - uBeta)/(1. - uBeta*v.z)); // из системы летящего в систему города
    px = D*.7/uRes.y; sum += min(doppler(view(uCam, normalize(d)), D), 5.);
  }
  outColor = vec4(sum*.25, 1.);
}`],
  }, (ctx, s) => {
    const x0 = Math.floor(s.rand() * 300), z0 = Math.floor(s.rand() * 300), a = s.rand() * 6.28;
    const top = () => s.knob('top', 0.96), push = () => s.knob('push', 1); top(); push();
    // Скорость считаем через быстроту: при постоянном разгоне она растёт ровно, а сама скорость — всё медленнее и до световой не доходит
    let z = 0.5, clock = 0, own = 0, fast = SLOW, rise = 0, go = true, wait = REST;
    const beta = () => Math.tanh(fast), num = (v, n) => v.toFixed(n).replace('.', ',');
    return {
      tap() { go = !go; wait = 0; },
      step() {
        const dt = 1 / 60, limit = Math.atanh(top()), goal = go ? limit : SLOW, near = Math.abs(goal - fast) < 0.04;
        if (wait > 0) wait -= dt;
        const want = wait > 0 && go ? 0 : Math.max(-limit / DOWN, Math.min(limit / UP * push(), (goal - fast) * 0.9));
        rise += (want - rise) * 0.05; fast += rise * dt;
        // На пределе летим HOLD секунд, внизу — передышка, потом всё сначала
        if (near && go) { wait -= dt; if (wait < -HOLD) { go = false; wait = 0; } } else if (near) { go = true; wait = REST; }
        const g = Math.cosh(fast); own += dt; clock += dt * g; z += LIGHT * Math.sinh(fast) * dt;
      },
      draw(out) {
        const t = s.age;
        ctx.run('city', out.color, { uCam: [x0 + 0.045 * Math.sin(t * 0.21 + a), 0.42 + 0.17 * Math.sin(t * 0.13 + a), z0 + z], uBeta: beta(), uClock: clock, uRoll: 0.05 * Math.sin(t * 0.17 + a), uGaze: s.view });
      },
      facts: () => { const b = beta(), g = Math.cosh(fast); return [`Скорость: ${num(b, b > 0.99 ? 3 : 2)} скорости света`, `Впереди частота света выше в ${num(g * (1 + b), 1)} раза`, `На ваших часах прошло ${Math.round(own)} с, на городских — ${Math.round(clock)} с`]; },
    };
  });
})();
