// «Танец трёх тел»: три звезды летают по замкнутой орбите, потом их чуть толкают сразу в 90 мирах, и видно, устоит ли танец.
// Орбиты и расчёт — в bodies-sim.js. Щелчок толкает звёзды немедленно.
(function () {
  'use strict';
  const { FRAG, sprites, strokes, figures, push } = KIT, { DANCES, WORLDS } = BODIES;
  const COUNT = 4000, TRAIL = 170, SHOW = 420, TRY = 840; // положений на круге; звеньев следа; шагов чистого танца и шагов после толчка
  const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

  push({ id: 'three-body', name: 'Танец трёх тел', group: 'physics', duration: 63 }, {
    back: [FRAG + `void main(){ outColor = vec4(palette(uPhase + .55)*.022*exp(-dot(UV, UV)*2.), 1.); }`],
    // Линии: у первого конца яркость, у второго цвет: 0, 1, 2 — звёзды, 3 — тусклый
    line: strokes('vec3 c = vB.w > 2.5 ? vec3(.55) : bright(uPhase + vB.w/3.); outColor = vec4(c*vA.w*cover, cover*min(1., vA.w*1.3));'),
    star: sprites('float r = length(u), core = smoothstep(.3, .1, r), halo = exp(-r*r*9.)*smoothstep(1., .6, r); vec3 c = bright(uPhase + vB.x/3.); outColor = vec4((mix(c, vec3(1.), .75)*core*1.7 + c*halo*(.4 + .4*uBass))*vB.y, core);'),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, tall = asp < 1, rand = BODIES.random(Math.floor(s.rand() * 2 ** 32));
    const picked = Math.round(s.knob('dance', 0, ['по очереди', ...DANCES.map((d) => d.name)])), force = () => s.knob('push', 0.01), swift = () => s.knob('swift', 1); force(); swift();
    // Первой всегда идёт «Восьмёрка», дальше порядок случайный
    const queue = DANCES.map((_, i) => [i ? rand() : -1, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), main = new Float64Array(12), pose = new Float64Array(12);
    const lines = figures(ctx, 3 * TRAIL + 1500 + WORLDS * 3), stars = figures(ctx, 3);
    let turnOf = 0, D = null, path = null, track = [], zoom = 1, turn = 0, tick = 0, cloud = null, since = 0, lost = 0;
    const put = (x, y) => (tall ? [-y * zoom, x * zoom] : [x * zoom, y * zoom]);
    function next() {
      D = DANCES[picked ? picked - 1 : queue[turnOf++ % queue.length]]; path = BODIES.lap(D.at, COUNT); turn = 0; tick = 0; cloud = null; lost = 0;
      let ex = 0, ey = 0; for (let i = 0; i < path.length; i += 12) for (let b = 0; b < 6; b += 2) { ex = Math.max(ex, Math.abs(path[i + b])); ey = Math.max(ey, Math.abs(path[i + b + 1])); }
      zoom = Math.min((tall ? 0.38 : asp * 0.42) / ex, (tall ? asp * 0.42 : 0.38) / ey);
      // Вся орбита тонкой линией: точки ставим через равный путь, а не через равное время
      track = []; for (let b = 0; b < 6; b += 2) { let x = path[b], y = path[b + 1]; for (let i = 1; i <= COUNT; i++) { const k = i % COUNT * 12 + b, u = path[k], v = path[k + 1]; if (Math.hypot(u - x, v - y) > 0.028 || i === COUNT) { track.push([x, y, u, v]); x = u; y = v; } } }
    }
    const speed = () => 1.5 * swift() / 60; // времени танца за шаг
    function shove() { cloud = BODIES.cloud(BODIES.pose(path, COUNT, turn, main), force(), rand); since = tick; lost = 0; }
    next();
    return {
      tap() { shove(); },
      step() {
        const dt = speed(); tick++; turn += dt / D.at[2];
        if (cloud) { cloud.fly(dt); if (tick % 10 === 0) lost = cloud.astray(BODIES.pose(path, COUNT, turn, main)); if (tick - since > TRY) next(); } else if (force() >= 0.0005 ? tick > SHOW : tick > SHOW + TRY) { if (force() >= 0.0005) shove(); else next(); }
      },
      draw(out) {
        ctx.run('back', out.color);
        let n = 0; const seg = (x, y, u, v, r, light, hue) => { if (n < lines.max) { const [a, b] = put(x, y), [c, d] = put(u, v); lines.put(n++, a, b, r, light, c, d, r, hue); } };
        const born = ease(tick / 40), age = cloud ? tick - since : 0, end = cloud ? 1 - ease((age - TRY + 40) / 40) : 1, shown = born * end;
        for (const [x, y, u, v] of track) seg(x, y, u, v, 0.0007, 0.12 * shown, 3);
        // Миры, где звёзды толкнули: маленькая точка, чуть вытянутая вдоль полёта
        if (cloud) for (let w = 0; w < WORLDS; w++) for (let b = 0; b < 3; b++) { const k = w * 12 + b * 2, S = cloud.s, v = Math.min(0.02, 0.03 / Math.hypot(S[k + 6], S[k + 7])); seg(S[k], S[k + 1], S[k] - S[k + 6] * v, S[k + 1] - S[k + 7] * v, 0.0021, 0.5 * shown, b); }
        // След считаем по самой орбите, поэтому помнить прошлые кадры не нужно
        BODIES.pose(path, COUNT, turn, main); const long = Math.min(2.2, D.at[2] * 0.3) / D.at[2], from = Float64Array.from(main);
        for (let i = 1; i <= TRAIL; i++) { BODIES.pose(path, COUNT, turn - long * i / TRAIL, pose); const f = 1 - i / TRAIL; for (let b = 0; b < 3; b++) seg(from[b * 2], from[b * 2 + 1], pose[b * 2], pose[b * 2 + 1], 0.0008 + 0.0042 * f, 0.85 * f * f * shown, b); from.set(pose); }
        ctx.run('line', out.color, {}, { uState: lines.send() }, { blend: 'over', tris: n * 6 });
        for (let b = 0; b < 3; b++) { const [x, y] = put(main[b * 2], main[b * 2 + 1]); stars.put(b, x, y, 0, 0.038, b, shown, 0, 0); }
        ctx.run('star', out.color, {}, { uState: stars.send() }, { blend: 'over', tris: 18 });
      },
      facts: () => [`Танец «${D.name}», период ${D.at[2].toFixed(2).replace('.', ',')}`, cloud ? `Держат шаг ${Math.round((1 - lost) * WORLDS)} миров из ${WORLDS}` : 'Толчка ещё не было', `Сила толчка: до ${(force() * 100).toFixed(1).replace('.', ',')} % от обычной скорости`],
    };
  });
})();
