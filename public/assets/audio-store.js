(function () {
  const root = window.RuneAudio;
  const { createEmitter, uid, TRACK_COLORS } = root.util;

  const HISTORY_LIMIT = 150;
  const MERGE_WINDOW_MS = 1200;

  const bus = createEmitter();

  const state = {
    tracks: [],
    selection: null,
    selectedClips: [],
    selectedTrackId: null,
    playhead: 0,
    masterVolume: 1,
    loop: false,
    snap: true,
    follow: true,
    pixelsPerSecond: 80,
    trackHeight: 132,
    dirty: false,
    busy: false,
    clipboard: null
  };

  let history = [];
  let historyIndex = -1;
  let lastCommitTime = 0;
  let trackCounter = 0;

  function createAsset(name, buffer) {
    return { id: uid('asset'), name, buffer, peaks: null };
  }

  function createTrack(options) {
    const settings = options || {};
    trackCounter += 1;
    return {
      id: uid('track'),
      name: settings.name || 'Track ' + trackCounter,
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
      color: settings.color || TRACK_COLORS[(trackCounter - 1) % TRACK_COLORS.length],
      clips: []
    };
  }

  function createClip(asset, options) {
    const settings = options || {};
    const offset = settings.offset || 0;
    return {
      id: uid('clip'),
      asset,
      name: settings.name || asset.name,
      start: settings.start || 0,
      offset,
      duration: settings.duration !== undefined ? settings.duration : asset.buffer.duration - offset,
      gain: settings.gain === undefined ? 1 : settings.gain,
      fadeIn: settings.fadeIn || 0,
      fadeOut: settings.fadeOut || 0
    };
  }

  function cloneClip(clip, overrides) {
    return Object.assign({}, clip, { id: uid('clip') }, overrides || {});
  }

  function snapshotTracks(tracks) {
    return tracks.map((track) => Object.assign({}, track, { clips: track.clips.map((clip) => Object.assign({}, clip)) }));
  }

  function clipEnd(clip) {
    return clip.start + clip.duration;
  }

  function clipFades(clip) {
    const fadeIn = Math.min(Math.max(0, clip.fadeIn), clip.duration);
    const fadeOut = Math.min(Math.max(0, clip.fadeOut), clip.duration - fadeIn);
    return { fadeIn, fadeOut };
  }

  function projectEnd() {
    let end = 0;
    for (const track of state.tracks) for (const clip of track.clips) end = Math.max(end, clipEnd(clip));
    return end;
  }

  function hasContent() {
    return state.tracks.some((track) => track.clips.length > 0);
  }

  function findTrack(id) {
    return state.tracks.find((track) => track.id === id) || null;
  }

  function trackOfClip(clip) {
    return state.tracks.find((track) => track.clips.includes(clip)) || null;
  }

  function findClip(id) {
    for (const track of state.tracks) {
      const clip = track.clips.find((candidate) => candidate.id === id);
      if (clip) return { track, clip };
    }
    return null;
  }

  function selectedEntries() {
    return state.selectedClips.map(findClip).filter(Boolean);
  }

  function activeRange() {
    const range = state.selection;
    return range && range.end - range.start > 0.004 ? range : null;
  }

  function anySolo() {
    return state.tracks.some((track) => track.solo);
  }

  function pruneSelection() {
    state.selectedClips = state.selectedClips.filter((id) => findClip(id));
    if (state.selectedTrackId && !findTrack(state.selectedTrackId)) state.selectedTrackId = null;
  }

  function resetHistory() {
    history = [{ label: 'Start', tracks: [] }];
    historyIndex = 0;
    bus.emit('history');
  }

  function commit(label, options) {
    const merge = options && options.merge;
    const now = performance.now();
    const entry = { label, tracks: snapshotTracks(state.tracks) };
    const canMerge = merge && historyIndex === history.length - 1 && history[historyIndex].label === label && now - lastCommitTime < MERGE_WINDOW_MS && historyIndex > 0;
    if (canMerge) {
      history[historyIndex] = entry;
    } else {
      history = history.slice(0, historyIndex + 1);
      history.push(entry);
      if (history.length > HISTORY_LIMIT) history.shift();
      historyIndex = history.length - 1;
    }
    lastCommitTime = now;
    state.dirty = true;
    pruneSelection();
    bus.emit('structure');
    bus.emit('history');
  }

  function restore(index) {
    historyIndex = index;
    state.tracks = snapshotTracks(history[index].tracks);
    state.dirty = true;
    pruneSelection();
    bus.emit('structure');
    bus.emit('history');
  }

  function undo() {
    if (historyIndex <= 0) return null;
    const label = history[historyIndex].label;
    restore(historyIndex - 1);
    return label;
  }

  function redo() {
    if (historyIndex >= history.length - 1) return null;
    restore(historyIndex + 1);
    return history[historyIndex].label;
  }

  function historyInfo() {
    return {
      undoLabel: historyIndex > 0 ? history[historyIndex].label : null,
      redoLabel: historyIndex < history.length - 1 ? history[historyIndex + 1].label : null
    };
  }

  function reset() {
    state.tracks = [];
    state.selection = null;
    state.selectedClips = [];
    state.selectedTrackId = null;
    state.playhead = 0;
    state.dirty = false;
    state.clipboard = null;
    trackCounter = 0;
    resetHistory();
    bus.emit('structure');
    bus.emit('selection');
    bus.emit('playhead');
  }

  function setSelection(range) {
    if (!range) state.selection = null;
    else state.selection = { start: Math.max(0, Math.min(range.start, range.end)), end: Math.max(0, Math.max(range.start, range.end)) };
    bus.emit('selection');
  }

  function selectClips(ids, additive) {
    if (additive) {
      const next = new Set(state.selectedClips);
      for (const id of ids) {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      }
      state.selectedClips = [...next];
    } else {
      state.selectedClips = [...ids];
    }
    bus.emit('selection');
  }

  function selectTrack(id) {
    state.selectedTrackId = id;
    bus.emit('selection');
  }

  function setPlayhead(time) {
    state.playhead = Math.max(0, time);
    bus.emit('playhead');
  }

  function say(text, kind) {
    bus.emit('message', { text, kind: kind || 'good' });
  }

  function addTrack(track, index) {
    if (index === undefined) state.tracks.push(track);
    else state.tracks.splice(index, 0, track);
    return track;
  }

  resetHistory();

  root.store = {
    state,
    bus,
    createAsset,
    createTrack,
    createClip,
    cloneClip,
    snapshotTracks,
    clipEnd,
    clipFades,
    projectEnd,
    hasContent,
    findTrack,
    findClip,
    trackOfClip,
    selectedEntries,
    activeRange,
    anySolo,
    commit,
    undo,
    redo,
    historyInfo,
    reset,
    setSelection,
    selectClips,
    selectTrack,
    setPlayhead,
    say,
    addTrack
  };
})();
