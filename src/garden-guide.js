// Справка «Бойцы» для сцены «Нейронки против растений»: живые картинки, свойства и кто против кого.
// Числа берём из правил в garden-game.js, чтобы после смены баланса справка не врала. Окошко открывает ui.js.
(function () {
  'use strict';
  const { KINDS, RULES, COLS, SURGE, LEAP } = GARDEN, { K, SIZE, FOOT, list } = GARDEN_ART, NAMES = Object.fromEntries(list), ALL = Object.fromEntries(KINDS.flat().map((k) => [k.id, k]));
  const num = (v, n = 1) => v.toLocaleString('ru', { maximumFractionDigits: n }), sec = (v) => `${num(v, v < 10 ? 1 : 0)}\u00a0с`, { dew, spit, shelf, web, dynamo, tin, roller, hopper } = ALL;
  const pierce = spit.hit - (roller.armor || 0), cross = (k) => sec(COLS / k.speed), shots = (k) => Math.ceil(k.hp / (spit.hit - (k.armor || 0))), fell = (k) => sec(shelf.hp / (k.bite - shelf.heal));

  // role — одной строкой, perks — свойства, good — чем полезен и против кого, bad — кто с ним справится
  const TEXT = {
    dew: { role: 'Источник росы', perks: [`Даёт ${num(dew.gives)} росы в секунду, пока жива`, `Окупается за ${sec(dew.cost / dew.gives)}`], good: 'чем раньше посажена, тем больше принесёт', bad: 'сама не защищается, её съест любой робот' },
    spit: { role: 'Стрелок', perks: [`Стреляет семенами ${spit.every === 1 ? 'раз в секунду' : `раз в ${sec(spit.every)}`}, урон ${spit.hit}`, `Достаёт на ${RULES.range} клеток вперёд, только по своей дорожке`, 'Может разбить и динамо, если дотянется'], good: `не подпускает лёгких роботов. Попаданий до победы: жестянка — ${shots(tin)}, прыгун — ${shots(hopper)}`, bad: `каток: из-за брони нужно ${shots(roller)} попаданий, каждое наносит ${pierce} урона вместо ${spit.hit}` },
    shelf: { role: 'Живая стена', perks: ['Самое прочное из растений', `Залечивает ${shelf.heal} прочности в секунду`, 'Слишком высок: прыгун его не перескочит', 'Чем сильнее ранен, тем реже крона'], good: `останавливает прыгунов и жестянок: одна жестянка грызёт его ${fell(tin)}`, bad: `каток ломает его за ${fell(roller)}` },
    web: { role: 'Ловушка', perks: [`Замедляет всех роботов на дорожке в ${num(1 / web.slow)}\u00a0раза`, 'Опутанные роботы и кусают на четверть слабее', `Ранит тех, кто ближе 2,5 клетки: ${web.sting} урона в секунду, броня не спасает`, 'Два вьюнка не замедляют сильнее, но ранят оба'], good: 'катки и толпа роботов, особенно вместе с огурцом', bad: 'мало прочности: вплотную его быстро съедят' },
    dynamo: { role: 'Источник заряда', perks: [`Даёт ${num(dynamo.gives)} заряда в секунду`, `Окупается за ${sec(dynamo.cost / dynamo.gives)}`, 'Стоит на месте в двух последних клетках дорожки'], good: 'чем раньше поставлено, тем больше принесёт', bad: 'огурец, выросший недалеко: ответить динамо не может' },
    tin: { role: 'Быстрый разведчик', perks: [`Самая быстрая: пустое поле проходит за ${cross(tin)}`, 'Перезаряжается быстрее всех: можно пустить волной', `Кусает на ${tin.bite} в секунду`], good: 'прорыв по пустой дорожке и росянки без охраны', bad: 'огурцы и баобабы' },
    roller: { role: 'Таран', perks: [`Броня гасит ${roller.armor} урона от каждого семени`, `Давит на ${roller.bite} в секунду, сильнее всех`, `Медленный: поле проходит за ${cross(roller)}`], good: 'проламывает баобабы и почти не замечает огурцов', bad: 'вьюнок: замедляет и ранит в обход брони' },
    hopper: { role: 'Обходит оборону', perks: ['Один раз за жизнь перескакивает растение на пути', `Прыжок длится ${sec(LEAP)}, семена в это время пролетают мимо`, `Кусает на ${hopper.bite} в секунду`], good: 'перемахивает через переднее растение к тем, кто за ним', bad: 'баобаб: через него не перепрыгнуть' },
  };
  const COMMON = [
    ['Земля', 'Растения ставят только на свою землю. Робот тянет границу за собой, а на свободной дорожке корни понемногу ползут обратно. Чем больше своей земли, тем выше доход.'],
    ['Цена', `Каждый живой боец того же вида поднимает цену следующего на ${Math.round(RULES.dearer * 100)} %. Поэтому выгодно чередовать.`],
    ['Перезарядка', 'После покупки такого же бойца сразу не поставить, нужно подождать.'],
    ['Прилив', `Каждые ${SURGE} секунд обе стороны получают валюту сразу.`],
  ];
  const SIGNS = [['Полупрозрачный боец в рамке', 'сеть задумала его поставить и, возможно, копит'], ['Полоска под бойцом', 'сколько прочности осталось'], ['Зелёные побеги у ног робота', 'его замедляет вьюнок'], ['Сердечки', 'сколько раз роботы ещё могут прорваться']];

  function build(el) {
    const views = [], row = (text, cls, lead) => { const p = el('li', '', cls); if (lead) p.append(el('b', `${lead} `)); p.append(text); return p; };
    const card = (side) => (k) => {
      const t = TEXT[k.id], box = el('article'), canvas = el('canvas'), body = el('div'), facts = el('ul', '', 'chips'), perks = el('ul', '', 'perks'), coin = side ? 'заряда' : 'росы';
      canvas.width = canvas.height = SIZE; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', NAMES[k.id]); views.push([k.id, canvas.getContext('2d')]);
      for (const s of [`${k.cost} ${coin}`, `прочность ${k.hp}`, `перезарядка ${sec(k.rest)}`]) facts.append(el('li', s));
      perks.append(...t.perks.map((s) => row(s)), row(t.good, 'good', 'Сильная сторона:'), row(t.bad, 'bad', 'Слабое место:'));
      body.append(el('h4', NAMES[k.id]), el('p', t.role), facts, perks); box.append(canvas, body); return box;
    };
    const part = (title, note, side) => { const s = el('section'), grid = el('div', '', 'units'); grid.append(...KINDS[side].map(card(side))); s.append(el('h3', title), el('p', note), grid); return s; };
    const pairs = (title, items) => { const s = el('section'), d = el('dl'); for (const [a, b] of items) d.append(el('dt', a), el('dd', b)); s.append(el('h3', title), d); return s; };
    const root = el('div');
    root.append(part('Растения', 'Держат луг слева. Побеждают, если продержались до дождя.', 0), part('Роботы', 'Наступают справа. Побеждают, если трижды дошли до левого края.', 1), pairs('Общие правила', COMMON), pairs('Что значат знаки на поле', SIGNS));
    return { root, draw(t) { for (const [id, c] of views) { const { pixels, lift } = GARDEN_ART.pose(id, t); c.clearRect(0, 0, SIZE, SIZE); if (!pixels) continue; c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(33 * K, FOOT * K, 24 * K, 3.4 * K, 0, 0, 7); c.fill(); c.drawImage(pixels, 0, -Math.round(lift * K)); } } };
  }
  window.GUIDES = { garden: { title: 'Бойцы', build } };
})();
