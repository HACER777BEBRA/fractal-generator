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
  let infoOn = !quiet && store.get('info', false);
  let favorites = store.get('favorites', []), onlyFavorites = false;

  // ---------- Сообщения ----------
  let toastTimer = 0;
  function say(text) {
    toast.textContent = text; toast.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('on'), 3200);
  }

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
    if (s.f.deep) list.push(`До ${ru(app.iterations())} повторений формулы в каждом пикселе`);
    const big = scaleText(zoom);
    if (big) list.push(big);
    return list;
  }
  function fillInfo() {
    const { f } = app.scene, info = INFO[f.id] || { text: '', facts: [] };
    $('info-name').textContent = f.name;
    $('info-group').textContent = app.GROUPS[f.group].name;
    $('info-text').textContent = info.text;
    $('info-rule').textContent = info.rule || '';
    $('info-facts').replaceChildren(...info.facts.map((t) => el('li', t)));
    updateLive();
  }
  function updateLive() {
    const list = $('info-live'), items = liveFacts();
    while (list.children.length > items.length) list.lastChild.remove();
    items.forEach((t, i) => { const li = list.children[i] || list.appendChild(el('li')); if (li.textContent !== t) li.textContent = t; });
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
    $('caption-note').textContent = s.sim ? app.GROUPS[s.f.group].name : `×${power(Math.pow(2, s.zoom))}`;
  }

  // ---------- Выдвижные списки: избранное и музыка ----------
  const sheets = { favorites: [$('favorites'), $('b-list')], music: [$('music'), $('b-music')] };
  function closeSheets() { for (const [sheet, button] of Object.values(sheets)) { sheet.hidden = true; button.setAttribute('aria-expanded', false); } }
  function toggleSheet(name) {
    const [sheet, button] = sheets[name], open = sheet.hidden;
    closeSheets();
    if (!open) return;
    if (name === 'favorites') fillFavorites(); else fillMusic();
    sheet.hidden = false; button.setAttribute('aria-expanded', true); awake();
  }

  function saveFavorite() {
    const item = { ...app.snapshot(), name: app.scene.f.name, image: app.thumbnail(256, 144), saved: Date.now() };
    const list = [item, ...favorites.filter((x) => !(x.id === item.id && x.number === item.number))];
    if (!store.set('favorites', list)) { say('Не получилось сохранить: память браузера заполнена'); return; }
    favorites = list; say(`В избранном: ${item.name}`);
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
      open.append(img, el('span', x.name));
      open.onclick = () => { closeSheets(); app.open(x); };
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
  async function listen(start) {
    try { await start(); say(`Слушаю: ${app.audio.label}`); closeSheets(); }
    catch (e) { say(e.name === 'NotAllowedError' ? 'Доступ к звуку не дан' : e.name === 'NotFoundError' ? 'Микрофон не найден' : e.message); }
    fillMusic();
  }
  $('m-system').onclick = () => listen(app.audio.system);
  $('m-mic').onclick = () => listen(app.audio.microphone);
  $('m-file').onclick = () => $('m-input').click();
  $('m-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) listen(() => app.audio.file(f)); };
  $('m-stop').onclick = () => { app.audio.stop(); fillMusic(); };
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) listen(() => app.audio.file(f)); });

  // ---------- Меню слева: поиск, превью, настройки ----------
  const plain = (t) => t.toLowerCase().replace(/ё/g, 'е');
  const AUTOMATA = ['smoothlife', 'langton', 'crystal', 'margolus', 'wolfram', 'conway', 'cyclic', 'ising', 'forest', 'snowflake', 'lenia', 'sandpile',
    'brain', 'wireworld', 'sand', 'day-night', 'growth', 'fredkin', 'rug', 'worms', 'traffic', 'wator']; // находятся по слову «автомат»
  const find = $('find'), tiles = [];
  let menuOn = false;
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
        tile.onclick = (e) => { if (app.paused) pause(); app.open({ id: f.id }); if (e.detail) tile.blur(); };
        box.append(tile);
        tiles.push({ f, tile, section, count, name: plain(`${f.name} ${app.GROUPS[g].name} ${f.id}${AUTOMATA.includes(f.id) ? ' клеточный автомат' : ''}`), text: plain(`${info.text || ''} ${info.rule || ''}`) });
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
    if (on) { fillSetup(); markCurrent(true); find.focus({ preventScroll: true }); find.select(); } else if ($('menu').contains(document.activeElement)) document.activeElement.blur();
    awake();
  }
  find.oninput = () => { search(); $('scenes').scrollTop = 0; };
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
    for (const box of $('groups').querySelectorAll('input')) box.checked = !app.cfg.groups || app.cfg.groups.includes(box.value);
  }
  for (const b of document.querySelectorAll('.pick button')) b.onclick = () => change({ [b.parentNode.dataset.key]: +b.dataset.value });
  $('stay').onchange = (e) => change({ stay: e.target.checked }, true);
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

  // ---------- Кнопки и клавиши ----------
  function fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
  function pause() { app.togglePause(); $('b-pause').textContent = app.paused ? 'Продолжить' : 'Пауза'; }
  function next() { if (app.paused) pause(); app.next(); }
  const actions = {
    'b-info': () => setInfo(!infoOn), 'b-save': saveFavorite, 'b-list': () => toggleSheet('favorites'), 'b-music': () => toggleSheet('music'),
    'b-pause': pause, 'b-next': next, 'b-full': fullscreen,
  };
  for (const id in actions) $(id).onclick = (e) => { actions[id](); if (e.detail) e.currentTarget.blur(); }; // чтобы пробел не нажимал кнопку повторно

  let idle = 0;
  function awake() {
    body.classList.remove('idle'); clearTimeout(idle);
    idle = setTimeout(() => { if (!menuOn && $('favorites').hidden && $('music').hidden && !$('bar').matches(':hover, :focus-within') && !$('b-menu').matches(':hover, :focus-visible')) body.classList.add('idle'); }, 2800);
  }
  body.classList.add('idle');
  if (!quiet) {
    addEventListener('mousemove', () => { awake(); if (!infoOn) showCaption(); });
    addEventListener('focusin', awake);
    app.canvas.addEventListener('click', () => { closeSheets(); if (menuOn) setMenu(false); });
    app.canvas.addEventListener('dblclick', fullscreen);
    const keys = {
      Space: next, ArrowRight: next, KeyI: actions['b-info'], KeyS: saveFavorite, KeyL: actions['b-list'], KeyM: actions['b-music'], KeyP: pause, KeyF: fullscreen,
      KeyC: () => app.nextPalette(), ArrowUp: () => app.faster(1.25), ArrowDown: () => app.faster(0.8), Escape: () => { closeSheets(); if (menuOn) setMenu(false); }, Slash: () => setMenu(!menuOn),
    };
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || !keys[e.code]) return;
      if (e.target === find && e.code !== 'Escape') return; // в поиске клавиши печатают
      if (e.code === 'Space' && e.target.closest('button, input')) return; // пробел на кнопке нажимает её
      if (e.repeat && !e.code.startsWith('Arrow')) return;
      e.preventDefault(); keys[e.code]();
    });
  }

  let lastTick = 0;
  return {
    sceneChanged() { updateCaption(); if (menuOn) markCurrent(); showCaption(); if (infoOn) { if (!panel.classList.contains('on')) setInfo(true); else fillInfo(); } },
    tick(now) {
      if (now - lastTick < 200) return;
      lastTick = now; updateCaption();
      if (infoOn) updateLive();
    },
  };
};
