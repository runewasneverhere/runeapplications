(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});

  const categoryNames = { image: 'Image', video: 'Video', audio: 'Audio', model: '3D', unsupported: 'Unsupported' };
  const categorySentences = { image: 'an image', video: 'a video', audio: 'an audio', model: 'a 3D model' };
  const categoryTargets = {
    image: 'other image formats (an animated GIF can also become a video)',
    video: 'other video formats, audio tracks, or a still image',
    audio: 'other audio formats',
    model: 'other 3D model formats'
  };

  const inputs = [
    { id: 'png', label: 'PNG image', category: 'image', exts: ['png', 'apng'] },
    { id: 'jpg', label: 'JPEG image', category: 'image', exts: ['jpg', 'jpeg', 'jpe', 'jfif'] },
    { id: 'webp', label: 'WebP image', category: 'image', exts: ['webp'] },
    { id: 'gif', label: 'GIF image', category: 'image', exts: ['gif'] },
    { id: 'bmp', label: 'BMP image', category: 'image', exts: ['bmp', 'dib'] },
    { id: 'ico', label: 'ICO icon', category: 'image', exts: ['ico', 'cur'] },
    { id: 'tiff', label: 'TIFF image', category: 'image', exts: ['tiff', 'tif'] },
    { id: 'tga', label: 'TGA image', category: 'image', exts: ['tga'], weak: true },
    { id: 'ppm', label: 'PPM image', category: 'image', exts: ['ppm', 'pnm'], family: 'pnm' },
    { id: 'pgm', label: 'PGM image', category: 'image', exts: ['pgm'], family: 'pnm' },
    { id: 'pbm', label: 'PBM image', category: 'image', exts: ['pbm'], family: 'pnm' },
    { id: 'jp2', label: 'JPEG 2000 image', category: 'image', exts: ['jp2', 'j2k', 'jpx'] },
    { id: 'qoi', label: 'QOI image', category: 'image', exts: ['qoi'] },
    { id: 'pcx', label: 'PCX image', category: 'image', exts: ['pcx'], weak: true },
    { id: 'svg', label: 'SVG vector image', category: 'image', exts: ['svg'] },
    { id: 'avif', label: 'AVIF image', category: 'image', exts: ['avif'] },
    { id: 'psd', label: 'Photoshop image', category: 'image', exts: ['psd'] },
    { id: 'dds', label: 'DDS texture', category: 'image', exts: ['dds'] },
    { id: 'exr', label: 'OpenEXR image', category: 'image', exts: ['exr'] },

    { id: 'mp4', label: 'MP4 video', category: 'video', exts: ['mp4', 'f4v'], family: 'isobmff' },
    { id: 'm4v', label: 'M4V video', category: 'video', exts: ['m4v'], family: 'isobmff' },
    { id: 'mov', label: 'QuickTime video', category: 'video', exts: ['mov', 'qt'], family: 'isobmff' },
    { id: '3gp', label: '3GP video', category: 'video', exts: ['3gp', '3g2'], family: 'isobmff' },
    { id: 'webm', label: 'WebM video', category: 'video', exts: ['webm'], family: 'matroska' },
    { id: 'mkv', label: 'Matroska video', category: 'video', exts: ['mkv'], family: 'matroska' },
    { id: 'avi', label: 'AVI video', category: 'video', exts: ['avi'] },
    { id: 'flv', label: 'Flash video', category: 'video', exts: ['flv'] },
    { id: 'wmv', label: 'Windows Media video', category: 'video', exts: ['wmv', 'asf'], family: 'asf' },
    { id: 'mpg', label: 'MPEG video', category: 'video', exts: ['mpg', 'mpeg', 'mpe', 'm1v', 'm2v', 'vob'] },
    { id: 'ogv', label: 'Ogg Theora video', category: 'video', exts: ['ogv'], family: 'ogg' },
    { id: 'ts', label: 'MPEG transport stream', category: 'video', exts: ['ts', 'mts', 'm2ts'], weak: true },

    { id: 'mp3', label: 'MP3 audio', category: 'audio', exts: ['mp3'], family: 'mpegaudio', weak: true },
    { id: 'mp2', label: 'MP2 audio', category: 'audio', exts: ['mp2', 'mpa'], family: 'mpegaudio', weak: true },
    { id: 'wav', label: 'WAV audio', category: 'audio', exts: ['wav', 'wave'] },
    { id: 'ogg', label: 'Ogg Vorbis audio', category: 'audio', exts: ['ogg', 'oga', 'spx'], family: 'ogg' },
    { id: 'opus', label: 'Opus audio', category: 'audio', exts: ['opus'], family: 'ogg' },
    { id: 'flac', label: 'FLAC audio', category: 'audio', exts: ['flac'] },
    { id: 'aac', label: 'AAC audio', category: 'audio', exts: ['aac'], weak: true },
    { id: 'm4a', label: 'M4A audio', category: 'audio', exts: ['m4a', 'm4b'], family: 'isobmff' },
    { id: 'wma', label: 'Windows Media audio', category: 'audio', exts: ['wma'], family: 'asf' },
    { id: 'aiff', label: 'AIFF audio', category: 'audio', exts: ['aiff', 'aif', 'aifc'] },
    { id: 'amr', label: 'AMR audio', category: 'audio', exts: ['amr'] },
    { id: 'ac3', label: 'AC-3 audio', category: 'audio', exts: ['ac3'] },
    { id: 'mka', label: 'Matroska audio', category: 'audio', exts: ['mka'], family: 'matroska' },
    { id: 'au', label: 'AU audio', category: 'audio', exts: ['au', 'snd'] },
    { id: 'caf', label: 'CAF audio', category: 'audio', exts: ['caf'] },
    { id: 'ape', label: "Monkey's Audio", category: 'audio', exts: ['ape'] },
    { id: 'wv', label: 'WavPack audio', category: 'audio', exts: ['wv'] },

    { id: 'stl', label: 'STL model', category: 'model', exts: ['stl'] },
    { id: 'obj', label: 'OBJ model', category: 'model', exts: ['obj'], weak: true },
    { id: 'ply', label: 'PLY model', category: 'model', exts: ['ply'] },
    { id: 'glb', label: 'GLB model', category: 'model', exts: ['glb'], family: 'gltf' },
    { id: 'gltf', label: 'glTF model', category: 'model', exts: ['gltf'], family: 'gltf' },
    { id: '3mf', label: '3MF model', category: 'model', exts: ['3mf'] },
    { id: 'dae', label: 'Collada model', category: 'model', exts: ['dae'] },
    { id: 'off', label: 'OFF model', category: 'model', exts: ['off'] },
    { id: 'amf', label: 'AMF model', category: 'model', exts: ['amf'] },
    { id: 'fbx', label: 'FBX model', category: 'model', exts: ['fbx'] },
    { id: '3ds', label: '3DS model', category: 'model', exts: ['3ds'] },

    {
      id: 'heic',
      label: 'HEIC photo',
      category: 'unsupported',
      exts: ['heic', 'heif', 'hif'],
      reason: 'HEIC/HEIF photos use a codec that browsers and this converter cannot decode, so this file cannot be converted here.'
    },
    {
      id: 'gcode',
      label: 'G-code file',
      category: 'unsupported',
      exts: ['gcode', 'gco'],
      reason: 'G-code is a list of printer movement commands, not a 3D shape, so it cannot be turned back into a model.'
    },
    {
      id: 'pdf',
      label: 'PDF document',
      category: 'unsupported',
      exts: ['pdf'],
      reason: 'PDF documents are not images, audio, video or 3D models, so this converter does not handle them.'
    },
    {
      id: 'archive',
      label: 'Archive',
      category: 'unsupported',
      exts: ['zip', 'rar', '7z', 'gz', 'tar'],
      reason: 'This is a compressed archive, not a single media file, so there is nothing to convert.'
    },
    {
      id: 'midi',
      label: 'MIDI music',
      category: 'unsupported',
      exts: ['mid', 'midi'],
      reason: 'MIDI files contain musical notes, not recorded sound, so they cannot be turned into audio files here.'
    },
    {
      id: 'text',
      label: 'Text document',
      category: 'unsupported',
      exts: ['txt', 'md', 'csv', 'log', 'json', 'xml', 'html', 'htm', 'rtf'],
      reason: 'This is a plain text file, not an image, audio, video or 3D model.'
    }
  ];

  const outputs = [
    { id: 'png', label: 'PNG', category: 'image', ext: 'png', mime: 'image/png' },
    { id: 'jpg', label: 'JPG (JPEG)', category: 'image', ext: 'jpg', mime: 'image/jpeg' },
    { id: 'webp', label: 'WebP', category: 'image', ext: 'webp', mime: 'image/webp' },
    { id: 'gif', label: 'GIF', category: 'image', ext: 'gif', mime: 'image/gif' },
    { id: 'bmp', label: 'BMP', category: 'image', ext: 'bmp', mime: 'image/bmp' },
    { id: 'ico', label: 'ICO (icon)', category: 'image', ext: 'ico', mime: 'image/x-icon' },
    { id: 'tiff', label: 'TIFF', category: 'image', ext: 'tiff', mime: 'image/tiff' },
    { id: 'tga', label: 'TGA', category: 'image', ext: 'tga', mime: 'image/x-tga' },
    { id: 'ppm', label: 'PPM', category: 'image', ext: 'ppm', mime: 'image/x-portable-pixmap' },
    { id: 'pgm', label: 'PGM (greyscale)', category: 'image', ext: 'pgm', mime: 'image/x-portable-graymap' },
    { id: 'jp2', label: 'JPEG 2000', category: 'image', ext: 'jp2', mime: 'image/jp2' },
    { id: 'qoi', label: 'QOI', category: 'image', ext: 'qoi', mime: 'image/qoi' },
    { id: 'pcx', label: 'PCX', category: 'image', ext: 'pcx', mime: 'image/x-pcx' },

    { id: 'mp4', label: 'MP4 (H.264)', category: 'video', ext: 'mp4', mime: 'video/mp4' },
    { id: 'webm', label: 'WebM (VP8)', category: 'video', ext: 'webm', mime: 'video/webm' },
    { id: 'mkv', label: 'MKV (Matroska)', category: 'video', ext: 'mkv', mime: 'video/x-matroska' },
    { id: 'mov', label: 'MOV (QuickTime)', category: 'video', ext: 'mov', mime: 'video/quicktime' },
    { id: 'avi', label: 'AVI', category: 'video', ext: 'avi', mime: 'video/x-msvideo' },
    { id: 'flv', label: 'FLV (Flash video)', category: 'video', ext: 'flv', mime: 'video/x-flv' },
    { id: 'wmv', label: 'WMV (Windows Media)', category: 'video', ext: 'wmv', mime: 'video/x-ms-wmv' },
    { id: 'mpg', label: 'MPG (MPEG-2)', category: 'video', ext: 'mpg', mime: 'video/mpeg' },
    { id: 'ogv', label: 'OGV (Theora)', category: 'video', ext: 'ogv', mime: 'video/ogg' },
    { id: '3gp', label: '3GP', category: 'video', ext: '3gp', mime: 'video/3gpp' },
    { id: 'm4v', label: 'M4V', category: 'video', ext: 'm4v', mime: 'video/x-m4v' },
    { id: 'ts', label: 'TS (MPEG transport stream)', category: 'video', ext: 'ts', mime: 'video/mp2t' },

    { id: 'mp3', label: 'MP3', category: 'audio', ext: 'mp3', mime: 'audio/mpeg', lossy: true },
    { id: 'wav', label: 'WAV', category: 'audio', ext: 'wav', mime: 'audio/wav' },
    { id: 'ogg', label: 'OGG (Vorbis)', category: 'audio', ext: 'ogg', mime: 'audio/ogg', lossy: true },
    { id: 'opus', label: 'Opus', category: 'audio', ext: 'opus', mime: 'audio/ogg', lossy: true },
    { id: 'flac', label: 'FLAC', category: 'audio', ext: 'flac', mime: 'audio/flac' },
    { id: 'aac', label: 'AAC', category: 'audio', ext: 'aac', mime: 'audio/aac', lossy: true },
    { id: 'm4a', label: 'M4A (AAC)', category: 'audio', ext: 'm4a', mime: 'audio/mp4', lossy: true },
    { id: 'wma', label: 'WMA', category: 'audio', ext: 'wma', mime: 'audio/x-ms-wma', lossy: true },
    { id: 'aiff', label: 'AIFF', category: 'audio', ext: 'aiff', mime: 'audio/aiff' },
    { id: 'ac3', label: 'AC-3 (Dolby Digital)', category: 'audio', ext: 'ac3', mime: 'audio/ac3', lossy: true },
    { id: 'mp2', label: 'MP2', category: 'audio', ext: 'mp2', mime: 'audio/mpeg', lossy: true },
    { id: 'mka', label: 'MKA (Matroska audio)', category: 'audio', ext: 'mka', mime: 'audio/x-matroska', lossy: true },
    { id: 'au', label: 'AU', category: 'audio', ext: 'au', mime: 'audio/basic' },
    { id: 'caf', label: 'CAF', category: 'audio', ext: 'caf', mime: 'audio/x-caf' },

    { id: 'stl-binary', label: 'STL (binary)', category: 'model', ext: 'stl', mime: 'model/stl' },
    { id: 'stl-ascii', label: 'STL (ASCII text)', category: 'model', ext: 'stl', mime: 'model/stl' },
    { id: 'obj', label: 'OBJ', category: 'model', ext: 'obj', mime: 'model/obj' },
    { id: 'ply-binary', label: 'PLY (binary)', category: 'model', ext: 'ply', mime: 'application/octet-stream' },
    { id: 'ply-ascii', label: 'PLY (ASCII text)', category: 'model', ext: 'ply', mime: 'text/plain' },
    { id: 'glb', label: 'GLB (glTF binary)', category: 'model', ext: 'glb', mime: 'model/gltf-binary' },
    { id: 'gltf', label: 'glTF (JSON)', category: 'model', ext: 'gltf', mime: 'model/gltf+json' },
    { id: '3mf', label: '3MF', category: 'model', ext: '3mf', mime: 'model/3mf' },
    { id: 'dae', label: 'DAE (Collada)', category: 'model', ext: 'dae', mime: 'model/vnd.collada+xml' },
    { id: 'amf', label: 'AMF', category: 'model', ext: 'amf', mime: 'application/x-amf' },
    { id: 'off', label: 'OFF', category: 'model', ext: 'off', mime: 'text/plain' }
  ];

  const inputById = new Map(inputs.map((format) => [format.id, format]));
  const inputByExtension = new Map();
  inputs.forEach((format) => format.exts.forEach((ext) => inputByExtension.set(ext, format)));
  const outputById = new Map(outputs.map((format) => [format.id, format]));

  RC.formats = {
    categoryNames,
    categorySentences,
    categoryTargets,
    inputs,
    outputs,
    inputById: (id) => inputById.get(id) || null,
    inputByExtension: (ext) => inputByExtension.get(ext) || null,
    outputById: (id) => outputById.get(id) || null,
    familyOf: (format) => format.family || format.id
  };
})();
