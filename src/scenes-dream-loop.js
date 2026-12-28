// Сны нейросети: сеть по кругу. Слой один, он раз за разом получает свой прошлый ответ и место точки.
// Одни точки быстро находят покой, другие мечутся до конца. Рисуем это время, как у фракталов — время убегания: ступенями, круг за кругом.
(function () {
  'use strict';
  // Связи слоя с самим собой — 4 матрицы, вход — 2, сдвиги входа — 2 vec4
  DREAM.net({
    id: 'dream-loop', name: 'Сон: эхо по кругу', part: 1, hold: 4, morph: 12, blocks: [[16, 0.4], [8, 0.8], [2, 0.5]],
    // Посреди превращения кругов меньше: глубокие круги усиливают любую перемену весов, и узор метался бы. Потом детали нарастают снова
    params: () => ({ uMelt: 0, uMost: 11 }), tick: (p, t) => { p.uMelt = Math.sin(Math.PI * p.sleep.way); p.uMost = 11 + 3 * Math.sin(t * 0.21 - 1) * (1 - p.uMelt) - 5.5 * p.uMelt; },
    body: `uniform float uMelt, uMost; // uMost — число кругов, дробное: последний входит плавно
      // Половина нейронов — волны, половина — ступени: волны складывают узор пополам, ступени держат его в покое
      vec3 dream(vec2 u){
        float gain = (1.45 - .15*uMelt)*pow(uWild, .65), fine = (uZoom*1.35 + .3)*(uSight > 1.5 ? 1.35 : 1.);
        vec4 at = vec4(u*fine, .6*sin(uTime*.17), .5*cos(uTime*.13) + uBass*.08), p0 = mul(16, at) + uW[24], q0 = mul(20, at) + uW[25];
        // Вместе с ответом слоя считаем, как он меняется вбок (a) и вверх (b): по этому видно, где узор мельче пикселя
        vec4 pa = uW[16]*fine, pb = uW[17]*fine, qa = uW[20]*fine, qb = uW[21]*fine;
        vec4 x = sin(p0*1.5), y = tanh(q0*1.5), kx = cos(p0*1.5)*1.5, ky = (1. - y*y)*1.5, xa = pa*kx, xb = pb*kx, ya = qa*ky, yb = qb*ky, mem = vec4(0), ma = mem, mb = mem;
        float count = 0., depth = 0., seen = 1., sens = 0.; vec2 dc = vec2(0), dd = dc;
        for (int k = 0; k < 14; k++) { float now = clamp(uMost - float(k), 0., 1.); if (now <= 0.) break;
          vec4 p = (mul(0, x) + mul(4, y))*gain + p0*.45, q = (mul(8, x) + mul(12, y))*gain + q0*.45, X = sin(p), Y = tanh(q), cx = cos(p), cy = 1. - Y*Y;
          vec4 Xa = cx*((mul(0, xa) + mul(4, ya))*gain + pa*.45), Xb = cx*((mul(0, xb) + mul(4, yb))*gain + pb*.45), Ya = cy*((mul(8, xa) + mul(12, ya))*gain + qa*.45), Yb = cy*((mul(8, xb) + mul(12, yb))*gain + qb*.45);
          vec4 dx = X - x, dy = Y - y; float hop = sqrt(dot(dx, dx) + dot(dy, dy)) + 1e-6; vec2 dh = vec2(dot(dx, Xa - xa) + dot(dy, Ya - ya), dot(dx, Xb - xb) + dot(dy, Yb - yb))/hop;
          x = X; y = Y; xa = Xa; xb = Xb; ya = Ya; yb = Yb; sens = sqrt(dot(xa, xa) + dot(xb, xb) + dot(ya, ya) + dot(yb, yb));
          // Стало мельче пикселя — следующие круги этой точки уже не рисуем, иначе вместо узора будет рябь
          seen = min(seen, exp(-pow(sens/uRes.y*9., 1.5))); float w = seen*now, e = exp(-hop*2.5);
          count += w*(1. - e); dc += w*2.5*e*dh; depth = mix(depth, -log(hop + 3e-4), w); dd = mix(dd, -dh/(hop + 3e-4), w); mem = mix(mem, x, w*.35); ma = mix(ma, xa, w*.35); mb = mix(mb, xb, w*.35); }
        count *= 11./uMost; dc *= 11./uMost; // считаем долю от всех кругов: иначе с каждым новым кругом ступени бежали бы
        const vec4 mark = vec4(2.2, 2.2, -2.2, 0); float rank = count*1.6 + depth*.4 + dot(mem, mark), wide = max(length(dc*1.6 + dd*.4 + vec2(dot(ma, mark), dot(mb, mark)))/uRes.y, length(vec2(dFdx(rank), dFdy(rank)))), f = fract(rank), calm = smoothstep(.3, .06, wide)*smoothstep(.08, .6, seen);
        // Ступень темнеет к началу и светится по краю
        float soft = max(wide*2.2, .05), shell = mix(.4, pow(f, 1.5)*smoothstep(1., 1. - soft, f), calm), rim = calm*calm*exp(-pow((f - 1. + soft)/max(wide*1.2, .03), 2.));
        float edge = seen*smoothstep(1.5, 5., log(1. + sens)), hue = uPhase + count*.09 + mem.x*.15 + mem.y*.1;
        return palette(hue)*(.1 + .85*shell) + bright(hue + .12)*(rim*(.35 + uBass*.5) + .035 + .08*(1. - seen)) + bright(hue + .35)*edge*edge*(.45 + uBass*.5);
      }
      // Две пробы на пиксель: иначе тонкие края рвутся на пунктир и мерцают
      void main(){ vec2 u = sight(), d = vec2(.27, .23)/uRes.y; outColor = vec4(.5*(dream(u + d) + dream(u - d)), 1.); }`,
    facts: (p) => ['8 нейронов, один слой на все круги', `сейчас кругов: ${p.uMost.toLocaleString('ru', { maximumFractionDigits: 1 })}`],
  });
})();
