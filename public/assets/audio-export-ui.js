(function () {
  const root = window.RuneAudio;
  const { store, render, encode, dialog, zip } = root;
  const { el, errorText, sanitizeFileName, formatTime, formatBytes, downloadBlob, nextFrame, nextTask, PROJECT_RATE } = root.util;
  const { state } = store;

  const DEFAULT_RATES = [48000, 44100, 32000, 22050, 16000, 8000];
  const WAV_DEPTHS = [
    { value: 16, label: '16-bit PCM' },
    { value: 24, label: '24-bit PCM' },
    { value: 32, label: '32-bit float' }
  ];

  function optionList(values, suffix) {
    return values.map((value) => ({ value, label: value + suffix }));
  }

  function selectField(label, options, current) {
    const select = el('select', null, options.map((option) => el('option', { value: option.value, text: option.label })));
    if (current !== undefined) select.value = current;
    return { select, element: el('div', { class: 'field' }, el('label', { text: label }), select) };
  }

  function fillSelect(select, options, preferred) {
    const previous = preferred !== undefined ? String(preferred) : select.value;
    select.replaceChildren(...options.map((option) => el('option', { value: option.value, text: option.label })));
    const exists = options.some((option) => String(option.value) === previous);
    select.value = exists ? previous : options[0].value;
  }

  function estimateBytes(format, seconds, sampleRate, channels, option) {
    if (format.id === 'wav') return seconds * sampleRate * channels * (Number(option) / 8) + 58;
    if (format.id === 'flac') return seconds * sampleRate * channels * (Number(option) / 8) * 0.6;
    return (seconds * Number(option) * 1000) / 8;
  }

  function open() {
    if (!store.hasContent()) {
      store.say('There is nothing to export yet. Add an audio file first.', 'warn');
      return;
    }
    const range = store.activeRange();
    const selectedTrack = store.findTrack(state.selectedTrackId);

    const nameInput = el('input', { type: 'text', value: store.state.exportName || 'mix', maxlength: 80, 'aria-label': 'File name' });
    const scope = selectField('What to export', [
      { value: 'mix', label: 'The full mix (all tracks together)' },
      { value: 'track', label: selectedTrack ? 'Only the track "' + selectedTrack.name + '"' : 'Only the selected track (none selected)' },
      { value: 'tracks', label: 'Every track as its own file (ZIP)' }
    ]);
    scope.select.querySelector('option[value="track"]').disabled = !selectedTrack;
    const selectionOnly = el('input', { type: 'checkbox', disabled: !range });
    const selectionRow = el('label', { class: 'field-check' }, selectionOnly, el('span', { text: range ? 'Only the selected time range (' + formatTime(range.start, 2) + ' to ' + formatTime(range.end, 2) + ')' : 'Only the selected time range (drag a range on the timeline first)' }));
    const format = selectField('Format', encode.FORMATS.map((item) => ({ value: item.id, label: item.label })), 'wav');
    const option = selectField('Quality', WAV_DEPTHS, 16);
    const rate = selectField('Sample rate', optionList(DEFAULT_RATES, ' Hz'), PROJECT_RATE);
    const channels = selectField('Channels', [
      { value: 2, label: 'Stereo' },
      { value: 1, label: 'Mono' }
    ], 2);
    const preventClip = el('input', { type: 'checkbox', checked: true });
    const preventRow = el('label', { class: 'field-check' }, preventClip, el('span', { text: 'Lower the volume automatically if the mix would clip' }));
    const info = el('p', { class: 'muted dialog-status' });
    const engineNote = el('p', { class: 'notice warn hidden', text: 'This format is made with the conversion engine. The first time, about 32 MB is downloaded from this website and cached in your browser. Your audio is never uploaded.' });
    const masterNote = el('p', { class: 'muted dialog-status', text: 'The master volume slider is for listening only and is not applied to the export.' });

    const modal = dialog.openModal('Export audio', { wide: true });
    modal.body.append(
      el('div', { class: 'field' }, el('label', { text: 'File name' }), nameInput),
      el('div', { class: 'dialog-grid' }, scope.element, format.element, option.element, rate.element, channels.element),
      selectionRow,
      preventRow,
      engineNote,
      info,
      masterNote
    );

    const currentFormat = () => encode.formatById(format.select.value);
    const exportSeconds = () => {
      const span = render.exportSpan(selectionOnly.checked);
      return Math.max(0, span.to - span.from);
    };

    const refreshOptions = () => {
      const item = currentFormat();
      if (item.options === 'wav') {
        option.element.querySelector('label').textContent = 'Bit depth';
        fillSelect(option.select, WAV_DEPTHS);
      } else if (item.options === 'depth') {
        option.element.querySelector('label').textContent = 'Bit depth';
        fillSelect(option.select, optionList(item.depths, '-bit'));
      } else {
        option.element.querySelector('label').textContent = 'Bitrate';
        fillSelect(option.select, optionList(item.bitrates, ' kbps'), item.defaultBitrate);
      }
      fillSelect(rate.select, optionList(item.rates || DEFAULT_RATES, ' Hz'));
      engineNote.classList.toggle('hidden', item.native);
      refreshInfo();
    };

    const refreshInfo = () => {
      const item = currentFormat();
      const seconds = exportSeconds();
      const count = scope.select.value === 'tracks' ? state.tracks.filter((track) => track.clips.length).length : 1;
      const bytes = estimateBytes(item, seconds, Number(rate.select.value), Number(channels.select.value), option.select.value) * count;
      info.textContent = 'Length ' + formatTime(seconds, 2) + (count > 1 ? ' per file, ' + count + ' files' : '') + '. Estimated size about ' + formatBytes(bytes) + '.';
    };

    format.select.addEventListener('change', refreshOptions);
    for (const control of [scope.select, option.select, rate.select, channels.select, selectionOnly]) control.addEventListener('change', refreshInfo);
    refreshOptions();

    const start = el('button', { class: 'btn', type: 'button', text: 'Export' });
    modal.footer.append(
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', on: { click: () => modal.close() } }),
      start
    );
    start.addEventListener('click', () => {
      const settings = {
        name: sanitizeFileName(nameInput.value, 'mix'),
        scope: scope.select.value,
        selectionOnly: selectionOnly.checked,
        format: currentFormat(),
        option: Number(option.select.value),
        sampleRate: Number(rate.select.value),
        channels: Number(channels.select.value),
        preventClip: preventClip.checked,
        trackId: state.selectedTrackId
      };
      store.state.exportName = settings.name;
      modal.close();
      runExport(settings);
    });
    nameInput.focus();
    nameInput.select();
  }

  function planJobs(settings) {
    if (settings.scope === 'tracks') {
      return state.tracks
        .filter((track) => track.clips.length)
        .map((track) => ({ label: track.name, tracks: [Object.assign({}, track, { mute: false, solo: false })] }));
    }
    if (settings.scope === 'track') {
      const track = store.findTrack(settings.trackId);
      return [{ label: track.name, tracks: render.trackSubset(state.tracks, 'track', settings.trackId) }];
    }
    return [{ label: '', tracks: state.tracks }];
  }

  function encoderOptions(settings) {
    const item = settings.format;
    if (item.options === 'wav' || item.options === 'depth') return { depth: settings.option };
    return { bitrate: settings.option };
  }

  async function runExport(settings) {
    const busy = dialog.showBusy('Exporting');
    await nextFrame();
    await nextTask();
    try {
      const span = render.exportSpan(settings.selectionOnly);
      if (span.to - span.from < 0.01) throw new Error('The part to export is empty.');
      const jobs = planJobs(settings);
      if (!jobs.length) throw new Error('There are no tracks with audio to export.');
      const files = [];
      let clipped = false;
      for (let index = 0; index < jobs.length; index++) {
        const job = jobs[index];
        const share = (fraction) => (index + fraction) / jobs.length;
        busy.line('Mixing' + (job.label ? ' "' + job.label + '"' : '') + '...');
        busy.note('');
        let rendered = await render.renderMix({
          tracks: job.tracks,
          from: span.from,
          to: span.to,
          sampleRate: settings.sampleRate,
          onProgress: (fraction) => busy.progress(share(fraction * 0.5))
        });
        if (settings.channels === 1) rendered = render.toMono(rendered);
        if (settings.preventClip) clipped = render.limitPeaks(rendered, 0.99).scaled || clipped;
        const blob = await encode.encode(rendered, settings.format.id, encoderOptions(settings), (update) => {
          if (update.phase === 'engine') {
            busy.line('Downloading the conversion engine (one time)...');
            busy.note('About 32 MB from this website, cached in your browser afterwards. Your audio never leaves your device.');
            busy.progress(update.fraction);
          } else {
            busy.line('Encoding ' + settings.format.label + (job.label ? ' "' + job.label + '"' : '') + '...');
            busy.note('');
            busy.progress(share(0.5 + update.fraction * 0.5));
          }
        });
        const suffix = settings.scope === 'tracks' ? '-' + sanitizeFileName(job.label, 'track ' + (index + 1)) : '';
        files.push({ name: settings.name + suffix + '.' + settings.format.extension, blob });
      }
      let download;
      if (files.length > 1) {
        const used = new Set();
        for (const file of files) {
          let candidate = file.name;
          let count = 2;
          while (used.has(candidate)) candidate = file.name.replace(/(\.[^.]+)$/, ' ' + count++ + '$1');
          used.add(candidate);
          file.name = candidate;
        }
        download = { name: settings.name + '.zip', blob: await zip.createZip(files) };
      } else {
        download = files[0];
      }
      downloadBlob(download.blob, download.name);
      state.dirty = false;
      store.say('Exported "' + download.name + '" (' + formatBytes(download.blob.size) + ')' + (clipped ? '. The mix was a little loud, so it was lowered slightly to avoid clipping.' : '.'), 'good');
    } catch (error) {
      store.say('Export failed: ' + errorText(error) + (/out of bounds|abort/i.test(errorText(error)) ? '. The conversion engine stopped; reload the page to reset it (export WAV or MP3 first to keep your work).' : ''), 'bad');
    } finally {
      busy.close();
    }
  }

  root.exportUi = { open };
})();
