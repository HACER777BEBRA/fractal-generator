// Геометрия: мозаики и ветвление.
(function () {
  'use strict';
  const { HEAD, FRAG, NOISE, LIT } = KIT;
  const relief = (id, name, amount, body, create) => SCENES.push({
    id, name, group: 'geometry', duration: 50, programs: { field: [FRAG + NOISE + body], lit: [LIT] },
    create(ctx, s) {
      const p = create(s);
      return { facts: p.facts, draw(out) { ctx.run('field', out.g, { uSeed: s.seed, ...p.uniforms(s.age) }); ctx.run('lit', out.color, { uRelief: amount }, { uG: out.g }); } };
    },
  });

  // Гиперболическая мозаика {p, q}: точку отражаем, пока она не попадёт в исходный треугольник
  relief('hyperbolic', 'Гиперболическая мозаика', 0.03, `
    uniform vec4 uShape; uniform vec2 uMove; uniform float uSpin;
    vec2 mul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
    vec2 cdiv(vec2 a, vec2 b){ return vec2(dot(a,b), a.y*b.x - a.x*b.y)/max(dot(b,b), 1e-9); }
    void main(){
      vec2 z = UV/.47; float r = length(z), px = 1./(.47*uRes.y);
      if (r >= 1.) { float g = exp(-(r - 1.)*7.); outColor = vec4(0., uPhase + .45 + .2*fbm(UV*2., uTime*.05, 3), .03, .2*g*g + .5*exp(-(r - 1.)*60.)); return; }
      float scale = 2./(1. - r*r); // во столько раз растянуты расстояния
      z = rot(uSpin)*z; z = cdiv(z + uMove, vec2(1,0) + mul(vec2(uMove.x, -uMove.y), z));
      float P = 3.14159265/uShape.x, n = 0., turn = 0.;
      for (int i = 0; i < 60; i++) {
        float a = atan(z.y, z.x), k = round(a/(2.*P)); z = rot(-k*2.*P)*z;
        vec2 d = z - vec2(uShape.z, 0.); float d2 = dot(d,d); if (d2 >= uShape.w*uShape.w) break;
        z = vec2(uShape.z, 0.) + d*uShape.w*uShape.w/d2; n += 1.; turn += k;
      }
      float m = 2./max(1. - dot(z,z), 1e-4), a = abs(atan(z.y, z.x)), rr = length(z);
      float edge = (length(z - vec2(uShape.z, 0.)) - uShape.w)*m, spoke = rr*sin(min(a, P - min(a, P)))*m, spoke0 = abs(z.y)*m;
      float w = px*scale, fine = smoothstep(.9, .12, w*2.2);
      float petal = smoothstep(-.02, .02 + w, cos(a*uShape.x)*.5*(uShape.z - uShape.w)*.9 + (uShape.z - uShape.w)*.55 - rr), core = 1. - smoothstep(0., .015 + w, rr*m - .32);
      float line = smoothstep(.035 + w, .012, edge), hue = uPhase + .17*n + .5*petal*(.4 + .2*mod(n, 2.)) + uTime*.006;
      float ray = smoothstep(.02 + w, .004, spoke0)*(1. - petal);
      float height = min(edge*2.5, .5) + .35*petal + .25*core;
      outColor = vec4(height*fine, hue, mix(.25, (.22 + .3*petal)*(1. - .8*line) + .2*core, fine), fine*(.42*line + .16*ray + .35*core*(.6 + .4*sin(uTime + n))) + .22*exp(-(1. - r)*26.));
    }`, (s) => {
    const kind = [[7, 3], [5, 4], [6, 4], [4, 5], [8, 3], [5, 5], [4, 6], [3, 7]][Math.floor(s.rand() * 8)];
    const shape = () => { // мозаика есть не для всех пар: нужно, чтобы угловатости хватило на изгиб
      const p = s.knob('p', kind[0]); let q = s.knob('q', kind[1]); while ((p - 2) * (q - 2) <= 4) q++;
      const A = Math.PI / p, B = Math.PI / q, k = Math.sqrt(Math.cos(B) ** 2 - Math.sin(A) ** 2);
      return [p, q, Math.cos(B) / k, Math.sin(A) / k];
    };
    const a0 = s.rand() * 6.28;
    return {
      uniforms: (t) => { const r = 0.62 * Math.sin(t * 0.09 + 0.2), a = a0 + t * 0.07; return { uShape: shape(), uMove: [r * Math.cos(a), r * Math.sin(a)], uSpin: t * 0.04 }; },
      facts: () => { const [p, q] = shape(); return [`мозаика {${p}, ${q}}: ${p}-угольники, по ${q} в каждой вершине`]; },
    };
  });

  // Пенроуз: треугольники Робинсона делятся в золотом отношении, приближение бесконечно
  relief('penrose', 'Мозаика Пенроуза', 0.05, `
    uniform vec2 uAt; uniform float uZoom;
    const float G = .61803398875;
    float side(vec2 a, vec2 b, vec2 p){ vec2 e = b - a; return ((p.x - a.x)*e.y - (p.y - a.y)*e.x)/length(e); }
    void main(){
      float depth = 6. + uZoom, last = floor(depth), part = depth - last, size = exp2(-uZoom*.69424191363);
      vec2 p = uAt + rot(uTime*.015)*UV*size*uWide; float a = atan(p.y, p.x), k = floor(a/.62831853);
      vec2 A = vec2(0), B = 3.*vec2(cos(k*.62831853), sin(k*.62831853)), C = 3.*vec2(cos((k + 1.)*.62831853), sin((k + 1.)*.62831853));
      if (mod(k, 2.) != 0.) { vec2 t = B; B = C; C = t; }
      int kind = 0; float edge = 9., old = 9., hue = 0., was = 0.;
      for (int i = 0; i <= int(last); i++) {
        if (i == int(last)) { old = min(abs(side(A,B,p)), abs(side(A,C,p)))/size; was = float(kind)*.33 + .08*cos(atan(A.y - B.y - C.y + A.y, 2.*A.x - B.x - C.x)*5.); }
        if (kind == 0) { vec2 P = A + (B - A)*G; float s = side(P, C, p)*side(P, C, A); if (s > 0.) { kind = 1; vec2 a0 = A; A = P; B = C; C = a0; } else { vec2 c0 = C; A = c0; C = B; B = P; } }
        else { vec2 Q = B + (A - B)*G, R = B + (C - B)*G; float s = side(R, A, p)*side(R, A, C);
          if (s > 0.) { vec2 c0 = C, a0 = A; A = R; B = c0; C = a0; } else { float u = side(Q, R, p)*side(Q, R, B); vec2 a0 = A, b0 = B; if (u > 0.) { A = Q; B = R; C = b0; } else { kind = 0; A = R; B = Q; C = a0; } } }
      }
      edge = min(abs(side(A,B,p)), abs(side(A,C,p)))/size; vec2 ax = 2.*A - B - C; hue = float(kind)*.33 + .08*cos(atan(ax.y, ax.x)*5.);
      float f = smoothstep(.15, .85, part), w = 1.2/uRes.y, e1 = smoothstep(.0045 + w, .0015, old), e2 = smoothstep(.0045 + w, .0015, edge)*f;
      float line = max(e1, e2), dome = mix(min(old*9., 1.), min(min(edge, old + (1. - f))*9., 1.), f), wave = .5 + .5*sin(length(UV)*9. - uTime*.8 + mix(was, hue, f)*12.);
      outColor = vec4(dome*.6, uPhase + mix(was, hue, f) + .12*length(UV) + uTime*.006, (.28 + .5*dome)*(1. - .7*line), .75*line + .1*wave*dome);
    }`, (s) => {
    const a = s.rand() * 6.28, r = 0.25 + s.rand() * 0.6;
    return { uniforms: (t) => ({ uAt: [r * Math.cos(a), r * Math.sin(a)], uZoom: t * 0.2 }), facts: () => [`увеличение ×${Math.pow(1.618, s.age * 0.2).toFixed(1)}`] };
  });

  // Деревья: ветви вычисляются на CPU, растут и качаются на GPU
  const SPECIES = [
    { name: 'раскидистое', turn: [0.32, 0.52], keep: [0.74, 0.84], kids: 2, depth: 11, bend: 0.12 },
    { name: 'сакура', turn: [0.25, 0.7], keep: [0.7, 0.86], kids: 2, depth: 11, bend: 0.28 },
    { name: 'папоротниковое', turn: [0.55, 0.75], keep: [0.5, 0.62], kids: 3, depth: 8, bend: 0.06 },
    { name: 'коралл', turn: [0.3, 0.45], keep: [0.62, 0.8], kids: 3, depth: 8, bend: 0.2 },
  ];
  function growTree(rand, x, y, height, kind, out) {
    const R = (a, b) => a + rand() * (b - a);
    const branch = (x0, y0, ang, len, wid, birth, d) => {
      const a = ang + R(-1, 1) * kind.bend, x1 = x0 + Math.sin(a) * len, y1 = y0 + Math.cos(a) * len, grow = 1.6 * (0.55 + 0.45 * rand());
      out.push([x0, y0, x1, y1, birth, grow, wid, d / kind.depth]);
      if (d >= kind.depth || len < height * 0.006) { out.push([x1, y1, x1, y1, birth + grow, 1.5, R(0.6, 1.4) * height * 0.0085, 2 + rand()]); return; }
      const side = rand() < 0.5 ? -1 : 1;
      if (kind.kids === 3) branch(x1, y1, a * 0.92, len * R(0.78, 0.9), wid * 0.76, birth + grow * 0.85, d + 1);
      for (const s of [side, -side]) {
        if (d > 3 && rand() < 0.07) continue;
        branch(x1, y1, a * 0.95 + s * R(...kind.turn), len * R(...kind.keep), wid * (kind.kids === 3 ? 0.55 : 0.7), birth + grow * R(0.8, 1), d + 1);
      }
    };
    branch(x, y, R(-0.08, 0.08), height * (kind.kids === 3 ? 0.17 : 0.21), height * 0.018, 0.4, 0);
  }
  SCENES.push({
    id: 'trees', name: 'Растущие деревья', group: 'geometry', duration: 45,
    programs: {
      sky: [FRAG + NOISE + `void main(){ vec2 u = UV; float g = -.43 + .02*noise(vec3(u.x*2. + uSeed.x, 1., 1.));
        vec3 c = mix(bright(uPhase + .4)*.16, palette(uPhase)*.1 + .002, smoothstep(-.45, .4, u.y)); c += bright(uPhase + .4)*.25*exp(-dot(u + vec2(0,.42), u + vec2(0,.42))*5.);
        c += palette(uPhase + .3)*.12*max(fbm(u*vec2(1.5,4.) + uSeed + uTime*.01, uTime*.02, 4) + .1, 0.); if (u.y < g) c = mix(c*.25, palette(uPhase)*.02, clamp((g - u.y)*14., 0., 1.));
        outColor = vec4(c, 1.); }`],
      wood: [FRAG + `in vec3 vUv; in float vKind, vDepth; void main(){ float a;
          if (vKind > 1.5) { float r = length(vUv.xy); a = smoothstep(1., .0, r); a *= a; vec3 c = bright(uPhase + .55 + .3*fract(vKind)); outColor = vec4(c*a*(.42 + .9*uTreble), a*.5); }
          else { float w = max(vUv.z, 1.), e = (1. - abs(vUv.x))*w; a = clamp(e, 0., 1.)*min(vUv.z, 1.); float round_ = sqrt(max(1. - vUv.x*vUv.x, 0.));
            vec3 c = palette(uPhase + .2 + .35*vDepth)*(.12 + .5*round_*(.6 - .4*vUv.x)) + bright(uPhase + .4 + .3*vDepth)*(.04 + .3*vDepth); outColor = vec4(c*a, a); } }`,
        HEAD + `uniform sampler2D uState; out vec3 vUv; out float vKind, vDepth;
        vec2 wind(vec2 p){ float h = max(p.y + .43, 0.), t = uTime; return vec2(h*h*(.05*sin(t*.7 + p.x*2.) + .022*sin(t*1.9 + p.x*7. + p.y*5.)*(1. + 2.*uBass)), 0.); }
        void main(){ int id = gl_VertexID/6, k = gl_VertexID % 6, w = textureSize(uState, 0).x/2; ivec2 at = ivec2(id % w*2, id / w);
          vec4 s = texelFetch(uState, at, 0), q = texelFetch(uState, at + ivec2(1,0), 0); vec2 c = vec2(k == 1 || k == 2 || k == 4 ? 1. : -1., k == 2 || k == 4 || k == 5 ? 1. : 0.);
          float g = clamp((uTime - q.x)/q.y, 0., 1.), age = max(uTime - q.x, 0.); g = 1. - (1. - g)*(1. - g); vKind = q.w; vDepth = min(q.w, 1.);
          if (q.w > 1.5) { vec2 p = s.xy + wind(s.xy); float r = q.z*g*(1. + .12*sin(uTime*1.3 + s.x*40.)); vUv = vec3(c.x, c.y*2. - 1., 1.); p += vUv.xy*r*1.8; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }
          else { vec2 a = s.xy + wind(s.xy), e = mix(s.xy, s.zw, g); e += wind(e); vec2 d = normalize(e - a + 1e-6), n = vec2(d.y, -d.x);
            float half_ = q.z*(.25 + .75*(1. - exp(-age*.16)))*mix(1., .78, c.y)*step(1e-4, g), pix = half_*uRes.y; vUv = vec3(c.x, c.y, pix);
            vec2 p = mix(a - d*half_*.4, e, c.y) + n*c.x*max(half_, .5/uRes.y); gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); } }`],
    },
    create(ctx, s) {
      const list = [], asp = ctx.w / ctx.h, main = SPECIES[s.knob('kind', Math.floor(s.rand() * SPECIES.length), SPECIES.map((k) => k.name))];
      const mess = s.knob('mess', 1), open = s.knob('open', 1), tuned = (k) => ({ ...k, bend: k.bend * mess, turn: k.turn.map((v) => v * open) });
      const spots = asp > 1.3 ? [[-0.36, 0.55], [0.37, 0.62], [-0.19, 0.4], [0.2, 0.36]] : [];
      for (const [x, k] of spots) growTree(s.rand, x * asp, -0.43, 0.8 * k, tuned(SPECIES[Math.floor(s.rand() * SPECIES.length)]), list);
      growTree(s.rand, (s.rand() - 0.5) * 0.12, -0.44, 0.98, tuned(main), list);
      const segments = list.slice(0, 256 * 250).sort((a, b) => (a[7] > 1.5) - (b[7] > 1.5));
      const h = Math.ceil(segments.length / 256), array = new Float32Array(512 * h * 4);
      segments.forEach((v, i) => array.set(v, i * 8));
      const uState = ctx.data(512, h, array);
      return {
        draw(out) {
          ctx.run('sky', out.color, { uSeed: s.seed });
          ctx.run('wood', out.color, {}, { uState }, { blend: 'over', tris: segments.length * 6 });
        },
        facts: () => [`главное дерево: ${main.name}`, `${segments.length.toLocaleString('ru')} ветвей и цветков`],
      };
    },
  });
})();
