(function () {
  const RC = window.RuneConverter;
  const ui = RC.ui;
  const el = ui.el;

  const state = { file: null, info: null, job: null, outputUrl: null, token: 0 };

  function releaseOutput() {
    if (state.outputUrl) URL.revokeObjectURL(state.outputUrl);
    state.outputUrl = null;
    el.downloadLink.removeAttribute('href');
  }

  function refreshSettings() {
    if (!state.info) return;
    const target = ui.currentTarget();
    ui.configureOptions(state.info, target);
    ui.showError('');
    ui.showProblem(RC.rules.check(state.info, target).problems);
  }

  async function acceptFile(file) {
    if (!file || state.job) return;
    releaseOutput();
    state.file = file;
    state.info = null;
    const token = ++state.token;
    ui.resetFileArea();
    ui.showDetecting(file);
    const info = await RC.detect(file);
    if (token !== state.token) return;
    state.info = info;
    ui.showFileInfo(info);
    ui.chooseDefaultTarget(info);
    ui.showStage('settings');
    refreshSettings();
  }

  function createJob() {
    const job = {
      cancelled: false,
      check() {
        if (job.cancelled) throw RC.util.cancelledError();
      },
      status(text) {
        if (state.job === job) ui.setStatus(text);
      },
      progress(fraction) {
        if (state.job === job) ui.setProgress(fraction);
      },
      download(fraction) {
        if (state.job === job) ui.setDownload(fraction);
      }
    };
    return job;
  }

  async function originalBytes(file) {
    return new Uint8Array(await file.arrayBuffer());
  }

  function describeOutcome(outcome, target) {
    if (outcome === 'fallback') {
      return {
        tone: 'warn',
        message:
          'The conversion did not work, so this file only holds the original data renamed to .' + target.ext +
          '. The result may be corrupted and might not open.'
      };
    }
    if (outcome === 'forced') {
      return {
        tone: 'warn',
        message: 'This conversion was forced even though the file does not match the chosen format. Check that the result opens correctly.'
      };
    }
    return { tone: 'good', message: 'Done! Your file was converted on this device and nothing was uploaded.' };
  }

  async function convertNow(forced) {
    const target = ui.currentTarget();
    const { file, info } = state;
    const job = createJob();
    state.job = job;
    ui.beginProgress();
    let bytes = null;
    let outcome = forced ? 'forced' : 'normal';
    try {
      bytes = await RC.pipeline.convert({ file, info, target, options: ui.readOptions(), forced, job });
      job.check();
    } catch (error) {
      if (state.job !== job || RC.util.isCancelled(error)) return;
      if (!forced) {
        state.job = null;
        ui.showStage('settings');
        ui.showError(error.message || 'The conversion failed.');
        return;
      }
      bytes = await originalBytes(file);
      outcome = 'fallback';
    }
    if (state.job !== job) return;
    state.job = null;
    const blob = new Blob([bytes], { type: target.mime });
    state.outputUrl = URL.createObjectURL(blob);
    const name = RC.util.baseName(file.name) + '.' + target.ext;
    ui.showResult({ name, size: blob.size, originalSize: file.size, url: state.outputUrl, ...describeOutcome(outcome, target) });
  }

  function cancelConversion() {
    const job = state.job;
    if (!job) return;
    job.cancelled = true;
    state.job = null;
    RC.engine.cancel();
    ui.showStage('settings');
    refreshSettings();
  }

  function chooseAnotherFormat() {
    releaseOutput();
    ui.showStage('settings');
    refreshSettings();
  }

  function chooseAnotherFile() {
    releaseOutput();
    state.file = null;
    state.info = null;
    state.token++;
    ui.resetFileArea();
    ui.showStage('add');
  }

  function bindDropEvents() {
    const zone = el.dropzone;
    document.addEventListener('dragover', (event) => event.preventDefault());
    zone.addEventListener('dragenter', () => zone.classList.add('dragging'));
    zone.addEventListener('dragover', () => zone.classList.add('dragging'));
    zone.addEventListener('dragleave', () => zone.classList.remove('dragging'));
    document.addEventListener('drop', (event) => {
      event.preventDefault();
      zone.classList.remove('dragging');
      const [file] = event.dataTransfer ? event.dataTransfer.files : [];
      acceptFile(file);
    });
  }

  function bindEvents() {
    el.addButton.addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', () => acceptFile(el.fileInput.files[0]));
    el.targetSelect.addEventListener('change', refreshSettings);
    el.imageQualityRange.addEventListener('input', () => {
      el.imageQualityValue.textContent = el.imageQualityRange.value;
    });
    el.convertButton.addEventListener('click', () => convertNow(false));
    el.overrideButton.addEventListener('click', () => convertNow(true));
    el.cancelButton.addEventListener('click', cancelConversion);
    el.againButton.addEventListener('click', chooseAnotherFormat);
    el.newFileButton.addEventListener('click', chooseAnotherFile);
    bindDropEvents();
  }

  ui.fillTargets();
  bindEvents();
})();
