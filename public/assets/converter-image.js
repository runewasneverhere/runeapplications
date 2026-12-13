(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const engineDecoded = ['tiff', 'tga', 'ppm', 'pgm', 'pbm', 'jp2', 'qoi', 'pcx', 'psd', 'dds', 'exr'];
  const engineEncoded = ['gif', 'jp2', 'qoi', 'pcx'];
  const iconSizes = [16, 32, 48, 64, 128, 256];
  const vectorMinimumSide = 1024;
  const maximumPixels = 268435456;

  function sourceSize(source) {
    return {
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height
    };
  }

  function loadImageElement(blob) {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    return image
      .decode()
      .then(() => ({ source: image, release: () => URL.revokeObjectURL(url) }))
      .catch(() => {
        URL.revokeObjectURL(url);
        throw new Error('This image could not be decoded.');
      });
  }

  async function decodeNative(file, formatId) {
    if (formatId === 'svg') {
      const text = await file.text();
      const blob = new Blob([text], { type: 'image/svg+xml' });
      return loadImageElement(blob);
    }
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, release: () => bitmap.close() };
    } catch (error) {
      return loadImageElement(file);
    }
  }

  async function decodeWithEngine(file, job) {
    job.status('Reading the image with the conversion engine...');
    const png = await RC.engine.run(file, ['-frames:v', '1'], 'frame.png', (fraction) => job.progress(fraction));
    job.check();
    return decodeNative(new File([png], 'frame.png', { type: 'image/png' }), 'png');
  }

  async function decode(file, formatId, engineFirst, job) {
    if (!engineFirst && !engineDecoded.includes(formatId)) {
      try {
        return await decodeNative(file, formatId);
      } catch (error) {
        job.check();
      }
    }
    await RC.engine.get((fraction) => job.download(fraction));
    job.check();
    return decodeWithEngine(file, job);
  }

  function targetSize(source, formatId, maxSide) {
    const { width, height } = sourceSize(source);
    const longest = Math.max(width, height);
    let scale = 1;
    if (formatId === 'svg') {
      const wanted = maxSide || (longest < vectorMinimumSide ? vectorMinimumSide : longest);
      scale = wanted / longest;
    } else if (maxSide && longest > maxSide) {
      scale = maxSide / longest;
    }
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
  }

  function drawOnCanvas(source, size, whiteBackground) {
    if (size.width * size.height > maximumPixels) throw new Error('This image is too large to convert in the browser.');
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (whiteBackground) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
    }
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, size.width, size.height);
    return canvas;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode this image.'))), type, quality);
    });
  }

  async function canvasToBytes(canvas, type, quality) {
    const blob = await canvasToBlob(canvas, type, quality);
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type };
  }

  function readPixels(canvas) {
    return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  }

  async function encodeIcon(canvas) {
    const longest = Math.max(canvas.width, canvas.height);
    const sizes = iconSizes.filter((size) => size <= Math.max(16, longest));
    const images = [];
    for (const size of sizes) {
      const scale = Math.min(size / canvas.width, size / canvas.height);
      const width = Math.max(1, Math.round(canvas.width * scale));
      const height = Math.max(1, Math.round(canvas.height * scale));
      const square = document.createElement('canvas');
      square.width = size;
      square.height = size;
      const context = square.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(canvas, Math.round((size - width) / 2), Math.round((size - height) / 2), width, height);
      images.push({ size, bytes: (await canvasToBytes(square, 'image/png')).bytes });
    }
    return RC.rasterEncoders.ico(images);
  }

  function engineEncodeArgs(formatId, quality) {
    if (formatId === 'gif') {
      return ['-vf', 'split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=alpha_threshold=128', '-loop', '0'];
    }
    if (formatId === 'jp2') return ['-c:v', 'jpeg2000'];
    if (formatId === 'qoi') return ['-c:v', 'qoi'];
    if (formatId === 'pcx') return ['-c:v', 'pcx', '-pix_fmt', 'rgb24'];
    if (formatId === 'webp') return ['-c:v', 'libwebp', '-quality', String(quality)];
    return ['-c:v', 'mjpeg', '-q:v', String(Math.max(2, Math.round(31 - quality * 0.29))), '-pix_fmt', 'yuvj420p'];
  }

  async function encodeWithEngine(canvas, formatId, quality, job) {
    await RC.engine.get((fraction) => job.download(fraction));
    job.check();
    job.status('Encoding the image...');
    const png = (await canvasToBytes(canvas, 'image/png')).bytes;
    const source = new File([png], 'image.png', { type: 'image/png' });
    return RC.engine.run(source, engineEncodeArgs(formatId, quality), 'output.' + formatId, (fraction) => job.progress(fraction));
  }

  async function encodeCanvas(canvas, target, options, job) {
    const quality = options.imageQuality || 85;
    if (target.id === 'png') return (await canvasToBytes(canvas, 'image/png')).bytes;
    if (target.id === 'jpg' || target.id === 'webp') {
      const type = target.mime;
      const result = await canvasToBytes(canvas, type, quality / 100);
      if (result.type === type) return result.bytes;
      return encodeWithEngine(canvas, target.id, quality, job);
    }
    if (target.id === 'ico') return encodeIcon(canvas);
    if (RC.rasterEncoders[target.id]) return RC.rasterEncoders[target.id](readPixels(canvas));
    if (engineEncoded.includes(target.id)) return encodeWithEngine(canvas, target.id, quality, job);
    throw new Error('This image format cannot be created.');
  }

  async function convertImage({ file, formatId, engineFirst, target, options, job }) {
    job.status('Reading the image...');
    const decoded = await decode(file, formatId, engineFirst, job);
    try {
      job.check();
      job.status('Converting the image...');
      const size = targetSize(decoded.source, formatId, options.maxSide || 0);
      const canvas = drawOnCanvas(decoded.source, size, target.id === 'jpg');
      job.progress(0.5);
      const bytes = await encodeCanvas(canvas, target, options, job);
      job.check();
      return bytes;
    } finally {
      decoded.release();
    }
  }

  RC.image = { convert: convertImage };
})();
