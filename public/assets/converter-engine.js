(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const base = '/assets/vendor/ffmpeg/';
  const healthyFailure = 'The conversion engine could not process this file.';
  let current = null;
  let needsRevival = false;
  let running = false;
  let reviving = null;

  const knownFailures = [
    [/Invalid data found when processing input/i, 'The file contents could not be read as media. It may be damaged or a different type than its name suggests.'],
    [/Output file does not contain any stream|does not contain any stream/i, 'Nothing could be read from this file that fits the chosen format.'],
    [/Stream map .* matches no streams|matches no streams/i, 'This file does not contain the kind of content needed for the chosen format.'],
    [/Unknown encoder|Encoder .* not found/i, 'The converter does not include an encoder for this format.'],
    [/out of memory|memory access out of bounds|Cannot enlarge memory/i, 'The file is too large to convert inside the browser. Try a smaller file.']
  ];

  async function downloadCore() {
    const meta = await (await fetch(base + 'core.json')).json();
    const parts = await Promise.all(meta.parts.map(async (name) => (await fetch(base + name)).blob()));
    return new Blob(parts, { type: 'application/wasm' });
  }

  async function revive(ffmpeg) {
    const wasmURL = URL.createObjectURL(await downloadCore());
    try {
      await ffmpeg.load({ coreURL: new URL(base + 'ffmpeg-core.js', location.href).href, wasmURL });
    } finally {
      URL.revokeObjectURL(wasmURL);
    }
  }

  async function get(onDownload) {
    const ffmpeg = await RuneFFmpeg.get(onDownload);
    current = ffmpeg;
    if (needsRevival) {
      if (!reviving) {
        reviving = revive(ffmpeg).then(
          () => {
            needsRevival = false;
            reviving = null;
          },
          (error) => {
            reviving = null;
            throw error;
          }
        );
      }
      await reviving;
    }
    return ffmpeg;
  }

  function explain(logLines, error) {
    const text = logLines.join('\n') + '\n' + String((error && error.message) || error);
    const match = knownFailures.find(([pattern]) => pattern.test(text));
    return match ? match[1] : 'The conversion engine could not process this file.';
  }

  async function run(file, args, outputName, onProgress) {
    const ffmpeg = await get();
    const lines = [];
    const collect = ({ message }) => {
      lines.push(message);
      if (lines.length > 40) lines.shift();
    };
    ffmpeg.on('log', collect);
    running = true;
    try {
      return await RuneFFmpeg.run(ffmpeg, file, args, outputName, onProgress);
    } catch (error) {
      if (error && error.message === 'called FFmpeg.terminate()') throw error;
      if (!error || error.message !== healthyFailure) {
        needsRevival = true;
        ffmpeg.terminate();
      }
      throw new Error(explain(lines, error));
    } finally {
      running = false;
      ffmpeg.off('log', collect);
    }
  }

  function cancel() {
    if (!current || !running) return;
    needsRevival = true;
    current.terminate();
  }

  RC.engine = { get, run, cancel };
})();
