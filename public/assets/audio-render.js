(function () {
  const root = window.RuneAudio;
  const { store, mix } = root;

  const SUSPEND_STEPS = 40;

  function trackSubset(tracks, mode, trackId) {
    if (mode === 'track') {
      return tracks
        .filter((track) => track.id === trackId)
        .map((track) => Object.assign({}, track, { mute: false, solo: false }));
    }
    return tracks;
  }

  async function renderMix(settings) {
    const { tracks, from, to, sampleRate, onProgress } = settings;
    const length = Math.max(1, Math.ceil((to - from) * sampleRate));
    const context = new OfflineAudioContext(2, length, sampleRate);
    const chains = mix.createChains(context, context.destination, tracks);
    mix.scheduleTracks(context, tracks, chains, from, to, 0);
    const total = length / sampleRate;
    const steps = Math.min(SUSPEND_STEPS, Math.floor(total / 2));
    const pending = [];
    for (let step = 1; step <= steps; step++) {
      const quantum = Math.floor(((total * step) / (steps + 1)) * sampleRate / 128) * 128;
      const time = quantum / sampleRate;
      if (time <= 0 || time >= total) continue;
      pending.push(
        context.suspend(time).then(() => {
          if (onProgress) onProgress(time / total);
          context.resume();
        })
      );
    }
    const rendered = await context.startRendering();
    await Promise.all(pending);
    if (onProgress) onProgress(1);
    return rendered;
  }

  function limitPeaks(buffer, ceiling) {
    let highest = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) {
        const value = Math.abs(data[index]);
        if (value > highest) highest = value;
      }
    }
    if (highest <= ceiling) return { buffer, scaled: false, peak: highest };
    const factor = ceiling / highest;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) data[index] *= factor;
    }
    return { buffer, scaled: true, peak: highest };
  }

  function toMono(buffer) {
    const channels = root.buffers.mixToChannels(buffer, 1);
    return root.buffers.create(channels, buffer.sampleRate);
  }

  function exportSpan(selectionOnly) {
    const range = store.activeRange();
    const end = store.projectEnd();
    if (selectionOnly && range) return { from: range.start, to: range.end };
    return { from: 0, to: end };
  }

  root.render = { renderMix, limitPeaks, toMono, exportSpan, trackSubset };
})();
