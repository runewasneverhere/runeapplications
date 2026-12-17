(function () {
  const root = window.RuneAudio;
  const { store, engine, timeline } = root;
  const { formatTime, clamp } = root.util;
  const { icon } = root.icons;
  const { state } = store;

  let playButton = null;
  let loopButton = null;
  let timeReadout = null;
  let totalReadout = null;
  let selectionReadout = null;
  let meter = null;
  let meterContext = null;
  const meterLevels = [0, 0];
  const meterHold = [0, 0];
  const lastClip = [0, 0];

  function togglePlay() {
    if (engine.isPlaying()) engine.pause();
    else engine.play(false);
  }

  function refreshPlayButton() {
    const playing = engine.isPlaying();
    playButton.innerHTML = icon(playing ? 'pause' : 'play');
    playButton.title = playing ? 'Pause (Space)' : 'Play (Space)';
    playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    loopButton.classList.toggle('on', state.loop);
    loopButton.setAttribute('aria-pressed', String(state.loop));
  }

  function refreshReadouts() {
    timeReadout.textContent = formatTime(state.playhead, 3);
    totalReadout.textContent = '/ ' + formatTime(store.projectEnd(), 3);
    const range = store.activeRange();
    selectionReadout.textContent = range ? 'Selection ' + formatTime(range.start, 3) + ' to ' + formatTime(range.end, 3) + ' (' + formatTime(range.end - range.start, 3) + ')' : '';
  }

  function levelToFraction(level) {
    if (level <= 0.000001) return 0;
    return clamp((20 * Math.log10(level) + 60) / 60, 0, 1);
  }

  function drawMeter() {
    const ratio = window.devicePixelRatio || 1;
    const width = meter.clientWidth;
    const height = meter.clientHeight;
    if (meter.width !== Math.round(width * ratio)) {
      meter.width = Math.round(width * ratio);
      meter.height = Math.round(height * ratio);
    }
    const context = meterContext;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#2c060c';
    context.fillRect(0, 0, width, height);
    const barHeight = (height - 6) / 2;
    for (let channel = 0; channel < 2; channel++) {
      const y = 2 + channel * (barHeight + 2);
      const fraction = levelToFraction(meterLevels[channel]);
      const hold = levelToFraction(meterHold[channel]);
      const filled = width * fraction;
      const gradient = context.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#e9c9cd');
      gradient.addColorStop(0.72, '#ffffff');
      gradient.addColorStop(0.88, '#ff7a89');
      gradient.addColorStop(1, '#ff2a40');
      context.fillStyle = gradient;
      context.fillRect(0, y, filled, barHeight);
      context.fillStyle = '#ffffff';
      context.fillRect(Math.min(width - 2, width * hold), y, 2, barHeight);
      if (lastClip[channel] > performance.now()) {
        context.fillStyle = '#ff2a40';
        context.fillRect(width - 6, y, 6, barHeight);
      }
    }
  }

  function frame() {
    if (!meter.offsetParent) {
      requestAnimationFrame(frame);
      return;
    }
    if (engine.isPlaying()) {
      engine.pump();
      if (engine.isPlaying()) {
        const position = engine.position();
        if (Math.abs(position - state.playhead) > 0.0005) store.setPlayhead(position);
      }
    }
    const raw = engine.levels();
    for (let channel = 0; channel < 2; channel++) {
      const level = raw[channel];
      meterLevels[channel] = level > meterLevels[channel] ? level : meterLevels[channel] * 0.86;
      if (level >= meterHold[channel]) meterHold[channel] = level;
      else meterHold[channel] *= 0.985;
      if (level >= 0.999) lastClip[channel] = performance.now() + 1500;
    }
    drawMeter();
    requestAnimationFrame(frame);
  }

  function init() {
    playButton = document.getElementById('play-button');
    loopButton = document.getElementById('loop-button');
    timeReadout = document.getElementById('time-readout');
    totalReadout = document.getElementById('time-total');
    selectionReadout = document.getElementById('selection-readout');
    meter = document.getElementById('meter');
    meterContext = meter.getContext('2d');
    const masterVolume = document.getElementById('master-volume');
    const masterValue = document.getElementById('master-value');
    const snap = document.getElementById('snap-toggle');
    const follow = document.getElementById('follow-toggle');
    const height = document.getElementById('height-select');

    masterVolume.addEventListener('input', () => {
      state.masterVolume = Number(masterVolume.value) / 100;
      masterValue.textContent = masterVolume.value + '%';
      engine.refreshMixer();
    });
    snap.addEventListener('change', () => (state.snap = snap.checked));
    follow.addEventListener('change', () => (state.follow = follow.checked));
    height.addEventListener('change', () => {
      state.trackHeight = Number(height.value);
      store.bus.emit('structure');
    });

    engine.events.on('state', refreshPlayButton);
    store.bus.on('playhead', refreshReadouts);
    store.bus.on('selection', refreshReadouts);
    store.bus.on('structure', refreshReadouts);
    store.bus.on('settings', refreshPlayButton);
    refreshPlayButton();
    refreshReadouts();
    requestAnimationFrame(frame);
  }

  function toggleLoop() {
    state.loop = !state.loop;
    refreshPlayButton();
    if (engine.isPlaying()) engine.seek(engine.position());
  }

  function goToStart() {
    engine.seek(0);
    timeline.revealTime(0);
  }

  function goToEnd() {
    engine.seek(store.projectEnd());
    timeline.revealTime(store.projectEnd());
  }

  root.transport = { init, togglePlay, toggleLoop, goToStart, goToEnd, refreshReadouts };
})();
