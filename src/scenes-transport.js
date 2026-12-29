// «Оптимальная перевозка»: куча песка перетекает из фигуры в фигуру, и все песчинки вместе проходят самый дешёвый путь.
// Фигуры и план — в transport-solver.js. Следующий план считается по частям, пока песок летит. Щелчок торопит.
(function () {
  'use strict';
  const { FRAG, NOISE, strokes, figures, push } = KIT, LONG = 510, FLY = 0.3, LAND = 0.93, AREA = 0.27, BIDS = 400; // шагов на фигуру; доли этого времени: взлёт и посадка; площадь фигуры; ставок аукциона за порцию
  const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * t * (t * (t * 6 - 15) + 10); };

  // Цвет песка: насыщеннее палитры и с её тёмными тонами, иначе в блёклых палитрах вся куча белая
  const SAND = 'vec3 sand(float h){ vec3 c = mix(palette(uPhase + h), bright(uPhase + h), .35); float g = dot(c, vec3(.3, .6, .1)); return max(mix(vec3(g), c, 1.6), 0.) + .02; }\n';
  const colored = ([frag, vert]) => [frag.replace('void main', SAND + 'void main'), vert];

  push({ id: 'transport', name: 'Оптимальная перевозка', group: 'chance', duration: 60, glow: 0.3 }, {
    // Стол: едва заметная зернистость и мягкий свет
    back: [FRAG + NOISE + 'void main(){ float n = fbm(UV*3. + uSeed, 0., 4); outColor = vec4(palette(uPhase + .08 + .15*n)*(.035 + .03*n)*exp(-.9*dot(UV, UV)), 1.); }'],
    // Путь песчинки: ярче к месту назначения. vA.w — цвет, vB.w — яркость
    path: colored(strokes('vec3 c = sand(vA.w); float a = cover*vB.w*(.25 + .75*way); outColor = vec4(c*a, a*.6);')),
    // Песчинка вытягивается по ходу полёта: хвост гаснет, голова круглая и чуть светлее. vA.w — цвет, vB.w — яркость зерна
    grain: colored(strokes(`vec3 c = sand(vA.w); float a = cover*smoothstep(-.1, 1., way + step(vLen, r*.6));
      float lit = .5 + .4*smoothstep(r, 0., dist); outColor = vec4(c*lit*vB.w*a, a);`)),
  }, (ctx, s) => {
    const own = () => TRANSPORT.random(Math.floor(s.rand() * 2 ** 32)), forShape = own(), forMess = own(), forLook = own(), asp = ctx.w / ctx.h;
    const n = Math.round(s.knob('grains', 2500)), swift = () => s.knob('swift', 1), kind = s.knob('plan', 0, ['Лучший', 'Случайный']);
    swift();
    const names = TRANSPORT.order(forShape), paths = figures(ctx, n), grains = figures(ctx, n), tone = Float32Array.from({ length: n }, () => 0.78 + forLook() * 0.44), late = Float32Array.from({ length: n }, () => forLook());
    let shape = 0, now, next, hue = new Float32Array(n), old = new Float32Array(n), delay = new Float32Array(n), at = 0, hurry = 0, waits = false, zoom = 1;

    // Фигура на экране: площадь у всех одинаковая, плотные чередуют сторону, чтобы песку было куда лететь
    function place() {
      const k = shape++, name = names[k % names.length], wide = TRANSPORT.SHAPES[name].wide, { xy, gap, area } = TRANSPORT.points(forShape, name, n);
      const z = Math.min(Math.sqrt(AREA / area), wide ? asp * 0.46 / 1.8 : Math.min(0.43, asp * 0.46)), way = k % 2 ? 1 : -1, free = [Math.max(0, asp / 2 - z - 0.06), Math.max(0, 0.44 - z)], mx = wide ? 0 : way * Math.min(0.34, free[0]), my = asp < 1 ? way * Math.min(0.2, free[1]) : 0;
      return { xy: xy.map((v, i) => v * z + (i & 1 ? my : mx)), size: gap * z * 0.6, mid: [mx, my], z };
    }
    function plan(a, b) { a.job = TRANSPORT.auction(a.xy, b.xy); a.goal = b; if (kind) { a.to = Int32Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(forMess() * (i + 1)); [a.to[i], a.to[j]] = [a.to[j], a.to[i]]; } } }
    const think = () => { if (!next.job.done) next.job.work(BIDS); };

    // Пора к следующей фигуре. Цвет прилетает вместе с песчинкой, а на новом месте плавно меняется
    function begin() {
      const was = now; now = next; next = now.goal; if (!now.to) now.to = now.job.to; plan(next, place());
      if (was) { const h = hue.slice(); for (let i = 0; i < n; i++) old[was.to[i]] = h[i]; }
      const A = now.xy, B = next.xy, { mid, z } = now; let dx = 0, dy = 0, best = 0, mess = 0;
      for (let i = 0; i < n; i++) { const j = now.to[i], q = now.job.to[i]; dx += B[j * 2] - A[i * 2]; dy += B[j * 2 + 1] - A[i * 2 + 1]; best += (B[q * 2] - A[i * 2]) ** 2 + (B[q * 2 + 1] - A[i * 2 + 1]) ** 2; }
      const l = Math.hypot(dx, dy) + n * 0.02; dx /= l; dy /= l; let walk = 0, ax = 0, ay = 0, bx = 0, by = 0, aa = 0, bb = 0;
      for (let i = 0; i < n; i++) {
        const x = A[i * 2], y = A[i * 2 + 1], u = B[i * 2], v = B[i * 2 + 1], j = now.to[i], turn = Math.atan2(y - mid[1], x - mid[0]) / 6.283185307;
        hue[i] = 0.05 + 0.55 * Math.abs(turn * 2) + 0.2 * Math.hypot(x - mid[0], y - mid[1]) / z; // без шва: цвет симметричен
        if (!was) old[i] = hue[i];
        delay[i] = Math.min(1, Math.max(0, 0.5 - ((x - mid[0]) * dx + (y - mid[1]) * dy) / z * 0.45 + (late[i] - 0.5) * 0.08)); // передние трогаются первыми
        walk += Math.hypot(B[j * 2] - x, B[j * 2 + 1] - y); ax += x / n; ay += y / n; bx += u / n; by += v / n; aa += (x * x + y * y) / n; bb += (u * u + v * v) / n;
      }
      mess = aa + bb - 2 * (ax * bx + ay * by); // средний случайный план, посчитанный точно
      now.walk = walk / n; now.times = mess / (best / n); now.sure = n * now.job.eps / Math.max(1e-9, best - n * now.job.eps); at = 0; hurry = 0;
    }
    next = place(); plan(next, place());
    let ready = false; const start = () => { if (!ready && next.job.done) { begin(); ready = true; } };
    return {
      warm: [160, () => { for (let i = 0; i < 8 && !next.job.done; i++) think(); }],
      fit(a) { zoom = Math.min(1, a / asp); }, // окно стало уже — всё мельче: план от масштаба не зависит
      tap() { hurry = at < FLY ? 1 : 2; }, // на паузе — сразу взлёт, в полёте — долететь быстрее
      step() {
        if (!ready) { think(); start(); return; }
        think(); waits = false;
        const v = swift() / LONG; if (hurry === 1 && at < FLY) at = Math.min(FLY, at + v * 7); else at += hurry === 2 ? v * 2.5 : v;
        if (at >= 1) { if (next.job.done) begin(); else { at = 1; waits = true; } }
      },
      draw(out) {
        ctx.run('back', out.color, { uSeed: s.seed }); start(); if (!ready) return;
        const A = now.xy, B = next.xy, t = (at - FLY) / (LAND - FLY), mix = ease(at / 0.16), show = ease((at - 0.1) / 0.2), size = (now.size + (next.size - now.size) * ease(t)) * zoom, pix = 0.0009, thin = 0.2 * Math.sqrt(2500 / n); let k = 0;
        for (let i = 0; i < n; i++) {
          const j = now.to[i], x = A[i * 2] * zoom, y = A[i * 2 + 1] * zoom, dx = B[j * 2] * zoom - x, dy = B[j * 2 + 1] * zoom - y, go = ease((t - delay[i] * 0.22) / 0.74), back = ease((t - 0.035 - delay[i] * 0.22) / 0.74), h = old[i] + (hue[i] - old[i]) * mix, px = x + dx * go, py = y + dy * go;
          grains.put(i, x + dx * back, y + dy * back, size, h, px, py, size, tone[i]);
          if (show > 0 && go < 0.999) { const e = go + (1 - go) * show; paths.put(k++, px, py, pix, h, x + dx * e, y + dy * e, pix, thin * (1 - go * 0.6)); }
        }
        if (k) ctx.run('path', out.color, {}, { uState: paths.send() }, { blend: 'over', tris: k * 6 });
        ctx.run('grain', out.color, {}, { uState: grains.send() }, { blend: 'over', tris: n * 6 });
      },
      facts: () => {
        if (!ready) return ['Считается первый план'];
        const num = (v, d) => v.toLocaleString('ru', { minimumFractionDigits: d, maximumFractionDigits: d });
        return [`Песчинок: ${num(n, 0)}, план ${kind ? 'случайный' : 'лучший'}`, `В среднем песчинка пролетает ${num(now.walk * 100, 0)} % высоты экрана`, `Случайный план дороже лучшего в ${num(now.times, 1)} раза`, `План точен: лучше найти можно не больше чем на ${num(Math.ceil(now.sure * 1e4) / 100, 2)} %`, ...(waits ? ['Следующий план ещё считается'] : [])];
      },
    };
  });
})();
