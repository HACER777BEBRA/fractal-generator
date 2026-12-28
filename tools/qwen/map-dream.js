// Сон модели. Остаточная сеть из 40 слоёв по 8 нейронов превращает место точки в цвет, как в «Снах нейросети»
// из fractal-generator, но веса не случайные: слой N рисующей сети задан состоянием слоя N в Qwen4.
// Шум: каждая точка смотрит не в своё место, а в случайное рядом. Разброс равен неуверенности модели.
const Dream = (() => {
  'use strict';
  const el = (id) => document.getElementById(id), LAYERS = 40, PER = 72, SIZE = LAYERS * PER;
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const NOTES = {
    all: 'Картинка складывается из всех слов ответа. Шум показывает, насколько последнее слово ещё меняет общую мысль: пока она не устоялась, точки разбросаны.',
    one: 'Одно слово проходит через 40 слоёв, и каждый дорисовывает своё. Шум показывает неуверенность слоя: чем яснее модели, что сказать, тем точнее точки встают на места.',
  };
  const VS = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2)*2. - 1., 0, 1); }`;
  const FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uW; uniform vec2 uRes; uniform float uDepth, uNoise, uSeed; uniform int uAA; out vec4 outColor;
vec4 w(int l, int i){ return texelFetch(uW, ivec2(i, l), 0); }
vec3 hash(vec3 p){ p = fract(p*vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx)*p.zyx); }
vec4 wake(vec4 x){ return vec4(sin(x.xy*1.3), tanh(x.zw)); }
vec3 tone(float h, float light, float sat){ return light*mix(vec3(1), clamp(abs(mod(h*6. + vec3(0, 4, 2), 6.) - 3.) - 1., 0., 1.), sat); }
vec3 dream(vec2 u){
  float r = length(u);
  vec4 x = vec4(u*2., r*2.2 - 1.2, sin(u.x*3. + u.y*1.8)), y = vec4(cos(u.y*3.4), sin(u.x*2.1 - u.y*3.), u.x*u.y*2., .6);
  float relief = 0.;
  for (int l = 0; l < ${LAYERS}; l++) {
    float now = clamp(uDepth - float(l), 0., 1.); if (now <= 0.) break;
    vec4 dx = wake((w(l,0)*x.x + w(l,1)*x.y + w(l,2)*x.z + w(l,3)*x.w + w(l,4)*y.x + w(l,5)*y.y + w(l,6)*y.z + w(l,7)*y.w)*.42 + w(l,16)*.6);
    vec4 dy = wake((w(l,8)*x.x + w(l,9)*x.y + w(l,10)*x.z + w(l,11)*x.w + w(l,12)*y.x + w(l,13)*y.y + w(l,14)*y.z + w(l,15)*y.w)*.42 + w(l,17)*.6);
    x += .26*now*dx; y += .26*now*dy; relief += now*(dx.z*dy.w);
  }
  // Два главных цвета тоже берутся из мысли: из сдвигов последнего слоя
  vec4 k = w(${LAYERS - 1}, 16); float a = fract(.5 + .16*k.x + .11*k.y), b = fract(a + .22 + .1*k.z);
  float m = .5 + .5*sin(x.x*1.7 + y.y*.9), lit = .5 + .5*sin(x.z*1.5 + y.w*1.2 + .2*relief), edge = pow(.5 + .5*sin(x.w*2.6 + y.x*1.8), 10.);
  vec3 c = mix(tone(a, 1., .72), tone(b, 1., .66), smoothstep(.15, .85, m))*(.07 + .85*lit*lit);
  return c + mix(tone(b, 1., .35), vec3(1, .97, .92), .5)*edge*(.12 + .5*lit);
}
void main(){
  vec3 c = vec3(0); int n = uAA*uAA;
  for (int i = 0; i < n; i++) {
    vec2 p = gl_FragCoord.xy + (uAA == 1 ? vec2(0) : (vec2(i % uAA, i / uAA) + .5)/float(uAA) - .5);
    vec3 h = hash(vec3(floor(gl_FragCoord.xy), uSeed + float(i)*17.)); float a = 6.2831853*h.x;
    vec2 off = vec2(cos(a), sin(a))*sqrt(-2.*log(1. - h.y*.9999))*uNoise;
    c += dream((p - .5*uRes)/uRes.y*2. + off)*(1. + min(uNoise, .5)*(h.z - .5));
  }
  c /= float(n); outColor = vec4(pow(c/(1. + .25*c), vec3(.8)), 1);
}`;
  let gl = null, prog, loc = {}, tex, frames = [], anim = null, raf = 0, shown = null, bad = '';

  function init() {
    if (gl || bad) return !bad;
    gl = el('dream').getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) { bad = 'Браузер не поддерживает WebGL2, поэтому картинки не будет.'; el('cap').textContent = bad; return false; }
    prog = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) bad = gl.getShaderInfoLog(h); gl.attachShader(prog, h); }
    gl.linkProgram(prog);
    if (bad || !gl.getProgramParameter(prog, gl.LINK_STATUS)) { bad = 'Ошибка шейдера: ' + (bad || gl.getProgramInfoLog(prog)); el('cap').textContent = bad; return false; }
    gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray());
    for (const n of ['uRes', 'uDepth', 'uNoise', 'uSeed', 'uAA']) loc[n] = gl.getUniformLocation(prog, n);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    return true;
  }
  function draw(weights, depth, noise, seed, aa) {
    if (!init()) return;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PER / 4, LAYERS, 0, gl.RGBA, gl.FLOAT, weights);
    const c = el('dream'); gl.viewport(0, 0, c.width, c.height); gl.uniform2f(loc.uRes, c.width, c.height);
    gl.uniform1f(loc.uDepth, depth); gl.uniform1f(loc.uNoise, noise); gl.uniform1f(loc.uSeed, seed % 97); gl.uniform1i(loc.uAA, aa ? 3 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    shown = { depth, noise }; el('dpng').disabled = false;
  }
  const unit = (v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s / v.length) || 1; return v.map((x) => x / s); };
  const percent = (x) => Math.round(Math.min(1, x) * 100) + '%';

  function add(o) {
    const own = Float32Array.from(Int8Array.from(atob(o.w), (c) => c.charCodeAt(0)), (x) => x / 32), last = frames.at(-1);
    const sum = own.slice(); if (last) for (let i = 0; i < SIZE; i++) sum[i] += last.sum[i];
    const mean = unit(sum); let change = 1;
    // Насколько слово повернуло общую мысль: 0 — ничего не изменило, 1 — всё заново
    if (last) { let d = 0; for (let i = 0; i < SIZE; i++) d += (mean[i] - last.mean[i]) ** 2; change = Math.min(1, Math.sqrt(d / SIZE / 2)); }
    frames.push({ own, sum, mean, change, layers: o.layers, text: o.text }); el('replay').disabled = false;
    if (el('dmode').value === 'all' && !anim) start(frames.length - 1);
  }
  function start(from = 0) {
    const mode = el('dmode').value; el('dnote').textContent = NOTES[mode];
    if (!frames.length) return;
    cancelAnimationFrame(raf); anim = { mode, k: Math.max(0, from), token: Math.max(0, sel), t0: performance.now(), at: mode === 'all' && from > 0 ? frames[from - 1] : null };
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    const a = anim; if (!a) return;
    (a.mode === 'all' ? answer : word)(a, now);
    if (anim) raf = requestAnimationFrame(tick);
  }
  // Весь ответ: от слова к слову картинка плавно перетекает, шум убывает
  function answer(a, now) {
    const f = frames[a.k], lag = frames.length - a.k, time = calm.matches ? 1 : Math.max(220, 620 - lag * 40), x = Math.max(0, Math.min(1, (now - a.t0) / time)), s = x * x * (3 - 2 * x);
    const w = a.at ? f.mean.map((v, i) => a.at.mean[i] + (v - a.at.mean[i]) * s) : f.mean, from = a.at ? a.at.change : 1.5, noise = from + (f.change - from) * s;
    if (!calm.matches || x === 1) draw(w, LAYERS, noise * noise * .9, 1, false);
    el('cap').textContent = `Слово ${a.k + 1} из ${frames.length}: «${show(f.text)}». Общая мысль сдвинулась на ${percent(f.change)}`;
    if (x < 1) return;
    if (a.k + 1 < frames.length) { a.at = f; a.k++; a.t0 = now; return; }
    draw(f.mean, LAYERS, f.change ** 2 * .9, 1, true); anim = null;
  }
  // Одно слово: идём по слоям снизу вверх
  function word(a, now) {
    const f = frames[Math.min(a.token, frames.length - 1)], w = unit(f.own), d = calm.matches ? LAYERS : Math.min(LAYERS, 1 + Math.max(0, now - a.t0) / 150), i = Math.min(LAYERS - 1, Math.floor(d) - 1), next = Math.min(LAYERS - 1, i + 1);
    const unc = f.layers[i].unc + (f.layers[next].unc - f.layers[i].unc) * (d - Math.floor(d)), done = d >= LAYERS;
    draw(w, d, unc * unc * .9, a.token + 2, done);
    el('cap').textContent = `Слой ${i + 1} из ${LAYERS}: модель думает «${show(f.layers[i].top[0][0])}», неуверенность ${percent(unc)}. В ответе здесь «${show(f.text)}»`;
    if (done) anim = null;
  }
  function reset() { cancelAnimationFrame(raf); anim = null; frames = []; el('replay').disabled = true; el('dnote').textContent = NOTES.all; el('cap').textContent = ''; }
  function wire() {
    el('dnote').textContent = NOTES.all;
    el('dmode').onchange = () => start(); el('replay').onclick = () => start();
    el('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : el('dwrap').requestFullscreen();
    el('dpng').onclick = () => el('dream').toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'qwen4-dream.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  }
  addEventListener('DOMContentLoaded', wire);
  return { add, start, reset, state: () => ({ shown, bad, busy: !!anim, changes: frames.map((f) => +f.change.toFixed(2)) }) };
})();
