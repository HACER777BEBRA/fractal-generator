// Обёртка над WebGL 2: программы, текстуры, проходы. Ничего не знает о сценах.
window.createEngine = function (canvas) {
  'use strict';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  const floatLinear = gl.getExtension('OES_texture_float_linear');
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  gl.bindVertexArray(gl.createVertexArray());

  // ---------- Программы ----------
  const programs = new Map(); // исходник -> программа; одинаковые шейдеры общие
  function program(frag, vert = SHADERS.VERT) {
    const key = frag + vert;
    if (programs.has(key)) return programs.get(key);
    const prog = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
      return s;
    });
    gl.linkProgram(prog);
    const p = { prog, shaders, u: null };
    programs.set(key, p);
    return p;
  }
  // Собралась ли программа в фоне (спрашивать об этом иначе — значит остановить кадр)
  const ready = (p) => !!p.u || !parallel || gl.getProgramParameter(p.prog, parallel.COMPLETION_STATUS_KHR);
  function finish(p) {
    if (p.u) return p;
    if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS))
      throw new Error(p.shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p.prog));
    p.u = {};
    for (let i = gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
      const name = gl.getActiveUniform(p.prog, i).name.replace('[0]', '');
      p.u[name] = gl.getUniformLocation(p.prog, name);
    }
    p.blocks = Array.from({ length: gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORM_BLOCKS) }, (_, i) => {
      gl.uniformBlockBinding(p.prog, i, i);
      return gl.getActiveUniformBlockName(p.prog, i);
    });
    return p;
  }

  // ---------- Текстуры ----------
  // o: full — 32 бита вместо 16, linear — сглаживание для full, mips, repeat, layers — сколько текстур заполняет один проход
  function image(w, h, o) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, o.mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, o.full ? gl.RGBA32F : gl.RGBA16F, w, h);
    const filter = o.full && !(o.linear && floatLinear) ? gl.NEAREST : gl.LINEAR;
    const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return tex;
  }
  function target(w, h, o = {}) {
    const texs = Array.from({ length: o.layers || 1 }, () => image(w, h, o));
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    texs.forEach((tex, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0));
    if (texs.length > 1) gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { tex: texs[0], texs, fb, w, h, o };
  }
  // Новый размер у той же текстуры: ссылки на неё в сцене остаются верными. o.keep — перенести картинку
  function resize(t, w, h) {
    if (t.w === w && t.h === h) return;
    const was = { ...t };
    Object.assign(t, target(w, h, t.o));
    if (t.o.keep) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fb);
      gl.blitFramebuffer(0, 0, was.w, was.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    }
    free(was);
  }
  // Блок чисел для шейдера (std140): вмещает намного больше обычных uniform, но не больше 4096 чисел на любом устройстве
  function block(n) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
    gl.bufferData(gl.UNIFORM_BUFFER, n * 4, gl.DYNAMIC_DRAW);
    return { buf };
  }
  // Готовые числа из JS: Float32Array длиной w*h*4, для блока — во всю его длину
  function write(t, array) {
    if (t.buf) { gl.bindBuffer(gl.UNIFORM_BUFFER, t.buf); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, array); return t; }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, array);
    return t;
  }
  const data = (w, h, array) => write(target(w, h, { full: true }), array);
  const free = (t) => { if (t.buf) { gl.deleteBuffer(t.buf); return; } t.texs.forEach((tex) => gl.deleteTexture(tex)); gl.deleteFramebuffer(t.fb); };
  function clear(t, c = [0, 0, 0, 0]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); t.texs.forEach((_, i) => gl.clearBufferfv(gl.COLOR, i, c)); }
  function mips(t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); }

  // ---------- Проходы ----------
  function pass(p, dst, w, h) {
    gl.useProgram(p.prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
    gl.viewport(0, 0, w, h);
    if (p.u.uRes) gl.uniform2f(p.u.uRes, w, h);
  }
  function bind(p, name, unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.u[name], unit);
  }
  const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  // Число, массив из 2–4 чисел или { mat2 | mat3 | vec3 | vec4 | float: [...] }
  function setUniform(p, name, v) {
    const loc = p.u[name];
    if (!loc) return;
    if (typeof v === 'number') gl.uniform1f(loc, v);
    else if (v.mat2) gl.uniformMatrix2fv(loc, false, v.mat2);
    else if (v.mat3) gl.uniformMatrix3fv(loc, false, v.mat3);
    else if (v.vec3) gl.uniform3fv(loc, v.vec3);
    else if (v.vec4) gl.uniform4fv(loc, v.vec4);
    else if (v.float) gl.uniform1fv(loc, v.float);
    else gl[`uniform${v.length}fv`](loc, v);
  }
  // Полный проход. o.blend: add | over | fade; o.points / o.tris — число вершин; o.blocks — блоки чисел по именам
  function run(p, dst, uniforms = {}, textures = {}, o = {}) {
    finish(p);
    pass(p, dst ? dst.fb : null, dst ? dst.w : canvas.width, dst ? dst.h : canvas.height);
    for (const k in uniforms) setUniform(p, k, uniforms[k]);
    let unit = 0;
    for (const k in textures) if (p.u[k]) bind(p, k, unit++, textures[k].tex);
    if (o.blocks) p.blocks.forEach((name, i) => gl.bindBufferBase(gl.UNIFORM_BUFFER, i, o.blocks[name].buf));
    if (o.blend) {
      gl.enable(gl.BLEND);
      if (o.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      else if (o.blend === 'over') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else { gl.blendColor(o.keep, o.keep, o.keep, o.keep); gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR); }
    }
    if (o.points) gl.drawArrays(gl.POINTS, 0, o.points);
    else if (o.tris) gl.drawArrays(gl.TRIANGLES, 0, o.tris);
    else draw();
    if (o.blend) gl.disable(gl.BLEND);
  }

  // ---------- Время работы видеокарты ----------
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  function stopwatch() { // одновременно может идти только один
    const queries = [], spare = [];
    let timing = false;
    return {
      begin() {
        if (queries.length > 5) return; // видеокарта отстала, лишнего не спрашиваем
        const q = spare.pop() || gl.createQuery();
        gl.beginQuery(clock.TIME_ELAPSED_EXT, q); queries.push(q); timing = true;
      },
      end() { if (timing) gl.endQuery(clock.TIME_ELAPSED_EXT); timing = false; },
      // Миллисекунды одного из прошлых кадров или null, если ответа ещё нет
      read() {
        if (!queries.length || !gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) return null;
        const q = queries.shift(); spare.push(q);
        return gl.getParameter(clock.GPU_DISJOINT_EXT) ? null : gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      },
    };
  }
  // timer — отрисовка, по ней подстраивается чёткость; stepTimer — расчёт сцены, только для показателей
  const timer = clock && stopwatch(), stepTimer = clock && stopwatch();

  return { gl, timer, stepTimer, program, ready, finish, target, resize, data, block, write, free, clear, mips, pass, bind, draw, run };
};
