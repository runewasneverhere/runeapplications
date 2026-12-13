(function () {
  const root = window.RuneAudio;
  const { clamp } = root.util;

  const MP3_RATES = [48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
  const OPUS_RATES = [48000, 24000, 16000, 12000, 8000];
  const WMA_RATES = [48000, 44100, 32000, 22050, 16000, 8000];

  const FORMATS = [
    { id: 'wav', label: 'WAV (uncompressed)', extension: 'wav', mime: 'audio/wav', native: true, options: 'wav' },
    { id: 'mp3', label: 'MP3', extension: 'mp3', mime: 'audio/mpeg', native: true, options: 'bitrate', rates: MP3_RATES, bitrates: [96, 128, 160, 192, 256, 320], defaultBitrate: 192 },
    { id: 'ogg', label: 'OGG Vorbis', extension: 'ogg', mime: 'audio/ogg', native: false, options: 'bitrate', bitrates: [96, 128, 160, 192, 256, 320], defaultBitrate: 192, args: (o) => ['-c:a', 'libvorbis', '-b:a', o.bitrate + 'k'] },
    { id: 'opus', label: 'Opus', extension: 'opus', mime: 'audio/ogg', native: false, options: 'bitrate', rates: OPUS_RATES, bitrates: [64, 96, 128, 160, 192, 256], defaultBitrate: 128, args: (o) => ['-c:a', 'libopus', '-b:a', o.bitrate + 'k', '-compression_level', '4'] },
    { id: 'flac', label: 'FLAC (lossless)', extension: 'flac', mime: 'audio/flac', native: false, options: 'depth', depths: [16, 24], args: (o) => ['-c:a', 'flac', '-sample_fmt', o.depth === 24 ? 's32' : 's16'] },
    { id: 'm4a', label: 'M4A (AAC)', extension: 'm4a', mime: 'audio/mp4', native: false, options: 'bitrate', bitrates: [96, 128, 160, 192, 256, 320], defaultBitrate: 192, args: (o) => ['-c:a', 'aac', '-b:a', o.bitrate + 'k', '-movflags', '+faststart'] },
    { id: 'aiff', label: 'AIFF (uncompressed)', extension: 'aiff', mime: 'audio/aiff', native: false, options: 'depth', depths: [16, 24], args: (o) => ['-c:a', o.depth === 24 ? 'pcm_s24be' : 'pcm_s16be'] },
    { id: 'wma', label: 'WMA (Windows Media)', extension: 'wma', mime: 'audio/x-ms-wma', native: false, options: 'bitrate', rates: WMA_RATES, bitrates: [64, 96, 128, 160, 192], defaultBitrate: 128, args: (o) => ['-c:a', 'wmav2', '-b:a', o.bitrate + 'k'] }
  ];

  function formatById(id) {
    return FORMATS.find((format) => format.id === id);
  }

  function writeAscii(view, offset, text) {
    for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index));
  }

  function encodeWav(buffer, bits) {
    const channelCount = buffer.numberOfChannels;
    const frames = buffer.length;
    const bytesPerSample = bits / 8;
    const dataSize = frames * channelCount * bytesPerSample;
    const headerSize = bits === 32 ? 58 : 44;
    const output = new ArrayBuffer(headerSize + dataSize);
    const view = new DataView(output);
    writeAscii(view, 0, 'RIFF');
    view.setUint32(4, headerSize - 8 + dataSize, true);
    writeAscii(view, 8, 'WAVE');
    writeAscii(view, 12, 'fmt ');
    view.setUint32(16, bits === 32 ? 18 : 16, true);
    view.setUint16(20, bits === 32 ? 3 : 1, true);
    view.setUint16(22, channelCount, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * channelCount * bytesPerSample, true);
    view.setUint16(32, channelCount * bytesPerSample, true);
    view.setUint16(34, bits, true);
    let cursor = 36;
    if (bits === 32) {
      view.setUint16(36, 0, true);
      writeAscii(view, 38, 'fact');
      view.setUint32(42, 4, true);
      view.setUint32(46, frames, true);
      cursor = 50;
    }
    writeAscii(view, cursor, 'data');
    view.setUint32(cursor + 4, dataSize, true);
    let position = cursor + 8;
    const channels = [];
    for (let channel = 0; channel < channelCount; channel++) channels.push(buffer.getChannelData(channel));
    for (let frame = 0; frame < frames; frame++) {
      for (let channel = 0; channel < channelCount; channel++) {
        const sample = clamp(channels[channel][frame], -1, 1);
        if (bits === 32) {
          view.setFloat32(position, channels[channel][frame], true);
        } else if (bits === 24) {
          const value = Math.round(sample < 0 ? sample * 0x800000 : sample * 0x7fffff);
          view.setUint8(position, value & 0xff);
          view.setUint8(position + 1, (value >> 8) & 0xff);
          view.setUint8(position + 2, (value >> 16) & 0xff);
        } else {
          view.setInt16(position, Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff), true);
        }
        position += bytesPerSample;
      }
    }
    return new Blob([output], { type: 'audio/wav' });
  }

  function toInt16(data) {
    const out = new Int16Array(data.length);
    for (let index = 0; index < data.length; index++) {
      const sample = clamp(data[index], -1, 1);
      out[index] = Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
    }
    return out;
  }

  function encodeMp3(buffer, kbps, onProgress) {
    return new Promise((resolve, reject) => {
      const worker = new Worker('/assets/audio-mp3-worker.js');
      const channels = [];
      for (let channel = 0; channel < Math.min(2, buffer.numberOfChannels); channel++) channels.push(toInt16(buffer.getChannelData(channel)));
      worker.onmessage = (event) => {
        if (event.data.progress !== undefined) {
          onProgress(event.data.progress);
          return;
        }
        worker.terminate();
        resolve(new Blob(event.data.parts, { type: 'audio/mpeg' }));
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error('The MP3 encoder could not run in this browser.'));
      };
      worker.postMessage({ channels, sampleRate: buffer.sampleRate, kbps }, channels.map((data) => data.buffer));
    });
  }

  async function encodeWithEngine(buffer, format, options, report) {
    const wav = encodeWav(buffer, format.options === 'depth' && options.depth === 24 ? 24 : 16);
    report({ phase: 'engine', fraction: 0 });
    const ffmpeg = await RuneFFmpeg.get((fraction) => report({ phase: 'engine', fraction }));
    report({ phase: 'encode', fraction: 0 });
    const input = new File([wav], 'mix.wav', { type: 'audio/wav' });
    const bytes = await RuneFFmpeg.run(ffmpeg, input, format.args(options), 'encoded.' + format.extension, (fraction) => report({ phase: 'encode', fraction }));
    return new Blob([bytes], { type: format.mime });
  }

  async function encode(buffer, formatId, options, report) {
    const format = formatById(formatId);
    if (formatId === 'wav') {
      report({ phase: 'encode', fraction: 0.5 });
      return encodeWav(buffer, options.depth);
    }
    if (formatId === 'mp3') return encodeMp3(buffer, options.bitrate, (fraction) => report({ phase: 'encode', fraction }));
    return encodeWithEngine(buffer, format, options, report);
  }

  root.encode = { FORMATS, formatById, encode, encodeWav };
})();
