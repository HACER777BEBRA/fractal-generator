// «Прятки нейросетей»: две команды учатся друг против друга, свет фонариков и тени показывают, кто кого видит.
// Правила и обучение — в hide-game.js, веса уровней 2–4 — в hide-data.js, их обучает tools/hide/train.mjs.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, figures, push } = KIT, { ROWS, BODY, RULES, FOG, GEAR, HIDER } = HIDE;
  const LEVELS = ['с нуля', 'немного умные', 'уже неплохи', 'отлично играют'], RATES = [0.05, 0.02, 0.015, 0.01]; // чем лучше сеть, тем осторожнее её менять
  const EVERY = 3, LESSONS = 6, LAMPS = 24, ROUND = 32, ru = (n) => Math.round(n).toLocaleString('ru'); // такт игры — раз в 3 шага сцены; тактов школы на шаг; сколько лучей рисуем; сколько шестерён и облаков дыма вместе
  const HIDE_HUE = 0.12, SEEK_HUE = 0.55;

  // Стены лежат в маленькой текстуре: клетка — тексель. march идёт по клеткам к точке и говорит, дошёл ли свет
  const ROOM = `uniform sampler2D uWalls; uniform float uAsp;
    vec2 grid(vec2 p){ vec2 n = vec2(textureSize(uWalls, 0)); return (p/vec2(uAsp, 1.) + .5)*n; }
    float solid(ivec2 c){ ivec2 n = textureSize(uWalls, 0); return any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, n)) ? 1. : texelFetch(uWalls, c, 0).r; }
    float march(vec2 a, vec2 b){ vec2 d = b - a; ivec2 c = ivec2(floor(a)), e = ivec2(floor(b)), s = ivec2(sign(d)); vec2 w = 1./max(abs(d), 1e-6), t = (vec2(c) + max(sign(d), 0.) - a)*sign(d)*w; t = mix(vec2(9.), max(t, 0.), step(1e-6, abs(d)));
      for (int i = 0; i < 40; i++) { if (c == e) return 1.; if (min(t.x, t.y) > 1.) return 1.; if (t.x < t.y) { c.x += s.x; t.x += w.x; } else { c.y += s.y; t.y += w.y; } if (c != e && solid(c) > .5) return 0.; } return 0.; }`;

  push({ id: 'hide', name: 'Прятки нейросетей', group: 'learn', duration: 80, pen: 'ставьте и убирайте стены' }, {
    // Свет считаем в половинном размере: края теней от этого только мягче. Пять точек лампы дают полутень
    light: [FRAG + ROOM + `uniform sampler2D uLamps; uniform sampler2D uRound; uniform float uCount, uRange, uAngle, uGears, uFogs;
      float chord(vec2 a, vec2 b, vec2 c, float r){ vec2 d = b - a; float l = max(length(d), 1e-5); d /= l; vec2 o = c - a; float m = dot(o, d), q = r*r - dot(o, o) + m*m; if (q <= 0.) return 0.; q = sqrt(q); return max(0., min(l, m + q) - max(0., m - q)); }
      void main(){ vec2 p = UV, g = grid(p); float sum = 0., grain = fract(52.98*fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584)))) - .5; // лёгкое зерно вместо полос в полутени
      for (int i = 0; i < int(uCount); i++) { vec4 l = texelFetch(uLamps, ivec2(i, 0), 0); vec2 d = p - l.xy; float r = length(d); if (r > uRange*1.05 || l.w <= 0.) continue;
        float a = abs(atan(sin(atan(d.y, d.x) - l.z), cos(atan(d.y, d.x) - l.z))), cone = max(smoothstep(uAngle + .04, uAngle - .05, a), smoothstep(.06, .01, r)*.45); if (cone <= 0.) continue;
        vec2 side = vec2(-d.y, d.x)/max(r, 1e-4)*.003; float v = 0.; for (int k = -2; k < 3; k++) { vec2 from = l.xy + side*(float(k) + grain); float way = march(solid(ivec2(floor(grid(from)))) > .5 ? grid(l.xy) : grid(from), g);
          for (int j = 0; j < int(uGears) && way > 0.; j++) { vec4 o = texelFetch(uRound, ivec2(j, 0), 0); way *= smoothstep(.012, .002, chord(from, p, o.xy, o.z)); } v += way/5.; }
        for (int j = int(uGears); j < int(uGears + uFogs) && v > 0.; j++) { vec4 o = texelFetch(uRound, ivec2(j, 0), 0); v *= exp(-chord(l.xy, p, o.xy, o.z)*38.); }
        sum += v*cone*l.w*(1. - smoothstep(uRange*.75, uRange*1.05, r))*(.16 + .84*exp(-r*5.)); }
      outColor = vec4(sum, 0., 0., 1.); }`],
    floor: [FRAG + NOISE + ROOM + `uniform sampler2D uLight; void main(){ vec2 p = UV, g = grid(p), f = fract(g) - .5; ivec2 c = ivec2(floor(g)); float pix = float(textureSize(uWalls, 0).y)/uRes.y, lit = texture(uLight, gl_FragCoord.xy/uRes).r; lit = lit/(1. + .35*lit);
      float n = fbm(p*3. + uSeed, uTime*.02, 3), tile = smoothstep(.5 - 1.5*pix, .5, max(abs(f.x), abs(f.y))); vec3 lamp = bright(uPhase + ${SEEK_HUE});
      vec3 col = palette(uPhase + .05 + .06*n)*(.045 + .02*n) + lamp*.01*tile; col += mix(lamp, vec3(1., .95, .85), .22)*lit*(.4 + .16*n - .06*tile)*(1. + .3*uBass);
      for (int k = 0; k < 2; k++) { vec2 q = p*(26. + 14.*float(k)) + vec2(uTime*.35, uTime*(.5 - .8*float(k))), i = floor(q); vec3 h = hash3(vec3(i, float(k) + 3.)); vec2 at = .5 + .32*sin(uTime*(.6 + h.xy) + h.yz*6.3); col += mix(lamp, vec3(1.), .5)*min(lit, 1.2)*.75*step(.45, h.z)*smoothstep(.09, .02, length(q - i - at))*(.6 + .4*sin(uTime*2. + h.x*40.)); }
      if (solid(c) > .5) { // стена: светлая кромка только там, где рядом пусто; сильнее всего — со стороны фонарика
        float edge = 0., glow = 0.; vec2 texel = .75/vec2(textureSize(uWalls, 0));
        for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k == 0 ? 1 : k == 1 ? -1 : 0, k == 2 ? 1 : k == 3 ? -1 : 0); if (solid(c + o) > .5) continue; float d = .5 - dot(f, vec2(o)), e = smoothstep(.16, .03, d); edge = max(edge, e); glow += e*texture(uLight, gl_FragCoord.xy/uRes + vec2(o)*texel*(d + .15)).r; }
        col = bright(uPhase + .22 + .05*n)*(.1 + .03*n + .13*edge) + lamp*min(glow, 1.6)*.55; }
      if (abs(p.x) > uAsp*.5) col *= .3; outColor = vec4(col, 1.); }`],
    // vB: команда, сколько в луче (0–1), вспышка поимки, спит ли. Прячущийся круглый, искатель заострён вперёд
    body: sprites(`float seek = vB.x, r = length(u), a = atan(u.y, u.x), edge = .52 + seek*.13*pow(max(cos(a), 0.), 6.) + .015*sin(a*5. + uTime*5.); vec3 own = mix(bright(uPhase + ${HIDE_HUE}), bright(uPhase + ${SEEK_HUE}), seek), hot = vec3(1., .96, .9);
      float m = smoothstep(edge + pix, edge - pix, r); vec3 c = own*(.55 + .35*smoothstep(.5, .1, length(u - vec2(-.1, .16)))); c = mix(c, hot, .5*vB.y*(1. - seek));
      float shut = vB.w; for (int k = -1; k < 2; k += 2) { vec2 e = u - vec2(.2, .19*float(k)); float white = smoothstep(.135 + pix, .135 - pix, length(e)), pupil = smoothstep(.07 + pix, .07 - pix, length(e - vec2(.045, 0.))); vec3 look = mix(vec3(.95), vec3(.03), pupil); c = mix(c, mix(look, own*.18, shut), white*mix(1., smoothstep(.035 + pix, .035 - pix, abs(e.x)), shut)); }
      vec3 col = c*m; float al = m; float past = fract(a/6.2831853 + .25), ring = smoothstep(.06 + pix, .06, abs(r - .8))*step(past, vB.y)*step(.01, vB.y)*(1. - seek); col += hot*ring; al = max(al, ring);
      float wave = vB.z*smoothstep(.08, 0., abs(r - 1. + .5*vB.z)); col += hot*wave; outColor = vec4(col, al);`),
    // Шестерня. vB: фаза цвета. Свет падает с той стороны, где светлее вокруг
    gear: sprites(`float r = length(u), a = atan(u.y, u.x), teeth = .8 + .1*smoothstep(-.35, .35, sin(a*9.)), m = smoothstep(teeth + pix, teeth - pix, r), hole = smoothstep(.2 + pix, .2 - pix, r), spoke = smoothstep(.09, .06, abs(sin(a*1.5))*r)*step(r, .6), gap = smoothstep(.6 + pix, .6 - pix, r)*smoothstep(.28 - pix, .28 + pix, r)*(1. - spoke);
      vec2 q = gl_FragCoord.xy/uRes, e = vec2(uRes.y/uRes.x, 1.)*.042; float around = texture(uLight, q + e*vec2(1, 0)).r + texture(uLight, q - e*vec2(1, 0)).r + texture(uLight, q + e*vec2(0, 1)).r + texture(uLight, q - e*vec2(0, 1)).r;
      vec3 k = bright(uPhase + .22); vec3 c = k*(.34 + .22*smoothstep(.6, .8, r)) + mix(k, bright(uPhase + ${SEEK_HUE}), .7)*min(around*.3, .7)*smoothstep(.45, .85, r); c *= 1. - .72*gap; c = mix(c, k*.5, hole); outColor = vec4(c*m, m);`, '', 'uniform sampler2D uLight;'),
    // Огонёк. vB: появление (0–1), сколько прошло с тех пор, как его взяли (0 — горит), свой номер
    spark: sprites(`float t = vB.y, r = length(u); vec3 k = mix(bright(uPhase + ${HIDE_HUE}), vec3(1., .97, .85), .45); float c = 0.;
      if (t <= 0.) { vec2 q = rot(uTime*.7 + vB.z*6.)*u; float star = .013/(abs(q.x*q.y) + .012)*smoothstep(.62, 0., r); c = vB.x*(smoothstep(.2, .1, r) + .55*star*(.8 + .2*sin(uTime*4. + vB.z*20.)) + .22*exp(-r*r*7.)); }
      else { float a = atan(u.y, u.x), ray = smoothstep(.55, 1., cos(a*7. + vB.z*9.)); c = (1. - t)*(smoothstep(.09, 0., abs(r - .15 - .7*t))*(.4 + ray) + exp(-r*r*20.)*(1. - t)); }
      c *= smoothstep(1., .75, r); outColor = vec4(k*c, min(1., c)*.6);`),
    // Дым поверх игроков: клубы на шуме, светлеют там, где в них упирается луч. vB: свой номер, густота, возраст
    smoke: sprites(`float t = vB.z, r = length(u); vec2 q = rot(.5*sin(vB.x*9.) + t*.25)*u; float n = fbm(q*1.7 + vB.x*17., t*.55, 4), puff = 1. - r*r + n*1.15 - .12; float m = smoothstep(0., .5, puff)*smoothstep(1., .82, r)*vB.y;
      float lit = texture(uLight, gl_FragCoord.xy/uRes).r; vec3 k = bright(uPhase + ${HIDE_HUE} + .04*n); vec3 c = k*(.2 + .2*smoothstep(-.3, .5, n) + .18*smoothstep(.2, .9, puff)) + mix(bright(uPhase + ${SEEK_HUE}), vec3(1.), .3)*lit*.8; outColor = vec4(c*m, m)*.8;`, '', 'uniform sampler2D uLight;'),
    // Полоса времени: vB.x — доля, vB.y — оттенок
    bar: [FRAG + `uniform float uPart, uHue, uAsp; void main(){ vec2 p = UV; float x = p.x/uAsp + .5, y = abs(p.y - .4945); if (y > .003 || x > uPart) discard; outColor = vec4(bright(uPhase + uHue)*.8, .8); }`],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, level = (key) => Math.min(3, Math.max(0, Math.round(s.knob(key, 1 + Math.floor(s.rand() * 4))) - 1));
    const levels = [level('hiders'), level('seekers')];
    // Отдельные ряды случайных чисел: включили обучение или нет, комната в начале та же
    const own = () => HIDE.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), forRoom = own(), forSchool = own();
    let minds = levels.map((l, r) => { const w = HIDE.newborn(forNet); return l ? Float64Array.from(HIDE_LEVELS[r][l - 1]) : w; }), step = 0, brush = null, at = null;
    const crew = [Math.round(s.knob('many', Math.min(9, Math.max(3, Math.round(asp * 4.5))))), Math.round(s.knob('hunters', asp > 1.2 ? 2 : 1))];
    const rules = { ...RULES }, tune = () => { rules.angle = s.knob('angle', RULES.angle); rules.smoke = s.knob('smoke', RULES.smoke); }; tune(); // один объект на комнату и школу
    const W = HIDE.room({ asp, rand: forRoom, crew, brain: (p) => minds[p.role], rules }), lessons = HIDE.school({ minds, rand: forSchool, rates: levels.map((l) => RATES[l]), rules });
    const learns = () => s.knob('learn', 1) > 0.5; learns();
    const cells = new Float32Array(W.cols * ROWS * 4), walls = ctx.data(W.cols, ROWS, cells), lampList = new Float32Array(LAMPS * 4), lamps = ctx.data(LAMPS, 1, lampList), bodies = figures(ctx, crew[0] + crew[1]), light = ctx.sized(0.5), roundList = new Float32Array(ROUND * 4), rounds = ctx.data(ROUND, 1, roundList), gears = figures(ctx, ROUND), clouds = figures(ctx, ROUND), stars = figures(ctx, 64);
    let shown = -1;
    // Быстрый штрих проскакивает клетки, поэтому красим весь путь от прошлой точки
    const paint = (x, y) => { const n = at ? Math.ceil(Math.hypot(x - at[0], y - at[1]) * ROWS * 2) : 0; for (let i = n ? 1 : 0; i <= n; i++) { const k = n ? i / n : 0; W.paint(n ? at[0] + (x - at[0]) * k : x, n ? at[1] + (y - at[1]) * k : y, brush); } at = [x, y]; };
    return {
      // Первое касание решает, что делает штрих: с пустого места ставит стены, со стены — убирает
      pen(kind, x, y) {
        if (kind === 'up') { brush = at = null; return true; }
        if (kind === 'down') { if (Math.abs(x) > asp / 2 || Math.abs(y) > 0.5) return false; brush = !W.solid(x, y); at = null; }
        if (brush !== null) paint(x, y);
        return true;
      },
      busy: () => brush !== null,
      step() {
        tune();
        if (++step % EVERY === 0) W.step();
        if (learns()) for (let i = 0; i < LESSONS; i++) if (lessons.work()) minds = lessons.w.map((w) => Float64Array.from(w)); // новое поколение сразу получают все игроки
      },
      draw(out) {
        const part = (step % EVERY) / EVERY, now = W.tick + part, mix = (a, b) => a + (b - a) * part;
        if (shown !== W.version || W.stale) { shown = W.version; for (let i = 0; i < W.wall.length; i++) cells[i * 4] = W.wall[i]; ctx.write(walls, cells); }
        let n = 0; lampList.fill(0);
        const order = [...W.players].sort((a, b) => b.role - a.role); // прячущихся рисуем поверх
        order.forEach((p, i) => {
          const x = mix(p.px, p.x), y = mix(p.py, p.y), a = p.pa + (p.a - p.pa) * part, asleep = p.role && (!W.hunt || p.stun > 0), flash = p.role !== p.was ? Math.max(0, 1 - (now - p.at) / 20) : 0;
          if (p.role && !asleep && n < LAMPS) { const wake = Math.min(1, (W.clock - RULES.fore + part * HIDE.DT) * 2); lampList.set([x, y, a, wake], n * 4); n++; }
          bodies.put(i, x, y, a, BODY * 2.2, p.role, p.held, flash, asleep ? 1 : 0);
        });
        ctx.write(lamps, lampList);
        // Круглые преграды одним списком: сперва шестерни, за ними дым
        const wheels = W.gears.slice(0, ROUND), fog = W.fog.slice(0, ROUND - wheels.length); let k = 0;
        wheels.forEach((g, i) => { const x = mix(g.px, g.x), y = mix(g.py, g.y); roundList.set([x, y, GEAR, 0], k++ * 4); gears.put(i, x, y, g.was + (g.turn - g.was) * part, GEAR / 0.86, 0, 0, 0, 0); });
        fog.forEach((f, i) => { const t = Math.max(0, now - f.tick) * HIDE.DT; roundList.set([f.x, f.y, f.r, 0], k++ * 4); clouds.put(i, f.x, f.y, 0, FOG.size * 1.35 * (0.25 + 0.75 * Math.min(1, t / 0.35)) * (1 + 0.06 * t), (f.x * 7.3 + f.y * 3.1 + 9) % 1, Math.min(1, t / 0.15) * Math.min(1, Math.max(0, (FOG.time - t) / 0.5)), t, 0); });
        ctx.write(rounds, roundList);
        ctx.run('light', light, { uAsp: asp, uCount: n, uRange: rules.range, uAngle: rules.angle, uGears: wheels.length, uFogs: fog.length }, { uWalls: walls, uLamps: lamps, uRound: rounds });
        ctx.run('floor', out.color, { uSeed: s.seed, uAsp: asp }, { uWalls: walls, uLight: light });
        if (wheels.length) ctx.run('gear', out.color, {}, { uState: gears.send(), uLight: light }, { blend: 'over', tris: wheels.length * 6 });
        let lit = 0; const star = (x, y, size, grown, gone, own) => { if (lit < 64) stars.put(lit++, x, y, 0, size, grown, gone, own, 0); };
        W.sparks.forEach((f, i) => { if (f.on) star(f.x, f.y + 0.003 * Math.sin(s.age * 2 + i * 1.7), 0.034, Math.min(1, (now - f.born) / 8), 0, i * 0.37 % 1); });
        W.taken.forEach((f) => star(f.x, f.y, 0.06, 1, Math.min(1, Math.max(0.01, (now - f.tick) / 14)), f.id * 0.37 % 1));
        if (lit) ctx.run('spark', out.color, {}, { uState: stars.send() }, { blend: 'over', tris: lit * 6 });
        ctx.run('body', out.color, {}, { uState: bodies.send() }, { blend: 'over', tris: order.length * 6 });
        if (fog.length) ctx.run('smoke', out.color, {}, { uState: clouds.send(), uLight: light }, { blend: 'over', tris: fog.length * 6 });
        const wait = W.clock < RULES.fore; ctx.run('bar', out.color, { uAsp: asp, uHue: wait ? HIDE_HUE : SEEK_HUE, uPart: Math.max(0, wait ? W.clock / RULES.fore : 1 - (W.clock - RULES.fore) / RULES.search) }, {}, { blend: 'over' });
      },
      facts: () => {
        const left = W.players.filter((p) => p.role === HIDER).length, round = 'M0,-.4A.4,.4 0 1 0 0,.4A.4,.4 0 1 0 0,-.4Z', sharp = 'M.5,0L.1,.32A.36,.36 0 1 1 .1,-.32Z';
        return [{ icon: round, label: 'круглые', hue: HIDE_HUE, text: `прячутся: ${left} из ${W.total}, ${LEVELS[levels[0]]}` }, { icon: sharp, label: 'с фонариком', hue: SEEK_HUE, text: `ищут: ${W.players.length - left}, ${LEVELS[levels[1]]}` },
          `Раунд ${W.round}: ${!W.hunt ? 'фора, искатели не смотрят' : left ? 'идёт поиск' : 'нашли всех'}`, ...(rules.smoke > 0.5 ? [`Дым в этом раунде бросали: ${W.puffs}`] : []), `Огоньков собрано: ${W.loot}`, ...(W.last ? [`В прошлом раунде нашли ${W.last.caught} из ${W.last.total}`] : []), `Обучение ${learns() ? 'идёт' : 'остановлено'}, поколение ${ru(lessons.age)}`];
      },
    };
  });
})();
