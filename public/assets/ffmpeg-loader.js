(function () {
  const base = '/assets/vendor/ffmpeg/';
  let instance = null;
  let pending = null;

  async function downloadCore(report) {
    const meta = await (await fetch(base + 'core.json')).json();
    const chunks = [];
    let received = 0;
    for (const name of meta.parts) {
      const response = await fetch(base + name);
      if (!response.ok) throw new Error('Could not load the conversion engine.');
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        report(received / meta.size);
      }
    }
    return new Blob(chunks, { type: 'application/wasm' });
  }

  async function create(report) {
    const wasm = await downloadCore(report);
    const ffmpeg = new FFmpegWASM.FFmpeg();
    await ffmpeg.load({
      coreURL: new URL(base + 'ffmpeg-core.js', location.href).href,
      wasmURL: URL.createObjectURL(wasm)
    });
    return ffmpeg;
  }

  function load(onDownload) {
    if (instance) return Promise.resolve(instance);
    if (!pending) {
      const report = (value) => {
        if (onDownload) onDownload(value);
      };
      pending = create(report).then(
        (ffmpeg) => {
          instance = ffmpeg;
          return ffmpeg;
        },
        (error) => {
          pending = null;
          throw error;
        }
      );
    }
    return pending;
  }

  function scriptReady() {
    if (window.FFmpegWASM) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = base + 'ffmpeg.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load the conversion engine.'));
      document.head.append(script);
    });
  }

  window.RuneFFmpeg = {
    async get(onDownload) {
      await scriptReady();
      return load(onDownload);
    },
    async run(ffmpeg, input, args, outputName, onProgress) {
      const inputName = 'input.' + (input.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const handler = ({ progress }) => {
        if (onProgress && progress >= 0 && progress <= 1) onProgress(progress);
      };
      ffmpeg.on('progress', handler);
      try {
        await ffmpeg.writeFile(inputName, new Uint8Array(await input.arrayBuffer()));
        const code = await ffmpeg.exec(['-i', inputName, ...args, outputName]);
        if (code !== 0) throw new Error('The conversion engine could not process this file.');
        return await ffmpeg.readFile(outputName);
      } finally {
        ffmpeg.off('progress', handler);
        await ffmpeg.deleteFile(inputName).catch(() => {});
        await ffmpeg.deleteFile(outputName).catch(() => {});
      }
    }
  };
})();
