(function () {
  const root = (window.RuneAudio = window.RuneAudio || {});

  const PROJECT_RATE = 48000;
  const MIN_CLIP = 0.001;
  const TRACK_COLORS = ['#ff6f7d', '#ffb25c', '#5fd0c9', '#7ea9ff', '#b891ff', '#7dd88a', '#ff94d4', '#e6d36b'];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function dbToGain(db) {
    return Math.pow(10, db / 20);
  }

  function gainToDb(gain) {
    return gain <= 0.000001 ? -Infinity : 20 * Math.log10(gain);
  }

  function formatTime(seconds, decimals) {
    const places = decimals === undefined ? 3 : decimals;
    const scale = Math.pow(10, places);
    const total = Math.round(Math.max(0, seconds || 0) * scale) / scale;
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const whole = Math.floor(total % 60);
    const fraction = places > 0 ? '.' + String(Math.round((total - Math.floor(total)) * scale)).padStart(places, '0') : '';
    const secondsText = String(whole).padStart(2, '0') + fraction;
    if (hours > 0) return hours + ':' + String(minutes).padStart(2, '0') + ':' + secondsText;
    return minutes + ':' + secondsText;
  }

  function formatDb(gain) {
    const db = gainToDb(gain);
    if (!isFinite(db)) return '-\u221e dB';
    return (db > 0 ? '+' : '') + db.toFixed(1) + ' dB';
  }

  function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  let idCounter = 0;
  function uid(prefix) {
    idCounter += 1;
    return prefix + '-' + idCounter.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function createEmitter() {
    const listeners = new Map();
    return {
      on(name, handler) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(handler);
      },
      off(name, handler) {
        if (listeners.has(name)) listeners.get(name).delete(handler);
      },
      emit(name, payload) {
        if (!listeners.has(name)) return;
        for (const handler of [...listeners.get(name)]) handler(payload);
      }
    };
  }

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    const settings = props || {};
    for (const key of Object.keys(settings)) {
      const value = settings[key];
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'on') for (const type of Object.keys(value)) node.addEventListener(type, value[type]);
      else if (key === 'value') node.value = value;
      else if (key === 'checked') node.checked = true;
      else if (key === 'disabled') node.disabled = true;
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function errorText(error) {
    if (error && error.message) return error.message;
    if (typeof error === 'string') return error;
    return 'unknown error';
  }

  function sanitizeFileName(name, fallback) {
    const cleaned = String(name || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+/, '');
    return cleaned || fallback || 'audio';
  }

  function stripExtension(name) {
    return String(name).replace(/\.[^.\\/]{1,6}$/, '');
  }

  function nextTask() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = el('a', { href: url, download: fileName });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  root.util = {
    PROJECT_RATE,
    MIN_CLIP,
    TRACK_COLORS,
    clamp,
    dbToGain,
    gainToDb,
    formatTime,
    formatDb,
    formatBytes,
    uid,
    createEmitter,
    el,
    errorText,
    sanitizeFileName,
    stripExtension,
    nextTask,
    nextFrame,
    downloadBlob
  };
})();
