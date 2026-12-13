(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const bundle = '/assets/vendor/three-convert.js';
  const modelExtensions = ['stl', 'obj', 'ply', 'glb', 'gltf', '3mf', 'dae', 'amf', 'off', 'fbx', '3ds'];

  function pickReader(info) {
    if (info.format && modelExtensions.includes(info.format.id)) return info.format.id;
    if (modelExtensions.includes(info.extension)) return info.extension;
    return 'stl';
  }

  async function convertModel({ file, info, target, job }) {
    job.status('Loading the 3D converter...');
    await RC.util.loadScript(bundle);
    job.check();
    job.status('Converting the 3D model...');
    await RC.util.pause();
    const buffer = await file.arrayBuffer();
    let bytes;
    try {
      bytes = await RuneModel3D.convert(buffer, pickReader(info), target.id);
    } catch (error) {
      throw new Error('This 3D file could not be converted. ' + ((error && error.message) || ''));
    }
    job.check();
    return bytes;
  }

  RC.model = { convert: convertModel };
})();
