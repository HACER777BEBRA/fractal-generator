// «Блеф в покере»: сотни пар учатся играть в покер на трёх картах, и блеф появляется сам.
// Правила и обучение — в poker-solver.js. Точка на плоскости — привычки одной пары: вправо чаще блефуют
// с единицей, вверх чаще проверяют блеф двойкой. Светлый отрезок — ответ теории. Между плоскостями играет белая пара.
(function () {
  'use strict';
  const { FRAG, sprites, strokes, figures, push } = KIT, { PLANES, HABITS } = POKER;
  // Цвет игрока: 0 — первый, 1 — второй. Цвета раздвигаются, а сине-жёлтая и почти одинаковая пары заменяются, как в «Полковнике Блотто»
  const COLORS = `vec3 pure(vec3 c){ c = max(c - .7*min(c.r, min(c.g, c.b)), .04); return c/max(c.r, max(c.g, c.b)); }
float gold(vec3 c){ return smoothstep(0., .15, min(c.r, c.g) - c.b); } float blue(vec3 c){ return smoothstep(0., .12, c.b - max(c.r, c.g)); }
vec3 side(float k){ vec3 a = bright(uPhase + .1), b = bright(uPhase + .58), d = b - a; d *= .9/max(length(d), .1); a = pure(a - d); b = pure(b + d);
  float same = smoothstep(.95, .55, length(a - b)); a = mix(a, vec3(.08, 1., .6), same); b = mix(b, vec3(1., .07, .2), same);
  vec3 c = k < .5 ? a : b, o = k < .5 ? b : a; return mix(c, vec3(1., .07, .2), gold(c)*blue(o)); }
`;
  const LEARN = 3200, MIX = 150, TAIL = 9, GAP = 5, PATH = 560; // шагов учёбы и смены привычек; точек в хвосте и шагов между ними; точек в следе белой пары, по одной в три шага
  const TURN = 46, DEAL = 34, SHOW = 34, PAY = 40, REST = 22;    // шагов на ход, раздачу, сравнение карт, выплату и паузу
  const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

  push({ id: 'kuhn-poker', name: 'Блеф в покере', group: 'chance', duration: 60, glow: 0.45 }, {
    // Сукно посередине и две плоскости. uA, uB — их середины, uHalf — половина стороны
    back: [FRAG + COLORS + `uniform vec2 uA, uB, uPot, uFelt; uniform float uHalf; float box(vec2 p, float r){ vec2 d = abs(p) - r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
      void main(){ vec2 u = UV; float px = 1./uRes.y; vec3 c = palette(uPhase + .05)*.018*(1.2 - dot(u, u)); float f = length((u - uPot)/uFelt); c += palette(uPhase + .3)*.07*exp(-f*f*1.6);
        for (int k = 0; k < 2; k++) { vec2 p = u - (k < 1 ? uA : uB); float d = box(p, uHalf); vec2 q = p/uHalf*.5 + .5;
          if (d < 0.) { c = mix(palette(uPhase + .05)*.02, palette(uPhase + .3)*.055, .25 + .75*q.y*q.x); c += (side(k < 1 ? 0. : 1.)*q.x*q.x + side(k < 1 ? 1. : 0.)*q.y*q.y)*.016; vec2 g = abs(fract(q*6. + .5) - .5)*uHalf/3.; c += bright(uPhase + .3)*.018*smoothstep(px, 0., min(g.x, g.y)); }
          c += bright(uPhase + .3)*.13*smoothstep(1.3*px, .3*px, abs(d)); }
        outColor = vec4(c, 1.); }`],
    // Линии без круглых концов: на стыках они складывались бы в яркие бусины. Конец хранит яркость. vB.w ниже 1 — цвет палитры, 2 и 3 — игроки, 4 — белая
    ink: strokes('vec3 c = vB.w > 3.5 ? vec3(1.) : vB.w > 1.5 ? side(vB.w - 2.) : bright(uPhase + vB.w); float joint = clamp(vAt.x/pix + .5, 0., 1.)*clamp((vLen - vAt.x)/pix + .5, 0., 1.); outColor = vec4(c*vA.w*cover*joint, 0.);').map((x, i) => (i ? x : x.replace('void main', COLORS + 'void main'))),
    dot: sprites('float r = length(u), m = smoothstep(.5 + pix, .5 - pix, r); float ring = vB.y*smoothstep(.09 + pix, .02, abs(r - .5 - .45*(1. - vB.y))); vec3 c = vB.x > .5 ? vec3(1.) : bright(uPhase + vB.w); outColor = vec4(c*(m*vB.z + ring), m*vB.x);'),
    // Карта: точки вместо числа. vB: игрок, сколько точек, яркость, свечение блефа
    card: sprites(`vec2 q = abs(u) - vec2(.4, .6); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .07, m = smoothstep(pix, -pix, d), n = vB.y; vec3 c = side(vB.x), body = mix(vec3(.6, .59, .57), c, .06)*(.86 + .14*u.y);
      body = mix(body, c*.55, smoothstep(.05 + pix, .05 - pix, abs(d + .09) + .032)*.9);
      float dots = 1e3; if (n != 2.) dots = length(u); if (n > 1.5) dots = min(dots, min(length(u - vec2(-.2, .3)), length(u - vec2(.2, -.3)))); body = mix(body, c*.45, smoothstep(.125 + pix, .125 - pix, dots));
      float halo = vB.w*exp(-max(d, 0.)*9.)*smoothstep(1., .7, max(abs(u.x), abs(u.y))); outColor = vec4(body*m*vB.z + c*halo*(1. - m)*1.1, m*min(1., vB.z*1.5));`, '', COLORS),
    chip: sprites(`float r = length(u), a = atan(u.y, u.x), m = smoothstep(.92 + pix, .92 - pix, r); vec3 c = side(vB.x); float edge = smoothstep(.62 - pix, .62 + pix, r), notch = smoothstep(-.1, .1, cos(a*6.) - .35);
      vec3 col = mix(c*.55, mix(c*.8, vec3(.85), notch), edge)*(.8 + .2*u.y) + c*.35*smoothstep(.09, .02, abs(r - .42)); outColor = vec4(col*m, m)*vB.z;`, '', COLORS),
  }, (ctx, s) => {
    const own = () => POKER.random(Math.floor(s.rand() * 2 ** 32)), forSwarm = own(), forCards = own(), forHue = own();
    const n = Math.round(s.knob('pairs', 260)), rate = () => s.knob('rate', 1), swift = () => s.knob('swift', 1); rate(); swift();
    const S = POKER.school(n, forSwarm), P = S.p;
    let asp, tall, half, mark, mid, pot, big, away, unit, seat, into;
    // Плоскости по бокам от стола, на узком экране — над ним и под ним. Окно изменилось — раскладываем заново
    function fit(a) {
      asp = a; tall = asp < 1.15; half = tall ? Math.min(0.145, asp * 0.36) : Math.min(0.29, (asp - 0.5) / 4 - 0.035); mark = half * 0.26;
      const off = tall ? 0.5 - half - 0.055 : Math.min(asp / 2 - half - 0.08, half + 0.5);
      mid = tall ? [[mark * 0.55, off], [mark * 0.55, -off + mark * 0.7]] : [[-off + mark * 0.35, 0.03], [off + mark * 0.35, 0.03]]; pot = tall ? [0, (mid[0][1] + mid[1][1] - mark * 0.6) / 2] : [mark * 0.35, 0.03];
      big = tall ? Math.min(0.1, asp * 0.19) : Math.min(0.125, (asp - 4 * half - 0.12) * 0.42); away = tall ? Math.min(asp * 0.3, 0.24) : 0.235; unit = big * 0.2;
      seat = tall ? [[-away, pot[1]], [away, pot[1]]] : [[pot[0], pot[1] + away], [pot[0], pot[1] - away]]; into = seat.map(([x, y]) => [Math.sign(pot[0] - x) * (tall ? 1 : 0), tall ? 0 : Math.sign(pot[1] - y)]);
    }
    fit(ctx.w / ctx.h);
    const hue = Float32Array.from({ length: n }, () => 0.12 + forHue() * 0.5), trail = new Float32Array(n * 4 * TAIL), path = [], pulse = [0, 0];
    const ink = figures(ctx, n * 2 * TAIL + PATH * 2 + 64), dots = figures(ctx, n * 2 + 8), cards = figures(ctx, 6), chips = figures(ctx, 8);
    let tick = 0, age = 0, head = 0, G = null, at = 0, hands = 0, bluffs = 0;
    const X = (k, v) => mid[k][0] + (v * 2 - 1) * half, Y = (k, v) => mid[k][1] + (v * 2 - 1) * half;
    function note(all) { // запомнить, где сейчас каждая пара
      for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) for (let j = all ? 0 : head; j < (all ? TAIL : head + 1); j++) { const w = (i * TAIL + j) * 4 + k * 2; trail[w] = P[i * HABITS + PLANES[k][0]]; trail[w + 1] = P[i * HABITS + PLANES[k][1]]; }
    }
    function deal() {
      G = POKER.hand(P, 0, forCards); at = 0; G.said = 0;
      let t = DEAL; for (const m of G.moves) { m.t = t; m.bluff = m.kind === 'bet' && G.cards[m.who] === 0; t += TURN; } G.show = t; G.pay = t + (G.open ? SHOW : 6); G.end = G.pay + PAY + REST;
    }
    note(true); deal();
    return {
      fit,
      tap() { S.forget(); age = LEARN; path.length = 0; },
      step() {
        tick++; age++;
        if (age === LEARN) { S.forget(); path.length = 0; }
        if (age < LEARN) S.lesson(POKER.SET.rate * rate()); else { S.drift((age - LEARN) / MIX); if (age >= LEARN + MIX) age = 0; }
        if (tick % GAP === 0) { head = (head + 1) % TAIL; note(); }
        if (tick % 3 === 0 && age < LEARN) { path.push([P[0], P[10], P[6], P[4]]); if (path.length > PATH) path.shift(); }
        at += swift(); pulse[0] *= 0.955; pulse[1] *= 0.955;
        while (G.said < G.moves.length && at >= G.moves[G.said].t) { const m = G.moves[G.said++]; for (const k of [0, 1]) if (PLANES[k].includes(m.habit)) pulse[k] = 1; if (m.bluff) bluffs++; }
        if (at >= G.end) { hands++; deal(); }
      },
      draw(out) {
        ctx.run('back', out.color, { uA: mid[0], uB: mid[1], uPot: pot, uFelt: tall ? [asp * 0.55, 0.17] : [0.24, 0.5], uHalf: half });
        let k = 0; const seg = (x, y, u, v, r, light, tint, r2 = r) => { if (k < ink.max) ink.put(k++, x, y, r, light, u, v, r2, tint); };
        // Равновесие: там никого уже не обыграть
        for (const [r, light] of [[0.008, 0.1], [0.0022, 0.75]]) { seg(X(0, 0), Y(0, 1 / 3), X(0, 1 / 3), Y(0, 1 / 3), r, light, 0.3); seg(X(1, 1 / 3), Y(1, 1 / 3), X(1, 1 / 3), Y(1, 2 / 3), r, light, 0.3); }
        // Рой: у каждой пары хвост, к концу он тоньше и темнее
        const thin = Math.min(1.25, Math.sqrt(260 / n)), size = half / 0.29;
        for (let i = 1; i < n; i++) for (let p = 0; p < 2; p++) {
          let x = X(p, P[i * HABITS + PLANES[p][0]]), y = Y(p, P[i * HABITS + PLANES[p][1]]);
          for (let j = 0; j < TAIL - 1; j++) { const w = (i * TAIL + (head - j + TAIL) % TAIL) * 4 + p * 2, u = X(p, trail[w]), v = Y(p, trail[w + 1]), f = 1 - j / (TAIL - 1); if (Math.abs(u - x) + Math.abs(v - y) > 2e-4) seg(x, y, u, v, 0.0013 * thin * (0.4 + 0.6 * f), 0.5 * thin * f * f, hue[i]); x = u; y = v; }
        }
        for (let j = 1; j < path.length; j++) for (let p = 0; p < 2; p++) { const a = path[j - 1], b = path[j], f = j / path.length; seg(X(p, a[p * 2]), Y(p, a[p * 2 + 1]), X(p, b[p * 2]), Y(p, b[p * 2 + 1]), 0.0014, 0.1 + 0.6 * f * f, 4); }
        // Чей это блеф и чей ответ: к картам у осей ведут клинья, которые растут в сторону «чаще»
        const wedge = (a, b, c, d, tint) => { for (let i = 0; i < 12; i++) { const f = i / 12, g = (i + 1) / 12; seg(a + (c - a) * f, b + (d - b) * f, a + (c - a) * g, b + (d - b) * g, 0.0006 + 0.003 * g * size, 0.12 + 0.4 * g, tint); } };
        for (let p = 0; p < 2; p++) { const lo = mid[p][1] - half - mark * 0.42, le = mid[p][0] - half - mark * 0.42; wedge(mid[p][0] - half, lo, mid[p][0] + half - mark * 0.75, lo, 2 + p); wedge(le, mid[p][1] - half, le, mid[p][1] + half - mark * 1.05, 3 - p); }
        ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'add', tris: k * 6 });

        let m = 0; for (let i = 1; i < n; i++) for (let p = 0; p < 2; p++) dots.put(m++, X(p, P[i * HABITS + PLANES[p][0]]), Y(p, P[i * HABITS + PLANES[p][1]]), 0, 0.0056 * thin * Math.sqrt(size), 0, 0, 0.75, hue[i]);
        for (let p = 0; p < 2; p++) { const x = X(p, P[PLANES[p][0]]), y = Y(p, P[PLANES[p][1]]); dots.put(m++, x, y, 0, 0.013 * Math.sqrt(size), 1, 0, 1, 0); if (pulse[p] > 0.02) dots.put(m++, x, y, 0, 0.055 * size * (1.2 - pulse[p]), 0, pulse[p], 0, 0.3); }
        ctx.run('dot', out.color, {}, { uState: dots.send() }, { blend: 'over', tris: m * 6 });

        // Стол
        const gone = ease((at - G.end + REST) / REST), come = ease(at / DEAL), done = G.moves.slice(0, G.said), pay = ease((at - G.pay) / PAY); let c = 0, h = 0;
        for (const i of [0, 1]) {
          let push = 0, dim = 0, glow = 0, bump = 0;
          for (const v of done) if (v.who === i) { const t = (at - v.t) / TURN; bump = v.kind === 'fold' ? 0 : Math.sin(Math.PI * Math.min(1, t * 1.8)) * (v.kind === 'check' ? 0.35 : 1); if (v.kind === 'fold') dim = ease(t * 1.6); if (v.bluff) glow = ease(t * 3); }
          if (G.open) { const t = ease((at - G.show) / SHOW); if (G.win === i) push = t; else dim = t; glow *= 1 - t * 0.7; }
          glow *= 0.8 + 0.2 * Math.sin(tick * 0.13);
          const far = (1 - come) * 0.12 + dim * 0.02 - bump * 0.025 - push * 0.012, turn = (i ? -1 : 1) * (0.05 + (1 - come) * 0.5 + dim * 0.12);
          cards.put(c++, seat[i][0] - into[i][0] * far, seat[i][1] - into[i][1] * far, turn, big * (1 + 0.07 * push) / 0.67 * 0.62, i, G.cards[i] + 1, (1 - 0.68 * dim) * come * (1 - gone), glow * (1 - gone));
          // Фишки: одна сразу, вторая со ставкой или ответом, и первая сдвигается, уступая ей место. Потом весь банк едет к победителю
          const paid = done.find((v) => v.who === i && (v.kind === 'bet' || v.kind === 'call'));
          const more = paid ? ease((at - paid.t) / (TURN * 0.7)) : 0; for (let j = 0; j < 2; j++) {
            const go = j ? more : ease((at - DEAL * 0.35) / (DEAL * 0.65)); if (go <= 0) continue;
            const from = [seat[i][0] + into[i][0] * big * 0.5, seat[i][1] + into[i][1] * big * 0.5], side = (j - 0.5) * unit * 2.3 * more, to = tall ? [pot[0] - into[i][0] * unit * 1.2, pot[1] + side] : [pot[0] + side, pot[1] - into[i][1] * unit * 1.2], W = seat[G.win], home = [W[0] + into[G.win][0] * big * 0.78 + (tall ? 0 : side * 0.7), W[1] + into[G.win][1] * big * 0.78 + (tall ? side * 0.7 : 0)];
            const x = from[0] + (to[0] - from[0]) * go, y = from[1] + (to[1] - from[1]) * go; chips.put(h++, x + (home[0] - x) * pay, y + (home[1] - y) * pay, go * 2 + pay * 3, unit * (1 + 0.35 * Math.sin(Math.PI * go)), i, 0, Math.min(1, go * 4) * (1 - gone), 0);
          }
        }
        ctx.run('chip', out.color, {}, { uState: chips.send() }, { blend: 'over', tris: h * 6 });
        for (let p = 0; p < 2; p++) { cards.put(c++, mid[p][0] + half - mark * 0.25, mid[p][1] - half - mark * 0.42, 0, mark * 0.52, p, 1, 0.85, 0.75); cards.put(c++, mid[p][0] - half - mark * 0.42, mid[p][1] + half - mark * 0.4, 0, mark * 0.52, 1 - p, 2, 0.85, 0); }
        ctx.run('card', out.color, {}, { uState: cards.send() }, { blend: 'over', tris: c * 6 });
      },
      facts: () => {
        const pc = (v) => `${Math.round(v * 100)} %`, num = (v, d) => v.toFixed(d).replace('.', ',').replace('-', '−');
        return [`Блеф с единицей: первый ${pc(P[0])} (по теории от 0 до 33 %), второй ${pc(P[6])} (33 %)`, `Ответ на ставку с двойкой: первый ${pc(P[4])} (от 33 до 67 %), второй ${pc(P[10])} (33 %)`,
          `Первый получает за раздачу ${num(POKER.value(P), 3)} фишки, по теории −1/18, то есть −0,056`, `Лучшие ответы соперников отняли бы у пары ${num(POKER.exploit(P), 3)} фишки за раздачу`, `Раздач: ${hands.toLocaleString('ru')}, из них с блефом: ${bluffs.toLocaleString('ru')}`];
      },
    };
  });
})();
