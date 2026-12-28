// Рост и земля: корни и крона, плющ, коралл, трещины, дюны.
(function () {
  'use strict';
  const { HEAD, FRAG, NOISE, LIT, BICUBIC, swap, push, figures, strokes, sprites } = KIT;
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ru = (v) => v.toLocaleString('ru');

  // --- Корни и крона: ветви тянутся к свету, корни к воде ------------------------------------------------------------
  // Каждая капля притягивает ближайший побег и исчезает, когда он до неё дотянулся
  push({ id: 'roots', name: 'Корни и крона', group: 'life', duration: 55 }, {
    back: [FRAG + NOISE + `uniform float uLand, uRain, uSun;
      void main(){ vec2 u = UV; float edge = uLand + .006*noise(vec3(u.x*7. + uSeed.x, 1., 2.)) + .003*abs(noise(vec3(u.x*90., 4., 2.))); vec3 c;
        if (u.y > edge) { float y = (u.y - uLand)/(.5 - uLand); vec2 sun = vec2(uSun*.7, .36 - .22*uSun*uSun); float d = length(u - sun);
          c = mix(bright(uPhase + .42)*.17, palette(uPhase + .05)*.12 + .006, smoothstep(0., .9, y)); c += bright(uPhase + .45)*(.5*smoothstep(.05, .044, d) + .22*exp(-d*7.))*(1. - .8*uRain);
          c = mix(c, bright(uPhase + .1)*.07, uRain*.55*smoothstep(-.3, .4, fbm(u*vec2(2., 5.) + uSeed + uTime*.03, 1., 4) + .25*y));
          vec2 q = vec2(u.x + u.y*.08, u.y)*vec2(130., 7.); q.y += uTime*9. + 20.*hash3(vec3(floor(q.x), 1., 1.)).x; float drop = step(.86, hash3(vec3(floor(q), 3.)).y)*smoothstep(.5, .1, abs(fract(q.x) - .5))*smoothstep(.1, .8, fract(q.y));
          c += bright(uPhase + .15)*drop*.25*uRain;
        } else { float dep = (edge - u.y)/(.5 + uLand), n = fbm(u*vec2(4., 9.) + uSeed, 2., 5), g = noise(vec3(u*70., 5.));
          c = palette(uPhase + .82 + .16*dep + .12*n)*(.055 + .05*n + .02*g)*(1.2 - .7*dep) + bright(uPhase + .8)*.012;
          vec2 q = u*vec2(9., 14.) + uSeed, i = floor(q), f = fract(q) - .5; vec3 h = hash3(vec3(i, 7.)); if (h.z < .22) { f -= (h.xy - .5)*.5; float r = .2 + .12*h.x, s = length(f*vec2(1., 1.25)) + .05*noise(vec3(q*3., 1.)); c = mix(c, palette(uPhase + .85)*.1*(1. + 2.*(f.y - f.x*.5)) + .012, smoothstep(r, r - .04, s)); }
          c += bright(uPhase + .4)*.05*exp(-(edge - u.y)*90.); c += bright(uPhase + .12)*.05*uRain*exp(-dep*3.); }
        outColor = vec4(max(c, 0.), 1.); }`],
    drops: sprites(`float r = length(u), up = vB.x; if (up < .5) { u.y -= .25*(1. - abs(u.x)); r = length(u*vec2(1.25, 1.)); } vec3 c = bright(uPhase + (up > .5 ? .46 : .12)); float a = smoothstep(.45, .3, r);
      outColor = vec4(c*(a*.5 + .16*exp(-r*r*5.)*(1. - smoothstep(.7, 1., r)))*vB.y, a*.5*vB.y);`),
    wood: strokes(`float side = vAt.y/max(r, pix), body = sqrt(max(1. - side*side, 0.)), up = vA.w, flow = pow(.5 + .5*sin(vB.w*55. - uTime*4.), 10.);
      vec3 c = palette(uPhase + (up > .5 ? .24 : .7))*(.05 + .3*body*(.6 - .4*side)) + bright(uPhase + (up > .5 ? .32 : .75))*(.03 + .07*body);
      c += bright(uPhase + .14)*flow*(.35 + uBass)*body; outColor = vec4(c*cover, cover);`),
    leaf: sprites(`u.x = u.x*.5 + .5; float w = .42*sin(3.1416*pow(clamp(u.x, 0., 1.), .7)), a = smoothstep(w + pix, w - pix, abs(u.y))*step(u.x, 1.), vein = smoothstep(.06, .0, abs(u.y));
      vec3 c = bright(uPhase + .3 + .2*vB.x)*(.34 + .22*sign(u.y)*.5 + .18*u.x + .14*vein); outColor = vec4(c*a, a);`, 'turn += .12*sin(uTime*1.6 + vB.x*30. + p.x*9.)*(1. + 2.*uBass);'),
  }, (ctx, s) => {
    const MAX = 9000, STEP = 0.0088, land = -0.09, asp = ctx.w / ctx.h, wide = Math.min(asp * 0.46, 0.85), R = (a, b) => a + s.rand() * (b - a);
    const X = new Float32Array(MAX), Y = new Float32Array(MAX), P = new Int32Array(MAX), up = new Uint8Array(MAX), born = new Float32Array(MAX), size = new Float32Array(MAX), pipe = new Float32Array(MAX), path = new Float32Array(MAX), luck = new Float32Array(MAX), px = new Float32Array(MAX), py = new Float32Array(MAX), hits = new Int32Array(MAX);
    const lines = figures(ctx, MAX), leaves = figures(ctx, MAX), dots = figures(ctx, 2600), shape = R(0.7, 1.25);
    let n = 0, drops = [], tick = 0, rain = 0, nextRain = 9, showers = 0, leafCount = 0;
    const add = (p, x, y, kind, t) => {
      const i = n++; X[i] = x; Y[i] = y; P[i] = p; up[i] = kind; born[i] = t; luck[i] = s.rand(); path[i] = p < 0 ? 0 : path[p] + (kind ? STEP : -STEP);
      for (const d of drops) if (d.up === kind) { const v = (d.x - x) ** 2 + (d.y - y) ** 2; if (v < d.far) { d.far = v; d.near = i; } }
      return i;
    };
    const drop = (kind) => {
      let x, y;
      if (kind) { const a = R(0, TAU), r = Math.sqrt(s.rand()); x = Math.cos(a) * r * wide * 0.78 * Math.min(1, shape); y = land + 0.335 + Math.sin(a) * r * 0.225; } else { x = R(-1, 1) * wide; y = R(-0.485, land - 0.025); if (s.rand() < 0.55) { const k = Math.floor(s.rand() * pools.length); x = pools[k][0] + (s.rand() + s.rand() - 1) * 0.17; y = clamp(pools[k][1] + (s.rand() + s.rand() - 1) * 0.07, -0.485, land - 0.03); } }
      const d = { x, y, up: kind, far: 1e9, near: 0, size: s.rand(), born: s.age, gone: 0 };
      for (let i = 0; i < n; i++) if (up[i] === kind) { const v = (X[i] - x) ** 2 + (Y[i] - y) ** 2; if (v < d.far) { d.far = v; d.near = i; } }
      if (d.far > 0.00022) drops.push(d);
    };
    const pools = Array.from({ length: 5 }, () => [R(-0.9, 0.9) * wide, R(-0.45, land - 0.12)]);
    add(-1, 0, land, 1, 0); add(-1, 0, land, 0, 0);
    const amount = s.knob('many', 700); for (let i = 0; i < amount; i++) { drop(1); drop(0); }
    const grow = (t) => {
      const first = n; for (let i = 0; i < n; i++) { px[i] = py[i] = 0; hits[i] = 0; }
      const reach = s.knob('reach', 0.16) ** 2, seen = [false, false];
      for (const d of drops) if (!d.gone && d.far < reach) seen[d.up] = true;
      for (const d of drops) if (!d.gone && (d.far < reach || !seen[d.up])) { const i = d.near, l = Math.sqrt(d.far) || 1; px[i] += (d.x - X[i]) / l; py[i] += (d.y - Y[i]) / l; hits[i]++; }
      const mess = s.knob('mess', 0.35);
      for (let i = 0; i < first && n < MAX; i++) if (hits[i]) {
        let dx = px[i] / hits[i] + R(-mess, mess), dy = py[i] / hits[i] + R(-mess, mess) + (up[i] ? 0.12 : -0.08); const l = Math.hypot(dx, dy) || 1; dx = dx / l * STEP; dy = dy / l * STEP;
        const y = up[i] ? Math.max(Y[i] + dy, land + 0.02 * Math.min(1, Math.abs(X[i]) * 8)) : Math.min(Y[i] + dy, land); add(i, X[i] + dx, y, up[i], t);
      }
      for (const d of drops) if (!d.gone && d.far < (t < 22 ? 0.00034 : 0.00016)) d.gone = t; // сначала крупные ветви, потом мелкие
      pipe.fill(0, 0, n); for (let i = n - 1; i >= 0; i--) { pipe[i] += 1; if (P[i] >= 0) pipe[P[i]] += pipe[i]; } // толщина — сколько веток питается отсюда
      return n > first;
    };
    return {
      step(t) {
        rain = clamp(rain + (t > nextRain && t < nextRain + 3.5 ? 0.012 : -0.008), 0, 1);
        if (rain > 0.3 && t < nextRain + 3.5) for (let k = 0; k < 2; k++) { drop(0); drop(1); }
        if (t > nextRain + 3.5) { nextRain = t + 6.5; showers++; }
        if (++tick % (t < 9 ? 12 : 19) === 0) { grow(t); drops = drops.filter((d) => !d.gone || t - d.gone < 0.6); }
      },
      draw(out) {
        const t = s.age, thick = s.knob('thick', 1); let m = 0;
        for (let i = 0; i < n; i++) {
          const p = P[i]; size[i] += (0.00105 * Math.pow(pipe[i], 0.42) * thick - size[i]) * 0.06;
          if (p < 0) { lines.put(i, 0, 0, 0, 0, 0, 0, 0, 0); continue; }
          const k = clamp((t - born[i]) / 0.15, 0, 1); lines.put(i, X[p], Y[p], Math.max(size[p] * (P[p] < 0 ? 0 : 1), size[i]), up[i], X[p] + (X[i] - X[p]) * k, Y[p] + (Y[i] - Y[p]) * k, size[i], path[i]);
          if (up[i] && pipe[i] < 26 && luck[i] < 0.75) { const g = clamp((t - born[i] - 0.4) / 2.5, 0, 1), side = luck[i] < 0.375 ? 1 : -1, a = Math.atan2(Y[i] - Y[p], X[i] - X[p]) + side * (0.5 + luck[i]), r = 0.0105 * g * (0.7 + luck[i]); if (g > 0) leaves.put(m++, X[i] + Math.cos(a) * r, Y[i] + Math.sin(a) * r, a, r, luck[i] / 0.75, 0, 0, 0); }
        }
        leafCount = m; const k = Math.min(drops.length, dots.max);
        for (let i = 0; i < k; i++) { const d = drops[i], v = clamp((t - d.born) * 1.5, 0, 1) * (d.gone ? clamp(1 - (t - d.gone) / 0.6, 0, 1) : 1); dots.put(i, d.x, d.y, 0, 0.005 + 0.005 * d.size, d.up, v * 0.8, 0, 0); }
        ctx.run('back', out.color, { uSeed: s.seed, uLand: land, uRain: rain, uSun: Math.sin(t * 0.11 - 1.1) });
        if (k) ctx.run('drops', out.color, {}, { uState: dots.send() }, { blend: 'over', tris: k * 6 });
        ctx.run('wood', out.color, {}, { uState: lines.send() }, { blend: 'over', tris: n * 6 });
        if (m) ctx.run('leaf', out.color, {}, { uState: leaves.send() }, { blend: 'over', tris: m * 6 });
      },
      facts: () => [`побегов ${ru(n)}, листьев ${ru(leafCount)}`, `дождей прошло: ${showers}`],
    };
  });

  // --- Плющ на руинах: год за годом --------------------------------------------------------------------------------------
  const YEAR = 24, YEARS = `uniform float uYear; float season(float luck){ return fract(uYear + (luck - .5)*.07); }\n`;
  const LEAF = `float f = season(vB.y), start = .66 + .13*fract(vB.y*7.3), q = clamp((f - start)/.13, 0., 1.), low = -.468 + .02*fract(vB.y*13.);
    size *= smoothstep(.0, .14, f)*clamp((uTime - vB.x)/1.6, 0., 1.)*(1. - smoothstep(.9, .99, f)); if (uTime < vB.x) size = 0.;
    if (vB.w > .5) size *= smoothstep(.14, .24, f)*(1. - smoothstep(.4, .5, f));
    float drop = q*q*(1.2 + .5*vB.y); vec2 fell = vec2(.05*sin(q*8. + vB.y*40.) + .1*q*(vB.y - .3), -drop); p += fell*step(.001, q); if (p.y < low) { p.y = low; } turn += q*5.*(vB.y - .5) + .07*sin(uTime*1.7 + vB.y*50. + p.x*6.)*(1. + 2.*uBass);
    p += uDrop; vF = f; `;
  push({ id: 'ivy', name: 'Плющ на руинах', group: 'life', duration: 58 }, {
    wall: [FRAG + NOISE + BICUBIC + YEARS + `uniform sampler2D uWall;
      float stone(vec2 u, float d){ vec2 q = u*vec2(8.5, 19.); q.x += .5*mod(floor(q.y), 2.) + .25*hash3(vec3(floor(q.y), 1., 3.)).x; vec2 i = floor(q), f = fract(q); vec3 h = hash3(vec3(i, 9.)); vec2 e = min(f, 1. - f)/vec2(8.5, 19.);
        return smoothstep(0., .0065 + .004*h.x, min(e.x, e.y))*(.6 + .4*h.y) + .35*fbm(u*26., 3., 3) + .5*smoothstep(.026, .018, d) ; }
      void main(){ vec2 u = UV, q = gl_FragCoord.xy/uRes; vec2 dd = bicubic(uWall, q).xy; float d = dd.x, f = fract(uYear), cold = smoothstep(.72, .86, f)*(1. - smoothstep(.97, 1., f));
        vec2 sun = vec2(.35*sin(uTime*.06 + 1.), .2); vec3 c = mix(bright(uPhase + .46)*.3, palette(uPhase + .06)*.3 + .01, smoothstep(-.3, .5, u.y)); c += bright(uPhase + .48)*.35*exp(-length(u - sun)*4.);
        c = mix(c, vec3(dot(c, vec3(.3, .6, .1)))*1.2, .6*cold);
        float hill = -.2 + .12*noise(vec3(u.x*1.6 + uSeed.x, 2., 2.)) + .03*noise(vec3(u.x*7. + uSeed.x, 5., 2.)); c = mix(c, palette(uPhase + .1)*.05 + bright(uPhase + .46)*.05, smoothstep(hill + .004, hill - .004, u.y)*.85);
        float px = 1./uRes.y, on = smoothstep(-px, px, d); vec2 e = vec2(1.5/uRes.y, 0.);
        float deep = bicubic(uWall, q + vec2(-.02*uRes.y/uRes.x, .012)).y, jamb = smoothstep(-px, px, deep)*(1. - on)*step(dd.y, 0.); // толщина стены в проёме c = mix(c, mix(palette(uPhase + .12), vec3(.3), .5)*.09 + .006, jamb);
        if (on > 0.) { float h = stone(u, dd.y), hx = stone(u + e, bicubic(uWall, q + vec2(e.x*uRes.y/uRes.x, 0.)).y) - h, hy = stone(u + e.yx, bicubic(uWall, q + vec2(0., e.x)).y) - h; vec3 N = normalize(vec3(-vec2(hx, hy)*2.2, 1.)), L = normalize(vec3(-.6, .75, .6));
          vec3 id = hash3(vec3(floor(u*vec2(8.5, 19.)), 2.)); vec3 w = mix(palette(uPhase + .15 + .05*id.x), vec3(.4, .37, .34), .55)*(.16 + .07*h + .04*id.y)*(.25 + 1.1*max(dot(N, L), 0.)); w *= .75 + .35*smoothstep(-.5, .4, u.y);
          w += vec3(.5, .55, .6)*cold*smoothstep(.3, .9, N.y + .25*noise(vec3(u*30., 1.)))*.5; c = mix(c, w, on); }
        float g = -.445 + .012*noise(vec3(u.x*5. + uSeed.x, 1., 8.)) + .007*abs(noise(vec3(u.x*80., 1., 8.))); vec3 grass = mix(palette(uPhase + .3)*.09 + .006, vec3(.3, .34, .4), cold); c = mix(c, grass*(1. + 6.*(u.y + .46)), smoothstep(g + px, g - px, u.y));
        if (cold > 0.) for (float k = 0.; k < 3.; k++) { vec2 s = u*(12. + 7.*k) + vec2(sin(uTime*.5 + k)*.6, uTime*(1.8 - .3*k)); vec3 h = hash3(vec3(floor(s), k)); c += .35*cold*smoothstep(.09, .03, length(fract(s) - .25 - .5*h.xy))*step(h.z, .5); }
        outColor = vec4(max(c, 0.), 1.); }`],
    copy: [FRAG + 'uniform sampler2D uTex; void main(){ outColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }'],
    stem: strokes(`float side = vAt.y/max(r, pix); vec3 c = mix(palette(uPhase + .2), vec3(.3, .2, .14), .5)*(.1 + .3*sqrt(max(1. - side*side, 0.))*(.7 - .3*side)); outColor = vec4(c*cover, cover);`),
    leaf: sprites(`float a = atan(u.y, u.x), r = length(u), m; vec3 c;
      if (vB.w > .5) { m = smoothstep(.0, -.12, r - .55 - .35*cos(a*5.)); c = mix(bright(uPhase + .72), vec3(1), .35)*(.55 + .4*r); c = mix(c, bright(uPhase + .5), smoothstep(.28, .2, r)); }
      else { float edge = .5 + .42*pow(abs(cos(a*2.5)), .8)*(.75 + .25*cos(a)); m = smoothstep(edge + pix, edge - pix, r); float vein = smoothstep(.1, .0, abs(sin(a*2.5))*r)*step(.05, r);
        float old = smoothstep(.48, .66, vF + .1*(vB.y - .5)); c = mix(bright(uPhase + .3 + .08*vB.z), bright(uPhase + .6 + .2*vB.z), old)*(.24 + .2*vB.z + .13*dot(u, vec2(-.6, .8)) + .1*vein)*(1. - .12*old); }
      if (uShade > .5) { outColor = vec4(0., 0., 0., .4*m); return; } outColor = vec4(c*m, m);`, LEAF, 'flat out float vF;').map((x, i) => x.replace('precision highp sampler2D;\n', `precision highp sampler2D;\nuniform float uShade; uniform vec2 uDrop;\n${i ? YEARS : ''}`)),
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, W = 512, H = Math.round(W / asp), R = (a, b) => a + s.rand() * (b - a), wall = new Float32Array(W * H * 4), spans = Math.max(1, Math.round(asp * R(1.5, 2.3))), wide = asp / spans, holes = [], shift = R(0, wide), wave = [R(0, 9), R(0, 9), R(0, 9)];
    for (let i = -1; i <= spans; i++) { // арки внизу, окна вверху
      const x = -asp / 2 + (i + 0.5) * wide + shift; const r = wide * R(0.26, 0.32); holes.push([x, -0.5, Math.min(R(-0.08, -0.03), 0.06 - r), r]); if (s.rand() < 0.8) holes.push([x, 0.12, 0.2 + R(-0.02, 0.02), wide * R(0.12, 0.17)]);
    }
    const hole = (x, y) => { let d = 1; for (const [hx, y0, y1, r] of holes) { const u = Math.abs(x - hx), v = y > y1 ? Math.hypot(u, y - y1) - r : Math.max(u - r, y0 - y); d = Math.min(d, v); } return d; };
    const crest = (x) => 0.33 + 0.09 * Math.sin(x * 2.3 + wave[0]) + 0.05 * Math.sin(x * 5.1 + wave[1]) + 0.022 * Math.sin(x * 17 + wave[2]), solid = (x, y) => Math.min(hole(x, y), crest(x) - y);
    const top = Array.from({ length: W }, (_, i) => crest(((i + 0.5) / W - 0.5) * asp));
    for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k += 4) { const x = ((i + 0.5) / W - 0.5) * asp, y = (j + 0.5) / H - 0.5; const d = hole(x, y); wall[k] = Math.min(d, top[i] - y); wall[k + 1] = d; }
    const uWall = ctx.data(W, H, wall), smooth = ctx.target(W, H, { linear: true, full: true }), stems = figures(ctx, 11000), leaves = figures(ctx, 11000), CELL = 0.012, cols = Math.ceil(asp / CELL) + 2, rows = Math.ceil(1 / CELL) + 2, crowd = new Uint8Array(cols * rows);
    const cell = (x, y) => clamp(Math.floor((y + 0.5) / CELL), 0, rows - 1) * cols + clamp(Math.floor((x + asp / 2) / CELL), 0, cols - 1);
    let tips = [], n = 0, m = 0; const starts = s.knob('many', 7), year = (t) => t / YEAR + 0.1;
    ctx.run('copy', smooth, {}, { uTex: uWall }); // для плавного увеличения нужна сглаживаемая копия
    const nodes = []; for (let i = 0, tries = 0; i < starts && tries < 900; tries++) { const x = ((i + s.rand()) / starts - 0.5) * asp + (tries > 300 ? R(-0.3, 0.3) : R(-0.08, 0.08)); if (solid(x, -0.4) > 0.012) { tips.push({ x, y: -0.46, a: Math.PI / 2, r: 0.0042, run: 0, w: R(0, 9) }); i++; } }
    return {
      step(t) {
        const f = year(t) % 1; if (f > 0.62) return; // осенью и зимой плющ не растёт
        const pace = 0.00085 * s.knob('pace', 1), split = s.knob('split', 0.055), fresh = [];
        for (const p of tips) {
          p.w += 0.05; const go = (a) => { const x = p.x + Math.cos(a) * 0.017, y = p.y + Math.sin(a) * 0.017, d = solid(x, y); return (d < 0.006 ? -3 + d * 9 : 0) - 0.3 * crowd[cell(x, y)] + 0.13 * Math.sin(a) + (Math.abs(x) > asp / 2 ? -2 : 0); };
          const a = p.a + 0.07 * Math.sin(p.w) + R(-0.08, 0.08), list = [a, a + 0.25, a - 0.25, a + 0.8, a - 0.8]; let best = a, top = -9; for (const v of list) { const g = go(v) - 0.12 * Math.abs(v - a); if (g > top) { top = g; best = v; } }
          p.a += clamp(best - p.a, -0.12, 0.12); const x = p.x + Math.cos(p.a) * pace, y = p.y + Math.sin(p.a) * pace; p.run += pace; if (solid(x, y) < 0.001 && y > -0.44) { p.stuck = (p.stuck || 0) + 1; p.a += 0.15 * (p.w % 2 < 1 ? 1 : -1); if (p.stuck > 40) p.dead = true; continue; }
          p.x = x; p.y = y; if (p.px === undefined) { p.px = x; p.py = y; }
          if (p.run < 0.0075) continue; p.run = 0; if (n >= stems.max) { p.dead = true; continue; }
          const c = cell(x, y); if (crowd[c] < 250) crowd[c]++; if (crowd[c] > 5) p.dead = true;
          const r = Math.max(0.0008, p.r * 0.987); stems.put(n++, p.px, p.py, p.r, t, x, y, r, 0); nodes.push(x, y, p.a, r); p.px = x; p.py = y; p.r = r;
          for (let k = 0; k < 2; k++) if (m < leaves.max && y > -0.43 && s.rand() < 0.42) { const b = p.a + (k ? 1 : -1) * R(0.6, 1.6), l = R(0.004, 0.016), flower = s.rand() < 0.07; leaves.put(m++, x + Math.cos(b) * l, y + Math.sin(b) * l, b, flower ? R(0.006, 0.01) : R(0.009, 0.0165), t + R(0, 0.8), s.rand(), s.rand(), +flower); }
          if (s.rand() < split && tips.length + fresh.length < 90) fresh.push({ x, y, a: p.a + (s.rand() < 0.5 ? 1 : -1) * R(0.5, 1.1), r: r * 0.72, run: 0, w: R(0, 9) });
        }
        tips = tips.filter((p) => !p.dead).concat(fresh);
        if (tips.length < 14 && nodes.length && s.rand() < 0.2) { const i = Math.floor(s.rand() * nodes.length / 4) * 4; tips.push({ x: nodes[i], y: nodes[i + 1], a: nodes[i + 2] + R(-1.5, 1.5), r: nodes[i + 3] * 0.8, run: 0, w: R(0, 9) }); }
      },
      draw(out) {
        const uYear = year(s.age); ctx.run('wall', out.color, { uSeed: s.seed, uYear }, { uWall: smooth }); if (!n) return;
        ctx.run('stem', out.color, {}, { uState: stems.send() }, { blend: 'over', tris: n * 6 }); if (!m) return; leaves.send();
        ctx.run('leaf', out.color, { uYear, uShade: 1, uDrop: [0.0035, -0.0045] }, { uState: leaves.tex }, { blend: 'over', tris: m * 6 });
        ctx.run('leaf', out.color, { uYear, uShade: 0, uDrop: [0, 0] }, { uState: leaves.tex }, { blend: 'over', tris: m * 6 });
      },
      facts: () => { const y = year(s.age), f = y % 1; return [`год ${Math.floor(y) + 1}, ${f < 0.22 ? 'весна' : f < 0.5 ? 'лето' : f < 0.78 ? 'осень' : 'зима'}`, `листьев и цветков выросло ${ru(m)}`]; },
    };
  });

  // --- Коралл: линия растёт, но не может пересечь себя -----------------------------------------------------------------
  push({ id: 'coral', name: 'Коралл', group: 'life', duration: 52 }, {
    fill: [FRAG + 'void main(){ outColor = vec4(gl_FrontFacing ? 1. : -1., 0., 0., 0.); }', HEAD + `uniform sampler2D uState; void main(){ int id = gl_VertexID/3, k = gl_VertexID % 3; vec4 e = texelFetch(uState, ivec2(id % 256, id/256), 0);
      vec2 p = k == 0 ? vec2(0) : k == 1 ? e.xy : e.zw; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
    // x — внутри ли, y — когда линия сюда дошла
    mark: [FRAG + 'uniform sampler2D uTex, uNew; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 o = texelFetch(uTex, p, 0); float v = min(abs(texelFetch(uNew, p, 0).x), 1.); outColor = vec4(v, v > .5 ? (o.x > .5 ? o.y : uTime) : o.y, 0., 0.); outColor.z = v*outColor.y; }'],
    copy: [FRAG + 'uniform sampler2D uTex; void main(){ outColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }'],
    look: [FRAG + NOISE + `uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes, u = UV; float a = textureLod(uTex, q, 1.).x, b = textureLod(uTex, q, 2.6).x, d = textureLod(uTex, q, 3.8).x, w = textureLod(uTex, q, 2.).z/max(textureLod(uTex, q, 2.).x, .02), on = smoothstep(.35, .65, a);
      float h = .35*b + .65*d, grain = noise(vec3(u*90., 1.)), young = exp(-(uTime - w)*.55)*on, rim = on*(1. - smoothstep(.45, .95, b)), sea = fbm(u*3. + uSeed + uTime*.02, uTime*.05, 4);
      float hue = uPhase + .2 + w*.017 + .1*d; outColor = vec4(h*on*1.2 + .03*grain*on + .06*sea*(1. - on), mix(uPhase + .04 + .08*sea, hue, on), mix(.045 + .05*sea + .05*d, .28 + .62*h, on), .22*rim*(1. + uBass) + .3*young + .01 + .1*h*on); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const MAX = 9000, asp = ctx.w / ctx.h, R = (a, b) => a + s.rand() * (b - a), X = new Float32Array(MAX), Y = new Float32Array(MAX), DX = new Float32Array(MAX), DY = new Float32Array(MAX), N = new Int32Array(MAX), P = new Int32Array(MAX), near = new Uint8Array(MAX), LINK = new Int32Array(MAX), edges = new Float32Array(256 * Math.ceil(MAX / 256) * 4);
    const uState = ctx.data(256, Math.ceil(MAX / 256), edges), o = { mips: true }, fresh = ctx.target(ctx.w, ctx.h), f = swap(() => ctx.target(ctx.w, ctx.h, o)); ctx.clear(f.a, [0, 0, 0, 0]);
    let n = 0, full = false; const loops = 1 + Math.floor(s.rand() * 3), seeds = s.knob('many', loops), fold = () => s.knob('fold', 0.03), HX = asp / 2 + 0.03, HY = 0.53;
    for (let k = 0; k < seeds; k++) {
      const c = seeds === 1 ? [0, 0] : [Math.cos(k / seeds * TAU + s.seed[0]) * asp * 0.24, Math.sin(k / seeds * TAU + s.seed[0]) * 0.24], m = 40, from = n, r = R(0.03, 0.05), w = R(0, 6);
      for (let i = 0; i < m; i++) { const a = i / m * TAU, q = r * (1 + 0.15 * Math.sin(3 * a + w)); X[n] = c[0] + Math.cos(a) * q; Y[n] = c[1] + Math.sin(a) * q; N[n] = from + (i + 1) % m; P[n] = from + (i + m - 1) % m; n++; }
    }
    const split = (i) => { const j = N[i], k = n++; X[k] = (X[i] + X[j]) / 2 + R(-1, 1) * 1e-4; Y[k] = (Y[i] + Y[j]) / 2 + R(-1, 1) * 1e-4; N[i] = k; P[k] = i; N[k] = j; P[j] = k; };
    const live = () => {
      const D = fold(), D2 = D * D, long = D * 0.36, cols = Math.ceil(2 * HX / D) + 1, rows = Math.ceil(2 * HY / D) + 1, grid = new Int32Array(cols * rows).fill(-1), at = (v, h) => Math.floor((v + h) / D);
      for (let i = 0; i < n; i++) { const c = at(Y[i], HY) * cols + at(X[i], HX); LINK[i] = grid[c]; grid[c] = i; }
      for (let i = 0; i < n; i++) {
        const x = X[i], y = Y[i], a = N[i], b = P[i], cx = at(x, HX), cy = at(y, HY); let fx = 0, fy = 0, c = 0;
        for (let v = Math.max(0, cy - 1); v <= Math.min(rows - 1, cy + 1); v++) for (let u = Math.max(0, cx - 1); u <= Math.min(cols - 1, cx + 1); u++) for (let j = grid[v * cols + u]; j >= 0; j = LINK[j]) {
          if (j === i || j === a || j === b) continue; const dx = x - X[j], dy = y - Y[j], d2 = dx * dx + dy * dy; if (d2 >= D2 || d2 < 1e-12) continue; const d = Math.sqrt(d2), k = (1 - d / D) / d; fx += dx * k; fy += dy * k; c++;
        }
        near[i] = Math.min(c, 255); const l = Math.hypot(fx, fy), k = Math.min(0.0016, l * 0.0011) / (l || 1);
        DX[i] = fx * k + ((X[a] + X[b]) / 2 - x) * 0.22; DY[i] = fy * k + ((Y[a] + Y[b]) / 2 - y) * 0.22;
      }
      for (let i = 0; i < n; i++) { X[i] = clamp(X[i] + DX[i], -HX + 0.001, HX - 0.001); Y[i] = clamp(Y[i] + DY[i], -HY + 0.001, HY - 0.001); }
      const m = n, rate = 0.005 * s.knob('pace', 1);
      for (let i = 0; i < m && n < MAX; i++) { const j = N[i], d = Math.hypot(X[i] - X[j], Y[i] - Y[j]); if (d > long || (s.rand() < rate && d > long * 0.3 && near[i] < 11)) split(i); }
      full = n >= MAX;
    };
    return {
      step: live,
      draw(out) {
        for (let i = 0, j = 0; i < n; i++, j += 4) { const k = N[i]; edges[j] = X[i]; edges[j + 1] = Y[i]; edges[j + 2] = X[k]; edges[j + 3] = Y[k]; }
        ctx.write(uState, edges); ctx.clear(fresh); ctx.run('fill', fresh, {}, { uState }, { blend: 'add', tris: n * 3 });
        ctx.run('mark', f.b, {}, { uTex: f.a, uNew: fresh }); f.flip(); ctx.mips(f.a);
        ctx.run('look', out.g, { uSeed: s.seed }, { uTex: f.a }); ctx.run('lit', out.color, { uRelief: 0.022 }, { uG: out.g });
      },
      facts: () => [`в линии ${ru(n)} точек${full ? ', больше не растёт' : ''}`, `зародышей: ${seeds}`],
    };
  });

  // --- Трещины: земля сохнет, дождь их затягивает ------------------------------------------------------------------------
  push({ id: 'cracks', name: 'Трещины', group: 'physics', duration: 54 }, {
    cut: strokes('float w = max(r, .3*pix), a = smoothstep(w*1.15 + pix, w*.35, dist)*min(1., r/pix); outColor = vec4(a);', 'uShut*(.35 + .65*(1. - exp(-max(uTime - vA.w, 0.)*.16*vB.w)))').map((x) => x.replace('precision highp sampler2D;\n', 'precision highp sampler2D;\nuniform float uShut;\n')),
    look: [FRAG + NOISE + `uniform sampler2D uTex; uniform float uWet;
      void main(){ vec2 q = gl_FragCoord.xy/uRes, u = UV; float a = textureLod(uTex, q, 0.).x, b = textureLod(uTex, q, 3.5).x, d = textureLod(uTex, q, 5.5).x, n = fbm(u*5. + uSeed, 1., 5), g = noise(vec3(u*110., 2.)), ring = 0.;
        if (uWet > 0.) for (float k = 0.; k < 3.; k++) { vec2 p = u*(7. + 4.*k) + k*3.7; float t = uTime*1.3 + k*.37 + hash3(vec3(floor(p), k)).z; vec3 h = hash3(vec3(floor(p), k + floor(t)*3.)); float r = length(fract(p) - .3 - .4*h.xy), e = fract(t)*.3; ring += sin((r - e)*70.)*exp(-pow((r - e)*22., 2.))*(1. - fract(t)); }
        float high = .5 + .16*n + .03*g*(1. - uWet) + .5*(1. - uWet)*b*(1. - a) - .95*a + .035*ring*uWet, dry = 1. - uWet;
        outColor = vec4(high, uPhase + .24 + .1*n + .05*d - .06*uWet, ((.34 + .22*n + .05*g)*(.55 + .45*dry) + .16*b*dry)*(1. - .93*a), 1.5*a*a*smoothstep(.1, .8, b)*(.6 + 1.2*uBass) + .06*uWet*max(ring, 0.)); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const asp = ctx.w / ctx.h, MAX = 9000, DRY = 21, WET = 6, CELL = 0.005, cols = Math.ceil((asp + 0.1) / CELL), rows = Math.ceil(1.1 / CELL), map = new Int32Array(cols * rows), lines = figures(ctx, MAX), img = ctx.target(ctx.w, ctx.h, { mips: true }), R = (a, b) => a + s.rand() * (b - a);
    const cell = (x, y) => { const u = Math.floor((x + asp / 2 + 0.05) / CELL), v = Math.floor((y + 0.55) / CELL); return u < 0 || v < 0 || u >= cols || v >= rows ? -1 : v * cols + u; };
    let tips = [], roots = [], n = 0, paths = 0, start = 0, wet = 0, bed = 0;
    const seed = (t) => { map.fill(0); n = 0; paths = 0; tips = []; roots = []; bed++; const k = 3 + Math.floor(s.rand() * 3); for (let i = 0; i < k; i++) { const x = ((i + R(0.2, 0.8)) / k - 0.5) * asp, y = R(-0.4, 0.4), a = R(0, TAU), id = ++paths; roots.push([x, y]); for (let j = 0; j < 3; j++) tips.push({ x, y, a: a + j * TAU / 3 + R(-0.2, 0.2), id, w: 1, wait: t + i * 0.7, age: 0 }); } };
    const free = (x, y, a) => { let d = 0.012; for (; d < 0.6; d += CELL) { const c = cell(x + Math.cos(a) * d, y + Math.sin(a) * d); if (c < 0 || map[c]) break; } return d; };
    seed(0);
    return {
      step(t) {
        const now = t - start; wet = clamp(wet + (now > DRY ? 0.006 : -0.009), 0, 1);
        if (now > DRY + WET) { start = t; seed(t + 1.2); return; }
        if (now > DRY) return;
        const mess = s.knob('mess', 0.09), plate = s.knob('plate', 0.1), limit = Math.max(plate, 0.42 * Math.exp(-now * 0.16)), fresh = [];
        for (const p of tips) {
          if (t < p.wait) continue; p.age++; p.a += R(-mess, mess) * 1.3; const l = 0.0042, x = p.x + Math.cos(p.a) * l, y = p.y + Math.sin(p.a) * l, c = cell(x, y); if (c < 0 || n >= MAX) { p.dead = true; continue; }
          lines.put(n++, p.x, p.y, 0.0052 * p.w, t, x, y, 0.0052 * p.w, 1); if (map[c] && map[c] !== p.id && p.age > 3) { p.dead = true; continue; }
          if (map[c] === p.id && p.age > 6 && cell(p.x, p.y) !== c) { p.own = (p.own || 0) + 1; if (p.own > 2) { p.dead = true; continue; } } p.x = x; p.y = y; p.mark = p.mark || []; p.mark.push(c); if (p.mark.length > 3) map[p.mark.shift()] ||= p.id;
        }
        for (const p of tips) if (p.dead && p.mark) for (const c of p.mark) map[c] ||= p.id;
        tips = tips.filter((p) => !p.dead);
        for (let k = 0; k < 8 && n > 40 && tips.length < 26; k++) { // от готовой трещины отходит новая, под прямым углом
          const i = Math.floor(s.rand() * n) * 8, A = lines.a, dx = A[i + 4] - A[i], dy = A[i + 5] - A[i + 1], a = Math.atan2(dy, dx) + (s.rand() < 0.5 ? 1 : -1) * Math.PI / 2, x = A[i], y = A[i + 1]; if (t - A[i + 3] < 0.6 || roots.some((o) => Math.hypot(o[0] - x, o[1] - y) < limit * 0.75)) continue;
          if (free(x, y, a) > limit && free(x + Math.cos(a) * limit * 0.4, y + Math.sin(a) * limit * 0.4, a + Math.PI / 2) > limit * 0.42 && free(x + Math.cos(a) * limit * 0.4, y + Math.sin(a) * limit * 0.4, a - Math.PI / 2) > limit * 0.42) roots.push([x, y]), tips.push({ x, y, a, id: ++paths, w: clamp(A[i + 2] / 0.0052 * R(0.62, 0.9), 0.2, 1), wait: 0, age: 0 });
        }
      },
      draw(out) {
        ctx.clear(img); if (n) ctx.run('cut', img, { uShut: s.knob('wide', 1) * (1 - Math.min(1, wet * 1.15) * (s.age - start > DRY ? 1 : 0)) }, { uState: lines.send() }, { blend: 'over', tris: n * 6 }); ctx.mips(img);
        ctx.run('look', out.g, { uSeed: s.seed, uWet: wet }, { uTex: img }); ctx.run('lit', out.color, { uRelief: 0.011 }, { uG: out.g });
      },
      facts: () => [wet > 0.05 && s.age - start > DRY ? 'идёт дождь, трещины смыкаются' : `трещин ${ru(paths)}`, `засуха по счёту: ${bed}`],
    };
  });

  // --- Живые дюны: ветер переносит песок щепотками ---------------------------------------------------------------------------
  // Щепотка летит по ветру и чаще оседает там, где уже есть песок или нет ветра. Крутой склон осыпается
  push({ id: 'dunes', name: 'Живые дюны', group: 'physics', duration: 55 }, {
    blur: [FRAG + 'uniform sampler2D uTex, uNew; void main(){ ivec2 p = ivec2(gl_FragCoord.xy), n = ivec2(uRes); vec4 v = vec4(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) v += texelFetch(uNew, (p + ivec2(x,y) + n) % n, 0)*float((2 - abs(x))*(2 - abs(y)))/16.; outColor = mix(texelFetch(uTex, p, 0), v, .14); }'],
    look: [FRAG + BICUBIC + NOISE + `uniform sampler2D uTex; uniform vec2 uWind; uniform float uSun;
      float H(vec2 q){ return bicubic(uTex, q).x; }
      void main(){ vec2 q = gl_FragCoord.xy/uRes, u = UV, asp = vec2(uRes.y/uRes.x, 1.), side = vec2(-uWind.y, uWind.x); float e = 1.2/float(textureSize(uTex, 0).y), h = H(q), sand = smoothstep(.15, 1.1, h);
        vec2 g = vec2(H(q + vec2(e, 0.)*asp) - H(q - vec2(e, 0.)*asp), H(q + vec2(0., e)) - H(q - vec2(0., e)))*.27;
        float w = dot(u, uWind)*300. + 7.*noise(vec3(u*7., 1.)) + 1.5*noise(vec3(u*22., 3.)) - uTime*.35, rip = sin(w)*sand*(1. - smoothstep(.35, .9, length(g))); g += uWind*rip*.16; // рябь поперёк ветра
        float grit = noise(vec3(u*150., 1.)), rock = fbm(u*9. + uSeed, 1., 5); g += (1. - sand)*.14*vec2(noise(vec3(u*60., 4.)), noise(vec3(u*60., 7.)));
        float a = uSun; vec3 L = normalize(vec3(cos(a), sin(a), .5)), N = normalize(vec3(-g, 1.)); float lit = max(dot(N, L), 0.), shade = 1.;
        for (float i = 1.; i < 20.; i++) shade = min(shade, 1. - smoothstep(0., 1.6, H(q + L.xy*asp*e*i*.9) - h - i*.95));
        vec3 c = mix(palette(uPhase + .8 + .1*rock)*(.13 + .1*rock) + .01, mix(palette(uPhase + .5), bright(uPhase + .47), .6)*(.42 + .05*grit + .2*fbm(u*3. + uSeed, 6., 4) + .012*min(h, 16.)), sand);
        c = c*(lit*shade*.95 + .02) + c*mix(vec3(.8), bright(uPhase + .1), .45)*.26*(1. - .5*lit*shade); float crest = smoothstep(5., 15., h)*lit*shade; c += bright(uPhase + .5)*.12*crest;
        float dust = fbm(vec2(dot(u, uWind)*2.2 - uTime*.5, dot(u, side)*11.) + uSeed, uTime*.2, 4); c += bright(uPhase + .5)*.1*max(dust, 0.)*(.4 + sand)*(1. + 2.*uBass);
        outColor = vec4(max(c, 0.), 1.); }`],
  }, (ctx, s) => {
    const h = 200, w = Math.round(h * ctx.w / ctx.h), n = w * h, H = new Int16Array(n), a = new Float32Array(n * 4), uNew = ctx.data(w, h, a), f = swap(() => ctx.target(w, h, { full: true, linear: true, repeat: true })), much = s.knob('much', 2.8 + s.rand() * 2.4);
    for (let i = 0; i < n; i++) H[i] = Math.floor(much + s.rand()); ctx.clear(f.a, [much, 0, 0, 0]);
    let angle = s.rand() * TAU, goal = angle, turnAt = 17 + s.rand() * 6, turns = 0, wx = 1, wy = 0; const sun = s.rand() * TAU;
    const at = (x, y) => { x %= w; y %= h; return (y < 0 ? y + h : y) * w + (x < 0 ? x + w : x); };
    const shadow = (x, y, v) => { for (let k = 1; k < 13; k++) if (H[at(Math.round(x - wx * k), Math.round(y - wy * k))] - v > k * 0.3) return true; return false; };
    const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
    const slide = (x, y, sign) => { // осыпается, пока склон круче двух щепоток на клетку
      for (let guard = 0; guard < 40; guard++) {
        const i = at(x, y); let to = -1, top = 2; const r = Math.floor(s.rand() * 4);
        for (let k = 0; k < 4; k++) { const q = (k + r) & 3, j = at(x + DX[q], y + DY[q]), d = (H[i] - H[j]) * sign; if (d > top) { top = d; to = q; } }
        if (to < 0) return; const j = at(x + DX[to], y + DY[to]); H[i] -= sign; H[j] += sign; x += DX[to]; y += DY[to];
      }
    };
    const blow = (many) => {
      wx = Math.cos(angle); wy = Math.sin(angle); const L = 5;
      for (let c = 0; c < many; c++) {
        let x = Math.floor(s.rand() * w), y = Math.floor(s.rand() * h); const i = at(x, y); if (H[i] <= 0 || shadow(x, y, H[i])) continue; H[i]--; slide(x, y, -1);
        for (let k = 0; k < 30; k++) { x = Math.floor(x + wx * L + s.rand()); y = Math.floor(y + wy * L + s.rand()); const j = at(x, y), v = H[j]; if (s.rand() < (v > 0 ? 0.6 : 0.4) || shadow(x, y, v)) break; }
        x = ((x % w) + w) % w; y = ((y % h) + h) % h; H[at(x, y)]++; slide(x, y, 1);
      }
    };
    return {
      warm: [330, () => blow(9000)],
      step(t) { if (t > turnAt) { turnAt = t + 17; turns++; goal += (s.rand() < 0.5 ? -1 : 1) * (0.8 + s.rand() * 0.9); } angle += clamp(goal - angle, -0.006, 0.006); blow(Math.round(3600 * s.knob('blow', 1))); },
      draw(out) {
        for (let i = 0, j = 0; i < n; i++, j += 4) a[j] = H[i]; ctx.write(uNew, a); ctx.run('blur', f.b, {}, { uTex: f.a, uNew }); f.flip();
        ctx.run('look', out.color, { uSeed: s.seed, uWind: [Math.cos(angle), Math.sin(angle)], uSun: sun + s.age * 0.03 }, { uTex: f.a });
      },
      facts: () => { const k = Math.round((((angle % TAU) + TAU) % TAU) / TAU * 8) % 8; return [`ветер дует ${['вправо', 'вправо и вверх', 'вверх', 'влево и вверх', 'влево', 'влево и вниз', 'вниз', 'вправо и вниз'][k]}`, `ветер менялся: ${turns}`]; },
    };
  });
})();
