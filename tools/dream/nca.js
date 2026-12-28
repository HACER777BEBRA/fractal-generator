// Сновидец: нейронный клеточный автомат на WebGL2. Нужен тесту скорости и просмотру обученных весов.
// Веса приходят уже смешанными и подстроенными под сообщение, поэтому видеокарта считает только одно правило.
(function () {
  'use strict';
  const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
  const list = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');

  // Веса первого слоя не влезают в один блок: гарантировано только 16 КБ, поэтому делим его пополам
  const stepShader = (T, H) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${list(T, (i) => `uniform sampler2D uS${i}; layout(location = ${i}) out vec4 o${i};`)}
layout(std140) uniform A { mat4 a[${H / 2 * T * 4}]; };
layout(std140) uniform B { mat4 b[${H / 2 * T * 4}]; };
layout(std140) uniform C { mat4 c[${H * T}]; vec4 bias[${H}]; };
uniform ivec2 uSize; uniform uint uSeed; uniform vec4 uWave[5]; // kx, ky, сдвиг, сила
const float TAU = 6.2831853;
uint hash(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v.z; }
void sense(sampler2D s, ivec2 p, out vec4 me, out vec4 gx, out vec4 gy, out vec4 lap) {
  ivec2 l = (p - 1 + uSize) % uSize, r = (p + 1) % uSize;
  vec4 q = texelFetch(s, l, 0), w = texelFetch(s, ivec2(p.x, l.y), 0), e = texelFetch(s, ivec2(r.x, l.y), 0),
    a0 = texelFetch(s, ivec2(l.x, p.y), 0), d = texelFetch(s, ivec2(r.x, p.y), 0),
    z = texelFetch(s, ivec2(l.x, r.y), 0), x = texelFetch(s, ivec2(p.x, r.y), 0), v = texelFetch(s, r, 0);
  me = texelFetch(s, p, 0);
  gx = (e + 2. * d + v - q - 2. * a0 - z) / 8.;
  gy = (z + 2. * x + v - q - 2. * w - e) / 8.;
  lap = (q + e + z + v + 2. * (w + a0 + d + x) - 12. * me) / 8.;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 f[${T * 4}], y[${T}];
  // Плавное поле углов: от него полосы закручиваются в вихри (swirl в train.py)
  vec2 at = gl_FragCoord.xy / vec2(uSize); float turn = 0.; for (int i = 0; i < 5; i++) turn += uWave[i].w * sin(TAU * dot(uWave[i].xy, at) + uWave[i].z);
  float ct = cos(turn), st = sin(turn);
${list(T, (i) => `  sense(uS${i}, p, f[${i}], f[${T + i}], f[${2 * T + i}], f[${3 * T + i}]); y[${i}] = vec4(0);
  { vec4 q = f[${T + i}]; f[${T + i}] = ct * q + st * f[${2 * T + i}]; f[${2 * T + i}] = ct * f[${2 * T + i}] - st * q; }`)}
  if ((hash(uvec3(p, uSeed)) >> 16 & 1u) == 1u) for (int h = 0; h < ${H}; h++) {
    vec4 v = bias[h];
    if (h < ${H / 2}) for (int i = 0; i < ${T * 4}; i++) v += a[h * ${T * 4} + i] * f[i];
    else for (int i = 0; i < ${T * 4}; i++) v += b[(h - ${H / 2}) * ${T * 4} + i] * f[i];
    v = max(v, 0.);
    for (int i = 0; i < ${T}; i++) y[i] += c[h * ${T} + i] * v;
  }
${list(T, (i) => `  o${i} = clamp(f[${i}] + y[${i}], -4., 4.);`)}
}`;
  const SHOW = `#version 300 es
precision highp float; uniform sampler2D uS; uniform vec2 uScreen, uView; out vec4 o;
void main() { o = vec4(clamp(texture(uS, vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y) / uScreen * uView).rgb + .5, 0., 1.), 1); }`;

  // Направление мазка в каждой клетке: первая половина Artist.forward в artist.py
  const flowShader = (T) => `#version 300 es
precision highp float; precision highp sampler2D;
${list(T, (i) => `uniform sampler2D uS${i};`)}
uniform ivec2 uSize; uniform vec4 uFlow[${T * 2}]; out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), l = (p - 1 + uSize) % uSize, r = (p + 1) % uSize; vec2 way = vec2(0); vec4 a, b, c, d, gx, gy;
${list(T, (i) => `  a = texelFetch(uS${i}, l, 0); b = texelFetch(uS${i}, ivec2(r.x, l.y), 0); c = texelFetch(uS${i}, ivec2(l.x, r.y), 0); d = texelFetch(uS${i}, r, 0);
  gx = b + d - a - c + 2. * (texelFetch(uS${i}, ivec2(r.x, p.y), 0) - texelFetch(uS${i}, ivec2(l.x, p.y), 0));
  gy = c + d - a - b + 2. * (texelFetch(uS${i}, ivec2(p.x, r.y), 0) - texelFetch(uS${i}, ivec2(p.x, l.y), 0));
  way += vec2(dot(uFlow[${T + i}], gx) - dot(uFlow[${i}], gy), dot(uFlow[${T + i}], gy) + dot(uFlow[${i}], gx));`)}
  o = vec4(way, 0, 1);
}`;

  // Художник: каждую точку экрана рисует маленькая сеть по состоянию клетки, зерну холста и волокнам мазков
  const paintShader = (T, W) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${list(T, (i) => `uniform sampler2D uS${i};`)}
uniform sampler2D uWay, uNoise;
layout(std140) uniform P { mat4 a[${W * (T + 2)}]; mat4 b[${W * W}]; mat4 c[${W}]; vec4 ea[${W}]; vec4 eb[${W}]; vec4 ec; };
uniform vec2 uScreen, uView; out vec4 o;
vec4 noise(vec2 p) { return textureLod(uNoise, (p + .5) / 256., 0.) * 2. - 1.; }
vec2 turned(vec2 p, vec2 w) { return vec2(dot(p, w), p.y * w.x - p.x * w.y); }
// Кубический B-сплайн четырьмя обычными чтениями
vec4 lo, hi; float ky, kx;
void prepare(vec2 uv, vec2 size) {
  vec2 q = uv * size - .5, f = fract(q), b = floor(q) + .5, n = 1. - f;
  vec2 w0 = n * n * n / 6., w1 = 2. / 3. - f * f + f * f * f * .5, w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, c = w2 + w3;
  vec2 l = (b - 1. + w1 / a) / size, h = (b + 1. + w3 / c) / size; lo = vec4(l, h.x, l.y); hi = vec4(l.x, h.y, h); kx = c.x; ky = c.y;
}
vec4 soft(sampler2D s) { return mix(mix(textureLod(s, lo.xy, 0.), textureLod(s, lo.zw, 0.), kx), mix(textureLod(s, hi.xy, 0.), textureLod(s, hi.zw, 0.), kx), ky); }
// Точку накрывают четыре мазка, внутри каждого волокна прямые (fibres в artist.py)
vec4 strokes(vec2 g, vec2 size) {
  vec4 sum = vec4(0); float power = 0.; vec2 j = floor(g / 15.);
  for (int k = 0; k < 4; k++) {
    vec2 n = j + vec2(k & 1, k >> 1), d = g - n * 15., t = 1. - abs(d) / 15.; t = t * t * (3. - 2. * t); float w = t.x * t.y;
    vec2 way = textureLod(uWay, n * 15. / (size * 5.), 0.).xy; way /= sqrt(dot(way, way) + 1e-6);
    vec4 luck = texelFetch(uNoise, ivec2(n) & 255, 0); vec2 q = turned(d, way), s = luck.xy * 255.;
    sum += w * vec4(noise(q / vec2(14, 2) + s).r, noise(q / vec2(28, 4) + s).g, noise(q / vec2(8, 1.3) + s).b, luck.z * 2. - 1.); power += w * w;
  }
  return sum / sqrt(power);
}
void main() {
  vec2 uv = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y) / uScreen * uView, size = vec2(textureSize(uS0, 0)), g = uv * size * 5.;
  prepare(uv, size);
  vec4 f[${T + 2}], y[${W}], z = ec;
${list(T, (i) => `  f[${i}] = soft(uS${i});`)}
  f[${T}] = vec4(noise(g / 1.5).r, noise(g / 4. + 71.).g, noise(g / 9. + 143.).b, noise(turned(g, vec2(.939373, .342898)) / 2.5 + 37.).a);
  f[${T + 1}] = strokes(g, size);
  for (int h = 0; h < ${W}; h++) { vec4 v = ea[h]; for (int i = 0; i < ${T + 2}; i++) v += a[h * ${T + 2} + i] * f[i]; y[h] = max(v, 0.); }
  for (int h = 0; h < ${W}; h++) { vec4 v = eb[h]; for (int i = 0; i < ${W}; i++) v += b[h * ${W} + i] * y[i]; z += c[h] * max(v, 0.); }
  o = vec4(clamp(f[0].rgb + .5 + z.rgb, 0., 1.), 1);
}`;

  function createNCA(gl, { channels, hidden, width, height, wide }) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Браузер не умеет рисовать в дробные текстуры');
    const T = channels / 4, H = hidden / 4;
    function program(fs) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'Шейдер не собрался');
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Программа не собралась');
      return p;
    }
    const step = program(stepShader(T, H)), show = program(wide ? paintShader(T, wide / 4) : SHOW), vao = gl.createVertexArray();
    const make = () => {
      const tex = Array.from({ length: T }, () => {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height);
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
        return t;
      });
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return { tex, fb };
    };
    let now = make(), next = make(), seed = 1;
    const ubo = ['A', 'B', 'C'].map((name, i) => { gl.uniformBlockBinding(step, gl.getUniformBlockIndex(step, name), i); return gl.createBuffer(); });
    gl.useProgram(step); for (let i = 0; i < T; i++) gl.uniform1i(gl.getUniformLocation(step, 'uS' + i), i);
    gl.uniform2i(gl.getUniformLocation(step, 'uSize'), width, height);
    const uSeed = gl.getUniformLocation(step, 'uSeed'), uScreen = gl.getUniformLocation(show, 'uScreen'), uView = gl.getUniformLocation(show, 'uView');

    let flow, way, uFlow;
    if (wide) {
      flow = program(flowShader(T)); uFlow = gl.getUniformLocation(flow, 'uFlow'); gl.useProgram(flow); gl.uniform2i(gl.getUniformLocation(flow, 'uSize'), width, height);
      for (const p of [flow, show]) { gl.useProgram(p); for (let i = 0; i < T; i++) gl.uniform1i(gl.getUniformLocation(p, 'uS' + i), i); }
      gl.uniform1i(gl.getUniformLocation(show, 'uWay'), T); gl.uniform1i(gl.getUniformLocation(show, 'uNoise'), T + 1);
      gl.uniformBlockBinding(show, gl.getUniformBlockIndex(show, 'P'), 3);
      const image = (format, w, h, type, data) => {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, type, data);
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); return t;
      };
      way = { tex: image(gl.RGBA16F, width, height), fb: gl.createFramebuffer(), noise: image(gl.RGBA8, 256, 256, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 1 << 18 }, () => Math.random() * 256)) };
      gl.bindFramebuffer(gl.FRAMEBUFFER, way.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, way.tex, 0);
    }
    const uWave = gl.getUniformLocation(step, 'uWave');
    const paint = gl.createBuffer();

    return {
      // Веса Художника построчно, как в PyTorch: d1 wide × (channels + 8), d2 wide × wide, d3 3 × wide, along 2 × channels
      loadArtist(d1, e1, d2, e2, d3, e3, along) {
        gl.useProgram(flow); gl.uniform4fv(uFlow, along);
        const W = wide / 4, n = channels + 8, I = n / 4, all = new Float32Array(W * I * 16 + W * W * 16 + W * 16 + wide * 2 + 4);
        const put = (at, m, rows, cols, stride) => { for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) all[at + ((r >> 2) * stride + (c >> 2)) * 16 + (c & 3) * 4 + (r & 3)] = m[r * cols + c]; };
        let at = 0; put(at, d1, wide, n, I); at += W * I * 16; put(at, d2, wide, wide, W); at += W * W * 16; put(at, d3, 3, wide, W); at += W * 16;
        all.set(e1, at); all.set(e2, at + wide); all.set(e3, at + wide * 2);
        gl.bindBuffer(gl.UNIFORM_BUFFER, paint); gl.bufferData(gl.UNIFORM_BUFFER, all, gl.DYNAMIC_DRAW);
      },
      // w1: hidden × (4·channels), b1: hidden, w2: channels × hidden — построчно, как в PyTorch
      load(w1, b1, w2) {
        const inputs = channels * 4, first = new Float32Array(hidden * inputs), last = new Float32Array(channels * hidden + hidden);
        for (let h = 0; h < hidden; h++) for (let i = 0; i < inputs; i++) first[((h >> 2) * T * 4 + (i >> 2)) * 16 + (i & 3) * 4 + (h & 3)] = w1[h * inputs + i];
        for (let c = 0; c < channels; c++) for (let h = 0; h < hidden; h++) last[((h >> 2) * T + (c >> 2)) * 16 + (h & 3) * 4 + (c & 3)] = w2[c * hidden + h];
        last.set(b1, channels * hidden);
        [first.subarray(0, first.length / 2), first.subarray(first.length / 2), last].forEach((data, i) => { gl.bindBuffer(gl.UNIFORM_BUFFER, ubo[i]); gl.bufferData(gl.UNIFORM_BUFFER, data, gl.DYNAMIC_DRAW); });
      },
      // Пять волн поля углов: [kx, ky, сдвиг, сила] подряд
      swirl(waves) { gl.useProgram(step); gl.uniform4fv(uWave, waves); },
      reset(rand) {
        const noise = new Float32Array(width * height * 4);
        for (const t of now.tex) { for (let i = 0; i < noise.length; i++) noise[i] = (rand() - 0.5) * 0.2; gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, noise); }
      },
      step() {
        gl.useProgram(step); gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb); gl.viewport(0, 0, width, height);
        now.tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0);
        ubo.forEach((b, i) => gl.bindBufferBase(gl.UNIFORM_BUFFER, i, b));
        gl.uniform1ui(uSeed, seed++); gl.drawArrays(gl.TRIANGLES, 0, 3); [now, next] = [next, now];
      },
      draw(w, h) {
        gl.bindVertexArray(vao); now.tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
        if (wide) {
          gl.useProgram(flow); gl.bindFramebuffer(gl.FRAMEBUFFER, way.fb); gl.viewport(0, 0, width, height); gl.drawArrays(gl.TRIANGLES, 0, 3);
          [way.tex, way.noise].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + T + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.bindBufferBase(gl.UNIFORM_BUFFER, 3, paint);
        }
        gl.activeTexture(gl.TEXTURE0); gl.useProgram(show); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
        const k = Math.max(w / width, h / height); gl.uniform2f(uScreen, w, h); gl.uniform2f(uView, w / k / width, h / k / height); gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      // Чтение одной точки заставляет дождаться видеокарты: без этого время шага не измерить
      wait() { gl.bindFramebuffer(gl.FRAMEBUFFER, now.fb); const px = new Float32Array(4); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); return px; },
      free() { for (const s of [now, next]) { s.tex.forEach((t) => gl.deleteTexture(t)); gl.deleteFramebuffer(s.fb); } [...ubo, paint].forEach((b) => gl.deleteBuffer(b)); for (const p of [step, show, flow]) gl.deleteProgram(p || null); if (way) { gl.deleteTexture(way.tex); gl.deleteTexture(way.noise); gl.deleteFramebuffer(way.fb); } },
    };
  }
  window.createNCA = createNCA;
})();
