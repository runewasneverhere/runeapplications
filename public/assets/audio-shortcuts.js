(function () {
  const root = window.RuneAudio;
  const { store } = root;
  const { state } = store;

  const TEXT_INPUT_TYPES = new Set(['text', 'number', 'search', 'url', 'email', 'password']);

  function isTypingTarget(target) {
    if (!target || !target.tagName) return false;
    if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
    return target.tagName === 'INPUT' && TEXT_INPUT_TYPES.has(target.type);
  }

  function selectAdjacentTrack(direction) {
    if (!state.tracks.length) return;
    const index = state.tracks.findIndex((track) => track.id === state.selectedTrackId);
    const next = Math.min(state.tracks.length - 1, Math.max(0, index < 0 ? 0 : index + direction));
    state.selectedClips = [];
    store.selectTrack(state.tracks[next].id);
  }

  function onKeyDown(event) {
    if (state.busy || document.querySelector('dialog[open]') || document.getElementById('editor').classList.contains('hidden')) return;
    if (isTypingTarget(event.target)) return;
    const actions = root.actions;
    const key = event.key;
    const modifier = event.ctrlKey || event.metaKey;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    const onSlider = event.target.tagName === 'INPUT' && event.target.type === 'range';

    if (modifier) {
      const handled = {
        z: () => actions.run(event.shiftKey ? 'redo' : 'undo'),
        y: () => actions.run('redo'),
        c: () => actions.run('copy'),
        x: () => actions.run('cut'),
        v: () => actions.run('paste'),
        a: () => actions.run('select-all'),
        d: () => actions.run('duplicate')
      }[lower];
      if (!handled) return;
      event.preventDefault();
      handled();
      return;
    }
    if (event.altKey) return;

    if (key === ' ') {
      event.preventDefault();
      actions.run(event.shiftKey ? 'play-selection' : 'play');
    } else if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      actions.run(event.shiftKey ? 'delete-close' : 'delete');
    } else if (lower === 's') {
      actions.run('split');
    } else if (lower === 'l') {
      actions.run('loop');
    } else if (lower === 'f') {
      actions.run('zoom-fit');
    } else if (key === '+' || key === '=') {
      actions.run('zoom-in');
    } else if (key === '-' || key === '_') {
      actions.run('zoom-out');
    } else if (key === 'Home') {
      event.preventDefault();
      actions.run('to-start');
    } else if (key === 'End') {
      event.preventDefault();
      actions.run('to-end');
    } else if (key === 'Escape') {
      store.setSelection(null);
      store.selectClips([], false);
      root.engine.stopPreview();
    } else if ((key === 'ArrowLeft' || key === 'ArrowRight') && !onSlider) {
      event.preventDefault();
      const direction = key === 'ArrowLeft' ? -1 : 1;
      if (state.selectedClips.length) root.edit.nudgeSelected(direction * (event.shiftKey ? 0.1 : 0.01));
      else root.engine.seek(state.playhead + direction * (event.shiftKey ? 1 : 0.1));
    } else if ((key === 'ArrowUp' || key === 'ArrowDown') && !onSlider) {
      event.preventDefault();
      selectAdjacentTrack(key === 'ArrowUp' ? -1 : 1);
    }
  }

  function onKeyUp(event) {
    if (event.key === ' ' && !isTypingTarget(event.target) && !document.querySelector('dialog[open]')) event.preventDefault();
  }

  function init() {
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
  }

  root.shortcuts = { init };
})();
