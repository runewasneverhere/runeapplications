(function () {
  const root = window.RuneAudio;
  const store = root.store;

  function trackLevel(track, soloActive) {
    if (track.mute) return 0;
    if (soloActive && !track.solo) return 0;
    return track.volume;
  }

  function createChains(context, destination, tracks) {
    const soloActive = tracks.some((track) => track.solo);
    const chains = new Map();
    for (const track of tracks) {
      const gain = context.createGain();
      gain.gain.value = trackLevel(track, soloActive);
      const panner = context.createStereoPanner();
      panner.pan.value = track.pan;
      gain.connect(panner);
      panner.connect(destination);
      chains.set(track.id, { gain, panner });
    }
    return chains;
  }

  function updateChains(context, chains, tracks) {
    const soloActive = tracks.some((track) => track.solo);
    const now = context.currentTime;
    for (const track of tracks) {
      const chain = chains.get(track.id);
      if (!chain) continue;
      chain.gain.gain.setTargetAtTime(trackLevel(track, soloActive), now, 0.008);
      chain.panner.pan.setTargetAtTime(track.pan, now, 0.008);
    }
  }

  function scheduleClip(context, clip, input, from, to, startAt) {
    const clipStart = clip.start;
    const clipStop = clip.start + clip.duration;
    const playStart = Math.max(clipStart, from);
    const playStop = Math.min(clipStop, to);
    if (playStop - playStart <= 0.0005) return null;

    const source = context.createBufferSource();
    source.buffer = clip.asset.buffer;
    const envelope = context.createGain();
    source.connect(envelope);
    envelope.connect(input);

    const { fadeIn, fadeOut } = store.clipFades(clip);
    const level = (time) => {
      let value = clip.gain;
      if (fadeIn > 0 && time < clipStart + fadeIn) value *= Math.max(0, (time - clipStart) / fadeIn);
      if (fadeOut > 0 && time > clipStop - fadeOut) value *= Math.max(0, (clipStop - time) / fadeOut);
      return value;
    };
    const when = (time) => startAt + (time - from);

    envelope.gain.setValueAtTime(level(playStart), when(playStart));
    const fadeInEnd = clipStart + fadeIn;
    if (fadeIn > 0 && fadeInEnd > playStart && fadeInEnd < playStop) envelope.gain.linearRampToValueAtTime(clip.gain, when(fadeInEnd));
    const fadeOutStart = clipStop - fadeOut;
    if (fadeOut > 0 && fadeOutStart < playStop) {
      const rampFrom = Math.max(fadeOutStart, playStart);
      if (rampFrom > playStart) envelope.gain.setValueAtTime(clip.gain, when(rampFrom));
      envelope.gain.linearRampToValueAtTime(level(playStop), when(playStop));
    }

    source.start(when(playStart), clip.offset + (playStart - clipStart), playStop - playStart);
    return source;
  }

  function scheduleTracks(context, tracks, chains, from, to, startAt) {
    const sources = [];
    for (const track of tracks) {
      const chain = chains.get(track.id);
      for (const clip of track.clips) {
        const source = scheduleClip(context, clip, chain.gain, from, to, startAt);
        if (source) sources.push(source);
      }
    }
    return sources;
  }

  root.mix = { createChains, updateChains, scheduleTracks };
})();
