// Интерфейс поверх картинки: кнопки, панель с описанием, избранное, музыка, клавиши.
window.createUI = function (app) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const store = {
    get(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  };
  const body = document.body, panel = $('panel'), toast = $('toast');
  const quiet = app.cfg.wallpaper;
  const touch = matchMedia('(pointer: coarse)').matches, inApp = navigator.userAgent.includes('FractalApp'); // inApp — приложение для Android, метку ставит оно само
  let infoOn = !quiet && store.get('info', false), musicInfo = store.get('music-info', false); // musicInfo — писать ли в описании, как сцена слышит музыку
  let favorites = store.get('favorites', []), onlyFavorites = false;

  // ---------- Сообщения ----------
  let toastTimer = 0;
  function say(text) {
    if (body.classList.contains('clean')) return; // на экране только сцена
    toast.textContent = text; toast.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('on'), 3200);
  }

  const openScene = (x) => { if (app.open(x)) say('Готовлю сцену…'); };

  // ---------- Описание сцены ----------
  const ru = (x, digits = 0) => x.toLocaleString('ru', { maximumFractionDigits: digits });
  const power = (x) => {
    if (x < 1e5) return ru(x, x < 10 ? 1 : 0);
    const e = Math.floor(Math.log10(x)), sup = String(e).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
    return `${ru(x / 10 ** e, 1)}·10${sup}`;
  };
  // С чем сравнить фрактал целиком, если экран (60 см) — его увеличенный кусочек
  const SIZES = [[3, 'комната'], [25, 'дом'], [105, 'футбольное поле'], [324, 'Эйфелева башня'], [8849, 'высота Эвереста'], [4e4, 'большой город'], [9e5, 'целая страна'],
    [1.27e7, 'Земля'], [1.4e8, 'Юпитер'], [7.7e8, 'орбита Луны'], [1.39e9, 'Солнце'], [1.16e11, 'орбита Меркурия'], [3e11, 'орбита Земли']];
  function scaleText(zoom) {
    const m = 0.6 * zoom;
    if (m < 3) return '';
    const size = m < 1e4 ? `${ru(m)} м` : m < 1e9 ? `${ru(m / 1000)} км` : `${ru(m / 1e9, 1)} млн км`;
    const [s, name] = SIZES.filter((x) => x[0] <= m).pop(), k = m / s;
    const n = ru(k, k < 10 ? 1 : 0), few = k < 10 || (/[234]$/.test(n) && !/1[234]$/.test(n));
    return `Весь фрактал в таком масштабе занял бы ${size}: ${k < 1.5 ? `примерно как ${name}` : `в ${n} ${few ? 'раза' : 'раз'} больше, чем ${name}`}`;
  }
  function liveFacts() {
    const s = app.scene;
    if (s.sim) return s.sim.facts ? s.sim.facts() : [];
    const zoom = Math.pow(2, s.zoom), [x, y] = s.goal.center, digits = Math.min(14, 3 + Math.ceil(s.zoom * 0.302));
    const list = [`Увеличение: ×${power(zoom)}`, `Точка: ${x.toFixed(digits)} ${y < 0 ? '−' : '+'} ${Math.abs(y).toFixed(digits)}i`.replace('-', '−')];
    if ('re' in s.pinned || 'im' in s.pinned) {
      const [re, im] = ['re', 'im'].map((k) => app.knob(k)), n = (v) => ru(Math.abs(v), 3);
      list.push(`Константа сейчас: ${re < 0 ? '−' : ''}${n(re)} ${im < 0 ? '−' : '+'} ${n(im)}i`);
    }
    if (s.f.deep) list.push(`До ${ru(app.iterations())} повторений формулы в каждом пикселе`);
    const big = scaleText(zoom);
    if (big) list.push(big);
    return list;
  }
  // Быстрее движется и ярче светится под музыку любая сцена, это делает main.js. Здесь — читает ли она звук ещё и сама.
  // Смотрим в код сцены, а не в список: список забывали бы обновлять. Свои слова об этом сцена пишет в INFO.music
  const hears = (f) => !!INFO[f.id]?.music || !!f.programs && (/\.audio\.\w/.test(f.create)
    || Object.values(f.programs).flat().some((src) => /\bu(Bass|Treble)\b/.test(src.replace(/uniform [^;]*;/g, ''))));
  function fillInfo() {
    const { f } = app.scene, info = INFO[f.id] || { text: '', facts: [] };
    $('info-name').textContent = f.name;
    $('info-group').textContent = app.GROUPS[f.group].name;
    $('info-text').textContent = info.text;
    $('info-rule').textContent = info.rule || '';
    $('info-music').hidden = !musicInfo;
    $('info-music').textContent = info.music ? `Под музыку: ${info.music}` : hears(f) ? 'Под музыку: сцена сама откликается на звук — меняются яркость или форма деталей, а движение ускоряется.'
      : 'Под музыку: отклик только общий — движение ускоряется, свечение пульсирует.';
    $('info-turn').hidden = !f.turns;
    $('info-turn').textContent = f.fly ? (touch ? 'Камерой можно управлять: ведите пальцем, чтобы осмотреться, разводите и сводите два пальца, чтобы лететь вперёд и назад.' : 'Камерой можно управлять: тяните мышью, чтобы осмотреться, W A S D — лететь, E и Q — выше и ниже, Shift — быстрее, колесо — вперёд и назад, 1–9 — к органеллам, 0 — камера летит сама.') : 'Сцену можно повернуть: потяните её мышью или пальцем.';
    $('info-facts').replaceChildren(...info.facts.map((t) => el('li', t)));
    updateLive();
  }
  // Цвет палитры, как bright() в шейдерах, но чуть насыщеннее, — чтобы значок совпадал с фигурами на экране
  function brightCss(s, t) {
    const p = s.palette, at = ((t % 1) + 1) % 1 * 6, i = Math.floor(at) % 6, f = at - Math.floor(at), k = f * f * (3 - 2 * f);
    const c = [0, 1, 2].map((j) => p[i * 3 + j] * (1 - k) + p[(i + 1) % 6 * 3 + j] * k + 0.03), top = Math.max(...c, 0.3);
    return `rgb(${c.map((v) => Math.round(255 * (v / top) ** (1.5 / 2.2))).join(' ')})`;
  }
  // Строка сцены — текст или { text, icon, label, hue }: контур фигуры, её название и сдвиг цвета
  function fillFact(li, fact) {
    const { text, icon = '', label = '', hue = 0 } = typeof fact === 'string' ? { text: fact } : fact;
    if ((li.dataset.icon || '') !== icon) {
      li.replaceChildren(); li.dataset.icon = icon;
      if (icon) {
        const make = (tag, o) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in o) e.setAttribute(k, o[k]); return e; };
        const svg = make('svg', { viewBox: '-.5 -.5 1 1', role: 'img', 'aria-label': label });
        svg.append(make('path', { d: icon })); li.append(svg, el('span'));
      }
    }
    const box = icon ? li.lastChild : li;
    if (box.textContent !== text) box.textContent = text;
    if (icon) li.firstChild.style.fill = brightCss(app.scene, app.scene.phase + hue);
  }
  function updateLive() {
    const list = $('info-live'), items = liveFacts();
    while (list.children.length > items.length) list.lastChild.remove();
    items.forEach((t, i) => { fillFact(list.children[i] || list.appendChild(el('li')), t); });
    $('now').hidden = !items.length;
  }
  function setInfo(on) {
    infoOn = on; store.set('info', on);
    panel.classList.toggle('on', on); body.classList.toggle('info', on);
    panel.inert = !on; $('b-info').setAttribute('aria-pressed', on);
    if (on) { closeSheets(); fillInfo(); }
  }

  // ---------- Короткая подпись ----------
  let captionTimer = 0;
  function showCaption() {
    if (quiet) return;
    $('caption').classList.add('on');
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => $('caption').classList.remove('on'), 6000);
  }
  function updateCaption() {
    const s = app.scene;
    $('caption-name').textContent = s.f.name;
    $('caption-note').textContent = s.sim ? app.GROUPS[s.f.group].name + (s.f.pen && !quiet ? ` — ${s.f.pen}` : '') : `×${power(Math.pow(2, s.zoom))}`;
  }

  // ---------- Показатели для отладки ----------
  function updateStats() {
    const on = app.cfg.stats && !quiet, box = $('stats');
    box.hidden = !on;
    if (!on || !app.scene) return;
    const { scene: s, stats: t, canvas } = app, ms = (x) => x.toLocaleString('ru', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const text = [
      app.paused ? 'Пауза' : t && `${ru(t.fps)} к/с`,
      t && `кадр ${ms(t.frame)} мс, худший ${ms(t.worst)}`,
      t && `процессор ${ms(t.cpu)} мс${t.gpu === null ? '' : `, видеокарта ${ms(t.gpu)}`}`, // время видеокарты сообщает не каждый браузер
      `холст ${canvas.width}×${canvas.height}, расчёт ${ru(s.quality * 100)} %`,
      `${s.f.id}, сид ${s.number}`,
    ].filter(Boolean).join('\n');
    if (box.textContent !== text) box.textContent = text;
  }

  // ---------- Выдвижные списки: избранное и музыка ----------
  const sheets = { tune: [$('tune'), $('b-tune')], keys: [$('keys'), $('b-keys')], favorites: [$('favorites'), $('b-list')], music: [$('music'), $('b-music')], guide: [$('guide'), $('b-guide')] };
  function closeSheets() { for (const [sheet, button] of Object.values(sheets)) { sheet.hidden = true; button.setAttribute('aria-expanded', false); } app.configure({ hold: false }); }
  function toggleSheet(name) {
    const [sheet, button] = sheets[name], open = sheet.hidden;
    closeSheets();
    if (!open) return;
    if (name === 'favorites') fillFavorites(); else if (name === 'music') fillMusic(); else if (name === 'guide') { fillGuide(); app.configure({ hold: true }); } else { if (name === 'tune') fillTune(); app.configure({ hold: true }); } // из окошка с клавишами вернутся к параметрам той же сцены
    sheet.hidden = false; button.setAttribute('aria-expanded', true); awake();
  }

  // Справка есть не у всех сцен: кнопку показываем, только если сцена добавила себя в GUIDES
  let guide = null, guideOf = null;
  function fillGuide() {
    const id = app.scene.f.id; if (guideOf !== id) { guide = GUIDES[id].build(el); guideOf = id; $('guide-name').textContent = GUIDES[id].title; $('guide-body').replaceChildren(guide.root); }
    $('guide').scrollTop = 0; let last = -1;
    const play = (now) => { if ($('guide').hidden) return; requestAnimationFrame(play); const t = Math.floor(now / 1000 * 12) / 12; if (t !== last) guide.draw(last = t, app.scene.sim); }; // картинки двигаются, только пока справка открыта
    requestAnimationFrame(play);
  }
  function offerGuide() {
    const g = GUIDES[app.scene.f.id]; $('b-guide').hidden = !g; if (g) $('b-guide').textContent = g.title;
    if (!$('guide').hidden && guideOf !== app.scene.f.id) closeSheets();
  }

  // Та же сцена с другими настройками — отдельная запись
  const sameAs = (x) => JSON.stringify([x.id, x.number, x.palette, x.view, Object.entries(x.knobs || {}).sort()]);
  function saveFavorite() {
    const item = { ...app.snapshot(), name: app.scene.f.name, image: app.thumbnail(256, 144), saved: Date.now() };
    const list = [item, ...favorites.filter((x) => sameAs(x) !== sameAs(item))];
    if (!store.set('favorites', list)) { say('Не получилось сохранить: память браузера заполнена'); return; }
    favorites = list; say(`Сохранено со всеми настройками: ${item.name}`);
    if (onlyFavorites) app.playFavorites(favorites);
    if (!$('favorites').hidden) fillFavorites();
  }
  function fillFavorites() {
    $('fav-empty').hidden = favorites.length > 0;
    $('fav-only-row').hidden = !favorites.length;
    $('fav-only').checked = onlyFavorites;
    $('fav-grid').replaceChildren(...favorites.map((x) => {
      const card = el('div', '', 'card'), open = el('button', '', 'open'), img = el('img'), drop = el('button', '×', 'drop');
      img.src = x.image; img.alt = '';
      open.append(img, el('span', x.name), el('small', `сид ${x.number}${x.knobs ? ', свои настройки' : ''}`));
      open.onclick = () => { closeSheets(); openScene(x); };
      drop.title = 'Удалить из избранного'; drop.setAttribute('aria-label', `Удалить из избранного: ${x.name}`);
      drop.onclick = () => {
        favorites = favorites.filter((y) => y !== x); store.set('favorites', favorites);
        if (!favorites.length) onlyFavorites = false;
        app.playFavorites(onlyFavorites ? favorites : null); fillFavorites();
      };
      card.append(open, drop);
      return card;
    }));
  }
  $('fav-only').onchange = (e) => { onlyFavorites = e.target.checked; app.playFavorites(onlyFavorites ? favorites : null); };

  function fillMusic() {
    const { audio } = app;
    $('music-state').textContent = audio.on ? `Сейчас слушаю: ${audio.label}` : 'Картинка будет пульсировать и ускоряться вместе с музыкой.';
    $('m-stop').hidden = !audio.on;
    $('b-music').setAttribute('aria-pressed', audio.on);
  }
  $('m-info').checked = musicInfo;
  $('m-info').onchange = (e) => { musicInfo = e.target.checked; store.set('music-info', musicInfo); if (app.scene) fillInfo(); };
  async function listen(start) {
    try { await start(); say(`Слушаю: ${app.audio.label}`); closeSheets(); }
    catch (e) { say(e.name === 'NotAllowedError' ? 'Доступ к звуку не дан' : e.name === 'NotFoundError' ? 'Микрофон не найден' : e.message); }
    fillMusic();
  }
  $('m-system').hidden = inApp || !navigator.mediaDevices?.getDisplayMedia; // телефоны не отдают звук других программ
  $('m-system').onclick = () => listen(app.audio.system);
  $('m-mic').onclick = () => listen(app.audio.microphone);
  $('m-file').onclick = () => $('m-input').click();
  $('m-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) listen(() => app.audio.file(f)); };
  $('m-stop').onclick = () => { app.audio.stop(); fillMusic(); };
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) listen(() => app.audio.file(f)); });

  // ---------- Параметры построения ----------
  const COMMON = [{ key: 'phase', label: 'Сдвиг цвета', min: 0, max: 1 }, { key: 'tempo', label: 'Темп', min: 0.25, max: 2.5, show: (v) => `×${ru(v, 2)}` }];
  const FRACTAL = [{ key: 'density', label: 'Частота полос', min: 0.05, max: 0.8 }, { key: 'spin', label: 'Вращение', min: -0.08, max: 0.08 }];
  let rows = [], tuneFor = null;
  const seed = $('seed');
  for (const [i, colors] of app.COLORS.entries()) {
    const b = el('button'); b.style.background = `linear-gradient(90deg, ${colors.slice(1, 5).join(', ')})`; b.setAttribute('aria-label', `Палитра ${i + 1}`);
    b.onclick = () => { app.setPalette(i); updateTune(); }; $('colors').append(b);
  }
  function makeRow(k) {
    const row = el('div', '', 'row'), label = el('label', k.label), names = k.names || app.scene.names[k.key];
    const input = el(names ? 'select' : 'input'), out = names ? null : el('output');
    input.id = `k-${k.key}`; label.htmlFor = input.id;
    if (names) names.forEach((t, i) => input.append(new Option(t, i)));
    else Object.assign(input, { type: 'range', min: k.min, max: k.max, step: k.step || (k.int ? 1 : (k.max - k.min) / 1000) });
    const text = (v) => (k.show ? k.show(v) : k.int ? ru(Math.round(v)) : `${Math.round((v - k.min) / (k.max - k.min) * 100)} %`);
    let held = false;
    input.oninput = () => { if (k.fresh && app.paused) pause(); app.setKnob(k.key, +input.value, k.fresh); if (out) out.textContent = text(+input.value); };
    input.onpointerdown = () => { held = true; };
    input.onpointerup = input.onpointercancel = () => { held = false; if (!names) input.blur(); };
    row.append(label, input, ...(out ? [out] : []));
    rows.push(() => { // то, что сцена меняет сама, движется и здесь
      const v = app.knob(k.key); if (held || v === undefined) return;
      if (+input.value !== v) input.value = v;
      if (out) { const t = text(Math.min(k.max, Math.max(k.min, v))); if (out.textContent !== t) out.textContent = t; }
    });
    return row;
  }
  function fillTune() {
    const { f, sim } = app.scene;
    if (tuneFor !== f) { tuneFor = f; rows = []; $('knobs').replaceChildren(...[...f.knobs, ...COMMON, ...(sim ? [] : FRACTAL)].map(makeRow)); }
    updateTune();
  }
  function updateTune() {
    if (document.activeElement !== seed) seed.value = app.number;
    [...$('colors').children].forEach((b, i) => b.setAttribute('aria-pressed', i === app.scene.paletteIndex));
    rows.forEach((update) => update());
  }
  const setSeed = (n) => { if (app.paused) pause(); app.setNumber(n); };
  seed.oninput = () => { seed.value = seed.value.replace(/\D/g, '').slice(0, 10); };
  seed.onchange = () => { if (seed.value) setSeed(Math.min(2 ** 32 - 1, +seed.value)); seed.value = app.number; };
  seed.onkeydown = (e) => { if (e.key === 'Enter') seed.blur(); };
  $('dice').onclick = (e) => { setSeed(Math.floor(Math.random() * 2 ** 32)); updateTune(); if (e.detail) e.currentTarget.blur(); };
  $('reset').onclick = (e) => { if (app.paused) pause(); app.resetKnobs(); if (e.detail) e.currentTarget.blur(); };

  $('b-keys').hidden = touch; // на телефоне нажимать нечего
  $('b-keys').onclick = (e) => { toggleSheet('keys'); if (!e.detail) $('b-back').focus(); }; // открыли с клавиатуры — фокус не теряется
  $('b-guide').onclick = (e) => { toggleSheet('guide'); if (!e.detail && !$('guide').hidden) $('b-guide-close').focus(); };
  $('b-guide-close').onclick = (e) => { closeSheets(); if (!e.detail) $('b-guide').focus(); };
  $('b-back').onclick = (e) => { toggleSheet('tune'); if (!e.detail) $('b-keys').focus(); };

  // ---------- Меню слева: поиск, превью, настройки ----------
  const plain = (t) => t.toLowerCase().replace(/ё/g, 'е');
  const AUTOMATA = ['smoothlife', 'langton', 'crystal', 'margolus', 'wolfram', 'conway', 'cyclic', 'ising', 'forest', 'snowflake', 'lenia', 'sandpile',
    'brain', 'wireworld', 'sand', 'day-night', 'growth', 'fredkin', 'rug', 'worms', 'traffic', 'wator', 'hawks-doves']; // находятся по слову «автомат»
  const find = $('find'), tiles = [];
  let menuOn = false;
  function pick(id) { if (app.paused) pause(); if (!app.cfg.lock) setLock(true); openScene({ id }); } // выбрали сами — значит, хотят смотреть именно её
  // Вкладка «Нейросети»: содержание лежит в nets.js
  function buildNets() {
    for (const group of NETS) {
      const section = el('section'); section.append(el('h2', group.name), el('p', group.about));
      for (const net of group.nets) {
        const box = el('details'), head = el('summary'), img = el('img'), title = el('span'), list = el('dl'), go = el('div', '', 'go');
        img.loading = 'lazy'; img.alt = ''; img.src = `previews/${net.scenes[0]}.webp`;
        title.append(el('b', net.name), el('small', net.shape)); head.append(img, title);
        for (const [what, text] of [['Весов', net.weights], ...net.rows]) list.append(el('dt', what), el('dd', text));
        for (const id of net.scenes) { const b = el('button', `Открыть «${app.CATALOG.find((f) => f.id === id).name}»`); b.onclick = (e) => { pick(id); if (e.detail) b.blur(); }; go.append(b); }
        box.append(head, list, go); section.append(box);
      }
      $('nets').append(section);
    }
  }
  const TABS = ['scenes', 'nets'];
  function setTab(name) {
    if (name === 'nets' && !$('nets').children.length) buildNets();
    for (const t of TABS) { const on = t === name; $(t).hidden = !on; $(`t-${t}`).setAttribute('aria-selected', on); $(`t-${t}`).tabIndex = on ? 0 : -1; }
    if (name === 'scenes' && tiles.length) markCurrent(true);
  }
  for (const [i, t] of TABS.entries()) {
    $(`t-${t}`).onclick = () => setTab(t);
    $(`t-${t}`).onkeydown = (e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); e.stopPropagation(); const to = TABS[1 - i]; setTab(to); $(`t-${to}`).focus(); }; // иначе стрелка сменила бы сцену
  }
  function buildMenu() {
    for (const g in app.GROUPS) {
      const list = app.CATALOG.filter((f) => f.group === g);
      if (!list.length) continue;
      const section = el('section'), head = el('h2', app.GROUPS[g].name), count = el('span'), box = el('div', '', 'tiles');
      head.append(count);
      for (const f of list) {
        const tile = el('button', '', 'tile'), frame = el('i'), img = el('img'), info = INFO[f.id] || {};
        img.loading = 'lazy'; img.alt = ''; img.src = `previews/${f.id}.webp`; img.onerror = () => img.remove(); // нет превью — останется пустая рамка
        frame.append(img); tile.append(frame, f.name);
        tile.onclick = (e) => { pick(f.id); if (e.detail) tile.blur(); };
        box.append(tile);
        tiles.push({ f, tile, section, count, name: plain(`${f.name} ${app.GROUPS[g].name} ${f.id}${AUTOMATA.includes(f.id) ? ' клеточный автомат' : ''}${hears(f) ? ' музыка' : ''}${f.fly ? ' летать управлять камерой' : f.turns ? ' крутить' : ''}`), text: plain(`${info.text || ''} ${info.rule || ''}`) });
      }
      section.append(head, box); $('scenes').append(section);
    }
    $('scenes').append(Object.assign(el('p', 'Ничего не нашлось'), { id: 'none' }));
  }
  function search() {
    const words = plain(find.value).split(/\s+/).filter(Boolean), has = (t) => words.every((w) => t.includes(w));
    let hits = tiles.filter((t) => has(t.name));
    if (!hits.length) hits = tiles.filter((t) => has(t.text)); // в названиях нет — ищем в описаниях
    const seen = new Map();
    for (const t of tiles) { const on = hits.includes(t); t.tile.hidden = !on; seen.set(t.section, [(seen.get(t.section) || [0])[0] + on, t.count]); }
    for (const [section, [n, count]] of seen) { section.hidden = !n; count.textContent = n; }
    $('none').hidden = hits.length > 0;
    return hits;
  }
  function markCurrent(scroll) {
    for (const { f, tile } of tiles) {
      const on = f === app.scene.f; tile.setAttribute('aria-current', on);
      if (on && scroll) tile.scrollIntoView({ block: 'center' });
    }
  }
  function setMenu(on) {
    if (on && !tiles.length) { buildMenu(); search(); }
    menuOn = on; body.classList.toggle('menu', on); $('menu').inert = !on; $('b-menu').setAttribute('aria-expanded', on);
    if (on) { fillSetup(); markCurrent(true); if (!touch) { find.focus({ preventScroll: true }); find.select(); } } else if ($('menu').contains(document.activeElement)) document.activeElement.blur();
    awake();
  }
  find.oninput = () => { if ($('scenes').hidden) setTab('scenes'); /* ищем только сцены */ search(); $('scenes').scrollTop = 0; };
  find.onkeydown = (e) => { if (e.key === 'Enter') { const hit = search()[0]; if (hit && find.value.trim()) hit.tile.click(); } };
  $('b-menu').onclick = () => setMenu(true);
  $('b-close').onclick = () => setMenu(false);

  function change(values, fresh) {
    app.configure(values, fresh);
    const { stay, ...keep } = values; // повтор сцены действует до закрытия окна
    if (Object.keys(keep).length) store.set('settings', { ...store.get('settings', {}), ...keep });
    fillSetup();
  }
  function fillSetup() {
    for (const b of document.querySelectorAll('.pick button')) b.setAttribute('aria-pressed', app.cfg[b.parentNode.dataset.key] === +b.dataset.value);
    $('stay').checked = app.cfg.stay;
    $('stats-on').checked = app.cfg.stats;
    $('auto').checked = app.cfg.auto;
    for (const box of $('groups').querySelectorAll('input')) box.checked = !app.cfg.groups || app.cfg.groups.includes(box.value);
  }
  for (const b of document.querySelectorAll('.pick button')) b.onclick = () => change({ [b.parentNode.dataset.key]: +b.dataset.value });
  $('stay').onchange = (e) => change({ stay: e.target.checked }, true);
  $('auto').onchange = (e) => change({ auto: e.target.checked });
  $('stats-on').onchange = (e) => { change({ stats: e.target.checked }); updateStats(); };
  for (const g in app.GROUPS) {
    const row = el('label'), box = Object.assign(el('input'), { type: 'checkbox', value: g });
    box.onchange = () => {
      const on = [...$('groups').querySelectorAll('input')].filter((x) => x.checked).map((x) => x.value);
      if (!on.length) { box.checked = true; say('Хотя бы одна группа должна остаться'); return; }
      change({ groups: on.length === Object.keys(app.GROUPS).length ? null : on }, true);
    };
    row.append(box, app.GROUPS[g].name); $('groups').append(row);
  }
  $('b-setup').onclick = () => { const open = $('setup').hidden; $('setup').hidden = !open; $('b-setup').setAttribute('aria-expanded', open); };

  // ---------- Полёт: ряд кнопок «куда лететь» ----------
  function fillStops() {
    const stops = app.flying && !quiet ? app.scene.sim.stops : [];
    $('stops').hidden = !stops.length;
    $('stops').replaceChildren(...(stops.length ? ['Сама летит', ...stops] : []).map((name, k) => {
      const b = el('button', name); b.title = `Клавиша ${k}`; b.onclick = (e) => { goTo(k - 1); if (e.detail) b.blur(); };
      return b;
    }));
    markStop();
  }
  function markStop() { if (app.flying) [...$('stops').children].forEach((b, k) => b.setAttribute('aria-pressed', app.scene.sim.stop === k - 1)); }
  function goTo(i) { app.goTo(i); markStop(); }
  const FLY = { KeyW: [0, 0, 1], KeyS: [0, 0, -1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] }, down = new Set();
  let fast = false;
  function drive() { app.drive([0, 1, 2].map((i) => [...down].reduce((sum, k) => sum + FLY[k][i], 0)), fast); }
  function stopFlying() { if (down.size) { down.clear(); drive(); } }

  // ---------- Кнопки и клавиши ----------
  $('b-full').hidden = inApp; // приложение и так во весь экран
  function fullscreen() { if (inApp) return; if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
  function pause() { app.togglePause(); $('b-pause').textContent = app.paused ? 'Продолжить' : 'Пауза'; updateStats(); }
  function next() { if (app.paused) pause(); app.next(); }
  function setLock(on) { // сцена не сменится сама, вручную — можно
    app.configure({ lock: on }); $('b-lock').setAttribute('aria-pressed', on);
    say(on ? 'Сцена не сменится сама' : 'Сцены снова сменяются');
  }
  const lock = () => setLock(!app.cfg.lock);
  function setClean(on) { // спрятать всё, кроме сцены
    if (on) { closeSheets(); if (menuOn) setMenu(false); say(touch ? 'Вернуть кнопки: коснитесь экрана' : 'Вернуть кнопки: щелчок или клавиша H'); }
    body.classList.toggle('clean', on);
    if (!on) { toast.classList.remove('on'); awake(); showCaption(); }
  }
  const actions = {
    'b-info': () => setInfo(!infoOn), 'b-save': saveFavorite, 'b-list': () => toggleSheet('favorites'), 'b-tune': () => toggleSheet('tune'), 'b-music': () => toggleSheet('music'),
    'b-pause': pause, 'b-lock': lock, 'b-next': next, 'b-clean': () => setClean(true), 'b-full': fullscreen,
  };
  for (const id in actions) $(id).onclick = (e) => { actions[id](); if (e.detail) e.currentTarget.blur(); }; // чтобы пробел не нажимал кнопку повторно

  let idle = 0; // после касания «наведение» остаётся на кнопке, поэтому на телефоне его не учитываем
  function awake() {
    body.classList.remove('idle'); clearTimeout(idle);
    idle = setTimeout(() => { if (!menuOn && Object.values(sheets).every(([sheet]) => sheet.hidden) && !$('bar').matches(touch ? ':focus-within' : ':hover, :focus-within') && !$('b-menu').matches(touch ? ':focus-visible' : ':hover, :focus-visible')) body.classList.add('idle'); }, 2800);
  }
  body.classList.add('idle');
  if (!quiet) {
    addEventListener('mousemove', () => { if (!app.scene) return; awake(); if (!infoOn) showCaption(); });
    addEventListener('focusin', awake);
    app.canvas.addEventListener('click', (e) => {
      if (dragged) return; if (body.classList.contains('clean')) { setClean(false); return; }
      const open = menuOn || Object.values(sheets).some(([sheet]) => !sheet.hidden); // первое нажатие только закрывает окна
      closeSheets(); if (menuOn) setMenu(false);
      if (!open) app.tap(e.clientX, e.clientY);
    });
    app.canvas.addEventListener('dblclick', () => { if (!dragged && !app.tappable) fullscreen(); });
    // Поворот сцены: потянуть мышью или пальцем. Короткое движение остаётся щелчком
    let drag = null, dragged = false;
    app.canvas.addEventListener('wheel', (e) => { if (!app.flying || e.ctrlKey) return; e.preventDefault(); app.thrust(-Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100) * 0.9); }, { passive: false });
    // Два пальца: развести — лететь вперёд, свести — назад
    const fingers = new Map(), spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    app.canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') fingers.set(e.pointerId, [e.clientX, e.clientY]); });
    app.canvas.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      const pinch = app.flying && fingers.size === 2, was = pinch && spread();
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch) { app.thrust((spread() - was) / Math.min(innerWidth, innerHeight) * 12); dragged = true; }
    });
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => fingers.delete(e.pointerId));
    app.canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button) return;
      dragged = false; drag = app.turnable ? { id: e.pointerId, x: e.clientX, y: e.clientY, trail: [] } : null;
      if (drag) { app.canvas.setPointerCapture(drag.id); app.grab(); } // захват сразу: отпустить могут уже над кнопкой
    });
    app.canvas.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (app.flying && fingers.size > 1) { drag.x = e.clientX; drag.y = e.clientY; return; } // щипок не поворачивает
      if (!dragged) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < (e.pointerType === 'mouse' ? 4 : 10)) return;
        dragged = true; body.classList.add('turning');
      }
      const k = Math.PI / Math.min(innerWidth, innerHeight), dx = (e.clientX - drag.x) * k, dy = (drag.y - e.clientY) * k; // короткая сторона экрана — пол-оборота
      drag.x = e.clientX; drag.y = e.clientY; drag.trail.push([performance.now(), dx, dy]);
      app.rotate(dx, dy);
    });
    // Рисование: сцена сама решает, взять ли нажатие. Взятое не считается щелчком и не закрывает окна
    let pen = null;
    app.canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button || body.classList.contains('clean') || !app.pen('down', e.clientX, e.clientY)) return;
      pen = e.pointerId; dragged = true; app.canvas.setPointerCapture(pen);
    });
    app.canvas.addEventListener('pointermove', (e) => { if (e.pointerId === pen) for (const m of e.getCoalescedEvents?.().concat(e) || [e]) app.pen('move', m.clientX, m.clientY); });
    for (const type of ['pointerup', 'pointercancel']) app.canvas.addEventListener(type, (e) => { if (e.pointerId !== pen) return; pen = null; app.pen('up', e.clientX, e.clientY); });
    const drop = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const last = drag.trail.filter(([t]) => performance.now() - t < 80), sum = (i) => Math.max(-4, Math.min(4, last.reduce((a, m) => a + m[i], 0) / 0.08)); // задержали перед отпусканием — инерции нет
      app.release(dragged ? sum(1) : 0, dragged ? sum(2) : 0);
      drag = null; body.classList.remove('turning');
    };
    app.canvas.addEventListener('pointerup', drop);
    app.canvas.addEventListener('pointercancel', drop);
    const keys = {
      Space: next, ArrowRight: next, KeyI: actions['b-info'], KeyS: saveFavorite, KeyL: actions['b-list'], KeyM: actions['b-music'], KeyG: actions['b-tune'], KeyB: () => { if (GUIDES[app.scene.f.id]) toggleSheet('guide'); }, KeyP: pause, KeyK: lock, KeyF: fullscreen, KeyH: () => setClean(!body.classList.contains('clean')),
      KeyC: () => app.nextPalette(), ArrowUp: () => app.faster(1.25), ArrowDown: () => app.faster(0.8), Escape: () => { closeSheets(); if (menuOn) setMenu(false); }, Slash: () => setMenu(!menuOn),
    };
    const opens = ['KeyI', 'KeyL', 'KeyM', 'KeyG', 'KeyB', 'Slash', 'Escape']; // этим клавишам нужен интерфейс
    // W A S D важнее обычных клавиш, но только в сценах, где камерой управляют
    addEventListener('keydown', (e) => {
      if (!app.flying || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input:not([type="range"]), select')) return;
      if (e.key === 'Shift' && !fast) { fast = true; drive(); }
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (digit && +digit[1] <= app.scene.sim.stops.length) goTo(+digit[1] - 1);
      else if (FLY[e.code]) { if (!down.has(e.code)) { down.add(e.code); drive(); markStop(); } } else return;
      e.preventDefault(); e.stopImmediatePropagation();
    });
    addEventListener('keyup', (e) => { if (e.key === 'Shift') { fast = false; if (app.flying) drive(); } if (down.delete(e.code)) drive(); });
    addEventListener('blur', () => { fast = false; stopFlying(); });
    addEventListener('keydown', (e) => {
      if (!app.scene || e.ctrlKey || e.altKey || e.metaKey || !keys[e.code]) return;
      if ((e.target === find || e.target === seed || e.target.closest('select')) && e.code !== 'Escape') return; // здесь клавиши печатают
      if (e.target.type === 'range' && e.code.startsWith('Arrow')) return; // стрелки двигают ползунок
      if (e.code === 'Space' && e.target.closest('button, input, summary')) return; // пробел на кнопке нажимает её
      if (e.repeat && !e.code.startsWith('Arrow')) return;
      e.preventDefault(); if (opens.includes(e.code) && body.classList.contains('clean')) setClean(false); keys[e.code]();
    });
  }

  let lastTick = 0;
  return {
    sceneChanged() { body.classList.toggle('turnable', app.turnable); body.classList.toggle('drawable', app.drawable); stopFlying(); fillStops(); offerGuide(); updateCaption(); if (menuOn) markCurrent(); if (!$('tune').hidden) fillTune(); showCaption(); if (infoOn) { if (!panel.classList.contains('on')) setInfo(true); else fillInfo(); } },
    tick(now) {
      if (now - lastTick < 200) return;
      lastTick = now; updateCaption(); updateStats(); markStop();
      if (infoOn) updateLive();
      if (!$('tune').hidden) updateTune();
    },
  };
};
