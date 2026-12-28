// Кривые, орнаменты и ещё немного волн.
(function () {
  'use strict';
  const { HEAD, FRAG, push, plate, polyline, particles } = KIT;
  const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

  // --- Папоротник Барнсли: четыре сжатия, выбранные наугад ----------------------------------
  particles({
    id: 'fern', name: 'Папоротник Барнсли', group: 'geometry', duration: 45, keep: 0.94, repeat: 2, gain: 1.1, gamma: 1.05, bright: 1.35, count: [1024, 512],
    params: (s) => ({ uCurl: 0.03 + s.rand() * 0.015, uStart: s.rand() * 6.28 }),
    update: `uniform float uStart;
      void main(){ vec4 s = SELF; seedRandom(); int n = uTime == 0. && uFrame < 2. ? 30 : 1;
        float w = uCurl*(.8 + .45*sin(uTime*.4 + uStart)) + .005*sin(uTime*1.1), u = .02*sin(uTime*.8 + 1.);
        for (int i = 0; i < n; i++) { float k = rnd(); vec2 p = s.xy;
          if (k < .012) { s.xy = vec2(0., .16*p.y); s.z = 0.; }
          else if (k < .86) { s.xy = vec2(.85*p.x + w*p.y, -w*p.x + .85*p.y + 1.6); s.z = mix(s.z, 1., .13); }
          else if (k < .93) { s.xy = vec2(.2*p.x - (.26 + uOpen + u)*p.y, .23*p.x + .22*p.y + 1.6); s.z = .25*s.z; }
          else { s.xy = vec2(-.15*p.x + (.28 + uOpen + u)*p.y, .26*p.x + .24*p.y + .44); s.z = .25*s.z + .3; } }
        outColor = s; }`,
    place: `void place(vec4 s, out vec2 p, out vec3 c){ int k = gl_VertexID % 8; float side = k < 3 ? 0. : k < 5 ? -1. : k < 6 ? 1. : k < 7 ? -1.75 : 1.8, near = k < 3 ? 1. : k < 6 ? .62 + .1*side : .42;
      float grow = 1. + .22*smoothstep(0., 45., uTime); vec2 q = s.xy*vec2(k < 5 || k == 6 ? 1. : -1., 1.)*.086*near; p = (rot(side*.2)*q + vec2(side*.42 - .04, -.47))*grow + vec2(0., .1*(grow - 1.));
      c = bright(uPhase + .12*side + .42*s.z + .03*s.y)*(k < 3 ? 1. : k < 6 ? .6 : .45); }`,
  });

  // --- Кривая дракона: полоска бумаги, сложенная много раз ------------------------------------
  polyline({
    id: 'dragon-curve', name: 'Кривая дракона', group: 'geometry', duration: 48, count: 8193,
    params: (s) => ({ s, turn: s.rand() * 6.28, side: s.rand() < 0.5 ? -1 : 1, fold: 0, x: null }),
    fill(a, t, p) {
      const n = 8192, fold = p.s.knob('fold', Math.PI / 2 * (t < 27 ? 0.2 + 0.8 * smooth(t / 27) : 1 + 0.045 * Math.sin((t - 27) * 0.33) ** 2 * -1));
      p.fold = fold;
      let x = 0, y = 0, dir = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0;
      for (let i = 0; i <= n; i++) {
        a[i * 4] = x; a[i * 4 + 1] = y;
        x += Math.cos(dir); y += Math.sin(dir);
        const j = i + 1; dir += (((j & -j) << 1) & j ? -1 : 1) * fold * p.side;
      }
      // держим фигуру в кадре: поворачиваем вдоль линии концов и вписываем
      const ang = -Math.atan2(a[n * 4 + 1], a[n * 4]) + 0.25 * Math.sin(t * 0.09 + p.turn), c = Math.cos(ang), s = Math.sin(ang);
      for (let i = 0; i <= n; i++) {
        const u = a[i * 4] * c - a[i * 4 + 1] * s, v = a[i * 4] * s + a[i * 4 + 1] * c; a[i * 4] = u; a[i * 4 + 1] = v;
        x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
      }
      const k = Math.min(1.6 / (x1 - x0), 0.92 / (y1 - y0)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, w = Math.max(0.0011, k * 0.3);
      for (let i = 0; i <= n; i++) { a[i * 4] = (a[i * 4] - mx) * k; a[i * 4 + 1] = (a[i * 4 + 1] - my) * k; a[i * 4 + 2] = p.s.phase + i / n * 0.8 + t * 0.006; a[i * 4 + 3] = w; }
    },
    facts: (p) => ['8 192 отрезка — 13 сложений пополам', `угол на сгибах ${Math.round(p.fold * 180 / Math.PI)}°`],
  });

  // --- Филлотаксис: каждое новое семя повёрнуто на один и тот же угол ----------------------------
  push({ id: 'phyllotaxis', name: 'Филлотаксис', group: 'geometry', duration: 48 }, {
    back: [FRAG + 'void main(){ outColor = vec4(palette(uPhase)*.02 + bright(uPhase + .5)*.05*exp(-dot(UV,UV)*9.), 1.); }'],
    seeds: [FRAG + `in float vHue, vAge, vRim; flat in vec2 vDir; void main(){ vec2 p = (gl_PointCoord - .5)*2.; p.y = -p.y; p = vec2(dot(p, vDir), dot(p, vec2(-vDir.y, vDir.x))); // x — наружу
        float d = length(vec2(p.x*.92, p.y*(1.12 + .5*max(p.x, 0.)))), a = smoothstep(.95, .86, d); if (a <= 0.) discard; vec3 n = normalize(vec3(p.x, p.y, sqrt(max(1. - d*d, 0.)) + .15)); vec2 l = vec2(dot(vec2(-.5,.65), vDir), dot(vec2(-.5,.65), vec2(-vDir.y, vDir.x)));
        float dif = max(dot(n, normalize(vec3(l, .7))), 0.); vec3 c = palette(vHue)*(.12 + .8*dif) + bright(vHue + .1)*(.12 + .42*pow(max(1. - d, 0.), 2.)*vRim) + vec3(1.,.96,.9)*pow(dif, 24.)*.22; outColor = vec4(c*a, a); }`,
      HEAD + `uniform float uAngle, uGrow, uCount; out float vHue, vAge, vRim; flat out vec2 vDir;
      void main(){ float id = uCount - 1. - float(gl_VertexID), n = id + fract(uGrow), a = -n*uAngle + mod(uGrow*2.39996323, 6.2831853), r = .0262*sqrt(n), j = floor(uGrow) - id; vDir = vec2(cos(a), sin(a)); vec2 p = r*vDir;
        vHue = uPhase + r*.62 + .07*sin(j*6.2831853/21.) + .05*sin(j*6.2831853/8.); vAge = n; vRim = .55 + .45*sin(r*16. - uTime*1.1) + uBass; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.);
        gl_PointSize = uRes.y*.0262*(1.5 + .55*smoothstep(0., 700., n))*smoothstep(0., 4., n); }`],
  }, (ctx, s) => {
    const GOLD = 2.39996323, n = 1700, start = s.rand() * 6.28;
    const angle = () => s.knob('uAngle', GOLD + 0.0042 * Math.sin(s.age * 0.17 + start) ** 3 + 0.0006 * Math.sin(s.age * 0.41));
    return {
      draw(out) { ctx.run('back', out.color); ctx.run('seeds', out.color, { uAngle: angle(), uGrow: 2000 + s.age * 5, uCount: n }, {}, { blend: 'over', points: n }); },
      facts: () => [`угол поворота ${(angle() * 180 / Math.PI).toFixed(3)}° (золотой — 137,508°)`.replace('.', ','), `${n.toLocaleString('ru')} семян`],
    };
  });

  // --- Арабский орнамент: из середины каждой стороны под одним углом выходят две линии ----------------
  plate({
    id: 'girih', name: 'Арабский орнамент', group: 'geometry', relief: 0.02, duration: 48,
    params: (s) => ({ uKind: Math.floor(s.rand() * 3), uTurn: s.rand() * 6.28, uZoom: 0.9 + s.rand() * 0.3 }),
    body: `uniform float uKind, uTurn, uZoom; const float PI = 3.14159265;
      vec2 hexCell(vec2 p, float a){ vec2 s = vec2(1., 1.7320508)*2.*a, u = p - s*round(p/s), v = p - s*.5 - s*round((p - s*.5)/s); return dot(u,u) < dot(v,v) ? u : v; }
      void main(){
        float zoom = (uKind < .5 ? 4.6 : uKind < 1.5 ? 7.4 : 9.5)*uZoom*(1. - .18*sin(uTime*.07)), n, h, big = 1.; vec2 p = rot(uTurn + uTime*.012)*UV*zoom + vec2(uTime*.05, uTime*.03), q;
        if (uKind < .5) { h = .8660254; q = hexCell(p, h); n = 6.; }
        else if (uKind < 1.5) { h = 1.2071068; vec2 c = p - 2.*h*round(p/(2.*h)); q = c; n = 8.; if (abs(c.x) + abs(c.y) > h*1.4142136) { q = rot(-PI*.25)*(abs(c) - h); n = 4.; h = .5; big = 0.; } }
        else { h = 1.8660254; vec2 c = hexCell(p, h); q = c; n = 12.; float a = atan(c.y, c.x), k = floor(a/(PI/3.)), b = (k + .5)*PI/3.; vec2 e = vec2(cos(b), sin(b)); if (dot(c, e) > h) { q = e*h/.8660254 - c; q = vec2(dot(q, e), dot(q, vec2(-e.y, e.x))); n = 3.; h = .28867513; big = 0.; } }
        float r = length(q), w = 2.*PI/n, a = atan(q.y, q.x); a = abs(a - w*round(a/w)); vec2 f = r*vec2(cos(a), sin(a));
        float th = uAngle + .3*sin(uTime*.19 + .35*length(UV)*2.); float d = dot(f - vec2(h, 0.), vec2(cos(th), sin(th)))*1.; // d < 0 — внутри звезды
        float px = zoom/uRes.y, b = .062, s = abs(d), band = smoothstep(b + px, b - px, s), edge = smoothstep(.014 + px, .004, abs(s - b)), side = smoothstep(.02 + px, 0., h - f.x)*0.;
        float in_ = step(d, 0.), rr = r/h, petal = in_*smoothstep(.0, .5, 1. - rr), rose = big*smoothstep(.02, -.02, r - h*.24*(1. + .12*cos(a*n)));
        float hue = uPhase + (in_ > .5 ? .1 + .22*rr + .12*big : .52 + .08*n/12.) + .3*rose; float dome = sqrt(max(1. - s*s/(b*b), 0.));
        float height = mix(.12*smoothstep(0., .3, s) , .32 + .12*dome, band) + .14*rose;
        outColor = vec4(height, mix(hue, uPhase + .8, band), mix((in_ > .5 ? .3 + .38*(1. - rr) : .3)*(.8 + .35*smoothstep(b, b + .3, s)), .62, band) + .15*rose, .2*edge + .26*rose*rose + .05*petal);
      }`,
    facts: (p) => [['шестиугольники', 'восьмиугольники и квадраты', 'двенадцатиугольники и треугольники'][p.uKind] + ' под узором', 'весь рисунок задан одним углом'],
  });

  // --- Кривая Гильберта: одна линия, которая проходит через все клетки ------------------------------------
  const TOP = 6, SIDE = 4 ** TOP, COPIES = 3;
  let HILBERT = null; // положения точек для каждого порядка, общий расчёт на все показы
  function hilbert() {
    if (HILBERT) return HILBERT;
    HILBERT = [];
    for (let o = 1; o <= TOP; o++) {
      const list = new Float32Array(SIDE * 2), n = 2 ** o;
      for (let i = 0; i < SIDE; i++) {
        let t = i >> (2 * (TOP - o)), x = 0, y = 0;
        for (let k = 1; k < n; k *= 2) {
          const rx = 1 & (t >> 1), ry = 1 & (t ^ rx);
          if (!ry) { if (rx) { x = k - 1 - x; y = k - 1 - y; } [x, y] = [y, x]; }
          x += k * rx; y += k * ry; t >>= 2;
        }
        list[i * 2] = (x + 0.5) / n; list[i * 2 + 1] = (y + 0.5) / n;
      }
      HILBERT.push(list);
    }
    // порядки чередуют поворот: приводим все к «старт слева внизу, финиш справа внизу»
    for (const l of HILBERT) if (l[(SIDE - 1) * 2] < 0.5) for (let i = 0; i < SIDE; i++) [l[i * 2], l[i * 2 + 1]] = [l[i * 2 + 1], l[i * 2]];
    return HILBERT;
  }
  polyline({
    id: 'hilbert', name: 'Кривая Гильберта', group: 'geometry', duration: 50, count: SIDE * COPIES,
    params: (s) => ({ s, turn: s.rand() * 6.28, level: 2 }),
    fill(a, t, p) {
      const H = hilbert(), at = p.s.knob('level', Math.min(TOP - 1, 1 + t / 8)), lo = Math.min(TOP - 2, Math.floor(at)), f = smooth((at - lo - 0.35) / 0.65), A = H[lo], B = H[lo + 1], n = SIDE * COPIES;
      p.level = lo + 1 + (f > 0.5 ? 1 : 0);
      const w = p.s.knob('wide', 0.15) / 2 ** (lo + 1 + f), ang = 0.07 * Math.sin(t * 0.08 + p.turn), c = Math.cos(ang), s = Math.sin(ang), k = 1.06;
      for (let i = 0; i < n; i++) {
        const j = i % SIDE, copy = Math.floor(i / SIDE) - 1, x = (A[j * 2] + (B[j * 2] - A[j * 2]) * f + copy - 0.5) * k, y = (A[j * 2 + 1] + (B[j * 2 + 1] - A[j * 2 + 1]) * f - 0.5) * k;
        const u = i / n * 9 - t * 0.22, pulse = Math.max(0, 1 - Math.abs(u - Math.round(u)) * 7);
        a[i * 4] = x * c - y * s; a[i * 4 + 1] = x * s + y * c; a[i * 4 + 2] = p.s.phase + i / n * 1.5 + 0.35 * pulse + t * 0.006; a[i * 4 + 3] = w * (0.62 + 0.5 * pulse * pulse);
      }
    },
    facts: (p) => [`порядок ${p.level}: ${(4 ** p.level).toLocaleString('ru')} клеток в каждом квадрате`],
  });

  // --- Плитки Труше ------------------------------------------------------------------------------------------
  plate({
    id: 'truchet', name: 'Плитки Труше', group: 'geometry', relief: 0.022, duration: 45,
    params: (s) => ({ uTurn: s.rand() * 6.28, uCells: 4.5 + s.rand() * 3 }),
    body: `uniform float uTurn, uCells;
      // высота трубки, цвет, бегущий свет, номер
      vec4 pipes(vec2 p, float wide, float k){ vec2 i = floor(p), f = p - i; vec3 h = hash3(vec3(i, 3. + k)); float beat = uTime*.11 + h.y, n = floor(beat), go = smoothstep(.86, 1., beat - n), par = mod(i.x + i.y, 2.);
        float o = hash3(vec3(i, 20. + k + n)).x < 1. - .5*uLuck ? 0. : 1., o2 = hash3(vec3(i, 21. + k + n)).x < 1. - .5*uLuck ? 0. : 1.; bool turn = o != o2; vec2 g = f - .5; if (turn && go > 0.) g = rot(go*1.5707963)*g; vec2 q = g; if (o > .5) q.x = -q.x; q += .5;
        bool near = q.x + q.y < 1.; vec2 c = near ? q : 1. - q; float r = length(c), d = abs(r - .5)/wide, a = atan(c.y, c.x)/1.5707963; float sg = (o > .5 ? 1. : -1.)*(par > .5 ? 1. : -1.); 
        float run = .5 + .5*cos(6.2831853*(a*sg*.5 + .25*sg - uTime*.32)); return vec4(d < 1. ? sqrt(1. - d*d) : 0., d, pow(run, 10.), h.z); }
      void main(){ vec2 p = rot(uTurn + uTime*.01)*UV; vec4 b = pipes(p*uCells*2.3 + 7. + uTime*.03, .17, 40.), a = pipes(p*uCells + uSeed + uTime*vec2(.07,.045), .19, 0.); float px = uCells/uRes.y/.19;
        float on = smoothstep(1. + px, 1. - px, a.y), bon = smoothstep(1. + px*2.5, 1. - px*2.5, b.y), wave = noise(vec3(p*1.6 + uSeed, uTime*.08)); float shade = 1. - .65*smoothstep(1.9, 1., a.y)*(1. - on);
        vec4 far = vec4(.12*b.x, uPhase + .08 + .3*wave, (.07 + .26*bon)*shade, .1*b.z*bon*shade), top = vec4(.3 + .5*a.x, uPhase + .5 + .45*wave, .32 + .6*a.x, .8*a.z*a.x*a.x + .1*a.x);
        outColor = mix(far, top, on); }`,
    facts: () => ['плитка всего одна, меняется только её поворот', 'время от времени плитки поворачиваются, и дороги перестраиваются'],
  });

  // --- Гармонограф: перо, которое качают четыре маятника --------------------------------------------------------
  // Под музыку частоты маятников относятся как два главных тона. Расстройку тогда не добавляем: её приносит сам звук
  const INTERVALS = [[1, 1, 'унисон'], [15, 16, 'малая секунда'], [8, 9, 'большая секунда'], [5, 6, 'малая терция'], [4, 5, 'большая терция'], [3, 4, 'кварта'], [32, 45, 'тритон'],
    [2, 3, 'квинта'], [5, 8, 'малая секста'], [3, 5, 'большая секста'], [9, 16, 'малая септима'], [8, 15, 'большая септима'], [1, 2, 'октава']];
  function pair(tones) {
    const [main, ...rest] = tones.filter((x) => x.level > 0.15);
    if (!main) return null;
    const apart = (x) => Math.max(x.hz, main.hz) / Math.min(x.hz, main.hz);
    const other = rest.find((x) => { const r = apart(x); return r < 1.5 || Math.abs(r / Math.round(r) - 1) > 0.012; }) || rest[0]; // кратная частота — чаще призвук той же ноты, а не вторая нота
    if (!other) return { ratio: 1, low: main.hz, high: 0 };
    let ratio = apart(other);
    while (ratio > 2.06) ratio /= 2; // лишние октавы созвучия не меняют, а линии от них сливаются
    return { ratio, low: Math.min(main.hz, other.hz), high: Math.max(main.hz, other.hz) };
  }
  function hearPair(p, t, audio) {
    const dt = Math.min(0.1, Math.max(0, t - p.last)), h = p.heard, go = (from, to, time) => from + (to - from) * (1 - Math.exp(-dt / time));
    p.last = t; p.sound = go(p.sound, audio.on ? 1 : 0, 0.4); p.loud = go(p.loud, audio.on ? Math.max(audio.bass, audio.mid) : 0, 0.15);
    if (!audio.on) { h.now = null; return; }
    const now = pair(audio.tones(6));
    h.quiet = now ? 0 : h.quiet + dt;
    if (h.quiet > 0.4) h.now = null; // в паузе остаётся последняя фигура
    if (!now) return;
    h.wait = Math.abs(now.ratio - h.next) < 0.02 ? h.wait + dt : 0; h.next = now.ratio;
    if (h.wait > 0.08 || !h.ratio) { h.now = now; h.goal = now.ratio; } // случайный призвук не должен сбивать узор
    h.ratio = h.ratio ? go(h.ratio, h.goal, Math.abs(h.goal - h.ratio) < 0.02 ? 0.35 : 0.12) : h.goal;
  }
  polyline({
    id: 'harmonograph', name: 'Гармонограф', group: 'geometry', duration: 45, count: 9000,
    params(s) {
      const R = (a, b) => a + s.rand() * (b - a), list = [[2, 3], [3, 4], [1, 2], [3, 5], [1, 3], [4, 5], [2, 5]], [m, n] = list[s.knob('ratio', Math.floor(s.rand() * 7), list.map((x) => x.join(' : ')))], off = s.knob('off', 1);
      return { s, m, n, last: 0, sound: 0, loud: 0, heard: { ratio: 0, goal: 1, next: 0, wait: 0, quiet: 0, now: null }, f: [m + off * R(-0.012, 0.012), n, n + off * R(-0.012, 0.012), m], p: [0, 1, 2, 3].map(() => R(0, 6.28)), a: [R(0.55, 0.75), R(0.25, 0.4), R(0.55, 0.75), R(0.25, 0.4)], v: [R(-0.09, 0.09), R(-0.13, 0.13), R(-0.09, 0.09), R(-0.13, 0.13)] };
    },
    fill(a, t, p, asp, audio) {
      hearPair(p, t, audio);
      const n = 9000, len = 330 / Math.max(p.m, p.n), mix = p.heard.ratio ? p.sound : 0, high = 330 / len, low = high / (p.heard.ratio || 1), f = p.f.map((v, i) => v + ((i % 3 ? high : low) - v) * mix);
      const shown = Math.max(mix, Math.min(1, 0.03 + t / 14)) * n, size = 0.47 * (1 - 0.22 * mix * (1 - p.loud)), phi = p.p.map((v, i) => v + p.v[i] * t);
      for (let i = 0; i < n; i++) {
        const u = i / n * len, fall = Math.exp(-u * p.s.knob('fall', 1.5) / len);
        a[i * 4] = size * Math.min(asp * 0.8, 1.5) * fall * (p.a[0] * Math.sin(f[0] * u + phi[0]) + p.a[1] * Math.sin(f[1] * u + phi[1]));
        a[i * 4 + 1] = size * fall * (p.a[2] * Math.sin(f[2] * u + phi[2]) + p.a[3] * Math.sin(f[3] * u + phi[3]));
        a[i * 4 + 2] = p.s.phase + 0.75 * i / n + t * 0.008; a[i * 4 + 3] = i < shown ? 0.0018 : 0;
      }
    },
    facts(p) {
      if (p.sound < 0.5) return [`отношение частот ${p.m} : ${p.n}, чуть расстроенное`];
      const now = p.heard.now, hz = (x) => `${KIT.note(x)} (${Math.round(x).toLocaleString('ru')} Гц)`;
      if (!now) return ['Тишина: осталась последняя фигура'];
      if (!now.high) return [`Звучит один тон: ${hz(now.low)}`];
      const cents = (x) => 1200 * Math.log2(now.ratio / (x[1] / x[0])), best = INTERVALS.reduce((a, b) => (Math.abs(cents(b)) < Math.abs(cents(a)) ? b : a)), off = Math.round(Math.abs(cents(best)));
      return [`Два главных тона: ${hz(now.low)} и ${hz(now.high)}`, `Созвучие: ${best[2]}, ${best[0]} : ${best[1]}`, off < 4 ? 'Интервал чистый' : `Отличие от чистого: ${off} % полутона`];
    },
  });

  // --- Отображение Гумовского — Миры ------------------------------------------------------------------------------
  particles({
    id: 'mira', name: 'Отображение Гумовского — Миры', group: 'flow', duration: 48, keep: 0.95, repeat: 2, gain: 1.2, gamma: 1.2, bright: 1.7, count: [1024, 384], warmup: 40,
    params: (s) => ({ uM: [-0.496, 0.31, -0.8, -0.22, 0.16, -0.55, 0.72][Math.floor(s.rand() * 7)] }),
    update: `uniform float uM; float g(float x, float m){ return m*x + 2.*(1. - m)*x*x/(1. + x*x); }
      void main(){ vec4 s = SELF; seedRandom(); float m = uM + .022*sin(uTime*.09); int n = 1; if ((uTime == 0. && uFrame < 2.) || rnd() < .004 || dot(s.xy, s.xy) > 4e3) { float r = 14.*rnd(); s = vec4(r*normalize(disc() + 1e-4), r, 0.); n = 30; }
        for (int i = 0; i < n; i++) { float x = s.y + .008*(1. - .05*s.y*s.y)*s.y + g(s.x, m); s.y = -s.x + g(x, m); s.x = x; } outColor = s; }`,
    place: 'void place(vec4 s, out vec2 p, out vec3 c){ p = rot(uTime*.02)*(s.xy - vec2(1.5, 0.))*.029; c = bright(uPhase + .045*s.z + .012*length(s.xy) + uTime*.005); }',
  });

  // --- Мыльная плёнка: цвет зависит только от толщины ---------------------------------------------------------------
  plate({
    id: 'soap', name: 'Мыльная плёнка', group: 'wave', duration: 45, part: 0.6,
    params: (s) => ({ uThick: 330 + s.rand() * 170, uTurn: (s.rand() - 0.5) * 0.7 }),
    body: `uniform float uThick, uTurn;
      vec3 film(float d){ vec3 c = vec3(0); for (int i = -2; i <= 2; i++) { vec3 l = vec3(630., 535., 450.) + float(i)*13.; vec3 s = sin(6.2831853*1.33*d/l); c += s*s; } return c/5.; }
      float thick(vec2 p){ float t = uTime*.055; vec2 q = vec2(fbm(p*1.1, t, 4), fbm(p*1.1 + 5.2, t + 1.3, 4)), r = vec2(fbm(p*1.3 + 2.6*q + 1.7, t*1.5, 5), fbm(p*1.3 + 2.6*q + 8.3, t*1.3, 5)); return fbm(p*vec2(1., 1.5) + uFold*r, t*.8, 6) + .4*q.y; }
      void main(){ vec2 u = rot(uTurn)*UV; float f = thick(u + uSeed), d = uThick*(1. - 1.05*u.y) + 420.*f; float thin = smoothstep(0., 110., d); d = max(d, 6.);
        float e = .004; vec2 g = vec2(thick(u + uSeed + vec2(e,0)) - f, thick(u + uSeed + vec2(0,e)) - f)/e; vec3 N = normalize(vec3(-g*.1, 1.)), L = normalize(vec3(-.45, .6, .7)); float dif = .55 + .5*max(dot(N, L), 0.), sp = pow(max(dot(N, normalize(L + vec3(0,0,1))), 0.), 60.);
        vec3 c = film(d); c = pow(c, vec3(1.3)); c = mix(vec3(dot(c, vec3(.33))), c, .82); c = max(c, 0.)*dif*mix(.25, 1., thin)*(.62 + .2*uBass); c = mix(c, c*(.4 + bright(uPhase + .4)), .25); c += sp*.05; outColor = vec4(c*(1.05 - .5*dot(UV,UV)), 1.); }`,
    facts: (p) => [`толщина в середине кадра около ${Math.round(p.uThick)} нм — в ${Math.round(75000 / p.uThick)} раз тоньше волоса`, 'сверху плёнка тоньше: вода стекает вниз'],
  });

  // --- Ночной океан -----------------------------------------------------------------------------------------------------
  plate({
    id: 'ocean', name: 'Ночной океан', group: 'wave', duration: 48, part: 0.75,
    params: (s) => ({ uMoonX: (s.rand() - 0.5) * 0.9, uMoonY: 0.2 + s.rand() * 0.12, uSwell: 0.75 + s.rand() * 0.6 }),
    body: ` uniform float uSwell;
      float sea(vec2 p, int n){ float a = uSeed.x, f = .55, s = 1.1, w = 1., v = 0., t = 0.; for (int i = 0; i < n; i++) { vec2 d = vec2(sin(a), cos(a)); float x = dot(d, p)*f + uTime*s + a, e = exp(sin(x) - 1.); p -= d*e*cos(x)*w*.3; v += e*w; t += w; w *= .8; f *= 1.2; s *= 1.075; a += 1232.399; } return v/t; }
      vec3 moonDir(){ return normalize(vec3(uMoonX, uMoonY, 1.)); }
      vec3 sky(vec3 d, bool full){ float y = max(d.y, 0.); vec3 c = mix(bright(uPhase + .3)*.085, palette(uPhase + .05)*.05 + .002, smoothstep(0., .38, y)); float m = dot(d, moonDir()); vec3 lit = mix(vec3(1.,.96,.88), bright(uPhase + .4), .25);
        c += lit*(.09*pow(max(m, 0.), 60.) + .035*pow(max(m, 0.), 7.)); vec2 q = d.xz/(y + .13); float cl = fbm(q*.55 + uSeed + uTime*.008, uTime*.012, full ? 6 : 3), k = smoothstep(.0, .42, cl)*smoothstep(0., .1, y);
        if (full) { vec3 p = d*130., i = floor(p), h = hash3(i); if (h.z < .025) c += .55*h.x*exp(-dot(p - i - .5, p - i - .5)*22.)*(1. - k)*smoothstep(.02, .2, y); float r = acos(min(m, 1.)), disc_ = smoothstep(.047, .0445, r); c += lit*disc_*.8*(.72 + .5*fbm((d.xy - moonDir().xy)*42., 2., 4))*(1. - .75*k); }
        return mix(c, bright(uPhase + .32)*.035 + lit*.34*pow(max(m, 0.), 24.)*(1. - .55*k), k*.75); }
      void main(){ vec3 rd = normalize(vec3(UV.x, UV.y - .02 + .012*sin(uTime*.3), 1.05)); rd.xy = rot(.012*sin(uTime*.23))*rd.xy; vec3 c; float H = 1.15*uSwell, up = 1.75 + .12*sin(uTime*.35); vec3 ro = vec3(uTime*.12, up, uTime*.5);
        if (rd.y > -.0025) c = sky(rd, true);
        else { float t = (up)/-rd.y, near = (up)/-rd.y, end = (up + H)/-rd.y; for (int i = 0; i < 44; i++) { vec3 p = ro + rd*t; float h = (sea(p.xz, 9) - 1.)*H; if (p.y - h < .004*t || t > end) break; t += max((p.y - h)*.75, .002*t); } t = clamp(t, near, end);
          vec3 p = ro + rd*t; float e = max(.012, t*.0016); int n = t < 18. ? 24 : t < 60. ? 18 : 13; float a = sea(p.xz, n), b = sea(p.xz + vec2(e,0), n), d = sea(p.xz + vec2(0,e), n); vec3 N = normalize(vec3(-(b - a)*H/e, 1., -(d - a)*H/e)); float fade = 1./(1. + t*t*.0006); N = normalize(mix(vec3(0,1,0), N, .25 + .75*fade));
          vec3 r = reflect(rd, N); r.y = abs(r.y); float fr = .03 + .97*pow(1. - max(dot(-rd, N), 0.), 5.); vec3 lit = mix(vec3(1.,.96,.88), bright(uPhase + .4), .25); float m = max(dot(r, moonDir()), 0.);
          c = sky(r, false)*fr*1.25 + palette(uPhase + .12)*.012 + bright(uPhase + .18)*.05*pow(max(a, 0.), 3.)*fade*(1. + 2.*uBass); c += lit*(pow(m, 420.)*2.6 + pow(m, 60.)*.12)*(.25 + fr); c = mix(c, sky(normalize(vec3(rd.x, .004, rd.z)), false), 1. - exp(-t*t*.00009)); }
        outColor = vec4(min(c*1.55, 6.), 1.); }`,
    facts: () => ['каждая точка воды — сумма двух десятков бегущих волн'],
  });
})();
