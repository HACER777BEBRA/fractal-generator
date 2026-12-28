// Сверяет Читателя в браузере с тем, что получилось при обучении: node tools/dream/check-reader.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const at = (p) => new URL(p, import.meta.url), text = (p) => readFileSync(at(p), 'utf8');
const page = { atob, performance, setInterval() {}, document: {}, KIT: { push() {}, HEAD: '', FRAG: '' } };
page.window = page; vm.createContext(page);
for (const f of ['dream-paint-data', 'scenes-dream-paint', 'dream-reader-data', 'scenes-dream-reader']) vm.runInContext(text(`../../src/${f}.js`), page);
const want = JSON.parse(text('work/reader/check.json'));
let worst = 0;
for (const { text: t, p } of want) { const got = page.DREAM_READER.read(t).dreams; const d = Math.max(...p.map((v, i) => Math.abs(v - got[i]))); if (d > worst) { worst = d; console.log(t, d.toFixed(4)); } }
console.log(`${want.length} сообщений, наибольшее расхождение ${(worst * 100).toFixed(2)} %`);
const name = Object.fromEntries(page.DREAM_PAINTINGS.map(({ key, name }) => [key, name])), keys = page.READER.shape.dreams;
for (const t of process.argv.slice(2)) {
  const { dreams, move } = page.DREAM_READER.read(t);
  console.log(`${t.padEnd(36)} ${dreams.map((p, i) => [p, name[keys[i]]]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([p, n]) => `${n} ${Math.round(p * 100)}`).join(' | ')} — движение ${move.toFixed(1)}`);
}
