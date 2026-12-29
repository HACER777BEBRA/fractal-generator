// «Поиск корабля»: самолёты летят туда, где корабль вероятнее всего, а пустые места на карте гаснут.
// Карта вероятностей, дрейф и лётчики — в search-solver.js. Щелчок прячет корабль под указателем.
(function () {
  'use strict';
  const { FRAG, NOISE, BICUBIC, sprites, strokes, figures, push } = KIT, TRAIL = 150;

  push({ id: 'ship-search', name: 'Поиск корабля', group: 'chance', duration: 60, glow: 0.45 }, {
    // Море с линиями глубин, поверх — вероятность. uMap.r: во сколько раз место вероятнее среднего
    sea: [FRAG + NOISE + BICUBIC + `uniform sampler2D uMap; uniform float uAsp;
      void main(){ vec2 u = UV, q = vec2(u.x/uAsp, u.y) + .5;
        float h = fbm(u*1.6 + uSeed*9., 0., 5), z = h*11., wz = fwidth(z) + 1e-4, deep = smoothstep(1.3*wz, .3*wz, abs(fract(z) - .5));
        float ripple = noise(vec3(u*vec2(38., 60.), uTime*.35))*noise(vec3(u*17. + 5., uTime*.2));
        vec3 c = palette(uPhase + .06 + h*.12)*(.035 + .05*max(h + .3, 0.))*(1. + 1.5*ripple) + bright(uPhase + .06)*(.007 + .01*max(h + .3, 0.)) + bright(uPhase + .1)*deep*.03;
        float v = max(bicubic(uMap, q).r, 0.), t = log(1. + v)/log(1. + 80.), s = t*9., ws = fwidth(s) + 1e-4;
        float line = smoothstep(1.5*ws, .4*ws, abs(fract(s) - .5))*smoothstep(.12, .3, t);
        float k = smoothstep(.08, 1.05, t); vec3 warm = mix(bright(uPhase + .22), bright(uPhase + .5), smoothstep(.15, .95, t));
        c = mix(c, warm*(.06 + .62*k*k), smoothstep(.06, .5, t)*.92) + warm*line*(.05 + .22*k) + vec3(1.)*pow(k, 5.)*.12;
        c *= 1. + .25*uBass*k; outColor = vec4(c*(1.05 - .35*dot(u, u)), 1.); }`],
    trail: strokes('float a = mix(vA.w, vB.w, way)*step(0., vAt.x)*step(vAt.x, vLen); outColor = vec4(vec3(1.)*a*cover, a*cover);'),
    // Полоса обзора: светлый круг с ободком и «луч», бегущий по нему
    scan: sprites('float r = length(u), a = atan(u.y, u.x), m = smoothstep(1., 1. - 2.*pix, r), rim = smoothstep(1. - 5.*pix, 1. - 2.*pix, r)*m, beam = pow(.5 + .5*cos(a - uTime*7. - vB.y), 10.); outColor = vec4(vec3(1.)*(m*(.07 + .16*beam*r) + rim*.4)*vB.x, 0.);'),
    // Самолёт сверху, нос вправо
    plane: sprites(`vec2 q = vec2(u.x, abs(u.y)); float body = length(vec2(q.x - clamp(q.x, -.72, .7), q.y)) - .115*(1. - .35*smoothstep(0., -.8, q.x));
      float wing = max(max(q.x - (.24 - q.y*.32), (-.12 - q.y*.12) - q.x), q.y - .96), tail = max(max(q.x - (-.6 - q.y*.35), (-.84 - q.y*.1) - q.x), q.y - .4), eng = length(vec2(q.x - clamp(q.x, .05, .24), q.y - .42)) - .06;
      float d = min(min(body, wing), min(tail, eng)), m = smoothstep(pix, -pix, d), halo = smoothstep(.22, 0., d)*.55; vec3 c = mix(vec3(1.), bright(uPhase + .5), .12);
      c *= .82 + .18*smoothstep(.0, -.08, body); float lamp = step(.88, q.y)*step(d, 0.)*step(.5, fract(uTime*1.3 + vB.y)); c = mix(c, u.y > 0. ? vec3(1., .15, .1) : vec3(.1, 1., .3), lamp);
      outColor = vec4(c*m, max(m, halo*(1. - m)));`),
    // Корабль: vB.x — насколько всплыл
    ship: sprites(`float w = .27*(1. - pow(max(u.x, 0.)/.92, 2.4))*smoothstep(-.95, -.7, u.x), hull = max(abs(u.y) - w, abs(u.x) - .9), m = smoothstep(pix, -pix, hull);
      float deck = smoothstep(pix, -pix, max(abs(u.x + .32) - .26, abs(u.y) - .13)), hold = smoothstep(pix, -pix, max(abs(fract(u.x*3.6) - .5) - .33, abs(u.y) - .13)*.4)*step(0., u.x)*step(u.x, .56);
      vec3 c = mix(mix(vec3(.75, .16, .1), vec3(.95), deck), vec3(.4, .08, .06), hold); float light = 0.; for (int i = 0; i < 5; i++) { float f = float(i); light += exp(-900.*dot(u - vec2(-.75 + f*.38, 0.), u - vec2(-.75 + f*.38, 0.)))*(.6 + .4*sin(uTime*5. + f*1.7)); }
      float foam = smoothstep(.16, .0, hull)*(1. - m); outColor = vec4((c*m + vec3(1., .85, .5)*light*2. + vec3(.8)*foam*.5), max(m, foam*.6))*vB.x;`),
    // Круги: vB.x — яркость, vB.y — толщина в долях размера
    ring: sprites('float r = length(u), w = max(vB.y, 1.5*pix), m = smoothstep(w, w*.2, abs(r - 1. + w)); outColor = vec4(mix(vec3(1.), bright(uPhase + .5), .4)*m*vB.x, m*vB.x*.4);'),
  }, (ctx, s) => {
    const seed = Math.floor(s.rand() * 2 ** 32), planes = Math.round(s.knob('planes', 2 + Math.floor(s.rand() * 3))), sharp = () => s.knob('sharp', 0.65), swift = () => s.knob('swift', 1), asp = ctx.w / ctx.h;
    sharp(); swift(); // «Параметрам» нужны обычные значения до первого шага
    const G = SEARCH.hunt(seed, { asp, planes, sharp, swift }), wide = G.wide, pixels = new Float32Array(G.cols * G.rows * 4), map = ctx.target(G.cols, G.rows);
    const lines = figures(ctx, planes * TRAIL), one = () => figures(ctx, 16), scans = one(), crafts = one(), ships = one(), rings = one(); let tick = 0, lit = 0, wreck = null, turn = 0;
    const size = wide * 0.86;
    return {
      tap(x, y) { if (Math.abs(x) < asp / 2 - 0.02 && Math.abs(y) < 0.48) G.begin([x, y]); },
      step() {
        if (G.step()) turn = s.seed[0] * 40 + G.finds * 2.4;
        if (G.ship) wreck = G.ship;
        G.blend(G.phase === 'found' ? 0.03 : G.phase === 'drift' ? 0.06 : 0.14);
        lit += ((G.phase === 'found' && G.at < SEARCH.SET.rest - 40 ? 1 : 0) - lit) * 0.05;
        if (tick++ % 5 === 0) for (const m of G.planes) { m.path.push([m.x, m.y]); if (m.path.length > TRAIL) m.path.shift(); }
      },
      draw(out) {
        for (let i = 0; i < G.show.length; i++) pixels[i * 4] = G.show[i];
        ctx.write(map, pixels); ctx.run('sea', out.color, { uSeed: s.seed, uAsp: asp }, { uMap: map });
        let k = 0; for (const m of G.planes) for (let i = 1; i <= m.path.length; i++) { const a = m.path[i - 1], b = m.path[i] || [m.x, m.y], f = (q) => 0.5 * ((q + TRAIL - m.path.length) / TRAIL) ** 1.6; if (k < lines.max) lines.put(k++, a[0], a[1], 0.0011, f(i - 1), b[0], b[1], 0.0011, f(i)); }
        ctx.run('trail', out.color, {}, { uState: lines.send() }, { blend: 'over', tris: k * 6 });
        let n = 0; const ring = (x, y, r, light, w) => rings.put(n++, x, y, 0, r, light, w, 0, 0);
        if (G.phase !== 'found') { const t = G.phase === 'drift' ? G.at / SEARCH.SET.drift : 1, on = Math.min(1, t * 6); ring(G.home[0], G.home[1], 0.006, 0.9 * on, 0.9); ring(G.home[0], G.home[1], 0.013 + 0.004 * Math.sin(tick * 0.05), 0.55 * on, 0.16); if (t < 0.5) ring(G.home[0], G.home[1], 0.02 + t * 0.22, 0.6 * (1 - t * 2), 0.06); }
        if (lit > 0.01 && wreck) for (let i = 0; i < 4; i++) { const t = (G.at / 130 + i / 4) % 1; if (G.phase === 'found' && G.at / 130 + i / 4 >= 1 || i === 0) ring(wreck[0], wreck[1], 0.03 + t * 0.24, 0.7 * lit * (1 - t) ** 1.5, 0.035); }
        ctx.run('ring', out.color, {}, { uState: rings.send() }, { blend: 'over', tris: n * 6 });
        if (lit > 0.01 && wreck) { ships.put(0, wreck[0], wreck[1], turn, 0.042 * (0.7 + 0.3 * lit), lit, 0, 0, 0); ctx.run('ship', out.color, {}, { uState: ships.send() }, { blend: 'over', tris: 6 }); }
        G.planes.forEach((m, i) => { m.lamp = (m.lamp || 0) + ((G.phase === 'search' ? 1 : 0) - (m.lamp || 0)) * 0.08; scans.put(i, m.x, m.y, 0, wide, m.lamp * (0.8 + 0.4 * ctx.audio.treble), i * 2, 0, 0); crafts.put(i, m.x, m.y, m.a, size, 0, i * 0.37, 0, 0); });
        ctx.run('scan', out.color, {}, { uState: scans.send() }, { blend: 'over', tris: planes * 6 });
        ctx.run('plane', out.color, {}, { uState: crafts.send() }, { blend: 'over', tris: planes * 6 });
      },
      facts: () => {
        const sec = (v) => `${(v / 60).toFixed(0)} с`;
        return [`Самолётов: ${planes}, пролетая над кораблём, замечают его с вероятностью ${Math.round(sharp() * 100)} %`,
          G.phase === 'drift' ? 'Корабль пропал: считаем, куда его могло унести' : G.phase === 'found' ? `Корабль найден за ${sec(G.last)}` : `Поиск идёт ${sec(G.at)}, нашли бы уже с вероятностью ${Math.round((1 - G.left) * 100)} %`,
          G.finds ? `Найдено кораблей: ${G.finds}, в среднем за ${sec(G.spent / G.finds)}${G.lost ? `, не найдено: ${G.lost}` : ''}` : G.lost ? `Не найдено кораблей: ${G.lost}` : 'Пока не найдено ни одного корабля'];
      },
    };
  });
})();
