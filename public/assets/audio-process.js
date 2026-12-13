(function () {
  const root = window.RuneAudio;
  const { store, buffers, edit } = root;
  const { clipEnd } = store;
  const { MIN_CLIP, PROJECT_RATE } = root.util;

  const PREVIEW_SECONDS = 6;

  function targetSlice(entry, range, limitSeconds) {
    const { clip } = entry;
    const from = range ? Math.max(range.start, clip.start) : clip.start;
    let to = range ? Math.min(range.end, clipEnd(clip)) : clipEnd(clip);
    if (limitSeconds) to = Math.min(to, from + limitSeconds);
    if (to - from <= MIN_CLIP) return null;
    const source = buffers.slice(clip.asset.buffer, clip.offset + (from - clip.start), clip.offset + (to - clip.start));
    return { entry, from, to, source };
  }

  async function applyEffect(effect, values, onProgress) {
    const targets = edit.requireTargets();
    if (!targets) return false;
    const { range, entries } = targets;
    const jobs = [];
    for (let index = 0; index < entries.length; index++) {
      const slice = targetSlice(entries[index], range, 0);
      if (!slice) continue;
      const share = (fraction) => onProgress((index + fraction) / entries.length);
      const result = await effect.process(slice.source, values, { progress: share });
      share(1);
      jobs.push({ slice, result });
    }
    if (!jobs.length) return false;
    for (const { slice, result } of jobs) {
      const { track, clip } = slice.entry;
      const piece = edit.isolate(track, clip, slice.from, slice.to);
      if (!piece) continue;
      piece.asset = store.createAsset(clip.asset.name, result);
      piece.offset = 0;
      piece.duration = result.duration;
      root.peaks.forAsset(piece.asset);
    }
    store.commit(effect.label);
    return true;
  }

  async function previewEffect(effect, values) {
    const { range, entries } = edit.resolveTargets();
    if (!entries.length) return null;
    const slice = targetSlice(entries[0], range, PREVIEW_SECONDS);
    if (!slice) return null;
    return effect.process(slice.source, values, { progress: () => {} });
  }

  function writeNoise(data, kind) {
    if (kind === 'white') {
      for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
      return;
    }
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let index = 0; index < data.length; index++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[index] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }

  function generateTone(options) {
    const rate = PROJECT_RATE;
    const length = Math.max(1, Math.round(options.seconds * rate));
    const data = new Float32Array(length);
    const amplitude = options.amplitude;
    const fadeSamples = Math.min(Math.round(rate * 0.005), Math.floor(length / 2));
    if (options.shape === 'white' || options.shape === 'pink') {
      writeNoise(data, options.shape);
      for (let index = 0; index < length; index++) data[index] *= amplitude;
    } else {
      const glideTarget = options.sweepTo > 0 ? options.sweepTo : options.frequency;
      let phase = 0;
      for (let index = 0; index < length; index++) {
        const frequency = options.frequency + (glideTarget - options.frequency) * (index / length);
        phase += frequency / rate;
        phase -= Math.floor(phase);
        let value;
        if (options.shape === 'square') value = phase < 0.5 ? 1 : -1;
        else if (options.shape === 'sawtooth') value = 2 * phase - 1;
        else if (options.shape === 'triangle') value = 1 - 4 * Math.abs(phase - 0.5);
        else value = Math.sin(2 * Math.PI * phase);
        data[index] = value * amplitude;
      }
    }
    for (let index = 0; index < fadeSamples; index++) {
      const factor = index / fadeSamples;
      data[index] *= factor;
      data[length - 1 - index] *= factor;
    }
    return buffers.create([data, data.slice()], rate);
  }

  function generateSilence(seconds) {
    return buffers.silent(2, seconds, PROJECT_RATE);
  }

  root.process = { applyEffect, previewEffect, generateTone, generateSilence, PREVIEW_SECONDS };
})();
