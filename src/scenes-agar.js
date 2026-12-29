// «Агарио нейросетей»: клетками управляет маленькая сеть, она же учится прямо во время показа.
// Правила игры и обучение — в agar-game.js, веса уровней 2–4 — в agar-data.js, их обучает tools/agar/train.mjs.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, figures, push } = KIT, { MEALS, CROWD, radius } = AGAR;
  const LEVELS = ['с нуля', 'немного умная', 'уже неплоха', 'отлично играет'], RATES = [0.05, 0.02, 0.015, 0.01]; // чем лучше сеть, тем осторожнее её менять: грубый шаг портит выученное
  const EVERY = 3, LESSONS = 8; // такт игры — раз в 3 шага сцены; тактов невидимой школы на каждый шаг
  const PLAYERS = 90, PARTS = 8, GHOSTS = 64, ru = (n) => Math.round(n).toLocaleString('ru');

  push({ id: 'agar', name: 'Агарио нейросетей', group: 'learn', duration: 75 }, {
    back: [FRAG + NOISE + `void main(){ vec2 u = UV, g = abs(fract(u*18.) - .5); float pix = 18./uRes.y, line = smoothstep(.5 - 1.6*pix, .5, max(g.x, g.y)), n = fbm(u*2.2 + uSeed, uTime*.02, 4);
      outColor = vec4(palette(uPhase + .05 + .1*n)*(.045 + .045*n) + bright(uPhase + .15)*.055*line, 1.); }`],
    food: sprites('float r = length(u); vec3 c = bright(uPhase + vB.x); float m = smoothstep(.62 + pix, .62 - pix, r); c *= 1. + vB.z*(.6*smoothstep(.45, 0., r) - .35*smoothstep(.3, .5, r)); m = max(m, vB.z*.45*smoothstep(.07, .02, abs(r - .84 - .04*sin(uTime*3.)))); outColor = vec4(c*(m*.75 + .3*uBass*smoothstep(1., .3, r)), m);', 'size *= 1. + .12*sin(uTime*2. + vB.y*40.);'),
    // vB: цвет, сытость в сотых и дробный номер для ряби, рывок (0–1), угол движения. Светлая дуга ободка — сколько осталось сытости
    cell: sprites(`float full = floor(vB.y)/100., own = fract(vB.y), a = atan(u.y, u.x), r = length(u), edge = .93 + .012*sin(a*7. + uTime*2.3 + own*9.) + .01*sin(a*11. - uTime*1.7 + own*5.) + .05*vB.z*cos(2.*(a - vB.w));
      float m = smoothstep(edge + pix, edge - pix, r), rim = smoothstep(edge - .17, edge - .06, r); vec3 c = bright(uPhase + vB.x); float need = smoothstep(.35, .05, full); c = mix(c, vec3(dot(c, vec3(.3, .6, .1))), .75*need)*(1. - .35*need*(.5 + .5*sin(uTime*9.)));
      float past = fract(.25 - a/6.2831853), arc = smoothstep(-.01, .01, full - past)*smoothstep(0., .01, past + step(.99, full)); vec3 body = c*(.34 + .16*r*r + .1*noise(vec3(u*2.5 + own*7., uTime*.25))) + .1*smoothstep(.75, 0., length(u - vec2(-.3, .38)));
      vec2 k = u - .16*vec2(cos(vB.w), sin(vB.w)); body = mix(body, c*.16, .55*smoothstep(.34, .24, length(k))); body = mix(body, c*mix(.22, .95, arc), rim); outColor = vec4(body*m, m);`),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, level = Math.min(3, Math.max(0, Math.round(s.knob('level', 1 + Math.floor(s.rand() * 4))) - 1));
    // Отдельные ряды случайных чисел: включили обучение или нет, начало арены то же
    const own = () => AGAR.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forArena = own(), forSchool = own();
    let mind = level ? Float64Array.from(AGAR_LEVELS[level - 1]) : AGAR.newborn(forNet), step = 0;
    const players = Math.min(PLAYERS, Math.max(12, Math.round(asp * CROWD))), meals = Math.round(asp * MEALS);
    const hunger = {}, starve = () => { hunger.time = s.knob('time', AGAR.HUNGER.time); hunger.share = s.knob('share', AGAR.HUNGER.share); }; starve(); // один объект на арену и школу: сеть учится при том голоде, который выбран
    const A = AGAR.arena({ asp, rand: forArena, players, meals, brain: () => mind, hunger }), hue = A.players.map(() => forNet());
    const lessons = AGAR.school({ w: mind, rand: forSchool, rate: RATES[level], hunger }), spots = figures(ctx, meals + AGAR.TREATS), bodies = figures(ctx, players * PARTS + GHOSTS);
    const learns = () => s.knob('learn', 1) > 0.5;
    learns(); // сразу сообщаем «Параметрам» обычное значение, иначе до первого шага там стояло бы «остановлено»
    let gifts = 0;
    return {
      // Нажали на поле: бросаем большую еду. Цвет берём не из ряда арены, чтобы он не сбивался
      tap(x, y) { A.treat(x, y, ++gifts * 0.618 % 1); },
      warm: [300, () => A.step()],
      step() {
        starve();
        if (++step % EVERY === 0) A.step();
        if (learns()) for (let i = 0; i < LESSONS; i++) if (lessons.work()) mind = Float64Array.from(lessons.w); // новое поколение сразу получают все клетки
      },
      draw(out) {
        const part = (step % EVERY) / EVERY, now = A.tick + part;
        ctx.run('back', out.color, { uSeed: s.seed });
        A.food.forEach((f, i) => spots.put(i, f.x, f.y, 0, (f.m > 1 ? 0.0185 : 0.0075) * Math.min(1, (f.m > 1 ? 0.45 : 0.05) + (now - f.born) / 12), f.hue, f.hue * 7 % 1, f.m > 1 ? 1 : 0, 0));
        ctx.run('food', out.color, {}, { uState: spots.send() }, { blend: 'over', tris: A.food.length * 6 });
        const list = []; for (const p of A.players) for (const b of p.parts) list.push([b, p]);
        list.sort((a, b) => a[0].m - b[0].m); // крупные рисуем поверх: проглоченный исчезает под ними
        // Погибшие от голода тают внизу, под живыми
        const ghosts = A.lost.slice(-GHOSTS); let n = 0;
        for (const g of ghosts) bodies.put(n++, g.x, g.y, 0, radius(g.m) / 0.93 * Math.max(0, 1 - (now - g.tick) / 20), hue[g.id], hue[g.id] * 13 % 1, 0, 0);
        list.forEach(([b, p]) => {
          const size = radius(b.m) / 0.93, seen = b.seen = b.seen === undefined ? size * 0.3 : b.seen + (size - b.seen) * 0.12; // рост показываем плавно
          bodies.put(n++, b.px + (b.x - b.px) * part, b.py + (b.y - b.py) * part, 0, seen, hue[p.id], Math.round(b.full * 100) + hue[p.id] * 13 % 1, Math.min(1, Math.hypot(b.vx, b.vy) * 1.5), Math.atan2(p.dy, p.dx));
        });
        ctx.run('cell', out.color, {}, { uState: bodies.send() }, { blend: 'over', tris: n * 6 });
      },
      facts: () => {
        const mass = A.players.map((p) => p.mass);
        return [`Сеть: ${LEVELS[level]}, ${learns() ? 'учится' : 'обучение остановлено'}, поколение ${ru(lessons.age)}`, `Игроков ${players}, съедено ${ru(A.eaten)}, бросков за добычей ${ru(A.hunts)}, погибло от голода ${ru(A.starved)}`, `Большой еды: на поле ${A.food.length - meals}, съедено ${ru(A.treats)}`, `Масса: средняя ${ru(mass.reduce((a, b) => a + b) / players)}, у лидера ${ru(Math.max(...mass))}`];
      },
    };
  });
})();
