(function () {
  const root = window.RuneAudio;

  const BASE_BLOCK = 64;
  const LEVEL_FACTOR = 4;
  const LEVEL_COUNT = 6;

  function summarizeBase(data) {
    const blocks = Math.ceil(data.length / BASE_BLOCK);
    const out = new Float32Array(blocks * 2);
    for (let block = 0; block < blocks; block++) {
      const from = block * BASE_BLOCK;
      const to = Math.min(data.length, from + BASE_BLOCK);
      let low = data[from];
      let high = low;
      for (let index = from + 1; index < to; index++) {
        const value = data[index];
        if (value < low) low = value;
        else if (value > high) high = value;
      }
      out[block * 2] = low;
      out[block * 2 + 1] = high;
    }
    return out;
  }

  function summarizeLevel(previous) {
    const blocks = Math.ceil(previous.length / 2 / LEVEL_FACTOR);
    const out = new Float32Array(blocks * 2);
    for (let block = 0; block < blocks; block++) {
      const from = block * LEVEL_FACTOR;
      const to = Math.min(previous.length / 2, from + LEVEL_FACTOR);
      let low = previous[from * 2];
      let high = previous[from * 2 + 1];
      for (let index = from + 1; index < to; index++) {
        if (previous[index * 2] < low) low = previous[index * 2];
        if (previous[index * 2 + 1] > high) high = previous[index * 2 + 1];
      }
      out[block * 2] = low;
      out[block * 2 + 1] = high;
    }
    return out;
  }

  function build(buffer) {
    const channels = [];
    for (let channel = 0; channel < Math.min(2, buffer.numberOfChannels); channel++) {
      const levels = [summarizeBase(buffer.getChannelData(channel))];
      for (let level = 1; level < LEVEL_COUNT; level++) levels.push(summarizeLevel(levels[level - 1]));
      channels.push(levels);
    }
    return { channels };
  }

  function forAsset(asset) {
    if (!asset.peaks) asset.peaks = build(asset.buffer);
    return asset.peaks;
  }

  function levelFor(samplesPerPixel) {
    let level = -1;
    for (let index = 0; index < LEVEL_COUNT; index++) {
      if (BASE_BLOCK * Math.pow(LEVEL_FACTOR, index) <= samplesPerPixel) level = index;
    }
    return level;
  }

  function columns(asset, channel, startSample, samplesPerPixel, count, lows, highs) {
    const data = asset.buffer.getChannelData(channel);
    const level = levelFor(samplesPerPixel);
    const total = data.length;
    if (level < 0) {
      for (let pixel = 0; pixel < count; pixel++) {
        const from = Math.floor(startSample + pixel * samplesPerPixel);
        const to = Math.max(from + 1, Math.floor(startSample + (pixel + 1) * samplesPerPixel));
        let low = Infinity;
        let high = -Infinity;
        for (let index = Math.max(0, from); index < Math.min(total, to); index++) {
          const value = data[index];
          if (value < low) low = value;
          if (value > high) high = value;
        }
        lows[pixel] = low === Infinity ? 0 : low;
        highs[pixel] = high === -Infinity ? 0 : high;
      }
      return;
    }
    const block = BASE_BLOCK * Math.pow(LEVEL_FACTOR, level);
    const summary = forAsset(asset).channels[channel][level];
    const blockCount = summary.length / 2;
    for (let pixel = 0; pixel < count; pixel++) {
      const from = Math.floor((startSample + pixel * samplesPerPixel) / block);
      const to = Math.max(from + 1, Math.ceil((startSample + (pixel + 1) * samplesPerPixel) / block));
      let low = Infinity;
      let high = -Infinity;
      for (let index = Math.max(0, from); index < Math.min(blockCount, to); index++) {
        if (summary[index * 2] < low) low = summary[index * 2];
        if (summary[index * 2 + 1] > high) high = summary[index * 2 + 1];
      }
      lows[pixel] = low === Infinity ? 0 : low;
      highs[pixel] = high === -Infinity ? 0 : high;
    }
  }

  root.peaks = { forAsset, columns };
})();
