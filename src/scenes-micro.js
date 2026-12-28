// Микромир: клетки, нейроны, реснички, бактерии, диатомеи, твёрдые и жидкие кристаллы.
(function () {
  'use strict';
  const { HEAD, FRAG, NOISE, BICUBIC, space, frameOf, V, push, plate, grid } = KIT;

  // Объёмная сцена со своим светом. code задаёт map(p), shade(p, N, rd, t, ao), sky(rd) и air(c, rd, t)
  KIT.solid = (code, o) => FRAG + NOISE + `
uniform vec3 uCam; uniform mat3 uRot; uniform vec2 uJitter; uniform float uFov, uMorph;
vec3 RAY = vec3(0); // направление луча, пока он шагает: сеткам нужно знать, где он покинет клетку
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.)/k; return min(a, b) - h*h*k*.25; }
float dither(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy + uJitter*37., vec2(.06711056, .00583715)))); }
${code}
void main(){
  vec2 uv = (gl_FragCoord.xy + uJitter - .5*uRes)/uRes.y; vec3 rd = normalize(uRot*vec3(uv*uFov, 1.)); float px = uFov/uRes.y, far = ${o.far}, t = ${o.near || '.01'}, d; bool hit = false; RAY = rd;
  for (int i = 0; i < int(${o.steps || 110}.*uFine); i++) { d = map(uCam + rd*t); if (d < px*t*.8 + 2e-4) { hit = true; break; } t += d*${o.safe || '.9'}; if (t > far) break; } if (t < far) hit = true;
  vec3 c; RAY = vec3(0);
  if (hit) { vec3 p = uCam + rd*t; float e = max(px*t, 5e-4)*${o.soft || '1.5'}; vec2 k = vec2(1,-1);
    vec3 N = normalize(k.xyy*map(p + k.xyy*e) + k.yyx*map(p + k.yyx*e) + k.yxy*map(p + k.yxy*e) + k.xxx*map(p + k.xxx*e));
    float ao = 0., w = 1., r = ${o.ao || '.03'}; for (int i = 0; i < 4; i++) { ao += w*clamp(map(p + N*r)/r, 0., 1.); r *= 2.; w *= .7; } ao /= 2.533;
    c = shade(p, N, rd, t, ao); } else { t = far; c = sky(rd); }
  outColor = vec4(clamp(air(c, rd, t), 0., 6.), min(t, far));
}`;

  // Сеть отрезков, по которым бегут импульсы. Отрезок — 3 точки данных: начало и толщина, конец и толщина, [путь0, путь1, цвет, номер]
  // uFire: для каждого номера — времена последних запусков (до 4)
  KIT.netPrograms = {
    net: [FRAG + `in vec2 vAt; in float vLen, vR; flat in vec4 vWay; flat in vec4 vFire; in float vDeep; uniform float uRun, uSolid, uTail;
      void main(){ float x = clamp(vAt.x, 0., vLen), d = length(vec2(vAt.x - x, vAt.y))/vR; if (d > 1.) discard; float s = mix(vWay.x, vWay.y, vLen > 0. ? x/vLen : 0.), p = 0.;
        for (int i = 0; i < 4; i++) { float u = (uTime - vFire[i])*uRun - s; if (u > -.05) p += smoothstep(-.05, 0., u)*exp(-u*uTail); }
        float a = smoothstep(1., .7, d); vec3 h = bright(uPhase + vWay.z), c = mix(h*(.05 + .22*d*d*d) + palette(uPhase + vWay.z)*.1, (palette(uPhase + vWay.z)*.5 + .02)*(1.2 - .6*d), uSolid);
        c += (h*.75 + .25)*p*(1.15 - d*d)*(1.1 + uBass); outColor = vec4(c*a*vDeep, a*mix(.35, 1., uSolid)); }`,
      HEAD + `uniform sampler2D uState, uFire; uniform vec3 uCam; uniform mat3 uRot; uniform float uFov, uFog; out vec2 vAt; out float vLen, vR, vDeep; flat out vec4 vWay; flat out vec4 vFire;
      void main(){ int i = gl_VertexID/6, k = gl_VertexID % 6, w = textureSize(uState, 0).x/3; ivec2 q = ivec2(i % w*3, i / w); vec4 a = texelFetch(uState, q, 0), b = texelFetch(uState, q + ivec2(1,0), 0); vWay = texelFetch(uState, q + ivec2(2,0), 0);
        int id = int(vWay.w), fw = textureSize(uFire, 0).x; vFire = texelFetch(uFire, ivec2(id % fw, id / fw), 0);
        vec2 o = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5 ? 1. : -1.); vec3 A = (a.xyz - uCam)*uRot, B = (b.xyz - uCam)*uRot; gl_Position = vec4(9,9,0,1); if (min(A.z, B.z) < .08) return;
        vec2 p = A.xy/(A.z*uFov), n = B.xy/(B.z*uFov) - p; vLen = length(n); n = vLen > 1e-7 ? n/vLen : vec2(1,0); float z = mix(A.z, B.z, o.x), r = mix(a.w/A.z, b.w/B.z, o.x)/uFov, pix = 1.1/uRes.y; vDeep = min(r/pix, 1.)*exp(-z*uFog)*smoothstep(.08, .5, z); vR = max(r, pix);
        vAt = vec2(mix(-vR, vLen + vR, o.x), o.y*vR); p += n*vAt.x + vec2(-n.y, n.x)*vAt.y; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); }`],
  };
  KIT.netData = (ctx, segs) => { // segs: массивы по 12 чисел
    const w = 170, h = Math.max(1, Math.ceil(segs.length / w)), a = new Float32Array(w * 3 * h * 4); segs.forEach((v, i) => a.set(v, i * 12));
    return ctx.data(w * 3, h, a);
  };

  // --- Делящиеся клетки ----------------------------------------------------------------------------------
  const MOST = 96;
  push({ id: 'mitosis', name: 'Делящиеся клетки', group: 'micro', duration: 48 }, {
    look: [FRAG + NOISE + `uniform sampler2D uState; uniform float uCount; uniform vec3 uView;
      void main(){ vec2 p = uView.xy + UV*uView.z; float d1 = 9., d2 = 9.; vec4 A, B; float open = 0.; p += .012*vec2(noise(vec3(p*5., uTime*.35)), noise(vec3(p*5. + 9., uTime*.35)));
        for (int i = 0; i < int(uCount); i++) { vec4 a = texelFetch(uState, ivec2(i, 0), 0), b = texelFetch(uState, ivec2(i, 1), 0); // a: два центра, b: радиус, деление 0..1, цвет, рождение
          float u = length(p - a.xy), v = length(p - a.zw), k = b.x*.9*(1. - b.y*.75) + .001, h = max(k - abs(u - v), 0.)/k, d = min(u, v) - h*h*k*.25 - b.x; if (d < d1) { d2 = d1; d1 = d; A = a; B = b; } else d2 = min(d2, d); }
        float px = uView.z/uRes.y, gap = (d2 - d1)*.5, edge = min(-d1, gap), in_ = smoothstep(0., .012, edge); edge = max(edge, 0.);
        vec3 back = palette(uPhase + .05)*(.05 + .03*fbm(p*1.2 + uSeed, uTime*.05, 4)) + bright(uPhase + .3)*.05*exp(-max(d1, 0.)*7.); if (hash3(vec3(floor(p*34.), 3.)).z < .04) back += bright(uPhase + .35)*.03*smoothstep(.4, .1, length(fract(p*34.) - .5));
        float grain = fbm(p*16. + B.z*50., uTime*.15, 4), hue = uPhase + .2 + .22*B.z; vec3 c = palette(hue)*(.1 + .1*grain) + bright(hue + .08)*(.03 + .34*exp(-edge*30.) + .16*exp(-edge*110.));
        // мелкие органеллы
        vec2 g = p*46. + 3.*grain, gi = floor(g); vec3 gh = hash3(vec3(gi, B.z*99.)); c += bright(hue + .4)*.2*step(gh.z, .3)*smoothstep(.22, .05, length(g - gi - .3 - .4*gh.xy))*smoothstep(.03, .08, edge);
        // ядра: перед делением оболочка тает, хромосомы собираются в полоску и расходятся
        vec2 axis = A.zw - A.xy; float L = length(axis); axis = L > 1e-4 ? axis/L : vec2(cos(B.z*40.), sin(B.z*40.)); vec2 mid = .5*(A.xy + A.zw), q = p - mid; float x = dot(q, axis), y = dot(q, vec2(-axis.y, axis.x)), s = B.y, half_ = .5*L;
        vec2 u = p - (x < 0. ? A.xy : A.zw); float R = B.x*.4, calm = 1. - smoothstep(.0, .12, s) + smoothstep(.72, .95, s), nr = length(u)/R;
        vec3 nuc = bright(hue + .45); c = mix(c, palette(hue + .45)*.3 + nuc*(.1 + .25*max(noise(vec3(u/R*3.2, B.z*30.)) + .2, 0.) + .3*smoothstep(.75, 1., nr)), smoothstep(1., .9, nr)*min(calm, 1.)); c += nuc*.5*exp(-pow(length(u - R*.3*vec2(sin(B.z*50.), cos(B.z*50.)))/R*4.5, 2.))*min(calm, 1.);
        float act = smoothstep(.05, .2, s)*(1. - smoothstep(.75, .92, s)); if (act > 0.) { float off = max(half_ - .12*B.x, 0.), xx = abs(x) - off, w = R*1.05; float arms = smoothstep(.075, .0, abs(xx + .16*abs(sin(y/R*7.))*R*sign(off))/B.x)*smoothstep(w, w*.8, abs(y))*(.55 + .45*sin(y/R*21.));
          float pole = half_ + R*.9, f = y/max(sqrt(max(1. - x*x/(pole*pole), 0.)), .05)/R; c += bright(hue + .2)*.17*act*smoothstep(.35, .5, .5 + .5*sin(f*17.))*step(abs(f), 1.1)*step(abs(x), pole); c += nuc*arms*act*1.1; }
        c = mix(back, c, in_); outColor = vec4(c*(1.1 - .35*dot(UV,UV)), 1.); }`],
    grow: [FRAG + BICUBIC + 'uniform sampler2D uTex; void main(){ vec2 q = gl_FragCoord.xy/uRes; vec3 a = texture(uTex, q).rgb, b = bicubic(uTex, q).rgb; outColor = vec4(max(a + (a - b)*.6, 0.), 1.); }'],
  }, (ctx, s) => {
    const a = new Float32Array(MOST * 2 * 4), uState = ctx.data(MOST, 2, a), small = ctx.sized(0.6), LIFE = s.knob('life', 7), mess = s.knob('mess', 0.3), R0 = 0.16;
    const make = (x, y, age) => ({ x, y, u: x, v: y, age, life: LIFE * (1 + (s.rand() - 0.5) * mess), hue: s.rand(), turn: s.rand() * 6.28 });
    let cells = [make(0, 0, 3)], born = 0; const view = [0, 0, 0.95];
    return {
      step() {
        for (const c of cells) c.age += 1 / 60;
        for (const c of [...cells]) if (c.age > c.life) {
          if (cells.length >= MOST) { c.age = 0; c.life = 1e9; continue; }
          const n = make(c.u, c.v, 0), k = { ...make(c.x, c.y, 0), hue: (c.hue + s.rand() * 0.16 - 0.08 + 1) % 1 }; n.hue = (c.hue + s.rand() * 0.16 - 0.08 + 1) % 1; cells.splice(cells.indexOf(c), 1, k, n); born++;
        }
        // расталкивание: у делящейся клетки два центра на растущем расстоянии
        const P = [];
        for (const c of cells) {
          const f = Math.min(1, c.age / c.life), split = Math.max(0, (f - 0.62) / 0.38); c.split = c.life > 1e8 ? 0 : split; c.r = R0 * (0.8 + 0.2 * Math.min(1, c.age / 2.5)) * (1 - 0.2 * split * split);
          const want = 1.7 * R0 * Math.pow(Math.max(0, (split - 0.35) / 0.65), 1.3), dx = c.u - c.x || Math.cos(c.turn) * 1e-5, dy = c.v - c.y || Math.sin(c.turn) * 1e-5, l = Math.hypot(dx, dy), k = (want - l) * 0.5 / l;
          if (!c.split) { const mx = (c.x + c.u) / 2, my = (c.y + c.v) / 2; c.x = c.u = mx; c.y = c.v = my; } else { c.x -= dx * k; c.y -= dy * k; c.u += dx * k; c.v += dy * k; }
          P.push([c, 'x', 'y', c.r]); if (c.split) P.push([c, 'u', 'v', c.r]);
        }
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
          const [A, ax, ay, ar] = P[i], [B, bx, by, br] = P[j]; if (A === B) continue;
          const dx = B[bx] - A[ax], dy = B[by] - A[ay], l = Math.hypot(dx, dy) || 1e-6, need = (ar + br) * 0.93, pull = l < need ? (l - need) * 0.16 : l < need * 1.25 ? (l - need) * 0.004 : 0;
          if (!pull) continue; const x = dx / l * pull, y = dy / l * pull; A[ax] += x; A[ay] += y; B[bx] -= x; B[by] -= y; if (!A.split) { A.u = A.x; A.v = A.y; } if (!B.split) { B.u = B.x; B.v = B.y; }
        }
        let mx = 0, my = 0, far = 0; for (const c of cells) { mx += (c.x + c.u) / 2 / cells.length; my += (c.y + c.v) / 2 / cells.length; }
        for (const c of cells) far = Math.max(far, Math.hypot(c.x - mx, c.y - my), Math.hypot(c.u - mx, c.v - my));
        [mx, my, Math.min(2.6, Math.max(0.8, 1.55 * far + 0.62))].forEach((v, i) => { view[i] += (v - view[i]) * 0.02; });
      },
      draw(out) {
        cells.forEach((c, i) => { a.set([c.x, c.y, c.u, c.v], i * 4); a.set([c.r || R0, c.split || 0, c.hue, c.age], (MOST + i) * 4); });
        ctx.write(uState, a); ctx.run('look', small, { uCount: cells.length, uView: view, uSeed: s.seed }, { uState }); ctx.run('grow', out.color, {}, { uTex: small });
      },
      facts: () => [`клеток: ${cells.length}`, `делений произошло: ${born}`],
    };
  });

  // --- Нейроны: импульс бежит по отростку и будит соседей ----------------------------------------------------
  push({ id: 'neurons', name: 'Нейронная сеть мозга', group: 'micro', duration: 52, turns: true }, {
    back: [FRAG + NOISE + 'void main(){ vec2 u = UV; float f = fbm(u*1.6 + uSeed + uTime*.01, uTime*.03, 5); outColor = vec4(palette(uPhase + .05 + .2*f)*(.035 + .07*max(f + .2, 0.)) + .001, 1.); }'], ...KIT.netPrograms,
  }, (ctx, s) => {
    const R = (a, b) => a + s.rand() * (b - a), N = s.knob('many', 30), mess = s.knob('mess', 0.24), SPEED = 1.5, seg = [], body = [];
    for (let i = 0, tries = 0; i < N && tries < 4000; tries++) { const p = [R(-3.4, 3.4), R(-1.9, 1.9), R(-2.2, 2.2)]; if (body.every((b) => Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]) > 0.85)) { body.push(p); i++; } }
    const n = body.length, hue = body.map(() => 0.25 + s.rand() * 0.35), links = [];
    const add = (a, ra, b, rb, d0, d1, i) => seg.push([...a, ra, ...b, rb, d0, d1, hue[i], i]);
    const grow = (i, p, d, r, way, depth) => {
      for (let k = 0; k < 60 && r > 0.0022; k++) {
        d = V.norm(V.add(d, [R(-1, 1), R(-1, 1), R(-1, 1)], mess)); const l = 0.055, q = V.add(p, d, l), r2 = r * 0.955;
        add(p, r, q, r2, way, way + l, i); p = q; way += l; r = r2;
        if (depth < 4 && s.rand() < 0.1) { grow(i, p, V.norm(V.add(d, [R(-1, 1), R(-1, 1), R(-1, 1)], 0.9)), r * 0.8, way, depth + 1); r *= 0.85; }
      }
    };
    body.forEach((p, i) => {
      add(p, 0.075, p, 0.075, 0, 0, i);
      for (let k = 0, m = 4 + Math.floor(R(0, 3)); k < m; k++) { const d = V.norm([R(-1, 1), R(-1, 1), R(-1, 1)]); add(p, 0.055, V.add(p, d, 0.12), 0.022, 0, 0.12, i); grow(i, V.add(p, d, 0.12), d, 0.02, 0.12, 0); }
      // аксон к двум-трём не самым далёким соседям
      const near = body.map((q, j) => [Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), j]).filter(([, j]) => j !== i).sort((a, b) => a[0] - b[0]).slice(0, 7);
      for (let k = 0; k < 3; k++) {
        const [l, j] = near.splice(Math.floor(s.rand() * near.length), 1)[0], b = body[j], c = V.add(V.add(p, V.add(b, p, -1), 0.5), [R(-1, 1), R(-1, 1), R(-1, 1)], l * 0.35); let a = p, way = 0;
        for (let m = 1; m <= 36; m++) { const u = m / 36 * 0.95, v = 1 - u, q = [0, 1, 2].map((x) => v * v * p[x] + 2 * u * v * c[x] + u * u * b[x] + 0.012 * Math.sin(m * 1.3 + x * 2 + i)), g = Math.hypot(...V.add(q, a, -1)); add(a, 0.0075, q, m === 36 ? 0.02 : 0.0075, way, way + g, i); way += g; a = q; }
        links.push([i, j, way / SPEED]);
      }
    });
    const uState = KIT.netData(ctx, seg), fires = new Float32Array(n * 4).fill(-99), uFire = ctx.data(n, 1, fires), charge = new Float32Array(n), rest = new Float32Array(n).fill(-9); let mail = [], total = 0;
    const fire = (i, t) => { if (t - rest[i] < 1.1) return; rest[i] = t; charge[i] = 0; total++; fires.copyWithin(i * 4 + 1, i * 4, i * 4 + 3); fires[i * 4] = t; for (const [a, b, d] of links) if (a === i) mail.push([t + d, b]); };
    const a0 = s.rand() * 6.28, way = s.rand() < 0.5 ? -1 : 1;
    return {
      step(t) {
        for (let i = 0; i < n; i++) { charge[i] *= 0.988; if (s.rand() < s.knob('wake', 0.0011)) fire(i, t); }
        const due = mail.filter((m) => m[0] <= t); mail = mail.filter((m) => m[0] > t); for (const [, j] of due) { charge[j] += 0.62; if (charge[j] > 1) fire(j, t); }
      },
      draw(out) {
        const t = s.age - s.lag, a = a0 + way * t * 0.045, D = 4.6 - 2.1 * Math.min(1, t / 40), cam = [Math.sin(a) * D, 0.5 * Math.sin(t * 0.07 + a0), Math.cos(a) * D], F = frameOf(V.norm(V.add([0.5 * Math.sin(t * 0.05), 0, 0], cam, -1)), [0, 1, 0]).mat, eye = KIT.orbit(s.view, cam, F);
        ctx.write(uFire, fires); ctx.run('back', out.color, { uSeed: s.seed });
        ctx.run('net', out.color, { uCam: eye.cam, uRot: { mat3: eye.mat }, uFov: 1.05, uFog: 0.22, uRun: SPEED, uSolid: 0, uTail: 4.5 }, { uState, uFire }, { blend: 'over', tris: seg.length * 6 });
      },
      facts: () => [`нейронов ${n}, связей ${links.length}`, `импульсов с начала показа: ${total}`],
    };
  });

  // --- Поле ресничек: каждая машет чуть позже соседки, и по полю бегут волны ----------------------------------------------
  // Ряды идут от дальнего к ближнему, поэтому ближние реснички закрывают дальние без сортировки
  push({ id: 'cilia', name: 'Поле ресничек', group: 'micro', duration: 50 }, {
    back: [FRAG + `uniform float uHor; void main(){ float y = UV.y - uHor; vec3 c = mix(palette(uPhase + .12)*.05, palette(uPhase + .02)*.035, smoothstep(0., .5, y)); c += bright(uPhase + .4)*.07*exp(-y*y*45.); outColor = vec4(c*(y < 0. ? 1. + max(y, -.4)*1.6 : 1.), 1.); }`],
    hair: [FRAG + `in vec2 vAt; in vec3 vInfo; void main(){ float d = abs(vAt.y), s = vAt.x, a = smoothstep(1., .45, d + 2.5*max(s - .93, 0.)/.07*.4); vec3 h = bright(uPhase + vInfo.x), body = (palette(uPhase + vInfo.x)*.55 + h*.18)*(.05 + .95*s*s); vec3 c = body*(1.15 - .75*d*d) + h*vInfo.y*pow(s, 5.)*(.9 + 1.4*uBass); c = mix(palette(uPhase + .12)*.05 + bright(uPhase + .4)*.07, c, vInfo.z); a *= smoothstep(0., .25, vInfo.z)*min(1., s*6. + .15); outColor = vec4(c*a, a); }`,
      HEAD + NOISE + `uniform vec3 uCam, uWay; uniform vec4 uGrid; uniform mat3 uRot; uniform float uFov, uLong; out vec2 vAt; out vec3 vInfo;
      void main(){ int seg = int(uGrid.z), id = gl_VertexID/(seg*6), v = gl_VertexID % (seg*6), k = v/6, e = v % 6, nx = int(uGrid.x), nz = int(uGrid.y); float S = uGrid.w; gl_Position = vec4(9,9,0,1); vAt = vec2(0); vInfo = vec3(0);
        vec2 cell = vec2(float(id % nx - nx/2) + floor(uCam.x/S), float(nz - 1 - id/nx) + floor(uCam.z/S) - 2.); vec3 h = hash3(vec3(cell, 3.)); vec2 root = (cell + .5 + (h.xy - .5)*.95)*S; vec3 A = vec3(root.x, 0., root.y), V0 = (A - uCam)*uRot; if (V0.z < -.3 || abs(V0.x) > (V0.z + 1.2)*uFov*1.1) return;
        float n = noise(vec3(root*.35, uTime*.05)), n2 = noise(vec3(root*.9, 9. + uTime*.08)), ph = dot(root, uWay.xy)*uWay.z - uTime*3.1 + uMess*n + .5*h.z, dir = 1.2*n2; float long_ = uLong*(.75 + .35*h.z + .25*n); vec2 D = normalize(rot(dir)*uWay.xy);
        float beat = sin(ph), ds = 1./float(seg); vec3 P = A, Q = A; int want = (e == 1 || e == 2 || e == 4) ? k + 1 : k; vec3 T = vec3(0,1,0); // быстрый прямой взмах, медленный изогнутый возврат
        for (int i = 0; i < seg; i++) { float s = (float(i) + .5)*ds, th = .35 + .75*beat + 1.5*s*sin(ph - 1.1 - 1.3*s)*(.65 - .35*beat); vec3 dirv = vec3(D.x*sin(th), cos(th), D.y*sin(th)); if (i < want) { P += dirv*ds*long_; T = dirv; } }
        float s = float(want)*ds; vec3 c = (P - uCam)*uRot, t = T*uRot; if (c.z < .06) return; vec2 p = c.xy/(c.z*uFov), q = (c.xy + t.xy*.02)/((c.z + t.z*.02)*uFov) - p; q = length(q) > 1e-6 ? normalize(q) : vec2(0,1); float r = (.017 - .011*s)/(c.z*uFov), side = (e == 2 || e == 4 || e == 5) ? 1. : -1.; r = max(r, .9/uRes.y);
        p += vec2(-q.y, q.x)*r*side; gl_Position = vec4(p*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); vAt = vec2(s, side); vInfo = vec3(.18 + .22*n + .12*beat + .1*h.z, .12 + .9*smoothstep(.35, 1., beat), exp(-pow(c.z*.17, 2.2))*smoothstep(.06, .5, c.z)); }`],
    dust: [FRAG + 'in vec4 vC; void main(){ vec2 q = gl_PointCoord*2. - 1.; float d = dot(q, q); if (d > 1.) discard; outColor = vec4(vC.rgb*(exp(-d*5.) - .006)*vC.a, 0.); }',
      HEAD + NOISE + `uniform vec3 uCam, uWay; uniform mat3 uRot; uniform float uFov, uLong; out vec4 vC; void main(){ vec3 h = hash3(vec3(gl_VertexID, 2., 5.)), g = hash3(vec3(gl_VertexID, 8., 1.)); vec3 b = vec3(7., 1.3, 8.), p = vec3(h.x*b.x, uLong*1.05 + h.y*h.y*b.y, h.z*b.z); p.xz += uWay.xy*uTime*(.22 + .2*g.x); p.xz = mod(p.xz - uCam.xz + b.xz*vec2(.5, .02), b.xz) - b.xz*vec2(.5, .02) + uCam.xz; p.y += .07*sin(uTime*(.5 + g.y) + g.z*6.);
        vec3 c = (p - uCam)*uRot; gl_Position = vec4(9,9,0,1); vC = vec4(0); if (c.z < .15) return; gl_Position = vec4(c.xy/(c.z*uFov)*2.*vec2(uRes.y/uRes.x, 1.), 0., 1.); float r = (.012 + .02*g.x*g.x)*uRes.y/(c.z*uFov); gl_PointSize = clamp(r*2., 2., uRes.y*.09); vC = vec4(bright(uPhase + .4 + .25*g.y), .7*exp(-c.z*.3)*smoothstep(.15, .7, c.z)); }`],
  }, (ctx, s) => {
    const NX = 170, NZ = 130, SEG = 7, S = 0.062, a0 = s.rand() * 6.28, turn = (s.rand() < 0.5 ? 1 : -1) * (0.5 + s.rand() * 0.9), way = [Math.sin(turn), Math.cos(turn), 3.2 + s.rand() * 2.2], long = 0.42 + s.rand() * 0.14, x0 = s.rand() * 300;
    return {
      draw(out) {
        const t = s.age, cam = [x0 + 0.5 * Math.sin(t * 0.06 + a0), 1.05 + 0.24 * Math.sin(t * 0.08 + a0), t * 0.13], pitch = -0.48 + 0.1 * Math.sin(t * 0.07 + a0), F = frameOf(V.norm([0.16 * Math.sin(t * 0.05 + a0), pitch, 1]), [0.05 * Math.sin(t * 0.09), 1, 0]).mat, view = { uCam: cam, uRot: { mat3: F }, uFov: 1.05, uWay: [way[0], way[1], s.knob('wave', way[2])], uLong: long };
        ctx.run('back', out.color, { uHor: -pitch / 1.05 });
        ctx.run('hair', out.color, { ...view, uGrid: [NX, NZ, SEG, S] }, {}, { blend: 'over', tris: NX * NZ * SEG * 6 });
        ctx.run('dust', out.color, view, {}, { blend: 'add', points: 260 });
      },
      facts: () => [`ресничек на поле: ${(NX * NZ).toLocaleString('ru')}`, `длина волны — около ${Math.round(6.283 / s.knob('wave', way[2]) / S)} ресничек`],
    };
  });

  // --- Колония бактерий: бактерии едят и размножаются, еда медленно подтекает издалека ----------------------------
  // x — бактерии, y — еда, z — когда клетку заняли, w — подвижность в этом месте
  grid({ id: 'colony', name: 'Колония бактерий', group: 'micro', duration: 50, h: 420, rate: 2.7, relief: 0.012,
    params: (s) => ({ uFood: 0.66 + s.rand() * 0.2, uMany: 1 + Math.floor(s.rand() * 4) }),
    init: `uniform float uFood, uMany; void main(){ seedRandom(); vec2 p = UV; float b = 0.; for (int i = 0; i < int(uMany); i++) { vec3 h = hash3(vec3(float(i), uSeed*50.)); vec2 c = uMany < 1.5 ? vec2(0) : vec2((float(i) + .5)/uMany*1.5 - .75, .5*h.y - .25); b = max(b, smoothstep(.02, .012, length(p - c))); } outColor = vec4(b, uFood, b*.01, .0); outColor.w = 2.2*(.35 + 1.3*rnd())*(1. + .9*noise(vec3(gl_FragCoord.xy*.05, 7.))); }`,
    step: `void main(){ BEGIN float flow = 0., food = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; vec4 a = at(x,y); float k = x*y == 0 ? .6667 : .16667; // углы тоже считаем, иначе вырастет крест
        flow += k*.5*(c.w*c.x*c.y + a.w*a.x*a.y)*(a.x - c.x); food += k*(a.y - c.y); }
      float eat = c.x*c.y; c.x = max(c.x + .19*(flow + eat), 0.); c.y = max(c.y + .19*(food - eat), 0.); if (c.z == 0. && c.x > .08) c.z = uTime + .01; outColor = c; }`,
    look: `uniform float uFood; void main(){ vec2 q = .5 + (gl_FragCoord.xy/uRes - .5)*.97; vec4 c = bicubic(uTex, q); float b = 1. - exp(-c.x*.9), in_ = smoothstep(.04, .3, c.x), when = c.z/max(c.x > .05 ? 1. : 1e3, 1.), live = clamp(c.x*c.y*7., 0., 1.), food = clamp(c.y/uFood, 0., 1.);
      outColor = vec4(b*.9, mix(uPhase + .55, uPhase + .08 + c.z*.016 + .12*b, in_), mix(.03 + .07*food, .3 + .75*b, in_), live*(.6 + .6*uBass) + .12*in_*b); }`,
    facts: (p, t) => [`колоний вначале: ${p.uMany}`, `еды в чашке: ${Math.round(p.uFood * 100)} % — чем её меньше, тем тоньше ветви`] });

  // --- Жидкие кристаллы: палочки молекул равняются на соседей, а поток их сбивает -------------------------------------
  // xy — направление палочек (удвоенный угол), zw — скорость потока
  grid({ id: 'liquid-crystal', name: 'Жидкие кристаллы', group: 'micro', duration: 50, h: 330, rate: 5, warm: 700, relief: 0.012,
    params: (s) => ({ uPush: 0.45 + s.rand() * 0.6, uWaves: 1.2 + s.rand() * 1.6 }),
    init: 'void main(){ vec2 p = gl_FragCoord.xy/uRes.y*5. + uSeed; float a = 9.*noise(vec3(p, 1.)) + 5.*noise(vec3(p*2.3, 4.)); outColor = vec4(cos(a), sin(a), 0., 0.); }',
    step: `uniform float uPush; void main(){ BEGIN vec4 r = at(1,0), l = at(-1,0), u = at(0,1), d = at(0,-1);
      vec2 v = c.zw, back = (gl_FragCoord.xy - v*.5)/uRes; vec2 q = texture(uTex, back).xy, lap = r.xy + l.xy + u.xy + d.xy - 4.*c.xy;
      float turn = .25*((r.w - l.w) - (u.z - d.z)), ex = .25*((r.z - l.z) - (u.w - d.w)), ey = .25*((r.w - l.w) + (u.z - d.z)); // вращение и растяжение
      q += .5*(.42*lap + .07*q*(1. - dot(q,q)) + 2.*turn*vec2(-q.y, q.x) + .8*vec2(ex, ey));
      vec2 push = -uPush*.5*vec2((r.x - l.x) + (u.y - d.y), (r.y - l.y) - (u.x - d.x)), slow = .25*(r.zw + l.zw + u.zw + d.zw); v = clamp(mix(slow, push, .03), -1.5, 1.5); float n = length(q); q *= min(1., 1.1/max(n, 1e-5)); outColor = vec4(q, v); }`,
    look: `uniform float uWaves; void main(){ vec4 c = bicubic(uTex, gl_FragCoord.xy/uRes); float a = atan(c.y, c.x + 1e-5), S = min(length(c.xy), 1.), x = .5 - .5*cos(2.*a - uTime*.25); // вид через два поляризатора
      float hue = uPhase + .15 + .16*uWaves*sin(a + uTime*.05) + .12*S; float core = 1. - smoothstep(.0, .55, S); outColor = vec4(.6*x*S, hue, .05 + .85*x*S, .3*x*x*x*S*(1. + uBass) + .55*core*core); }`,
    facts: () => ['яркие точки — места, где палочки не могут договориться о направлении', 'такие точки рождаются парами и парами же исчезают'] });

  // --- Диатомеи ----------------------------------------------------------------------------------------------------------
  plate({ id: 'diatoms', name: 'Диатомовые водоросли', group: 'micro', duration: 48, part: 0.75,
    params: (s) => ({ uMix: s.rand() * 50 }),
    body: `uniform float uMix;
      vec4 one(vec2 p, vec3 h, float R, float soft){ // цвет и плотность одной створки
        float kind = floor(h.x*6.), n = 3. + floor(h.y*4.), a, r, f, rim; vec2 q = p/R; float pore, ribs = 0., px = soft/R;
        if (kind < 2.) { r = length(q); a = atan(q.y, q.x); f = 1. - r; float rows = 9. + floor(h.z*5.), k = floor(r*rows), m = max(floor((k + .5)*6.2831853*.9), 1.); vec2 g = vec2(fract(a/6.2831853*m + .5*mod(k, 2.)) - .5, fract(r*rows) - .5)*vec2((k + .5)*6.2831853/m, 1.); pore = length(g); if (kind > .5) ribs = pow(.5 + .5*cos(a*floor(8. + h.z*14.)), 12.)*smoothstep(.3, .9, r); }
        else if (kind < 4.) { q *= mat2(1., 0., 0., 2.6 + 1.6*h.y); float wav = kind > 2.5 ? .16*cos(q.x*6.) : 0.; f = 1. - pow(abs(q.x), 2.6) - pow(abs(q.y)/(1. + wav), 2.); f *= .5; r = 1. - f; vec2 g = vec2(q.x*(24. + 10.*h.z), q.y*6.); g.x += g.y*g.y*.03*sign(q.x); pore = length(vec2(fract(g.x) - .5, (fract(g.y) - .5)*.7)); ribs = smoothstep(.09, .03, abs(q.y)); a = q.x; }
        else { a = atan(q.y, q.x); float s = kind > 4.5 ? n + 1. : n, w = cos(a*s)*(kind > 4.5 ? .3 : .13); r = length(q)/(.82 + w); f = 1. - r; vec2 g = q*13.; g.x += .5*mod(floor(g.y/.866), 2.); g.y /= .866; pore = length((fract(g) - .5)*vec2(1., .866)); ribs = smoothstep(.06, .02, abs(sin(a*s*.5))*r)*.7; }
        float in_ = smoothstep(-px, px, f); rim = exp(-abs(f - .05)*28.); float blur = smoothstep(.02, .16, px), dots = mix(smoothstep(.36 + px*4., .22, pore), .35, blur)*smoothstep(.06, .14, f);
        float hue = uPhase + .2 + .55*r*.6 + .3*h.z + .05*sin(a*2. + uTime*.2); vec3 c = palette(hue)*.09 + bright(hue + .1)*(dots*.42 + rim*.55 + ribs*.4*(1. - blur)); c += bright(hue + .35)*.12*exp(-r*r*7.); return vec4(c, in_); }
      void main(){ vec2 u = UV; vec3 c = palette(uPhase + .02)*.05*(1. - .6*dot(u,u)) + .002;
        for (int L = 0; L < 4; L++) { float z = float(L), S = L == 0 ? .28 : L == 1 ? .42 : L == 2 ? .62 : 1.15, soft = L == 0 ? .012 : L == 1 ? .004 : L == 2 ? 1.2/uRes.y : .035; vec2 p = rot(.3*z + uTime*.006*(z - 1.5))*u + vec2(uTime*.006*(z + 1.), uTime*.0035*z) + uSeed*(z + 1.) + uMix; vec2 g = floor(p/S);
          for (int k = 0; k < 9; k++) { vec2 i = g + vec2(k % 3 - 1, k / 3 - 1); vec3 h = hash3(vec3(i, z + 3.)), e = hash3(vec3(i, z + 30.)); if (e.z < (L == 3 ? .72 : uFew)) continue; vec2 q = p - (i + .5 + .34*(e.xy - .5))*S; float R = S*(.26 + .2*h.y); if (dot(q,q) > R*R*1.75) continue;
            q = rot(e.x*6.28 + uTime*.05*(e.y - .5) + .1*sin(uTime*.3 + e.x*9.))*q; vec4 o = one(q, h, R, soft); float fade = L == 0 ? .3 : L == 1 ? .6 : L == 2 ? 1. : .3; c = mix(c, c*.35 + o.rgb*fade*(1. + .5*uBass), o.a*(L == 3 ? .5 : .9)); } }
        outColor = vec4(c, 1.); }`,
    facts: () => ['рисунок пор помогает узнать вид', 'свет падает сбоку, как в тёмнопольном микроскопе'] });

  // --- Кристаллы в поляризованном свете -------------------------------------------------------------------------------------
  const SEEDS = 34;
  plate({ id: 'polarized', name: 'Кристаллы под микроскопом', group: 'micro', duration: 48, part: 0.75,
    params(s) {
      const v = []; for (let i = 0; i < SEEDS; i++) v.push((s.rand() - 0.5) * 2.1, (s.rand() - 0.5) * 1.25, i < 2 ? s.rand() * 1.5 : Math.pow(s.rand(), 0.8) * 24, 0.75 + s.rand() * 0.5);
      return { uGerm: { vec4: v }, uSpeed: 0.026 + s.rand() * 0.012, uThick: 500 + s.rand() * 500, uBand: s.rand() < 0.5 ? 0 : 1 };
    },
    body: `uniform vec4 uGerm[${SEEDS}]; uniform float uSpeed, uThick, uBand;
      vec3 inter(float d){ vec3 s = sin(3.14159265*d/vec3(640., 540., 445.)); return s*s; } // цвета двойного лучепреломления
      void main(){ vec2 u = UV*(1.02 - .003*uTime), w = u + .012*vec2(noise(vec3(u*9., 1.)), noise(vec3(u*9., 5.))); float best = 1e9, next = 1e9; int id = 0; vec2 q;
        for (int i = 0; i < ${SEEDS}; i++) { vec2 d = w - uGerm[i].xy; float a = atan(d.y, d.x), v = uSpeed*uGerm[i].w*(1. + .05*cos(a*3. + float(i))), t = uGerm[i].z + length(d)/v; if (t < best) { next = best; best = t; id = i; q = u - uGerm[i].xy; } else next = min(next, t); }
        float f = float(id), r = length(q), a = atan(q.y, q.x); vec3 h = hash3(vec3(f, 2., 5.)); float needle = fbm(vec2(a*(9. + 14.*h.x), r*3.5) + f*7., f, 5), fine = noise(vec3(a*70., r*9., f)); a += .55*needle + .12*fine;
        float turn = uTime*.12, x = sin(2.*(a - turn)); x *= x; float front = uTime + uNeedle*needle - best, on = smoothstep(0., .25, front), d = uThick*(.55 + .8*h.y) + 330.*needle + 420.*r + 90.*fine; if (uBand > .5) d += 150.*sin(r*(70. + 60.*h.z) + 3.*needle);
        vec3 tint = bright(uPhase + .2 + .5*h.z), c = inter(d)*(x*.88 + .035); c = mix(c, c*tint*1.5, .35); float seam = smoothstep(0., .35, next - best); c *= .35 + .65*seam; c *= .75 + .5*fine;
        vec3 melt = palette(uPhase + .05)*.03 + .003; c = mix(melt, c, on) + tint*.55*exp(-pow(front*2.2, 2.)); outColor = vec4(c*1.05, 1.); }`,
    facts: () => ['плёнка вещества застывает между двумя скрещёнными поляризаторами', 'тёмные кресты поворачиваются вместе с поляризаторами'] });
})();
