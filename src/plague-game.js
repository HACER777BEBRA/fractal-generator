// «Нейровирус»: карта, правила эпидемии, сеть и метод обучения. Без браузера: tools/plague запускает это в Node.
// Болезнь выдуманная: признаки и числа подобраны ради игры, к настоящей биологии отношения не имеют.
// Время идёт днями. В каждой стране доли: s — здоровы, i — больны, d — погибли, r — вылечены.
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(6.283185307 * rand());

  // ---------- Карта. Очертания грубые, долгота и широта; буква — материк: страна получает точки только своего ----------
  const LAND = [
    ['N', -168,66, -156,71, -128,70, -115,68, -95,69, -94,60, -88,57, -82,55, -79,52, -77,62, -65,59, -56,52, -66,49, -64,45, -70,43, -74,40, -76,35, -81,31, -80,25, -83,29, -90,30, -97,27, -97,21, -94,18, -90,21, -87,21, -88,16, -83,15, -83,10, -77,8, -80,7, -86,11, -95,15, -105,20, -109,26, -114,31, -110,23, -117,33, -124,40, -124,48, -133,56, -145,60, -155,57, -164,55, -158,59, -166,61],
    ['N', -120,72, -100,73, -80,73, -64,66, -72,63, -86,68, -115,69], ['N', -92,77, -68,82, -65,81, -80,75],
    ['G', -73,78, -58,82, -30,83, -18,79, -22,71, -41,64, -44,60, -51,64, -54,70],
    ['I', -24,66, -15,66.5, -13,64.5, -20,63, -24,64],
    ['C', -85,22.5, -76,21.5, -68,19.5, -65,18.5, -72,17.5, -78,19.5],
    ['S', -77,8, -72,12, -62,10.5, -51,4, -49,0, -35,-6, -39,-14, -41,-22, -48,-27, -54,-34, -58,-38, -65,-42, -66,-48, -69,-53, -74,-52, -73,-40, -70,-20, -76,-14, -81,-5, -79,2],
    ['U', -5,50, 1.5,51, 0,54, -2,58, -6,58.5, -5,55, -10,54, -10,51.5],
    ['E', -9,37, -9,43.5, -1.5,44, -4.5,48.5, 3,51, 8,54, 9,57.5, 11,54, 21,55, 24,59, 29,60, 22,63, 25,66, 18,62, 18,57, 13,55.5, 5,59, 6,62.5, 14,68, 25,71, 41,67, 44,68, 60,69, 70,73, 82,74, 104,78, 114,74, 140,73, 160,70, 179,69, 178,64, 163,60, 161,53, 156,51, 156,58, 142,59, 135,55, 141,52, 139,46, 131,43, 129,41, 129.5,36, 126,34.5, 125,39, 121,40, 118,38.5, 122,37, 119.5,34.5, 122,30, 118,24.5, 110,21, 106,20, 109,13, 105,9, 101,13, 103,2, 100,6, 98,10, 97,17, 91,22.5, 87,21, 80,15, 80,10, 77.5,8, 73,18, 72,21, 67,25, 57,26, 50,30, 48,30, 51,25, 56,25.5, 59.5,22.5, 52,16, 43,13, 39,21, 35,28, 35,36, 27,37, 26,40, 22,37, 19,42, 13,45.5, 18,40, 16,38, 9,44.5, 3,43, -1,37.5],
    ['F', -6,35.5, 10,37, 11,33, 20,31, 32,31, 35,25, 39,16, 43,11.5, 51,11.5, 41,-2, 40,-15, 35,-20, 35,-25, 31,-30, 26,-34, 18.5,-34, 12,-17, 13,-8, 9,0, 9,4, 2,6, -8,4.5, -13,8.5, -17,14, -16,23, -10,30],
    ['M', 44,-17, 49,-12, 50,-15.5, 47,-25, 44,-24], ['L', 80,10, 82,7.5, 80.5,5.5, 79.5,7],
    ['J', 130,32, 131,34, 136,36, 140,40, 141,45, 145.5,43.5, 141,41.5, 142,39, 140.5,35, 135,33.5], ['T', 120,23, 121.5,25.5, 122,25, 121,21.5],
    ['P', 120,18.5, 122.5,18.5, 122,14, 126.5,8, 125,5.5, 122,7, 120,14],
    ['D', 95,5.5, 99,4, 106,-3, 106,-6, 95.5,3], ['D', 105,-5.8, 115,-7.5, 124,-8, 124,-10, 114,-9, 105,-7.5], ['D', 109,1.5, 113,3, 117,7, 119,4, 116,-4, 110,-3], ['D', 119,1, 125,2, 122,-1, 122,-5.5, 119,-5],
    ['W', 131,-1, 138,-1.5, 147,-6, 151,-10.5, 143,-9, 138,-8.5, 132,-4],
    ['O', 114,-22, 122,-18, 129,-14.5, 136,-12, 140,-17.5, 142,-10.5, 146,-19, 153,-26, 153,-31, 150,-37.5, 141,-38.5, 136,-34.5, 131,-31.5, 124,-33.5, 115,-34.5], ['O', 145,-41, 148.5,-41, 147,-43.7],
    ['Z', 172.5,-34.5, 178.5,-38, 175,-41.5, 171,-45.5, 167,-46.5, 172,-41, 174.5,-38.5],
  ];
  // Название, материк, долгота, широта, жителей в миллионах, достаток 0…1, климат −1 мороз … 1 жара, есть ли порт. Числа округлены
  const PLACES = [
    ['Канада', 'N', -105, 58, 41, 0.95, -1, 1], ['Запад США', 'N', -114, 40, 100, 1, 0.1, 1], ['Восток США', 'N', -83, 37, 240, 1, 0, 1], ['Мексика', 'N', -102, 23, 130, 0.5, 0.6, 1], ['Центральная Америка', 'N', -86, 14, 50, 0.3, 0.9, 1],
    ['Гренландия', 'G', -42, 71, 0.06, 0.8, -1, 1], ['Исландия', 'I', -19, 65, 0.4, 1, -0.9, 1], ['Карибы', 'C', -76, 20, 44, 0.35, 0.9, 1],
    ['Колумбия и Венесуэла', 'S', -70, 6, 85, 0.4, 0.8, 1], ['Анды', 'S', -75, -11, 80, 0.4, 0.2, 1], ['Бразилия', 'S', -49, -10, 215, 0.5, 0.8, 1], ['Аргентина и Чили', 'S', -66, -36, 70, 0.55, -0.2, 1],
    ['Британия и Ирландия', 'U', -3, 54, 74, 1, -0.2, 1], ['Испания и Португалия', 'E', -4, 40, 59, 0.85, 0.3, 1], ['Западная Европа', 'E', 3, 48, 100, 1, 0, 1], ['Центральная Европа', 'E', 14, 50, 165, 0.95, -0.2, 1], ['Италия', 'E', 12, 43, 59, 0.9, 0.3, 1], ['Скандинавия', 'E', 17, 63, 28, 1, -0.9, 1],
    ['Балканы', 'E', 22, 43, 60, 0.65, 0.1, 1], ['Восточная Европа', 'E', 30, 51, 55, 0.5, -0.3, 1], ['Европейская Россия', 'E', 44, 57, 110, 0.6, -0.6, 1], ['Сибирь', 'E', 88, 62, 30, 0.55, -1, 0], ['Дальний Восток', 'E', 135, 62, 8, 0.55, -1, 1],
    ['Турция и Кавказ', 'E', 36, 39, 102, 0.6, 0.2, 1], ['Аравия', 'E', 46, 23, 95, 0.75, 1, 1], ['Иран и Ирак', 'E', 51, 33, 135, 0.45, 0.6, 1], ['Средняя Азия', 'E', 66, 45, 80, 0.4, -0.2, 0], ['Пакистан и Афганистан', 'E', 68, 30, 290, 0.2, 0.6, 1],
    ['Индия', 'E', 78, 20, 1450, 0.3, 0.8, 1], ['Бангладеш', 'E', 90, 25, 205, 0.2, 0.8, 1], ['Монголия', 'E', 104, 47, 3.5, 0.35, -0.8, 0], ['Запад Китая', 'E', 91, 37, 60, 0.5, -0.4, 0], ['Восток Китая', 'E', 113, 31, 1350, 0.65, 0, 1], ['Корея', 'E', 127, 38, 78, 0.8, -0.2, 1], ['Индокитай', 'E', 102, 16, 250, 0.4, 0.9, 1],
    ['Шри-Ланка', 'L', 81, 7, 22, 0.3, 0.9, 1], ['Япония', 'J', 138, 37, 123, 1, 0, 1], ['Тайвань', 'T', 121, 24, 23, 0.95, 0.5, 1], ['Филиппины', 'P', 122, 13, 115, 0.35, 0.9, 1], ['Индонезия и Малайзия', 'D', 112, -2, 315, 0.4, 1, 1], ['Новая Гвинея', 'W', 142, -6, 15, 0.15, 1, 1],
    ['Магриб', 'F', 1, 31, 105, 0.4, 0.6, 1], ['Египет и Ливия', 'F', 27, 27, 120, 0.4, 0.8, 1], ['Западная Африка', 'F', -2, 13, 440, 0.12, 1, 1], ['Судан и Эфиопия', 'F', 36, 11, 215, 0.1, 0.9, 1], ['Центральная Африка', 'F', 20, 1, 180, 0.08, 1, 1], ['Восточная Африка', 'F', 36, -5, 200, 0.18, 0.7, 1], ['Ангола и Замбия', 'F', 21, -14, 75, 0.2, 0.6, 1], ['Юг Африки', 'F', 25, -28, 100, 0.45, 0.2, 1],
    ['Мадагаскар', 'M', 47, -19, 31, 0.08, 0.7, 1], ['Австралия', 'O', 134, -26, 27, 1, 0.5, 1], ['Новая Зеландия', 'Z', 173, -41, 5, 1, -0.1, 1],
  ].map(([name, land, lon, lat, people, rich, heat, port], id) => ({ id, name, land, lon, lat, people, rich, hot: Math.max(0, heat), cold: Math.max(0, -heat), port: !!port }));
  const N = PLACES.length, WORLD = PLACES.reduce((a, p) => a + p.people, 0), RICH = PLACES.reduce((a, p) => a + p.people * p.rich, 0);
  for (const p of PLACES) { p.part = p.people / WORLD; p.root = Math.sqrt(p.people); }

  const inside = (g, x, y) => { let k = false; for (let i = 1, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > y) !== (g[j + 1] > y) && x < (g[j] - g[i]) * (y - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) k = !k; return k; };
  const between = (a, b) => { let x = Math.abs(a.lon - b.lon); x = Math.min(x, 360 - x) * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180); return Math.hypot(x, a.lat - b.lat); };
  // Точки суши на шахматной сетке и страна каждой
  const GRID = 1.9;
  function dots() {
    const out = [], row = GRID * 0.866;
    for (let j = 0, lat = -55; lat < 81; j++, lat += row) for (let lon = -179 + (j & 1) * GRID / 2; lon < 180; lon += GRID) {
      const g = LAND.find((q) => inside(q, lon, lat)); if (!g) continue;
      let best = null, far = 1e9; for (const p of PLACES) if (p.land === g[0]) { const d = between(p, { lon, lat }); if (d < far) { far = d; best = p; } }
      out.push({ lon, lat, place: best.id, far });
    }
    for (const p of PLACES) if (!out.some((d) => d.place === p.id)) out.push({ lon: p.lon, lat: p.lat, place: p.id, far: 0 }); // острова мельче сетки
    return out;
  }
  const DOTS = dots();

  // ---------- Дороги: [откуда, куда, сила, вид]. Вид: 0 — по суше, 1 — самолёт, 2 — корабль ----------
  const WAYS = (() => {
    const out = [], seen = new Set(), add = (a, b, k, kind) => { const key = `${Math.min(a, b)} ${Math.max(a, b)} ${kind}`; if (!seen.has(key)) { seen.add(key); out.push([a, b, k, kind]); } };
    for (const a of DOTS) for (const b of DOTS) if (a.place < b.place && Math.abs(a.lat - b.lat) < 3 && Math.abs(a.lon - b.lon) < 4 && between(a, b) < GRID * 1.3) add(a.place, b.place, 1, 0);
    const at = (name) => PLACES.findIndex((p) => p.name === name); add(at('Египет и Ливия'), at('Аравия'), 1, 0);
    const air = (p) => Math.sqrt(p.people) * (0.15 + p.rich), pick = (kind, many, pull) => PLACES.forEach((a) => PLACES.filter((b) => b !== a && pull(a, b) > 0).sort((b, c) => pull(a, c) - pull(a, b)).slice(0, many).forEach((b) => add(a.id, b.id, clamp(pull(a, b), 0.15, 1.5), kind)));
    pick(1, 3, (a, b) => air(a) * air(b) / (60 + between(a, b)));
    pick(2, 2, (a, b) => (a.port && b.port && a.land !== b.land ? Math.sqrt(Math.sqrt(a.people * b.people)) * 3 / (10 + between(a, b)) : 0));
    return out;
  })();

  // ---------- Признаки вируса. need — что нужно до него, cost — цена в очках изменчивости ----------
  // spread — заразность, seen — заметность, kill — смертность; остальное — особые свойства, их читает step()
  const TRAITS = [
    { key: 'air', name: 'Летит по воздуху', group: 0, cost: 8, spread: 0.024, fly: 1.2 }, { key: 'air2', name: 'Держится в пыли', group: 0, need: 0, cost: 13, spread: 0.03, fly: 2 },
    { key: 'water', name: 'Живёт в воде', group: 0, cost: 8, poor: 0.03, sail: 1.5 }, { key: 'water2', name: 'Переживает кипячение', group: 0, need: 2, cost: 12, poor: 0.03, sail: 2.5 },
    { key: 'touch', name: 'Передаётся касанием', group: 0, cost: 9, poor: 0.02, spread: 0.012 }, { key: 'bugs', name: 'Переносят комары', group: 0, cost: 9, warm: 0.05 }, { key: 'birds', name: 'Переносят птицы', group: 0, cost: 11, spread: 0.008, walk: 3 },
    { key: 'cough', name: 'Кашель', group: 1, cost: 5, spread: 0.014, seen: 0.05 }, { key: 'sneeze', name: 'Чихание', group: 1, need: 7, cost: 7, spread: 0.022, seen: 0.07, fly: 0.6 }, { key: 'rash', name: 'Сыпь', group: 1, cost: 6, spread: 0.016, seen: 0.12 },
    { key: 'sleep', name: 'Бессонница', group: 1, cost: 8, seen: 0.15, slow: 0.25 }, { key: 'fever', name: 'Жар', group: 1, cost: 9, spread: 0.012, seen: 0.3, kill: 0.004 }, { key: 'lungs', name: 'Отказ лёгких', group: 1, need: 11, cost: 17, seen: 0.6, kill: 0.013 }, { key: 'organs', name: 'Отказ органов', group: 1, need: 12, cost: 25, seen: 1, kill: 0.035 },
    { key: 'cold', name: 'Не боится мороза', group: 2, cost: 10, cold: 0.85 }, { key: 'heat', name: 'Не боится жары', group: 2, cost: 10, hot: 0.85 }, { key: 'drug', name: 'Не берут лекарства', group: 2, cost: 14, drug: 0.8 },
    { key: 'shuffle', name: 'Меняет гены', group: 2, cost: 15, slow: 0.6, back: 0.15 }, { key: 'shuffle2', name: 'Меняет гены чаще', group: 2, need: 17, cost: 20, slow: 1, back: 0.2 },
  ];
  const T = TRAITS.length, LAST = 450, THINK = 3, HARD = 0.065; // дней на партию; раз в сколько дней сеть решает заново; сила врачей

  // ---------- Сеть ----------
  // Развитие: общие числа и свои признаки -> HID нейронов -> желание каждого признака и желание подождать. Сила и цена признака
  // в этой партии входят в его желание напрямую
  const GLOBAL = 14, IN = GLOBAL + T, HID = 16, OUT = T + 1;
  const A = (IN + 1) * HID, B = A + (HID + 1) * OUT, WEIGHTS = B + 2 * T;
  const newborn = (rand) => Float64Array.from({ length: WEIGHTS }, (_, i) => gauss(rand) * (i < A ? 0.4 : 0.3));
  const x = new Float64Array(IN), hid = new Float64Array(HID);
  function wish(w, G) { // желания: T признаков и «подождать»; занятое и недоступное — минус бесконечность
    const g = G.sum; x.fill(0);
    x[0] = G.dna / 20; x[1] = Math.log10(g.ever + 1e-9) / 9 + 1; x[2] = g.ever; x[3] = g.i; x[4] = g.d * 2; x[5] = G.cure; x[6] = G.alarm; x[7] = g.places; x[8] = g.cold; x[9] = g.hot; x[10] = g.rich; x[11] = G.human - 1; x[12] = G.day / 300; x[13] = G.closed;
    for (let t = 0; t < T; t++) x[GLOBAL + t] = G.has[t] ? 1 : 0;
    for (let j = 0; j < HID; j++) { const q = j * (IN + 1); let s = w[q + IN]; for (let i = 0; i < IN; i++) s += w[q + i] * x[i]; hid[j] = Math.tanh(s); }
    const out = new Float64Array(OUT);
    for (let t = 0; t < OUT; t++) {
      const q = A + t * (HID + 1); let s = w[q + HID]; for (let j = 0; j < HID; j++) s += w[q + j] * hid[j];
      if (t < T) s += w[B + t * 2] * (G.power[t] - 1) * 2 + w[B + t * 2 + 1] * (G.price[t] - 1) * 2;
      out[t] = t < T && (G.has[t] || (TRAITS[t].need !== undefined && !G.has[TRAITS[t].need])) ? -Infinity : s * 2;
    }
    return out;
  }
  function soft(v) { const top = Math.max(...v); let sum = 0; const e = Array.from(v, (a) => { const k = Math.exp(a - top); sum += k; return k; }); return e.map((k) => k / sum); }
  // ---------- Партия. o: rand, human — упорство людей, brain(G) -> номер признака или T; без него решает сеть w ----------
  function game(o) {
    const rand = o.rand, G = { rand, w: o.w, brain: o.brain, day: 0, dna: 6, cure: 0, alarm: 0, closed: 0, over: 0, human: o.human || 0.8 + rand() * 0.5, has: new Uint8Array(T), order: [], goal: T, wishes: null,
      power: Float64Array.from({ length: T }, () => 0.6 + rand() * 0.8), price: Float64Array.from({ length: T }, () => 0.7 + rand() * 0.6), ready: Float64Array.from({ length: N }, () => 0.7 + rand() * 0.6),
      s: new Float64Array(N).fill(1), i: new Float64Array(N), d: new Float64Array(N), r: new Float64Array(N), shut: new Float64Array(N), hold: new Float64Array(N), trips: [], news: [], sum: null, sums: {} };
    refresh(G);
    count(G); const big = PLACES.filter((p) => p.people > 20); G.from = big[Math.floor(rand() * big.length)].id; // место вспышки случайное, но не крошечный остров
    seed(G, G.from);
    return G;
  }
  function seed(G, k) { if (G.i[k] || G.d[k] || G.r[k]) return; const a = Math.min(0.02, 1e-3 / PLACES[k].people * 10); G.i[k] = a; G.s[k] -= a; G.dna += 1.3; G.news.push(k); }
  function count(G) {
    const weak = 0.5 * Math.min(1, power(G, 'seen')), m = { i: 0, d: 0, r: 0, ever: 0, places: 0, cold: 0, hot: 0, rich: 0, labs: 0 }; let shut = 0;
    for (let k = 0; k < N; k++) { const p = PLACES[k], a = p.part, on = 1 - G.s[k]; m.i += G.i[k] * a; m.d += G.d[k] * a; m.r += G.r[k] * a; m.ever += on * a; if (on > 0) m.places += 1 / N; m.cold += on * p.cold / 8; m.hot += on * p.hot / 26; m.rich += on * p.rich / 29; m.labs += p.people * p.rich / RICH * Math.max(0, 1 - G.d[k] - weak * G.i[k]); shut += G.shut[k] / N; }
    G.sum = m; G.closed = shut;
  }
  const KEYS = ['spread', 'poor', 'warm', 'seen', 'kill', 'cold', 'hot', 'drug', 'walk', 'fly', 'sail', 'slow'];
  const refresh = (G) => { for (const key of KEYS) { let a = 0; for (let t = 0; t < T; t++) if (G.has[t] && TRAITS[t][key]) a += TRAITS[t][key] * G.power[t]; G.sums[key] = a; } }; // только при новом признаке
  const power = (G, key) => G.sums[key];
  const cost = (G, t) => TRAITS[t].cost * G.price[t] * (1 + 0.05 * G.order.length);

  function step(G) {
    if (G.over) return; G.day++; G.news.length = 0;
    // Решение: сеть выбирает цель и копит на неё
    if (G.day % THINK === 1 || G.has[G.goal]) { if (G.brain) G.goal = G.brain(G); else { G.wishes = wish(G.w, G); let b = T; for (let t = 0; t < T; t++) if (G.wishes[t] > G.wishes[b]) b = t; G.goal = b; } }
    if (G.goal < T && !G.has[G.goal] && G.dna >= cost(G, G.goal)) { const t = G.goal; G.dna -= cost(G, t); G.has[t] = 1; G.order.push(t); refresh(G); if (G.cure < 1) G.cure *= 1 - Math.min(0.5, (TRAITS[t].back || 0) * G.power[t]); }
    const PACE = 2.2, spread = 0.065 + power(G, 'spread'), poor = power(G, 'poor'), warm = power(G, 'warm'), seen = power(G, 'seen'), kill = power(G, 'kill'), cold = Math.min(1, power(G, 'cold')), hot = Math.min(1, power(G, 'hot')), drug = Math.min(1, power(G, 'drug'));
    const by = [1 + power(G, 'walk'), 1 + power(G, 'fly'), 1 + power(G, 'sail')], done = G.cure >= 1; let fresh = 0, lost = 0;
    for (let k = 0; k < N; k++) {
      const p = PLACES[k]; if (G.hold[k] > 0) G.hold[k]--;
      // Страна закрывается, когда напуган мир и плохо у неё самой
      const fear = G.alarm * (0.45 + 0.55 * p.rich) * G.ready[k] + 1.2 * G.d[k], want = clamp((fear - 0.3) * 2.2, 0, 1); G.shut[k] += (want - G.shut[k]) * 0.06;
      if (G.i[k] <= 0) continue;
      const alive = 1 - G.d[k], calm = (1 - 0.4 * G.shut[k]) * (G.hold[k] > 0 ? 0.2 : 1);
      const rate = PACE * (spread + poor * (1.2 - p.rich) + warm * p.hot) * (1 - 0.75 * p.cold * (1 - cold)) * (1 - 0.5 * p.hot * (1 - hot)) * (1 - 0.5 * p.rich * (1 - drug)) * (2 - G.ready[k]) * calm;
      const got = done ? 0 : Math.min(G.s[k], rate * G.i[k] * G.s[k] / Math.max(0.02, alive)), die = Math.min(G.i[k], kill * G.i[k] * (1.15 - 0.3 * p.rich)), heal = done ? Math.min(G.i[k] - die, G.i[k] * 0.06 + 1e-6) : 0;
      G.s[k] -= got; G.i[k] += got - die - heal; G.d[k] += die; G.r[k] += heal; if (G.i[k] < 1e-9) G.i[k] = 0; if (G.s[k] < 1e-6) { G.i[k] += done ? 0 : G.s[k]; G.s[k] = 0; }
      fresh += got * p.part; lost += die * p.part;
    }
    // Поездки: больной путешественник уезжает по дороге, доедет через несколько дней
    if (!done) for (const [a, b, k, kind] of WAYS) for (let turn = 0; turn < 2; turn++) {
      const f = turn ? b : a, t = turn ? a : b; if (G.i[f] <= 0 || G.i[t] > 0 || G.s[t] < 1 || G.hold[f] > 0 || G.hold[t] > 0) continue;
      const open = (1 - G.shut[f] * (kind ? 0.9 : 0.65)) * (1 - G.shut[t] * (kind ? 0.9 : 0.65)), sick = Math.min(1, G.i[f] * PLACES[f].root * 0.6);
      if (rand2(G) < 0.018 * k * by[kind] * open * sick) G.trips.push({ from: f, to: t, kind, left: kind === 1 ? 4 : kind ? 12 : 3, all: kind === 1 ? 4 : kind ? 12 : 3 });
    }
    for (const q of G.trips) if (--q.left <= 0 && !done && !(G.hold[q.to] > 0)) seed(G, q.to);
    G.trips = G.trips.filter((q) => q.left > 0);
    count(G); const m = G.sum;
    G.dna += fresh * 75 + lost * 45 + 0.07 + 0.25 * m.places;
    // Тревога и лекарство: чем заметнее болезнь и чем больше погибших, тем быстрее ищут
    G.alarm = clamp(G.alarm + 0.05 * seen * Math.pow(m.i, 0.6) + 2.5 * lost + 0.005 * m.i + (m.d > 1e-4 ? 0.002 : 0), 0, 1);
    if (!done && m.ever > 0) { G.cure = Math.min(1, G.cure + HARD * G.human * G.alarm * m.labs / (1 + power(G, 'slow'))); }
    if (m.i <= (m.ever > 0.5 ? 1e-4 : 1e-7) && (done || !G.trips.length)) G.over = m.d > 0.97 ? 2 : 1; else if (G.day >= LAST) G.over = 1; // 2 — победил вирус
  }
  const rand2 = (G) => G.rand();
  const gain = (G) => G.sum.d + 0.15 * G.sum.ever + (G.over === 2 ? 0.3 : 0);

  // ---------- Эволюционная стратегия с Adam ----------
  const student = (w) => ({ w, m: new Float64Array(WEIGHTS), v: new Float64Array(WEIGHTS), age: 0 });
  const noises = (rand, pairs) => Array.from({ length: pairs }, () => Float32Array.from({ length: WEIGHTS }, () => gauss(rand)));
  const SIGMA = 0.08, mutant = (w, e, sign) => w.map((v, i) => v + sign * SIGMA * e[i]);
  function improve(L, eps, scores, rate) { // места вместо очков: одна небывалая удача не перевесит всё остальное
    const n = scores.length, rank = new Float64Array(n); scores.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).forEach(([, i], k) => { rank[i] = k / (n - 1) - 0.5; });
    const g = new Float64Array(WEIGHTS); eps.forEach((e, k) => { const d = rank[k * 2] - rank[k * 2 + 1]; for (let i = 0; i < WEIGHTS; i++) g[i] += d * e[i]; });
    L.age++; const c1 = 1 - 0.9 ** L.age, c2 = 1 - 0.999 ** L.age;
    for (let i = 0; i < WEIGHTS; i++) { const q = g[i] / eps.length / SIGMA - 0.002 * L.w[i]; L.m[i] += (q - L.m[i]) * 0.1; L.v[i] += (q * q - L.v[i]) * 0.001; L.w[i] += rate * L.m[i] / c1 / (Math.sqrt(L.v[i] / c2) + 1e-8); }
  }

  window.PLAGUE = { PLACES, DOTS, WAYS, TRAITS, GRID, N, T, WEIGHTS, WORLD, LAST, random, newborn, game, step, soft, cost, power, gain, student, noises, mutant, improve };
})();
