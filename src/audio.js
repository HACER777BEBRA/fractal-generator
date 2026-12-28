// Звук: громкость басов, средних и высоких частот от 0 до 1 и толчок на ударе.
window.createAudio = function () {
  'use strict';
  const A = { on: false, bass: 0, mid: 0, treble: 0, beat: 0, label: '' };
  let ctx, analyser, spectrum, fine, lines, stopSource = null;
  const peak = [0.1, 0.1, 0.1];
  let slowBass = 0;

  function connect(make, label) {
    ctx = ctx || new AudioContext();
    ctx.resume();
    analyser = analyser || Object.assign(ctx.createAnalyser(), { fftSize: 1024, smoothingTimeConstant: 0.55 });
    spectrum = spectrum || new Uint8Array(analyser.frequencyBinCount);
    if (!fine) { // второй разбор, подробный: у первого шаг около 47 Гц, соседние ноты он не различает
      fine = Object.assign(ctx.createAnalyser(), { fftSize: 8192, smoothingTimeConstant: 0.6 });
      lines = new Float32Array(fine.frequencyBinCount); analyser.connect(fine);
    }
    const stop = make(ctx, analyser);
    stopSource = stop; A.on = true; A.label = label;
  }
  A.stop = () => {
    if (stopSource) stopSource();
    stopSource = null; A.on = false; A.label = '';
  };
  function fromStream(stream, label) {
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Звук не передан: отметьте «Поделиться звуком» в окне выбора экрана');
    }
    A.stop();
    connect((c, an) => {
      const src = c.createMediaStreamSource(stream);
      src.connect(an);
      return () => { src.disconnect(); stream.getTracks().forEach((t) => t.stop()); };
    }, label);
    stream.getAudioTracks()[0].onended = A.stop;
  }
  A.system = async () => fromStream(await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }), 'звук компьютера');
  A.microphone = async () => fromStream(await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }), 'микрофон');
  A.file = async (file) => {
    const url = URL.createObjectURL(file), el = Object.assign(new Audio(url), { loop: true });
    try { await el.play(); } catch { URL.revokeObjectURL(url); throw new Error('Этот файл не удалось проиграть'); }
    A.stop();
    connect((c, an) => {
      const src = c.createMediaElementSource(el);
      src.connect(an); src.connect(c.destination);
      return () => { el.pause(); src.disconnect(); URL.revokeObjectURL(url); };
    }, file.name);
  };

  // Самые громкие тоны сейчас: [{ hz, level }], level — от 0 до 1 относительно главного. Тишина — пустой список
  A.tones = (max = 4, lo = 55, hi = 2100) => {
    if (!A.on) return [];
    fine.getFloatFrequencyData(lines);
    const hz = ctx.sampleRate / fine.fftSize, found = [];
    for (let i = Math.max(2, Math.floor(lo / hz)); i <= hi / hz; i++) {
      const a = lines[i - 1], b = lines[i], c = lines[i + 1];
      if (b < -75 || b < a || b <= c) continue;
      const at = (i + 0.5 * (a - c) / (a - 2 * b + c || -1)) * hz; // вершина между отсчётами
      found.push({ hz: at, level: 10 ** (b / 20) * Math.sqrt(at) }); // басы в записях громче, без поправки они заглушали бы мелодию
    }
    found.sort((a, b) => b.level - a.level); found.length = Math.min(found.length, max);
    const top = found.length ? found[0].level : 1;
    for (const f of found) f.level /= top;
    return found;
  };

  A.update = (dt) => {
    const ease = (from, to, up, down) => from + (to - from) * (1 - Math.exp(-dt / (to > from ? up : down)));
    let bands = [0, 0, 0];
    if (A.on) {
      analyser.getByteFrequencyData(spectrum);
      const hz = ctx.sampleRate / analyser.fftSize;
      bands = [[30, 160], [250, 2000], [3000, 11000]].map(([lo, hi], i) => {
        const a = Math.max(1, Math.round(lo / hz)), b = Math.min(spectrum.length, Math.round(hi / hz) + 1);
        let sum = 0;
        for (let k = a; k < b; k++) sum += spectrum[k];
        const v = sum / (b - a) / 255;
        peak[i] = Math.max(0.08, v, peak[i] * Math.exp(-dt / 12)); // подстройка под громкость записи
        return v < 0.02 ? 0 : (v / peak[i]) ** 1.5;
      });
      if (bands[0] > slowBass * 1.25 + 0.12) A.beat = Math.max(A.beat, Math.min(1, bands[0]));
      slowBass = ease(slowBass, bands[0], 0.35, 0.35);
    }
    A.bass = ease(A.bass, bands[0], 0.03, 0.18);
    A.mid = ease(A.mid, bands[1], 0.05, 0.25);
    A.treble = ease(A.treble, bands[2], 0.03, 0.15);
    A.beat *= Math.exp(-dt / 0.16);
  };
  return A;
};
