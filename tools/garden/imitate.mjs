// Начальное обучение: сеть подражает игроку по правилам (rules.mjs). node tools/garden/imitate.mjs — пишет tools/garden/work/start.json
// С нуля эволюция застревает: растения не сажают росянок, роботы ставят одних жестянок. После подражания сеть умеет развивать экономику
// и знает всех бойцов, а дальше train.mjs учит её в партиях. Здесь обычное обратное распространение ошибки, потому что верный ответ известен.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';
import { rules } from './rules.mjs';

const file = (p) => new URL(p, import.meta.url);
globalThis.window = globalThis; vm.runInThisContext(readFileSync(file('../../src/garden-game.js'), 'utf8'));
const H = window.GARDEN, { ROWS, LANE, ALL, ENC, HID, MANY } = H, IN = LANE + ALL, DEEP = ENC * IN, WIDE = 3 * ENC + 2 * LANE + ALL, HEADS = DEEP + HID * WIDE, WAIT = HEADS + 2 * MANY * (HID + 1), teacher = rules(H);

// Партии, в которых учитель подсказывает лучший ход. Играет он сам или уже сама сеть: так она узнаёт, что делать после своих ошибок
function collect(minds, games, seed) {
  const out = [[], []];
  for (let i = 0; i < games; i++) {
    let done = false; const ask = (side) => (G, s, can) => {
      const open = new Uint8Array(MANY * ROWS); for (let o = 0; o < MANY; o++) for (let r = 0; r < ROWS; r++) open[r * MANY + o] = can(o, r) ? 1 : 0;
      const p = teacher(G, s, can); out[side].push({ eye: Float64Array.from(G.eye), all: Float64Array.from(G.all), open, pick: p ? p.row * MANY + p.kind : -1, fore: p ? p.fore : 0 });
      return minds && i % 4 ? H.think(minds[side], can, G.mood[side]) : p;
    };
    const G = H.match({ rand: H.random(seed + i), brains: [ask(0), ask(1)], after: () => { done = true; } }); while (!done) G.step();
  }
  return out;
}

const code = new Float64Array(ROWS * ENC), inner = new Float64Array(ROWS * HID), x = new Float64Array(ROWS * WIDE), dCode = new Float64Array(ROWS * ENC), dInner = new Float64Array(ROWS * HID), score = new Float64Array(ROWS * MANY + 1);
// Добавляет к grad уклон ошибки на одном примере, возвращает 1, если ход угадан
function learn(w, s, grad) {
  for (let r = 0; r < ROWS; r++) for (let e = 0; e < ENC; e++) { let v = 0; for (let i = 0; i < LANE; i++) v += w[e * IN + i] * s.eye[r * LANE + i]; for (let i = 0; i < ALL; i++) v += w[e * IN + LANE + i] * s.all[i]; code[r * ENC + e] = Math.tanh(v); }
  for (let r = 0; r < ROWS; r++) {
    const at = r * WIDE, up = r > 0, down = r < ROWS - 1;
    for (let e = 0; e < ENC; e++) { let m = 0; for (let q = 0; q < ROWS; q++) m += code[q * ENC + e] / ROWS; x[at + e] = code[r * ENC + e]; x[at + ENC + e] = (up ? code[(r - 1) * ENC + e] : 0) + (down ? code[(r + 1) * ENC + e] : 0); x[at + 2 * ENC + e] = m; }
    for (let i = 0; i < LANE; i++) { x[at + 3 * ENC + i] = s.eye[r * LANE + i]; x[at + 3 * ENC + LANE + i] = (up ? s.eye[(r - 1) * LANE + i] : 0) + (down ? s.eye[(r + 1) * LANE + i] : 0); }
    for (let i = 0; i < ALL; i++) x[at + 3 * ENC + 2 * LANE + i] = s.all[i];
    for (let h = 0; h < HID; h++) { let v = 0; for (let i = 0; i < WIDE; i++) v += w[DEEP + h * WIDE + i] * x[at + i]; inner[r * HID + h] = Math.tanh(v); }
  }
  const last = ROWS * MANY; let top = -1e9, best = -1, sum = 0; score[last] = w[WAIT + HID]; for (let r = 0; r < ROWS; r++) for (let h = 0; h < HID; h++) score[last] += w[WAIT + h] * inner[r * HID + h] / ROWS;
  for (let r = 0; r < ROWS; r++) for (let o = 0; o < MANY; o++) { const k = HEADS + o * (HID + 1); let v = w[k + HID]; for (let h = 0; h < HID; h++) v += w[k + h] * inner[r * HID + h]; score[r * MANY + o] = s.open[r * MANY + o] ? v : -1e9; }
  for (let i = 0; i <= last; i++) if (score[i] > top) { top = score[i]; best = i; } for (let i = 0; i <= last; i++) sum += score[i] = Math.exp(score[i] - top);
  const want = s.pick < 0 ? last : s.pick; dInner.fill(0); dCode.fill(0);
  for (let i = 0; i <= last; i++) {
    const d = score[i] / sum - (i === want ? 1 : 0); if (!d) continue;
    if (i === last) { for (let r = 0; r < ROWS; r++) for (let h = 0; h < HID; h++) { grad[WAIT + h] += d * inner[r * HID + h] / ROWS; dInner[r * HID + h] += d * w[WAIT + h] / ROWS; } grad[WAIT + HID] += d; continue; }
    const r = Math.floor(i / MANY), k = HEADS + (i % MANY) * (HID + 1); for (let h = 0; h < HID; h++) { grad[k + h] += d * inner[r * HID + h]; dInner[r * HID + h] += d * w[k + h]; } grad[k + HID] += d;
  }
  if (s.pick >= 0) { // как близко к границе
    const r = Math.floor(s.pick / MANY), k = HEADS + (s.pick % MANY + MANY) * (HID + 1); let f = w[k + HID]; for (let h = 0; h < HID; h++) f += w[k + h] * inner[r * HID + h];
    const p = 1 / (1 + Math.exp(-2 * f)), d = (p - s.fore) * p * (1 - p) * 4; for (let h = 0; h < HID; h++) { grad[k + h] += d * inner[r * HID + h]; dInner[r * HID + h] += d * w[k + h]; } grad[k + HID] += d;
  }
  for (let r = 0; r < ROWS; r++) for (let h = 0; h < HID; h++) {
    const d = dInner[r * HID + h] * (1 - inner[r * HID + h] ** 2), k = DEEP + h * WIDE; if (!d) continue; for (let i = 0; i < WIDE; i++) grad[k + i] += d * x[r * WIDE + i];
    for (let e = 0; e < ENC; e++) { dCode[r * ENC + e] += d * w[k + e]; if (r) dCode[(r - 1) * ENC + e] += d * w[k + ENC + e]; if (r < ROWS - 1) dCode[(r + 1) * ENC + e] += d * w[k + ENC + e]; for (let q = 0; q < ROWS; q++) dCode[q * ENC + e] += d * w[k + 2 * ENC + e] / ROWS; }
  }
  for (let r = 0; r < ROWS; r++) for (let e = 0; e < ENC; e++) { const d = dCode[r * ENC + e] * (1 - code[r * ENC + e] ** 2), k = e * IN; for (let i = 0; i < LANE; i++) grad[k + i] += d * s.eye[r * LANE + i]; for (let i = 0; i < ALL; i++) grad[k + LANE + i] += d * s.all[i]; }
  return best === want ? 1 : 0;
}

