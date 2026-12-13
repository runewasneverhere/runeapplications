(function () {
  const KEY = 'rune.notepad.text';
  const area = document.getElementById('note-text');
  const status = document.getElementById('note-status');
  const count = document.getElementById('note-count');
  const warning = document.getElementById('note-warning');
  const download = document.getElementById('note-download');
  const clear = document.getElementById('note-clear');
  const fullscreen = document.getElementById('note-fullscreen');
  const notepad = document.getElementById('notepad');

  let saveTimer = null;
  let storageWorks = true;

  function read() {
    try {
      return localStorage.getItem(KEY) || '';
    } catch (error) {
      storageWorks = false;
      return '';
    }
  }

  function write() {
    try {
      localStorage.setItem(KEY, area.value);
      storageWorks = true;
      warning.classList.add('hidden');
      status.textContent = 'Saved';
    } catch (error) {
      storageWorks = false;
      warning.textContent = 'Your browser is blocking local storage, so this note cannot be saved. Copy your text somewhere safe before leaving the page.';
      warning.classList.remove('hidden');
      status.textContent = 'Not saved';
    }
  }

  function updateCount() {
    const text = area.value;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    count.textContent = `${words} ${words === 1 ? 'word' : 'words'}, ${text.length} ${text.length === 1 ? 'character' : 'characters'}`;
  }

  function scheduleSave() {
    status.textContent = 'Saving...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(write, 400);
  }

  function flush() {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
      write();
    }
  }

  function isFullscreen() {
    return document.fullscreenElement === notepad || notepad.classList.contains('expanded');
  }

  function syncFullscreenLabel() {
    fullscreen.textContent = isFullscreen() ? 'Exit fullscreen' : 'Fullscreen';
  }

  async function toggleFullscreen() {
    if (isFullscreen()) {
      notepad.classList.remove('expanded');
      if (document.fullscreenElement) await document.exitFullscreen();
    } else if (notepad.requestFullscreen) {
      try {
        await notepad.requestFullscreen();
      } catch (error) {
        notepad.classList.add('expanded');
      }
    } else {
      notepad.classList.add('expanded');
    }
    syncFullscreenLabel();
    area.focus();
  }

  area.value = read();
  updateCount();
  if (!storageWorks) write();

  area.addEventListener('input', () => {
    updateCount();
    scheduleSave();
  });

  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([area.value], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'notes.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  clear.addEventListener('click', () => {
    if (!area.value) return;
    if (!confirm('Delete everything in this notepad?')) return;
    area.value = '';
    updateCount();
    write();
    area.focus();
  });

  fullscreen.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFullscreenLabel);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && notepad.classList.contains('expanded')) {
      notepad.classList.remove('expanded');
      syncFullscreenLabel();
    }
  });

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('storage', (event) => {
    if (event.key === KEY && document.activeElement !== area) {
      area.value = event.newValue || '';
      updateCount();
    }
  });
})();
