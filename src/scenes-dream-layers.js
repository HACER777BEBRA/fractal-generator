// Сны нейросети: послойная сеть, нейроны трёх характеров.
(function () {
  'use strict';
  // part: 1 — размер полный, но картинка проходит через плавное увеличение: оно сглаживает зубцы на крутых складках рельефа
  // Вход: 6 матриц (2 vec4 → 3), три слоя по 9 матриц, сдвиги 4 × 3, выход 3 матрицы и сдвиг, волна затишья
  DREAM.net({
    id: 'dream-layers', name: 'Сон: слой за слоем', part: 1, relief: 0.12, blocks: [[24, 0.66], [108, 0.5], [12, 0.8], [12, 0.42], [1, 0.3], [1, 1]],
    body: `// У соседних нейронов разный характер: волны, холмы, ступени
      vec4 wake(vec4 x){ return vec4(sin(x.x*1.7), 2.*exp(-x.y*x.y) - 1., tanh(x.z*1.4), cos(x.w*1.7)); }
      void main(){
        // Лишний слой усиления растёт как степень, поэтому причудливость смягчаем, а рисунок заодно чуть укрупняем: иначе на краю шкалы рябь
        vec2 u = sight(); float r = length(u), wild = pow(uWild, .45), zoom = uZoom/sqrt(wild);
        // Складки симметрии скругляем: на жидком металле острый стык выглядит трещиной
        if (uSight > 1.5) { float t = .2618*(1. - cos(atan(u.y, u.x)*6.)*r*r/(r*r + .004)); u = r*vec2(cos(t), sin(t)); } else if (uSight > .5) u.x = sqrt(u.x*u.x + .005);
        vec4 a = vec4(u*zoom*2., r*zoom*1.6 - 1., sin(uTime*.23)), b = vec4(cos(uTime*.17), sin(uTime*.13 + 2.)*.8 + uBass*.5, sin((u.x + u.y)*zoom*2.), 1.);
        vec4 x = wake((mul(0, a) + mul(4, b))*mix(1., wild, .4) + uW[132]), y = wake((mul(8, a) + mul(12, b))*mix(1., wild, .4) + uW[133]), z = wake((mul(16, a) + mul(20, b))*mix(1., wild, .4) + uW[134]), k = uW[157];
        // Сигнал местами слабее: там слои почти не гнут рисунок и остаются крупные спокойные области, а рядом собираются детали
        float busy = smoothstep(-1., 1., sin(dot(k.xy/sqrt(dot(k.xy, k.xy) + .15), u)*(1.6 + uZoom*.9) + k.z*3. + x.x*.8)), gain = wild*mix(.66, 1.04, busy);
        for (int l = 0; l < 3; l++) { int i = 24 + l*36, n = 135 + l*3;
          vec4 p = mul(i, x) + mul(i + 4, y) + mul(i + 8, z), q = mul(i + 12, x) + mul(i + 16, y) + mul(i + 20, z), s = mul(i + 24, x) + mul(i + 28, y) + mul(i + 32, z);
          x = wake(p*gain + uW[n]); y = wake(q*gain + uW[n + 1]); z = wake(s*gain + uW[n + 2]); }
        vec4 o = mul(144, x) + mul(148, y) + mul(152, z) + uW[156];
        // Жилка — линия, где четвёртый ответ равен нулю. Расстояние до неё в пикселях: иначе на крутых местах она тоньше точки и рвётся в пунктир. Где линий было бы слишком густо, они гаснут
        float wide = max(.0014*uRes.y, 1.1), steep = max(length(vec2(dFdx(o.w), dFdy(o.w))), 1e-5), away = abs(o.w)/steep/wide, dense = steep*uRes.y/50., vein = exp(-away*away - abs(o.w)*5.)/(1. + dense*dense);
        // Тёмные цвета палитры поднимаем, а почти чёрные ещё и подсвечиваем, иначе полкадра проваливается
        float hue = uPhase + o.y*.2, lit = .5 + .5*tanh(o.z*1.3), dim = dot(palette(hue), vec3(.3, .5, .2)), fill = max(.2 - dim, 0.)*(.1 + .6*lit);
        outColor = vec4(o.x*mix(.6, .35, busy), hue, (.12 + .88*lit*lit)*min(.62/(dim + .25), 1.7), vein*(.3 + .6*uBass) + fill);
      }`,
    facts: () => ['48 нейронов в четырёх слоях'],
  });
})();
