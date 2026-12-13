(function () {
  const root = window.RuneAudio;

  function create(channels, sampleRate) {
    const length = channels[0].length;
    const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: Math.max(1, length), sampleRate });
    channels.forEach((data, index) => buffer.copyToChannel(data, index));
    return buffer;
  }

  function channelCopies(buffer) {
    const copies = [];
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) copies.push(buffer.getChannelData(channel).slice());
    return copies;
  }

  function slice(buffer, startSeconds, endSeconds) {
    const rate = buffer.sampleRate;
    const first = Math.max(0, Math.round(startSeconds * rate));
    const last = Math.min(buffer.length, Math.max(first + 1, Math.round(endSeconds * rate)));
    const channels = [];
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) channels.push(buffer.getChannelData(channel).slice(first, last));
    return create(channels, rate);
  }

  function silent(channelCount, seconds, sampleRate) {
    const length = Math.max(1, Math.round(seconds * sampleRate));
    const channels = [];
    for (let channel = 0; channel < channelCount; channel++) channels.push(new Float32Array(length));
    return create(channels, sampleRate);
  }

  function peak(buffer) {
    let highest = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < data.length; index++) {
        const value = Math.abs(data[index]);
        if (value > highest) highest = value;
      }
    }
    return highest;
  }

  function foldToStereo(buffer) {
    if (buffer.numberOfChannels <= 2) return buffer;
    const length = buffer.length;
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    let leftCount = 0;
    let rightCount = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      const target = channel % 2 === 0 ? left : right;
      if (channel % 2 === 0) leftCount += 1;
      else rightCount += 1;
      for (let index = 0; index < length; index++) target[index] += data[index];
    }
    for (let index = 0; index < length; index++) {
      left[index] /= Math.max(1, leftCount) * 0.7;
      right[index] /= Math.max(1, rightCount) * 0.7;
    }
    return create([left, right], buffer.sampleRate);
  }

  function mixToChannels(buffer, channelCount) {
    const source = channelCopies(buffer);
    if (source.length === channelCount) return source;
    if (channelCount === 1) {
      const mono = new Float32Array(buffer.length);
      for (const data of source) for (let index = 0; index < mono.length; index++) mono[index] += data[index] / source.length;
      return [mono];
    }
    return [source[0], source[source.length > 1 ? 1 : 0].slice()];
  }

  root.buffers = { create, channelCopies, slice, silent, peak, foldToStereo, mixToChannels };
})();
