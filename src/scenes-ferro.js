// Феррожидкость: шипы в магнитном поле.
(function () {
  'use strict';
  const { plate } = KIT;
  const TAU = Math.PI * 2;
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

  // --- Феррожидкость --------------------------------------------------------------------------------------------------------
  plate({
    // Мышь вверх — ближний край уходит вверх, то есть камера опускается: поэтому запас по знакам разный
    id: 'ferrofluid', name: 'Феррожидкость', group: 'physics', duration: 48, part: 0.75, turns: [-0.75, 0.42],
    params: (s) => ({ uMany: 4.4 + s.rand() * 2.4, uSplay: 0.25 + s.rand() * 0.4, uStart: [s.rand() * TAU, s.rand() * TAU], uForce: 0 }),
    // Поле то растёт, то слабеет: шипы встают и снова тонут
    tick: (p, t) => { p.uForce = ease((t - 1) / 7) * (0.72 + 0.28 * Math.sin(t * 0.5 - 2.2 + p.uStart[0] * 0.1)); },
    body: `uniform float uMany, uSplay, uForce, uLag; uniform vec2 uStart, uGaze; vec2 m1, m2; float power, px, near1; mat2 grid;
      float field(vec2 q){ vec2 a = q - m1, b = q - m2; return exp(-dot(a, a)*1.5) + .8*exp(-dot(b, b)*2.6); }
      // Частые шипы ниже: длинная щетина толщиной в пиксель не читается
      float tall(float f){ return .62*min(1., 6.6/uMany)*uHigh*power*smoothstep(.36, 1.15, f); }
      float pool(float f){ float x = max(f - .3, 0.); return .3*x/(sqrt(x) + .12); }
      vec2 spread(vec3 p){ return p.xz/(1. + uSplay*max(p.y, 0.)); }
      float height(vec3 p){ vec2 w = spread(p); float f = field(w); near1 = 0.; if (f < .3) return 0.;
        vec2 q = grid*w*uMany, s = vec2(1., 1.7320508), a = mod(q, s) - .5*s, b = mod(q - .5*s, s) - .5*s, g = dot(a, a) < dot(b, b) ? a : b; vec2 cell = (q - g)*grid/uMany;
        float k = max(1. - sqrt(dot(g, g)*4. + .004), 0.); near1 = k; return pool(f) + tall(field(cell))*k*k*(.55 + .45*k) + .008*uTreble*sin(w.x*46. + uTime*9.)*sin(w.y*41. - uTime*8.)*smoothstep(.3, .5, f); }
      vec3 studio(vec3 d){ // отражается то, чего в кадре нет: лампы и цветные щиты вокруг
        vec3 c = palette(uPhase + .1 + .15*d.y)*(.03 + .05*max(d.y, 0.)); float a = atan(d.z, d.x);
        if (d.y > 0.) { vec2 w = d.xz/(d.y + .05); vec2 e = abs(w - vec2(.7, .5)) - vec2(.42, .75); c += mix(vec3(1.), bright(uPhase + .5), .3)*1.6*smoothstep(.08, -.08, max(e.x, e.y)); e = abs(w - vec2(-1.5, -.3)) - vec2(.35, 1.1); c += bright(uPhase + .05)*1.2*smoothstep(.12, -.12, max(e.x, e.y)); }
        c += bright(uPhase + .3)*.95*exp(-pow((d.y - .22)/.07, 2.))*smoothstep(-.2, .7, sin(a*2. + .6)); c += bright(uPhase + .72)*.6*exp(-pow((d.y - .5)/.12, 2.))*smoothstep(.1, .8, sin(a*3. - 1.)); return c; }
      vec3 dish(vec2 x){ // светлое блюдце на тёмном столе: на нём чёрная жидкость видна при любой палитре
        float r = length(x), blur = .012 + px*6., in1 = smoothstep(2.06 + blur, 2.06 - blur, r), rim = exp(-pow((r - 1.98)/.05, 2.)), side = dot(x/max(r, .01), vec2(.55, .83));
        vec2 e = x - vec2(.5, .7); vec3 tint = palette(uPhase + .55) + .6*palette(uPhase + .8) + .6*palette(uPhase + .3) + .05, glaze = mix(vec3(.9), tint/max(tint.r, max(tint.g, tint.b)), .6)*(.09 + .46*exp(-dot(e, e)*.42));
        glaze *= 1. - .35*smoothstep(1.55, 1.93, r)*(.5 - .5*side); glaze *= 1. + rim*(.25 - .75*side); glaze += .3*rim*smoothstep(.3, 1., -side);
        vec3 table = palette(uPhase + .62)*(.16*exp(-r*r*.05) + .035) + bright(uPhase + .62)*.035*exp(-r*r*.09)*(1. + 1.5*uBass); table *= 1. - .8*exp(-max(r - 2.06, 0.)*3.5);
        return mix(table, glaze, in1)*(1. - .7*smoothstep(.08, .32, field(x))); }
      // Куда растёт расстояние от поверхности. Шаг не мельче пикселя: иначе дальние блики рябят
      vec3 slope(vec3 p, float z){ float e = max(.002, z*px*.5); vec2 k = vec2(e, -e); vec3 a = p + k.xyy, b = p + k.yyx, c = p + k.yxy, d = p + k.xxx;
        return (k.xyy*(a.y - height(a)) + k.yyx*(b.y - height(b)) + k.yxy*(c.y - height(c)) + k.xxx*(d.y - height(d)))/(4.*e*e); }
      vec3 liquid(vec3 p, vec3 rd, vec3 N){ float look = dot(N, rd); if (look > 0.) N = normalize(N - rd*look*1.02);
        vec3 q = reflect(rd, N), c; float free = 1.; for (int i = 1; i < 8; i++) { float t = .035*float(i*i)*.5 + .02; vec3 o = p + q*t; free = min(free, 1. + (o.y - height(o))/t*3.); if (free < 0.) break; } free = .3 + .7*smoothstep(0., 1., free); // соседние шипы заслоняют свет, но не дочерна
        if (q.y < 0.) { vec2 x = p.xz - q.xz*p.y/min(q.y, -.02); c = dish(x)*.4*smoothstep(.45, .3, field(x)); c = studio(vec3(q.x, -q.y, q.z))*.8 + c*smoothstep(0., .12, -q.y); } // отражённый свет снизу выдуман: без него склоны к зрителю сливаются в чёрное пятно
        else c = studio(q);
        float face = clamp(-look, 0., 1.), fres = (.32 + .68*pow(1. - face, 4.))*smoothstep(-.05, .15, face); return c*fres*free + palette(uPhase + .6)*.006; }
      vec3 ro, f, r, v;
      // Один луч. edge — прошёл впритык к шипу, N — куда смотрит поверхность, from — откуда шагать; на выходе там место, до которого и соседние лучи ничего не заденут
      vec3 ray(vec2 u, inout float from, out vec3 N, out float edge){
        vec3 rd = normalize(f*1.75 + u.x*r + u.y*v); float top = .37 + .62*uHigh*power, g = 0., z = max((top - ro.y)/min(rd.y, -.001), 0.), end = rd.y < -.001 ? -ro.y/rd.y : 60., flat1 = length(rd.xz), was = z; bool wet = false; edge = 0.; N = -rd;
        // Всё жидкое лежит внутри круга: лучи мимо него не шагают вовсе
        float R = 1.75*(1. + uSplay*top), mid = -dot(ro.xz, rd.xz)/(flat1*flat1), miss = length(ro.xz + rd.xz*mid), half1 = sqrt(max(R*R - miss*miss, 0.))/flat1; z = max(max(z, mid - half1), from); from = z; bool close = false; float stop = miss > R ? -1. : min(end, mid + half1);
        for (int i = 0; i < 140 && z < stop; i++) { vec3 p = ro + rd*z; g = p.y - height(p); if (g < z*px*.2) { wet = true; break; }
          // Шип вогнутый: чем дальше от его оси, тем он положе. Поэтому между шипами шаг длиннее, но не дальше склона, на который рассчитан
          float wide = 1. + uSplay*max(p.y, 0.), way = (flat1 + length(p.xz)*uSplay*abs(rd.y)/wide)/wide, k = min(near1 + .25, 1.), l = 1. + uMany*tall(field(spread(p)) + .05 + .45/uMany)*k*(2.2 + 2.7*k), d = min(g/(l*way - rd.y), .125/(uMany*way)); if (g < z*px*sqrt(1. + l*l)*.8) close = true; else if (close) edge = 1.; else from = z; was = z; z += d; }
        if (!wet && z < stop && g < .03) { wet = true; was = z; } // шаги кончились почти у поверхности
        if (wet) for (int i = 0; i < 5; i++) { float m = .5*(was + z); vec3 p = ro + rd*m; if (p.y - height(p) < z*px*.2) z = m; else was = m; }
        vec3 c = palette(uPhase + .62)*.035, p = ro + rd*z; float thick = wet ? smoothstep(.3, .306 + 2.*z*px, field(spread(p))) : 0.; // край капли сходит на нет без ступенек
        if (thick < 1. && rd.y < -.001) c = dish(ro.xz + rd.xz*end);
        if (thick > 0.) { N = normalize(slope(p, z)); c = mix(c, liquid(p, rd, N), thick); } return c; }
      void main(){
        float t = uTime*.16; m1 = .42*vec2(cos(t + uStart.x), .8*sin(t*1.3 + uStart.y)); m2 = -.85*vec2(cos(t*.8 + uStart.x), .8*sin(t*1.1 + uStart.y + .4)); power = uForce*(1. + .45*uBass); grid = rot(uTime*.03); px = 1./(1.75*uRes.y);
        float turn = .06*(uTime - uLag) - uGaze.x, up = clamp(.62 - uGaze.y, .16, 1.45), far = max(4.25, 5.6*uRes.y/uRes.x)*(1. + .65*max(sin(up) - .6, 0.)); // сверху капля видна целиком, отходим
        ro = far*vec3(sin(turn)*cos(up), sin(up), cos(turn)*cos(up)); f = normalize(vec3(0., .1, 0.) - ro); r = normalize(cross(f, vec3(0, 1, 0))); v = cross(r, f);
        vec3 N, M; float from = 0., edge, e2; vec3 c = min(ray(UV, from, N, edge), 2.); float bend = length(fwidth(N));
        // Блик на шипе бывает тоньше пикселя и рассыпается в точки. Лишние лучи пускаем только там, где поверхность круто повернулась
        if (max(edge, bend*3.6) > .99) { vec2 a = vec2(.36, .14)/uRes.y; for (int i = 0; i < 3; i++) { float start = from; c += min(ray(UV + a, start, M, e2), 2.); a = vec2(-.5*a.x - .866*a.y, .866*a.x - .5*a.y); } c /= 4.; }
        outColor = vec4(max(c, 0.), 1.); }`,
    facts: (p) => [`магнит под блюдцем: ${p.uForce < 0.05 ? 'выключен' : `${Math.round(p.uForce * 100)} % силы`}`, p.uForce > 0.2 ? 'поле победило натяжение, стоят шипы' : 'натяжение сглаживает поверхность'],
  });
})();
