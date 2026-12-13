(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const headLength = 65536;
  const tailLength = 65536;

  const asfSignature = [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11];
  const jp2Signature = [0x00, 0x00, 0x00, 0x0c, 0x6a, 0x50, 0x20, 0x20];
  const heicBrands = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];
  const exemptExtensions = ['xml', 'json', 'zip', 'html', 'htm'];

  function startsWith(bytes, signature, offset = 0) {
    return signature.every((value, i) => bytes[offset + i] === value);
  }

  function ascii(bytes, start, end) {
    let text = '';
    for (let i = start; i < Math.min(end, bytes.length); i++) text += String.fromCharCode(bytes[i]);
    return text;
  }

  function looksLikeText(bytes) {
    const sample = Math.min(bytes.length, 4096);
    if (sample === 0) return false;
    let suspicious = 0;
    for (let i = 0; i < sample; i++) {
      const value = bytes[i];
      if (value === 0) return false;
      if (value < 9 || (value > 13 && value < 32)) suspicious++;
    }
    return suspicious / sample < 0.02;
  }

  function sniffMpegAudio(bytes) {
    if (ascii(bytes, 0, 3) === 'ID3') return 'mp3';
    if (bytes[0] !== 0xff || (bytes[1] & 0xe0) !== 0xe0) return null;
    const version = (bytes[1] >> 3) & 3;
    const layer = (bytes[1] >> 1) & 3;
    const bitrateIndex = bytes[2] >> 4;
    const rateIndex = (bytes[2] >> 2) & 3;
    if (layer === 0 && (bytes[1] & 0xf6) === 0xf0) return 'aac';
    if (version === 1 || layer === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
    return layer === 1 ? 'mp3' : layer === 2 ? 'mp2' : null;
  }

  function sniffOgg(bytes) {
    const firstPacket = ascii(bytes, 28, 48);
    if (firstPacket.startsWith('OpusHead')) return 'opus';
    if (firstPacket.includes('theora')) return 'ogv';
    return 'ogg';
  }

  function sniffIsoBase(bytes) {
    const brand = ascii(bytes, 8, 12);
    const boxEnd = Math.min(bytes.length, Math.max(16, (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]));
    const brands = ascii(bytes, 16, boxEnd);
    if (brands.includes('avif') || brands.includes('avis') || brand === 'avif' || brand === 'avis') return { id: 'avif' };
    if (heicBrands.includes(brand)) return { id: 'heic' };
    if (brand === 'M4A ' || brand === 'M4B ' || brand === 'M4P ') return { id: 'm4a' };
    if (brand === 'qt  ') return { id: 'mov' };
    if (brand.startsWith('3g')) return { id: '3gp' };
    if (brand.startsWith('M4V')) return { id: 'm4v' };
    return { id: 'mp4', generic: true };
  }

  function sniffZip(head, tail) {
    const names = ascii(head, 0, head.length) + ascii(tail, 0, tail.length);
    if (names.includes('3D/3dmodel.model')) return '3mf';
    if (/\.amf/i.test(names)) return 'amf';
    return 'archive';
  }

  function sniffBinaryStl(bytes, size) {
    if (size < 84) return false;
    const triangles = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
    return triangles > 0 && size === 84 + triangles * 50;
  }

  function sniffTga(bytes) {
    const colorMapType = bytes[1];
    const imageType = bytes[2];
    const depth = bytes[16];
    return (colorMapType === 0 || colorMapType === 1) && [1, 2, 3, 9, 10, 11].includes(imageType) && [8, 15, 16, 24, 32].includes(depth);
  }

  function sniffText(text, extension) {
    const start = text.slice(0, 4096);
    const trimmed = start.trimStart();
    if (/<svg[\s>]/i.test(start)) return 'svg';
    if (/<COLLADA[\s>]/.test(start)) return 'dae';
    if (/<amf[\s>]/.test(start)) return 'amf';
    if (trimmed.startsWith('{') && /"asset"\s*:/.test(text.slice(0, 2048))) return 'gltf';
    if (/^(COFF|NOFF|CNOFF|OFF)\b/.test(trimmed)) return 'off';
    if (/^;\s*FBX/.test(trimmed) || start.includes('Kaydara FBX')) return 'fbx';
    if (/^solid[\s\S]*\bfacet\b/.test(trimmed) || (/^solid/.test(trimmed) && /\bendsolid\b/.test(text))) return 'stl';
    const lines = start.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const gcodeLines = lines.filter((line) => /^(G\d+|M\d+|T\d+)\b/i.test(line)).length;
    if (gcodeLines >= 3 && gcodeLines >= lines.length * 0.3) return 'gcode';
    const vertexLines = lines.filter((line) => /^v\s+-?[\d.]/.test(line)).length;
    const faceLines = lines.filter((line) => /^f\s+\S+/.test(line)).length;
    if (vertexLines >= 1 && faceLines >= 1) return 'obj';
    if (extension === 'obj' && lines.length > 0 && lines.every((line) => /^(#|(v|vt|vn|vp|f|l|o|g|s|usemtl|mtllib)\b)/.test(line))) return 'obj';
    return null;
  }

  function sniffBinary(head, tail, size, extension) {
    if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { id: 'png' };
    if (startsWith(head, [0xff, 0xd8, 0xff])) return { id: 'jpg' };
    if (ascii(head, 0, 4) === 'GIF8') return { id: 'gif' };
    if (startsWith(head, [0x00, 0x00, 0x01, 0x00]) || startsWith(head, [0x00, 0x00, 0x02, 0x00])) {
      if (head[4] > 0 && head[9] === 0) return { id: 'ico' };
    }
    if (ascii(head, 0, 2) === 'BM' && [12, 40, 52, 56, 64, 108, 124].includes(head[14])) return { id: 'bmp' };
    if ((ascii(head, 0, 4) === 'II*\0' || ascii(head, 0, 4) === 'MM\0*')) return { id: 'tiff' };
    if (startsWith(head, jp2Signature) || startsWith(head, [0xff, 0x4f, 0xff, 0x51])) return { id: 'jp2' };
    if (ascii(head, 0, 4) === 'qoif') return { id: 'qoi' };
    if (ascii(head, 0, 4) === '8BPS') return { id: 'psd' };
    if (ascii(head, 0, 4) === 'DDS ') return { id: 'dds' };
    if (startsWith(head, [0x76, 0x2f, 0x31, 0x01])) return { id: 'exr' };
    if (head[0] === 0x0a && head[2] === 1 && [0, 2, 3, 4, 5].includes(head[1]) && extension === 'pcx') return { id: 'pcx' };
    if (ascii(head, 0, 4) === 'RIFF') {
      const kind = ascii(head, 8, 12);
      if (kind === 'WEBP') return { id: 'webp' };
      if (kind === 'WAVE') return { id: 'wav' };
      if (kind === 'AVI ') return { id: 'avi' };
    }
    if (ascii(head, 4, 8) === 'ftyp') return sniffIsoBase(head);
    if (startsWith(head, [0x1a, 0x45, 0xdf, 0xa3])) {
      if (extension === 'mka') return { id: 'mka' };
      return { id: ascii(head, 0, 64).includes('webm') ? 'webm' : 'mkv' };
    }
    if (ascii(head, 0, 3) === 'FLV' && head[3] === 1) return { id: 'flv' };
    if (startsWith(head, asfSignature)) return { id: extension === 'wma' ? 'wma' : 'wmv' };
    if (startsWith(head, [0x00, 0x00, 0x01, 0xba]) || startsWith(head, [0x00, 0x00, 0x01, 0xb3])) return { id: 'mpg' };
    if (head[0] === 0x47 && size >= 377 && head[188] === 0x47 && head[376] === 0x47) return { id: 'ts' };
    if (ascii(head, 0, 4) === 'OggS') return { id: sniffOgg(head) };
    if (ascii(head, 0, 4) === 'fLaC') return { id: 'flac' };
    if (ascii(head, 0, 4) === 'FORM' && ['AIFF', 'AIFC'].includes(ascii(head, 8, 12))) return { id: 'aiff' };
    if (ascii(head, 0, 4) === '.snd') return { id: 'au' };
    if (ascii(head, 0, 4) === 'caff') return { id: 'caf' };
    if (head[0] === 0x0b && head[1] === 0x77) return { id: 'ac3' };
    if (ascii(head, 0, 5) === '#!AMR') return { id: 'amr' };
    if (ascii(head, 0, 4) === 'MAC ') return { id: 'ape' };
    if (ascii(head, 0, 4) === 'wvpk') return { id: 'wv' };
    if (ascii(head, 0, 4) === 'MThd') return { id: 'midi' };
    if (ascii(head, 0, 4) === '%PDF') return { id: 'pdf' };
    if (ascii(head, 0, 4) === 'PK\x03\x04') return { id: sniffZip(head, tail) };
    if (ascii(head, 0, 4) === 'Rar!' || ascii(head, 0, 2) === '7z' || (head[0] === 0x1f && head[1] === 0x8b)) return { id: 'archive' };
    if (ascii(head, 0, 4) === 'glTF') return { id: 'glb' };
    if (ascii(head, 0, 18) === 'Kaydara FBX Binary') return { id: 'fbx' };
    if (head[0] === 0x4d && head[1] === 0x4d && new DataView(head.buffer, head.byteOffset).getUint32(2, true) === size) return { id: '3ds' };
    if (sniffBinaryStl(head, size)) return { id: 'stl' };
    if (/^ply\r?\n/.test(ascii(head, 0, 5))) return { id: 'ply' };
    if (head[0] === 0x50 && /^P[4-6]\s/.test(ascii(head, 0, 3))) return { id: ['pbm', 'pgm', 'ppm'][head[1] - 0x34] };
    const mpegAudio = sniffMpegAudio(head);
    if (mpegAudio) return { id: mpegAudio };
    if (/^P[1-3]\s+\d/.test(ascii(head, 0, 16))) return { id: ['pbm', 'pgm', 'ppm'][head[1] - 0x31] };
    if (extension === 'tga' && sniffTga(head)) return { id: 'tga' };
    return null;
  }

  function resolveIdentity(sniffed, extFormat) {
    const sniffedFormat = RC.formats.inputById(sniffed.id);
    const sameFamily = extFormat && RC.formats.familyOf(extFormat) === RC.formats.familyOf(sniffedFormat);
    if (sniffed.generic && sameFamily) return extFormat;
    if (sniffed.id === 'mkv' && extFormat && extFormat.id === 'webm') return extFormat;
    if (sniffed.id === 'wmv' && extFormat && extFormat.id === 'wma') return extFormat;
    return sniffedFormat;
  }

  function buildDescription(format, sniffed) {
    if (!format) return 'Unknown type';
    return format.label + (sniffed ? '' : ' (judged by file name only)');
  }

  function describeMismatch(format, extension) {
    return 'The file is named .' + extension + ' but its contents look like a different type (' + format.label + ').';
  }

  async function detect(file) {
    const head = new Uint8Array(await file.slice(0, headLength).arrayBuffer());
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - tailLength)).arrayBuffer());
    const extension = RC.util.extension(file.name);
    const extFormat = RC.formats.inputByExtension(extension);
    let sniffed = sniffBinary(head, tail, file.size, extension);
    if (!sniffed && looksLikeText(head)) {
      const textId = sniffText(new TextDecoder().decode(head), extension);
      sniffed = { id: textId || 'text' };
    }
    if (!sniffed && ascii(tail, tail.length - 16, tail.length) === 'TRUEVISION-XFILE') sniffed = { id: 'tga' };
    let format = null;
    const judgedByContent = Boolean(sniffed);
    if (sniffed) {
      format = resolveIdentity(sniffed, extFormat);
    } else if (extFormat && extFormat.weak) {
      format = extFormat;
    }
    const mismatch = Boolean(
      format &&
        judgedByContent &&
        extFormat &&
        !exemptExtensions.includes(extension) &&
        RC.formats.familyOf(extFormat) !== RC.formats.familyOf(format)
    );
    const emptyFile = file.size === 0;
    return {
      name: file.name,
      size: file.size,
      extension,
      extensionFormat: extFormat,
      format,
      judgedByContent,
      mismatch,
      emptyFile,
      mismatchText: mismatch ? describeMismatch(format, extension) : '',
      description: emptyFile ? 'Empty file' : buildDescription(format, judgedByContent),
      categoryName: format ? RC.formats.categoryNames[format.category] : 'Unknown'
    };
  }

  RC.detect = detect;
})();
