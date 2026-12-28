// Сны нейросети: остаточная сеть. Каждый слой не считает всё заново, а прибавляет к прошлому небольшую поправку,
// и после каждого слоя мы кладём прозрачный слой краски. Поэтому края соседних планов похожи, но не совпадают.
(function () {
  'use strict';
  const LAYERS = 7;
  // Вход: 4 матрицы, семь слоёв по 4 матрицы, сдвиги 7 × 2, форма плана 2 и оттенок 2 — эти две строки общие для всех слоёв
  DREAM.net({
    id: 'dream-skips', name: 'Сон: акварельные дали', blocks: [[16, 0.6], [16 * LAYERS, 0.5], [2 * LAYERS, 0.7], [2, 0.5], [2, 0.5]],
    params: (s) => ({ uDusk: s.rand() < 0.5 ? 0 : 1, uSpread: 0.06 + s.rand() * 0.08 }),
    body: `uniform float uWild, uDusk, uSpread;
      vec4 wake(vec4 x){ return vec4(sin(x.xy*1.3), tanh(x.zw)); }
      void enter(vec2 u, float r, out vec4 x, out vec4 y){
        vec4 a = vec4(u*uZoom*1.5, r*uZoom - .8, sin(uTime*.19)*.8), b = vec4(cos(uTime*.15)*.8, sin(uTime*.12 + 2.)*.8, sin(u.x*uZoom*2.2 + uTime*.05), cos(u.y*uZoom*2.2 - uTime*.04));
        x = mul(0, a) + mul(4, b); y = mul(8, a) + mul(12, b); }
      // Поправка одного слоя: восемь нейронов смотрят на все восемь прошлых
      void amend(int i, int k, inout vec4 x, inout vec4 y){
        vec4 dx = wake((mul(i, x) + mul(i + 4, y))*uWild + uW[k]), dy = wake((mul(i + 8, x) + mul(i + 12, y))*uWild + uW[k + 1]); x += .4*dx; y += .4*dy; }
      const vec3 PAPER = vec3(1., .97, .92);
      // Краска нужной силы: соседние цвета палитры смешаны так, что яркие важнее, поэтому нет чёрных планов и меньше серых
      vec3 paint(float t){ vec3 s = vec3(.004); for (int i = -1; i < 2; i++) { vec3 c = palette(t + float(i)*.15); float m = max(c.r, max(c.g, c.b)); s += c*m*m*(i == 0 ? 1. : .4); }
        return s/max(s.r, max(s.g, s.b)); }
      void main(){
        vec2 u = sight(); float r = length(UV); bool round_ = uSight > 1.5;
        // На сгибах калейдоскопа угол поворачивает плавно, иначе у лепестков острые изломы
        if (round_) { float g = .45*(1. - cos(6.*atan(u.y, u.x))); u = r*vec2(cos(g), sin(g)); }
        // Зеркало здесь — вода: пейзаж отражается в озере, отражение чуть дрожит
        bool lake = uSight > .5 && !round_; float shore = -.14, deep = lake ? max(shore - UV.y, 0.) : 0.;
        if (lake) u = vec2(UV.x + deep*.16*noise(vec3(UV.x*4., UV.y*38., uTime*.35)), shore + abs(UV.y - shore));
        // Куда «вниз»: в пейзаже к нижнему краю, у озера к берегу, в калейдоскопе к середине
        float down = round_ ? r*1.05 - .52 : lake ? (u.y - shore)*1.55 - .5 : UV.y;
        vec4 x, y, x0, y0; enter(u, r, x, y);
        // Та же сеть в опорной точке: её ответ вычитаем, чтобы один план не закрывал весь кадр
        vec2 mid = round_ ? vec2(.3, .15) : vec2(0., lake ? .1 : 0.); enter(mid, length(mid), x0, y0);
        float wash = fbm(UV*5., 3.7, 4), grain = noise(vec3(UV*170., 1.5));
        vec3 c = mix(paint(uPhase - uSpread), PAPER, .3)*(uDusk > .5 ? .3 : .66)*(1. + .35*(lake ? u.y : UV.y) + .5*wash);
        for (int l = 0; l < ${LAYERS}; l++) { int i = 16 + l*16, k = ${16 + 16 * LAYERS} + l*2; float n = float(l)/${LAYERS - 1}.;
          amend(i, k, x, y); amend(i, k, x0, y0);
          float form = dot(uW[${16 + 18 * LAYERS}], x - .85*x0) + dot(uW[${17 + 18 * LAYERS}], y - .85*y0), tint = dot(uW[${18 + 18 * LAYERS}], x) + dot(uW[${19 + 18 * LAYERS}], y);
          float d = .3*uWild*form/sqrt(1. + .15*form*form) + mix(.4, -.5, n) - down + uBass*.09*(.3 + n) + wash*.02;
          // Расстояние до края плана в долях высоты: у пологих мест ограничиваем снизу
          float e = d/max(length(vec2(dFdx(d), dFdy(d)))*uRes.y, .5), px = 1./uRes.y, in_ = smoothstep(-px, px, e);
          // В одних снах дальние планы светлее ближних, в других наоборот; в глубине плана стоит туман
          float far = mix(1. - n, n, uDusk);
          float hue = uPhase + n*6.*uSpread + tint*.09;
          vec3 ink = mix(paint(hue), PAPER, .04 + .2*far)*(.2 + .5*far);
          ink = mix(ink, mix(paint(hue + .1), PAPER, .22)*(.36 + .42*far), smoothstep(0., .55, d));
          ink *= 1. + .5*wash + .12*grain - .28*exp(-max(e, 0.)*260.) + uBass*.35*exp(-max(e, 0.)*22.);
          c *= 1. - .3*exp(min(e, 0.)*28.)*(1. - in_);
          c = mix(c, max(ink, 0.), in_*.86);
        }
        if (lake) { c *= mix(1., .74 - .25*deep, smoothstep(0., .004, deep)); c *= 1. + .22*exp(-abs(UV.y - shore)*220.); }
        outColor = vec4(max(c, 0.), 1.);
      }`,
    facts: () => [`${LAYERS} слоёв по 8 нейронов, каждый виден отдельным планом`],
  });
})();
