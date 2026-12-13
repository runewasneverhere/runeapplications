(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const nativeSources = ['mp3', 'wav', 'ogg', 'opus', 'flac', 'm4a', 'aac'];
  const nativeTargets = ['wav', 'mp3'];
  const mp3SampleRates = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
  const blockSize = 1152 * 16;

  function canUseNative(sourceId, targetId) {
    return Boolean(window.AudioContext) && nativeSources.includes(sourceId) && nativeTargets.includes(targetId);
  }

  async function decodeAudio(file) {
    const context = new AudioContext();
    try {
      return await context.decodeAudioData(await file.arrayBuffer());
    } finally {
      context.close();
    }
  }

  async function resample(buffer, sampleRate) {
    const length = Math.ceil((buffer.length * sampleRate) / buffer.sampleRate);
    const offline = new OfflineAudioContext(buffer.numberOfChannels, length, sampleRate);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    return offline.startRendering();
  }

  function toInt16(samples) {
    const converted = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const value = Math.max(-1, Math.min(1, samples[i]));
      converted[i] = Math.round(value < 0 ? value * 32768 : value * 32767);
    }
    return converted;
  }

  function encodeWav(buffer) {
    const channels = buffer.numberOfChannels;
    const frames = buffer.length;
    const dataBytes = frames * channels * 2;
    const bytes = new Uint8Array(44 + dataBytes);
    const view = new DataView(bytes.buffer);
    const writeText = (offset, text) => [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
    writeText(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeText(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    writeText(36, 'data');
    view.setUint32(40, dataBytes, true);
    const sources = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
    let offset = 44;
    for (let frame = 0; frame < frames; frame++) {
      for (let c = 0; c < channels; c++) {
        const value = Math.max(-1, Math.min(1, sources[c][frame]));
        view.setInt16(offset, Math.round(value < 0 ? value * 32768 : value * 32767), true);
        offset += 2;
      }
    }
    return bytes;
  }

  function limitBitrate(kbps, sampleRate) {
    const ceiling = sampleRate >= 32000 ? 320 : sampleRate >= 16000 ? 160 : 64;
    return Math.min(kbps, ceiling);
  }

  async function encodeMp3(buffer, kbps, job) {
    await RC.util.loadScript('/assets/vendor/lame.min.js');
    const sampleRate = mp3SampleRates.includes(buffer.sampleRate) ? buffer.sampleRate : 44100;
    const source = sampleRate === buffer.sampleRate ? buffer : await resample(buffer, sampleRate);
    const channels = Math.min(2, source.numberOfChannels);
    const encoder = new lamejs.Mp3Encoder(channels, sampleRate, limitBitrate(kbps, sampleRate));
    const left = toInt16(source.getChannelData(0));
    const right = channels === 2 ? toInt16(source.getChannelData(1)) : null;
    const chunks = [];
    for (let start = 0; start < left.length; start += blockSize) {
      const leftBlock = left.subarray(start, start + blockSize);
      const encoded = right ? encoder.encodeBuffer(leftBlock, right.subarray(start, start + blockSize)) : encoder.encodeBuffer(leftBlock);
      if (encoded.length) chunks.push(encoded);
      job.progress(Math.min(1, start / left.length));
      await RC.util.pause();
      job.check();
    }
    const tail = encoder.flush();
    if (tail.length) chunks.push(tail);
    return concatenate(chunks);
  }

  function concatenate(chunks) {
    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const bytes = new Uint8Array(total);
    let offset = 0;
    chunks.forEach((chunk) => {
      bytes.set(chunk, offset);
      offset += chunk.length;
    });
    return bytes;
  }

  async function convertAudio({ file, target, options, job }) {
    job.status('Decoding the audio...');
    const buffer = await decodeAudio(file);
    job.check();
    job.status('Encoding the audio...');
    if (target.id === 'wav') return encodeWav(buffer);
    return encodeMp3(buffer, options.audioBitrate || 192, job);
  }

  RC.audio = { canUseNative, convert: convertAudio };
})();
