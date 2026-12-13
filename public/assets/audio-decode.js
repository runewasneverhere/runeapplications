(function () {
  const root = window.RuneAudio;
  const { PROJECT_RATE } = root.util;

  const MEDIA_EXTENSIONS = new Set([
    'mp3', 'wav', 'wave', 'ogg', 'oga', 'opus', 'flac', 'aac', 'm4a', 'm4b', 'weba', 'webm', 'aiff', 'aif', 'aifc', 'wma', 'amr', 'awb', 'ac3', 'eac3', 'mka', 'caf', 'au', 'snd', 'ape', 'wv', 'tta', 'mp2', 'mpa', 'mp4', 'm4v', 'mov', 'mkv', 'avi', 'wmv', 'flv', 'ts', 'mts', 'm2ts', '3gp', '3g2', 'mpg', 'mpeg', 'ogv', 'dts', 'mid', 'spx', 'gsm', 'voc', 'w64', 'mpc', 'ra', 'rm', 'sd2', 'oma', 'shn', 'tak', 'thd', 'adts', 'aax'
  ]);

  function extensionOf(file) {
    const match = /\.([a-z0-9]+)$/i.exec(file.name);
    return match ? match[1].toLowerCase() : '';
  }

  function looksLikeMedia(file) {
    if (file.type.startsWith('audio/') || file.type.startsWith('video/')) return true;
    if (MEDIA_EXTENSIONS.has(extensionOf(file))) return true;
    return file.type === '' && extensionOf(file) === '';
  }

  async function decodeBytes(arrayBuffer) {
    const context = new OfflineAudioContext(2, 1, PROJECT_RATE);
    const decoded = await context.decodeAudioData(arrayBuffer);
    if (!decoded.length) throw new Error('empty');
    return decoded;
  }

  async function decodeWithEngine(file, report) {
    report({ phase: 'engine', fraction: 0 });
    const ffmpeg = await RuneFFmpeg.get((fraction) => report({ phase: 'engine', fraction }));
    report({ phase: 'convert', fraction: 0 });
    const bytes = await RuneFFmpeg.run(ffmpeg, file, ['-vn', '-c:a', 'pcm_s16le', '-f', 'wav'], 'decoded.wav', (fraction) => report({ phase: 'convert', fraction }));
    return decodeBytes(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }

  async function decodeFile(file, report) {
    if (!looksLikeMedia(file)) throw new Error('"' + file.name + '" does not look like an audio or video file.');
    report({ phase: 'read', fraction: 0 });
    let decoded;
    try {
      decoded = await decodeBytes(await file.arrayBuffer());
    } catch (nativeError) {
      try {
        decoded = await decodeWithEngine(file, report);
      } catch (engineError) {
        throw new Error('"' + file.name + '" could not be read. It may be damaged, empty, or have no audio track.');
      }
    }
    return root.buffers.foldToStereo(decoded);
  }

  root.decode = { decodeFile, looksLikeMedia };
})();
