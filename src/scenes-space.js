// 3D-фракталы. Поверхность задана функцией «расстояние до ближайшей точки»:
// луч из камеры безопасно шагает на это расстояние, пока не упрётся (ray marching).
(function () {
  'use strict';
  const { FRAG, BICUBIC } = KIT;

  // trap — орбитальная ловушка, по ней выбирается цвет
  const MARCH = (de, o) => FRAG + `
uniform vec3 uCam; uniform mat3 uRot; uniform vec2 uJitter; uniform float uFov, uMorph;
float trap;
${de}
vec3 normal(vec3 p, float e){ vec2 k = vec2(1,-1);
  return normalize(k.xyy*de(p + k.xyy*e) + k.yyx*de(p + k.yyx*e) + k.yxy*de(p + k.yxy*e) + k.xxx*de(p + k.xxx*e)); }
float shadow(vec3 p, vec3 l, float far){ float s = 1., t = far*.012; // короче обычного тень не считаем: она не дошла бы до преграды, и сцена посветлела бы
  for (int i = 0; i < int(22.*max(uFine, 1.)); i++) { float d = de(p + l*t); s = min(s, 9.*d/t); t += clamp(d, far*.006, far*.08); if (s < .02 || t > far*.5) break; }
  return clamp(s, 0., 1.); }
void main(){
  vec2 uv = (gl_FragCoord.xy + uJitter - .5*uRes)/uRes.y;
  vec3 rd = normalize(uRot*vec3(uv*uFov, 1.)); float far = ${o.far}, t = ${o.near || '0.'}, d = 1., n = 0.;
  float px = uFov/uRes.y;
  for (int i = 0; i < int(${o.steps || 120}.*uFine); i++) { d = de(uCam + rd*t); if (d < px*t*${o.lod || '.7'} + 1e-6 || t > far) break; t += d*${o.safe || '.9'}; n += 1.; }
  vec3 fog = palette(uPhase + .5 + .25*rd.y)*.055 + bright(uPhase + .42)*.02, c = fog;
  vec3 L = normalize(uRot*vec3(.55, .65, -.35));
  if (t < far) {
    vec3 p = uCam + rd*t; float e = max(px*t, 1e-6)*1.7*${o.lod || '.7'}; de(p); float tr = trap;
    vec3 N = normal(p, e), V = -rd;
    float ao = 0., w = 1., r = far*.006;
    for (int i = 0; i < 5; i++) { ao += w*clamp(de(p + N*r)/r, 0., 1.); r *= 1.9; w *= .75; }
    ao = pow(ao/3.05, 1.5);
    float dif = max(dot(N, L), 0.); if (dif > 0.) dif *= shadow(p + N*e*3., L, far);
    float head = max(dot(N, V), 0.)/(1. + 6.*t/far*t/far), spec = pow(max(dot(N, normalize(L + V)), 0.), 36.);
    float hue = uPhase + tr*${o.tint} + uTime*.004;
    vec3 a = (palette(hue)*.75 + bright(hue + .1)*.12)*${o.light || '1.'};
    c = a*(dif*vec3(1.25, 1.12, .95) + ao*(.2 + .4*head)*(vec3(.75, .9, 1.15) + .3*N.y)) + spec*dif*.35;
    c += bright(hue + .4)*pow(clamp(1. - tr*${o.ember || '3.'}, 0., 1.), 3.)*ao*(.45 + 1.6*uBass); // тлеющие прожилки
    c = mix(fog, c, exp(-2.6*pow(t/far, 1.6)));
  }
  c += bright(uPhase + .42)*pow(min(n/float(${o.steps || 120}), 1.), 2.2)*(.22 + .3*uBass); // ореол там, где луч скользил вдоль
  outColor = vec4(min(c, 6.), min(t, far));
}`;

  // Сглаживание: прошлый кадр переносится на новое положение камеры
  const RESOLVE = FRAG + `
uniform sampler2D uTex, uHist; uniform vec3 uCam, uCam0; uniform mat3 uRot, uRot0; uniform float uFov, uFirst;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), top = ivec2(uRes) - 1; vec4 c = texelFetch(uTex, p, 0), lo = c, hi = c; float t = c.a;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 s = texelFetch(uTex, clamp(p + ivec2(x,y), ivec2(0), top), 0); lo = min(lo, s); hi = max(hi, s); t = min(t, s.a); }
  vec3 q = (uCam + normalize(uRot*vec3(UV*uFov, 1.))*t - uCam0)*uRot0;
  vec2 u = q.xy/(q.z*uFov)*vec2(uRes.y/uRes.x, 1.) + .5;
  if (uFirst < .5 && q.z > 0. && all(greaterThan(u, vec2(0))) && all(lessThan(u, vec2(1)))) c.rgb = mix(clamp(texture(uHist, u).rgb, lo.rgb, hi.rgb), c.rgb, .13);
  outColor = c;
}`;
  const SHOW = FRAG + BICUBIC + `
uniform sampler2D uTex;
void main(){ vec2 q = gl_FragCoord.xy/uRes; vec3 a = texture(uTex, q).rgb, b = bicubic(uTex, q).rgb; outColor = vec4(max(a + (a - b)*.8, 0.), 1.); }`;

  const V = {
    add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  // Матрица камеры по направлению взгляда; up подправляется, чтобы не было рывков
  function frameOf(dir, up) {
    const r = V.norm(V.cross(up, dir)), u = V.cross(dir, r);
    return { mat: [...r, ...u, ...dir], up: u, right: r };
  }

  // Поворот мышью: камера облетает центр сцены. Сначала вокруг своей оси «вправо», потом вокруг вертикали — так нет рывка над полюсом
  function orbit([yaw, pitch], cam, mat) {
    const r = mat.slice(0, 3), u = mat.slice(3, 6), f = mat.slice(6), c = Math.cos(pitch), s = Math.sin(pitch), C = Math.cos(yaw), S = Math.sin(yaw);
    const u1 = V.add(V.add([0, 0, 0], u, c), f, -s), f1 = V.add(V.add([0, 0, 0], f, c), u, s);
    const spin = ([x, y, z]) => [x * C + z * S, y, z * C - x * S];
    const p = V.add(V.add(V.add([0, 0, 0], r, V.dot(cam, r)), u1, V.dot(cam, u)), f1, V.dot(cam, f));
    return { cam: spin(p), mat: [...spin(r), ...spin(u1), ...spin(f1)] };
  }

  // step(t, look): look — время автоповорота, оно стоит, пока сцену держат мышью
  // pilot(s) возвращает { cam, rot, fov?, morph?, step(t), facts?(), warm? }; warm — долгий поиск старта, как у сцен
  function space(id, name, o) {
    SCENES.push({
      id, name, group: o.group || 'space', duration: o.duration || 55, turns: o.turns,
      programs: { march: [o.march || MARCH(o.de, o)], resolve: [RESOLVE], show: [SHOW] },
      create(ctx, s) {
        const raw = ctx.sized(0.75, { max: 800 }), hist = KIT.swap(() => ctx.sized(0.75, { max: 800, keep: true })); // keep: иначе при смене чёткости сглаживание началось бы заново
        const p = o.pilot(s);
        const hold = () => { if ('uMorph' in s.pinned) p.morph = s.pinned.uMorph; if ('uFov' in s.pinned) p.fov = s.pinned.uFov; };
        hold();
        let frame = 0, cam0 = p.cam, rot0 = p.rot, n = 0, was = p;
        const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
        return {
          // Время считаем по шагам: за один кадр их бывает несколько, и s.age у них общий
          step() { was = { cam: p.cam, rot: p.rot }; p.step(++n / 60, n / 60 - s.lag); hold(); },
          facts: p.facts,
          warm: p.warm && [p.warm[0], (i) => { p.warm[1](i); cam0 = p.cam; rot0 = p.rot; }],
          draw(out) {
            // Кадры не совпадают с шагами 1/60 с, поэтому камера рисуется между двумя последними шагами
            const k = Math.min(1, Math.max(0, s.debt + 0.25)), { cam, mat: rot } = orbit(s.view, between(was.cam, p.cam, k), between(was.rot, p.rot, k));
            const view = { uCam: cam, uRot: { mat3: rot }, uFov: p.fov || 1.25, uMorph: p.morph || 0 };
            const j = (frame % 16) + 1;
            ctx.run('march', raw, { ...view, uSeed: s.seed, uJitter: [halton(j, 2) - 0.5, halton(j, 3) - 0.5] });
            ctx.run('resolve', hist.b, { ...view, uCam0: cam0, uRot0: { mat3: rot0 }, uFirst: frame++ ? 0 : 1 }, { uTex: raw, uHist: hist.a });
            hist.flip(); cam0 = cam; rot0 = rot;
            ctx.run('show', out.color, {}, { uTex: hist.a });
          },
        };
      },
    });
  }

  // --- Мандельбокс: камера сама ищет, куда лететь ------------------------------------
  function boxDistance(p, scale) {
    let x = p[0], y = p[1], z = p[2], dr = 1;
    const f = (v) => Math.max(-1, Math.min(1, v)) * 2 - v;
    for (let i = 0; i < 13; i++) {
      x = f(x); y = f(y); z = f(z);
      const r2 = x * x + y * y + z * z, k = r2 < 0.25 ? 4 : r2 < 1 ? 1 / r2 : 1;
      x = x * k * scale + p[0]; y = y * k * scale + p[1]; z = z * k * scale + p[2];
      dr = dr * k * Math.abs(scale) + 1;
      if (x * x + y * y + z * z > 1e6) break;
    }
    return Math.hypot(x, y, z) / Math.abs(dr);
  }
  // Автопилот: сам ищет дорогу внутри любой фигуры, заданной расстоянием de(p)
  function explorer(s, de, size, o = {}) {
    const R = () => s.rand() * 2 - 1;
    const cast = (p, d, far, thick = 0.004) => { let t = 0; for (let i = 0; i < 110 && t < far; i++) { const q = de(V.add(p, d, t)); if (q < thick) break; t += q; } return Math.min(t, far); };
    // Старт — просторное место внутри, но не снаружи: оттуда почти все лучи упираются в стены
    const out = size * 2.5; // дальше стен быть не может
    let cam = [0, 0, size * 1.2], best = o.room || 0.03;
    // Самое просторное место бывает серединой глухого кармана с голыми стенами. С o.view старт
    // выбирается по дальности обзора: важны и открытость, и разница между ближним и дальним.
    // Это долго, поэтому каждый вызов проверяет одно место, а вызывает их разгон warm
    let top = 0;
    const scout = () => {
      for (let i = 0; i < 100; i++) {
        const p = [R() * size * 0.8, R() * size * 0.8, R() * size * 0.8];
        if (de(p) <= best) continue;
        let sum = 0, sq = 0, k = 0;
        for (; k < 24; k++) { const len = cast(p, V.norm([R(), R(), R()]), out); if (len >= out) break; const v = Math.min(len, 2); sum += v; sq += v * v; }
        if (k < 24) continue;
        const mean = sum / 24, score = mean + Math.sqrt(Math.max(0, sq / 24 - mean * mean));
        if (score > top) { top = score; cam = p; }
        return;
      }
    };
    for (let i = 0; !o.view && i < 1500; i++) {
      const p = [R() * size * 0.8, R() * size * 0.8, R() * size * 0.8], d = de(p);
      if (d <= best) continue;
      let k = 0;
      while (k < 24 && cast(p, V.norm([R(), R(), R()]), out) < out) k++;
      if (k === 24) { best = d; cam = p; }
    }
    // Луч толщиной с камеру: в щель, куда она не пролезет, не зовёт. У самой стены тоньше, иначе не отойти
    const clear = (d, far) => cast(cam, d, far, Math.min(0.016, de(cam) * 0.8));
    // луч никуда не упёрся — там выход наружу, туда не летим
    const worth = (d, dir) => { const len = clear(d, out); return len >= out ? 0 : Math.min(len, 1) * (0.55 + 0.45 * V.dot(d, dir)); };
    const seek = (dir, spread, n, top = -1) => { // top — оценка нынешнего пути: меняем его только на заметно лучший
      let found = dir;
      for (let i = 0; i < n; i++) {
        const d = V.norm(V.add(dir, [R(), R(), R()], spread)), score = worth(d, dir);
        if (score > top) { top = score; found = d; }
      }
      return found;
    };
    let dir = [0, 0, 1], goal = dir, up = [0.1, 1, 0.05], speed = 0, n = 0, spin = [0, 0, 0], move = [0, 0, 0], wall = [0, 0, 0];
    const cosy = (o.room || 0.03) * 1.4; // ближе к стене камеру начинает относить в сторону
    let f = frameOf(dir, up);
    const depart = () => { dir = goal = seek(V.norm([R(), R(), R()]), 4, 60); f = frameOf(dir, up); up = f.up; p.cam = cam; p.rot = f.mat; };
    const p = {
      cam, rot: f.mat, fov: o.fov || 1.35, morph: o.morph || 0,
      step() {
        if (n++ % 12 === 0) {
          const len = clear(goal, out);
          goal = len < 0.12 || len >= out ? seek(goal, 3, 30) : seek(goal, 0.55, 14, worth(goal, goal) * 1.15); // впереди тупик — ищем во все стороны
        }
        goal = V.norm(V.add(V.add(goal, f.right, 0.0016 * Math.sin(n * 0.006)), up, 0.001 * Math.sin(n * 0.0043))); // без этого в просторном месте курс застывает
        // Поворот — как у тяжёлой камеры: цель меняет не направление, а скорость поворота
        const cos = Math.max(-1, Math.min(1, V.dot(dir, goal))), side = V.norm(V.add(goal, dir, -cos)), pull = Math.min(Math.acos(cos), 0.6);
        spin = V.add(V.add(spin, side, pull * 0.0004), spin, -0.04);
        spin = V.add(spin, dir, -V.dot(spin, dir));
        dir = V.norm(V.add(dir, spin));
        // Тормозим заранее, по расстоянию до стены впереди и вокруг
        const room = de(cam), soon = Math.min(room, de(V.add(cam, move, 15))), most = Math.min(o.speed || 0.0024, soon * 0.05), e = room * 0.5;
        speed += (Math.min(most, clear(dir, 0.2) * 0.03) - speed) * 0.05;
        const away = V.norm([[e, 0, 0], [0, e, 0], [0, 0, e]].map((d) => de(V.add(cam, d)) - de(V.add(cam, d, -1))));
        wall = V.add(wall, V.add(away, wall, -1), 0.05);
        const want = V.add(V.add([0, 0, 0], dir, speed), wall, most * Math.max(0, 1 - soon / cosy));
        move = V.add(move, V.add(want, move, -1), 0.08);
        const next = V.add(cam, move), left = de(next);
        if (left > 0.008 || left >= room) cam = next; else move = V.add([0, 0, 0], move, 0.9);
        f = frameOf(dir, V.norm(V.add(up, f.right, 0.0012))); up = f.up;
        p.cam = cam; p.rot = f.mat;
      },
      facts: () => [...(o.facts || []), `до ближайшей стены ${de(cam).toFixed(3)}`],
    };
    if (o.view) p.warm = [41, (i) => (i < 40 ? scout() : depart())]; else depart();
    return p;
  }
  function boxPilot(s) {
    const scale = s.knob('uMorph', [2, 2.1, 2.2, 2.35][Math.floor(s.rand() * 4)]);
    return explorer(s, (p) => boxDistance(p, scale), 2 * (scale + 1) / (scale - 1), { view: true, morph: scale, facts: [`масштаб складывания ${scale.toFixed(2)}`] });
  }
  space('mandelbox', 'Мандельбокс', {
    far: '2.6', tint: '.75', ember: '2.2', steps: 140, lod: '1.2', light: '1.6', pilot: boxPilot, duration: 60,
    de: `float de(vec3 p){
      vec3 z = p; float dr = 1.; trap = 1e9;
      for (int i = 0; i < 11; i++) {
        z = clamp(z, -1., 1.)*2. - z; float r2 = dot(z,z), k = r2 < .25 ? 4. : r2 < 1. ? 1./r2 : 1.;
        if (i < 7) trap = min(trap, r2);
        z = z*k*uMorph + p; dr = dr*k*abs(uMorph) + 1.;
      }
      return length(z)/abs(dr);
    }`,
  });

  // --- Мандельбульб: облёт с постепенным сближением ------------------------------------
  space('mandelbulb', 'Мандельбульб', {
    far: '6.', tint: '.95', ember: '1.6', steps: 110, safe: '.85', turns: true,
    de: `float de(vec3 p){
      vec3 z = p; float dr = 1., r = length(z); trap = 1e9;
      if (r > 1.6) { trap = 1.; return r - 1.3; }
      for (int i = 0; i < 9; i++) {
        r = length(z); if (r > 2.) break;
        float a = acos(clamp(z.y/r, -1., 1.))*8. + uMorph, b = atan(z.z, z.x)*8. + uMorph*.6, k = pow(r, 7.);
        dr = 8.*k*dr + 1.; z = k*r*vec3(sin(a)*cos(b), cos(a), sin(a)*sin(b)) + p;
        trap = min(trap, dot(z,z));
      }
      return .5*log(max(r, 1e-6))*r/dr;
    }`,
    pilot(s) {
      const a0 = s.rand() * 6.28, sp = (s.rand() < 0.5 ? -1 : 1) * 0.075, p = { fov: 1.05, facts: () => [`расстояние до центра ${Math.hypot(...p.cam).toFixed(2)} радиуса`] };
      p.step = (t, look = t) => {
        const a = a0 + look * sp, e = 0.55 * Math.sin(look * 0.06 + a0), k = Math.min(1, look / 34), dist = 3.1 - 1.55 * k * k * (3 - 2 * k);
        p.cam = [Math.cos(a) * Math.cos(e) * dist, Math.sin(e) * dist, Math.sin(a) * Math.cos(e) * dist];
        const aim = [0.35 * k * Math.sin(a), 0.3 * k * Math.sin(look * 0.05), -0.35 * k * Math.cos(a)];
        p.rot = frameOf(V.norm(V.add(aim, p.cam, -1)), [0, 1, 0]).mat;
        p.morph = 0.55 * Math.sin(t * 0.09);
      };
      p.step(0);
      return p;
    },
  });

  // --- Губка Менгера: путь по осям тоннелей, повороты на перекрёстках ----------------------
  space('menger', 'Губка Менгера', {
    far: '9.', tint: '.42', ember: '1.4', steps: 100, safe: '1.',
    de: `float de(vec3 p){
      float d = -1., s = 1.; trap = 1.;
      for (int i = 0; i < 5; i++) {
        vec3 a = mod(p*s, 2.) - 1.; s *= 3.; vec3 r = abs(1. - 3.*abs(a));
        float c = (min(max(r.x, r.y), min(max(r.y, r.z), max(r.z, r.x))) - 1.)/s;
        if (c > d) { d = c; trap = .12 + .22*float(i) + .1*length(a); }
      }
      return d;
    }`,
    pilot(s) {
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const nodes = [[0, 0, 0], [0, 0, 2]];
      let last = 2, sign = 1, straight = 1; const turns = s.knob('turns', 0.6);
      const extend = () => { // следующая клетка: прямо или поворот на 90°
        const p = nodes[nodes.length - 1];
        if (straight >= 1 && s.rand() < turns) { last = (last + 1 + Math.floor(s.rand() * 2)) % 3; sign = s.rand() < 0.5 ? -1 : 1; straight = 0; } else straight++;
        nodes.push(V.add(p, axes[last], 2 * sign));
      };
      while (nodes.length < 90) extend();
      // Квадратичный сплайн через середины отрезков не задевает стен на поворотах
      const at = (u) => {
        const i = Math.floor(u), f = u - i, m = (k) => V.add([0, 0, 0], V.add(nodes[k], nodes[k + 1]), 0.5), a = m(i), b = nodes[i + 1], c = m(i + 1);
        return [0, 1, 2].map((k) => a[k] * (1 - f) ** 2 + 2 * b[k] * f * (1 - f) + c[k] * f * f);
      };
      let u = 0, up = [0, 1, 0], dir = V.norm(V.add(at(0.42), at(0), -1)), aim = dir;
      const p = { cam: at(0), rot: frameOf(dir, up).mat, fov: 1.5, facts: () => [`пройдено ${Math.round(u * 2 * 27)} малых клеток`] };
      p.step = () => {
        u += 0.0052;
        const ahead = V.add(at(u + 0.42), at(u), -1);
        aim = V.norm(V.add(aim, V.norm(ahead), 0.09)); dir = V.norm(V.add(dir, aim, 0.09)); // два сглаживания подряд: поворот начинается и кончается мягко
        const f = frameOf(dir, V.norm(V.add(up, frameOf(dir, up).right, 0.0022))); up = f.up;
        p.cam = at(u); p.rot = f.mat;
      };
      return p;
    },
  });

  Object.assign(KIT, { space, explorer, frameOf, orbit, V, RESOLVE, SHOW, halton });
})();
