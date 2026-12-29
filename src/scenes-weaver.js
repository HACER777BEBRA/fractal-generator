// «Ткач узоров»: трансформер ткёт орнамент клетка за клеткой, а лучи показывают, на какие клетки он при этом смотрит.
// Сама сеть — в weaver-net.js, веса — в weaver-data.js, обучение — в tools/weaver.
(function () {
  'use strict';
  const { FRAG, NOISE, sprites, strokes, figures, push } = KIT, { SIDE, CELLS, COLORS, HEADS, LAYERS, ROW, COL, order } = WEAVER;
  const PAST = 5, ALL = LAYERS * HEADS, REST = 170, FAR = 20; // прошлых тканей; голов; сколько шагов любуемся готовой; сколько шагов живёт луч
  const PACE = [2.4, 1.7, 1.2, 1]; // неумелые ткут быстрее: смотреть там почти не на что
  // Нитки различаются и цветом, и яркостью: в однотонной палитре одного цвета мало
  const THREAD = `uniform sampler2D uPix; vec3 thread(int k){ vec3 c = bright(uPhase + float(k)/6. + .04); float l = dot(c, vec3(.3, .6, .1));
    return k == 0 ? c*.07 : k == 1 ? c*.8 : k == 2 ? mix(c, vec3(l), .25)*.3 : k == 3 ? mix(c, vec3(1.), .55)*.9 : k == 4 ? c*.5 : mix(c, vec3(1.), .2)*.16; }
  vec3 layer(float l){ return bright(uPhase + .12 + l*.33); }\n`;

  // Где что стоит. Широкое окно — ткань слева, голова сети справа; узкое — сверху вниз
  function layout(asp) {
    const heads = [], spools = [], minis = [];
    if (asp >= 1.15) {
      const half = Math.min(asp, 1.9) / 2 * 0.95, r = Math.min(0.41, half * 0.49), cloth = { x: -half + r, y: 0.02, r }, left = cloth.x + r + 0.07, wide = half - left, step = Math.min(wide / 4, 0.165), mid = (left + half) / 2;
      for (let h = 0; h < ALL; h++) heads.push([mid + (h % 4 - 1.5) * step, 0.02 + r - step * 0.44 - Math.floor(h / 4) * step]);
      const low = 0.02 + r - step * 3.05;
      for (let k = 0; k < COLORS; k++) spools.push([mid + (k - 2.5) * step * 0.66, low - 0.085]);
      for (let i = 0; i < PAST; i++) minis.push([mid + (i - 2) * step * 0.79, 0.02 - r + step * 0.36]);
      return { cloth, heads, spools, minis, head: step * 0.44, spool: Math.min(0.055, step * 0.4), mini: step * 0.36 };
    }
    const k = Math.min(asp, 0.8), r = Math.min(0.235, k * 0.46), cloth = { x: 0, y: 0.43 - r, r }, step = Math.min(k * 0.155, 0.085), top = cloth.y - r - 0.02;
    for (let h = 0; h < ALL; h++) heads.push([(h % 6 - 2.5) * step, top - step * (0.5 + Math.floor(h / 6))]);
    for (let i = 0; i < COLORS; i++) spools.push([(i - 2.5) * step * 0.9, top - step * 2 - 0.05]);
    for (let i = 0; i < PAST; i++) minis.push([(i - 2) * step * 1.1, top - step * 2 - 0.1 - step * 0.5]);
    return { cloth, heads, spools, minis, head: step * 0.44, spool: 0.03, mini: step * 0.48 };
  }

  push({ id: 'weaver', name: 'Ткач узоров', group: 'learn', duration: 90, glow: 0.25 }, {
    back: [FRAG + NOISE + 'void main(){ float n = fbm(UV*1.5 + uSeed, uTime*.03, 4); outColor = vec4(palette(uPhase + .05 + .1*n)*(.025 + .025*n)*(1.1 - .6*dot(UV, UV)), 1.); }'],
    // Ткань. vB: место в текстуре, яркость, показывать ли пустые клетки. В клетке 3 × 3 нитки, верхняя то вдоль, то поперёк
    cloth: sprites(`if (max(abs(u.x), abs(u.y)) > 1.) discard; vec2 c = (vec2(u.x, -u.y)*.5 + .5)*${SIDE}.; ivec2 i = ivec2(clamp(c, 0., ${SIDE - 1}.)); vec4 v = texelFetch(uPix, ivec2(int(vB.x)*${SIDE} + i.x, i.y), 0);
      vec2 f = fract(c), t = c*3., g = fract(t) - .5; ivec2 k = ivec2(t); bool over = (k.x + k.y) % 2 == 0; float wide = pix*${SIDE / 2}., fine = smoothstep(.16, .05, wide);
      float across = over ? g.x : g.y, along = over ? g.y : g.x, body = sqrt(max(0., 1. - 3.4*across*across))*(1. - 1.5*along*along), twist = .92 + .08*sin((along*2. + across)*14.);
      vec3 col = thread(int(max(v.r, 0.) + .5)); float shade = mix(.72, body*twist*(over ? 1. : .84), fine);
      vec3 bare = palette(uPhase + .05)*(.012 + .02*fine*smoothstep(.5, .1, abs(g.x)))*vB.z;
      col = mix(bare, col*shade, v.g)*vB.y; float edge = max(abs(f.x - .5), abs(f.y - .5));
      col += col*v.b*1.1 + layer(2.)*v.b*(.05 + .5*smoothstep(.36, .5, edge)) + col*v.a*1.5; outColor = vec4(col, 1.);`, '', THREAD),
    // Куда смотрит голова: карта ткани. vB: номер, слой
    head: sprites(`float box = max(abs(u.x), abs(u.y)); if (box > 1.) discard; vec2 c = (vec2(u.x, -u.y)*.5/.94 + .5)*${SIDE}.; ivec2 i = ivec2(clamp(c, 0., ${SIDE - 1}.)); int n = int(vB.x);
      vec4 v = texelFetch(uPix, ivec2(n % ${HEADS}*${SIDE} + i.x, n/${HEADS}*${SIDE} + i.y), 0); vec3 k = layer(vB.y); vec2 f = abs(fract(c) - .5);
      float cell = smoothstep(.5, .3, max(f.x, f.y)); vec3 col = palette(uPhase + .05)*.03 + k*v.g*.035 + k*v.r*(.55 + .5*cell) + v.b*vec3(.9);
      outColor = vec4(mix(col, k*.22, smoothstep(.95 - pix, .95, box)), 1.);`, '', THREAD),
    // Катушка: насколько сеть уверена в этой нитке. vB: цвет, вероятность, выбрана ли
    spool: sprites(`float side = abs(u.x), y = u.y*.5 + .5, on = smoothstep(.62 + pix, .62 - pix, side), full = smoothstep(vB.y*.94 + .03 + pix, vB.y*.94 + .03 - pix, y); vec3 k = thread(int(vB.x + .5));
      float wind = .7 + .3*sin(y*60. + u.x*2.); vec3 col = k*wind*sqrt(max(0., 1. - side*side*1.6))*1.25*full*on + palette(uPhase + .05)*.05*on; float cap = smoothstep(.8 + pix, .8 - pix, side)*(smoothstep(.06 + pix, .06 - pix, y) + smoothstep(.94 - pix, .94 + pix, y));
      col = mix(col, bright(uPhase + .12)*(.13 + .75*vB.z), min(1., cap)); float a = max(on, min(1., cap)); if (max(side, abs(u.y)) > 1.) a = 0.; outColor = vec4(col*a, a);`, '', THREAD),
    // Лучи, челнок и рамки. Яркость — в первом конце, цвет — во втором
    ink: strokes('vec3 c = (vB.w > 5. ? vec3(1., .97, .9) : bright(uPhase + .12 + vB.w*.33))*vA.w; outColor = vec4(c*cover, cover*min(1., vA.w)*.8);'),
  }, (ctx, s) => {
    const own = () => WEAVER.random(Math.floor(s.rand() * 2 ** 32)), forNet = own(), dice = own(), L = layout(ctx.w / ctx.h), { cloth: C } = L;
    const nets = [WEAVER.newborn(forNet), ...WEAVER_DATA.map(WEAVER.unpack)], level = Math.round(s.knob('level', 0));
    const knobs = () => ({ bold: s.knob('bold', 1), swift: s.knob('swift', 1), gaze: s.knob('gaze', 1) > 0.5 }); knobs(); // «Параметрам» нужны обычные значения до первого шага
    const pix = new Float32Array(SIDE * (PAST + 1) * SIDE * 4), pixels = ctx.data(SIDE * (PAST + 1), SIDE, pix), map = new Float32Array(HEADS * SIDE * LAYERS * SIDE * 4), maps = ctx.data(HEADS * SIDE, LAYERS * SIDE, map);
    const one = figures(ctx, 1), small = figures(ctx, PAST), tiles = figures(ctx, ALL), bobbins = figures(ctx, COLORS), ink = figures(ctx, 1024);
    const stand = new Float32Array(CELLS), seen = new Float32Array(CELLS), fresh = new Float32Array(CELLS), shown = new Int8Array(CELLS), heat = new Float32Array(ALL * CELLS), chance = new Float32Array(COLORS), lit = new Float32Array(COLORS);
    let turn = 0, stage = 0, loom = null, debt = 0, rest = 0, verdict = null, frame = 0, rays = [], past = [], mark = -1, hurry = 1, thumb = [C.x, C.y];

    // Без выбранного уровня показ идёт от новорождённой сети к обученной, дальше ткёт только она
    function start() { stage = level ? level - 1 : Math.min(turn, nets.length - 1); loom = WEAVER.loom(nets[stage]); if (stage === nets.length - 1) Object.assign(loom, WEAVER.MASTER); turn++; debt = rest = 0; verdict = null; mark = -1; hurry = 1; rays = []; }
    start();
    const place = (i) => [C.x + ((COL[i] + 0.5) / SIDE * 2 - 1) * C.r, C.y - ((ROW[i] + 0.5) / SIDE * 2 - 1) * C.r];
    function weave(K) {
      const n = loom.n, c = loom.weave(dice(), K.bold);
      shown[n] = c; stand[n] = 1; fresh[n] = 1; lit[c] = 1;
      for (let h = 0; h < ALL; h++) {
        const top = [[0, -1], [0, -1]], row = h * CELLS; // от каждой головы — два самых сильных взгляда
        for (let j = 0; j < n; j++) { const a = loom.look[row + j]; heat[row + j] = Math.max(heat[row + j], Math.min(1, Math.sqrt(a * 2))); if (a > top[0][0]) { top[1] = top[0]; top[0] = [a, j]; } else if (a > top[1][0]) top[1] = [a, j]; }
        for (const [a, j] of top) if (j >= 0) { rays.push({ from: n, to: j, a: Math.min(1, Math.sqrt(a * 1.6)), l: Math.floor(h / HEADS), age: 0 }); seen[j] = Math.max(seen[j], Math.min(1, a * 1.5)); }
      }
    }

    return {
      step() {
        const K = knobs();
        for (let i = 0; i < CELLS; i++) { seen[i] *= 0.9; fresh[i] *= 0.88; if (i >= loom.n) stand[i] *= 0.86; }
        for (let i = 0; i < heat.length; i++) heat[i] *= 0.88;
        for (const r of rays) r.age++; rays = rays.filter((r) => r.age < FAR);
        for (let k = 0; k < COLORS; k++) { lit[k] *= 0.9; chance[k] += ((loom.n < CELLS ? loom.chance[k] : 0) - chance[k]) * 0.3; }
        if (loom.n < CELLS) {
          // Первые ряды — медленно: там рисунок придумывается, и лучи удобно рассмотреть
          for (debt += (0.2 + 0.36 * Math.min(1, loom.n / 160)) * PACE[stage] * K.swift * hurry; debt >= 1 && loom.n < CELLS; debt--) weave(K);
          if (loom.n >= CELLS) verdict = WEAVER.judge(loom.cloth);
        } else {
          rest++; frame += ((rest < REST - 25 ? 1 : 0) - frame) * 0.06;
          if (rest >= REST) { past = [loom.cloth, ...past].slice(0, PAST); start(); }
        }
        if (loom.n < CELLS) frame *= 0.8;
        const to = place(Math.min(CELLS - 1, loom.n)); thumb = thumb.map((v, i) => v + (to[i] - v) * 0.45);
      },
      draw(out) {
        const { gaze } = knobs(), busy = loom.n < CELLS;
        ctx.run('back', out.color, { uSeed: s.seed });
        for (let i = 0; i < CELLS; i++) {
          const at = (ROW[i] * SIDE * (PAST + 1) + COL[i]) * 4; pix[at] = shown[i]; pix[at + 1] = stand[i]; pix[at + 2] = gaze ? seen[i] : 0; pix[at + 3] = fresh[i];
          past.forEach((p, k) => { const b = at + (k + 1) * SIDE * 4; pix[b] = p[i]; pix[b + 1] = 1; });
          for (let h = 0; h < ALL; h++) { const m = ((Math.floor(h / HEADS) * SIDE + ROW[i]) * HEADS * SIDE + h % HEADS * SIDE + COL[i]) * 4; map[m] = heat[h * CELLS + i]; map[m + 1] = stand[i]; map[m + 2] = busy && i === loom.n ? 1 : 0; }
        }
        ctx.write(pixels, pix); ctx.write(maps, map);
        one.put(0, C.x, C.y, 0, C.r, 0, 1, 1, 0);
        ctx.run('cloth', out.color, {}, { uState: one.send(), uPix: pixels }, { blend: 'over', tris: 6 });
        past.forEach((p, k) => small.put(k, ...L.minis[PAST - 1 - k], 0, L.mini, k + 1, 0.85, 0, 0)); // свежая справа, самая старая слева
        if (past.length) ctx.run('cloth', out.color, {}, { uState: small.send(), uPix: pixels }, { blend: 'over', tris: past.length * 6 });
        L.heads.forEach((p, h) => tiles.put(h, ...p, 0, L.head, h, Math.floor(h / HEADS), 0, 0));
        ctx.run('head', out.color, {}, { uState: tiles.send(), uPix: maps }, { blend: 'over', tris: ALL * 6 });
        L.spools.forEach((p, k) => bobbins.put(k, ...p, 0, L.spool, k, chance[k], lit[k], 0));
        ctx.run('spool', out.color, {}, { uState: bobbins.send(), uPix: pixels }, { blend: 'over', tris: COLORS * 6 });

        let n = 0; const seg = (x, y, u, v, r, light, color) => { if (n < ink.max && light > 0.01) ink.put(n++, x, y, r, light, u, v, r, color); };
        const box = (x, y, u, v, r, light, color) => { seg(x, y, u, y, r, light, color); seg(u, y, u, v, r, light, color); seg(u, v, x, v, r, light, color); seg(x, v, x, y, r, light, color); };
        const X = (c) => C.x + (c / SIDE * 2 - 1) * C.r, Y = (r) => C.y - (r / SIDE * 2 - 1) * C.r;
        if (gaze) for (const r of rays) { const k = (1 - r.age / FAR) ** 1.5; seg(...place(r.from), ...place(r.to), C.r * (0.0025 + 0.004 * r.a), r.a * k, r.l); }
        // Найденный повтор: сетка с шагом узора, а если есть зеркало — точно по его оси
        if (verdict && verdict.repeat > 0.93 && frame > 0.02) {
          const { side, down, upright, flat } = verdict, first = (m, step) => (m.ok > 0.93 ? ((m.axis + 1) / 2) % step : 0);
          for (let c = first(upright, side.step); c <= SIDE; c += side.step) seg(X(c), Y(0), X(c), Y(SIDE), C.r * 0.0055, frame * 0.85, 9);
          for (let r = first(flat, down.step); r <= SIDE; r += down.step) seg(X(0), Y(r), X(SIDE), Y(r), C.r * 0.0055, frame * 0.85, 9);
        }
        if (mark >= 0) box(X(COL[mark]), Y(ROW[mark]), X(COL[mark] + 1), Y(ROW[mark] + 1), C.r * 0.007, 1.1, 9);
        if (busy) { const [x, y] = thumb, w = C.r / SIDE; seg(x - w * 0.9, y, x + w * 0.9, y, w * 0.3, 1.1, 9); seg(X(-0.35), y, X(-0.35), Y(0), C.r * 0.004, 0.25, 2); } // челнок и край готовой ткани
        if (n) ctx.run('ink', out.color, {}, { uState: ink.send() }, { blend: 'over', tris: n * 6 });
      },
      // Щелчок меняет нитку, и всё, что соткано после неё, распускается
      tap(x, y) {
        const c = Math.floor(((x - C.x) / C.r + 1) / 2 * SIDE), r = Math.floor(((C.y - y) / C.r + 1) / 2 * SIDE);
        if (c < 0 || r < 0 || c >= SIDE || r >= SIDE) return;
        const i = order(r, c); if (i >= loom.n) return;
        const used = [...new Set(loom.cloth.slice(0, loom.n))].sort(), old = loom.cloth[i], next = used.length > 1 ? used[(used.indexOf(old) + 1) % used.length] : (old + 1) % COLORS;
        loom.cloth[i] = shown[i] = next; loom.n = i + 1; fresh[i] = 1; mark = i; rays = []; verdict = null; rest = debt = 0; hurry = 1.6;
        if (loom.n >= CELLS) verdict = WEAVER.judge(loom.cloth);
      },
      facts() {
        const steps = stage ? WEAVER_DATA[stage - 1].steps : 0, pc = (v) => `${Math.round(v * 100)} %`, from = Math.max(0, loom.n - 40); let sure = 0;
        for (let i = from; i < loom.n; i++) sure += loom.sure[i] / (loom.n - from);
        const list = [steps ? `Ткёт сеть после ${steps.toLocaleString('ru')} шагов учёбы` : 'Ткёт сеть, которую ещё не учили', `Соткано клеток: ${loom.n} из ${CELLS}`];
        if (!verdict) return loom.n ? [...list, `Уверенность в последних клетках: ${pc(sure)}`] : list;
        const { side, down, repeat, upright, flat } = verdict;
        list.push(repeat > 0.93 ? `Узор повторяется через ${side.step} вбок и ${down.step} вниз, совпадает ${pc(repeat)} клеток` : `Повтора нет: при лучшем сдвиге совпадает ${pc(repeat)} клеток`);
        if (repeat > 0.93 && Math.max(upright.ok, flat.ok) > 0.93) list.push(upright.ok > 0.93 && flat.ok > 0.93 ? 'Зеркало есть и вбок, и вниз' : upright.ok > 0.93 ? 'Левая и правая стороны узора зеркальны' : 'Верх и низ узора зеркальны');
        return list;
      },
    };
  });
})();
