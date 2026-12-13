(function () {
  const root = window.RuneAudio;
  const { store, mix } = root;
  const { PROJECT_RATE, createEmitter } = root.util;

  const LEAD_TIME = 0.05;
  const SCHEDULE_AHEAD = 1.2;

  const events = createEmitter();
  let context = null;
  let master = null;
  let meterLeft = null;
  let meterRight = null;
  let meterData = null;
  let chains = null;
  let run = null;
  let pumpTimer = 0;
  let previewSource = null;

  function ensureContext() {
    if (context) return context;
    context = new AudioContext({ sampleRate: PROJECT_RATE, latencyHint: 'interactive' });
    master = context.createGain();
    master.gain.value = store.state.masterVolume;
    const splitter = context.createChannelSplitter(2);
    meterLeft = context.createAnalyser();
    meterRight = context.createAnalyser();
    meterLeft.fftSize = 1024;
    meterRight.fftSize = 1024;
    meterData = new Float32Array(1024);
    master.connect(context.destination);
    master.connect(splitter);
    splitter.connect(meterLeft, 0);
    splitter.connect(meterRight, 1);
    return context;
  }

  function releaseSources() {
    if (!run) return;
    for (const source of run.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch (error) {
        source.disconnect();
      }
      source.disconnect();
    }
    run.sources = [];
  }

  function scheduleSegment(from, to, startAt) {
    const sources = mix.scheduleTracks(context, store.state.tracks, chains, from, to, startAt);
    for (const source of sources) {
      source.onended = () => {
        if (!run) return;
        const index = run.sources.indexOf(source);
        if (index >= 0) run.sources.splice(index, 1);
        source.disconnect();
      };
    }
    run.sources.push(...sources);
    run.segments.push({ startAt, from, to });
    if (run.segments.length > 4) run.segments.shift();
    run.nextAt = startAt + (to - from);
  }

  function isPlaying() {
    return run !== null;
  }

  function position() {
    if (!run) return store.state.playhead;
    const now = context.currentTime;
    let segment = run.segments[0];
    for (const candidate of run.segments) if (candidate.startAt <= now) segment = candidate;
    return Math.min(segment.to, Math.max(segment.from, segment.from + (now - segment.startAt)));
  }

  function clearPump() {
    clearInterval(pumpTimer);
    pumpTimer = 0;
  }

  function pump() {
    if (!run) return;
    if (run.loop) {
      while (context.currentTime + SCHEDULE_AHEAD > run.nextAt) scheduleSegment(run.loop.start, run.loop.end, run.nextAt);
      return;
    }
    if (context.currentTime >= run.nextAt) {
      const finishedAt = run.to;
      endRun();
      store.setPlayhead(finishedAt);
      events.emit('state');
    }
  }

  function endRun() {
    releaseSources();
    if (chains) for (const chain of chains.values()) chain.panner.disconnect();
    chains = null;
    run = null;
    clearPump();
  }

  async function begin(from, to, loop, returnTo, selectionOnly) {
    stopPreview();
    const audioContext = ensureContext();
    if (audioContext.state !== 'running') await audioContext.resume();
    if (run) endRun();
    master.gain.value = store.state.masterVolume;
    chains = mix.createChains(audioContext, master, store.state.tracks);
    run = { sources: [], segments: [], loop, to, returnTo, selectionOnly: !!selectionOnly, nextAt: 0 };
    scheduleSegment(from, to, audioContext.currentTime + LEAD_TIME);
    pumpTimer = setInterval(pump, 60);
    events.emit('state');
  }

  function playbackSpan(selectionOnly) {
    const end = store.projectEnd();
    const range = store.activeRange();
    const from = store.state.playhead;
    if (selectionOnly && range) return { from: range.start, to: range.end, loop: store.state.loop ? range : null };
    if (store.state.loop) {
      if (range) return { from: Math.min(Math.max(from, range.start), range.end - 0.01), to: range.end, loop: range };
      return { from: Math.min(from, Math.max(0, end - 0.01)), to: end, loop: { start: 0, end } };
    }
    return { from: from >= end - 0.005 ? 0 : from, to: end, loop: null };
  }

  async function play(selectionOnly) {
    if (store.projectEnd() <= 0) return;
    const span = playbackSpan(selectionOnly);
    if (span.to - span.from <= 0.005) return;
    store.setPlayhead(span.from);
    await begin(span.from, span.to, span.loop, span.from, !!selectionOnly);
  }

  function pause() {
    if (!run) return;
    const where = position();
    endRun();
    store.setPlayhead(where);
    events.emit('state');
  }

  function stop() {
    if (!run) {
      store.setPlayhead(0);
      return;
    }
    const target = run.returnTo;
    endRun();
    store.setPlayhead(target);
    events.emit('state');
  }

  async function restartHere() {
    if (!run) return;
    await seek(position());
  }

  function currentLoop() {
    if (!store.state.loop) return null;
    const range = store.activeRange();
    return range || { start: 0, end: store.projectEnd() };
  }

  async function seek(time) {
    store.setPlayhead(time);
    if (!run) return;
    const loop = currentLoop();
    const selectionOnly = run.selectionOnly;
    const end = loop ? loop.end : selectionOnly ? run.to : store.projectEnd();
    const returnTo = run.returnTo;
    if (end - time <= 0.005) {
      endRun();
      events.emit('state');
      return;
    }
    await begin(time, end, loop, returnTo, selectionOnly);
  }

  function refreshMixer() {
    if (!context) return;
    master.gain.setTargetAtTime(store.state.masterVolume, context.currentTime, 0.01);
    if (run && chains) mix.updateChains(context, chains, store.state.tracks);
  }

  function levels() {
    if (!context || !meterLeft) return [0, 0];
    const result = [];
    for (const analyser of [meterLeft, meterRight]) {
      analyser.getFloatTimeDomainData(meterData);
      let peak = 0;
      for (let index = 0; index < meterData.length; index++) {
        const value = Math.abs(meterData[index]);
        if (value > peak) peak = value;
      }
      result.push(peak);
    }
    return result;
  }

  function stopPreview() {
    if (!previewSource) return;
    previewSource.onended = null;
    try {
      previewSource.stop();
    } catch (error) {
      previewSource.disconnect();
    }
    previewSource = null;
    events.emit('preview');
  }

  async function playPreview(buffer) {
    if (run) pause();
    stopPreview();
    const audioContext = ensureContext();
    if (audioContext.state !== 'running') await audioContext.resume();
    master.gain.value = store.state.masterVolume;
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(master);
    source.onended = () => {
      if (previewSource === source) previewSource = null;
      source.disconnect();
      events.emit('preview');
    };
    source.start();
    previewSource = source;
    events.emit('preview');
  }

  function isPreviewing() {
    return previewSource !== null;
  }

  function contextTime() {
    return context ? context.currentTime : 0;
  }

  store.bus.on('structure', () => {
    if (run) restartHere();
  });
  store.bus.on('mixer', refreshMixer);

  root.engine = { events, play, pause, stop, seek, isPlaying, position, pump, levels, refreshMixer, playPreview, stopPreview, isPreviewing, contextTime };
})();
