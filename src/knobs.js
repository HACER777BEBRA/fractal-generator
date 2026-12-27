// Что можно менять в «Параметрах». Общие для всех сцен (сид, палитра, сдвиг цвета, темп) — в ui.js.
//
// Запись: [ключ, подпись, от, до, обычное значение?, { fresh, int, show }?]
//   обычное значение — для чисел, которые живут прямо в шейдере; остальные сцена сообщает сама (s.knob или run)
//   fresh — построение надо начать заново; без него картинка меняется на ходу
//   int   — только целые, show — как показать число (иначе — место между крайними, в процентах)
//   Список имён вместо чисел сцена передаёт в s.knob: тогда хватает [ключ, подпись]
(function () {
  'use strict';
  const exact = { fresh: true, show: (v) => v.toFixed(3).replace('.', ',') };
  const again = { fresh: true }, whole = { int: true }, count = { int: true, fresh: true };
  const degrees = (digits) => ({ show: (v) => `${(v * 180 / Math.PI).toFixed(digits).replace('.', ',')}°` });
  const relief = (max) => ['uRelief', 'Рельеф', 0, max];
  const glow = (max) => ['uGain', 'Яркость', 0.1, max];
  const trail = ['keep', 'Длина следа', 0.85, 0.995];
  const fov = ['uFov', 'Угол обзора', 0.6, 2.2];
  const julia = (re, im) => [['re', 'Константа: сдвиг вбок', re - 0.04, re + 0.04, re, exact], ['im', 'Константа: сдвиг вверх', im - 0.04, im + 0.04, im, exact]];
  const start = (max) => ['uNoise', 'Случайность', 0, max, 0];

  const KNOBS = window.KNOBS = {
    // --- фракталы ---
    newton3: [['uStep', 'Длина шага', 0.6, 1.8, 1, again]],
    newton5: [['uStep', 'Длина шага', 0.6, 1.8, 1, again]],
    newton8: [['uStep', 'Длина шага', 0.6, 1.8, 1, again]],
    'newton-relaxed': [['uStep', 'Длина шага', 0.8, 1.9, 1.7, again]],
    phoenix: [['uA', 'Сдвиг', 0.45, 0.65, 0.5667, again], ['uB', 'Память о прошлом шаге', 0.35, 0.6, 0.5, again]],
    spider: [['uHalf', 'Память', 0.2, 0.7, 0.5, again]],
    mcmullen3: [['uRing', 'Размер дыр', 0.002, 0.04, 0.01, again]],
    mcmullen2: [['uRing', 'Размер дыр', 0.01, 0.12, 0.0625, again]],
    glynn: [['uA', 'Густота кроны', 0.18, 0.22, 0.2, again]],
    sine: [['uA', 'Закрутка', 0.05, 0.8, 0.3, again]],
    kali: [['uA', 'Сдвиг вбок', 0.4, 1, 0.72, again], ['uB', 'Сдвиг вверх', 0.3, 0.9, 0.58, again]],
    apollonian: [['uK', 'Сила выворачивания', 1, 1.35, 1.15, again]],

    // --- шум ---
    warp: [['uFold', 'Искажение', 0, 6, 3.2], ['uZoom', 'Мелкость', 0.4, 2.5, 1], relief(0.8)],
    ridged: [['uFold', 'Извилистость', 0, 1.5, 0.35], ['uZoom', 'Мелкость', 0.4, 2.5, 1], relief(0.25)],
    voronoi: [['uCells', 'Число клеток', 1.5, 10, 4.2], ['uMess', 'Случайность', 0, 0.5, 0.42], relief(0.4)],
    nebula: [['uFold', 'Завихрения', 0, 5, 1.8], ['uDust', 'Пыль', 0, 12, 4]],
    aurora: [['uTall', 'Высота лучей', 0.3, 3, 1], ['uWave', 'Извилистость', 0, 1.2, 0.62], ['uRays', 'Лучистость', 0, 2, 0.75]],

    // --- потоки ---
    curl: [['uCurl', 'Мелкие вихри', 0, 2.5, 1], trail, glow(6)],
    clifford: [['set', 'Форма'], ['uShift', 'Сдвиг формы', -0.6, 0.6, 0], trail, glow(4)],
    dejong: [['set', 'Форма'], ['uShift', 'Сдвиг формы', -0.6, 0.6, 0], trail, glow(4)],
    lorenz: [['uK', 'Нагрев', 14, 45, 28], trail, glow(6)],
    thomas: [['uK', 'Трение', 0.1, 0.24, 0.19], trail, glow(3)],
    aizawa: [['uK', 'Закрутка', 1.5, 7, 3.5], trail, glow(3)],
    halvorsen: [['uK', 'Трение', 1.3, 1.9, 1.4], trail, glow(6)],
    flame: [['uSym', 'Лучей симметрии', 1, 9, , whole], ['uWave', 'Дрожание формы', 0, 0.8, 0.3], trail, glow(8)],
    buddhabrot: [['uLong', 'Самая короткая орбита', 3, 120, 14, { int: true }], trail, glow(4)],
    mira: [['uM', 'Форма', -0.95, 0.95], trail, glow(5)],

    // --- самоорганизация ---
    reaction: [['pair', 'Узоры'], ['uFeed', 'Подкормка', -0.006, 0.006, 0], relief(0.12)],
    physarum: [['see', 'Дальность чутья', 4, 32], ['angle', 'Угол чутья', 0.1, 1.4, , degrees(0)], ['turn', 'Резкость поворота', 0.05, 1.4], ['pace', 'Шаг', 0.6, 2.2]],
    fluid: [['uCurl', 'Завихрения', 0, 16, 5], ['uForce', 'Сила струй', 0.2, 2.5, 1]],
    dla: [['uKind', 'Откуда растёт'], ['uStick', 'Липкость', 0.02, 1, 1, again], relief(0.05)],
    lenia: [['uSigma', 'Терпимость к соседям', 0.014, 0.0185]],
    'particle-life': [['uWild', 'Сила чувств', 0, 2.5, 1], ['uReach', 'Дальность', 0.04, 0.14, 0.085], ['keep', 'Длина следа', 0.4, 0.95]],
    murmuration: [['uTogether', 'Сплочённость', 0, 10, 4], ['uAlign', 'Согласие', 0, 6, 2.4], ['uFear', 'Страх хищника', 0, 0.2, 0.05]],
    'spirals-bz': [['tire', 'Живучесть волны', 0.6, 0.95], ['gate', 'Порог вспышки', 0.002, 0.08], relief(0.1)],
    sandpile: [['many', 'Куда сыплется']],
    fireflies: [['uLink', 'Внимание к соседям', 0, 2.4]],
    snowflake: [['uWet', 'Влажность', 0.28, 0.6, , again], ['uGain', 'Приток пара', 0.0001, 0.0016]],
    conway: [['uFull', 'Густота вначале', 0.05, 0.8, 0.36, again], ['uSow', 'Новые семена', 0, 5, 1], start(0.004)],
    cyclic: [['uN', 'Цветов в круге', 7, 14, , whole], ['uNeed', 'Соседей для захвата', 4, 7, 5, whole], start(0.02), relief(0.04)],
    erosion: [['uRain', 'Дождь', 0.2, 3, 1], ['uCut', 'Сила размыва', 0, 3, 1], relief(0.35)],
    turing: [['uBig', 'Крупность узора', 16, 110, 64], ['uPace', 'Живость', 0.01, 0.12, 0.05], relief(0.06)],
    forest: [['uGrow', 'Скорость роста', 0.2, 4, 1], ['uSpark', 'Молнии', 0.1, 12, 1], ['uBlow', 'Ветер', 0, 2.5, 1], relief(0.04)],
    langton: [['kind', 'Правило'], relief(0.03)],
    smoothlife: [['crowd', 'Терпимость к тесноте', 0.443, 0.462, , again], relief(0.1)],
    crystal: [['kind', 'Рождается при соседях']],
    margolus: [['uKind', 'Фигура']],
    wolfram: [['rule', 'Правило', 0, 255, , whole], relief(0.03)],
    brain: [['uFull', 'Густота вначале', 0.05, 0.6, 0.3, again], ['uTrail', 'След', 0.5, 0.97, 0.86], start(0.002)],
    wireworld: [['dense', 'Густота схемы', 0.05, 0.4, , again], ['spark', 'Новые электроны', 0, 0.3]],
    sand: [['uPour', 'Поток песка', 0.03, 1, 0.3], ['uLoose', 'Сыпучесть', 0.01, 1, 0.5], relief(0.03)],
    'day-night': [['uDay', 'Доля дня вначале', 0.42, 0.58, 0.5, again], start(0.012), relief(0.07)],
    growth: [['kind', 'Правило'], ['uMany', 'Зёрен', 1, 8, , count], start(0.00004), relief(0.04)],
    fredkin: [['uShape', 'Фигура'], ['mod', 'Счёт по модулю'], ['uAll', 'Соседей']],
    rug: [['uAdd', 'Прибавка', 1, 12, , whole], ['uBands', 'Цветных полос', 1, 5, , whole], relief(0.04)],
    worms: [['uBend', 'Извилистость', 0.57, 0.63], start(0.02), relief(0.06)],
    traffic: [['uFull', 'Машин на дорогах', 0.12, 0.6, , again], relief(0.04)],
    wator: [['fish', 'Возраст рыб для потомства', 2, 10, , whole], ['shark', 'Возраст акул для потомства', 6, 24, , whole], ['hunger', 'Акула без еды, ходов', 2, 9, , whole]],

    // --- объёмный мир ---
    mandelbox: [['uMorph', 'Масштаб складывания', 1.9, 2.6, , again], fov],
    mandelbulb: [['uMorph', 'Изгиб', -1.5, 1.5], fov],
    menger: [['turns', 'Повороты пути', 0, 1, , again], fov],
    kleinian: [['uMorph', 'Сила выворачивания', 1, 1.18, , again], fov],
    gyroid: [['uMorph', 'Прорези', 0, 1.2], fov],
    'quat-julia': [['uMorph', 'Форма', 0, 31], fov],
    kifs: [['uMorph', 'Форма', 0, 9], fov],
    mountains: [['uHigh', 'Высота гор', 0.5, 1.6, 1.15, again], ['uMorph', 'Солнце', -1.3, 7.6], fov],
    tesseract: [['kind', 'Фигура'], ['uWide', 'Толщина линий', 0.008, 0.16]],
    hopf: [['lines', 'Окружностей', 30, 240, , { int: true, step: 3, fresh: true }], ['uWide', 'Толщина линий', 0.004, 0.028]],

    // --- волны и свет ---
    chladni: [['uModes', 'Сложность фигуры', 1, 14, 5, whole], ['uShake', 'Дрожь', 0.002, 0.04, 0.012], trail],
    caustics: [['uDeep', 'Глубина', 0.2, 2.5, 1], ['uRipple', 'Рябь', 0, 2.5, 1]],
    interference: [['kind', 'Опыт'], ['often', 'Частота волн', 0.4, 2, , again], relief(0.1)],
    soap: [['uThick', 'Толщина плёнки', 120, 1100, , { show: (v) => `${Math.round(v)} нм` }], ['uFold', 'Завихрения', 0, 6, 2.9], ['uTurn', 'Наклон', -0.8, 0.8, , degrees(0)]],
    ocean: [['uSwell', 'Волнение', 0.2, 2], ['uMoonY', 'Высота луны', 0.05, 0.42], ['uMoonX', 'Луна вбок', -0.8, 0.8]],

    // --- геометрия ---
    hyperbolic: [['p', 'Углов у фигуры', 3, 10, , whole], ['q', 'Фигур в вершине', 3, 10, , whole], relief(0.1)],
    penrose: [['uWide', 'Мелкость', 0.2, 1.6, 0.62], relief(0.15)],
    trees: [['kind', 'Главное дерево'], ['mess', 'Случайность', 0, 3, , again], ['open', 'Раскидистость', 0.3, 1.9, , again]],
    fern: [['uCurl', 'Изгиб стебля', -0.12, 0.12], ['uOpen', 'Раскрытие листьев', -0.14, 0.14, 0], glow(5)],
    'dragon-curve': [['fold', 'Угол сгиба', 0, 2.0944, , degrees(0)]],
    phyllotaxis: [['uAngle', 'Угол поворота', 2.2, 2.6, , degrees(2)]],
    girih: [['uKind', 'Основа', 0, 2, , { names: ['шестиугольники', 'восьмиугольники', 'двенадцатиугольники'] }], ['uAngle', 'Угол линий', 0.5, 1.45, 1.02, degrees(0)], ['uZoom', 'Мелкость', 0.4, 2.2], relief(0.06)],
    hilbert: [['level', 'Порядок', 1, 5], ['wide', 'Толщина линии', 0.04, 0.32]],
    truchet: [['uCells', 'Число плиток', 2, 14], ['uLuck', 'Случайность', 0, 1, 1], relief(0.07)],
    harmonograph: [['ratio', 'Частоты'], ['off', 'Расстройка', 0, 4, , again], ['fall', 'Трение', 0, 5]],

    // --- космос и физика ---
    'black-hole': [['uTilt', 'Наклон', 0.02, 1.3, , degrees(0)], ['uTurn', 'Поворот', 0, 6.2832, , degrees(0)], ['uDense', 'Плотность диска', 0, 1.3, 0.62]],
    collision: [['off', 'Промах', 0, 0.4, , again], ['pace', 'Скорость встречи', 0.03, 0.13, , again], ['mass', 'Масса второй', 0.0008, 0.008, , again], glow(3)],
    'magnet-pendulum': [['uN', 'Магнитов', 2, 6, , whole], ['uDrag', 'Трение', 0.09, 0.4], ['uTurn', 'Поворот', 0, 6.2832, , degrees(0)], relief(0.06)],
    'double-pendulum': [['uWide', 'Размах', 0.2, 1.4, 0.98, again], ['uKick', 'Толчок', 0, 5, 0, again]],
    quantum: [['uKind', 'Преграда'], ['pace', 'Скорость частицы', 0.35, 0.95, , again], relief(0.1)],
    karman: [['kind', 'Столбов'], ['r', 'Толщина столбов', 0.025, 0.1, , again], ['uSwirl', 'Завихрения', 0, 6]],
    convection: [['uPower', 'Нагрев', 0.3, 4], ['uSwirl', 'Завихрения', 0, 3], relief(0.1)],
    star: [['uBig', 'Размер', 0.2, 0.7], ['uSpots', 'Пятна', 0, 0.6, 0.27]],
    giant: [['uTilt', 'Наклон колец', -0.9, 0.9, , degrees(0)], ['uRoll', 'Крен', -1.2, 1.2, , degrees(0)], ['uStripes', 'Полосы', 1, 18, 7]],
    'lightning-storm': [['branch', 'Ветвистость', 0, 0.16, , again], ['mess', 'Случайность', 0.1, 1.4, , again]],
    ising: [['uT', 'Температура', 1.5, 3.4], relief(0.05)],

    // --- микромир ---
    mitosis: [['life', 'Время до деления', 3.5, 14, , again], ['mess', 'Случайность', 0, 1, , again]],
    neurons: [['many', 'Нейронов', 6, 45, , count], ['mess', 'Извилистость', 0, 0.7, , again], ['wake', 'Возбудимость', 0, 0.006]],
    cilia: [['uLong', 'Длина', 0.15, 0.8], ['wave', 'Густота волн', 1, 9], ['uMess', 'Случайность', 0, 7, 2.4]],
    colony: [['uFood', 'Еда', 0.5, 1.1, , again], ['uMany', 'Колоний', 1, 9, , count], relief(0.04)],
    'liquid-crystal': [['uPush', 'Сила потока', 0.2, 1.15], ['uWaves', 'Цветность', 0.3, 5], relief(0.04)],
    diatoms: [['uFew', 'Редкость', 0, 0.75, 0.3], ['uMix', 'Набор', 0, 50]],
    polarized: [['uThick', 'Толщина плёнки', 80, 2400], ['uSpeed', 'Скорость роста', 0.01, 0.09], ['uNeedle', 'Игольчатость', 0, 6, 1.5]],

    // --- архитектура ---
    'night-city': [['uTall', 'Высота домов', 0.3, 1.25, 1], ['uLights', 'Горящие окна', 0, 0.9, 0.28], fov],
    'grow-city': [['uTall', 'Высота домов', 0.3, 1.15, 1], ['uFov', 'Угол обзора', 0.3, 1.1]],
    cathedral: [['uBeams', 'Лучи в воздухе', 0, 0.5, 0.13], fov],
    stairwell: [['uPitch', 'Крутизна', 1.1, 3, 1.7], ['uSteps', 'Ступеней в витке', 10, 48, 26, whole], fov],
    'water-palace': [['uLamps', 'Фонари', 0, 1, 0.5], ['uRipple', 'Рябь', 0, 3, 1], fov],
    maze: [['size', 'Размер', 0.4, 1.8, , again], ['loops', 'Лишние проходы', 0, 6, , again]],
    chip: [['dense', 'Дорожек', 0, 4000, , again], ['long', 'Длина прямых', 5, 60, , again], ['uRun', 'Скорость сигнала', 0.2, 4], ['uTail', 'Короткость сигнала', 2, 30]],
  };

  // Множества Жюлиа: константа формулы. Больше чем на 0,04 не сдвигаем: дальше множество рассыпается
  for (const f of FRACTALS) if (f.julia) KNOBS[f.id] = julia(...f.julia);

  // Числа из шейдеров объявляем сами, чтобы не повторять это в каждой сцене
  const declare = (src, keys) => {
    const add = keys.filter((k) => new RegExp(`\\b${k}\\b`).test(src) && !new RegExp(`uniform [^;]*\\b${k}\\b`).test(src));
    if (!add.length) return src;
    const line = `uniform float ${add.join(', ')};\n`, head = 'precision highp sampler2D;\n';
    return src.includes(head) ? src.replace(head, head + line) : line + src; // у фракталов начало шейдера добавится позже
  };
  for (const f of [...FRACTALS, ...SCENES]) {
    f.knobs = (KNOBS[f.id] || []).map(([key, label, min, max, def, o = {}]) => ({ key, label, min, max, def, fresh: min === undefined, ...o }));
    const keys = f.knobs.map((k) => k.key).filter((k) => /^u[A-Z]/.test(k));
    if (f.glsl) f.glsl = declare(f.glsl, keys);
    for (const name in f.programs) f.programs[name] = f.programs[name].map((src) => declare(src, keys));
  }
})();
