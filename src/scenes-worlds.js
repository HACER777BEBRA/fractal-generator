// Объёмные миры: своды, облёты, горы и фигуры из четвёртого измерения.
(function () {
  'use strict';
  const { HEAD, FRAG, space, explorer, frameOf, V, push } = KIT;

  // --- Клейновы своды: пространство складывается периодически и выворачивается шарами ------
  space('kleinian', 'Клейновы своды', {
    far: '4.2', tint: '.55', ember: '1.5', steps: 150, lod: '1.1', light: '2.1', safe: '.8', duration: 60,
    de: `float de(vec3 p){
      float s = 1.; trap = 1e9;
      for (int i = 0; i < 8; i++) { p = -1. + 2.*fract(.5*p + .5); float r2 = dot(p,p); if (i < 6) trap = min(trap, r2); float k = uMorph/r2; p *= k; s *= k; }
      return .25*abs(p.y)/s;
    }`,
    pilot(s) {
      const m = s.knob('uMorph', 1.02 + s.rand() * 0.1), fold = (v) => { v = 0.5 * v + 0.5; return 2 * (v - Math.floor(v)) - 1; };
      const de = ([x, y, z]) => {
        let c = 1;
        for (let i = 0; i < 8; i++) { x = fold(x); y = fold(y); z = fold(z); const k = m / (x * x + y * y + z * z); x *= k; y *= k; z *= k; c *= k; }
        return 0.25 * Math.abs(y) / c;
      };
      return explorer(s, de, 2.4, { room: 0.02, fov: 1.45, morph: m, speed: 0.0022, facts: [`сила выворачивания ${m.toFixed(2)}`] });
    },
  });

  // --- Гироид: одна поверхность делит пространство на два лабиринта ---------------------------
  space('gyroid', 'Гироид', {
    far: '4.6', tint: '.7', ember: '1.7', steps: 120, safe: '.75', light: '1.25', duration: 55,
    de: `float de(vec3 p){
      vec3 q = p*4.2; float g = dot(sin(q), cos(q.yzx)), shell = (abs(g) - .2)/7.2;
      vec3 w = p*25.2; float h = dot(sin(w), cos(w.yzx)); trap = .12 + .55*abs(h) + .1*abs(sin(q.x*.5 + q.z*.5));
      return max(shell, (uMorph - abs(h))/43.); // узор прорезан насквозь
    }`,
    pilot(s) {
      const m = 0.22 + s.rand() * 0.4;
      const de = ([x, y, z]) => { x *= 4.2; y *= 4.2; z *= 4.2; return (Math.abs(Math.sin(x) * Math.cos(y) + Math.sin(y) * Math.cos(z) + Math.sin(z) * Math.cos(x)) - 0.2) / 7.2; };
      return explorer(s, de, 3, { room: 0.05, fov: 1.4, morph: m, speed: 0.0032, facts: ['поверхность нигде не пересекает сама себя'] });
    },
  });

  // Облёт с постепенным сближением
  function orbiter(s, o) {
    const a0 = s.rand() * 6.28, sp = (s.rand() < 0.5 ? -1 : 1) * o.turn, m0 = s.rand() * o.vary, p = { fov: 1.05 };
    p.step = (t, look = t) => {
      const a = a0 + look * sp, e = o.rise * Math.sin(look * 0.07 + a0), k = Math.min(1, look / 36), dist = o.from + (o.to - o.from) * k * k * (3 - 2 * k);
      p.cam = [Math.cos(a) * Math.cos(e) * dist, Math.sin(e) * dist, Math.sin(a) * Math.cos(e) * dist];
      const aim = [o.aim * k * Math.sin(a), 0.2 * k * Math.sin(look * 0.06), -o.aim * k * Math.cos(a)];
      p.rot = frameOf(V.norm(V.add(aim, p.cam, -1)), [0.12 * Math.sin(look * 0.05), 1, 0]).mat;
      p.morph = m0 + o.morph(t);
    };
    p.facts = o.facts && (() => o.facts(p));
    p.step(0);
    return p;
  }

  // --- Кватернионное Жюлиа ---------------------------------------------------------------------
  const quatC = (m) => [0.5, 3.9, 1.4, 1.1].map((v, i) => 0.45 * Math.cos(v + m * [1.2, 1.7, 1.3, 2.5][i]) - (i ? 0 : 0.3));
  space('quat-julia', 'Кватернионное Жюлиа', {
    far: '6.', tint: '.6', ember: '2.', steps: 130, safe: '.85', light: '1.2', duration: 55, turns: true,
    de: `float de(vec3 p){
      float r = length(p); trap = 1.; if (r > 1.75) return r - 1.55;
      vec4 z = vec4(p, 0.), c = .45*cos(vec4(.5,3.9,1.4,1.1) + uMorph*vec4(1.2,1.7,1.3,2.5)) - vec4(.3,0,0,0); float d = 1., m = dot(z,z); trap = m;
      for (int i = 0; i < 11; i++) { d *= 4.*m; z = vec4(z.x*z.x - dot(z.yzw, z.yzw), 2.*z.x*z.yzw) + c; m = dot(z,z); trap = min(trap, m); if (m > 16.) break; }
      return .25*sqrt(m/max(d, 1e-20))*log(max(m, 1.0001));
    }`,
    pilot: (s) => orbiter(s, { turn: 0.1, vary: 30, from: 3.2, to: 2.1, rise: 0.6, aim: 0.25, morph: (t) => t * 0.022,
      facts: (p) => { const c = quatC(p.morph).map((v) => v.toFixed(2).replace('-', '−')); return [`c = (${c.join('; ')})`]; } }),
  });

  // --- Складчатый собор: сложить, повернуть, увеличить — девять раз -----------------------------
  space('kifs', 'Складчатый собор', {
    far: '7.', tint: '.5', ember: '1.1', steps: 130, safe: '.8', light: '1.25', duration: 55, turns: true,
    de: `float de(vec3 p){
      float s = 1.; trap = 1e9; float r = length(p); if (r > 2.6) { trap = 1.; return r - 2.3; }
      mat2 a = rot(.24*sin(uMorph)), b = rot(.2*sin(uMorph*.73 + 1.));
      for (int i = 0; i < 9; i++) {
        p.xy = a*p.xy; p = abs(p); if (p.x < p.y) p.xy = p.yx; if (p.x < p.z) p.xz = p.zx; if (p.y < p.z) p.yz = p.zy;
        p.yz = b*p.yz; p = p*2.6 - vec3(1.6, 1.6, 1.6)*vec3(1., .95, .62); if (p.z < -.5) p.z += 1.; s *= 2.6;
        if (i < 6) trap = min(trap, dot(p,p)*.5);
      }
      return (length(p) - 1.1)/s;
    }`,
    pilot: (s) => orbiter(s, { turn: 0.075, vary: 6.28, from: 4.2, to: 2.35, rise: 0.5, aim: 0.55, morph: (t) => t * 0.045 }),
  });

  // --- Полёт над горами ---------------------------------------------------------------------------
  // Высота считается одинаково здесь и в шейдере, чтобы камера не врезалась
  const cell = (x, y) => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0; n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  function land(x, y, oct) {
    let a = 0, b = 1, dx = 0, dy = 0;
    for (let i = 0; i < oct; i++) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const A = cell(ix, iy), B = cell(ix + 1, iy), C = cell(ix, iy + 1), D = cell(ix + 1, iy + 1), k = A - B - C + D;
      dx += 6 * fx * (1 - fx) * (B - A + k * uy); dy += 6 * fy * (1 - fy) * (C - A + k * ux);
      a += b * (A + (B - A) * ux + (C - A) * uy + k * ux * uy) / (1 + dx * dx + dy * dy); b *= 0.5;
      [x, y] = [1.6 * x + 1.2 * y, -1.2 * x + 1.6 * y];
    }
    return a;
  }
  space('mountains', 'Полёт над горами', {
    duration: 55,
    march: FRAG + `
uniform vec3 uCam; uniform mat3 uRot; uniform vec2 uJitter; uniform float uFov, uMorph;
float h1(ivec2 p){ uint n = uint(p.x)*374761393u + uint(p.y)*668265263u; n = (n ^ (n >> 13u))*1274126177u; return float(n ^ (n >> 16u))/4294967295.; }
vec3 vn(vec2 p){ vec2 i = floor(p), f = p - i, u = f*f*(3. - 2.*f), du = 6.*f*(1. - f); ivec2 k = ivec2(i); float a = h1(k), b = h1(k + ivec2(1,0)), c = h1(k + ivec2(0,1)), d = h1(k + 1);
  return vec3(a + (b - a)*u.x + (c - a)*u.y + (a - b - c + d)*u.x*u.y, du*(vec2(b - a, c - a) + (a - b - c + d)*u.yx)); }
float land(vec2 p, int o){ float a = 0., b = 1.; vec2 d = vec2(0); for (int i = 0; i < o; i++) { vec3 n = vn(p); d += n.yz; a += b*n.x/(1. + dot(d,d)); b *= .5; p = vec2(1.6*p.x + 1.2*p.y, -1.2*p.x + 1.6*p.y); } return a; }
float H(vec2 p, int o){ return land(p, o)*uHigh; }
float cloudy(vec2 p){ return vn(p).x*.5 + vn(p*2.1 + 3.).x*.27 + vn(p*4.3 + 7.).x*.14 + vn(p*8.7).x*.08; }
void main(){
  vec2 uv = (gl_FragCoord.xy + uJitter - .5*uRes)/uRes.y; vec3 rd = normalize(uRot*vec3(uv*uFov, 1.)); const float far = 26.; float t = .02, px = uFov/uRes.y; bool hit = false;
  vec3 L = normalize(vec3(cos(uMorph), .3, sin(uMorph)));
  for (int i = 0; i < int(170.*uFine); i++) { vec3 p = uCam + rd*t; if (p.y > 2.2 && rd.y > 0.) break; float h = p.y - H(p.xz, t < 5. ? 7 : 5); if (h < px*t*1.2) { hit = true; break; } t += max(h*.42, px*t); if (t > far) break; }
  float sun = max(dot(rd, L), 0.), up = max(rd.y, 0.); vec3 glow = bright(uPhase + .45), haze = mix(palette(uPhase + .12)*.3 + .02, glow*.42, .25 + .75*pow(sun, 4.));
  vec3 c = mix(haze, palette(uPhase + .02)*.28 + .012, smoothstep(-.02, .42, up)); c += glow*(.3*pow(sun, 24.) + 2.2*smoothstep(.9993, .9998, sun));
  if (rd.y > .01) { float k = cloudy(uCam.xz*.12 + rd.xz/(rd.y + .12)*.7 + uTime*.01); c = mix(c, haze*1.15 + glow*.22*pow(sun, 3.), smoothstep(.5, .8, k)*.7*smoothstep(.01, .12, rd.y)); }
  if (hit) {
    vec3 p = uCam + rd*t; float e = max(px*t*1.2, .0009); int o = t < 2. ? 10 : t < 6. ? 8 : 6; float h0 = H(p.xz, o);
    vec3 N = normalize(vec3(h0 - H(p.xz + vec2(e,0), o), e, h0 - H(p.xz + vec2(0,e), o)));
    float sh = 1., s = .03; for (int i = 0; i < int(24.*max(uFine, 1.)); i++) { vec3 q = p + L*s; float h = q.y - H(q.xz, 5); sh = min(sh, 11.*h/s); s += clamp(h, .02, .25); if (sh < .01 || q.y > 2.2) break; } sh = clamp(sh, 0., 1.);
    float grit = vn(p.xz*70.).x, snow = smoothstep(.5, .8, N.y + .05*grit)*smoothstep(.55, .95, h0 + .25*vn(p.xz*4.).x), dif = max(dot(N, L), 0.)*sh;
    vec3 rock = palette(uPhase + .26 + .12*h0 + .05*grit)*.34 + .02, low = palette(uPhase + .62)*.22 + .01; rock = mix(low, rock, smoothstep(.25, .75, h0 + .2*(1. - N.y)));
    rock = mix(rock, vec3(.62,.68,.78), snow);
    vec3 g = rock*(dif*(glow*.6 + .45)*1.15 + (.35 + .65*N.y)*(haze*.9 + .16)) + snow*dif*glow*.06;
    float air = 1. - exp(-pow(t*.105, 1.5)), mist = (1. - exp(-t*.55))*smoothstep(.62, .12, p.y); c = mix(g, haze, clamp(air + mist*.75*(1. - air), 0., 1.));
  }
  outColor = vec4(min(c, 6.), min(t, far));
}`,
    pilot(s) {
      let x = s.rand() * 400 + 50, z = s.rand() * 400 + 50, a = s.rand() * 6.28, y = 0, n = 0, way = 0;
      const h = (u, v) => land(u, v, 7) * high, high = s.knob('uHigh', 1.15), p = { fov: 1.2 }, bend = s.rand() * 6.28;
      const top = () => { let m = 0; for (let k = 0; k < 7; k++) m = Math.max(m, h(x + Math.cos(a) * k * 0.13, z + Math.sin(a) * k * 0.13)); return m + 0.34; };
      // Солнце впереди и сбоку, чтобы склоны были рельефными
      p.morph = a + (s.rand() < 0.5 ? -1 : 1) * (0.7 + s.rand() * 0.6); y = top();
      let turn = 0, level = y;
      p.step = () => {
        n++; way += 0.0062;
        const want = 0.0016 * Math.sin(n * 0.004 + bend); turn += (want - turn) * 0.02; a += turn;
        x += Math.cos(a) * 0.0062; z += Math.sin(a) * 0.0062; level += (top() - level) * 0.026; y += (level - y) * 0.026; y = Math.max(y, h(x, z) + 0.07);
        p.cam = [x, y, z];
        const f = frameOf(V.norm([Math.cos(a), -0.24, Math.sin(a)]), [0, 1, 0]);
        p.rot = frameOf(f.mat.slice(6), V.add(f.up, f.right, turn * 110)).mat;
      };
      p.step();
      p.facts = () => [`пройдено ${(way * 4).toFixed(1)} км`, `высота полёта ${Math.round(y * 2600).toLocaleString('ru')} м`];
      return p;
    },
  });

  // --- Проволочные фигуры на трёхмерной сфере в четырёхмерном пространстве ------------------------
  // curve(i, u, hue) — точка i-й линии; поворот в 4D, затем стереографическая тень в наше пространство
  function wires(d) {
    push({ id: d.id, name: d.name, group: 'space', duration: d.duration || 50, turns: true }, {
      back: [FRAG + 'void main(){ float r = dot(UV, UV); outColor = vec4(palette(uPhase + .05)*.05*exp(-r*2.5) + .0015, 1.); }'],
      tube: [FRAG + `in vec3 vCol; in float vAt, vThin; uniform float uGain; void main(){ float a = abs(vAt), core = sqrt(max(1. - a*a*3.2, 0.)); vec3 c = vCol*(core*.55 + .1*exp(-a*a*4.)*(1. - a)) + vec3(1.)*pow(core, 9.)*.1*dot(vCol, vec3(.4)); outColor = vec4(c*uGain*vThin, 1.); }`,
        HEAD + `uniform sampler2D uState; uniform vec4 uTurn; uniform vec2 uLook; uniform float uSeg, uWide, uDist, uCount, uMost; out vec3 vCol; out float vAt, vThin;
vec4 texel(int i){ int w = textureSize(uState, 0).x; return texelFetch(uState, ivec2(i % w, i / w), 0); }
${d.curve}
vec4 shade(vec4 q){ q.xw = rot(uTurn.x)*q.xw; q.yz = rot(uTurn.y)*q.yz; q.zw = rot(uTurn.z)*q.zw; q.xy = rot(uTurn.w)*q.xy; float k = 1./max(1.0001 - q.w, .06); return vec4(q.xyz*k, k); }
vec3 look(vec3 p){ p.xz = rot(uLook.x)*p.xz; p.yz = rot(uLook.y)*p.yz; p.z += uDist; return p; }
void main(){ int id = gl_VertexID/6, k = gl_VertexID % 6, n = int(uSeg), i = id / n; vec2 o = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5 ? 1. : -1.); float hue = 0.;
  float u = float(id % n); vec4 A = shade(curve(i, u/uSeg, hue)), B = shade(curve(i, (u + 1.)/uSeg, hue)), S = o.x > .5 ? B : A; vec3 a = look(A.xyz), b = look(B.xyz), p = o.x > .5 ? b : a;
  // стык соседних отрезков — по общей касательной, без щелей
  vec3 e = look(shade(curve(i, (u + o.x - .5)/uSeg, hue)).xyz), f = look(shade(curve(i, (u + o.x + .5)/uSeg, hue)).xyz);
  vec2 s = p.xy/p.z, g = f.xy/f.z - e.xy/e.z; float run = length(g); g = run > 1e-7 ? normalize(g) : vec2(1,0); float r = uWide*S.w/p.z, px = 1.6/uRes.y; vThin = min(r/px, 1.); r = clamp(r, px, uMost);
  vThin *= smoothstep(0., .16*r, run); // кончик, глядящий прямо на нас, гасим
  vAt = o.y; float deep = clamp(1.3 - .13*(p.z - uDist + 5.), .15, 1.); vCol = bright(uPhase + hue)*deep*deep*smoothstep(.3, 1.6, min(a.z, b.z))*smoothstep(15., 6., S.w);
  s += vec2(-g.y, g.x)*o.y*r*1.8; if (min(a.z, b.z) < .35 || S.w > 15.) s = vec2(9); gl_Position = vec4(s*2.*1.35*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
    }, (ctx, s) => {
      const p = d.make(s), n = p.lines, w = 128, rows = Math.ceil(Math.max(1, p.points.length) / w), a = new Float32Array(w * rows * 4);
      p.points.forEach((v, i) => a.set(v, i * 4));
      const uState = ctx.data(w, rows, a), t0 = s.rand() * 90, sg = s.rand() < 0.5 ? -1 : 1;
      return {
        draw(out) {
          const t = s.age - s.lag, q = t0 + t;
          ctx.run('back', out.color);
          ctx.run('tube', out.color, {
            uTurn: d.turn(q, sg), uLook: [q * 0.07 + s.view[0], 0.45 + 0.35 * Math.sin(q * 0.06) + s.view[1]], uSeg: d.seg, uWide: p.wide, uCount: n, uDist: (p.dist || 5.4) - 1.2 * Math.sin(t * 0.055), uMost: p.most || 0.05, uGain: p.gain * (1 + 0.7 * ctx.audio.bass), ...(p.extra || {}),
          }, { uState }, { blend: 'add', tris: n * d.seg * 6 });
        },
        facts: () => p.facts,
      };
    });
  }

  function signs(v) { // все сочетания знаков у ненулевых координат
    let out = [[]];
    for (const x of v) out = out.flatMap((r) => (x ? [[...r, x], [...r, -x]] : [[...r, 0]]));
    return out;
  }
  function polytope(k) {
    const F = (1 + Math.sqrt(5)) / 2, q = 1 / Math.sqrt(5), axes = [0, 1, 2, 3].flatMap((i) => [1, -1].map((v) => [0, 1, 2, 3].map((j) => (i === j ? v : 0))));
    let v;
    if (k === 0) v = [[1, 1, 1, -q], [1, -1, -1, -q], [-1, 1, -1, -q], [-1, -1, 1, -q], [0, 0, 0, 4 * q]];
    else if (k === 1) v = signs([1, 1, 1, 1]);
    else if (k === 2) v = axes;
    else if (k === 3) v = [[1, 1, 0, 0], [1, 0, 1, 0], [1, 0, 0, 1], [0, 1, 1, 0], [0, 1, 0, 1], [0, 0, 1, 1]].flatMap(signs);
    else {
      v = [...axes, ...signs([0.5, 0.5, 0.5, 0.5])];
      const base = [F / 2, 0.5, 1 / F / 2, 0];
      for (let c = 0; c < 256; c++) { // чётные перестановки
        const p = [c & 3, (c >> 2) & 3, (c >> 4) & 3, c >> 6];
        if (new Set(p).size < 4) continue;
        let odd = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) odd++;
        if (odd % 2 === 0) v.push(...signs(p.map((i) => base[i])));
      }
    }
    v = v.map((x) => { const l = Math.hypot(...x); return x.map((y) => y / l); });
    const far = (a, b) => a.reduce((m, x, i) => m + (x - b[i]) ** 2, 0);
    let least = 9; for (let i = 1; i < v.length; i++) least = Math.min(least, far(v[0], v[i]));
    const points = [];
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (far(v[i], v[j]) < least * 1.01) points.push(v[i], v[j]);
    return { v, points };
  }

  wires({
    id: 'tesseract', name: 'Четырёхмерные фигуры', seg: 24,
    curve: 'vec4 curve(int i, float u, out float hue){ vec4 a = texel(i*2), b = texel(i*2 + 1), q = normalize(mix(a, b, u)); hue = .12 + .16*q.x + .13*q.y + .1*q.z; return q; }',
    turn: (t, g) => [t * 0.17 * g, t * 0.11, 0.6 + 0.5 * Math.sin(t * 0.09), t * 0.05],
    make(s) {
      const k = s.knob('kind', Math.floor(s.rand() * 5), ['5-ячейник', 'тессеракт', '16-ячейник', '24-ячейник', '600-ячейник']), { v, points } = polytope(k), lines = points.length / 2;
      const name = ['5-ячейник — четырёхмерный тетраэдр', 'тессеракт — четырёхмерный куб', '16-ячейник — четырёхмерный октаэдр', '24-ячейник — в 3D у него нет родни', '600-ячейник — четырёхмерный икосаэдр'][k];
      return { lines, points, dist: [5, 6, 5.4, 6.6, 7][k], most: [0.035, 0.03, 0.032, 0.022, 0.012][k], wide: [0.075, 0.06, 0.07, 0.04, 0.018][k], gain: [2.6, 2.4, 2.4, 1.7, 0.85][k], facts: [name, `вершин ${v.length}, рёбер ${lines}`] };
    },
  });

  wires({
    id: 'hopf', name: 'Расслоение Хопфа', seg: 96,
    curve: `uniform vec3 uRing; // широты трёх колец на обычной сфере; каждой её точке отвечает целая окружность
      vec4 curve(int i, float u, out float hue){ int r = i % 3; float m = uCount/3., f = float(i/3)/m, lat = .5*(r == 0 ? uRing.x : r == 1 ? uRing.y : uRing.z), a = f*6.2831853*.86 + .25*sin(uTime*.13 + float(r)), b = u*6.2831853;
        hue = .42*f + .2*float(r); return vec4(cos(lat)*cos(a + b), cos(lat)*sin(a + b), sin(lat)*cos(b), sin(lat)*sin(b)); }`,
    turn: (t, g) => [0.5 * Math.sin(t * 0.08) * g, t * 0.09, 0.35 * Math.sin(t * 0.07 + 1), 0],
    make: (s) => ({ lines: s.knob('lines', 150), points: [], wide: 0.013, gain: 0.55, facts: [`${s.knob('lines', 150)} окружностей, и любые две сцеплены ровно один раз`],
      extra: { get uRing() { const t = s.age * 0.09, a = s.seed[0]; return [0.75 + 0.3 * Math.sin(t + a), 1.45 + 0.3 * Math.sin(t * 1.3 + a), 2.15 + 0.3 * Math.sin(t * 0.8 + a * 2)]; } } }),
  });
})();