const rand = H.random(7), minds = [0, 1].map(() => H.newborn(rand)), M = minds.map(() => new Float64Array(H.SIZE)), V = minds.map(() => new Float64Array(H.SIZE)), grad = new Float64Array(H.SIZE), data = [[], []], age = [0, 0], shots = [];
const score60 = () => { let w = 0; const made = {}; for (let i = 0; i < 60; i++) { let e = null; const seen = new Set(), G = H.match({ rand: H.random(500 + i), brains: minds, after: (g) => { e = g.over; } }); while (!e) { G.step(); for (const u of G.units) if (!seen.has(u.id)) { seen.add(u.id); made[u.k.id] = (made[u.k.id] || 0) + 1 / 60; } } w += e.win ? 0 : 1 / 60; } return `растения ${(w * 100).toFixed(0)} % ${Object.entries(made).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' ')}`; };
for (let round = 0; round < 4; round++) {
  const fresh = collect(round ? minds : null, 60, 3000 + round * 100); fresh.forEach((d, side) => data[side].push(...d)); const hits = [0, 0], steps = 1500, size = 32;
  for (const side of [0, 1]) for (let n = 0; n < steps; n++) {
    grad.fill(0); let hit = 0; for (let b = 0; b < size; b++) hit += learn(minds[side], data[side][Math.floor(rand() * data[side].length)], grad); if (n >= steps - 300) hits[side] += hit / size / 300; age[side]++;
    const w = minds[side], m = M[side], v = V[side], c1 = 1 - 0.9 ** age[side], c2 = 1 - 0.999 ** age[side], rate = 0.003 * (1 - 0.2 * round); for (let i = 0; i < H.SIZE; i++) { const g = grad[i] / size + 1e-5 * w[i]; m[i] = 0.9 * m[i] + 0.1 * g; v[i] = 0.999 * v[i] + 0.001 * g * g; w[i] -= rate * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8); }
  }
  shots.push({ g: round, w: minds.map((w) => [...w]) }); console.log(round, 'угадано ходов', hits.map((h) => `${(h * 100).toFixed(0)} %`).join(' и '), '| между собой:', score60());
}
mkdirSync(file('work/'), { recursive: true }); writeFileSync(file('work/start.json'), JSON.stringify({ w: shots.at(-1).w, shots }));
