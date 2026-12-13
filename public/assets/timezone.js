(function () {
  const Time = window.RuneTime;
  const $ = (id) => document.getElementById(id);

  const moment = $('tz-moment');
  const nowButton = $('tz-now');
  const hour12Box = $('tz-hour12');
  const warning = $('tz-warning');
  const swap = $('tz-swap');
  const diff = $('tz-diff');

  const sides = {
    from: { select: $('tz-from'), mode: $('tz-from-mode'), time: $('tz-from-time'), date: $('tz-from-date'), zone: $('tz-from-zone'), key: 'rune.tz.from', choice: 'device', gmt: false },
    to: { select: $('tz-to'), mode: $('tz-to-mode'), time: $('tz-to-time'), date: $('tz-to-date'), zone: $('tz-to-zone'), key: 'rune.tz.to', choice: 'zone:UTC', gmt: false }
  };

  const pad = (value) => String(value).padStart(2, '0');
  let hour12 = Time.savedHour12();
  let live = true;

  for (const side of Object.values(sides)) {
    const saved = Time.store(side.key);
    if (saved && Time.isValidChoice(saved)) side.choice = saved;
    side.gmt = side.choice.startsWith('gmt:');
  }

  function buildOptions(side) {
    const entries = side.gmt ? Time.gmtList() : Time.regionList();
    const device = { value: 'device', label: 'Auto-detect (your device)' };
    Time.fillSelect(side.select, [device, ...entries], side.choice);
    side.choice = side.select.value;
    side.mode.textContent = side.gmt ? 'Use region system' : 'Use GMT system';
  }

  function showWarning() {
    let message = '';
    if (!Time.clockWorks()) message = 'Your browser could not provide the current time, so conversions are unavailable.';
    else if (!Time.detectZone()) message = 'Your time zone could not be detected automatically. Pick your time zone manually in the From menu.';
    warning.textContent = message;
    warning.classList.toggle('hidden', !message);
  }

  function inputValue(timestamp, offset) {
    const f = Time.fields(timestamp, offset);
    return `${f.year}-${pad(f.month + 1)}-${pad(f.day)}T${pad(f.hour)}:${pad(f.minute)}:${pad(f.second)}`;
  }

  function instantFromInput() {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(moment.value);
    if (!match) return null;
    const [, year, month, day, hour, minute, second] = match.map(Number);
    const wall = Date.UTC(year, month - 1, day, hour, minute, second || 0);
    const first = wall - Time.offsetFor(sides.from.choice, wall) * 60000;
    return wall - Time.offsetFor(sides.from.choice, first) * 60000;
  }

  function relative(fromOffset, toOffset) {
    const delta = toOffset - fromOffset;
    if (delta === 0) return 'Both zones are at the same time.';
    const hours = Math.floor(Math.abs(delta) / 60);
    const minutes = Math.abs(delta) % 60;
    const parts = [];
    if (hours) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
    if (minutes) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
    return `The destination is ${parts.join(' and ')} ${delta > 0 ? 'ahead of' : 'behind'} the source.`;
  }

  function render() {
    if (!Time.clockWorks()) return;
    const now = Date.now();
    if (live) moment.value = inputValue(now, Time.offsetFor(sides.from.choice, now));
    const instant = live ? now : instantFromInput();
    nowButton.disabled = live;
    if (instant === null) {
      diff.textContent = 'Enter a valid date and time.';
      return;
    }
    const fromOffset = Time.offsetFor(sides.from.choice, instant);
    const toOffset = Time.offsetFor(sides.to.choice, instant);
    for (const [side, offset] of [[sides.from, fromOffset], [sides.to, toOffset]]) {
      side.time.textContent = Time.timeText(instant, offset, hour12, true);
      side.date.textContent = Time.dateText(instant, offset);
      side.zone.textContent = Time.describe(side.choice);
    }
    diff.textContent = relative(fromOffset, toOffset);
  }

  function bind(side) {
    side.select.addEventListener('change', () => {
      side.choice = side.select.value;
      Time.store(side.key, side.choice);
      render();
    });
    side.mode.addEventListener('click', () => {
      const instant = Date.now();
      side.gmt = !side.gmt;
      side.choice = side.gmt ? `gmt:${Time.offsetFor(side.choice, instant)}` : 'device';
      if (!Time.isValidChoice(side.choice)) side.choice = 'device';
      buildOptions(side);
      Time.store(side.key, side.choice);
      render();
    });
  }

  moment.addEventListener('input', () => {
    live = false;
    render();
  });

  nowButton.addEventListener('click', () => {
    live = true;
    render();
  });

  hour12Box.addEventListener('change', () => {
    hour12 = hour12Box.checked;
    Time.store('rune.clock.hour12', String(hour12));
    render();
  });

  swap.addEventListener('click', () => {
    const { from, to } = sides;
    [from.choice, to.choice] = [to.choice, from.choice];
    [from.gmt, to.gmt] = [to.gmt, from.gmt];
    buildOptions(from);
    buildOptions(to);
    Time.store(from.key, from.choice);
    Time.store(to.key, to.choice);
    render();
  });

  hour12Box.checked = hour12;
  Object.values(sides).forEach((side) => {
    buildOptions(side);
    bind(side);
  });
  showWarning();
  render();
  setInterval(() => {
    if (live) render();
  }, 500);
})();
