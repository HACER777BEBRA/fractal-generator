// Живые сообщества: эпидемия, муравьи, империи, эволюция, иммунитет. Считаются на процессоре.
(function () {
  'use strict';
  const { FRAG, NOISE, LIT, BICUBIC, swap, push, figures, strokes, sprites } = KIT;
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ru = (v) => v.toLocaleString('ru');
  const apart = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); }; // расстояние по кругу 0..1

  // --- Эпидемия: города, дороги и вирус, который меняется -------------------------------------------------------------
  // Человек: 0 здоров, 1 болен. guard — самый новый штамм, к которому есть иммунитет
  push({ id: 'epidemic', name: 'Эпидемия', group: 'life', duration: 60 }, {
    back: [FRAG + NOISE + `uniform sampler2D uTex; void main(){ vec2 u = UV; float h = fbm(u*2.6 + uSeed, 3., 6), l = abs(fract(h*14.) - .5), line = smoothstep(.06, .0, l/max(fwidth(h*14.), 1e-4)*.06); vec4 g = texture(uTex, gl_FragCoord.xy/uRes);
      vec3 c = palette(uPhase + .06 + .1*h)*(.05 + .05*h) + bright(uPhase + .1)*.018*line; outColor = vec4(c + g.rgb*.55/(1. + .5*max(g.r, max(g.g, g.b))), 1.); }`],
    road: strokes('vec3 c = bright(uPhase + .1)*(.1 + .1*smoothstep(r, 0., dist)); outColor = vec4(c*cover, cover)*.8;'),
    haze: sprites('float v = exp(-dot(u, u)*4.)*max(1. - dot(u, u), 0.); outColor = vec4(bright(uPhase + vB.x)*v*vB.y, 0.);'),
    fade: [KIT.FADE],
    people: sprites(`float r = length(u), a = smoothstep(.95, .95 - 2.*pix, r); vec3 c = vB.y > .5 ? bright(uPhase + vB.x)*(1.15 + .5*uBass) : vB.y > .25 ? bright(uPhase + vB.x)*.2 : mix(bright(uPhase + .1), vec3(1), .3)*.45; outColor = vec4(c*a, a);`),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, R = (a, b) => a + s.rand() * (b - a), want = s.knob('many', 24), N = 6500, city = [], roads = [];
    for (let t = 0; city.length < want && t < 9000; t++) { const r = 0.024 + 0.062 * Math.pow(s.rand(), 2.2) * (city.length < 4 ? 1.3 : 0.8), c = { x: R(-0.5, 0.5) * (asp - 0.14), y: R(-0.43, 0.43), r, ways: [] }; if (city.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > (o.r + r) * 1.15 + 0.045)) city.push(c); }
    const far = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    city.forEach((a, i) => city.forEach((b, j) => { // дорога есть, если между городами не стоит третий
      if (j <= i || city.some((c) => c !== a && c !== b && far(a, c) + far(b, c) < far(a, b))) return;
      const l = Math.sqrt(far(a, b)), k = R(-0.16, 0.16), road = { a: i, b: j, l, x: (a.x + b.x) / 2 - (b.y - a.y) * k, y: (a.y + b.y) / 2 + (b.x - a.x) * k }; a.ways.push(road); b.ways.push(road); roads.push(road);
    }));
    const on = (w, u) => { const v = 1 - u, a = city[w.a], b = city[w.b]; return [v * v * a.x + 2 * u * v * w.x + u * u * b.x, v * v * a.y + 2 * u * v * w.y + u * u * b.y]; };
    const lines = figures(ctx, roads.length * 16 + 1), dots = figures(ctx, N), haze = figures(ctx, 1200); let m = 0;
    for (const w of roads) for (let k = 0; k < 16; k++) lines.put(m++, ...on(w, k / 16), 0.0013, 0, ...on(w, (k + 1) / 16), 0.0013, 0);
    lines.send();
    const glow = ctx.target(Math.round(ctx.w / 4), Math.round(ctx.h / 4)); ctx.clear(glow);
    const total = city.reduce((v, c) => v + c.r * c.r, 0), folk = [], CELL = 0.02, cols = Math.ceil(asp / CELL) + 1, rows = Math.ceil(1 / CELL) + 1, sick = new Uint16Array(cols * rows), strain = new Int32Array(cols * rows);
    const spot = (p) => { const c = city[p.home], a = R(0, TAU), r = Math.sqrt(s.rand()) * c.r; p.tx = c.x + Math.cos(a) * r; p.ty = c.y + Math.sin(a) * r; };
    city.forEach((c, i) => { for (let k = Math.round(N * c.r * c.r / total); k > 0 && folk.length < N; k--) { const p = { home: i, way: null, u: 0, ill: 0, until: 0, kind: 0, guard: -1, fade: 0, pace: R(0.00018, 0.0005) }; spot(p); p.x = p.tx; p.y = p.ty; spot(p); folk.push(p); } });
    const hue = (k) => 0.42 + k * 0.23, at = (p) => clamp(Math.floor((p.y + 0.5) / CELL), 0, rows - 1) * cols + clamp(Math.floor((p.x + asp / 2) / CELL), 0, cols - 1);
    let top = -1, ill = 0, peak = 0, quiet = 0; const catches = (p, k, t) => { p.ill = 1; p.kind = k; p.until = t + R(3, 5.5); };
    const outbreak = (t) => { top++; const c = Math.floor(s.rand() * city.length), near = folk.filter((p) => p.home === c && !p.way); for (let i = 0; i < 6 && near.length; i++) catches(near[Math.floor(s.rand() * near.length)], top, t); };
    return {
      step(t) {
        const trips = 0.0011 * s.knob('trips', 1), power = 0.0011 * s.knob('catch', 1), change = 0.0004 * s.knob('change', 1); sick.fill(0); ill = 0;
        for (const p of folk) if (p.ill) { const c = at(p); sick[c]++; if (sick[c] === 1 || s.rand() < 1 / sick[c]) strain[c] = p.kind; ill++; }
        peak = Math.max(peak, ill); quiet = ill ? 0 : quiet + 1; if (quiet > 80) { quiet = 0; outbreak(t); }
        for (const p of folk) {
          if (p.way) { p.u += p.speed; const q = Math.min(p.u, 1), w = p.way, [x, y] = on(w, p.back ? 1 - q : q); p.x = x + (p.back ? 0.0014 : -0.0014); p.y = y + (p.back ? 0.0014 : -0.0014); if (p.u >= 1) { p.home = p.back ? w.a : w.b; p.way = null; spot(p); } } else {
            const dx = p.tx - p.x, dy = p.ty - p.y, l = Math.hypot(dx, dy); if (l < 0.002) spot(p); else { p.x += dx / l * p.pace; p.y += dy / l * p.pace; }
            if (s.rand() < trips) { const ways = city[p.home].ways; if (ways.length) { p.way = ways[Math.floor(s.rand() * ways.length)]; p.back = p.way.b === p.home; p.u = 0; p.speed = 0.0014 / p.way.l * R(0.8, 1.2); } }
          }
          if (p.ill) { if (t > p.until) { p.ill = 0; p.guard = Math.max(p.guard, p.kind); p.fade = t + R(20, 45); } continue; }
          if (p.guard >= 0 && t > p.fade) p.guard = -1; // иммунитет забывается
          const c = at(p); if (sick[c] && strain[c] > p.guard && s.rand() < power * sick[c]) { let k = strain[c]; if (s.rand() < change) k = ++top; catches(p, k, t); }
        }
      },
      draw(out) {
        let h = 0; folk.forEach((p, i) => { const mark = p.ill ? 1 : p.guard >= 0 ? 0.4 : 0; dots.put(i, p.x, p.y, 0, p.ill ? 0.0031 : 0.0019, hue(p.ill ? p.kind : p.guard), mark, 0, 0); if (p.ill && h < haze.max && (i + Math.floor(s.age * 60)) % 5 === 0) haze.put(h++, p.x, p.y, 0, 0.03, hue(p.kind), 0.011, 0, 0); });
        ctx.run('fade', glow, {}, {}, { blend: 'fade', keep: 0.965 }); if (h) ctx.run('haze', glow, {}, { uState: haze.send() }, { blend: 'add', tris: h * 6 });
        ctx.run('back', out.color, { uSeed: s.seed }, { uTex: glow }); ctx.run('road', out.color, {}, { uState: lines.tex }, { blend: 'over', tris: m * 6 });
        ctx.run('people', out.color, {}, { uState: dots.send() }, { blend: 'over', tris: folk.length * 6 });
      },
      facts: () => [`болеют ${ru(ill)} из ${ru(folk.length)}, больше всего было ${ru(peak)}`, `штаммов появилось: ${top + 1}`],
    };
  });

  // --- Муравьиные тропы: метка на земле важнее памяти --------------------------------------------------------------------
  push({ id: 'ants', name: 'Муравьиные тропы', group: 'life', duration: 58 }, {
    ground: [FRAG + NOISE + BICUBIC + `uniform sampler2D uTex; uniform vec4 uFood[6], uStone[10]; uniform vec2 uNest;
      void main(){ vec2 u = UV, q = gl_FragCoord.xy/uRes; vec4 f = bicubic(uTex, q); float n = fbm(u*5. + uSeed, 1., 5), g = noise(vec3(u*120., 1.)), hot = log(1. + max(f.x, 0.)*1.3), cold = log(1. + max(f.y, 0.));
        vec3 c = palette(uPhase + .8 + .12*n)*(.14 + .1*n + .025*g) + .006; c += palette(uPhase + .15)*.12*cold; c += bright(uPhase + .42 + .07*hot)*(.11*hot + .1*hot*hot)*(1. + uBass);
        for (int i = 0; i < 10; i++) { vec4 s = uStone[i]; if (s.z <= 0.) continue; vec2 d = u - s.xy; float r = length(d); if (r > s.z*1.8 + .011) continue; float e = s.z*(1. + .22*noise(vec3(d/s.z*1.3, s.w))), k = 1. - r/e; c *= 1. - .6*smoothstep(e*1.25, e*.9, length(d - vec2(.006, -.008))); if (k > 0.) { vec2 m = d/e; float l = max(dot(normalize(vec3(m*1.1 + .25*vec2(noise(vec3(d*50., 2.)), noise(vec3(d*50., 5.))), sqrt(max(1. - dot(m, m), 0.)) + .25)), normalize(vec3(-.6, .7, .6))), 0.); c = mix(c, mix(palette(uPhase + .15), vec3(.3), .6)*(.06 + .42*l), smoothstep(0., .04, k)); } }
        for (int i = 0; i < 6; i++) { vec4 s = uFood[i]; float r = length(u - s.xy), e = s.z*sqrt(s.w); if (r < s.z*1.5 && s.w > 0.) { vec2 p = (u - s.xy)*120., b = floor(p); float v = 9.; vec2 w = vec2(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = b + vec2(x, y), o = k + .15 + .7*hash3(vec3(k, float(i))).xy; float in_ = length(o/120.); if (in_ < e && length(p - o) < v) { v = length(p - o); w = p - o; } }
          c += bright(uPhase + .46)*.08*exp(-r*r/(e*e + 1e-5)*1.5); if (v < .52) c = bright(uPhase + .46)*(.35 + .7*max(dot(w, vec2(-.7, .8)) + .45 - v*.4, 0.)); } }
        float r = length(u - uNest), m = r + .006*noise(vec3(u*40., 2.)); float mound = smoothstep(.06, .02, m); vec2 dir = (u - uNest)/max(r, .001); c = mix(c, palette(uPhase + .85)*(.22 + .16*dot(dir, vec2(-.6, .75)) + .1*g), mound*.85); c *= smoothstep(.007, .013, m);
        outColor = vec4(max(c, 0.), 1.); }`],
    ant: sprites(`float leg = 0.; for (float k = -1.; k < 2.; k++) { float x = u.x + .02 - k*.2 - k*abs(u.y)*.45 - .09*sin(uTime*26. + vB.y*20. + k*2.)*sign(u.y); leg = max(leg, smoothstep(.07, .02, abs(x))*step(abs(u.y), .55)); }
      float a = min(length((u - vec2(-.48, 0.))*vec2(1., 1.45)) - .32, min(length((u - vec2(.03, 0.))*vec2(1., 1.6)) - .2, length(u - vec2(.42, 0.)) - .19)); float m = max(smoothstep(pix, -pix, a), leg*.7*step(pix, .25)); vec3 c = mix(palette(uPhase + .1)*.03 + .004, bright(uPhase + .1)*.3, smoothstep(.0, -.3, a)*.8 + .1);
      if (vB.x > .5) { float b = smoothstep(.27, .2, length(u - vec2(.72, 0.))); c = mix(c, bright(uPhase + .46), b); m = max(m, b); } outColor = vec4(c*m, m);`),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, H = 216, W = Math.round(H * asp), N = 3200, R = (a, b) => a + s.rand() * (b - a); let F = new Float32Array(W * H), G = new Float32Array(W * H); const E = new Float32Array(W * H), a = new Float32Array(W * H * 4), uNew = ctx.data(W, H, a), field = ctx.target(W, H, { full: true, linear: true }), bugs = figures(ctx, N);
    const nest = [R(-0.2, 0.2) * asp, R(-0.18, 0.18)], stones = [], food = [];
    for (let t = 0; stones.length < 9 && t < 400; t++) { const r = R(0.022, 0.065), x = R(-0.47, 0.47) * asp, y = R(-0.44, 0.44); if (Math.hypot(x - nest[0], y - nest[1]) > r + 0.13 && stones.every((o) => Math.hypot(o[0] - x, o[1] - y) > o[2] + r + 0.05)) stones.push([x, y, r, R(0, 90)]); }
    const place = (p, t) => { for (let k = 0; k < 200; k++) { const x = R(-0.46, 0.46) * asp, y = R(-0.42, 0.42), d = Math.hypot(x - nest[0], y - nest[1]); if (d > 0.27 && d < 0.95 && stones.every((o) => Math.hypot(o[0] - x, o[1] - y) > o[2] + 0.055) && food.every((o) => o === p || o.left <= 0 || Math.hypot(o.x - x, o.y - y) > 0.2)) { p.x = x; p.y = y; p.all = p.left = Math.round(R(500, 1500) * s.knob('meal', 1)); p.r = 0.02 + 0.016 * Math.sqrt(p.all / 1000); p.born = t; return; } } };
    const want = s.knob('many', 4); for (let i = 0; i < want; i++) { const p = { left: 0 }; food.push(p); place(p, 0); }
    const ant = Array.from({ length: N }, () => ({ x: nest[0], y: nest[1], a: R(0, TAU), load: 0, home: false, far: 0, patience: R(300, 1100), wait: R(0, 360), luck: s.rand(), sway: R(0, 9) }));
    let brought = 0, eaten = 0, tick = 0;
    const cell = (x, y) => clamp(Math.floor((y + 0.5) * H), 0, H - 1) * W + clamp(Math.floor((x / asp + 0.5) * W), 0, W - 1), smell = (p, d) => { const x = p.x + Math.cos(p.a + d) * 0.022, y = p.y + Math.sin(p.a + d) * 0.022; return Math.abs(x) > asp / 2 || Math.abs(y) > 0.5 ? 0 : F[cell(x, y)]; };
    const turn = (p, goal, k) => { let d = (goal - p.a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; p.a += clamp(d, -k, k); };
    return {
      step(t) {
        const dry = 1 - 0.012 * s.knob('dry', 1), nose = s.knob('nose', 1);
        for (const p of ant) {
          if (p.wait > 0) { p.wait--; continue; } p.sway += 0.03; const hx = nest[0] - p.x, hy = nest[1] - p.y, hd = Math.hypot(hx, hy);
          if (p.home) { turn(p, Math.atan2(hy, hx) + 0.55 * Math.sin(p.x * 13 + s.seed[0]) * Math.cos(p.y * 11 + s.seed[1]) * Math.min(1, hd * 5), 0.16); p.a += R(-0.12, 0.12); if (p.load) { F[cell(p.x, p.y)] += 0.55 * Math.exp(-p.far * 0.0028); p.far++; }
            if (hd < 0.014) { if (p.load) brought++; p.home = false; p.load = 0; p.a += Math.PI + R(-0.5, 0.5); p.patience = R(300, 1100); p.wait = 6; } } else {
            const f = smell(p, 0), l = smell(p, 0.6), r = smell(p, -0.6), best = Math.max(f, l, r); if (best > 0.03 / nose && p.luck > 0.06) { if (l > f && l > r) p.a += 0.24; else if (r > f && r > l) p.a -= 0.24; p.a += R(-0.1, 0.1); if (hd > 0.02) turn(p, Math.atan2(-hy, -hx), 0.03); } else p.a += R(-0.17, 0.17) + 0.02 * Math.sin(p.sway);
            E[cell(p.x, p.y)] += 0.012; if (--p.patience < 0) p.home = true;
            for (const o of food) if (o.left > 0 && t - o.born > 0.8 && (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < (o.r * Math.sqrt(o.left / o.all) + 0.006) ** 2) { o.left--; p.load = 1; p.home = true; p.far = 0; p.a += Math.PI; if (o.left <= 0) { eaten++; o.next = t + 2.5; } break; }
          }
          for (const o of stones) { const dx = p.x - o[0], dy = p.y - o[1], d = Math.hypot(dx, dy), e = o[2] * 1.12 + 0.004; if (d < e) { p.x = o[0] + dx / d * e; p.y = o[1] + dy / d * e; const n = Math.atan2(dy, dx), side = Math.sin(p.a - n) >= 0 ? 1 : -1; p.a = n + side * 1.45; } }
          const v = p.load ? 0.0019 : 0.0023; p.x += Math.cos(p.a) * v; p.y += Math.sin(p.a) * v;
          if (Math.abs(p.x) > asp / 2 - 0.006) { p.x = clamp(p.x, -asp / 2 + 0.007, asp / 2 - 0.007); p.a = Math.PI - p.a; } if (Math.abs(p.y) > 0.494) { p.y = clamp(p.y, -0.493, 0.493); p.a = -p.a; }
        }
        for (const o of food) if (o.left <= 0 && t > o.next) place(o, t);
        if (++tick % 2) return; const k = 0.03; // след расплывается и выдыхается
        for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = F[i]; G[i] = (c + k * ((x ? F[i - 1] : c) + (x < W - 1 ? F[i + 1] : c) + (y ? F[i - W] : c) + (y < H - 1 ? F[i + W] : c) - 4 * c)) * dry; if (G[i] > 14) G[i] = 14; E[i] *= 0.99; }
        [F, G] = [G, F];
      },
      draw(out) {
        for (let i = 0, j = 0; i < W * H; i++, j += 4) { a[j] = F[i]; a[j + 1] = E[i]; } ctx.write(uNew, a); ctx.run('copy', field, {}, { uTex: uNew });
        const uFood = new Float32Array(24), uStone = new Float32Array(40); food.forEach((o, i) => { if (o.left > 0) uFood.set([o.x, o.y, o.r, o.left / o.all * clamp((s.age - o.born) / 0.8, 0.01, 1)], i * 4); }); stones.forEach((o, i) => uStone.set(o, i * 4));
        ctx.run('ground', out.color, { uSeed: s.seed, uNest: nest, uFood: { vec4: uFood }, uStone: { vec4: uStone } }, { uTex: field });
        ant.forEach((p, i) => bugs.put(i, p.x, p.y, p.a, p.wait > 0 ? 0 : 0.0068, p.load, p.luck, 0, 0)); ctx.run('ant', out.color, {}, { uState: bugs.send() }, { blend: 'over', tris: N * 6 });
      },
      facts: () => [`в гнездо принесено ${ru(brought)}`, `находок съедено до конца: ${eaten}`],
    };
  });
  SCENES[SCENES.length - 1].programs.copy = [FRAG + 'uniform sampler2D uTex; void main(){ outColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }'];

  // --- Война империй: сила тает с расстоянием от столицы ------------------------------------------------------------------
  push({ id: 'empires', name: 'Война империй', group: 'life', duration: 60 }, {
    blur: [FRAG + 'uniform sampler2D uTex, uNew; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 o = texelFetch(uTex, p, 0), n = texelFetch(uNew, p, 0); outColor = vec4(n.x, n.y, mix(o.z, n.z, .1), 1.); }'],
    look: [FRAG + NOISE + `uniform sampler2D uTex, uLand, uTone;
      void main(){ vec2 u = UV, q = gl_FragCoord.xy/uRes; ivec2 dim = textureSize(uTex, 0); vec2 p = q*vec2(dim) + .35*vec2(noise(vec3(u*60., 1.)), noise(vec3(u*60., 4.))) - .5, b = floor(p); float own[9], w[9]; float fire = 0., all = 0.;
        for (int k = 0; k < 9; k++) { vec2 c = b + vec2(k % 3, k/3) - (1. - step(.5, p - b)); vec4 t = texelFetch(uTex, clamp(ivec2(c), ivec2(0), dim - 1), 0); vec2 d = p - c; own[k] = t.x; w[k] = exp(-dot(d, d)*1.5); fire += t.z*w[k]; all += w[k]; }
        float one = 0., two = 0., who = 0.; for (int k = 0; k < 9; k++) { float v = 0.; bool first = true; for (int j = 0; j < 9; j++) if (own[j] == own[k]) { v += w[j]; if (j < k) first = false; } if (!first) continue; if (v > one) { two = one; one = v; who = own[k]; } else two = max(two, v); }
        fire /= all; float edge = smoothstep(.55, .0, (one - two)/all), h = texture(uLand, q).x + .012*fbm(u*26. + uSeed, 2., 3), hx = texture(uLand, q + vec2(.004, 0.)).x - h, hy = texture(uLand, q + vec2(0., .006)).x - h, sea = smoothstep(.004, -.004, h);
        vec4 tone = texelFetch(uTone, ivec2(who, 0), 0); vec3 flag = bright(uPhase + tone.x) + .1; float lit = clamp(1. + 7.*(hx*.8 - hy), .45, 1.7), peak = smoothstep(.2, .36, h);
        vec3 c = who < .5 ? mix(palette(uPhase + .8), vec3(.25), .5)*.12 : flag*(.2 + .16*tone.y); c *= lit*(1. - .3*peak); c = mix(c, vec3(.45)*lit*(1. + .8*fbm(u*16., 2., 4)), peak*.22);
        c = mix(c, who < .5 ? c : bright(uPhase + tone.x)*.75, edge*.8); c += (bright(uPhase + .45)*.7 + .3)*fire*(.6 + 1.2*edge)*(1. + uBass);
        vec3 deep = palette(uPhase + .07)*.09 + bright(uPhase + .1)*(.02 + .1*exp(h*45.) + .012*smoothstep(.7, 1., sin(h*150. + uTime*.8))*exp(h*12.)); outColor = vec4(mix(c, deep, sea), 1.); }`],
    town: sprites('float r = length(u), a = smoothstep(.62, .5, r), ring = smoothstep(.12, .04, abs(r - .8)); vec3 c = mix(bright(uPhase + vB.x), vec3(1), .6)*1.3; outColor = vec4(c*a + bright(uPhase + vB.x)*ring + c*.12*exp(-r*r*3.)*(1. - min(r, 1.)), max(a, ring));'),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, H = 150, W = Math.round(H * asp), n = W * H, own = new Uint8Array(n), heat = new Float32Array(n), a = new Float32Array(n * 4), land = new Float32Array(n), rough = new Float32Array(n), R = (x, y) => x + s.rand() * (y - x), waves = Array.from({ length: 34 }, (_, i) => { const f = 2.2 * Math.pow(1.13, i), q = R(0, TAU); return [Math.cos(q) * f, Math.sin(q) * f, R(0, TAU), 0.42 / Math.pow(f, 0.95)]; });
    for (let i = 0, j = 0; i < n; i++, j += 4) { const x = (i % W + 0.5) / H - asp / 2, y = (Math.floor(i / W) + 0.5) / H - 0.5; let v = 0.2 - 0.5 * Math.pow(Math.max(Math.abs(x) / asp, Math.abs(y)) * 2, 7); for (const [p, q, c, k] of waves) v += k * Math.sin(p * x + q * y + c); land[i] = v; }
    const order = land.slice().sort(), sea = s.knob('sea', 0.36), level = order[Math.floor(n * sea)], high = 0.2 / (order[Math.floor(n * (1 - (1 - sea) * 0.16))] - level); // горами становится шестая часть суши
    for (let i = 0; i < n; i++) { const v = land[i] = (land[i] - level) * high; rough[i] = clamp(1.1 - Math.max(0, v - 0.16) * 4, 0.12, 1); a[i * 4] = v; }
    const raw = ctx.data(W, H, a), uLand = ctx.target(W, H, { full: true, linear: true }), uNew = ctx.data(W, H, a), f = swap(() => ctx.target(W, H, { full: true })), tone = new Float32Array(256 * 4), uTone = ctx.data(256, 1, tone), towns = figures(ctx, 64); ctx.run('copy', uLand, {}, { uTex: raw }); ctx.clear(f.a);
    const list = Array(64).fill(null); let born = 0, fallen = 0, splits = 0; a.fill(0);
    const found = (c, hue, power) => { const id = list.findIndex((e, i) => i > 0 && !e); if (id < 0) return 0; list[id] = { id, x: c % W, y: (c / W) | 0, hue, power, area: 1, calm: 0 }; own[c] = id; tone.set([hue, s.rand(), 0, 0], id * 4); born++; return id; };
    const solid = () => { for (let k = 0; k < 500; k++) { const c = Math.floor(s.rand() * n); if (land[c] > 0.02 && land[c] < 0.2 && !own[c]) return c; } return -1; };
    const want = s.knob('many', 9 + Math.floor(s.rand() * 5)); for (let i = 0; i < want; i++) { let c = solid(); for (let k = 0; k < 40 && c >= 0 && list.some((e) => e && Math.hypot(e.x - c % W, e.y - ((c / W) | 0)) < 24); k++) c = solid(); if (c >= 0) found(c, i * 0.618 % 1, R(0.8, 1.2)); }
    const SX = [1, -1, 0, 0, 1, -1, 1, -1], SY = [0, 0, 1, -1, 1, 1, -1, -1]; let tick = 0, dry = 0; for (let i = 0; i < n; i++) dry += land[i] > 0;
    const force = (e, x, y) => e.power / (1 + Math.hypot(e.x - x, e.y - y) * 0.011 / s.knob('reach', 1));
    const census = () => {
      for (const e of list) if (e) { e.area = 0; e.sx = e.sy = 0; } for (let i = 0; i < n; i++) { const e = list[own[i]]; if (e) { e.area++; if (s.rand() * e.area < 1) e.any = i; } }
      for (const e of list) {
        if (!e) continue; if (!e.area) { list[e.id] = null; fallen++; continue; }
        if (own[e.y * W + e.x] !== e.id) { e.x = e.any % W; e.y = (e.any / W) | 0; e.power *= 0.72; } // столица пала: двор бежит, сила уходит
        if (s.rand() < 0.06) e.goal = R(0.3, 2.2); e.power += ((e.goal || 1) - e.power) * 0.09; e.calm++; // расцветы и упадки
        const share = e.area / dry; if (e.calm > 8 && s.rand() < s.knob('revolt', 1) * Math.max(0, share - 0.07) * 0.32) split(e);
      }
      if (list.filter(Boolean).length < 4) { const e = list.filter(Boolean).sort((x, y) => y.area - x.area)[0]; if (e) split(e); }
    };
    const split = (e) => { // самая далёкая из случайных точек объявляет независимость
      let c = -1, top = 0; for (let k = 0; k < 900; k++) { const i = Math.floor(s.rand() * n); if (own[i] !== e.id) continue; const d = Math.hypot(e.x - i % W, e.y - ((i / W) | 0)); if (d > top) { top = d; c = i; } } if (top < 14) return;
      const id = found(c, (e.hue + R(0.2, 0.8)) % 1, e.power * R(0.95, 1.2)); if (!id) return; list[id].goal = R(0.8, 2); const x = c % W, y = (c / W) | 0; splits++; e.calm = 0; e.power *= 0.9;
      for (let i = 0; i < n; i++) if (own[i] === e.id && Math.hypot(x - i % W, y - ((i / W) | 0)) < Math.hypot(e.x - i % W, e.y - ((i / W) | 0)) * 0.95) { own[i] = id; heat[i] = 0.5; }
    };
    const war = () => {
      const rage = 0.55 * s.knob('rage', 1);
      for (let k = 0; k < 22000; k++) {
        const i = Math.floor(s.rand() * n), x = i % W, y = (i / W) | 0; if (land[i] <= 0) continue; const r = Math.floor(s.rand() * 4), u = x + SX[r], v = y + SY[r]; if (u < 0 || v < 0 || u >= W || v >= H) continue; let j = v * W + u;
        if (land[j] <= 0) { if (s.rand() > 0.03) continue; const l = 3 + Math.floor(s.rand() * 26), u2 = x + SX[r] * l, v2 = y + SY[r] * l; if (u2 < 0 || v2 < 0 || u2 >= W || v2 >= H) continue; j = v2 * W + u2; if (land[j] <= 0) continue; } // высадка с моря
        const from = own[j], to = own[i]; if (!from || from === to) continue; if (!to) { if (s.rand() < 0.4 * rough[i]) own[i] = from; continue; }
        let mine = 0, his = 0; for (let q = 0; q < 8; q++) { const g = x + SX[q], z = y + SY[q]; if (g < 0 || z < 0 || g >= W || z >= H) continue; const o = own[z * W + g]; mine += o === from; his += o === to; }
        const A = force(list[from], x, y) * (0.35 + mine), D = force(list[to], x, y) * (0.35 + his); if (s.rand() < rage * rough[i] * Math.pow(A / (A + D), 3) * 1.6) { own[i] = from; heat[i] = 1; }
      }
      for (let i = 0; i < n; i++) heat[i] *= 0.955; if (++tick % 20 === 0) census();
    };
    return {
      warm: [90, war], step: war,
      draw(out) {
        for (let i = 0, j = 0; i < n; i++, j += 4) { a[j] = own[i]; a[j + 2] = heat[i]; } ctx.write(uNew, a); ctx.write(uTone, tone); ctx.run('blur', f.b, {}, { uTex: f.a, uNew }); f.flip();
        ctx.run('look', out.color, { uSeed: s.seed }, { uTex: f.a, uLand, uTone }); let m = 0; for (const e of list) if (e && e.area > 12) towns.put(m++, (e.x + 0.5) / H - asp / 2, (e.y + 0.5) / H - 0.5, 0, 0.0075 + 0.00016 * Math.sqrt(e.area), e.hue, 0, 0, 0);
        if (m) ctx.run('town', out.color, {}, { uState: towns.send() }, { blend: 'over', tris: m * 6 });
      },
      facts: () => { const l = list.filter(Boolean), top = Math.max(0, ...l.map((e) => e.area)); return [`держав ${l.length}, у крупнейшей ${Math.round(top / dry * 100)} % суши`, `раскололось ${splits}, исчезло ${fallen}`]; },
    };
  });
  SCENES[SCENES.length - 1].programs.copy = SCENES[SCENES.length - 2].programs.copy;

  // --- Эволюция: гены вкуса, скорости и зрения -----------------------------------------------------------------------------
  push({ id: 'evolution', name: 'Эволюция', group: 'life', duration: 60 }, {
    back: [FRAG + NOISE + `uniform vec4 uField[6]; uniform float uAsp; void main(){ vec2 u = UV; vec3 c = palette(uPhase + .04)*.04 + .003; float n = fbm(u*3. + uSeed + uTime*.012, uTime*.03, 5), l = pow(1. - abs(noise(vec3(u*5. + n, uTime*.12)))*1.6, 6.);
      for (int i = 0; i < 6; i++) { if (uField[i].w <= 0.) continue; vec2 d = u - uField[i].xy; d -= vec2(uAsp, 1.)*round(d/vec2(uAsp, 1.)); c += bright(uPhase + uField[i].z)*uField[i].w*exp(-dot(d, d)*16.)*(.04 + .06*n); } c += bright(uPhase + .1)*.018*max(l, 0.); outColor = vec4(max(c, 0.), 1.); }`],
    food: sprites('float r = length(u), a = atan(u.y, u.x), m = smoothstep(.62 + .22*cos(a*5. + vB.y*6.) + pix, .62 + .22*cos(a*5. + vB.y*6.) - pix, r); outColor = vec4(bright(uPhase + vB.x)*m*(.3 + .25*smoothstep(.4, .1, r)), m*.8);', 'turn = vB.y*6.283 + .2*sin(uTime + vB.y*30.);'),
    beast: sprites(`float tail = vB.y, x = u.x, bend = .2*sin(uTime*(5. + 9.*vB.y) + vB.w*40. + x*3.5)*smoothstep(.5, -1., x); float y = u.y - bend, w = x > 0. ? .36*sqrt(max(1. - x*x/.72, 0.)) : mix(.36, .025, pow(clamp(-x*(1.45 - .4*tail), 0., 1.), .75)); float m = smoothstep(pix, -pix, abs(y) - w)*step(-.97, x)*step(x, .85);
      vec3 c = bright(uPhase + vB.x)*(.36 + .5*(1. - abs(y)/max(w, .02))); c += .22*smoothstep(.1, .0, abs(fract(x*3.2) - .5))*step(x, .2)*bright(uPhase + vB.x + .12);
      float e = .09 + .12*vB.z; vec2 k = vec2(x - .42, abs(u.y) - .2); float eye = smoothstep(e + pix, e - pix, length(k)); c = mix(c, vec3(.95), eye); c = mix(c, vec3(.01), smoothstep(e*.6 + pix, e*.6 - pix, length(k - vec2(e*.3, 0.)))); m = max(m, eye); outColor = vec4(c*m, m)*vA.w/max(vA.w, 1e-6);`),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, R = (a, b) => a + s.rand() * (b - a), POP = 1500, MEAL = 3000, food = [], pets = [], fields = [], spots = figures(ctx, MEAL), bodies = figures(ctx, POP), CELL = 0.035, cols = Math.ceil(asp / CELL), rows = Math.ceil(1 / CELL), box = Array.from({ length: cols * rows }, () => []);
    const wrap = (p) => { if (p.x > asp / 2) p.x -= asp; else if (p.x < -asp / 2) p.x += asp; if (p.y > 0.5) p.y -= 1; else if (p.y < -0.5) p.y += 1; }, near = (d, l) => d - l * Math.round(d / l), cx = (x) => clamp(Math.floor((x / asp + 0.5) * cols), 0, cols - 1), cy = (y) => clamp(Math.floor((y + 0.5) * rows), 0, rows - 1);
    const kinds = s.knob('many', 4); for (let i = 0; i < kinds; i++) fields.push({ x: R(-0.5, 0.5) * asp, y: R(-0.5, 0.5), hue: i / kinds + R(-0.05, 0.05), a: R(0, TAU), w: 1 });
    const plant = () => { const f = fields[Math.floor(s.rand() * fields.length)], r = 0.24 * Math.sqrt(-Math.log(1 - s.rand() * 0.98)), a = R(0, TAU), p = { x: f.x + Math.cos(a) * r * 0.75, y: f.y + Math.sin(a) * r * 0.75, hue: f.hue, luck: s.rand(), t: s.age, gone: false }; wrap(p); food.push(p); box[cy(p.y) * cols + cx(p.x)].push(p); };
    for (let i = 0; i < 1500; i++) plant();
    const birth = (x, y, g, e) => pets.push({ x, y, a: R(0, TAU), g, e, age: 0, goal: null, luck: s.rand(), tick: Math.floor(s.rand() * 8), size: 0.4 });
    for (let i = 0; i < 260; i++) birth(R(-0.5, 0.5) * asp, R(-0.5, 0.5), [s.rand(), R(0.3, 0.6), R(0.3, 0.6)], R(0.4, 0.8));
    let kids = 0, longest = 0, stir = 13, grow = 0; const taste = (p, f) => Math.exp(-((apart(p.g[0], f.hue) / 0.1) ** 2));
    const species = () => { const bins = new Float32Array(30); for (const p of pets) { const b = p.g[0] * 30; for (let k = -2; k <= 2; k++) bins[(Math.floor(b) + k + 30) % 30] += [0.4, 0.8, 1, 0.8, 0.4][k + 2]; } let c = 0; for (let i = 0; i < 30; i++) if (bins[i] > pets.length * 0.05 && bins[i] >= bins[(i + 1) % 30] && bins[i] > bins[(i + 29) % 30]) c++; return c; };
    const live = (t) => {
      for (const f of fields) { f.a += R(-0.03, 0.03); f.x += Math.cos(f.a) * 0.00022; f.y += Math.sin(f.a) * 0.00022; wrap(f); if (f.next !== undefined) f.hue += near(f.next - f.hue, 1) * 0.004; }
      if (t > stir) { stir = t + 13; const f = fields[Math.floor(s.rand() * fields.length)]; f.next = f.hue + (s.rand() < 0.5 ? -1 : 1) * R(0.15, 0.3); } // растения тоже меняются
      for (grow += 5.5 * s.knob('lush', 1); grow >= 1; grow--) if (food.length < MEAL) plant();
      const luck = s.knob('change', 1), n = pets.length;
      for (let i = 0; i < n; i++) {
        const p = pets[i], speed = 0.0006 + 0.0021 * p.g[1], see = 0.025 + 0.085 * p.g[2]; p.age++; if (p.goal && p.goal.gone) p.goal = null;
        if (++p.tick % 8 === 0) { let top = 0; p.goal = null; const k = Math.ceil(see / CELL), x = cx(p.x), y = cy(p.y); for (let v = -k; v <= k; v++) for (let u = -k; u <= k; u++) for (const f of box[(y + v + rows) % rows * cols + (x + u + cols) % cols]) { const d = Math.hypot(near(f.x - p.x, asp), near(f.y - p.y, 1)); if (d > see) continue; const g = taste(p, f) / (d + 0.01); if (g > top && g * (d + 0.01) > 0.2) { top = g; p.goal = f; } } }
        if (p.goal) { const dx = near(p.goal.x - p.x, asp), dy = near(p.goal.y - p.y, 1); let d = (Math.atan2(dy, dx) - p.a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; p.a += clamp(d, -0.16, 0.16); if (dx * dx + dy * dy < 0.00013) { const f = p.goal; p.e += 0.3 * taste(p, f); f.gone = true; p.goal = null; } } else p.a += R(-0.12, 0.12);
        p.x += Math.cos(p.a) * speed; p.y += Math.sin(p.a) * speed; wrap(p); p.size += (1 - p.size) * 0.01; p.e -= 0.0006 + 0.0021 * p.g[1] * p.g[1] + 0.0009 * p.g[2]; if (p.age > longest) longest = p.age;
        if (p.e > 1.15 && pets.length < POP) { p.e *= 0.5; const g = p.g.map((v, k) => v + (s.rand() + s.rand() + s.rand() - 1.5) * (k ? 0.12 : 0.045) * luck); if (s.rand() < 0.012 * luck) g[0] += R(-0.3, 0.3); g[0] = ((g[0] % 1) + 1) % 1; g[1] = clamp(g[1], 0, 1); g[2] = clamp(g[2], 0, 1); birth(p.x, p.y, g, p.e); kids++; }
      }
      let m = 0; for (const p of pets) if (p.e > 0 && p.age < 2600) pets[m++] = p; pets.length = m; for (let k = m; k < 20; k++) birth(R(-0.5, 0.5) * asp, R(-0.5, 0.5), [fields[k % fields.length].hue, 0.4, 0.4], 0.8);
      m = 0; for (const f of food) if (!f.gone) food[m++] = f; else { const b = box[cy(f.y) * cols + cx(f.x)], k = b.indexOf(f); if (k >= 0) { b[k] = b[b.length - 1]; b.pop(); } } food.length = m;
    };
    return {
      warm: [240, () => live(0)], step: live,
      draw(out) {
        const uField = new Float32Array(24); fields.forEach((f, i) => uField.set([f.x, f.y, f.hue, 1], i * 4)); ctx.run('back', out.color, { uSeed: s.seed, uAsp: asp, uField: { vec4: uField } });
        food.forEach((f, i) => spots.put(i, f.x, f.y, 0, 0.0058 * clamp((s.age - f.t) * 1.5 + (f.t === 0 ? 1 : 0), 0.05, 1), f.hue, f.luck, 0, 0)); if (food.length) ctx.run('food', out.color, {}, { uState: spots.send() }, { blend: 'over', tris: food.length * 6 });
        pets.forEach((p, i) => bodies.put(i, p.x, p.y, p.a, (0.0145 + 0.005 * clamp(p.e, 0, 1)) * p.size, p.g[0], p.g[1], p.g[2], p.luck)); if (pets.length) ctx.run('beast', out.color, {}, { uState: bodies.send() }, { blend: 'over', tris: pets.length * 6 });
      },
      facts: () => { const mean = (k) => Math.round(pets.reduce((v, p) => v + p.g[k], 0) / Math.max(1, pets.length) * 100); return [`существ ${ru(pets.length)}, видов ${species()}, родилось ${ru(kids)}`, `в среднем: скорость ${mean(1)} %, зрение ${mean(2)} %`]; },
    };
  });

  // --- Иммунитет: погоня по следу --------------------------------------------------------------------------------------------
  push({ id: 'immunity', name: 'Иммунитет', group: 'micro', duration: 58 }, {
    back: [FRAG + NOISE + BICUBIC + `uniform sampler2D uTex; void main(){ vec2 u = UV, w = u*6.5 + uSeed + .25*vec2(noise(vec3(u*4., uTime*.08)), noise(vec3(u*4., uTime*.08 + 9.))), i = floor(w); float a = 9., b = 9.; vec2 at = vec2(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 k = i + vec2(x, y), h = hash3(vec3(k, 1.)).xy; float d = length(k + .5 + .38*sin(uTime*.12 + 6.283*h) - w); if (d < a) { b = a; a = d; at = k; } else b = min(b, d); }
      vec3 h = hash3(vec3(at, 2.)); float wall = smoothstep(.0, .13, b - a), core = smoothstep(.2, .1, a), smell = max(bicubic(uTex, gl_FragCoord.xy/uRes).x, 0.); vec3 c = palette(uPhase + .06 + .06*h.x)*(.05 + .05*wall*(1. - a) + .02*noise(vec3(w*9., 1.))) + palette(uPhase + .15)*.07*core; c += bright(uPhase + .08)*.035*(1. - wall); c += bright(uPhase + .5)*.05*log(1. + smell); outColor = vec4(max(c, 0.), 1.); }`],
    germ: sprites(`float grow = vB.y; float wave = .1*sin(uTime*9. + vB.z*40. - u.x*9.)*smoothstep(-.35, -1., u.x); float hair = smoothstep(.05 + pix, .0, abs(u.y - wave))*step(u.x, -.3)*.5, x = abs(u.x - .2), l = .22 + .3*grow, d = length(vec2(max(x - l, 0.), u.y)) - .26 + .09*smoothstep(.12, .0, x)*smoothstep(.6, 1., grow), m = smoothstep(pix, -pix, d);
      vec3 c = bright(uPhase + vB.x)*(.4 + 1.6*max(-d, 0.) + .25*smoothstep(.1, .0, abs(d + .06))); outColor = vec4(c*m + bright(uPhase + vB.x)*hair*(1. - m)*.4, max(m, hair*.4))*vB.w;`),
    white: sprites(`float a = atan(u.y, u.x), r = length(u), t = uTime*.9 + vB.z*50.; vec2 k = u/max(r, 1e-4); float e = .66 + .15*noise(vec3(k*1.6 + 5., t)) + .08*noise(vec3(k*4., t*1.4)) + .13*max(k.x, 0.), d = r - e, m = smoothstep(2.*pix, -2.*pix, d); vec3 own = bright(uPhase + vB.x);
      vec3 c = mix(own, vec3(1), .45)*(.13 + .1*noise(vec3(u*9., t))) + own*.5*smoothstep(.13, .0, abs(d + .02)) + own*.22*smoothstep(.35, .0, -d); float grain = smoothstep(.62, .8, hash3(vec3(floor(u*17. + 40.), 3.)).x)*smoothstep(-.08, -.2, d); c += own*.13*grain;
      float n = min(length(u - vec2(-.16, .14)) - .2, min(length(u - vec2(-.2, -.13)) - .18, length(u - vec2(.07, -.02)) - .16)) + .03*noise(vec3(u*8., t*.4)); c = mix(c, palette(uPhase + vB.x)*.3 + own*.1 + own*.25*smoothstep(.06, .0, abs(n)), smoothstep(.03, -.03, n)*.9);
      float al = m*(.62 + .25*smoothstep(.2, .0, -d)); c += own*vB.y*.2; outColor = vec4(c*m, al)*vB.w;`),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, R = (a, b) => a + s.rand() * (b - a), GERMS = 1000, CELLS = 70, H = 90, W = Math.round(H * asp), a = new Float32Array(W * H * 4), uNew = ctx.data(W, H, a), field = ctx.target(W, H, { full: true, linear: true }), rods = figures(ctx, GERMS), blobs = figures(ctx, CELLS + 8), germs = [], cells = [], CROWD = 0.03, cols = Math.ceil(asp / CROWD) + 1, rows = Math.ceil(1 / CROWD) + 1, crowd = new Uint8Array(cols * rows);
    let F = new Float32Array(W * H), G = new Float32Array(W * H), eaten = 0, wounds = 0, nextWound = 0, tick = 0; const main = s.rand();
    const cell = (x, y) => clamp(Math.floor((y + 0.5) * H), 0, H - 1) * W + clamp(Math.floor((x / asp + 0.5) * W), 0, W - 1), bin = (p) => clamp(Math.floor((p.y + 0.5) / CROWD), 0, rows - 1) * cols + clamp(Math.floor((p.x + asp / 2) / CROWD), 0, cols - 1), turn = (p, goal, k) => { let d = (goal - p.a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; p.a += clamp(d, -k, k); };
    const germ = (x, y, hue, ripe) => germs.push({ x, y, a: R(0, TAU), hue: ((hue % 1) + 1) % 1, ripe, luck: s.rand(), pace: R(0.0004, 0.0009), by: null, rest: 1 });
    const guard = (x, y, hue) => cells.push({ x, y, a: R(0, TAU), hue, fed: 0, glow: 0, life: R(1200, 2600), luck: s.rand(), size: 0.3 });
    const edge = () => (s.rand() < asp / (1 + asp) ? [R(-0.5, 0.5) * asp, s.rand() < 0.5 ? -0.53 : 0.53] : [(s.rand() < 0.5 ? -0.5 : 0.5) * asp * 1.04, R(-0.5, 0.5)]);
    const wound = (hue) => { wounds++; const x = R(-0.38, 0.38) * asp, y = R(-0.36, 0.36); for (let i = 0; i < 22 && germs.length < GERMS; i++) germ(x + R(-0.04, 0.04), y + R(-0.04, 0.04), hue + R(-0.03, 0.03), s.rand()); };
    wound(main); wound(main + 0.33); for (let i = 0; i < 13; i++) guard(R(-0.5, 0.5) * asp, R(-0.5, 0.5), s.rand());
    const live = (t) => {
      const breed = 0.0032 * s.knob('breed', 1), change = s.knob('change', 1), hunt = s.knob('hunt', 1); crowd.fill(0); for (const g of germs) { const c = bin(g); if (crowd[c] < 255) crowd[c]++; }
      const n = germs.length;
      for (let i = 0; i < n; i++) {
        const g = germs[i]; if (g.by) { g.rest -= 0.011; g.x += (g.by.x - g.x) * 0.12; g.y += (g.by.y - g.y) * 0.12; continue; }
        F[cell(g.x, g.y)] += 0.05; g.a += R(-0.16, 0.16); g.x += Math.cos(g.a) * g.pace; g.y += Math.sin(g.a) * g.pace; if (Math.abs(g.x) > asp / 2 - 0.01 || Math.abs(g.y) > 0.49) { turn(g, Math.atan2(-g.y, -g.x), 0.3); }
        g.ripe += breed * Math.max(0, 1 - crowd[bin(g)] / 13); if (g.ripe > 1) { g.ripe = 0; if (germs.length < GERMS) { let h = g.hue + R(-0.012, 0.012) * change; if (s.rand() < 0.012 * change) h += R(0.18, 0.5) * (s.rand() < 0.5 ? -1 : 1); germ(g.x - Math.cos(g.a) * 0.008, g.y - Math.sin(g.a) * 0.008, h, 0); germs[germs.length - 1].a = g.a + R(-0.6, 0.6); } }
      }
      const m = cells.length;
      for (let i = 0; i < m; i++) {
        const c = cells[i], r = 0.034 * c.size, look = (d) => F[cell(c.x + Math.cos(c.a + d) * 0.05, c.y + Math.sin(c.a + d) * 0.05)]; c.size += (1 - c.size) * 0.012; c.glow *= 0.97; c.life--;
        const f = look(0), l = look(0.8), q = look(-0.8); if (Math.max(f, l, q) > 0.004) { if (l > f && l > q) c.a += 0.07; else if (q > f && q > l) c.a -= 0.07; } c.a += R(-0.08, 0.08); let vx = Math.cos(c.a) * 0.0016 * hunt, vy = Math.sin(c.a) * 0.0016 * hunt;
        for (const o of cells) if (o !== c) { const dx = c.x - o.x, dy = c.y - o.y, d = Math.hypot(dx, dy); if (d < 0.058 && d > 0) { vx += dx / d * (0.058 - d) * 0.05; vy += dy / d * (0.058 - d) * 0.05; } } c.x += vx; c.y += vy; if (Math.abs(c.x) > asp / 2 || Math.abs(c.y) > 0.5) turn(c, Math.atan2(-c.y, -c.x), 0.15);
        for (const g of germs) if (!g.by && Math.abs(g.x - c.x) < r && Math.hypot(g.x - c.x, g.y - c.y) < r * 0.85 && s.rand() < (apart(g.hue, c.hue) < 0.14 ? 0.5 : 0.012)) { g.by = c; c.fed++; c.glow = 1; c.life += 90; eaten++; }
        if (c.fed >= 7 && cells.length < CELLS) { c.fed = 0; guard(c.x + R(-0.01, 0.01), c.y + R(-0.01, 0.01), ((c.hue + R(-0.03, 0.03)) % 1 + 1) % 1); cells[cells.length - 1].size = 0.6; c.size = 0.7; }
      }
      let k = 0; for (const g of germs) if (g.rest > 0) germs[k++] = g; germs.length = k; k = 0; for (const c of cells) if (c.life > -60) cells[k++] = c; cells.length = k;
      if (cells.length < 13 || (germs.length > 500 && s.rand() < 0.012 && cells.length < CELLS)) guard(...edge(), germs.length && s.rand() < 0.5 ? germs[Math.floor(s.rand() * germs.length)].hue : s.rand()); // костный мозг присылает новых
      if (germs.length < 25 && t > nextWound) { nextWound = t + 4; wound(s.rand()); }
      if (++tick % 2) return; for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = F[i]; G[i] = (c + 0.2 * ((x ? F[i - 1] : c) + (x < W - 1 ? F[i + 1] : c) + (y ? F[i - W] : c) + (y < H - 1 ? F[i + W] : c) - 4 * c)) * 0.986; } [F, G] = [G, F];
    };
    return {
      warm: [200, () => live(0)], step: live,
      draw(out) {
        for (let i = 0; i < W * H; i++) a[i * 4] = F[i]; ctx.write(uNew, a); ctx.run('copy', field, {}, { uTex: uNew }); ctx.run('back', out.color, { uSeed: s.seed }, { uTex: field });
        germs.forEach((g, i) => rods.put(i, g.x, g.y, g.a, 0.0125 * (g.by ? 0.4 + 0.6 * g.rest : 1), g.hue, g.ripe, g.luck, g.by ? g.rest : 1)); if (germs.length) ctx.run('germ', out.color, {}, { uState: rods.send() }, { blend: 'over', tris: germs.length * 6 });
        cells.forEach((c, i) => blobs.put(i, c.x, c.y, c.a, 0.047 * c.size, c.hue, c.glow, c.luck, clamp(1 + c.life / 60, 0, 1))); ctx.run('white', out.color, {}, { uState: blobs.send() }, { blend: 'over', tris: cells.length * 6 });
      },
      facts: () => [`микробов ${ru(germs.length)}, защитников ${cells.length}`, `съедено ${ru(eaten)}, заражений: ${wounds}`],
    };
  });
  SCENES[SCENES.length - 1].programs.copy = SCENES[SCENES.length - 3].programs.copy;

  // --- Ястребы и голуби: стратегии поведения по Докинзу и Мейнарду Смиту ---------------------------------------
  // 1 ястреб, 2 голубь, 3 отпорник, 4 задира, 5 испытатель; 0 — место свободно
  const TRIBES = [['ястребы и голуби', [1, 2]], ['и отпорники', [1, 2, 3]], ['и задиры', [1, 2, 4]], ['все пятеро', [1, 2, 3, 4, 5]]];
  // Имя, сдвиг цвета по палитре, название фигуры и её контур для панели: клетка от −0,5 до 0,5. Те же фигуры рисует shape() в шейдере
  const BEASTS = [null,
    ['ястребы', 0, 'звезда', 'M0-.5Q.08-.08 .5 0Q.08 .08 0 .5Q-.08 .08-.5 0Q-.08-.08 0-.5Z'],
    ['голуби', 3 / 6, 'круг', 'M-.36 0A.36 .36 0 1 1 .36 0A.36 .36 0 1 1-.36 0Z'],
    ['отпорники', 5 / 6, 'квадрат', 'M-.33-.33H.33V.33H-.33Z'],
    ['задиры', 1 / 6, 'треугольник', 'M0-.45L.44 .3H-.44Z'],
    ['испытатели', 2 / 6, 'кольцо', 'M-.4 0A.4 .4 0 1 1 .4 0A.4 .4 0 1 1-.4 0ZM-.2 0A.2 .2 0 1 0 .2 0A.2 .2 0 1 0-.2 0Z']];
  push({ id: 'hawks-doves', name: 'Ястребы и голуби', group: 'life', duration: 60 }, {
    look: [FRAG + `uniform sampler2D uState;
      float hueOf(float k){ return uPhase + (${BEASTS.slice(1, 5).map((b, i) => `k < ${i + 1}.5 ? ${b[1].toFixed(4)} : `).join('')}${BEASTS[5][1].toFixed(4)}); }
      float shape(float k, vec2 f){ // меньше нуля — внутри фигуры
        if (k < 1.5) { vec2 q = sqrt(abs(f)); return (q.x + q.y - .86)*.5; }
        if (k < 2.5) return length(f) - .36;
        if (k < 3.5) return max(abs(f.x), abs(f.y)) - .33;
        if (k < 4.5) return max(abs(f.x)*.88 + f.y*.47, -f.y) - .27;
        return abs(length(f) - .28) - .1; }
      void main(){ ivec2 n = textureSize(uState, 0); vec2 p = gl_FragCoord.xy/uRes*vec2(n), i = floor(p), f = p - i - .5; vec4 c = texelFetch(uState, ivec2(i), 0);
        vec3 land = vec3(0); float sum = 0., heat = 0.; // земля под ногами — смесь цветов соседей
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec4 a = texelFetch(uState, (ivec2(i) + ivec2(x,y) + n) % n, 0); vec2 d = vec2(x,y) - f; float w = exp(-dot(d,d)*.8);
          land += palette(hueOf(a.x))*a.w*w; heat += a.z*exp(-dot(d,d)*2.); sum += w; }
        vec3 o = land/sum*(.09 + .3*heat*(1. + uBass)); // драка светится цветом бойцов: по нему их узнают в панели
       
        float size = max(c.w, .05)*(.75 + .4*c.y), px = float(n.y)/uRes.y, in_ = smoothstep(px*.7, -px*.7, shape(c.x, f/size)*size)*step(.06, c.w);
        o = mix(o, pow(bright(hueOf(c.x)), vec3(1.5))*(.06 + .5*c.y*c.y + .6*c.z), in_); outColor = vec4(o, 1.); }`],
  }, (ctx, s) => {
    const h = 108, w = Math.round(h * ctx.w / ctx.h), n = w * h, kind = new Uint8Array(n), luck = new Float32Array(n), a = new Float32Array(n * 4), uState = ctx.data(w, h, a);
    const own = Math.floor(s.rand() * TRIBES.length), who = TRIBES[s.knob('who', own, TRIBES.map((t) => t[0]))][1], some = () => who[Math.floor(s.rand() * who.length)];
    const near = (i, d) => { const x = i % w, y = i - x; return d === 0 ? y + (x + 1) % w : d === 1 ? y + (x + w - 1) % w : d === 2 ? (i + w) % n : (i + n - w) % n; };
    const born = (i, k) => { kind[i] = k; luck[i] = 100; a[i * 4] = k; a[i * 4 + 3] = 0; };
    // Начинаем с пятен: каждому месту достаётся стратегия ближайшего семени
    const seeds = Array.from({ length: who.length * 14 }, (_, j) => [s.rand() * w, s.rand() * h, who[j % who.length]]);
    for (let i = 0; i < n; i++) {
      let best = 1e9, k = 0;
      for (const [x, y, tribe] of seeds) { let dx = Math.abs(x - i % w), dy = Math.abs(y - Math.floor(i / w)); dx = Math.min(dx, w - dx); dy = Math.min(dy, h - dy); const d = dx * dx + dy * dy; if (d < best) { best = d; k = tribe; } }
      born(i, k);
    }
    let PRIZE = 50, WOUND = 100, CHANGE = 1, wait = 0, fights = 0, seen = 0, clock = 0; const DISPLAY = 10, weight = [0, 0, 0, 0];
    // Удача — недавние выигрыши и потери. Чем её больше, тем чаще потомок занимает свободное место рядом
    const settle = (i) => {
      let sum = 0; for (let d = 0; d < 4; d++) { const j = near(i, d); sum += weight[d] = kind[j] ? luck[j] * luck[j] : 0; }
      if (!sum) { if (s.rand() < 0.01) born(i, some()); return; }
      let r = s.rand() * sum, d = 0; while (d < 3 && (r -= weight[d]) > 0) d++;
      const k = kind[near(i, d)]; if (k) born(i, s.rand() < 0.002 * CHANGE ? some() : k);
    };
    const meet = (i, j) => {
      const p = kind[i], q = kind[j], first = s.rand() < 0.5; let win = first, x = 0, y = 0;
      const P = p === 1 || p === 4 || (p === 5 && s.rand() < 0.2), Q = q === 1 || q === 4 || (q === 5 && s.rand() < 0.2); // кто лезет первым
      if (!P && !Q) { x = y = -DISPLAY; } // оба только пугают и теряют время
      else {
        const bold = P || p === 3 || p === 5, brave = Q || q === 3 || q === 5; // отпорник и испытатель отвечают на удар
        if (!bold || !brave) win = bold;
        else if (p === 4 || q === 4) { if (p !== q) win = q === 4; } // задира бежит от того, кто не испугался
        else { if (win) y = -WOUND; else x = -WOUND; a[i * 4 + 2] = a[j * 4 + 2] = 1; fights++; }
      }
      if (win) x += PRIZE; else y += PRIZE;
      luck[i] += x * 0.5; luck[j] += y * 0.5;
      if (luck[i] <= 0) kind[i] = 0; if (luck[j] <= 0) kind[j] = 0;
    };
    const live = () => {
      const i = Math.floor(s.rand() * n); if (!kind[i]) { settle(i); return; }
      luck[i] += (100 - luck[i]) * 0.1; if (s.rand() < 0.04) { kind[i] = 0; return; }
      const j = near(i, Math.floor(s.rand() * 4)); if (!kind[j]) return;
      if (s.rand() < 0.1) { // разошлись, поменявшись местами
        const k = kind[i], l = luck[i]; kind[i] = kind[j]; luck[i] = luck[j]; kind[j] = k; luck[j] = l; a[i * 4] = kind[i]; a[j * 4] = k;
      } else meet(i, j);
    };
    const land = () => { // чужаки: проверка, устоит ли сложившийся порядок
      const x = s.rand() * w, y = s.rand() * h, r = 5 + s.rand() * 5, k = some();
      for (let v = -10; v <= 10; v++) for (let u = -10; u <= 10; u++) if (u * u + v * v < r * r) born((Math.floor(y + v) + h) % h * w + (Math.floor(x + u) + w) % w, k);
    };
    const PART = Math.ceil(n / 9), part = () => {
      PRIZE = s.knob('prize', 50); WOUND = s.knob('wound', 100); CHANGE = s.knob('change', 1);
      for (let q = 0; q < PART; q++) live();
      if ((wait += CHANGE) > 420) { wait = 0; land(); }
      if (++clock % 60 === 0) { seen = fights; fights = 0; }
      for (let i = 0, j = 0; i < n; i++, j += 4) { a[j + 1] = Math.min(luck[i] / 200, 1); a[j + 2] *= 0.86; a[j + 3] += ((kind[i] ? 1 : 0) - a[j + 3]) * 0.2; }
    };
    return {
      warm: [60, part], step: part,
      draw(out) { ctx.write(uState, a); ctx.run('look', out.color, {}, { uState }); },
      facts: () => {
        const c = [0, 0, 0, 0, 0, 0]; for (const k of kind) c[k]++;
        return [...who.map((k) => { const [name, hue, label, icon] = BEASTS[k]; return { icon, label, hue, text: `${name}: ${Math.round(c[k] / (n - c[0]) * 100)} %` }; }), `тяжёлых драк за секунду: ${seen.toLocaleString('ru')}`];
      },
    };
  });
})();
