(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const ids = [
    'addPanel', 'dropzone', 'fileInput', 'addButton', 'fileInfo', 'infoName', 'infoSize', 'infoType',
    'settingsPanel', 'targetSelect', 'imageQualityField', 'imageQualityRange', 'imageQualityValue',
    'maxSideField', 'maxSideInput', 'videoQualityField', 'videoQualitySelect', 'heightField', 'heightSelect',
    'gifHeightField', 'gifHeightSelect', 'gifFpsField', 'gifFpsSelect', 'audioBitrateField', 'audioBitrateSelect',
    'hint', 'errorNotice', 'problemNotice', 'overrideRow', 'overrideButton', 'convertButton',
    'progressPanel', 'statusText', 'progressTrack', 'progressBar', 'engineNote', 'cancelButton',
    'resultPanel', 'resultNotice', 'resultName', 'resultSize', 'downloadLink', 'againButton', 'newFileButton'
  ];
  const el = {};
  ids.forEach((id) => {
    el[id] = document.getElementById(id);
  });

  const categoryOrder = ['image', 'video', 'audio', 'model'];
  const defaultTargets = { image: 'jpg', video: 'mp4', audio: 'mp3', model: 'stl-binary' };
  const alternateTargets = { jpg: 'png', mp4: 'webm', mp3: 'wav', 'stl-binary': 'glb' };

  function show(node, visible = true) {
    node.classList.toggle('hidden', !visible);
  }

  function fillTargets() {
    categoryOrder.forEach((category) => {
      const group = document.createElement('optgroup');
      group.label = RC.formats.categoryNames[category];
      RC.formats.outputs
        .filter((output) => output.category === category)
        .forEach((output) => {
          const option = document.createElement('option');
          option.value = output.id;
          option.textContent = output.label;
          group.append(option);
        });
      el.targetSelect.append(group);
    });
  }

  function chooseDefaultTarget(info) {
    const source = info.format;
    const category = source && defaultTargets[source.category] ? source.category : 'image';
    const preferred = defaultTargets[category];
    const sameAsSource = source && (source.id === preferred || (preferred === 'stl-binary' && source.id === 'stl'));
    el.targetSelect.value = sameAsSource ? alternateTargets[preferred] : preferred;
  }

  function currentTarget() {
    return RC.formats.outputById(el.targetSelect.value);
  }

  function showFileInfo(info) {
    show(el.fileInfo);
    el.infoName.textContent = info.name;
    el.infoSize.textContent = RC.util.formatBytes(info.size);
    el.infoType.textContent = info.description + (info.format ? ' - ' + info.categoryName : '');
  }

  function showDetecting(file) {
    show(el.fileInfo);
    el.infoName.textContent = file.name;
    el.infoSize.textContent = RC.util.formatBytes(file.size);
    el.infoType.textContent = 'Checking...';
  }

  function hintFor(info, target) {
    const source = info.format;
    if (!source) return '';
    if (target.category === 'model') {
      return 'Only the shape is converted. Colours, textures and animation are not carried over, and axes and units stay as stored in the file.';
    }
    if (target.id === 'gif' && source.category === 'video') {
      return 'Long or large clips make very big GIFs. A shorter clip, smaller height and lower frame rate keep the file small.';
    }
    if (source.category === 'video' && target.category === 'image') return 'The first frame of the video is saved as a picture.';
    if (source.category === 'video' && target.category === 'audio') return 'The sound track of the video is extracted.';
    if (source.id === 'gif' && target.category === 'image' && target.id !== 'gif') return 'Animated GIFs are saved as their first frame.';
    if (source.id === 'gif' && target.category === 'video') return 'The animated GIF is saved as a video clip.';
    if (target.id === 'webm') return 'WebM is slower to create in the browser than MP4, especially for long or large videos.';
    return '';
  }

  function configureOptions(info, target) {
    const sourceCategory = info.format ? info.format.category : '';
    const animatedSource = sourceCategory === 'video' || (info.format && info.format.id === 'gif');
    const gifFromAnimation = target.id === 'gif' && animatedSource;
    const imageTarget = target.category === 'image' && !gifFromAnimation;
    show(el.imageQualityField, imageTarget && (target.id === 'jpg' || target.id === 'webp'));
    show(el.maxSideField, imageTarget);
    show(el.gifHeightField, gifFromAnimation);
    show(el.gifFpsField, gifFromAnimation);
    show(el.videoQualityField, target.category === 'video');
    show(el.heightField, target.category === 'video');
    show(el.audioBitrateField, target.category === 'video' || (target.category === 'audio' && Boolean(target.lossy)));
    const hint = hintFor(info, target);
    el.hint.textContent = hint;
    show(el.hint, hint !== '');
  }

  function readOptions() {
    return {
      imageQuality: Number(el.imageQualityRange.value),
      maxSide: Math.max(0, Math.floor(Number(el.maxSideInput.value) || 0)),
      quality: el.videoQualitySelect.value,
      height: Number(el.heightSelect.value),
      gifHeight: Number(el.gifHeightSelect.value),
      gifFps: Number(el.gifFpsSelect.value),
      audioBitrate: Number(el.audioBitrateSelect.value)
    };
  }

  function showProblem(problems) {
    const blocked = problems.length > 0;
    el.problemNotice.textContent = problems.join(' ');
    show(el.problemNotice, blocked);
    show(el.overrideRow, blocked);
    el.convertButton.disabled = blocked;
    if (blocked) show(el.hint, false);
  }

  function showError(message) {
    el.errorNotice.textContent = message;
    show(el.errorNotice, message !== '');
  }

  function showStage(stage) {
    show(el.addPanel, stage !== 'progress');
    show(el.settingsPanel, stage === 'settings');
    show(el.progressPanel, stage === 'progress');
    show(el.resultPanel, stage === 'result');
  }

  function setProgress(fraction) {
    const indeterminate = fraction === null || fraction === undefined;
    el.progressTrack.classList.toggle('indeterminate', indeterminate);
    el.progressBar.style.width = indeterminate ? '' : Math.round(Math.min(1, Math.max(0, fraction)) * 100) + '%';
  }

  function setStatus(text) {
    el.statusText.textContent = text;
    show(el.engineNote, false);
  }

  function setDownload(fraction) {
    show(el.engineNote);
    if (fraction >= 1) {
      el.statusText.textContent = 'Starting the conversion engine...';
      setProgress(null);
      return;
    }
    el.statusText.textContent = 'Downloading the conversion engine... ' + Math.round(fraction * 100) + '%';
    setProgress(fraction);
  }

  function beginProgress() {
    setStatus('Starting...');
    setProgress(null);
    showStage('progress');
  }

  function showResult({ name, size, originalSize, url, tone, message }) {
    el.resultNotice.className = 'notice ' + tone;
    el.resultNotice.textContent = message;
    el.resultName.textContent = name;
    el.resultSize.textContent = RC.util.formatBytes(size) + ' (original ' + RC.util.formatBytes(originalSize) + ')';
    el.downloadLink.href = url;
    el.downloadLink.download = name;
    showStage('result');
  }

  function resetFileArea() {
    show(el.fileInfo, false);
    show(el.settingsPanel, false);
    show(el.resultPanel, false);
    el.fileInput.value = '';
    showError('');
  }

  RC.ui = {
    el,
    show,
    fillTargets,
    chooseDefaultTarget,
    currentTarget,
    showFileInfo,
    showDetecting,
    configureOptions,
    readOptions,
    showProblem,
    showError,
    showStage,
    setProgress,
    setStatus,
    setDownload,
    beginProgress,
    showResult,
    resetFileArea
  };
})();
