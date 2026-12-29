// Справка «Признаки» для сцены «Нейровирус»: что умеет вирус сейчас, на что копит и что ещё можно получить.
// Свойства, цены и силу берём из идущей партии, поэтому справка меняется на ходу. Окошко открывает ui.js.
(function () {
  'use strict';
  const { TRAITS, T, cost } = PLAGUE, { icons } = PLAGUE_VIEW, SIZE = 224;
  const num = (v) => v.toLocaleString('ru', { maximumFractionDigits: 1 });
  const GROUPS = [['Пути заражения', 'Как болезнь переходит от человека к человеку и из страны в страну.'], ['Симптомы', 'Одни помогают заражать, другие опасны. Но чем они заметнее, тем раньше встревожатся врачи.'], ['Способности', 'Защищают от климата, лекарств и врачей.']];
  // Что даёт признак — словами: сами числа понятны только внутри правил
  const TEXT = {
    air: ['Заразнее во всех странах', 'Чаще летает самолётами'], air2: ['Ещё заразнее', 'Намного чаще летает самолётами'],
    water: ['Заразнее, особенно в бедных странах', 'Чаще плавает на кораблях'], water2: ['Ещё заразнее в бедных странах', 'Намного чаще плавает на кораблях'],
    touch: ['Немного заразнее везде, заметнее — в бедных странах'], bugs: ['Гораздо заразнее в жарких странах', 'В холодных не помогает'], birds: ['Намного чаще переходит в соседние страны по суше', 'Немного заразнее'],
    cough: ['Немного заразнее', 'Почти незаметен'], sneeze: ['Заразнее', 'Чаще летает самолётами', 'Почти незаметно'], rash: ['Заразнее', 'Немного заметна'],
    sleep: ['Врачи работают медленнее', 'Немного заметна'], fever: ['Немного заразнее', 'Немного опасен для жизни', 'Заметен'], lungs: ['Опасен для жизни', 'Очень заметен'], organs: ['Самый опасный из признаков', 'И самый заметный'],
    cold: ['Холод почти не мешает болезни'], heat: ['Жара почти не мешает болезни'], drug: ['Богатые страны защищены от болезни слабее'],
    shuffle: ['Лекарство делают медленнее', 'Сразу отбрасывает врачей немного назад'], shuffle2: ['Лекарство делают ещё медленнее', 'Снова отбрасывает врачей назад'],
  };

  function build(el) {
    const cards = [], root = el('div', '', 'traits'), total = el('p', '', 'total'), set = (e, text) => { if (e.textContent !== text) e.textContent = text; };
    const card = (t) => {
      const q = TRAITS[t], box = el('article'), canvas = el('canvas'), body = el('div'), state = el('p'), chips = el('ul', '', 'chips'), price = el('li'), power = el('li'), perks = el('ul', '', 'perks');
      canvas.width = canvas.height = SIZE; canvas.setAttribute('aria-hidden', 'true'); chips.append(price, power); perks.append(...TEXT[q.key].map((s) => el('li', s)));
      body.append(el('h4', q.name), state, chips, perks); box.append(canvas, body); cards.push({ t, box, state, price, power, c: canvas.getContext('2d'), look: '' }); return box;
    };
    root.append(total, ...GROUPS.map(([title, note], g) => { const s = el('section'), grid = el('div', '', 'units'); grid.append(...TRAITS.map((q, t) => t).filter((t) => TRAITS[t].group === g).map(card)); s.append(el('h3', title), el('p', note), grid); return s; }));
    return { root, draw(time, sim) {
      const G = sim && sim.game && sim.game(); if (!G) return;
      const goal = G.over || G.has[G.goal] ? T : G.goal; // партия кончилась — копить уже не на что
      set(total, `Получено ${G.order.length} из ${T}. Накоплено очков: ${num(Math.floor(G.dna))}. ${G.over ? 'Партия окончена.' : goal < T ? `Копит на признак «${TRAITS[goal].name}».` : 'Пока решила подождать.'}`);
      for (const k of cards) {
        const { t } = k, q = TRAITS[t], has = !!G.has[t], price = cost(G, t), full = t === goal ? Math.min(1, G.dna / price) : 0, shut = !has && q.need !== undefined && !G.has[q.need];
        set(k.state, has ? `Получен, ${G.order.indexOf(t) + 1}-й по счёту` : t === goal ? `Копит: ${Math.floor(full * 100)} %` : shut ? `Откроется после признака «${TRAITS[q.need].name}»` : 'Ещё не получен');
        k.price.hidden = has; set(k.price, `цена ${num(price)}`); set(k.power, `сила ×${num(G.power[t])}`);
        const look = `${has} ${shut} ${Math.round(full * SIZE)}`; if (look === k.look) continue; k.look = look; // перерисовываем, только когда что-то изменилось
        k.box.className = has ? 'has' : t === goal ? 'goal' : '';
        const { c } = k; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, SIZE, SIZE); if (full) { c.fillStyle = '#8c2f2a'; c.fillRect(0, SIZE * (1 - full), SIZE, SIZE * full); }
        c.setTransform(SIZE * 0.68, 0, 0, SIZE * 0.68, SIZE / 2, SIZE / 2); c.fillStyle = has || t === goal ? '#fff' : shut ? '#5d616c' : '#9a9eaa'; c.fill(new Path2D(icons[q.key]));
      }
    } };
  }
  GUIDES.neurovirus = { title: 'Признаки', build };
})();
