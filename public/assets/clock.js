(function () {
  const Time = window.RuneTime;
  const $ = (id) => document.getElementById(id);

  const clockTime = $('clock-time');
  const clockDate = $('clock-date');
  const clockZone = $('clock-zone');
  const clockWarning = $('clock-warning');
  const zoneSelect = $('zone-select');
  const zoneMode = $('zone-mode');
  const hour12Box = $('hour-12');

  const swDisplay = $('sw-display');
  const swToggle = $('sw-toggle');
  const swLap = $('sw-lap');
  const swReset = $('sw-reset');
  const swLaps = $('sw-laps');

  const tmDisplay = $('tm-display');
  const tmToggle = $('tm-toggle');
  const tmReset = $('tm-reset');
  const tmSet = $('tm-set');
  const tmNote = $('tm-note');
  const tmInputs = { hours: $('tm-hours'), minutes: $('tm-minutes'), seconds: $('tm-seconds') };

  const pad = (value, size = 2) => String(value).padStart(size, '0');
  let choice = Time.store('rune.clock.zone') || 'device';
  if (!Time.isValidChoice(choice)) choice = 'device';
  let hour12 = Time.savedHour12();
  let gmtMode = choice.startsWith('gmt:');

  const stopwatch = { running: false, startedAt: 0, elapsed: 0, laps: [] };
  const timer = { running: false, endAt: 0, duration: 300000, remaining: 300000, done: false };
  let audio = null;

  function buildZoneOptions() {
    const device = { value: 'device', label: 'Auto-detect (your device)' };
    const entries = gmtMode ? Time.gmtList() : Time.regionList();
    Time.fillSelect(zoneSelect, [device, ...entries], choice);
    zoneMode.textContent = gmtMode ? 'Use region system' : 'Use GMT system';
  }

  function showWarning() {
    const messages = [];
    if (!Time.clockWorks()) {
      messages.push('Your browser could not provide the current time, so the clock cannot be shown.');
    } else if (choice === 'device' && !Time.detectZone()) {
      messages.push('Your time zone could not be detected automatically. The clock is using your device offset instead, you can pick your time zone manually below.');
    }
    clockWarning.textContent = messages.join(' ');
    clockWarning.classList.toggle('hidden', messages.length === 0);
  }

  function renderClock() {
    if (!Time.clockWorks()) {
      clockTime.textContent = '--:--:--';
      clockDate.textContent = '';
      clockZone.textContent = '';
      return null;
    }
    const now = Date.now();
    const offset = Time.offsetFor(choice, now);
    const text = Time.timeText(now, offset, hour12, true);
    if (clockTime.textContent !== text) clockTime.textContent = text;
    const date = Time.dateText(now, offset);
    if (clockDate.textContent !== date) clockDate.textContent = date;
    return text;
  }

  function describeZone() {
    clockZone.textContent = Time.clockWorks() ? 'Showing time for: ' + Time.describe(choice) : '';
  }

  function formatStopwatch(ms) {
    const total = Math.floor(ms / 10);
    const cs = total % 100;
    const seconds = Math.floor(total / 100) % 60;
    const minutes = Math.floor(total / 6000) % 60;
    const hours = Math.floor(total / 360000);
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(cs)}`;
  }

  function formatTimer(ms) {
    const total = Math.ceil(ms / 1000);
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  }

  function stopwatchElapsed() {
    return stopwatch.running ? stopwatch.elapsed + (performance.now() - stopwatch.startedAt) : stopwatch.elapsed;
  }

  function timerRemaining() {
    return timer.running ? Math.max(0, timer.endAt - performance.now()) : timer.remaining;
  }

  function renderStopwatch() {
    swDisplay.textContent = formatStopwatch(stopwatchElapsed());
    swToggle.textContent = stopwatch.running ? 'Pause' : stopwatch.elapsed > 0 ? 'Resume' : 'Start';
    swLap.disabled = !stopwatch.running;
    swReset.disabled = !stopwatch.running && stopwatch.elapsed === 0;
  }

  function renderTimer() {
    tmDisplay.textContent = timer.done ? '00:00:00' : formatTimer(timerRemaining());
    tmDisplay.classList.toggle('done', timer.done);
    tmToggle.textContent = timer.running ? 'Pause' : timer.remaining < timer.duration && !timer.done ? 'Resume' : 'Start';
  }

  function renderLaps() {
    swLaps.textContent = '';
    stopwatch.laps.forEach((lap, index) => {
      const item = document.createElement('li');
      const label = document.createElement('span');
      const total = document.createElement('span');
      label.textContent = `Lap ${index + 1}  +${formatStopwatch(lap.split)}`;
      total.textContent = formatStopwatch(lap.total);
      item.append(label, total);
      swLaps.prepend(item);
    });
  }

  function updateTitle(clockText) {
    if (timer.done) {
      document.title = "Time's up!";
    } else if (timer.running) {
      document.title = `Timer ${formatTimer(timerRemaining())}`;
    } else if (stopwatch.running) {
      document.title = `Stopwatch ${formatStopwatch(stopwatchElapsed()).slice(0, 8)}`;
    } else {
      document.title = clockText || 'Clock';
    }
  }

  function beep() {
    if (!audio) return;
    const start = audio.currentTime + 0.05;
    for (let round = 0; round < 3; round++) {
      for (let tone = 0; tone < 3; tone++) {
        const at = start + round * 1.2 + tone * 0.28;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.35, at + 0.02);
        gain.gain.linearRampToValueAtTime(0, at + 0.2);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start(at);
        oscillator.stop(at + 0.22);
      }
    }
  }

  function unlockAudio() {
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch (error) {
      audio = null;
    }
  }

  function pauseStopwatch() {
    if (!stopwatch.running) return;
    stopwatch.elapsed = stopwatchElapsed();
    stopwatch.running = false;
  }

  function pauseTimer() {
    if (!timer.running) return;
    timer.remaining = timerRemaining();
    timer.running = false;
  }

  function startStopwatch() {
    if (timer.running) {
      pauseTimer();
      tmNote.textContent = 'The timer was paused because you started the stopwatch.';
      renderTimer();
    }
    stopwatch.startedAt = performance.now();
    stopwatch.running = true;
  }

  function startTimer() {
    if (stopwatch.running) {
      pauseStopwatch();
      renderStopwatch();
    }
    unlockAudio();
    if (timer.done || timer.remaining <= 0) {
      timer.done = false;
      timer.remaining = timer.duration;
    }
    timer.endAt = performance.now() + timer.remaining;
    timer.running = true;
    tmNote.textContent = '';
  }

  function applyTimerDuration(seconds) {
    timer.duration = seconds * 1000;
    timer.remaining = timer.duration;
    timer.running = false;
    timer.done = false;
    tmNote.textContent = '';
    renderTimer();
  }

  function readTimerInputs() {
    const read = (input, max) => Math.min(max, Math.max(0, Math.floor(Number(input.value) || 0)));
    return read(tmInputs.hours, 99) * 3600 + read(tmInputs.minutes, 59) * 60 + read(tmInputs.seconds, 59);
  }

  function writeTimerInputs(seconds) {
    tmInputs.hours.value = Math.floor(seconds / 3600);
    tmInputs.minutes.value = Math.floor(seconds / 60) % 60;
    tmInputs.seconds.value = seconds % 60;
  }

  function tick() {
    const clockText = renderClock();
    if (timer.running && timerRemaining() <= 0) {
      timer.running = false;
      timer.remaining = 0;
      timer.done = true;
      beep();
    }
    renderStopwatch();
    renderTimer();
    updateTitle(clockText);
  }

  zoneSelect.addEventListener('change', () => {
    choice = zoneSelect.value;
    Time.store('rune.clock.zone', choice);
    describeZone();
    showWarning();
    tick();
  });

  zoneMode.addEventListener('click', () => {
    gmtMode = !gmtMode;
    if (gmtMode) {
      const minutes = Time.clockWorks() ? Time.offsetFor(choice, Date.now()) : 0;
      choice = `gmt:${minutes}`;
      if (!Time.isValidChoice(choice)) choice = 'device';
    } else {
      choice = 'device';
    }
    Time.store('rune.clock.zone', choice);
    buildZoneOptions();
    choice = zoneSelect.value;
    describeZone();
    showWarning();
    tick();
  });

  hour12Box.addEventListener('change', () => {
    hour12 = hour12Box.checked;
    Time.store('rune.clock.hour12', String(hour12));
    tick();
  });

  swToggle.addEventListener('click', () => {
    if (stopwatch.running) pauseStopwatch();
    else startStopwatch();
    tick();
  });

  swLap.addEventListener('click', () => {
    const total = stopwatchElapsed();
    const previous = stopwatch.laps.length ? stopwatch.laps[stopwatch.laps.length - 1].total : 0;
    stopwatch.laps.push({ total, split: total - previous });
    renderLaps();
  });

  swReset.addEventListener('click', () => {
    stopwatch.running = false;
    stopwatch.elapsed = 0;
    stopwatch.laps = [];
    renderLaps();
    tick();
  });

  tmToggle.addEventListener('click', () => {
    if (timer.running) {
      pauseTimer();
    } else {
      if (!timer.done && timer.remaining === timer.duration) {
        const seconds = readTimerInputs();
        if (seconds === 0) {
          tmNote.textContent = 'Set a time above zero first.';
          return;
        }
        applyTimerDuration(seconds);
      }
      startTimer();
    }
    tick();
  });

  tmReset.addEventListener('click', () => {
    applyTimerDuration(Math.round(timer.duration / 1000));
    tick();
  });

  tmSet.addEventListener('click', () => {
    const seconds = readTimerInputs();
    if (seconds === 0) {
      tmNote.textContent = 'Set a time above zero first.';
      return;
    }
    writeTimerInputs(seconds);
    applyTimerDuration(seconds);
    tick();
  });

  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      const seconds = Number(button.dataset.preset);
      writeTimerInputs(seconds);
      applyTimerDuration(seconds);
      tick();
    });
  });

  hour12Box.checked = hour12;
  buildZoneOptions();
  choice = zoneSelect.value;
  describeZone();
  showWarning();
  renderLaps();
  tick();
  setInterval(tick, 100);
})();
