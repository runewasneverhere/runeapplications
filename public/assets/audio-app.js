(function () {
  const root = window.RuneAudio;
  const { store, edit, engine, timeline, transport, decode, dialog, panels, exportUi } = root;
  const { el, errorText } = root.util;
  const { applyIcons } = root.icons;
  const { state } = store;

  const MAX_NOTICES = 4;
  const NOTICE_LIFETIME = { good: 5000, warn: 8000, bad: 0 };

  let fileInput = null;
  let targetTrackId = null;
  let noticeArea = null;
  let dropZone = null;
  let editor = null;

  function showNotice(message) {
    const close = el('button', { class: 'notice-close', type: 'button', 'aria-label': 'Dismiss', text: '\u00d7' });
    const notice = el('div', { class: 'notice ' + message.kind }, el('span', { text: message.text }), close);
    close.addEventListener('click', () => notice.remove());
    noticeArea.append(notice);
    while (noticeArea.children.length > MAX_NOTICES) noticeArea.firstElementChild.remove();
    const lifetime = NOTICE_LIFETIME[message.kind];
    if (lifetime) setTimeout(() => notice.remove(), lifetime);
  }

  function revealEditor() {
    const first = editor.classList.contains('hidden');
    dropZone.classList.add('hidden');
    editor.classList.remove('hidden');
    timeline.updateLayout();
    root.trackHeads.sync();
    return first;
  }

  function showDropZone() {
    editor.classList.add('hidden');
    dropZone.classList.remove('hidden');
  }

  function reportProgress(busy, file) {
    return (update) => {
      if (update.phase === 'engine') {
        busy.line('Downloading the conversion engine for "' + file.name + '"...');
        busy.note('This format needs a one-time download of about 32 MB from this website. It is cached in your browser afterwards, and your audio is never uploaded.');
        busy.progress(update.fraction);
      } else if (update.phase === 'convert') {
        busy.line('Converting "' + file.name + '"...');
        busy.note('');
        busy.progress(update.fraction || null);
      }
    };
  }

  async function addFiles(files, trackId) {
    const list = [...files];
    if (!list.length) return;
    const wasEmpty = !store.hasContent();
    const busy = dialog.showBusy('Adding audio');
    await root.util.nextFrame();
    let added = 0;
    let cursor = state.playhead;
    const track = trackId ? store.findTrack(trackId) : null;
    for (let index = 0; index < list.length; index++) {
      const file = list[index];
      busy.line('Reading "' + file.name + '"' + (list.length > 1 ? ' (' + (index + 1) + ' of ' + list.length + ')' : '') + '...');
      busy.note('');
      busy.progress(null);
      try {
        const buffer = await decode.decodeFile(file, reportProgress(busy, file));
        const asset = store.createAsset(file.name, buffer);
        root.peaks.forAsset(asset);
        if (track) {
          edit.addClipToTrack(track, asset, cursor);
          cursor += buffer.duration;
        } else {
          edit.addTrackWithClip(asset, file.name);
        }
        added += 1;
      } catch (error) {
        store.say(errorText(error), 'bad');
      }
    }
    busy.close();
    if (!added) return;
    const firstReveal = revealEditor();
    store.commit(track ? 'Add audio to track' : added > 1 ? 'Add audio files' : 'Add audio file');
    if (wasEmpty || firstReveal) requestAnimationFrame(() => timeline.zoomFit());
  }

  function chooseFiles(trackId) {
    targetTrackId = trackId || null;
    fileInput.value = '';
    fileInput.click();
  }

  async function resetProject() {
    if (store.hasContent()) {
      const confirmed = await dialog.confirm('Start a new project?', 'This removes every track and clip. Anything you have not exported will be lost.', 'Remove everything');
      if (!confirmed) return;
    }
    engine.stop();
    store.reset();
    showDropZone();
  }

  const handlers = {
    'add-file': () => chooseFiles(null),
    'add-track': () => edit.addEmptyTrack(),
    reset: resetProject,
    undo: () => store.undo(),
    redo: () => store.redo(),
    cut: () => edit.cutTargets(),
    copy: () => {
      if (edit.copyTargets()) store.say('Copied. Move the playhead and paste.', 'good');
    },
    paste: () => edit.paste(),
    delete: () => edit.deleteTargets(false),
    'delete-close': () => edit.deleteTargets(true),
    split: () => edit.splitAtPlayhead(),
    duplicate: () => edit.duplicateClips(),
    trim: () => edit.trimToSelection(),
    'select-all': () => edit.selectAll(),
    export: () => exportUi.open(),
    play: () => transport.togglePlay(),
    'play-selection': () => engine.play(true),
    stop: () => engine.stop(),
    'to-start': () => transport.goToStart(),
    'to-end': () => transport.goToEnd(),
    loop: () => transport.toggleLoop(),
    'zoom-in': () => timeline.zoomIn(),
    'zoom-out': () => timeline.zoomOut(),
    'zoom-fit': () => timeline.zoomFit(),
    'zoom-selection': () => timeline.zoomToSelection(),
    'generate-tone': () => panels.openGenerate('tone'),
    'generate-silence': () => panels.openGenerate('silence')
  };

  root.actions = {
    run(name) {
      if (state.busy || !handlers[name]) return;
      try {
        const outcome = handlers[name]();
        if (outcome && outcome.catch) outcome.catch(reportFailure);
      } catch (error) {
        reportFailure(error);
      }
    }
  };

  function reportFailure(error) {
    store.say('Something went wrong: ' + errorText(error) + '.', 'bad');
  }

  function refreshHistoryButtons() {
    const info = store.historyInfo();
    const undo = document.querySelector('[data-action="undo"]');
    const redo = document.querySelector('[data-action="redo"]');
    undo.disabled = !info.undoLabel;
    redo.disabled = !info.redoLabel;
    undo.title = info.undoLabel ? 'Undo ' + info.undoLabel.toLowerCase() + ' (Ctrl+Z)' : 'Nothing to undo';
    redo.title = info.redoLabel ? 'Redo ' + info.redoLabel.toLowerCase() + ' (Ctrl+Y)' : 'Nothing to redo';
  }

  function hasFiles(event) {
    return event.dataTransfer && [...event.dataTransfer.types].includes('Files');
  }

  function bindDragAndDrop() {
    const veil = document.getElementById('drop-veil');
    let depth = 0;
    window.addEventListener('dragenter', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      veil.classList.remove('hidden');
    });
    window.addEventListener('dragover', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', (event) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) veil.classList.add('hidden');
    });
    window.addEventListener('drop', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      veil.classList.add('hidden');
      if (!state.busy) addFiles(event.dataTransfer.files, null);
    });
  }

  function init() {
    noticeArea = document.getElementById('notices');
    dropZone = document.getElementById('drop-zone');
    editor = document.getElementById('editor');
    fileInput = document.getElementById('file-input');
    applyIcons(document);

    fileInput.addEventListener('change', () => {
      const files = [...fileInput.files];
      const trackId = targetTrackId;
      targetTrackId = null;
      addFiles(files, trackId);
    });
    document.getElementById('drop-add').addEventListener('click', () => chooseFiles(null));
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (button) root.actions.run(button.dataset.action);
    });

    transport.init();
    panels.init();
    root.trackHeads.init(document.getElementById('tl-heads-inner'));
    timeline.init({
      scroll: document.getElementById('tl-scroll'),
      headsInner: document.getElementById('tl-heads-inner'),
      stage: document.getElementById('tl-stage'),
      baseCanvas: document.getElementById('tl-base'),
      overlayCanvas: document.getElementById('tl-overlay'),
      sizer: document.getElementById('tl-sizer')
    });
    root.shortcuts.init();

    store.bus.on('message', showNotice);
    store.bus.on('history', refreshHistoryButtons);
    store.bus.on('addFileToTrack', chooseFiles);
    refreshHistoryButtons();
    bindDragAndDrop();

    window.addEventListener('beforeunload', (event) => {
      if (state.dirty && store.hasContent()) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  init();
})();
