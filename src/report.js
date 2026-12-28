// Отчёт об ошибке прямо на экране: на телефоне консоли нет, а без отчёта сбой выглядит как чёрный экран.
// Подключается первым, чтобы поймать ошибку в любом другом файле. Никуда не отправляется.
window.REPORT = (function () {
  'use strict';
  const box = document.getElementById('error');
  const get = () => { try { return localStorage.getItem('stage'); } catch { return null; } };
  const before = get(); // если прошлый запуск завис, здесь осталось место, где это случилось
  let now = '';
  function device() {
    const lines = [navigator.userAgent, `окно ${innerWidth}×${innerHeight}, плотность ${devicePixelRatio}`];
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) lines.push('WebGL 2 недоступен');
      else {
        const names = gl.getExtension('WEBGL_debug_renderer_info');
        lines.push(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER), `расширения: ${['EXT_color_buffer_float', 'OES_texture_float_linear', 'KHR_parallel_shader_compile', 'EXT_disjoint_timer_query_webgl2'].filter((x) => gl.getSupportedExtensions().includes(x)).join(', ')}`);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch (e) { lines.push(String(e)); }
    return lines.join('\n');
  }
  const R = {
    before, shown: false,
    // Отметка «чем заняты»; после первого кадра снимается
    stage(text) { now = text; try { if (text) localStorage.setItem('stage', text); else localStorage.removeItem('stage'); } catch { /* память браузера недоступна */ } },
    show(title, detail = '') {
      if (R.shown) return; // первая ошибка важнее: остальные обычно её следствие
      R.shown = true; document.body.classList.remove('starting');
      box.className = 'report';
      box.textContent = `${title}\nСделайте снимок экрана: по нему можно найти причину.\n\n${String(detail).replaceAll(location.href.replace(/[^/]*$/, ''), '').slice(0, 1200)}\n\n${now ? `Этап: ${now}\n` : ''}${before ? `Прошлый запуск остановился: ${before}\n` : ''}${device()}`;
    },
  };
  // capture: ошибка загрузки самого файла не всплывает
  addEventListener('error', (e) => {
    if (e.target.tagName === 'SCRIPT') R.show('Не загрузилась часть программы', e.target.src);
    else if (document.body.classList.contains('starting')) R.show('Не удалось запустить', e.error?.stack || e.message);
  }, true);
  return R;
})();
