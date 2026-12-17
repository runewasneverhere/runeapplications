(function () {
  const root = window.RuneAudio;
  const { store, engine, peaks } = root;
  const { clamp, formatTime, MIN_CLIP } = root.util;
  const { state, clipEnd } = store;

  const RULER_HEIGHT = 30;
  const CLIP_HEADER = 17;
  const LANE_PAD = 3;
  const EDGE_ZONE = 6;
  const MIN_PPS = 0.05;
  const MAX_PPS = 60000;
  const DRAG_THRESHOLD = 3;
  const SNAP_PIXELS = 8;
  const STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

  const colors = {
    lane: '#3a0a12',
    laneAlt: '#410c15',
    laneSelected: '#51101b',
    border: '#5e1523',
    ruler: '#2c060c',
    rulerText: '#ffe3e6',
    rulerTick: '#c98a93',
    playhead: '#ffffff',
    empty: '#d9a3ab'
  };

  let scroll = null;
  let headsInner = null;
  let stage = null;
  let baseCanvas = null;
  let overlayCanvas = null;
  let sizer = null;
  let baseContext = null;
  let overlayContext = null;
  let width = 0;
  let height = 0;
  let ratio = 1;
  let baseQueued = false;
  let overlayQueued = false;
  let drag = null;
  let lows = new Float32Array(2048);
  let highs = new Float32Array(2048);

  function tint(hex, alpha) {
    const value = parseInt(hex.slice(1), 16);
    return 'rgba(' + (value >> 16) + ',' + ((value >> 8) & 255) + ',' + (value & 255) + ',' + alpha + ')';
  }

  function lighten(hex, amount) {
    const value = parseInt(hex.slice(1), 16);
    const channel = (shift) => Math.round(((value >> shift) & 255) * (1 - amount) + 255 * amount);
    return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')';
  }

  function pps() {
    return state.pixelsPerSecond;
  }

  function timeToX(time) {
    return time * pps() - scroll.scrollLeft;
  }

  function xToTime(x) {
    return (x + scroll.scrollLeft) / pps();
  }

  function laneTop(index) {
    return RULER_HEIGHT + index * state.trackHeight - scroll.scrollTop;
  }

  function trackIndexAt(y) {
    if (y < RULER_HEIGHT) return -1;
    const index = Math.floor((y - RULER_HEIGHT + scroll.scrollTop) / state.trackHeight);
    return index >= state.tracks.length ? -2 : index;
  }

  function requestBase() {
    if (baseQueued) return;
    baseQueued = true;
    requestAnimationFrame(() => {
      baseQueued = false;
      drawBase();
      drawOverlay();
    });
  }

  function requestOverlay() {
    if (overlayQueued || baseQueued) return;
    overlayQueued = true;
    requestAnimationFrame(() => {
      overlayQueued = false;
      drawOverlay();
    });
  }

  function niceStep() {
    for (const step of STEPS) if (step * pps() >= 90) return step;
    return STEPS[STEPS.length - 1];
  }

  function drawRuler(context) {
    context.fillStyle = colors.ruler;
    context.fillRect(0, 0, width, RULER_HEIGHT);
    context.strokeStyle = colors.border;
    context.beginPath();
    context.moveTo(0, RULER_HEIGHT - 0.5);
    context.lineTo(width, RULER_HEIGHT - 0.5);
    context.stroke();
    const step = niceStep();
    const decimals = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
    const subdivisions = step === 1 || step === 10 || step === 0.1 || step === 0.01 || step === 0.001 || step % 15 === 0 ? 5 : 4;
    const firstIndex = Math.floor(xToTime(0) / step) - 1;
    const lastIndex = Math.ceil(xToTime(width) / step) + 1;
    context.font = '11px Helvetica, Arial, sans-serif';
    context.textBaseline = 'middle';
    context.fillStyle = colors.rulerText;
    context.strokeStyle = colors.rulerTick;
    context.beginPath();
    for (let index = Math.max(0, firstIndex); index <= lastIndex; index++) {
      const x = Math.round(timeToX(index * step)) + 0.5;
      context.moveTo(x, RULER_HEIGHT - 12);
      context.lineTo(x, RULER_HEIGHT);
      for (let part = 1; part < subdivisions; part++) {
        const minor = Math.round(timeToX(index * step + (step * part) / subdivisions)) + 0.5;
        context.moveTo(minor, RULER_HEIGHT - 5);
        context.lineTo(minor, RULER_HEIGHT);
      }
    }
    context.stroke();
    for (let index = Math.max(0, firstIndex); index <= lastIndex; index++) {
      context.fillText(formatTime(index * step, decimals), timeToX(index * step) + 4, 11);
    }
  }

  function ensureScratch(count) {
    if (lows.length >= count) return;
    lows = new Float32Array(count);
    highs = new Float32Array(count);
  }

  function drawWaveform(context, clip, x0, x1, top, bottom, color) {
    const asset = clip.asset;
    const rate = asset.buffer.sampleRate;
    const channelCount = Math.min(2, asset.buffer.numberOfChannels);
    const first = Math.max(0, Math.floor(x0));
    const last = Math.min(width, Math.ceil(x1));
    const count = last - first;
    if (count <= 0) return;
    ensureScratch(count);
    const samplesPerPixel = rate / pps();
    const startSample = (xToTime(first) - clip.start + clip.offset) * rate;
    const regionHeight = (bottom - top) / channelCount;
    context.fillStyle = color;
    context.strokeStyle = color;
    for (let channel = 0; channel < channelCount; channel++) {
      const middle = top + regionHeight * (channel + 0.5);
      const amplitude = (regionHeight / 2 - 1) * clip.gain;
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(first, Math.round(middle), count, 1);
      context.fillStyle = color;
      if (samplesPerPixel < 0.7) {
        const data = asset.buffer.getChannelData(channel);
        const from = Math.max(0, Math.floor(startSample) - 1);
        const to = Math.min(data.length - 1, Math.ceil(startSample + count * samplesPerPixel) + 1);
        context.beginPath();
        for (let index = from; index <= to; index++) {
          const x = timeToX(clip.start + index / rate - clip.offset);
          const y = middle - clamp(data[index] * clip.gain, -1, 1) * (regionHeight / 2 - 1);
          if (index === from) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
        if (samplesPerPixel < 0.12) {
          for (let index = from; index <= to; index++) {
            const x = timeToX(clip.start + index / rate - clip.offset);
            const y = middle - clamp(data[index] * clip.gain, -1, 1) * (regionHeight / 2 - 1);
            context.fillRect(x - 2, y - 2, 4, 4);
          }
        }
      } else {
        peaks.columns(asset, channel, startSample, samplesPerPixel, count, lows, highs);
        for (let pixel = 0; pixel < count; pixel++) {
          const high = clamp(highs[pixel] * amplitude, -regionHeight / 2, regionHeight / 2);
          const low = clamp(lows[pixel] * amplitude, -regionHeight / 2, regionHeight / 2);
          const y = middle - high;
          context.fillRect(first + pixel, y, 1, Math.max(1, high - low));
        }
      }
    }
  }

  function drawClip(context, track, clip, laneY, selected) {
    const x0 = timeToX(clip.start);
    const x1 = Math.max(x0 + 2, timeToX(clipEnd(clip)));
    if (x1 < 0 || x0 > width) return;
    const top = laneY + LANE_PAD;
    const bottom = laneY + state.trackHeight - LANE_PAD;
    const bodyTop = top + CLIP_HEADER;
    context.fillStyle = tint(track.color, 0.2);
    context.fillRect(x0, top, x1 - x0, bottom - top);
    context.fillStyle = selected ? track.color : tint(track.color, 0.82);
    context.fillRect(x0, top, x1 - x0, CLIP_HEADER);

    context.save();
    context.beginPath();
    context.rect(Math.max(x0, 0), top, Math.min(x1, width) - Math.max(x0, 0), bottom - top);
    context.clip();
    context.fillStyle = '#2a0b11';
    context.font = '600 11px Helvetica, Arial, sans-serif';
    context.textBaseline = 'middle';
    context.fillText(clip.name, Math.max(x0, 0) + 8, top + CLIP_HEADER / 2 + 1);
    drawWaveform(context, clip, x0, x1, bodyTop + 2, bottom - 2, lighten(track.color, 0.55));
    const { fadeIn, fadeOut } = store.clipFades(clip);
    context.fillStyle = 'rgba(10,3,5,0.5)';
    context.strokeStyle = 'rgba(255,255,255,0.8)';
    context.lineWidth = 1;
    if (fadeIn > 0) {
      const fx = x0 + fadeIn * pps();
      context.beginPath();
      context.moveTo(x0, bodyTop);
      context.lineTo(fx, bodyTop);
      context.lineTo(x0, bottom);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(x0, bottom);
      context.lineTo(fx, bodyTop);
      context.stroke();
    }
    if (fadeOut > 0) {
      const fx = x1 - fadeOut * pps();
      context.beginPath();
      context.moveTo(x1, bodyTop);
      context.lineTo(fx, bodyTop);
      context.lineTo(x1, bottom);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(x1, bottom);
      context.lineTo(fx, bodyTop);
      context.stroke();
    }
    if (x1 - x0 > 36) {
      context.fillStyle = '#ffffff';
      context.strokeStyle = '#2a0b11';
      for (const handleX of [x0 + fadeIn * pps(), x1 - fadeOut * pps()]) {
        const hx = clamp(handleX, x0 + 4, x1 - 4);
        context.fillRect(hx - 3, top + 5, 7, 7);
        context.strokeRect(hx - 2.5, top + 5.5, 6, 6);
      }
    }
    context.restore();

    context.lineWidth = selected ? 2 : 1;
    context.strokeStyle = selected ? '#ffffff' : tint(track.color, 0.7);
    context.strokeRect(x0 + 0.5, top + 0.5, x1 - x0 - 1, bottom - top - 1);
    context.lineWidth = 1;
  }

  function drawBase() {
    if (!baseContext) return;
    const context = baseContext;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = colors.lane;
    context.fillRect(0, 0, width, height);
    context.save();
    context.beginPath();
    context.rect(0, RULER_HEIGHT, width, height - RULER_HEIGHT);
    context.clip();
    state.tracks.forEach((track, index) => {
      const y = laneTop(index);
      if (y + state.trackHeight < RULER_HEIGHT || y > height) return;
      context.fillStyle = track.id === state.selectedTrackId ? colors.laneSelected : index % 2 ? colors.laneAlt : colors.lane;
      context.fillRect(0, y, width, state.trackHeight);
      context.fillStyle = colors.border;
      context.fillRect(0, y + state.trackHeight - 1, width, 1);
      for (const clip of track.clips) drawClip(context, track, clip, y, state.selectedClips.includes(clip.id));
    });
    if (!state.tracks.length) {
      context.fillStyle = colors.empty;
      context.font = '14px Helvetica, Arial, sans-serif';
      context.textAlign = 'center';
      context.fillText('No tracks yet. Use "Add audio file" or "Add empty track".', width / 2, RULER_HEIGHT + 60);
      context.textAlign = 'start';
    }
    context.restore();
    drawRuler(context);
  }

  function targetRows() {
    const rows = new Set();
    if (state.selectedClips.length) {
      for (const entry of store.selectedEntries()) rows.add(state.tracks.indexOf(entry.track));
    } else if (state.selectedTrackId) {
      rows.add(state.tracks.findIndex((track) => track.id === state.selectedTrackId));
    } else {
      state.tracks.forEach((track, index) => rows.add(index));
    }
    return rows;
  }

  function drawOverlay() {
    if (!overlayContext) return;
    const context = overlayContext;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const selection = state.selection;
    if (selection && selection.end > selection.start) {
      const x0 = timeToX(selection.start);
      const x1 = timeToX(selection.end);
      context.fillStyle = 'rgba(255,255,255,0.35)';
      context.fillRect(x0, 2, Math.max(1, x1 - x0), RULER_HEIGHT - 4);
      context.fillStyle = 'rgba(255,255,255,0.16)';
      for (const row of targetRows()) {
        const y = Math.max(RULER_HEIGHT, laneTop(row));
        const bottom = laneTop(row) + state.trackHeight;
        if (bottom > RULER_HEIGHT && y < height) context.fillRect(x0, y, Math.max(1, x1 - x0), bottom - y);
      }
      context.fillStyle = 'rgba(255,255,255,0.7)';
      context.fillRect(x0, RULER_HEIGHT, 1, height);
      context.fillRect(x1 - 1, RULER_HEIGHT, 1, height);
    }
    const x = timeToX(state.playhead);
    if (x >= -8 && x <= width + 8) {
      context.fillStyle = colors.playhead;
      context.fillRect(Math.round(x) - 0.5, 0, 1.5, height);
      context.beginPath();
      context.moveTo(x - 6, 0);
      context.lineTo(x + 6.5, 0);
      context.lineTo(x + 0.25, 11);
      context.closePath();
      context.fill();
    }
  }

  function updateExtent() {
    const viewSeconds = width / pps();
    const seconds = Math.max(viewSeconds, store.projectEnd() + Math.max(4, viewSeconds * 0.4));
    sizer.style.width = Math.ceil(seconds * pps()) + 'px';
    sizer.style.height = RULER_HEIGHT + state.tracks.length * state.trackHeight + 'px';
  }

  function updateLayout() {
    const content = RULER_HEIGHT + state.tracks.length * state.trackHeight + 18;
    const maximum = Math.max(340, Math.floor(window.innerHeight * 0.64));
    const desired = clamp(content, RULER_HEIGHT + 150, maximum);
    scroll.style.height = desired + 'px';
    resizeCanvases();
    updateExtent();
    headsInner.style.transform = 'translateY(' + -scroll.scrollTop + 'px)';
  }

  function resizeCanvases() {
    ratio = window.devicePixelRatio || 1;
    width = scroll.clientWidth;
    height = scroll.clientHeight;
    stage.style.width = width + 'px';
    stage.style.height = height + 'px';
    for (const canvas of [baseCanvas, overlayCanvas]) {
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
    }
    requestBase();
  }

  function setZoom(next, anchorX) {
    const anchor = xToTime(anchorX);
    state.pixelsPerSecond = clamp(next, MIN_PPS, MAX_PPS);
    updateExtent();
    scroll.scrollLeft = anchor * pps() - anchorX;
    store.bus.emit('view');
    requestBase();
  }

  function zoomBy(factor) {
    const playheadX = timeToX(state.playhead);
    const anchor = playheadX >= 0 && playheadX <= width ? playheadX : width / 2;
    setZoom(pps() * factor, anchor);
  }

  function zoomFit() {
    const end = Math.max(store.projectEnd(), 0.5);
    state.pixelsPerSecond = clamp((width - 30) / end, MIN_PPS, MAX_PPS);
    updateExtent();
    scroll.scrollLeft = 0;
    store.bus.emit('view');
    requestBase();
  }

  function zoomToSelection() {
    const range = store.activeRange();
    if (!range) {
      store.say('Drag a time range first, then zoom to it.', 'warn');
      return;
    }
    state.pixelsPerSecond = clamp((width - 40) / (range.end - range.start), MIN_PPS, MAX_PPS);
    updateExtent();
    scroll.scrollLeft = range.start * pps() - 20;
    store.bus.emit('view');
    requestBase();
  }

  function revealTime(time) {
    const x = timeToX(time);
    if (x < 0 || x > width - 30) scroll.scrollLeft = time * pps() - Math.min(60, width / 4);
  }

  function localPoint(event) {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function hitTest(x, y) {
    const index = trackIndexAt(y);
    if (index < 0) return null;
    const track = state.tracks[index];
    const laneY = laneTop(index);
    for (let position = track.clips.length - 1; position >= 0; position--) {
      const clip = track.clips[position];
      const x0 = timeToX(clip.start);
      const x1 = Math.max(x0 + 2, timeToX(clipEnd(clip)));
      const top = laneY + LANE_PAD;
      if (x < x0 - 2 || x > x1 + 2 || y < top || y > laneY + state.trackHeight - LANE_PAD) continue;
      const edge = Math.min(EDGE_ZONE, (x1 - x0) / 3);
      const inHeader = y < top + CLIP_HEADER;
      if (inHeader && x1 - x0 > 36) {
        const { fadeIn, fadeOut } = store.clipFades(clip);
        if (Math.abs(x - clamp(x0 + fadeIn * pps(), x0 + 4, x1 - 4)) <= 6) return { track, clip, index, zone: 'fadeIn' };
        if (Math.abs(x - clamp(x1 - fadeOut * pps(), x0 + 4, x1 - 4)) <= 6) return { track, clip, index, zone: 'fadeOut' };
      }
      if (x - x0 <= edge) return { track, clip, index, zone: 'trimStart' };
      if (x1 - x <= edge) return { track, clip, index, zone: 'trimEnd' };
      return { track, clip, index, zone: inHeader ? 'move' : 'body' };
    }
    return { track, clip: null, index, zone: 'lane' };
  }

  function snapTime(time, excluded) {
    if (!state.snap) return time;
    const threshold = SNAP_PIXELS / pps();
    let best = time;
    let distance = threshold;
    const consider = (candidate) => {
      if (Math.abs(candidate - time) < distance) {
        distance = Math.abs(candidate - time);
        best = candidate;
      }
    };
    consider(0);
    consider(state.playhead);
    if (state.selection) {
      consider(state.selection.start);
      consider(state.selection.end);
    }
    for (const track of state.tracks) {
      for (const clip of track.clips) {
        if (excluded && excluded.has(clip.id)) continue;
        consider(clip.start);
        consider(clipEnd(clip));
      }
    }
    return best;
  }

  function snapSpan(start, duration, excluded) {
    const snappedStart = snapTime(start, excluded);
    const snappedEnd = snapTime(start + duration, excluded) - duration;
    if (snappedStart !== start && snappedEnd !== start) return Math.abs(snappedStart - start) <= Math.abs(snappedEnd - start) ? snappedStart : snappedEnd;
    return snappedStart !== start ? snappedStart : snappedEnd;
  }

  function beginMove(hit, event, point) {
    const selected = state.selectedClips.includes(hit.clip.id) ? store.selectedEntries() : [{ track: hit.track, clip: hit.clip }];
    drag = {
      type: 'move',
      startX: point.x,
      startY: point.y,
      pointerId: event.pointerId,
      primary: hit.clip,
      primaryIndex: hit.index,
      moving: selected.map((entry) => ({ clip: entry.clip, origStart: entry.clip.start, origIndex: state.tracks.indexOf(entry.track) })),
      active: false
    };
  }

  function updateMove(point) {
    const moving = drag.moving;
    const dxPixels = point.x - drag.startX;
    if (!drag.active && Math.abs(dxPixels) < DRAG_THRESHOLD && Math.abs(point.y - drag.startY) < DRAG_THRESHOLD) return;
    drag.active = true;
    const excluded = new Set(moving.map((item) => item.clip.id));
    const primary = moving.find((item) => item.clip === drag.primary);
    const lowest = Math.min(...moving.map((item) => item.origStart));
    let delta = Math.max(dxPixels / pps(), -lowest);
    delta = Math.max(snapSpan(primary.origStart + delta, drag.primary.duration, excluded) - primary.origStart, -lowest);
    const pointerRow = trackIndexAt(point.y);
    const row = pointerRow === -2 ? state.tracks.length - 1 : pointerRow === -1 ? 0 : pointerRow;
    const lowestRow = Math.min(...moving.map((item) => item.origIndex));
    const highestRow = Math.max(...moving.map((item) => item.origIndex));
    const rowDelta = clamp(row - drag.primaryIndex, -lowestRow, state.tracks.length - 1 - highestRow);
    for (const item of moving) {
      item.clip.start = item.origStart + delta;
      const current = store.trackOfClip(item.clip);
      const target = state.tracks[item.origIndex + rowDelta];
      if (current !== target) {
        current.clips.splice(current.clips.indexOf(item.clip), 1);
        target.clips.push(item.clip);
      }
    }
    drag.rowDelta = rowDelta;
    requestBase();
  }

  function beginTrim(hit, event, point) {
    drag = { type: hit.zone, clip: hit.clip, startX: point.x, pointerId: event.pointerId, original: Object.assign({}, hit.clip), active: false };
  }

  function updateTrim(point) {
    const clip = drag.clip;
    const original = drag.original;
    drag.active = drag.active || Math.abs(point.x - drag.startX) >= DRAG_THRESHOLD;
    if (!drag.active) return;
    const excluded = new Set([clip.id]);
    const time = snapTime(xToTime(point.x), excluded);
    if (drag.type === 'trimStart') {
      const end = original.start + original.duration;
      const start = clamp(time, original.start - original.offset, end - MIN_CLIP * 10);
      clip.start = start;
      clip.offset = original.offset + (start - original.start);
      clip.duration = end - start;
    } else {
      const limit = original.start + (clip.asset.buffer.duration - original.offset);
      const end = clamp(time, original.start + MIN_CLIP * 10, limit);
      clip.duration = end - original.start;
    }
    requestBase();
    store.bus.emit('clipLive', clip);
  }

  function beginFade(hit, event, point) {
    drag = { type: hit.zone, clip: hit.clip, startX: point.x, pointerId: event.pointerId, active: false };
  }

  function updateFade(point) {
    const clip = drag.clip;
    drag.active = drag.active || Math.abs(point.x - drag.startX) >= 2;
    const time = xToTime(point.x);
    if (drag.type === 'fadeIn') clip.fadeIn = clamp(time - clip.start, 0, clip.duration - clip.fadeOut);
    else clip.fadeOut = clamp(clipEnd(clip) - time, 0, clip.duration - clip.fadeIn);
    requestBase();
    store.bus.emit('clipLive', clip);
  }

  function beginRange(event, point) {
    const anchor = Math.max(0, snapTime(xToTime(point.x), null));
    drag = { type: 'range', anchor, startX: point.x, pointerId: event.pointerId, active: false };
  }

  function updateRange(point) {
    drag.active = drag.active || Math.abs(point.x - drag.startX) >= DRAG_THRESHOLD;
    if (!drag.active) return;
    const time = Math.max(0, snapTime(xToTime(point.x), null));
    store.setSelection({ start: drag.anchor, end: time });
  }

  function finishDrag(cancelled) {
    const finished = drag;
    drag = null;
    if (!finished) return;
    if (finished.type === 'move') {
      if (finished.active && !cancelled) {
        store.commit(finished.rowDelta ? 'Move clip to another track' : 'Move clip');
      } else if (!finished.active) {
        if (state.selectedClips.length > 1 && !finished.additive) store.selectClips([finished.primary.id], false);
        seekFromTime(finished.clickTime);
      }
      return;
    }
    if (finished.type === 'trimStart' || finished.type === 'trimEnd') {
      if (finished.active && !cancelled) store.commit('Trim clip');
      return;
    }
    if (finished.type === 'fadeIn' || finished.type === 'fadeOut') {
      if (finished.active && !cancelled) store.commit(finished.type === 'fadeIn' ? 'Fade in' : 'Fade out');
      return;
    }
    if (finished.type === 'range') {
      if (finished.active) {
        const range = state.selection;
        if (range) seekFromTime(range.start);
      } else {
        store.setSelection(null);
        seekFromTime(finished.anchor);
      }
    }
  }

  function seekFromTime(time) {
    engine.seek(Math.max(0, time));
  }

  function onPointerDown(event) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    stage.setPointerCapture(event.pointerId);
    const point = localPoint(event);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    if (point.y < RULER_HEIGHT) {
      state.selectedClips = [];
      state.selectedTrackId = null;
      store.selectClips([], false);
      beginRange(event, point);
      return;
    }
    const hit = hitTest(point.x, point.y);
    if (!hit) {
      store.selectClips([], false);
      store.selectTrack(null);
      beginRange(event, point);
      return;
    }
    if (!hit.clip) {
      state.selectedClips = [];
      store.selectTrack(hit.track.id);
      store.selectClips([], false);
      beginRange(event, point);
      return;
    }
    if (!state.selectedClips.includes(hit.clip.id) || additive) store.selectClips([hit.clip.id], additive);
    store.selectTrack(hit.track.id);
    if (hit.zone === 'move') {
      beginMove(hit, event, point);
      drag.additive = additive;
      drag.clickTime = xToTime(point.x);
    } else if (hit.zone === 'trimStart' || hit.zone === 'trimEnd') {
      beginTrim(hit, event, point);
    } else if (hit.zone === 'fadeIn' || hit.zone === 'fadeOut') {
      beginFade(hit, event, point);
    } else {
      beginRange(event, point);
    }
  }

  function cursorFor(hit) {
    if (!hit || !hit.clip) return 'crosshair';
    if (hit.zone === 'move') return 'grab';
    if (hit.zone === 'trimStart' || hit.zone === 'trimEnd') return 'ew-resize';
    if (hit.zone === 'fadeIn' || hit.zone === 'fadeOut') return 'pointer';
    return 'text';
  }

  function onPointerMove(event) {
    const point = localPoint(event);
    if (!drag) {
      stage.style.cursor = point.y < RULER_HEIGHT ? 'pointer' : cursorFor(hitTest(point.x, point.y));
      return;
    }
    if (drag.type === 'move') {
      updateMove(point);
      if (drag.active) stage.style.cursor = 'grabbing';
    } else if (drag.type === 'trimStart' || drag.type === 'trimEnd') {
      updateTrim(point);
    } else if (drag.type === 'fadeIn' || drag.type === 'fadeOut') {
      updateFade(point);
    } else if (drag.type === 'range') {
      updateRange(point);
    }
  }

  function onPointerUp(event) {
    if (!drag) return;
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    finishDrag(event.type === 'pointercancel');
  }

  function onWheel(event) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const point = localPoint(event);
    setZoom(pps() * Math.exp(-event.deltaY * 0.0022), point.x);
  }

  function onDoubleClick(event) {
    const point = localPoint(event);
    const hit = point.y < RULER_HEIGHT ? null : hitTest(point.x, point.y);
    if (!hit || !hit.clip) return;
    store.selectClips([hit.clip.id], false);
    store.setSelection({ start: hit.clip.start, end: clipEnd(hit.clip) });
  }

  function init(elements) {
    scroll = elements.scroll;
    headsInner = elements.headsInner;
    stage = elements.stage;
    baseCanvas = elements.baseCanvas;
    overlayCanvas = elements.overlayCanvas;
    sizer = elements.sizer;
    baseContext = baseCanvas.getContext('2d');
    overlayContext = overlayCanvas.getContext('2d');
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerUp);
    stage.addEventListener('dblclick', onDoubleClick);
    stage.addEventListener('wheel', onWheel, { passive: false });
    scroll.addEventListener('scroll', () => {
      headsInner.style.transform = 'translateY(' + -scroll.scrollTop + 'px)';
      requestBase();
    });
    new ResizeObserver(() => {
      resizeCanvases();
      updateExtent();
    }).observe(scroll);
    window.addEventListener('resize', updateLayout);
    store.bus.on('structure', () => {
      updateLayout();
      requestBase();
    });
    store.bus.on('selection', () => {
      requestBase();
    });
    store.bus.on('view', requestBase);
    store.bus.on('playhead', () => {
      if (engine.isPlaying() && state.follow) revealTime(state.playhead);
      requestOverlay();
    });
    store.bus.on('selection', requestOverlay);
    updateLayout();
  }

  root.timeline = {
    init,
    updateLayout,
    zoomIn: () => zoomBy(1.6),
    zoomOut: () => zoomBy(1 / 1.6),
    zoomFit,
    zoomToSelection,
    revealTime,
    redraw: requestBase,
    rulerHeight: RULER_HEIGHT
  };
})();
