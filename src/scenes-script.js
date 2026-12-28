// Письмена: страница на языке, которого нет.
(function () {
  'use strict';
  const { FRAG, NOISE, push, figures, strokes } = KIT;
  const TAU = Math.PI * 2, ru = (v) => v.toLocaleString('ru');
  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

  const WAYS = ['слева направо', 'справа налево', 'сверху вниз', 'по спирали', 'как бык пашет'], SHEETS = ['пергамент', 'светящиеся чернила', 'резьба по камню'];
  const WRITE = 43, PAGE = 56; // секунд на письмо и на всю страницу: если сцену держат, начнётся следующая

  // Основы букв — ломаные по узлам: пара цифр — x от 0 до 4 и y, где 1 — низ буквы, 5 — верх, 0 и 6 — выносы.
  // После двоеточия — куда можно прирастить деталь: t и b — верх и низ посередине, l — левый верх, r — правый низ,
  // i — пустая середина, h — перекладина от бока до бока; w — буква шире, n — уже
  const BODIES = `250501414525:tibh 4445050141:i 0405454101:i 05014145:lib 01054541:rit 4445050343410102:tb 0405454303014142:tb
    0405454313|1343410102:t 0501414303:l 4541010343: 0501|034341:lr 050343|4541:r 010545432322: 0501414323:l 4541010323: 4145050323:
    0545|252141:b 0141|042521: 054543: 0501|4541:li 052145:lib 012541:tri 01054543|2521:b 4505230141:t 0541014505: 0405454222|2121:t
    05012124|214145:lw 01052522|254541:rw 0523|452321:b 05024245|2521:lb 24040242442421:tn 2505034525: 0142451512324151:n 01212545|1333: 434505034341:
    2322341402014151: 4303054540: 0541|2301:r 0405450141:t 45024232|3431:n 25014125:itb 2503214325:itb 25210141:t 0525|2521|2343:ln
    4345050343210141: 03012141430503:b 2623|0301214143:b 0145|0523|4123: 0502|05452521:lb 0121|21254543: 450501|2341:t`.split(/\s+/);
  // Детали: у одной письменности на каждое место всегда одна и та же, поэтому буквы похожи на родню
  const PARTS = { i: ['2323', '2422'], h: ['0343'], t: ['2526', '252646', '0646'], b: ['212040', '2120', '212000'], l: ['0506', '050626'], r: ['414000', '414051'] };
  const MARKS = [[[0, 1.4, 1]], [[-0.13, 1.4, 1], [0.13, 1.4, 1]], [[-0.2, 1.33, 1], [0, 1.43, 1], [0.2, 1.33, 1]], [[0, -0.33, 1]], [[-0.13, 1.33, 0], [0.13, 1.46, 0]], [[-0.2, 1.4, 0], [0.2, 1.4, 0]]]; // значки над и под буквой: x, y, точка ли это

  push({ id: 'script', name: 'Письмена', group: 'geometry', duration: 50 }, {
    // Чернила: x — глубина, y — цвет, z — свежесть, w — закрашено ли. К времени конца у цветных отрезков прибавлена тысяча
    ink: strokes(`float red = step(1000., vB.w), age = uTime - mix(vA.w, vB.w - 1000.*red, way); if (age < 0.) discard;
      float side = min((vLen < r*.25 ? dist : abs(vAt.y))/max(r, pix), 1.); // не от конца, а от оси: иначе на стыках видны рубцы
      outColor = vec4(sqrt(1. - side*side), red, exp(-age*1.1), 1.)*cover;`, 'max(uThick, .65/(uRes.y*max(vA.z, vB.z)))').map((src) => src.replace('void main', 'uniform float uThick; void main')),
    sheet: [FRAG + NOISE + `uniform sampler2D uTex; uniform float uSheet, uFade; uniform vec2 uPen;
      float grain(vec2 p){ return .11*fbm(p*2.6 + uSeed, 1., 4) + .0045*fbm(p*45., 2., 3); }
      void main(){ vec2 u = UV, q = gl_FragCoord.xy/uRes, px = 1./uRes; vec4 k = texture(uTex, q); float a = k.a*uFade, red = k.y/max(k.a, .01), wet = k.z*uFade, n = fbm(u*3. + uSeed, 1., 5); vec3 c;
        float glow = exp(-dot(u - uPen, u - uPen)*260.)*uFade;
        if (uSheet < .5) { // пергамент: чернила впитываются и темнеют
          vec3 skin = mix(vec3(.42, .32, .195), palette(uPhase + .15)*.45, .16); float edge = length(max(abs(u) - vec2(.5*uRes.x/uRes.y - .05, .45), 0.));
          c = skin*(.86 + .42*n + .16*fbm(u*vec2(38., 90.), 2., 3)); c *= 1. - .6*smoothstep(-.02, .08, edge + .05*n); c *= 1. - .35*smoothstep(.12, .4, fbm(u*1.3 + uSeed.yx, 7., 4));
          vec3 dark = mix(palette(uPhase + .6)*.02 + vec3(.014, .009, .006), mix(vec3(.2, .012, .006), bright(uPhase + .02)*.1, .3), red); c = mix(c, mix(dark, dark*.4 + bright(uPhase + .5)*.05, wet), clamp(a*(.9 + .35*n), 0., 1.));
        } else if (uSheet < 1.5) { // ночь: свежий след горит, старый тлеет
          c = palette(uPhase + .05)*(.02 + .035*max(n + .3, 0.))*(1.2 - .8*min(dot(u, u), 1.)); vec3 ink = bright(uPhase + mix(.35 + .12*u.x + .1*u.y, .85, red)); ink = mix(ink, vec3(1), .22*red);
          c += ink*a*(1. + .3*red)*(.42 + .2*uBass + .06*sin(uTime*.7 + u.x*5. + u.y*3.)) + mix(ink, vec3(1), .25)*wet*.9 + ink*glow*.14;
        } else { // камень: буквы вдавлены, свет медленно обходит плиту
          float h = grain(u), e = 1.5*px.y; vec2 tilt = vec2(grain(u + vec2(e, 0.)) - h, grain(u + vec2(0., e)) - h)/e, way = vec2(cos(uTime*.12 + 2.), sin(uTime*.12 + 2.));
          vec2 cut = vec2(texture(uTex, q + vec2(px.x, 0.)).x - texture(uTex, q - vec2(px.x, 0.)).x, texture(uTex, q + vec2(0., px.y)).x - texture(uTex, q - vec2(0., px.y)).x)*uFade;
          vec3 N = normalize(vec3(-tilt*.6 + cut*1.4, 1.)), L = normalize(vec3(way, .9)), stone = mix(palette(uPhase + .2 + .1*n)*.8, vec3(.42, .39, .35), .62);
          c = stone*(.08 + .72*max(dot(N, L), 0.))*(1. + .5*n); c *= 1. - .8*k.x*uFade; c = mix(c, bright(uPhase + .1)*.22*(.4 + .8*max(dot(N, L), 0.)), a*red*.85); c += bright(uPhase + .5)*(wet*.45 + glow*.08); c *= 1.1 - .5*min(dot(u, u), 1.); }
        outColor = vec4(max(c, 0.), 1.); }`],
  }, (ctx, s) => {
    const R = (a, b) => a + s.rand() * (b - a), I = (n) => Math.floor(s.rand() * n), any = (list) => list[I(list.length)], asp = ctx.w / ctx.h, MAX = 48000;
    const mix = (list) => { for (let i = list.length - 1; i > 0; i--) { const j = I(i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; };
    const lines = figures(ctx, MAX), ink = ctx.sized(1);
    const way = s.knob('way', I(WAYS.length), WAYS), sheet = s.knob('sheet', I(SHEETS.length), SHEETS), size = s.knob('size', R(0.042, 0.06));
    // Привычки руки: скругление, наклон, ширина, угол пера, клин на конце, черта над словом или под ним
    const bend = any([0, 0.22, 0.5, 0.5, 0.5]), slant = R(-0.1, 0.28), broad = R(0.52, 0.74), nib = R(0.2, 1.2), wedge = s.rand() < 0.3 ? R(0.35, 0.65) : 0, line = s.rand(), bar = line < 0.22 ? 1 : line < 0.36 ? 0 : -1, marked = s.rand() < 0.7 ? R(0.08, 0.32) : 0;
    const upright = way === 2 && bar < 0; // без черты буквы стоят прямо одна под другой, с чертой висят на общем стержне, как в монгольском письме

    // Углы ломаной скругляются дугами; острые — чуть-чуть, иначе буква осядет
    const arc = size < 0.04 ? 4 : 7, round = (p) => {
      const last = p.length - 1, closed = last > 1 && p[0][0] === p[last][0] && p[0][1] === p[last][1], o = closed ? [] : [p[0]], to = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      if (!bend || last < 2) return p;
      for (let i = closed ? 0 : 1; i < last; i++) {
        const a = p[i ? i - 1 : last - 1], b = p[i], c = p[i + 1], ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1], f = ux * vx + uy * vy > 0.3 * Math.hypot(ux, uy) * Math.hypot(vx, vy) ? Math.min(bend, 0.16) : bend, from = to(b, a, f), end = to(b, c, f);
        for (let k = 0; k <= arc; k++) { const q = to(to(from, b, k / arc), to(b, end, k / arc), k / arc), z = o[o.length - 1]; if (!z || Math.hypot(q[0] - z[0], q[1] - z[1]) > 1e-4) o.push(q); } // соседние дуги часто сходятся в одной точке
      }
      o.push(closed ? o[0] : p[last]); return o;
    };
    const habit = {}; for (const k in PARTS) habit[k] = any(PARTS[k]);
    const glyph = (body, part) => {
      const [form, slots = ''] = body.split(':'), wide = broad * (slots.includes('w') ? 1.35 : slots.includes('n') ? 0.72 : 1), all = form.split('|'); if (part) all.push(habit[part]);
      let lo = 0, hi = 1; const out = all.map((t) => { const p = []; for (let i = 0; i < t.length; i += 2) { const y = (t[i + 1] - 1) / 4; lo = Math.min(lo, y); hi = Math.max(hi, y); p.push([t[i] / 4 * wide, y]); } return round(p); });
      return { wide, out, lo, hi, plain: !part && lo === 0 && hi === 1 };
    };
    const bodies = mix(BODIES.slice()).slice(0, 13 + I(5)), habits = mix(Object.keys(PARTS)).slice(0, 3 + I(2)), kin = [];
    for (const b of bodies) for (const k of habits) if ((b.split(':')[1] || '').includes(k)) kin.push(glyph(b, k));
    const letters = mix([...bodies.map((b) => glyph(b)), ...mix(kin).slice(0, 6 + I(9))]), signs = mix(MARKS.filter((m) => way !== 3 || m[0][1] > 0)).slice(0, 2 + I(2));
    const often = (n) => Math.min(n - 1, Math.floor(n * Math.pow(s.rand(), 2.2))); // как в живых языках: немногое встречается часто
    const step = (g) => upright ? g.hi - g.lo + 0.36 : g.wide + 0.3;
    const lexicon = Array.from({ length: 90 }, (_, i) => {
      const list = Array.from({ length: (i > 3 ? 2 : 1) + I(i < 15 ? 3 : 6) }, () => {
        const g = letters[often(letters.length)], sign = s.rand() < marked && any(signs), under = sign && sign[0][1] < 0;
        if (!sign || (under ? g.lo < 0 || bar === 0 : g.hi > 1)) return g;
        return { ...g, dots: sign, lo: under ? -0.42 : g.lo, hi: under ? g.hi : 1.45 };
      });
      return { list, long: list.reduce((v, g) => v + step(g), 0) * size };
    });
    let n = 0, words = [], used = 0, page = -1; const born = new Float32Array(MAX);

    // Страница строится сразу целиком, а у каждого отрезка записано, когда до него дойдёт перо
    const compose = () => {
      const W = asp - Math.min(0.18, asp * 0.15), H = 0.84, seen = new Set(), gap = size * 0.62, a = lines.a; let time = 0, red = true;
      n = 0; words = [];
      const seg = (p, q, r, e = r) => { if (n >= MAX) return; born[n] = time; time += Math.hypot(q[0] - p[0], q[1] - p[1]) + size * 0.02; lines.put(n++, p[0], p[1], r, 0, q[0], q[1], e, red ? 1000 : 0); };
      const rule = (from, to, v, map, r) => { const k = Math.max(1, Math.ceil((to - from) / size * 2)), at = (i) => map(from + (to - from) * i / k, v); for (let i = 0; i < k; i++) seg(at(i), at(i + 1), r); };
      const dot = (p, r) => seg(p, [p[0] + size * 0.01, p[1]], r);
      // spot переводит координаты буквы (в её высотах) в экранные
      const draw = (g, spot, fat = size) => {
        for (const path of g.out) {
          time += size * 0.35; const f = path.map(([u, v]) => spot(u + v * slant, v)), k = path.length - 1;
          if (k === 1 && path[0][0] === path[1][0] && path[0][1] === path[1][1]) { dot(f[0], fat * 0.075); continue; }
          const press = (i) => Math.abs(Math.sin(Math.atan2(f[i + 1][1] - f[i][1], f[i + 1][0] - f[i][0]) - nib)); // нажим зависит от направления, а в узле берётся среднее, чтобы край был гладким
          const w = (i) => fat * (0.03 + 0.016 * (press(Math.max(0, i - 1)) + press(Math.min(k - 1, i)))) * (1 + wedge * (0.75 - 1.35 * i / k)); for (let i = 0; i < k; i++) seg(f[i], f[i + 1], w(i), w(i + 1));
        }
        if (g.dots) { const f = ([x, y]) => spot(g.wide / 2 + x + slant * y, y); time += size * 0.3; if (g.dots[0][2]) for (const d of g.dots) dot(f(d), fat * 0.07); else seg(f(g.dots[0]), f(g.dots[1]), fat * 0.045); }
      };
      const word = (w, x, map) => {
        words.push(n); seen.add(w); const from = x;
        for (const g of w.list) { const x0 = x; draw(g, upright ? (u, v) => map(x0 + (g.hi - v) * size, (u - g.wide / 2 + 0.5) * size) : (u, v) => map(x0 + u * size, v * size)); x += step(g) * size; }
        if (bar >= 0) rule(from + (slant * bar - 0.14) * size, x + (slant * bar - 0.12) * size, bar * size, map, size * 0.045);
        time += size * 1.2; red = false; return x;
      };
      const stop = (x, map) => { red = true; time += size; for (const [dx, v] of [[0, 0.5], [0.22, 0.72], [0.44, 0.5], [0.22, 0.28]]) dot(map(x + dx * size, v * size), size * 0.075); time += size; }; // конец абзаца; следующее слово тоже будет цветным
      const pick = () => lexicon[often(lexicon.length)];
      if (way === 3) { // спираль к середине, витки разделяет тонкая черта
        const pitch = size * 2.12 / TAU, r0 = Math.min(0.46, asp * 0.46) - size * 0.95; let turn = 0, rest = 9 + I(8);
        const map0 = (base) => (x, v) => { const r = r0 - pitch * base, th = Math.PI / 2 - base - x / r, rr = r - pitch * x / r + v - size * 0.5; return [rr * Math.cos(th), rr * Math.sin(th)]; };
        while (r0 - pitch * turn > size * 2.5 && n < MAX - 1500) {
          const map = map0(turn); let end = word(pick(), 0, map);
          if (--rest === 0) { stop(end + size * 0.25, map); end += size * 0.95; rest = 9 + I(8); }
          const go = end + gap, was = red; red = false; rule(0, go, -0.45 * size, map, size * 0.014); red = was; turn += go / (r0 - pitch * turn);
        }
        red = true; for (let i = 0; i < 9; i++) { const t = i / 8 * TAU, r = i < 8 ? size * 0.62 : 0; dot([r * Math.sin(t), r * Math.cos(t)], size * (i < 8 ? 0.08 : 0.16)); } // розетка в середине
      } else {
        const down = way === 2, along = down ? H : W, across = down ? W : H, high = size * (upright ? 1.75 : 2), rows = Math.max(1, Math.floor(across / high)), initial = !down && way !== 4 && rows > 4;
        const place = (row) => { const v0 = rows * high / 2 - (row + 0.5) * high - size * 0.5, back = way === 1 || (way === 4 && row % 2 === 1); return down ? (x, v) => [v0 + v, H / 2 - x] : (x, v) => [back ? W / 2 - x : x - W / 2, v0 + v]; };
        let shift = 0, tall = 0;
        if (initial) { // буквица в рамке занимает две-три строки
          tall = rows > 8 ? 3 : 2; const g = any(letters.filter((l) => l.plain)), top = (tall - 1) * high + size, big = top * 0.74, pad = top * 0.13, box = g.wide * big + Math.abs(slant) * big + pad * 2, map = place(tall - 1), lean = slant < 0 ? -slant * big : 0;
          draw(g, (u, v) => map(pad + lean + u * big, pad + v * big), big * 0.75);
          for (const [d, r] of [[0, 0.035], [0.12, 0.016]]) { const c = [[d, d], [box / size - d, d], [box / size - d, top / size - d], [d, top / size - d]].map(([x, v]) => map(x * size, v * size)); for (let i = 0; i < 4; i++) seg(c[i], c[(i + 1) % 4], size * r); }
          shift = box + size * 0.6;
        }
        for (let row = 0, rest = Math.max(tall, 2 + I(3)); row < rows && n < MAX - 1500; row++) {
          const start = row < tall ? shift : 0, map = place(row), last = --rest === 0, end = last ? start + (along - start) * R(0.45, 0.85) : along, list = []; let x = start;
          for (let miss = 0; miss < 9;) { const w = pick(); if (x + w.long > end) { if (list.length && !(x < end - size * 3)) break; miss++; continue; } list.push(w); x += w.long + gap; }
          const spare = last || list.length < 2 ? 0 : Math.min(gap * 1.6, (along - x + gap + size * 0.25) / (list.length - 1)); x = start; // края ровные, как в рукописи
          for (const w of list) x = word(w, x, map) + gap + spare;
          if (last) { stop(x - gap * 0.4, map); rest = 2 + I(4); }
        }
      }
      const k = WRITE / time; for (let i = 0; i < n; i++) { born[i] = 0.4 + born[i] * k; a[i * 8 + 3] = born[i]; a[i * 8 + 7] += i + 1 < n ? Math.min(0.4 + born[i + 1] * k, born[i] + 0.05) : born[i]; }
      used = seen.size; lines.send();
    };
    const done = (t) => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (born[m] <= t) a = m + 1; else b = m; } return a; };
    return {
      step(t) { const k = Math.floor(t / PAGE); if (k !== page) { page = k; compose(); } },
      draw(out) {
        if (page < 0) { page = 0; compose(); }
        const t = s.age - page * PAGE, m = done(t), i = Math.max(0, m - 1) * 8, a = lines.a, thick = s.knob('uThick', 1); ctx.clear(ink); // сверх обычного растёт втрое медленнее, иначе буквы заплывут
        if (m) ctx.run('ink', ink, { uThick: thick > 1 ? 1 + (thick - 1) * 0.35 : thick }, { uState: lines.tex }, { blend: 'over', tris: m * 6, time: t });
        ctx.run('sheet', out.color, { uSeed: s.seed, uSheet: sheet, uFade: 1 - ease((t - PAGE + 3) / 2.5), uPen: m < n ? [a[i + 4], a[i + 5]] : [9, 9] }, { uTex: ink });
      },
      facts: () => { const m = done(s.age - page * PAGE); return [`букв в алфавите: ${letters.length}, пишут ${WAYS[way]}`, `слов написано: ${ru(words.filter((x) => x < m).length)} из ${ru(words.length)}, разных на странице ${ru(used)}`]; },
    };
  });
})();
