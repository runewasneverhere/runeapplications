(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});

  async function runEngine(file, built, job) {
    job.status('Loading the conversion engine...');
    await RC.engine.get((fraction) => job.download(fraction));
    job.check();
    job.status('Converting...');
    job.progress(0);
    const bytes = await RC.engine.run(file, built.args, built.outputName, (fraction) => job.progress(fraction));
    job.check();
    return bytes;
  }

  async function convertAudio(context) {
    const { file, info, target, options, job } = context;
    const sourceId = info.format ? info.format.id : '';
    if (RC.audio.canUseNative(sourceId, target.id)) {
      try {
        return await RC.audio.convert(context);
      } catch (error) {
        if (RC.util.isCancelled(error)) throw error;
        job.check();
      }
    }
    return runEngine(file, RC.args.audio(target, options), job);
  }

  function convertImage(context) {
    const { file, info, target, options, job } = context;
    const category = info.format ? info.format.category : '';
    const animatedSource = category === 'video' || (info.format && info.format.id === 'gif');
    if (target.id === 'gif' && animatedSource) return runEngine(file, RC.args.gif(options), job);
    return RC.image.convert({
      file,
      formatId: info.format ? info.format.id : info.extension,
      engineFirst: Boolean(category) && category !== 'image',
      target,
      options,
      job
    });
  }

  function convert(context) {
    const { file, target, options, job } = context;
    if (target.category === 'model') return RC.model.convert(context);
    if (target.category === 'image') return convertImage(context);
    if (target.category === 'audio') return convertAudio(context);
    return runEngine(file, RC.args.video(target, options), job);
  }

  RC.pipeline = { convert };
})();
