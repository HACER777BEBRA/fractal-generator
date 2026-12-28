// Шум: картинка целиком считается формулой в каждой точке.
(function () {
  'use strict';
  const { FRAG, NOISE, LIT, BICUBIC } = KIT;

  // Формула пишет высоту и цвет, общий проход LIT добавляет рельеф
  const relief = (id, name, amount, body) => SCENES.push({
    id, name, group: 'noise', duration: 45,
    programs: { field: [FRAG + NOISE + body], lit: [LIT] },
    create: (ctx, s) => ({
      draw(out) {
        ctx.run('field', out.g, { uSeed: s.seed });
        ctx.run('lit', out.color, { uRelief: amount }, { uG: out.g });
      },
    }),
  });
  // Формула сразу пишет свет
  const direct = (id, name, body) => SCENES.push({
    id, name, group: 'noise', duration: 45,
    programs: { field: [FRAG + NOISE + body] },
    create: (ctx, s) => ({ draw(out) { ctx.run('field', out.color, { uSeed: s.seed }); } }),
  });

  relief('warp', 'Искажённый шум', 0.28, `
    void main(){
      vec2 p = UV*uZoom*(1.7 - .4*sin(uTime*.05)) + uSeed; float t = uTime*.045;
      vec2 q = vec2(fbm(p, t, 5), fbm(p + 5.2, t + 1.3, 5));
      vec2 r = vec2(fbm(p + uFold*q + 1.7, t*1.6, 5), fbm(p + uFold*q + 8.3, t*1.4, 5));
      float f = fbm(p + 1.06*uFold*r, t, 6);
      outColor = vec4(f, uPhase + f*1.1 + r.x*.8 + uTime*.006, .55 + 1.3*length(q) + .8*f,
                      .5*pow(clamp(r.y*1.6 + .1, 0., 1.), 2.));
    }`);

  relief('ridged', 'Энергетические жилы', 0.07, `
    void main(){
      vec2 p = UV*uZoom*1.5 + uSeed + uTime*vec2(.02, .013); float t = uTime*.06;
      p += uFold*vec2(fbm(p*1.3, t, 3), fbm(p*1.3 + 9.1, t, 3));
      float s = 0., a = .55, w = 1., e = 0.; vec2 z = p;
      for (int i = 0; i < 6; i++) {
        float v = abs(noise(vec3(z, t + float(i)*3.7))), n = 1. - v*2.2;
        if (i < 4) e += .011*exp2(-.6*float(i))/(v/exp2(float(i)) + .006)*(i == 0 ? 1. : smoothstep(.1, .9, w));
        n = max(n, 0.); n *= n*n;
        s += n*a*w; w = clamp(n*1.8, 0., 1.); z = rot(.7)*z*2.05 + 3.1; a *= .55;
      }
      outColor = vec4(s, uPhase + s*.45 + .3*fbm(p*.7, t, 2) + uTime*.006, .02 + .45*s*s, .55*e*e + .12*e);
    }`);

  relief('voronoi', 'Живые клетки', 0.12, `
    vec2 site(vec2 c){ vec3 h = hash3(vec3(c, 7.)); return .5 + uMess*sin(uTime*(.25 + .35*h.z) + 6.2831*h.xy); }
    vec4 cells(vec2 p){ // расстояние до центра, до стенки, случайные числа клетки
      vec2 n = floor(p), f = p - n, mg, mr; float md = 9.;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(i,j), r = g + site(n + g) - f; float d = dot(r,r); if (d < md) { md = d; mr = r; mg = g; }
      }
      float e = 9.;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
        vec2 g = mg + vec2(i,j), r = g + site(n + g) - f;
        if (dot(mr - r, mr - r) > 1e-5) e = min(e, dot(.5*(mr + r), normalize(r - mr)));
      }
      return vec4(sqrt(md), e, hash3(vec3(n + mg, 3.)).xy);
    }
    void main(){
      vec2 p = UV*uCells + uSeed + uTime*.03; p += .22*vec2(noise(vec3(p*1.4, uTime*.1)), noise(vec3(p*1.4 + 4., uTime*.1)));
      vec4 a = cells(p), b = cells(p*3.1 + 11.);
      float dome = smoothstep(0., .4, a.y), pulse = .5 + .5*sin(uTime*(.3 + a.w) + a.z*30.);
      float vein = exp(-b.y*22.)*(1. - exp(-a.y*9.));
      outColor = vec4(dome + .06*smoothstep(0., .15, b.y), uPhase + a.z*.55 + a.x*.18, .2 + .6*dome,
                      .9*exp(-a.y*34.) + .12*vein + .55*pulse*exp(-a.x*a.x*26.));
    }`);

  // Туманность: облака размытые, их считаем в половинном разрешении, звёзды — в полном
  const LAYERS = (body, end) => `
    void main(){
      vec2 uv = rot(uTime*.012)*UV; vec3 col = vec3(0); float veil = 0., sum = 0.;
      for (int i = 0; i < 5; i++) { // слои непрерывно растут и сменяют друг друга
        float k = fract((float(i) + uTime*.09)/5.), id = float(i) + 5.*floor((float(i) + uTime*.09)/5.);
        float w = sin(3.14159*k); w *= w; float scale = exp2(3.2*(1. - k)) *.55;
        vec2 p = uv*scale + uSeed + hash3(vec3(id, 1., 2.)).xy*40.;
        ${body}
      }
      ${end}
    }`;
  SCENES.push({
    id: 'nebula', name: 'Полёт сквозь туманность', group: 'noise', duration: 45,
    programs: {
      gas: [FRAG + NOISE + LAYERS(`
        vec2 q = vec2(fbm(p, .0, 3), fbm(p + 7.7, 0., 3));
        float d = fbm(p + uFold*q, uTime*.01, 6), dust = fbm(p*1.7 - 1.5*q + 3., 4., 5);
        float gas = pow(clamp(d*1.5 + .42, 0., 1.), 2.6);
        col += w*gas*(palette(uPhase + .5*d + q.x*.9 + .07*id) + .25*bright(uPhase + q.y*.6))*.8*exp(-uDust*max(dust, 0.));
        veil += w*w*(1. - .7*smoothstep(0., .4, dust)); sum += w*w;`,
      'outColor = vec4(col, veil/sum); // a — сколько света звёзд проходит сквозь пыль')],
      stars: [FRAG + NOISE + BICUBIC + 'uniform sampler2D uGas;\n' + `
    vec3 stars(vec2 p, float dens){
      vec2 i = floor(p), f = p - i; vec3 h = hash3(vec3(i, 31.));
      if (h.z > dens) return vec3(0);
      float d = length(f - .2 - .6*h.xy), m = h.z/dens;
      return mix(vec3(.6,.75,1.), vec3(1.,.8,.6), h.x)*(exp(-d*d*900.)*2.5 + exp(-d*22.)*.22)*(1. - m*.85);
    }` + LAYERS('col += w*(stars(p*9., .16) + stars(p*21. + 5., .12)*.6);',
      'vec4 g = bicubic(uGas, gl_FragCoord.xy/uRes); outColor = vec4(g.rgb + col*g.a, 1.);')],
    },
    create(ctx, s) {
      const gas = ctx.sized(0.5);
      return { draw(out) {
        ctx.run('gas', gas, { uSeed: s.seed });
        ctx.run('stars', out.color, { uSeed: s.seed }, { uGas: gas });
      } };
    },
  });

  direct('aurora', 'Северное сияние', `
    float ridge(float x, float s){ return .11*noise(vec3(x*2.2, s, 1.)) + .05*noise(vec3(x*6., s, 2.)) + .015*noise(vec3(x*22., s, 3.)); }
    vec3 sky(vec2 p){
      vec3 c = mix(vec3(.004,.01,.025), vec3(.0008,.0015,.007), smoothstep(-.3, .5, p.y));
      vec2 i = floor(p*70.), f = p*70. - i; vec3 h = hash3(vec3(i, 5.));
      if (h.z < .035) c += vec3(.8,.9,1.)*exp(-dot(f - .5, f - .5)*28.)*(.3 + 18.*(.035 - h.z))*(.75 + .25*sin(uTime*2.*h.x + h.y*40.));
      for (int k = 0; k < 6; k++) {
        float z = float(k), t = uTime*.05, x = p.x*(1. + z*.22) + uSeed.x + z*3.7;
        x += .3*noise(vec3(x*.8, t*2., z)) + .12*noise(vec3(x*2.5, t*4., z + 9.));
        float base = -.12 + z*.07 + uWave*noise(vec3(x*.9, t*1.5, z*5.)) + .2*noise(vec3(x*2.9, t*3., z*5. + 2.)) + .035*noise(vec3(x*9., t*5., z));
        float y = p.y - base; if (y < -.06) continue;
        float len = uTall*(.05 + .2*max(noise(vec3(x*2., t*2., z + 20.)) + .45, 0.)); if (y > 16.*len) continue;
        float on = smoothstep(-.12, .25, noise(vec3(x*.9, t*1.7, z + 40.))); if (on <= 0.) continue;
        float rays = .45 + uRays*noise(vec3(x*16., t*5., z)) + .5*noise(vec3(x*48., t*8., z + 4.));
        float v = smoothstep(-.03, .012, y)*exp(-max(y, 0.)/len)*max(rays, 0.)*on;
        c += v*mix(bright(uPhase + .03*z), bright(uPhase + .33), smoothstep(0., .3, y))*(1.5 - .13*z);
      }
      return c;
    }
    void main(){
      vec2 p = UV; const float shore = -.27; vec3 c;
      if (p.y > shore) c = sky(p);
      else { // отражение в воде
        float d = shore - p.y; vec2 q = vec2(p.x, shore + d*1.35);
        q.x += .012*noise(vec3(p.x*9., d*130./(1. + 5.*d) - uTime*.6, 3.))*(1. + 6.*d);
        c = sky(q)*.42; if (q.y < shore + .035 + ridge(q.x, uSeed.y)*.8) c *= .05;
      }
      float land = shore + .035 + ridge(p.x, uSeed.y)*.8;
      if (p.y > shore && p.y < land) c = vec3(.0008,.0012,.002);
      outColor = vec4(c, 1.);
    }`);
})();
