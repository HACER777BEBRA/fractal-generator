// Сборка приложения для Android: node tools/build-apk.mjs — получится dist/FractalGenerator.apk.
// Нужны JDK и Android SDK (build-tools 35.0.0 и platforms/android-35) в ANDROID_HOME или в папке пользователя Android/Sdk.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), app = join(root, 'tools', 'android'), apk = join(root, 'dist', 'FractalGenerator.apk');
const sdk = process.env.ANDROID_HOME || join(homedir(), 'Android', 'Sdk'), bt = join(sdk, 'build-tools', '35.0.0'), android = join(sdk, 'platforms', 'android-35', 'android.jar');
// Телефон ставит обновление поверх старой версии, только если подпись та же. Поэтому ключ лежит вне проекта и создаётся один раз
const key = process.env.FRACTAL_KEY || join(homedir(), 'Android', 'fractal-generator.jks'), pass = process.env.FRACTAL_KEY_PASS || 'fractal-generator';
if (!existsSync(android) || !existsSync(bt)) throw new Error(`Не найден Android SDK: ${sdk}`);

// keytool обычно не прописан в PATH, поэтому папку JDK узнаём у самой java
const jdk = /java\.home = (.+)/.exec(spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' }).stderr)?.[1].trim();
if (!jdk || !existsSync(join(jdk, 'bin', 'javac.exe')) && !existsSync(join(jdk, 'bin', 'javac'))) throw new Error('Не найден JDK');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const java = (name, ...args) => run(join(jdk, 'bin', name), args), tool = (name) => join(bt, name);

mkdirSync(dirname(apk), { recursive: true }); mkdirSync(dirname(key), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'fractal-apk-')), at = (...p) => join(tmp, ...p);
try {
  for (const f of ['index.html', 'src', 'previews']) cpSync(join(root, f), at('assets', f), { recursive: true });
  mkdirSync(at('classes'));
  java('javac', '-nowarn', '-Xlint:-options', '-encoding', 'UTF-8', '--release', '8', '-classpath', android, '-d', at('classes'), join(app, 'MainActivity.java'));
  const classes = readdirSync(at('classes'), { recursive: true }).filter((f) => f.endsWith('.class')).map((f) => at('classes', f));
  java('java', '-cp', tool('lib/d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', android, '--output', tmp, ...classes);
  run(tool('aapt2'), ['compile', '--dir', join(app, 'res'), '-o', at('res.zip')]);
  run(tool('aapt2'), ['link', '-I', android, '--manifest', join(app, 'AndroidManifest.xml'), '-o', at('raw.apk'), at('res.zip')]);
  // Страницу кладёт jar, а не aapt2: тот под Windows пишет пути с обратной чертой, и Android не находит ни одного скрипта
  java('jar', 'ufM', at('raw.apk'), '-C', tmp, 'classes.dex', '-C', tmp, 'assets');
  const packed = readFileSync(at('raw.apk')).toString('latin1'), lost = readdirSync(at('assets'), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile()).map((f) => relative(tmp, join(f.parentPath, f.name)).replaceAll('\\', '/')).filter((f) => !packed.includes(f));
  if (lost.length) throw new Error(`В приложение не попали файлы: ${lost.join(', ')}`);
  run(tool('zipalign'), ['-f', '4', at('raw.apk'), at('aligned.apk')]);
  if (!existsSync(key)) java('keytool', '-genkeypair', '-keystore', key, '-storepass', pass, '-keypass', pass, '-alias', 'app', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Fractal Generator');
  java('java', '-jar', tool('lib/apksigner.jar'), 'sign', '--ks', key, '--ks-pass', `pass:${pass}`, '--v4-signing-enabled', 'false', '--out', apk, at('aligned.apk'));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`${apk}: ${(statSync(apk).size / 1048576).toLocaleString('ru', { maximumFractionDigits: 1 })} МБ`);
