// Сборка одного файла для Windows: node tools/build-exe.mjs — получится dist/FractalGenerator.exe.
// Компилятор C# уже есть в Windows (.NET Framework 4), скачивать ничего не нужно.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), exe = join(root, 'dist', 'FractalGenerator.exe');
const net = join(process.env.WINDIR || 'C:/Windows', 'Microsoft.NET');
const csc = ['Framework64', 'Framework'].map((d) => join(net, d, 'v4.0.30319', 'csc.exe')).find(existsSync);
if (!csc) throw new Error('Не найден csc.exe из .NET Framework 4');

const files = ['index.html', ...['src', 'previews'].flatMap((d) => readdirSync(join(root, d)).map((f) => `${d}/${f}`))];
mkdirSync(dirname(exe), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'fractal-exe-')), list = join(tmp, 'args.rsp');
try {
  // Файлов больше сотни: в командную строку они не поместятся, поэтому список идёт отдельным файлом
  writeFileSync(list, '\ufeff' + [
    '/target:winexe', '/optimize+', '/codepage:65001', '/r:System.dll', '/r:System.Windows.Forms.dll',
    `/win32icon:"${join(root, 'tools', 'app.ico')}"`, `/out:"${exe}"`,
    ...files.map((f) => `/resource:"${join(root, f)}","${f}"`),
    `"${join(root, 'tools', 'launcher.cs')}"`,
  ].join('\r\n'));
  execFileSync(csc, ['/nologo', '/noconfig', '/utf8output', `@${list}`], { stdio: 'inherit' });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`${exe}: ${(statSync(exe).size / 1048576).toLocaleString('ru', { maximumFractionDigits: 1 })} МБ, файлов внутри: ${files.length}`);
