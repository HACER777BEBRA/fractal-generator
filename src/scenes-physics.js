// Космос и физика.
(function () {
  'use strict';
  const { HEAD, FRAG, RANDOM, NOISE, LIT, TONE, FADE, BICUBIC, swap, push, plate, grid } = KIT;
  const STARS = `
    vec3 stars(vec3 v, float n){ vec3 p = v*n, i = floor(p), h = hash3(i); if (h.z > .03) return vec3(0);
      float d = length(p - i - .25 - .5*hash3(i + 91.)); return mix(vec3(.6,.75,1.), vec3(1.,.8,.6), h.x)*exp(-d*d*60.)*(.3 + 60.*(.03 - h.z)); }`;

  // Поворот мышью: камера облетает начало координат, как KIT.orbit
  const ORBIT = `
    uniform vec2 uGaze; uniform float uLag;
    void orbit(inout vec3 p, inout vec3 f, inout vec3 r, inout vec3 u){ float c = cos(uGaze.y), s = sin(uGaze.y); vec3 f0 = f, u0 = u; f = f0*c + u0*s; u = u0*c - f0*s;
      p = r*dot(p, r) + u*dot(p, u0) + f*dot(p, f0); mat2 m = rot(-uGaze.x); p.xz = m*p.xz; f.xz = m*f.xz; r.xz = m*r.xz; u.xz = m*u.xz; }`;

  // --- Чёрная дыра: луч света изгибается по дороге, диск виден и за ней ------------------
  plate({
    id: 'black-hole', name: 'Чёрная дыра', group: 'physics', duration: 50, part: 0.7, turns: true,
    params: (s) => ({ uTilt: 0.1 + s.rand() * 0.14, uTurn: s.rand() * 6.28 }),
    body: `uniform float uTilt, uTurn;` + STARS + ORBIT + `
      float gas(vec2 p, float r, float t){ p = rot(t*5.5*pow(r, -1.5))*p; return fbm(p*.95 + uSeed, r*.5, 5) + .5*noise(vec3(p*4., r*3.)); }
      void main(){
        float look = uTime - uLag, a = uTurn + look*.025, e = uTilt + .07*sin(look*.07), dist = 17. - 3.5*sin(look*.045);
        vec3 p = dist*vec3(cos(a)*cos(e), sin(e), sin(a)*cos(e)), f = -normalize(p), r = normalize(cross(vec3(.12*sin(look*.05), 1, 0), f)), u = cross(f, r); orbit(p, f, r, u);
        vec3 v = normalize(f*1.35 + r*UV.x + u*UV.y), h3 = cross(p, v), col = vec3(0); float h2 = dot(h3, h3), see = 1., close = 99.;
        for (int i = 0; i < 170; i++) {
          float R = length(p), dt = R*.065; if (R < 1.) { see = 0.; break; } if (R > 24. && dot(p, v) > 0.) break;
          close = min(close, R); v -= 1.5*h2*p/(R*R*R*R*R)*dt; vec3 q = p + v*dt;
          if (p.y*q.y < 0.) {
            vec3 c = mix(p, q, p.y/(p.y - q.y)); float d = length(c.xz);
            if (d > 2.5 && d < 11.) {
              float T = uTime/14., k = fract(T), m = fract(T + .5); // закрутка постепенно обновляется
              float g = mix(gas(c.xz, d, (k - .5)*14.), gas(c.xz, d, (m - .5)*14.) , abs(k*2. - 1.));
              float heat = pow(2.6/d, 1.6), dens = smoothstep(2.5, 3.2, d)*smoothstep(11., 6., d)*clamp(uDense + 1.5*g, 0., 1.);
              vec3 way = normalize(vec3(-c.z, 0., c.x)); float beam = pow(max(1. + 1.5*dot(way, -normalize(v))/sqrt(d), .1), 3.); // к нам — ярче
              vec3 tone = mix(bright(uPhase + .1 + .05*d), vec3(1.,.93,.82), clamp(heat*beam*.22, 0., .7));
              col += see*tone*dens*heat*pow(beam, .75)*(.62 + .6*uBass); see *= 1. - .8*dens;
            }
          }
          p = q;
        }
        vec3 n = normalize(v); float neb = fbm(n.xy*2. + n.z, 3., 4);
        col += see*(stars(n, 60.) + stars(n, 110.)*.6 + palette(uPhase + .3 + neb)*.05*max(neb + .25, 0.));
        col += see*bright(uPhase + .15)*.5*exp(-abs(close - 1.5)*16.); // фотонное кольцо
        outColor = vec4(min(col, 6.), 1.);
      }`,
    facts: () => ['край тени — в 2,6 раза шире самой дыры', 'левый и правый бок диска светят по-разному: один летит к нам'],
  });

  // --- Столкновение галактик: два тяжёлых ядра и звёзды, которые чувствуют оба ------------
  push({ id: 'collision', name: 'Столкновение галактик', group: 'physics', duration: 62, turns: true }, {
    vel: [FRAG + RANDOM + `uniform sampler2D uPos, uVel; uniform vec3 uCore[2], uCoreV[2], uAxis[2]; uniform vec2 uMass;
      vec3 pull(vec3 p){ vec3 a = vec3(0); for (int i = 0; i < 2; i++) { vec3 d = uCore[i] - p; float r2 = dot(d,d) + .003; a += d*uMass[i]/(r2*sqrt(r2)); } return a; }
      void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec4 p = texelFetch(uPos, c, 0);
        if (uFrame < 2.) { int g = int(p.w); vec3 d = p.xyz - uCore[g]; float r = length(d); outColor = vec4(uCoreV[g] + normalize(cross(uAxis[g], d))*sqrt(uMass[g]*r*r/pow(r*r + .003, 1.5)), r); return; }
        vec4 v = texelFetch(uVel, c, 0); v.xyz += pull(p.xyz)/60.; outColor = v; }`],
    pos: [FRAG + RANDOM + `uniform sampler2D uPos, uVel; uniform vec3 uCore[2], uAxis[2];
      void main(){ ivec2 c = ivec2(gl_FragCoord.xy); seedRandom();
        if (uFrame < 2.) { int g = rnd() < .6 ? 0 : 1; float R = g == 0 ? .3 : .21, r = R*(.06 + .94*pow(rnd(), .75)), a = rnd()*6.2832;
          a = mix(a, floor(a/3.14159)*3.14159 + 1.2,   .4*rnd()) + 4.2*log(r/R + .12); // два рукава
          vec3 n = uAxis[g], x = normalize(cross(n, vec3(.3,.2,1))), y = cross(n, x); outColor = vec4(uCore[g] + r*(x*cos(a) + y*sin(a)) + n*(rnd() - .5)*.012, float(g)); return; }
        vec4 p = texelFetch(uPos, c, 0); p.xyz += texelFetch(uVel, c, 0).xyz/60.; outColor = p; }`],
    dots: [FRAG + 'in vec3 vCol; void main(){ outColor = vec4(vCol, 1.)*.25; }', HEAD + `uniform sampler2D uPos, uVel; uniform vec4 uCam; uniform float uSize; out vec3 vCol;
      void main(){ int w = textureSize(uPos, 0).x; ivec2 c = ivec2(gl_VertexID % w, gl_VertexID / w); vec4 p = texelFetch(uPos, c, 0); float r = texelFetch(uVel, c, 0).w;
        vec3 q = p.xyz; q.xz = rot(uCam.x)*q.xz; q.yz = rot(uCam.y)*q.yz; q.xy /= 1. + q.z*.6; q.xy *= uCam.z; if (q.z < -1.2) q = vec3(9);
        float star = fract(float(gl_VertexID)*.61803); vCol = mix(vec3(1.,.88,.68), bright(uPhase + .1 + p.w*.4 + r*.8), smoothstep(.02, .16, r))*(.6 + .8*star*star);
        gl_Position = vec4(q.xy*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); gl_PointSize = uSize*(star > .985 ? 2.2 : 1.); }`],
    fade: [FADE], tone: [TONE],
  }, (ctx, s) => {
    const m0 = ctx.many(320), full = () => ctx.target(640, m0, { full: true }), pos = swap(full), vel = swap(full), n = 640 * m0;
    const k = Math.min(1, 1440 / ctx.h), acc = ctx.target(Math.round(ctx.w * k), Math.round(ctx.h * k), { mips: true });
    [pos.a, vel.a, acc].forEach((t) => ctx.clear(t));
    const R = (a, b) => a + s.rand() * (b - a), axis = () => KIT.V.norm([R(-0.7, 0.7), R(0.4, 1), R(-0.7, 0.7)]);
    const m = [0.0062, s.knob('mass', 0.0042)], off = s.knob('off', R(0.12, 0.22)), v0 = s.knob('pace', R(0.065, 0.08)), turn = R(0, 6.28), side = s.rand() < 0.5 ? -1 : 1;
    const c = [[-0.36, -off * 0.4 * side, 0], [0.54, off * 0.6 * side, R(-0.1, 0.1)]], v = [[v0 * 0.39, 0, 0], [-v0 * 0.61, 0, 0]], ax = [axis(), axis()];
    let frame = 0, gap = 0;
    const flat = () => ({ uCore: { vec3: c.flat() }, uCoreV: { vec3: v.flat() }, uAxis: { vec3: ax.flat() }, uMass: m, uFrame: frame });
    return {
      step() {
        frame++;
        if (frame === 1) { ctx.run('pos', pos.b, flat(), { uPos: pos.a, uVel: vel.a }); pos.flip(); ctx.run('vel', vel.b, flat(), { uPos: pos.a, uVel: vel.a }); vel.flip(); return; }
        const d = [0, 1, 2].map((i) => c[1][i] - c[0][i]), w = [0, 1, 2].map((i) => v[1][i] - v[0][i]), r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 + 0.0025;
        gap = Math.sqrt(r2);
        for (let i = 0; i < 3; i++) { // ядра теряют скорость в гало друг друга и потому сливаются
          const g = d[i] / (r2 * gap), drag = 0.013 / (r2 + 0.02) * w[i];
          v[0][i] += (m[1] * g + drag * m[1] * 60) / 60; v[1][i] -= (m[0] * g + drag * m[0] * 60) / 60;
        }
        for (let g = 0; g < 2; g++) for (let i = 0; i < 3; i++) c[g][i] += v[g][i] / 60;
        ctx.run('vel', vel.b, flat(), { uPos: pos.a, uVel: vel.a }); vel.flip();
        ctx.run('pos', pos.b, flat(), { uPos: pos.a, uVel: vel.a }); pos.flip();
      },
      draw(out) {
        ctx.run('fade', acc, {}, {}, { blend: 'fade', keep: 0.72 });
        ctx.run('dots', acc, { uCam: [turn + (s.age - s.lag) * 0.035 + s.view[0], 0.5 + 0.35 * Math.sin((s.age - s.lag) * 0.05) + s.view[1], 1.1 - 0.0035 * s.age, 0], uSize: Math.max(1, acc.h / 800) }, { uPos: pos.a, uVel: vel.a }, { blend: 'add', points: n });
        ctx.mips(acc); ctx.run('tone', out.color, { uGain: 0.8, uGamma: 1.15, uBright: 2.6 }, { uTex: acc });
      },
      facts: () => [`${n.toLocaleString('ru')} звёзд`, gap < 0.06 ? 'ядра слились' : `между ядрами ${(gap * 200).toFixed(0)} тысяч световых лет`],
    };
  });

  // --- Магнитный маятник -------------------------------------------------------------------
  // Магниты неподвижны: вдали от них исход хаотичен, и от малейшего их сдвига края картинки кипят. Движется только камера.
  push({ id: 'magnet-pendulum', name: 'Магнитный маятник', group: 'physics', duration: 50 }, {
    // Выход: x — высота, y — доля магнита, z — яркость, w — собственный свет
    field: [FRAG + `uniform float uN, uDrag, uTurn; vec2 m[6]; int n;
      float well(vec2 p){ float e = .25*dot(p,p); for (int i = 0; i < n; i++) { vec2 d = m[i] - p; e -= inversesqrt(dot(d,d) + .045); } return e; }
      void main(){
        vec2 p = rot(uTurn + uTime*.012)*UV*(3.9 - 1.6*smoothstep(0., 45., uTime)) + .35*vec2(sin(uTime*.05), cos(uTime*.04)), v = vec2(0); n = int(uN);
        for (int i = 0; i < n; i++) { float a = 6.28318*float(i)/uN + .15*sin(float(i)*2.); m[i] = (1. + .12*sin(float(i)))*vec2(cos(a), sin(a)); }
        float lock = well(vec2(0)); // ниже этой энергии через перевал к соседнему магниту уже не перебраться
        for (int i = 0; i < n; i++) lock = min(lock, well(.5*(m[i] + m[(i + 1) % n])));
        lock -= .15;
        float len = 0., pace = 0., was = 0., e = 0.; int near = 0;
        for (int k = 0; k < 760; k++) {
          vec2 a = -.5*p - uDrag*v; float best = 1e9; e = .25*dot(p,p);
          for (int i = 0; i < n; i++) { vec2 d = m[i] - p; float r = dot(d,d) + .045, q = inversesqrt(r); a += d*q/r; e -= q; if (r < best) { best = r; near = i; } }
          if (k == 0) v = -.0225*a; // скорость живёт на полшага раньше места: так энергия не дрожит от шага к шагу
          vec2 u = v + .0225*a; e += .5*dot(u,u);
          if (e < lock) { if (k > 0) { len -= pace*(lock - e)/max(was - e, 1e-5); e = lock; } break; } // точный миг поимки, а не ближайший шаг: иначе видны кольца
          was = e; v += a*.045; p += v*.045; pace = length(v)*.045; len += pace;
        }
        len += 1.8*sqrt(max(e - well(m[near]), 0.))/uDrag; // пойман — остаток пути известен заранее
        float k = exp(-len*.055);
        outColor = vec4(-len*.05, float(near)/uN, .05 + .75*k*k, .07*exp(-len*.4) + .05*pow(k, 3.));
      }`],
    // Красим до увеличения: смешивать можно готовые цвета, но не номера магнитов. В прозрачности — сколько соседей у другого магнита
    lit: [FRAG + `uniform sampler2D uG; uniform float uRelief;
      vec4 G(ivec2 p){ return texelFetch(uG, clamp(p, ivec2(0), ivec2(uRes) - 1), 0); }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy); vec4 g = G(p), a = G(p + ivec2(1,0)), b = G(p - ivec2(1,0)), c = G(p + ivec2(0,1)), d = G(p - ivec2(0,1));
        vec4 same = step(abs(vec4(a.y, b.y, c.y, d.y) - g.y), vec4(.01)), h = mix(vec4(g.x), vec4(a.x, b.x, c.x, d.x), same);
        vec2 s = vec2(h.x - h.y, h.z - h.w)*.5*uRes.y*uRelief; s /= 1. + .4*length(s);
        vec3 N = normalize(vec3(-s, 1.)), L = normalize(vec3(cos(uTime*.13 + 2.2), sin(uTime*.13 + 2.2), .85)), glow = bright(uPhase + g.y);
        vec3 col = mix(palette(uPhase + g.y), glow, .4)*g.z*(.15 + .85*max(dot(N, L), 0.)) + glow*g.w;
        col += vec3(1., .95, .88)*pow(max(dot(N, normalize(L + vec3(0,0,1))), 0.), 40.)*min(max(col.r, max(col.g, col.b))*.5, .2);
        outColor = vec4(min(max(col, 0.), 6.), 1. - dot(same, vec4(.25)));
      }`],
    // Где магниты чередуются почти в каждой точке, берём средний цвет: отдельные точки там только рябят
    grow: [FRAG + BICUBIC + `uniform sampler2D uTex; void main(){
        vec2 q = gl_FragCoord.xy/uRes, t = 1./vec2(textureSize(uTex, 0)); vec4 a = texture(uTex, q), b = bicubic(uTex, q), sum = vec4(0); float all = 0.;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 o = vec2(x, y); float w = exp(-.3*dot(o,o)); sum += w*texture(uTex, q + o*t); all += w; }
        sum /= all; vec3 c = mix(max(a + (a - b)*.5, 0.).rgb, b.rgb, smoothstep(0., .1, sum.a)); // на границе резкость дала бы лесенку
        outColor = vec4(mix(c, sum.rgb, smoothstep(.2, .45, sum.a)), 1.);
      }`],
  }, (ctx, s) => {
    const p = s.link({ uN: 3 + Math.floor(s.rand() * 3), uDrag: 0.17 + s.rand() * 0.06, uTurn: s.rand() * 6.28 });
    const raw = ctx.sized(0.52), small = ctx.sized(0.52);
    return {
      draw(out) {
        ctx.run('field', raw, p);
        ctx.run('lit', small, { uRelief: 0.02 }, { uG: raw });
        ctx.run('grow', out.color, {}, { uTex: small });
      },
      facts: () => [`магнитов: ${p.uN}`, 'цвет — у какого магнита маятник остановится, яркость — как быстро'],
    };
  });

  // --- Двойной маятник: у каждой точки свои начальные углы, и все качаются разом -----------
  grid({
    id: 'double-pendulum', name: 'Двойной маятник', group: 'physics', duration: 30, h: 810, rate: 1, relief: 0.004,
    init: 'void main(){ outColor = vec4(UV*6.2831853*uWide, uKick, 0.); }',
    step: `vec4 f(vec4 s){ float d = s.x - s.y, c = cos(d), n = sin(d), q = 3. - cos(2.*d);
        return vec4(s.zw, (-3.*sin(s.x) - sin(s.x - 2.*s.y) - 2.*n*(s.w*s.w + s.z*s.z*c))/q, (2.*n*(2.*s.z*s.z + 2.*cos(s.x) + s.w*s.w*c))/q); }
      void main(){ BEGIN float h = .021; vec4 a = f(c), b = f(c + .5*h*a), d = f(c + .5*h*b), e = f(c + h*d); outColor = c + h/6.*(a + 2.*b + 2.*d + e); }`,
    look: `void main(){ vec4 s = texture(uTex, gl_FragCoord.xy/uRes); vec2 dv = fwidth(sin(s.xy)) + fwidth(cos(s.xy)); float calm = 1./(1. + 5.*dot(dv, dv)), turns = floor(abs(s.y)/6.2831853 + .5), e = cos(s.y);
      outColor = vec4(.25*e*calm, uPhase + .16*sin(s.x) + .22*sin(s.y*.5) + .09*turns, (.16 + .5*(.5 + .5*cos(s.x))*(.6 + .4*e))*(.07 + .93*calm), calm*.34*pow(.5 + .5*e, 6.) + .02*min(length(s.zw), 4.)); }`,
    facts: (p, t, w, h) => [`${(w * h).toLocaleString('ru')} маятников качаются одновременно`, `прошло ${(t * 0.021 * 60 * 0.32).toFixed(0)} с для маятника длиной 1 м`],
  });

  // --- Квантовая волна: уравнение Шрёдингера --------------------------------------------------
  push({ id: 'quantum', name: 'Квантовая волна', group: 'physics', duration: 56 }, {
    launch: [FRAG + `uniform vec4 uGo; void main(){ vec2 p = (gl_FragCoord.xy - uGo.xy), k = uGo.zw; float g = exp(-dot(p,p)/1500.); vec2 z = g*vec2(cos(dot(p,k)), sin(dot(p,k))); outColor = vec4(z, 0., 0.); }`],
    wall: [FRAG + RANDOM + `uniform float uKind; void main(){ vec2 p = gl_FragCoord.xy, c = uRes*.5; float v = 0.;
      if (uKind < .5) { float y = abs(p.y - c.y); if (abs(p.x - uRes.x*.42) < 3. && (y < 13. || y > 29.)) v = 1.; }
      else if (uKind < 1.5) { vec2 q = vec2(p.x - uRes.x*.4, p.y - c.y); q.x -= clamp(floor(q.x/54. + .5), 0., 6.)*54.; float row = floor((p.x - uRes.x*.4)/54. + .5); q.y = mod(q.y + 27. + 27.*mod(row, 2.), 54.) - 27.; if (length(q) < 9.) v = 1.; }
      else if (abs(p.x - uRes.x*.5) < 2.5) v = .2;
      outColor = vec4(v); }`],
    wave: [FRAG + `uniform sampler2D uTex, uWall; vec2 T(ivec2 p){ return any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, ivec2(uRes))) ? vec2(0) : texelFetch(uTex, p, 0).xy; }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uTex, p, 0); float V = texelFetch(uWall, p, 0).x;
        vec2 H = -.5*(T(p + ivec2(1,0)) + T(p - ivec2(1,0)) + T(p + ivec2(0,1)) + T(p - ivec2(0,1)) - 4.*c.xy) + V*c.xy;
        if (mod(uFrame, 2.) < .5) c.x += .28*H.y; else c.y -= .28*H.x; // действительная и мнимая части по очереди
        vec2 q = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy); c.xy *= mix(.985, 1., smoothstep(0., 26., min(q.x, q.y))); if (V > .9) c.xy = vec2(0);
        c.z = mix(c.z, dot(c.xy, c.xy), .02); outColor = c; }`],
    look: [FRAG + BICUBIC + `uniform sampler2D uTex, uWall; uniform float uShow, uAmp; void main(){ vec2 q = .5 + (gl_FragCoord.xy/uRes - .5)*.93; vec4 c = bicubic(uTex, q)*vec4(vec2(sqrt(uAmp)), uAmp, 1.); float d = max(c.z + dot(c.xy, c.xy)*.5 - .0008, 0.), a = length(c.xy), w = texture(uWall, q).x;
      float ph = atan(c.y, c.x)/6.2831853, k = pow(d/(d + .02), .7)*uShow;
      outColor = vec4(k*.7 + .18*c.x*uShow, uPhase + .12 + .5*k + .1*cos(ph*6.2831853), .03 + .75*k*(.75 + .25*cos(ph*6.2831853)), .38*k*k*(.55 + .45*cos(ph*6.2831853)) + max(w, 0.)*.35 + max(-w, 0.)*.5); }`],
    lit: [LIT],
  }, (ctx, s) => {
    const h = 360, w = Math.round(h * ctx.w / ctx.h), f = swap(() => ctx.target(w, h, { full: true, linear: true })), uWall = ctx.target(w, h);
    const uKind = s.knob('uKind', Math.floor(s.rand() * 3), ['две щели', 'решётка', 'барьер']), PERIOD = 14;
    ctx.run('wall', uWall, { uKind });
    let shot = -1, n = 0;
    return {
      step(t) {
        const k = Math.floor(t / PERIOD);
        if (k !== shot) { shot = k; const y = 0.5 + (k ? 0.18 * (s.rand() - 0.5) : 0), sp = s.knob('pace', 0.62 + 0.12 * s.rand()); ctx.run('launch', f.a, { uGo: [w * 0.17, h * y, sp, (0.5 - y) * sp * 1.6] }); }
        for (let i = 0; i < 14; i++) { ctx.run('wave', f.b, { uFrame: n++ }, { uTex: f.a, uWall }); f.flip(); }
      },
      draw(out) {
        const p = s.age % PERIOD, uShow = Math.min(1, p / 0.8, Math.max(0, (PERIOD - p) / 1.4));
        ctx.run('look', out.g, { uShow, uAmp: Math.exp(p * 0.22) }, { uTex: f.a, uWall }); ctx.run('lit', out.color, { uRelief: 0.03 }, { uG: out.g });
      },
      facts: () => [['опыт с двумя щелями', 'рассеяние на решётке', 'туннелирование сквозь барьер'][uKind], 'яркость — вероятность найти частицу в этом месте'],
    };
  });

  // --- Жидкость с внешней силой: общий решатель для двух сцен -----------------------------------
  const FLUID = FRAG + NOISE + `uniform sampler2D uTex, uVel, uDye; uniform float uAspect;
#define Q (gl_FragCoord.xy/uRes)
#define E(x,y) (Q + vec2(x,y)/vec2(textureSize(uVel, 0)))
`;
  function fluid(d) {
    push(d, {
      advect: [FLUID + 'uniform float uKeep; void main(){ outColor = texture(uTex, Q - texture(uVel, Q).xy/vec2(uAspect, 1.)/60.)*uKeep; }'],
      force: [FLUID + d.lib + d.force], ink: [FLUID + d.lib + d.ink],
      curl: [FLUID + 'void main(){ outColor = vec4(texture(uVel, E(1,0)).y - texture(uVel, E(-1,0)).y - texture(uVel, E(0,1)).x + texture(uVel, E(0,-1)).x); }'],
      swirl: [FLUID + `uniform float uSwirl; void main(){ float c = texture(uTex, Q).x; vec2 f = vec2(abs(texture(uTex, E(0,1)).x) - abs(texture(uTex, E(0,-1)).x), abs(texture(uTex, E(-1,0)).x) - abs(texture(uTex, E(1,0)).x));
        f *= c*uSwirl/(length(f) + 1e-4); outColor = vec4(clamp(texture(uVel, Q).xy + f/60., -4., 4.), 0., 0.); }`],
      div: [FLUID + 'void main(){ outColor = vec4(.5*(texture(uVel, E(1,0)).x - texture(uVel, E(-1,0)).x + texture(uVel, E(0,1)).y - texture(uVel, E(0,-1)).y)); }'],
      jacobi: [FLUID + `uniform float uOpen; void main(){ outColor = vec4((texture(uTex, E(1,0)).x + texture(uTex, E(-1,0)).x + texture(uTex, E(0,1)).x + texture(uTex, E(0,-1)).x - texture(uVel, Q).x)*.25); if (uOpen > .5 && gl_FragCoord.x > uRes.x - 2.) outColor = vec4(0); }`],
      project: [FLUID + 'void main(){ outColor = vec4(texture(uVel, Q).xy - .5*vec2(texture(uTex, E(1,0)).x - texture(uTex, E(-1,0)).x, texture(uTex, E(0,1)).x - texture(uTex, E(0,-1)).x), 0., 0.); }'],
      look: [FLUID + BICUBIC + d.lib + d.look], ...(d.relief ? { lit: [LIT] } : {}),
    }, (ctx, s) => {
      const uAspect = ctx.w / ctx.h, vh = d.h || 256, vw = Math.round(vh * uAspect), dh = Math.min(900, ctx.h), p = s.link(d.params(s));
      const v = swap(() => ctx.target(vw, vh)), q = swap(() => ctx.target(vw, vh)), ink = swap(() => ctx.target(Math.round(dh * uAspect), dh)), tmp = ctx.target(vw, vh);
      [v.a, q.a, ink.a].forEach((t) => ctx.clear(t));
      const step = (t) => {
        if (d.tick) { d.tick(p, t); s.link(p); }
        const u = { uAspect, uSeed: s.seed, ...p }, o = { time: t };
        ctx.run('advect', v.b, { ...u, uKeep: 1 }, { uVel: v.a, uTex: v.a }); v.flip();
        ctx.run('force', v.b, u, { uVel: v.a, uDye: ink.a }, o); v.flip();
        ctx.run('curl', tmp, u, { uVel: v.a });
        ctx.run('swirl', v.b, { ...u, uSwirl: d.swirl }, { uVel: v.a, uTex: tmp }); v.flip();
        ctx.run('div', tmp, u, { uVel: v.a });
        for (let i = 0; i < 26; i++) { ctx.run('jacobi', q.b, { ...u, uOpen: d.open ? 1 : 0 }, { uVel: tmp, uTex: q.a }); q.flip(); }
        ctx.run('project', v.b, u, { uVel: v.a, uTex: q.a }); v.flip();
        ctx.run('advect', ink.b, { ...u, uKeep: d.keep }, { uVel: v.a, uTex: ink.a }); ink.flip();
        ctx.run('ink', ink.b, u, { uVel: v.a, uTex: ink.a }, o); ink.flip();
      };
      const lead = d.warm / 60;
      return {
        warm: [d.warm, (i) => step(i / 60)], step: (t) => step(lead + t), facts: d.facts && (() => d.facts(p)),
        draw(out) {
          ctx.run('look', d.relief ? out.g : out.color, { uAspect, uSeed: s.seed, ...p }, { uTex: ink.a, uVel: v.a }, { time: lead + s.age });
          if (d.relief) ctx.run('lit', out.color, { uRelief: d.relief }, { uG: out.g });
        },
      };
    });
  }

  // --- Вихревая дорожка: струйки дыма обтекают столбы ---------------------------------------------
  fluid({
    id: 'karman', name: 'Вихревая дорожка', group: 'physics', duration: 48, warm: 420, keep: 0.9992, swirl: 1.6, open: true, h: 300,
    params: (s) => {
      const k = s.knob('kind', Math.floor(s.rand() * 3), ['один', 'два', 'три']), r = s.knob('r', 0.05 + s.rand() * 0.02);
      const balls = k === 0 ? [[-0.52, 0, r]] : k === 1 ? [[-0.55, 0.17, r * 0.8], [-0.55, -0.17, r * 0.8]] : [[-0.6, 0, r * 0.8], [-0.3, 0.2, r * 0.7], [-0.3, -0.2, r * 0.7]];
      while (balls.length < 3) balls.push([9, 9, 0.01]);
      return { uBall: { vec3: balls.flat() }, kind: ['один столб', 'два столба', 'три столба'][k] };
    },
    lib: `uniform vec3 uBall[3]; vec2 P(){ return (Q - .5)*vec2(uAspect, 1.); }
      float ball(vec2 p){ float d = 9.; for (int i = 0; i < 3; i++) d = min(d, length(p - uBall[i].xy*vec2(uAspect/1.7778, 1.) - vec2(0., .012*sin(uTime*.9 + float(i)*2.))) - uBall[i].z); return d; }`,
    force: `void main(){ vec2 p = P(), v = texture(uVel, Q).xy; if (Q.x < .03) v = mix(v, vec2(.46, .0), .6); v.x += (.46 - v.x)*.002; v.y += .004*noise(vec3(p*5., uTime*1.7));
      v *= smoothstep(-.004, .006, ball(p)); float w = min(Q.y, 1. - Q.y); v.y *= smoothstep(0., .02, w); outColor = vec4(v, 0., 0.); }`,
    ink: `void main(){ vec4 c = texture(uTex, Q); vec2 p = P(); if (Q.x < .012) { float s = smoothstep(.1, .75, sin(p.y*88. + .6*sin(uTime*.4))); c.rgb = bright(uPhase + p.y*.9 + .1*sin(uTime*.2))*s; }
      if (ball(p) < 0.) c = vec4(0); outColor = c; }`,
    look: `void main(){ vec2 p = P(); vec3 c = max(bicubic(uTex, Q).rgb, 0.); float w = (texture(uVel, E(1,0)).y - texture(uVel, E(-1,0)).y - texture(uVel, E(0,1)).x + texture(uVel, E(0,-1)).x)*5.;
      vec3 o = c*1.1 + bright(uPhase + (w > 0. ? .15 : .6))*min(abs(w), 1.)*.16; float d = ball(p);
      if (d < .004) { float k = smoothstep(-.07, .0, d); o = mix(o, palette(uPhase + .3)*(.08 + .35*k*k), smoothstep(.004, 0., d)); } outColor = vec4(o, 1.); }`,
    facts: (p) => [p.kind, 'цветное свечение — направление вращения вихря'],
  });

  // --- Конвекция: горячее всплывает, холодное тонет ------------------------------------------------
  fluid({
    id: 'convection', name: 'Конвекция', group: 'physics', duration: 50, warm: 420, keep: 1, swirl: 0.3, relief: 0.03, h: 200,
    params: (s) => ({ uPower: 1.3 + s.rand() * 0.8 }), lib: 'uniform float uPower;',
    force: `void main(){ vec2 v = texture(uVel, Q).xy; v.y += (texture(uDye, Q).x)*uPower*(1. + uBass)/60.; v *= .9985; vec2 w = min(Q, 1. - Q); v *= smoothstep(0., .015, vec2(w.x, w.y)); outColor = vec4(v, 0., 0.); }`,
    ink: `void main(){ float t = texture(uTex, Q).x, n = noise(vec3(Q*vec2(uAspect,1.)*9. + uSeed, uTime*.5));
      t += (1. + 1.2*n - t)*.09*smoothstep(.035, 0., Q.y); t += (-1. + 1.2*n - t)*.09*smoothstep(.035, 0., 1. - Q.y); t *= .9992; outColor = vec4(t, 0., 0., 0.); }`,
    look: `void main(){ float t = bicubic(uTex, .5 + (Q - .5)*vec2(.98, .95)).x*1.7, h = clamp(t, 0., 1.5), c = clamp(-t, 0., 1.5);
      outColor = vec4(t*.5, uPhase + .2*t + .5*step(t, 0.)*smoothstep(0., .3, c), .22 + .5*h + .45*c, .4*h*h + .16*c*c); }`,
    facts: () => ['светлое — горячее и лёгкое, тёмное — холодное и тяжёлое'],
  });

  // --- Звезда -------------------------------------------------------------------------------------
  plate({
    id: 'star', name: 'Поверхность звезды', group: 'physics', duration: 45, part: 0.85, turns: true,
    params: (s) => ({ uSide: s.rand() < 0.5 ? -1 : 1, uBig: 0.33 + s.rand() * 0.25 }),
    body: `uniform float uSide, uBig, uLag; uniform vec2 uGaze;
      float n3(vec3 p, int o){ float s = 0., a = .5; for (int i = 0; i < o; i++) { s += a*noise(p); p = p.yzx*2.07 + 7.3; a *= .5; } return s; }
      void main(){
        float R = uBig + .06*sin(uTime*.05); vec2 p = UV - vec2(uSide*(uBig - .3)*.8, -(uBig - .3)*.5); float r = length(p)/R; vec3 c = vec3(0); float t = uTime*.06;
        vec3 hot = bright(uPhase + .55), warm_ = palette(uPhase + .4) + .05;
        if (r < 1.) {
          vec3 n = vec3(p/R, sqrt(1. - r*r)); float mu = n.z; n.yz = rot(uGaze.y)*n.yz; n.xz = rot((uTime - uLag)*.02 + uGaze.x)*n.xz; vec3 q = n*3. + uSeed.xyx;
          vec3 w = vec3(noise(q + t), noise(q + 9. - t), noise(q + 21.)); float g = n3(q*1.3 + w*1.4 + t*.4, 5), cell = abs(noise(n*26. + w*3. + vec3(0,0,uTime*.12))) + .5*abs(noise(n*54. + w*4. + vec3(uTime*.16)));
          float spot = smoothstep(.54 - uSpots, .69 - uSpots, noise(n*2.6 + uSeed.yxx + 3.) - .25*abs(n.y) + .12*g), fil = pow(max(1. - abs(g)*3.4, 0.), 4.);
          c = mix(warm_*.5, hot, clamp(.5 + 1.1*g + .3*cell, 0., 1.))*(.45 + 1.05*pow(mu, .55)); c *= .8 + .75*cell; c *= 1. - .88*spot; c += hot*fil*(.7 + uBass)*(1. - spot)*mu + vec3(1.,.9,.75)*.12*mu;
          c += hot*pow(1. - mu, 3.)*.8;
        }
        vec2 d = normalize(p); float h = max(r - 1., 0.);
        float ray = n3(vec3(d*3.2, h*.8 - t*1.6) + uSeed.xyx, 5);
        c += step(1., r)*(hot*(.62*exp(-h*(7. - 5.*ray)) *(.75 + 1.3*max(ray + .1, 0.)) + 1.2*exp(-h*42.)) + warm_*.35*exp(-h*2.4)*(.6 + ray));
        outColor = vec4(min(c*c*.24 + c*.07, 6.), 1.);
      }`,
  });

  // --- Газовый гигант с кольцами ------------------------------------------------------------------
  plate({
    id: 'giant', name: 'Планета с кольцами', group: 'physics', duration: 48, part: 0.85, turns: true,
    params: (s) => ({ uTilt: (0.16 + s.rand() * 0.25) * (s.rand() < 0.5 ? -1 : 1), uRoll: (s.rand() - 0.5) * 0.9, uStorm: [s.rand() * 6.28, -0.2 - s.rand() * 0.25] }),
    body: `uniform float uTilt, uRoll; uniform vec2 uStorm;` + STARS + ORBIT + `
      float ringAt(float r){ float a = smoothstep(1.32, 1.36, r)*smoothstep(2.35, 2.3, r), n = .5 + .5*noise(vec3(r*17., uSeed)) + .5*noise(vec3(r*55., uSeed + 3.)) + .25*noise(vec3(r*160., uSeed + 5.));
        a *= clamp(n, 0., 1.)*(1. - .9*smoothstep(.03, .02, abs(r - 1.98))); return a; }
      vec3 cloud(vec3 n){ float lat = n.y, lon = atan(n.z, n.x); vec3 q = n; q.xz = rot((uTime - uLag)*(.05 + .02*sin(lat*14.)))*q.xz;
        vec3 sv = vec3(cos(uStorm.y)*cos(uStorm.x), sin(uStorm.y), cos(uStorm.y)*sin(uStorm.x)); sv.xz = rot((uLag - uTime)*.05)*sv.xz; vec3 d = (n - sv)*vec3(1., 1.8, 1.); float s = length(d), eye = exp(-s*s*38.);
        float w = noise(q*vec3(5., 14., 5.) + uSeed.xyx) + .5*noise(q*vec3(11., 32., 11.) + 5.) + .25*noise(q*vec3(24., 60., 24.) + 9.);
        float y = lat*uStripes + .55*w + 2.*eye*sin(s*26. - uTime*.5) + .3*sin(lat*23.); float b = noise(vec3(y, uSeed)) + .4*noise(vec3(y*2.7, uSeed + 4.));
        vec3 c = mix(palette(uPhase + .32 + .3*b), bright(uPhase + .55 + .2*b), .3 + .35*b + .2*w); return mix(c, bright(uPhase + .8), eye*.7)*(.75 + .5*b + .2*w); }
      void main(){
        float look = uTime - uLag, a = look*.02, e = uTilt + .05*sin(look*.06); vec3 ro = vec3(0, sin(e), -cos(e))*(5.2 - .9*sin(look*.05)), f = -normalize(ro), r = vec3(1,0,0), u = cross(f, r); orbit(ro, f, r, u);
        vec2 uv = rot(uRoll)*(UV + vec2(.06*sin(look*.04), 0.)); vec3 rd = normalize(f*1.9 + r*uv.x + u*uv.y), L = normalize(vec3(.75*cos(a - .6), .32, .75*sin(a - .6) - .35));
        vec3 c = stars(rd, 80.) + stars(rd, 150.)*.5 + palette(uPhase + .1)*.02; float b = dot(ro, rd), h = b*b - dot(ro, ro) + 1., t = h > 0. ? -b - sqrt(h) : 1e3;
        if (h > 0.) { vec3 n = ro + rd*t; float dif = max(dot(n, L), 0.); float k = -n.y/L.y; vec3 s = n + L*k; if (k > 0.) dif *= 1. - .8*ringAt(length(s.xz));
          c = cloud(n)*(dif*.95 + .012) + bright(uPhase + .6)*pow(1. - max(dot(n, -rd), 0.), 4.)*(dif + .03)*.8; }
        else c += bright(uPhase + .6)*.16*exp(-(sqrt(max(1. - h, 0.)) - 1.)*30.)*max(dot(normalize(ro + rd*-b), L) + .3, 0.);
        float k = -ro.y/rd.y; vec3 q = ro + rd*k; float rr = length(q.xz);
        if (k > 0. && k < t) { float al = ringAt(rr); float s = dot(q, L), m = length(q - L*s); float sh = s < 0. ? smoothstep(.96, 1.03, m) : 1.;
          float grain = .85 + .3*noise(vec3(rr*220., atan(q.z, q.x)*3., 1.)); vec3 rc = mix(bright(uPhase + .5 + rr*.12), vec3(1.,.95,.88), .45)*grain*(.75 + .7*pow(max(dot(rd, L), 0.), 4.)); c = mix(c, rc*sh*.85 + .004, al*.92); }
        outColor = vec4(c, 1.);
      }`,
  });
})();
