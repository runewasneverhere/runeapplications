(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});

  function blendOnWhite(channel, alpha) {
    return Math.round((channel * alpha + 255 * (255 - alpha)) / 255);
  }

  function writeAscii(view, offset, text) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  }

  function encodeBmp({ data, width, height }) {
    const rowSize = (width * 3 + 3) & ~3;
    const pixelBytes = rowSize * height;
    const bytes = new Uint8Array(54 + pixelBytes);
    const view = new DataView(bytes.buffer);
    writeAscii(view, 0, 'BM');
    view.setUint32(2, bytes.length, true);
    view.setUint32(10, 54, true);
    view.setUint32(14, 40, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    view.setUint32(34, pixelBytes, true);
    view.setUint32(38, 2835, true);
    view.setUint32(42, 2835, true);
    for (let y = 0; y < height; y++) {
      let target = 54 + (height - 1 - y) * rowSize;
      for (let x = 0; x < width; x++) {
        const source = (y * width + x) * 4;
        const alpha = data[source + 3];
        bytes[target++] = blendOnWhite(data[source + 2], alpha);
        bytes[target++] = blendOnWhite(data[source + 1], alpha);
        bytes[target++] = blendOnWhite(data[source], alpha);
      }
    }
    return bytes;
  }

  function encodeTga({ data, width, height }) {
    const bytes = new Uint8Array(18 + width * height * 4);
    const view = new DataView(bytes.buffer);
    bytes[2] = 2;
    view.setUint16(12, width, true);
    view.setUint16(14, height, true);
    bytes[16] = 32;
    bytes[17] = 0x28;
    for (let i = 0, target = 18; i < width * height; i++, target += 4) {
      bytes[target] = data[i * 4 + 2];
      bytes[target + 1] = data[i * 4 + 1];
      bytes[target + 2] = data[i * 4];
      bytes[target + 3] = data[i * 4 + 3];
    }
    return bytes;
  }

  function netpbmHeader(magic, width, height) {
    return new TextEncoder().encode(magic + '\n' + width + ' ' + height + '\n255\n');
  }

  function encodePpm({ data, width, height }) {
    const header = netpbmHeader('P6', width, height);
    const bytes = new Uint8Array(header.length + width * height * 3);
    bytes.set(header);
    for (let i = 0, target = header.length; i < width * height; i++) {
      const alpha = data[i * 4 + 3];
      bytes[target++] = blendOnWhite(data[i * 4], alpha);
      bytes[target++] = blendOnWhite(data[i * 4 + 1], alpha);
      bytes[target++] = blendOnWhite(data[i * 4 + 2], alpha);
    }
    return bytes;
  }

  function encodePgm({ data, width, height }) {
    const header = netpbmHeader('P5', width, height);
    const bytes = new Uint8Array(header.length + width * height);
    bytes.set(header);
    for (let i = 0; i < width * height; i++) {
      const alpha = data[i * 4 + 3];
      const red = blendOnWhite(data[i * 4], alpha);
      const green = blendOnWhite(data[i * 4 + 1], alpha);
      const blue = blendOnWhite(data[i * 4 + 2], alpha);
      bytes[header.length + i] = Math.round(red * 0.299 + green * 0.587 + blue * 0.114);
    }
    return bytes;
  }

  function encodeTiff({ data, width, height }) {
    const pixelBytes = width * height * 4;
    const pixelOffset = 16;
    const directoryOffset = pixelOffset + pixelBytes;
    const entries = [
      [256, 4, 1, width],
      [257, 4, 1, height],
      [258, 3, 4, 8],
      [259, 3, 1, 1],
      [262, 3, 1, 2],
      [273, 4, 1, pixelOffset],
      [277, 3, 1, 4],
      [278, 4, 1, height],
      [279, 4, 1, pixelBytes],
      [284, 3, 1, 1],
      [338, 3, 1, 2]
    ];
    const bytes = new Uint8Array(directoryOffset + 2 + entries.length * 12 + 4);
    const view = new DataView(bytes.buffer);
    writeAscii(view, 0, 'II');
    view.setUint16(2, 42, true);
    view.setUint32(4, directoryOffset, true);
    [8, 8, 8, 8].forEach((bits, i) => view.setUint16(8 + i * 2, bits, true));
    bytes.set(data, pixelOffset);
    view.setUint16(directoryOffset, entries.length, true);
    entries.forEach(([tag, type, count, value], i) => {
      const at = directoryOffset + 2 + i * 12;
      view.setUint16(at, tag, true);
      view.setUint16(at + 2, type, true);
      view.setUint32(at + 4, count, true);
      if (type === 3) view.setUint16(at + 8, value, true);
      else view.setUint32(at + 8, value, true);
    });
    return bytes;
  }

  function encodeIco(pngImages) {
    const headerSize = 6 + pngImages.length * 16;
    const total = pngImages.reduce((sum, image) => sum + image.bytes.length, headerSize);
    const bytes = new Uint8Array(total);
    const view = new DataView(bytes.buffer);
    view.setUint16(2, 1, true);
    view.setUint16(4, pngImages.length, true);
    let offset = headerSize;
    pngImages.forEach((image, i) => {
      const at = 6 + i * 16;
      bytes[at] = image.size >= 256 ? 0 : image.size;
      bytes[at + 1] = image.size >= 256 ? 0 : image.size;
      view.setUint16(at + 4, 1, true);
      view.setUint16(at + 6, 32, true);
      view.setUint32(at + 8, image.bytes.length, true);
      view.setUint32(at + 12, offset, true);
      bytes.set(image.bytes, offset);
      offset += image.bytes.length;
    });
    return bytes;
  }

  RC.rasterEncoders = { bmp: encodeBmp, tga: encodeTga, ppm: encodePpm, pgm: encodePgm, tiff: encodeTiff, ico: encodeIco };
})();
