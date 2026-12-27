// Каталог фракталов.
//
// Два вида записей:
//  deep()    — z -> z^p + c и варианты с модулями. Считаются методом возмущений:
//              опорная орбита в double на CPU, отклонения во float на GPU.
//              Глубина приближения — до ~10^11 раз.
//  shallow() — произвольная формула на GLSL, обычный float, приближение до ~2000 раз.
//
// Функция GLSL fractal(d) возвращает vec4(mu, trap, фаза цвета, 0):
//   mu   — «высота» точки, растёт к границе фрактала; -1 = внутри множества
//   trap — орбитальная ловушка, подсвечивает внутренность
(function () {
  'use strict';

  // im — как считается мнимая часть z²: 'xy' | '|xy|' | '|x|y' | 'x|y|'
  function deep(id, name, o) {
    return Object.assign({
      id, name, deep: true, power: 2, absRe: false, im: 'xy', sign: 1,
      julia: null, home: [0, 0], height: 2.8, end: 2e-11,
    }, o);
  }

  function shallow(id, name, home, height, glsl, o) {
    return Object.assign({ id, name, deep: false, home, height, glsl, end: 1.5e-3, iter: 300 }, o);
  }

  const julia = (id, name, re, im, height, o) =>
    deep(id, name, Object.assign({ julia: [re, im], height }, o));

  // Метод Ньютона: корни полинома f, производная df
  const newton = (f, df, relax) => `
    vec4 fractal(vec2 d){
      vec2 z = uCenter + d; float prev = 1e3, trap = 1e9;
      for (int n = 0; n < uMaxIter; n++) {
        vec2 z2 = cmul(z,z), z3 = cmul(z2,z), z4 = cmul(z2,z2);
        vec2 s = cdiv(${f}, ${df}) * ${relax};
        z -= s; trap = min(trap, abs(length(z) - 0.6));
        float e = length(s);
        if (e < 1e-4) return vec4(float(n) + cross01(prev, e, 1e-4), trap, atan(z.y, z.x) / 6.2831853, 0.);
        prev = e;
      }
      return vec4(-1., trap, 0., 0.);
    }`;

  // Обычная итерация с убеганием. init: начальные z и c, step: один шаг.
  const escape = (init, step, power) => `
    vec4 fractal(vec2 d){
      vec2 p = uCenter + d; float trap = 1e9;
      ${init}
      for (int n = 0; n < uMaxIter; n++) {
        ${step}
        float r2 = dot(z,z);
        trap = min(trap, r2);
        if (r2 > 1e6) return vec4(smoothIter(n, r2, ${power}), sqrt(trap), 0., 0.);
      }
      return vec4(-1., sqrt(trap), 0., 0.);
    }`;

  // Геометрические фракталы: известно расстояние до множества
  const geometric = (body) => `
    vec4 fractal(vec2 d){
      vec2 z = uCenter + d; float scale = 1., trap = 1e9;
      ${body}
      return vec4(max(0., 6. - 1.5 * log2(max(dist, 1e-7))), trap, 0., 0.);
    }`;

  const geo = { minRange: 1.0, iter: 24 };
  const conv = { minRange: 1.5, iter: 160 };

  window.FRACTALS = [
    // --- Множества (плоскость параметра) -------------------------------------
    deep('mandelbrot', 'Множество Мандельброта', { home: [-0.65, 0] }),
    deep('burning-ship', 'Горящий корабль', { im: '|xy|', sign: -1, home: [-0.45, 0.45], height: 3.2 }),
    deep('tricorn', 'Трикорн', { sign: -1, home: [-0.2, 0], height: 3.6 }),
    deep('celtic', 'Кельтский Мандельброт', { absRe: true, home: [-0.6, 0], height: 3.2 }),
    deep('celtic-tricorn', 'Кельтский трикорн', { absRe: true, sign: -1, home: [-0.4, 0], height: 3.6 }),
    deep('buffalo', 'Буйвол', { absRe: true, im: '|xy|', sign: -1, home: [-0.5, 0.3], height: 3.2 }),
    deep('perp-mandelbrot', 'Перпендикулярный Мандельброт', { im: '|x|y', sign: -1, home: [-0.6, 0], height: 3.0 }),
    deep('perp-ship', 'Перпендикулярный корабль', { im: 'x|y|', sign: -1, home: [-0.5, 0], height: 3.2 }),
    deep('perp-buffalo', 'Перпендикулярный буйвол', { absRe: true, im: 'x|y|', sign: -1, home: [-0.5, 0], height: 3.4 }),
    deep('multibrot3', 'Мультиброт z³', { power: 3, height: 3.0 }),
    deep('multibrot4', 'Мультиброт z⁴', { power: 4, home: [-0.1, 0], height: 2.8 }),

    // --- Множества Жюлиа -----------------------------------------------------
    julia('rabbit', 'Кролик Дуади', -0.123, 0.745, 2.6, { settles: true }),
    julia('dendrite', 'Дендрит', 0, 1, 2.8),
    julia('san-marco', 'Сан-Марко', -0.75, 0.02, 2.2),
    julia('siegel', 'Диск Зигеля', -0.390541, -0.586788, 2.6),
    julia('dragon', 'Дракон Жюлиа', -0.8, 0.156, 2.2),
    julia('spirals', 'Спирали Жюлиа', 0.285, 0.01, 2.6),
    julia('galaxies', 'Галактики Жюлиа', -0.7269, 0.1889, 2.3),
    julia('lightning', 'Молнии Жюлиа', -0.162, 1.04, 2.8),
    julia('seahorse', 'Морские коньки Жюлиа', -0.7453, 0.1127, 2.2),
    julia('cubic-julia', 'Кубическая Жюлиа', 0.4, 0.62, 2.6, { power: 3, settles: true }),
    julia('quartic-julia', 'Жюлиа четвёртой степени', 0.6, 0.55, 2.6, { power: 4 }),
    julia('ship-julia', 'Жюлиа горящего корабля', -1.62, 0.02, 2.2, { im: '|xy|', sign: -1 }),

    // --- Методы поиска корней ------------------------------------------------
    shallow('newton3', 'Ньютон z³ − 1', [0, 0], 3.2, newton('z3 - vec2(1,0)', '3.*z2', 'uStep'), conv),
    shallow('newton5', 'Ньютон z⁵ − 1', [0, 0], 3.2, newton('cmul(z4,z) - vec2(1,0)', '5.*z4', 'uStep'), conv),
    shallow('newton8', 'Ньютон z⁸ + 15z⁴ − 16', [0, 0], 3.0,
      newton('cmul(z4,z4) + 15.*z4 - vec2(16,0)', '8.*cmul(z4,z3) + 60.*z3', 'uStep'), conv),
    shallow('newton-relaxed', 'Ньютон с перелётом', [0, 0], 3.0, newton('z4 - vec2(1,0)', '4.*z3', 'uStep'), conv),
    shallow('nova', 'Нова', [-0.3, 0], 2.4, `
      vec4 fractal(vec2 d){
        vec2 c = uCenter + d, z = vec2(1,0); float prev = 1e3, trap = 1e9;
        for (int n = 0; n < uMaxIter; n++) {
          vec2 z2 = cmul(z,z);
          vec2 w = z - cdiv(cmul(z2,z) - vec2(1,0), 3.*z2) + c;
          float e = length(w - z); z = w; trap = min(trap, length(z));
          if (e < 1e-4) return vec4(float(n) + cross01(prev, e, 1e-4), trap, atan(z.y, z.x) / 6.2831853, 0.);
          prev = e;
        }
        return vec4(-1., trap, 0., 0.);
      }`, conv),
    shallow('magnet', 'Магнит', [1.3, 0], 5.0, `
      vec4 fractal(vec2 d){
        vec2 c = uCenter + d, z = vec2(0); float prev = 1e3, trap = 1e9;
        for (int n = 0; n < uMaxIter; n++) {
          vec2 q = cdiv(cmul(z,z) + c - vec2(1,0), 2.*z + c - vec2(2,0));
          z = cmul(q,q);
          float r2 = dot(z,z), e = length(z - vec2(1,0)); trap = min(trap, r2);
          if (r2 > 1e6) return vec4(smoothIter(n, r2, 2.), sqrt(trap), 0., 0.);
          if (e < 1e-3) return vec4(float(n) + cross01(prev, e, 1e-3), sqrt(trap), .5, 0.);
          prev = e;
        }
        return vec4(-1., sqrt(trap), 0., 0.);
      }`),

    // --- Другие формулы ------------------------------------------------------
    shallow('phoenix', 'Феникс', [0, 0], 2.8,
      escape('vec2 z = p.yx, w = vec2(0);', 'vec2 t = cmul(z,z) + vec2(uA,0.) - uB*w; w = z; z = t;', '2.')),
    shallow('lambda', 'Лямбда-множество', [1, 0], 4.2,
      escape('vec2 z = vec2(.5,0);', 'z = cmul(p, cmul(z, vec2(1,0) - z));', '2.')),
    shallow('spider', 'Паук', [-0.6, 0], 3.2,
      escape('vec2 z = p, c = p;', 'z = cmul(z,z) + c; c = uHalf*c + z;', '2.')),
    shallow('manowar', 'Мановар', [-0.3, 0], 2.0,
      escape('vec2 z = p, w = p;', 'vec2 t = cmul(z,z) + w + p; w = z; z = t;', '2.')),
    shallow('drop', 'Капля (обратный Мандельброт)', [1.3, 0], 6.0,
      escape('vec2 z = vec2(0), c = cdiv(vec2(1,0), p);', 'z = cmul(z,z) + c;', '2.')),
    shallow('mcmullen3', 'Кольца Макмаллена', [0, 0], 2.6,
      escape('vec2 z = p;', 'vec2 t = cmul(cmul(z,z),z); z = t + cdiv(vec2(-uRing,0.), t);', '3.')),
    shallow('mcmullen2', 'Ковёр Макмаллена', [0, 0], 2.6,
      escape('vec2 z = p;', 'vec2 t = cmul(z,z); z = t + cdiv(vec2(-uRing,0.), t);', '2.')),
    shallow('glynn', 'Дерево Глинна', [0, 0], 2.4,
      escape('vec2 z = p;', 'z = cpow(z, 1.5) - vec2(uA,0);', '1.5')),
    shallow('barnsley', 'Барнсли', [0, 0], 3.4, `
      vec4 fractal(vec2 d){
        vec2 c = uCenter + d, z = c; float prev = length(z), trap = 1e9;
        for (int n = 0; n < uMaxIter; n++) {
          z = cmul(z - vec2(z.x >= 0. ? 1. : -1., 0.), c);
          float r = length(z); trap = min(trap, r);
          if (r > 1e3) return vec4(float(n) + cross01(prev, r, 1e3), trap, 0., 0.);
          prev = r;
        }
        return vec4(-1., trap, 0., 0.);
      }`, { minRange: 1 }),
    shallow('sine', 'Синус-Жюлиа', [0, 0], 5.0, `
      vec4 fractal(vec2 d){
        vec2 z = uCenter + d; float prev = 1., trap = 1e9;
        for (int n = 0; n < uMaxIter; n++) {
          z = cmul(vec2(1., uA), csin(z));
          float m = 1. + abs(z.y); trap = min(trap, length(z));
          if (m > 30.) return vec4(float(n) + cross01(prev, m, 30.), trap, 0., 0.);
          prev = m;
        }
        return vec4(-1., trap, 0., 0.);
      }`, { minRange: 1 }),
    shallow('cosine', 'Косинус-множество', [0, 0], 8.0, `
      vec4 fractal(vec2 d){
        vec2 c = uCenter + d, z = vec2(0); float prev = 1., trap = 1e9;
        for (int n = 0; n < uMaxIter; n++) {
          z = cmul(c, csin(z + vec2(1.5707963, 0.)));
          float m = 1. + abs(z.y); trap = min(trap, length(z));
          if (m > 30.) return vec4(float(n) + cross01(prev, m, 30.), trap, 0., 0.);
          prev = m;
        }
        return vec4(-1., trap, 0., 0.);
      }`, { minRange: 1 }),
    shallow('collatz', 'Фрактал Коллатца', [0, 0], 2.4, `
      vec4 fractal(vec2 d){
        vec2 z = uCenter + d; float prev = 1., trap = 1e9;
        for (int n = 0; n < uMaxIter; n++) {
          vec2 k = csin(3.14159265*z + vec2(1.5707963, 0.));
          z = .25*(vec2(2,0) + 7.*z - cmul(vec2(2,0) + 5.*z, k));
          float m = 1. + length(z); trap = min(trap, m - 1.);
          if (m > 200.) return vec4(float(n) + cross01(prev, m, 200.), trap, 0., 0.);
          prev = m;
        }
        return vec4(-1., trap, 0., 0.);
      }`, { minRange: 1 }),
    shallow('lyapunov', 'Фрактал Ляпунова', [3.0, 3.4], 1.15, `
      vec4 fractal(vec2 d){
        vec2 p = clamp(uCenter + d, vec2(.01), vec2(3.9999));
        float x = .5, sum = 0.;
        for (int n = 0; n < 420; n++) {
          float r = (n % 12) < 6 ? p.y : p.x;
          x = r*x*(1. - x);
          if (n >= 60) sum += log(max(abs(r*(1. - 2.*x)), 1e-6));
        }
        float l = sum / 360.;
        if (l > 0.) return vec4(-1., 1.5*l, 0., 0.);
        return vec4(30.*exp(1.2*l), 0., 0., 0.);
      }`, { minRange: 2, end: .02 }),
    shallow('kali', 'Множество Кали', [0, 0], 3.0, `
      vec4 fractal(vec2 d){
        vec2 z = uCenter + d; float acc = 0., prev = 0., trap = 1e9;
        for (int n = 0; n < 13; n++) {
          z = abs(z) / max(dot(z,z), 1e-9) - vec2(uA, uB);
          float l = length(z);
          acc += exp(-1. / max(abs(l - prev), 1e-4)); prev = l; trap = min(trap, l);
        }
        return vec4(1.6*acc, trap, 0., 0.);
      }`, { minRange: 5, end: .04 }),

    // --- Геометрические ------------------------------------------------------
    shallow('apollonian', 'Сетка Аполлония', [0.5, 0.5], 3.0, geometric(`
      for (int n = 0; n < 12; n++) {
        z = -1. + 2.*fract(.5*z + .5);
        float r2 = max(dot(z,z), 1e-9), k = uK / r2;
        z *= k; scale *= k; trap = min(trap, r2);
      }
      float dist = .25*min(abs(z.x), abs(z.y)) / scale;`), geo),
    shallow('sierpinski', 'Треугольник Серпинского', [0, 0.1], 2.6, geometric(`
      const vec2 a = vec2(0,1), b = vec2(-.8660254,-.5), c = vec2(.8660254,-.5);
      for (int n = 0; n < 20; n++) {
        vec2 v = a; float m = dot(z-a,z-a), t = dot(z-b,z-b);
        if (t < m) { m = t; v = b; }
        t = dot(z-c,z-c); if (t < m) { m = t; v = c; }
        z = 2.*z - v; scale *= 2.;
        if (dot(z,z) > 1e4) break;
      }
      float dist = max(length(z) - 1., 0.) / scale;`), geo),
    shallow('carpet', 'Ковёр Серпинского', [0, 0], 2.8, geometric(`
      float dist = max(max(abs(z.x), abs(z.y)) - 1., 0.);
      for (int n = 0; n < 14; n++) {
        vec2 q = abs(z);
        dist = max(dist, (1./3. - max(q.x, q.y)) / scale);
        z = 3.*(z - clamp(round(z*1.5), -1., 1.)*(2./3.)); scale *= 3.;
      }`), geo),
    shallow('vicsek', 'Фрактал Вичека', [0, 0], 2.6, geometric(`
      for (int n = 0; n < 13; n++) {
        z = abs(z); if (z.y > z.x) z = z.yx;
        if (z.x > 1./3.) z.x -= 2./3.;
        z *= 3.; scale *= 3.;
        if (dot(z,z) > 1e4) break;
      }
      float dist = max(length(z) - 1., 0.) / scale;`), geo),
    shallow('hexaflake', 'Гексафлейк', [0, 0], 2.6, geometric(`
      for (int n = 0; n < 13; n++) {
        float a = round(atan(z.y, z.x) / 1.0471976) * 1.0471976;
        vec2 dir = vec2(cos(a), sin(a));
        if (dot(z, dir) > 1./3.) z -= (2./3.)*dir;
        z *= 3.; scale *= 3.;
        if (dot(z,z) > 1e4) break;
      }
      float dist = max(length(z) - 1., 0.) / scale;`), geo),
    shallow('koch', 'Снежинка Коха', [0, 0], 1.6, geometric(`
      z *= 1.25; scale = 1.25; z.x = abs(z.x); z.y -= .28867513;
      vec2 nn = vec2(.5, -.8660254);
      z -= nn*max(0., dot(z - vec2(.5, 0.), nn))*2.;
      nn = vec2(.8660254, -.5); z.x += .5;
      for (int n = 0; n < 12; n++) {
        z *= 3.; scale *= 3.; z.x -= 1.5;
        z.x = abs(z.x) - .5;
        z -= nn*min(0., dot(z, nn))*2.;
      }
      float dist = length(z - vec2(clamp(z.x, -1., 1.), 0.)) / scale;`), geo),
  ];
})();
