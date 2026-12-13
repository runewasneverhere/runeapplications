(function () {
  const root = window.RuneAudio;
  const { store } = root;
  const { MIN_CLIP, stripExtension } = root.util;
  const { state, clipEnd } = store;
  const EPS = 1e-6;

  function splitClip(track, clip, time) {
    const local = time - clip.start;
    if (local <= MIN_CLIP || local >= clip.duration - MIN_CLIP) return null;
    const right = store.cloneClip(clip, { start: time, offset: clip.offset + local, duration: clip.duration - local, fadeIn: 0 });
    clip.duration = local;
    clip.fadeOut = 0;
    track.clips.splice(track.clips.indexOf(clip) + 1, 0, right);
    return right;
  }

  function isolate(track, clip, start, end) {
    let middle = clip;
    if (end <= middle.start + MIN_CLIP || start >= clipEnd(middle) - MIN_CLIP) return null;
    if (start > middle.start + MIN_CLIP) middle = splitClip(track, middle, start) || middle;
    if (end < clipEnd(middle) - MIN_CLIP) splitClip(track, middle, end);
    return middle;
  }

  function resolveTargets() {
    const range = store.activeRange();
    let entries = [];
    if (state.selectedClips.length) {
      entries = store.selectedEntries();
    } else if (range) {
      const track = store.findTrack(state.selectedTrackId);
      const tracks = track ? [track] : state.tracks;
      for (const candidate of tracks) {
        for (const clip of candidate.clips) {
          if (clip.start < range.end - EPS && clipEnd(clip) > range.start + EPS) entries.push({ track: candidate, clip });
        }
      }
    }
    return { range, entries };
  }

  function requireTargets() {
    const targets = resolveTargets();
    if (!targets.entries.length) {
      store.say('Select a clip or drag a time range on a track first.', 'warn');
      return null;
    }
    return targets;
  }

  function trimmedCopy(clip, from, to) {
    return store.cloneClip(clip, {
      start: from,
      offset: clip.offset + (from - clip.start),
      duration: to - from,
      fadeIn: from <= clip.start + EPS ? clip.fadeIn : 0,
      fadeOut: to >= clipEnd(clip) - EPS ? clip.fadeOut : 0
    });
  }

  function copyTargets() {
    const targets = requireTargets();
    if (!targets) return false;
    const { range, entries } = targets;
    const pieces = [];
    for (const { track, clip } of entries) {
      const from = range ? Math.max(range.start, clip.start) : clip.start;
      const to = range ? Math.min(range.end, clipEnd(clip)) : clipEnd(clip);
      if (to - from <= MIN_CLIP) continue;
      pieces.push({ trackIndex: state.tracks.indexOf(track), clip: trimmedCopy(clip, from, to) });
    }
    if (!pieces.length) return false;
    const origin = Math.min(...pieces.map((piece) => piece.clip.start));
    for (const piece of pieces) piece.clip.start -= origin;
    state.clipboard = { pieces, baseTrack: Math.min(...pieces.map((piece) => piece.trackIndex)) };
    store.bus.emit('clipboard');
    return true;
  }

  function removeTargets(ripple, label) {
    const targets = requireTargets();
    if (!targets) return false;
    const { range, entries } = targets;
    if (range) {
      const tracks = [...new Set(entries.map((entry) => entry.track))];
      for (const track of tracks) {
        const subjects = ripple ? [...track.clips] : entries.filter((entry) => entry.track === track).map((entry) => entry.clip);
        for (const clip of subjects) {
          const piece = isolate(track, clip, range.start, range.end);
          if (piece) track.clips.splice(track.clips.indexOf(piece), 1);
        }
        if (ripple) {
          const gap = range.end - range.start;
          for (const clip of track.clips) if (clip.start >= range.end - EPS) clip.start -= gap;
        }
      }
      store.setSelection(null);
      store.setPlayhead(range.start);
    } else {
      for (const { track, clip } of entries) {
        track.clips.splice(track.clips.indexOf(clip), 1);
        if (ripple) for (const other of track.clips) if (other.start >= clipEnd(clip) - EPS) other.start = Math.max(0, other.start - clip.duration);
      }
      state.selectedClips = [];
    }
    store.commit(label);
    return true;
  }

  function deleteTargets(ripple) {
    return removeTargets(ripple, ripple ? 'Delete and close gap' : 'Delete');
  }

  function cutTargets() {
    const hasRange = !!store.activeRange();
    if (!copyTargets()) return false;
    return removeTargets(hasRange, 'Cut');
  }

  function paste() {
    const clipboard = state.clipboard;
    if (!clipboard) {
      store.say('Nothing to paste yet. Copy or cut something first.', 'warn');
      return false;
    }
    let baseIndex = state.tracks.indexOf(store.findTrack(state.selectedTrackId));
    if (baseIndex < 0) baseIndex = 0;
    const pasted = [];
    for (const piece of clipboard.pieces) {
      const index = baseIndex + piece.trackIndex - clipboard.baseTrack;
      while (state.tracks.length <= index) store.addTrack(store.createTrack());
      const clip = store.cloneClip(piece.clip, { start: state.playhead + piece.clip.start });
      state.tracks[index].clips.push(clip);
      pasted.push(clip.id);
    }
    state.selectedClips = pasted;
    store.commit('Paste');
    return true;
  }

  function splitAtPlayhead() {
    const range = store.activeRange();
    const times = range ? [range.start, range.end] : [state.playhead];
    let splits = 0;
    for (const time of times) {
      let candidates = [];
      if (state.selectedClips.length) {
        candidates = store.selectedEntries();
      } else {
        const selectedTrack = store.findTrack(state.selectedTrackId);
        for (const track of selectedTrack ? [selectedTrack] : state.tracks) for (const clip of track.clips) candidates.push({ track, clip });
      }
      for (const { track, clip } of candidates) {
        const right = splitClip(track, clip, time);
        if (!right) continue;
        splits += 1;
        if (state.selectedClips.includes(clip.id)) state.selectedClips.push(right.id);
      }
    }
    if (!splits) {
      store.say('Move the playhead over a clip to split it.', 'warn');
      return false;
    }
    store.commit('Split');
    return true;
  }

  function duplicateClips() {
    const entries = store.selectedEntries();
    if (!entries.length) {
      store.say('Select a clip to duplicate.', 'warn');
      return false;
    }
    const first = Math.min(...entries.map((entry) => entry.clip.start));
    const last = Math.max(...entries.map((entry) => clipEnd(entry.clip)));
    const created = [];
    for (const { track, clip } of entries) {
      const copy = store.cloneClip(clip, { start: clip.start + (last - first) });
      track.clips.push(copy);
      created.push(copy.id);
    }
    state.selectedClips = created;
    store.commit('Duplicate');
    return true;
  }

  function trimToSelection() {
    const range = store.activeRange();
    if (!range) {
      store.say('Drag a time range first, then trim the project to it.', 'warn');
      return false;
    }
    for (const track of state.tracks) {
      for (const clip of [...track.clips]) isolate(track, clip, range.start, range.end);
      track.clips = track.clips.filter((clip) => clip.start >= range.start - EPS && clipEnd(clip) <= range.end + EPS);
      for (const clip of track.clips) clip.start = Math.max(0, clip.start - range.start);
    }
    store.setSelection(null);
    store.setPlayhead(0);
    store.commit('Trim to selection');
    return true;
  }

  function selectAll() {
    state.selectedClips = state.tracks.flatMap((track) => track.clips.map((clip) => clip.id));
    store.setSelection(store.projectEnd() > 0 ? { start: 0, end: store.projectEnd() } : null);
    store.selectClips(state.selectedClips, false);
  }

  function nudgeSelected(delta) {
    const entries = store.selectedEntries();
    if (!entries.length) return false;
    const lowest = Math.min(...entries.map((entry) => entry.clip.start));
    const applied = Math.max(delta, -lowest);
    for (const { clip } of entries) clip.start += applied;
    store.commit('Nudge clip', { merge: true });
    return true;
  }

  function addTrackWithClip(asset, name) {
    const track = store.createTrack({ name: stripExtension(name || asset.name).slice(0, 40) });
    const clip = store.createClip(asset, { start: 0 });
    track.clips.push(clip);
    store.addTrack(track);
    state.selectedClips = [clip.id];
    state.selectedTrackId = track.id;
    return { track, clip };
  }

  function addClipToTrack(track, asset, start, options) {
    const clip = store.createClip(asset, Object.assign({ start }, options || {}));
    track.clips.push(clip);
    state.selectedClips = [clip.id];
    state.selectedTrackId = track.id;
    return clip;
  }

  function insertGenerated(asset, name, placement) {
    if (placement.mode === 'selected') {
      const track = store.findTrack(state.selectedTrackId);
      if (track) {
        const at = state.playhead;
        if (placement.ripple) {
          for (const clip of [...track.clips]) {
            if (clip.start < at - EPS && clipEnd(clip) > at + EPS) splitClip(track, clip, at);
          }
          for (const clip of track.clips) if (clip.start >= at - EPS) clip.start += asset.buffer.duration;
        }
        addClipToTrack(track, asset, at, { name });
        store.commit('Insert ' + name.toLowerCase());
        return;
      }
    }
    const created = addTrackWithClip(asset, name);
    created.clip.name = name;
    created.track.name = name;
    store.commit('Add ' + name.toLowerCase());
  }

  function removeTrack(id) {
    state.tracks = state.tracks.filter((track) => track.id !== id);
    store.commit('Delete track');
  }

  function moveTrack(id, direction) {
    const index = state.tracks.findIndex((track) => track.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= state.tracks.length) return;
    const [track] = state.tracks.splice(index, 1);
    state.tracks.splice(target, 0, track);
    store.commit('Reorder tracks');
  }

  function addEmptyTrack() {
    const track = store.addTrack(store.createTrack());
    state.selectedTrackId = track.id;
    store.commit('Add track');
    return track;
  }

  root.edit = {
    splitClip,
    isolate,
    resolveTargets,
    requireTargets,
    copyTargets,
    cutTargets,
    deleteTargets,
    paste,
    splitAtPlayhead,
    duplicateClips,
    trimToSelection,
    selectAll,
    nudgeSelected,
    addTrackWithClip,
    addClipToTrack,
    insertGenerated,
    removeTrack,
    moveTrack,
    addEmptyTrack
  };
})();
