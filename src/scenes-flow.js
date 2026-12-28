// Потоки: сотни тысяч точек летят по своим законам, а экран копит их следы.
(function () {
  'use strict';
  const { HEAD, FRAG, RANDOM, NOISE, TONE, FADE } = KIT;

  const UPDATE = FRAG + RANDOM + `
uniform sampler2D uState;
#define SELF texelFetch(uState, ivec2(gl_FragCoord.xy), 0)
`;
  // place() задаёт положение точки на экране (в долях высоты) и её цвет
  const POINTS = (place) => HEAD + `
uniform sampler2D uState; uniform float uSize; out vec3 vCol;
float id01(int k){ uint h = uint(gl_VertexID)*747796405u + uint(k)*2891336453u; h = (h ^ (h >> 15u))*277803737u; return float(h ^ (h >> 16u))/4294967295.; }
${place}
void main(){
  int w = textureSize(uState, 0).x; vec2 p = vec2(9); vCol = vec3(1);
  place(texelFetch(uState, ivec2(gl_VertexID % w, gl_VertexID / w), 0), p, vCol);
  gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); gl_PointSize = uSize;
}`;
  const DOT = FRAG + 'in vec3 vCol; void main(){ outColor = vec4(vCol, 1.)*.25; }';

  // Общий движок: шаг состояния -> точки в накопитель -> тональная обработка
  function particles(def) {
    SCENES.push({
      id: def.id, name: def.name, group: def.group || 'flow', duration: def.duration || 45, turns: def.turns,
      programs: {
        update: [UPDATE + (def.lib || '') + def.update], points: [DOT, POINTS(def.place)],
        fade: [FADE], tone: [TONE],
      },
      create(ctx, s) {
        const [n, rows] = def.count || [640, 512], m = ctx.many(rows);
        let a = ctx.target(n, m, { full: true }), b = ctx.target(n, m, { full: true });
        const k = Math.min(1, 1440 / ctx.h);
        const acc = ctx.target(Math.round(ctx.w * k), Math.round(ctx.h * k), { mips: true });
        const extra = s.link(def.params ? def.params(s) : {});
        ctx.clear(a, [0, 0, 0, 0]); ctx.clear(acc, [0, 0, 0, 0]);
        let frame = 0;
        const advance = (t) => {
          if (def.tick) { def.tick(extra, t, ctx.audio, s); s.link(extra); }
          ctx.run('update', b, { uFrame: ++frame, uSeed: s.seed, uAspect: ctx.w / ctx.h, ...extra }, { uState: a }, { time: t });
          [a, b] = [b, a];
        };
        return {
          warm: [def.warmup || 20, () => advance(0)],
          still: true, // точки летят и на паузе: иначе при повороте нечем нарисовать новый вид
          facts: () => [`${(n * m * (def.repeat || 1)).toLocaleString('ru')} точек за шаг`, ...(def.facts ? def.facts(extra) : [])],
          step(t) {
            ctx.run('fade', acc, {}, {}, { blend: 'fade', keep: def.keep });
            for (let i = 0; i < (def.repeat || 1); i++) {
              advance(t);
              ctx.run('points', acc, { uSize: Math.max(1, acc.h / 1100), uSeed: s.seed, uFrame: frame, ...extra },
                { uState: a }, { time: t, blend: 'add', points: n * m });
            }
          },
          draw(out) {
            ctx.mips(acc);
            ctx.run('tone', out.color, { uGain: def.gain || 1, uGamma: def.gamma || 1.3, uBright: def.bright || 1.2 }, { uTex: acc });
          },
        };
      },
    });
  }

  KIT.particles = particles;

  // --- Поле потока -----------------------------------------------------------
  particles({
    id: 'curl', name: 'Шёлковый поток', keep: 0.985, gain: 1.5, gamma: 1.5, bright: 2,
    lib: NOISE, count: [176, 128],
    update: `
      uniform float uAspect;
      float psi(vec2 p, float t){ return noise(vec3(p*1.5, t)) + uCurl*.45*noise(vec3(p*3.4 + 7., t*1.4)) + uCurl*.13*noise(vec3(p*8.5, t*2.)); }
      void main(){
        vec4 s = SELF; seedRandom();
        if (s.w <= 0.) { // рождаются пятнами, чтобы между прядями оставалась темнота
          vec2 q = vec2(0);
          for (int i = 0; i < 6; i++) { q = (vec2(rnd(), rnd()) - .5)*vec2(uAspect, 1.)*1.15; if (noise(vec3(q*1.6 + uSeed + 31., uTime*.04)) > .06) break; }
          s = vec4(q, 0., .3 + rnd()*5.);
        }
        vec2 p = s.xy + uSeed; float t = uTime*.05, e = .004, c = psi(p, t);
        vec2 v = vec2(psi(p + vec2(0,e), t) - c, c - psi(p + vec2(e,0), t))/e;
        s.xy += v*.0011; s.z = atan(v.y, v.x)/6.2831853; s.w -= .016;
        outColor = s;
      }`,
    place: `void place(vec4 s, out vec2 p, out vec3 c){ p = s.xy; c = bright(uPhase + abs(s.z)*.75 + .12*id01(3) + uTime*.006); }`,
  });

  // --- Аттракторы-отображения ------------------------------------------------
  const map = (id, name, sets, formula, scale) => particles({
    id, name, keep: 0.93, repeat: 2, gain: 0.9, gamma: 1.25, bright: 1.9, count: [1024, 512],
    params: (s) => ({ uP: sets[s.knob('set', Math.floor(s.rand() * sets.length), sets.map((_, i) => `${i + 1}`))] }),
    update: `
      uniform vec4 uP;
      void main(){
        vec4 s = SELF; seedRandom();
        vec4 q = uP + uShift*vec4(1., -.6, .8, -1.) + .09*sin(uTime*vec4(.11,.083,.13,.071)); // форма медленно перетекает
        int n = 1;
        if (uTime == 0. || rnd() < .01) { s.xy = disc()*1.5; n = 24; }
        vec2 z = s.xy, w = z;
        for (int i = 0; i < n; i++) { w = z; z = ${formula}; }
        outColor = vec4(z, length(z - w), atan(z.y - w.y, z.x - w.x));
      }`,
    place: `void place(vec4 s, out vec2 p, out vec3 c){ p = rot(uTime*.02)*s.xy*${scale}; c = bright(uPhase + s.z*.13 + .06*sin(s.w) + uTime*.005); }`,
  });
  map('clifford', 'Аттрактор Клиффорда',
    [[-1.4, 1.6, 1.0, 0.7], [1.7, 1.7, 0.6, 1.2], [-1.7, 1.3, -0.1, -1.2], [-1.8, -2.0, -0.5, -0.9], [1.5, -1.8, 1.6, 0.9]],
    'vec2(sin(q.x*z.y) + q.z*cos(q.x*z.x), sin(q.y*z.x) + q.w*cos(q.y*z.y))', '.21');
  map('dejong', 'Аттрактор де Йонга',
    [[1.4, -2.3, 2.4, -2.1], [-2.0, -2.0, -1.2, 2.0], [2.01, -2.53, 1.61, -0.33], [-2.7, -0.09, -0.86, -2.2], [1.641, 1.902, 0.316, 1.525]],
    'vec2(sin(q.x*z.y) - cos(q.y*z.x), sin(q.z*z.x) - cos(q.w*z.y))', '.22');

  // --- Аттракторы-течения в 3D -----------------------------------------------
  const flow3 = (id, name, o) => particles({
    // lines: мало точек, но частые мелкие шаги — видны отдельные нити траекторий
    id, name, gamma: 1.3, warmup: 900, turns: true,
    ...(o.lines ? { keep: 0.985, repeat: 8, gain: 1.5, bright: 1.9, count: [128, 64] }
      : { keep: 0.955, gain: 0.5, bright: 1.35, count: [512, 400] }),
    update: `
      vec3 f(vec3 p){ float x = p.x, y = p.y, z = p.z; return ${o.f}; }
      void main(){
        vec4 s = SELF; seedRandom();
        if ((uTime == 0. && uFrame < 2.) || rnd() < ${o.renew || '0.'} || !(dot(s.xyz, s.xyz) < 1e5))
          s.xyz = vec3(${o.start || o.center}) + (vec3(rnd(), rnd(), rnd()) - .5)*${o.box};
        vec3 p = s.xyz; float h = ${o.dt}${o.lines ? '*(uTime == 0. ? 1. : .25)' : ''};
        for (int i = 0; i < ${o.lines ? '(uTime == 0. ? 2 : 1)' : '2'}; i++) { vec3 k = f(p); p += h*f(p + .5*h*k); }
        outColor = vec4(p, length(f(p)));
      }`,
    place: `uniform vec2 uGaze; uniform float uLag; void place(vec4 s, out vec2 p, out vec3 c){
      vec3 q = (s.xyz - vec3(${o.center}))*${o.scale}; ${o.up ? 'q = q.xzy;' : ''}
      q.xz = rot((uTime - uLag)*.16 + uGaze.x)*q.xz; q.yz = rot(.35*sin((uTime - uLag)*.07) + uGaze.y + ${o.tilt || '0.'})*q.yz;
      p = q.xy/(1.25 + q.z)*1.25; if (q.z < -.95) p = vec2(9);
      c = bright(uPhase + s.w*${o.tint} + uTime*.005)*(.55 + .45*smoothstep(.6, -.6, q.z));
    }`,
  });
  flow3('lorenz', 'Аттрактор Лоренца', { f: 'vec3(10.*(y - x), x*(uK - z) - y, x*y - 2.6667*z)', center: '0.,0.,25.', start: '0.,1.,2.', box: '2.', dt: '.0045', scale: '.0195', tint: '.0035', up: true, lines: true });
  flow3('thomas', 'Аттрактор Томаса', { f: 'vec3(sin(y) - uK*x, sin(z) - uK*y, sin(x) - uK*z)', center: '0.,0.,0.', box: '6.', renew: '.0004', dt: '.035', scale: '.1', tint: '.3' });
  flow3('aizawa', 'Аттрактор Айзавы', { f: 'vec3((z - .7)*x - uK*y, uK*x + (z - .7)*y, .6 + .95*z - z*z*z/3. - (x*x + y*y)*(1. + .25*z) + .1*z*x*x*x)', center: '0.,0.,.65', box: '.8', renew: '.0006', dt: '.0075', scale: '.27', tint: '.09', up: true, tilt: '.35' });
  flow3('halvorsen', 'Аттрактор Халворсена', { f: 'vec3(-uK*x - 4.*y - 4.*z - y*y, -uK*y - 4.*z - 4.*x - z*z, -uK*z - 4.*x - 4.*y - x*x)', center: '-3.,-3.,-3.', box: '4.', dt: '.0035', scale: '.029', tint: '.0035', lines: true });

  // --- Fractal flames ----------------------------------------------------------
  // Случайный набор преобразований проверяется на CPU: берём те, что дают богатую форму.
  const VAR_JS = [
    (x, y) => [x, y],
    (x, y) => [Math.sin(x), Math.sin(y)],
    (x, y) => { const r = x * x + y * y + 1e-6; return [x / r, y / r]; },
    (x, y) => { const r = x * x + y * y, s = Math.sin(r), c = Math.cos(r); return [x * s - y * c, x * c + y * s]; },
    (x, y) => { const r = Math.hypot(x, y) + 1e-6; return [(x - y) * (x + y) / r, 2 * x * y / r]; },
    (x, y) => { const r = Math.hypot(x, y), a = Math.atan2(y, x); return [r * Math.sin(a + r), r * Math.cos(a - r)]; },
    (x, y) => { const r = Math.hypot(x, y) * Math.PI, a = Math.atan2(y, x) / Math.PI; return [a * Math.sin(r), a * Math.cos(r)]; },
    (x, y, rand) => { const r = Math.sqrt(Math.hypot(x, y)), a = Math.atan2(y, x) / 2 + (rand() < 0.5 ? Math.PI : 0); return [r * Math.cos(a), r * Math.sin(a)]; },
    (x, y) => { const k = 4 / (x * x + y * y + 4); return [k * x, k * y]; },
  ];
  const VAR_GLSL = `
    vec2 variation(int v, vec2 p){
      float r2 = dot(p,p), r = sqrt(r2), a = r > 0. ? atan(p.y, p.x) : 0.;
      if (v == 1) return sin(p);
      if (v == 2) return p/(r2 + 1e-6);
      if (v == 3) return vec2(p.x*sin(r2) - p.y*cos(r2), p.x*cos(r2) + p.y*sin(r2));
      if (v == 4) return vec2((p.x - p.y)*(p.x + p.y), 2.*p.x*p.y)/(r + 1e-6);
      if (v == 5) return r*vec2(sin(a + r), cos(a - r));
      if (v == 6) return a/3.14159265*vec2(sin(3.14159265*r), cos(3.14159265*r));
      if (v == 7) { a = a*.5 + (rnd() < .5 ? 3.14159265 : 0.); return sqrt(r)*vec2(cos(a), sin(a)); }
      if (v == 8) return p*4./(r2 + 4.);
      return p;
    }`;
  const wobble = (t, i) => 0.3 * Math.sin(t * 0.09 + i * 2.1);

  function randomFlame(rand) {
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const R = (a, b) => a + rand() * (b - a);
      const fs = [0, 1, 2, 3].map(() => {
        const a = R(0, 6.283), sx = R(0.45, 0.95), sy = R(0.35, 0.95), k = R(-0.5, 0.5);
        return { m: [Math.cos(a) * sx, Math.sin(a) * sx, -Math.sin(a + k) * sy, Math.cos(a + k) * sy],
          o: [R(-0.9, 0.9), R(-0.9, 0.9)], v: Math.floor(R(0, 9)), mix: R(0.55, 1) };
      });
      const xs = [], ys = [];
      let ok = true;
      for (const t of [0, 17, 35]) {
        let x = 0.1, y = 0.2;
        for (let i = 0; i < 5000 && ok; i++) {
          const j = Math.floor(rand() * 4), f = fs[j], c = Math.cos(wobble(t, j)), s = Math.sin(wobble(t, j));
          const px = c * x - s * y, py = s * x + c * y;
          const qx = f.m[0] * px + f.m[2] * py + f.o[0], qy = f.m[1] * px + f.m[3] * py + f.o[1];
          const [vx, vy] = VAR_JS[f.v](qx, qy, rand);
          x = qx + (vx - qx) * f.mix; y = qy + (vy - qy) * f.mix;
          if (!(x * x + y * y < 1e6)) ok = false;
          if (i > 30) { xs.push(x); ys.push(y); }
        }
      }
      if (!ok) continue;
      const q = (a, p) => a.slice().sort((u, v) => u - v)[Math.floor(p * a.length)];
      const cx = (q(xs, 0.05) + q(xs, 0.95)) / 2, cy = (q(ys, 0.05) + q(ys, 0.95)) / 2;
      const r = Math.max(q(xs, 0.95) - cx, q(ys, 0.95) - cy, 1e-3);
      const cells = new Set();
      xs.forEach((x, i) => {
        const u = Math.floor(((x - cx) / r + 1.2) * 20), v = Math.floor(((ys[i] - cy) / r + 1.2) * 20);
        if (u >= 0 && v >= 0 && u < 48 && v < 48) cells.add(u * 48 + v);
      });
      const fill = cells.size / 2304, score = -Math.abs(fill - 0.45); // не точка и не сплошное пятно
      if (!best || score > best.score) best = { score, fs, view: [cx, cy, 0.36 / r] };
      if (score > -0.05) break;
    }
    return best;
  }
  particles({
    id: 'flame', name: 'Фрактальное пламя', keep: 0.965, repeat: 2, gain: 2.5, gamma: 1.6, bright: 1.7, count: [1024, 512], duration: 50,
    params(s) {
      const f = randomFlame(s.rand);
      return {
        uM: { mat2: f.fs.flatMap((x) => x.m) }, uO: { vec4: f.fs.flatMap((x) => [...x.o, x.v, x.mix]) }, uWin: f.view,
        uSym: [1, 1, 2, 3, 5, 6][Math.floor(s.rand() * 6)],
      };
    },
    lib: VAR_GLSL,
    update: `
      uniform mat2 uM[4]; uniform vec4 uO[4];
      void main(){
        vec4 s = SELF; seedRandom(); int n = 1;
        if ((uTime == 0. && uFrame < 2.) || rnd() < .004 || !(dot(s.xy, s.xy) < 1e6)) { s = vec4(disc(), rnd(), 0.); n = 16; }
        for (int i = 0; i < n; i++) {
          int j = min(int(rnd()*4.), 3);
          vec2 p = uM[j]*(rot(uWave*sin(uTime*.09 + float(j)*2.1))*s.xy) + uO[j].xy;
          s.xy = mix(p, variation(int(uO[j].z), p), uO[j].w);
          s.z = mix(s.z, float(j)/3., .5);
        }
        outColor = s;
      }`,
    place: `uniform vec3 uWin; uniform float uSym;
      void place(vec4 s, out vec2 p, out vec3 c){
        p = (s.xy - uWin.xy)*uWin.z;
        if (uSym > 1.) p = rot(6.2831853/uSym*floor(id01(int(uFrame))*uSym))*(p*.75 + vec2(.12, 0.));
        p = rot(uTime*.03)*p; c = bright(uPhase + s.z*.6 + uTime*.004);
      }`,
  });

  // --- Buddhabrot ----------------------------------------------------------------
  particles({
    id: 'buddhabrot', name: 'Буддаброт', keep: 0.985, gain: 0.8, gamma: 1.2, bright: 3, count: [1024, 512], duration: 55, warmup: 60,
    update: `
      vec2 sq(vec2 z, vec2 c){ return vec2(z.x*z.x - z.y*z.y, 2.*z.x*z.y) + c; }
      void main(){
        vec4 s = SELF; seedRandom();
        if (uTime == 0. && uFrame < 2.) s = vec4(0,0,99,0);
        if (s.z < 90.) { s.xy = sq(s.xy, s.zw); if (dot(s.xy, s.xy) > 16.) s = vec4(0,0,99,0); }
        else for (int k = 0; k < 2; k++) { // ищем точку, чья орбита долго блуждает, но всё же убегает
          vec2 c = vec2(-2. + 2.6*rnd(), (rnd() - .5)*2.4), z = c;
          float x = c.x - .25, q = x*x + c.y*c.y;
          if (q*(q + x) < .25*c.y*c.y || (c.x + 1.)*(c.x + 1.) + c.y*c.y < .0625) continue;
          int i = 0; for (; i < 500; i++) { z = sq(z, c); if (dot(z,z) > 16.) break; }
          if (float(i) > uLong && i < 500) { s = vec4(c, c); break; }
        }
        outColor = s;
      }`,
    place: `void place(vec4 s, out vec2 p, out vec3 c){
        if (s.z > 90.) return;
        float a = sin(uTime*.075); a *= .9*a*a; // поворот в четырёхмерном пространстве (z, c)
        vec2 q = cos(a)*s.xy + sin(a)*s.wz*vec2(1., -1.);
        p = vec2(q.y, -(q.x + .35*cos(a)))*.39; c = bright(uPhase + .22*length(s.xy - s.zw) + .1*s.w);
      }`,
  });
})();
