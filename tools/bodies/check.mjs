// Замыкаются ли танцы и какие из них переживают толчок: node tools/bodies/check.mjs [сила толчка] [сколько времени лететь]
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../src/bodies-sim.js', import.meta.url), 'utf8'));
const B = window.BODIES, [push = '0.01', long = '30'] = process.argv.slice(2), COUNT = 1500;
for (const { name, at } of B.DANCES) {
  let t = performance.now(); const path = B.lap(at, COUNT), made = performance.now() - t, end = Float64Array.from(path.subarray((COUNT - 1) * 12)); B.fly(end, 0, at[2] / COUNT, 0.02, 4000);
  const miss = Math.hypot(...B.start(at).map((v, i) => v - end[i])), main = new Float64Array(12), far = Math.max(...path.filter((_, i) => i % 12 < 6).map(Math.abs)), C = B.cloud(path.subarray(0, 12), +push, B.random(1)), line = [];
  t = performance.now(); let worst = 0; const steps = Math.round(+long / 0.025);
  for (let i = 1; i <= steps; i++) { const q = performance.now(); C.fly(0.025); worst = Math.max(worst, performance.now() - q); if (i % Math.round(steps / 6) === 0) line.push(`${(C.astray(B.pose(path, COUNT, i * 0.025 / at[2], main)) * 100).toFixed(0)} %`); }
  console.log(`${name}: не сошлось на ${miss.toExponential(1)}, круг посчитан за ${made.toFixed(0)} мс, размах ${far.toFixed(2)}; ушло миров ${line.join(', ')}; облако ${((performance.now() - t) / steps).toFixed(2)} мс, худшее ${worst.toFixed(1)}`);
}
