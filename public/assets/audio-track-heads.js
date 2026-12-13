(function () {
  const root = window.RuneAudio;
  const { store, edit } = root;
  const { el, dbToGain, gainToDb } = root.util;
  const { icon } = root.icons;
  const { state } = store;

  const MIN_DB = -40;
  const MAX_DB = 12;

  let container = null;
  const nodes = new Map();

  function volumeToSlider(volume) {
    return volume <= 0 ? MIN_DB : Math.max(MIN_DB, Math.min(MAX_DB, gainToDb(volume)));
  }

  function sliderToVolume(value) {
    return value <= MIN_DB ? 0 : dbToGain(value);
  }

  function volumeText(volume) {
    return volume <= 0 ? '-\u221e' : (gainToDb(volume) > 0 ? '+' : '') + gainToDb(volume).toFixed(1) + ' dB';
  }

  function panText(pan) {
    const percent = Math.round(Math.abs(pan) * 100);
    if (percent === 0) return 'Center';
    return (pan < 0 ? 'L ' : 'R ') + percent + '%';
  }

  function iconButton(name, title, action) {
    return el('button', { class: 'icon-btn', type: 'button', title, 'aria-label': title, html: icon(name), 'data-act': action });
  }

  function createHead(track) {
    const name = el('input', { class: 'th-name', type: 'text', maxlength: 40, 'aria-label': 'Track name' });
    const mute = el('button', { class: 'mini-btn th-mute', type: 'button', text: 'M', title: 'Mute this track', 'data-act': 'mute' });
    const solo = el('button', { class: 'mini-btn th-solo', type: 'button', text: 'S', title: 'Solo: hear only soloed tracks', 'data-act': 'solo' });
    const color = el('input', { class: 'th-color', type: 'color', title: 'Track colour', 'aria-label': 'Track colour' });
    const volume = el('input', { type: 'range', min: MIN_DB, max: MAX_DB, step: 0.5, 'aria-label': 'Track volume' });
    const volumeValue = el('span', { class: 'th-value' });
    const pan = el('input', { type: 'range', min: -1, max: 1, step: 0.01, 'aria-label': 'Track pan' });
    const panValue = el('span', { class: 'th-value' });
    const head = el(
      'div',
      { class: 'track-head', 'data-id': track.id },
      el('div', { class: 'th-row' }, name, iconButton('up', 'Move track up', 'up'), iconButton('down', 'Move track down', 'down'), iconButton('trash', 'Delete track', 'delete')),
      el('div', { class: 'th-row' }, mute, solo, iconButton('fileAdd', 'Add an audio file to this track at the playhead', 'add-file'), color),
      el('label', { class: 'th-slider' }, el('span', { text: 'Vol' }), volume, volumeValue),
      el('label', { class: 'th-slider' }, el('span', { text: 'Pan' }), pan, panValue)
    );
    const node = { head, name, mute, solo, color, volume, volumeValue, pan, panValue, trackId: track.id };

    const find = () => store.findTrack(node.trackId);
    head.addEventListener('pointerdown', () => {
      if (state.selectedTrackId !== node.trackId) {
        state.selectedClips = [];
        store.selectTrack(node.trackId);
      }
    });
    name.addEventListener('change', () => {
      find().name = name.value.trim() || find().name;
      store.commit('Rename track');
    });
    color.addEventListener('input', () => {
      find().color = color.value;
      store.bus.emit('view');
    });
    color.addEventListener('change', () => store.commit('Track colour'));
    volume.addEventListener('input', () => {
      find().volume = sliderToVolume(Number(volume.value));
      volumeValue.textContent = volumeText(find().volume);
      store.bus.emit('mixer');
    });
    volume.addEventListener('change', () => store.commit('Track volume', { merge: true }));
    volume.addEventListener('dblclick', () => {
      find().volume = 1;
      store.bus.emit('mixer');
      store.commit('Track volume');
    });
    pan.addEventListener('input', () => {
      find().pan = Number(pan.value);
      panValue.textContent = panText(find().pan);
      store.bus.emit('mixer');
    });
    pan.addEventListener('change', () => store.commit('Track pan', { merge: true }));
    pan.addEventListener('dblclick', () => {
      find().pan = 0;
      store.bus.emit('mixer');
      store.commit('Track pan');
    });
    head.addEventListener('click', (event) => {
      const button = event.target.closest('[data-act]');
      if (!button) return;
      const track = find();
      const action = button.dataset.act;
      if (action === 'mute') {
        track.mute = !track.mute;
        store.bus.emit('mixer');
        store.commit(track.mute ? 'Mute track' : 'Unmute track');
      } else if (action === 'solo') {
        track.solo = !track.solo;
        store.bus.emit('mixer');
        store.commit(track.solo ? 'Solo track' : 'Unsolo track');
      } else if (action === 'up') {
        edit.moveTrack(track.id, -1);
      } else if (action === 'down') {
        edit.moveTrack(track.id, 1);
      } else if (action === 'delete') {
        edit.removeTrack(track.id);
      } else if (action === 'add-file') {
        store.bus.emit('addFileToTrack', track.id);
      }
    });
    return node;
  }

  function updateHead(node, track) {
    const typing = document.activeElement === node.name;
    if (!typing) node.name.value = track.name;
    node.color.value = track.color;
    node.head.style.height = state.trackHeight + 'px';
    node.head.style.setProperty('--track-color', track.color);
    node.head.classList.toggle('selected', state.selectedTrackId === track.id);
    node.mute.classList.toggle('on', track.mute);
    node.solo.classList.toggle('on', track.solo);
    node.mute.setAttribute('aria-pressed', String(track.mute));
    node.solo.setAttribute('aria-pressed', String(track.solo));
    node.volume.value = volumeToSlider(track.volume);
    node.volumeValue.textContent = volumeText(track.volume);
    node.pan.value = track.pan;
    node.panValue.textContent = panText(track.pan);
  }

  function sync() {
    if (!container) return;
    const wanted = new Set(state.tracks.map((track) => track.id));
    for (const [id, node] of nodes) {
      if (!wanted.has(id)) {
        node.head.remove();
        nodes.delete(id);
      }
    }
    state.tracks.forEach((track, index) => {
      let node = nodes.get(track.id);
      if (!node) {
        node = createHead(track);
        nodes.set(track.id, node);
      }
      updateHead(node, track);
      if (container.children[index] !== node.head) container.insertBefore(node.head, container.children[index] || null);
    });
  }

  function init(target) {
    container = target;
    store.bus.on('structure', sync);
    store.bus.on('selection', sync);
    sync();
  }

  root.trackHeads = { init, sync };
})();
