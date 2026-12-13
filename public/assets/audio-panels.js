(function () {
  const root = window.RuneAudio;
  const { store, edit, engine, process, effects, dialog } = root;
  const { el, errorText, dbToGain, gainToDb, clamp, MIN_CLIP, formatTime, nextFrame, nextTask } = root.util;
  const { state } = store;

  function describeTargets() {
    const { range, entries } = edit.resolveTargets();
    if (!entries.length) return 'Nothing is selected yet.';
    const clipText = entries.length === 1 ? '1 clip' : entries.length + ' clips';
    return range ? 'Applies to ' + clipText + ', from ' + formatTime(range.start, 2) + ' to ' + formatTime(range.end, 2) + '.' : 'Applies to ' + clipText + '.';
  }

  async function runEffect(effect, values) {
    const busy = dialog.showBusy(effect.label);
    busy.line('Applying ' + effect.label.toLowerCase() + '...');
    await nextFrame();
    await nextTask();
    try {
      const applied = await process.applyEffect(effect, values, (fraction) => busy.progress(fraction));
      if (applied) store.say(effect.label + ' applied. You can undo it any time.', 'good');
    } catch (error) {
      store.say('Could not apply ' + effect.label.toLowerCase() + ': ' + errorText(error) + '.', 'bad');
    } finally {
      busy.close();
    }
  }

  function openEffect(effect) {
    if (!edit.requireTargets()) return;
    if (!effect.params.length) {
      runEffect(effect, effects.defaultValues(effect));
      return;
    }
    const form = dialog.buildForm(effect.params);
    const modal = dialog.openModal(effect.label, { onClose: () => engine.stopPreview() });
    const previewButton = el('button', { class: 'btn ghost', type: 'button', text: 'Preview' });
    const status = el('p', { class: 'muted dialog-status', text: describeTargets() });
    modal.body.append(form.element, status);
    modal.footer.append(
      previewButton,
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', on: { click: () => modal.close() } }),
      el('button', {
        class: 'btn',
        type: 'button',
        text: 'Apply',
        on: {
          click: () => {
            const values = form.values();
            modal.close();
            runEffect(effect, values);
          }
        }
      })
    );
    const refreshPreviewButton = () => {
      previewButton.textContent = engine.isPreviewing() ? 'Stop preview' : 'Preview';
    };
    engine.events.on('preview', refreshPreviewButton);
    previewButton.addEventListener('click', async () => {
      if (engine.isPreviewing()) {
        engine.stopPreview();
        return;
      }
      previewButton.disabled = true;
      status.textContent = 'Preparing the preview of the first ' + process.PREVIEW_SECONDS + ' seconds...';
      try {
        const buffer = await process.previewEffect(effect, form.values());
        if (buffer) await engine.playPreview(buffer);
        status.textContent = describeTargets();
      } catch (error) {
        status.textContent = 'The preview could not be made.';
      } finally {
        previewButton.disabled = false;
      }
    });
    modal.dialog.addEventListener('close', () => engine.events.off('preview', refreshPreviewButton));
  }

  function buildEffectsList(container) {
    const groups = new Map();
    for (const effect of effects.list) {
      if (!groups.has(effect.group)) groups.set(effect.group, []);
      groups.get(effect.group).push(effect);
    }
    for (const [name, items] of groups) {
      container.append(
        el(
          'div',
          { class: 'effect-group' },
          el('h3', { text: name }),
          el('div', { class: 'chips' }, items.map((effect) => el('button', { class: 'chip', type: 'button', text: effect.label, on: { click: () => openEffect(effect) } })))
        )
      );
    }
  }

  const placeOptions = [
    { value: 'new', label: 'On a new track' },
    { value: 'selected', label: 'On the selected track, at the playhead' }
  ];

  function openGenerate(kind) {
    const isTone = kind === 'tone';
    const params = isTone
      ? [
          { key: 'shape', label: 'Sound', type: 'select', value: 'sine', options: [
            { value: 'sine', label: 'Sine wave' },
            { value: 'square', label: 'Square wave' },
            { value: 'sawtooth', label: 'Sawtooth wave' },
            { value: 'triangle', label: 'Triangle wave' },
            { value: 'white', label: 'White noise' },
            { value: 'pink', label: 'Pink noise' }
          ] },
          { key: 'frequency', label: 'Frequency', type: 'range', min: 20, max: 20000, step: 1, value: 440, unit: 'Hz', scale: 'log' },
          { key: 'sweepTo', label: 'Glide to (0 keeps one pitch)', type: 'number', min: 0, max: 20000, step: 1, value: 0, unit: 'Hz' },
          { key: 'level', label: 'Level', type: 'range', min: -60, max: 0, step: 1, value: -6, unit: 'dB' },
          { key: 'seconds', label: 'Length', type: 'number', min: 0.05, max: 900, step: 0.05, value: 2, unit: 'seconds' },
          { key: 'place', label: 'Place', type: 'select', value: 'new', options: placeOptions }
        ]
      : [
          { key: 'seconds', label: 'Length', type: 'number', min: 0.01, max: 3600, step: 0.05, value: 2, unit: 'seconds' },
          { key: 'place', label: 'Place', type: 'select', value: 'new', options: placeOptions },
          { key: 'ripple', label: 'Push later clips on that track to the right (insert)', type: 'checkbox', value: true }
        ];
    const form = dialog.buildForm(params);
    const modal = dialog.openModal(isTone ? 'Generate a tone or noise' : 'Generate silence');
    modal.body.append(form.element);
    modal.footer.append(
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', on: { click: () => modal.close() } }),
      el('button', {
        class: 'btn',
        type: 'button',
        text: 'Generate',
        on: {
          click: () => {
            const values = form.values();
            const seconds = clamp(values.seconds || 1, 0.01, 3600);
            modal.close();
            const buffer = isTone
              ? process.generateTone({ shape: values.shape, frequency: values.frequency, sweepTo: values.sweepTo, amplitude: dbToGain(values.level), seconds })
              : process.generateSilence(seconds);
            const name = isTone ? (values.shape === 'white' || values.shape === 'pink' ? values.shape[0].toUpperCase() + values.shape.slice(1) + ' noise' : values.shape[0].toUpperCase() + values.shape.slice(1) + ' tone') : 'Silence';
            const asset = store.createAsset(name, buffer);
            root.peaks.forAsset(asset);
            edit.insertGenerated(asset, name, { mode: values.place, ripple: !!values.ripple });
          }
        }
      })
    );
  }

  const inspector = { fields: {}, sections: {} };

  function numberField(label, key, step) {
    const input = el('input', { type: 'number', step, 'data-key': key });
    inspector.fields[key] = input;
    return el('div', { class: 'field' }, el('label', { text: label }), input);
  }

  function buildInspector(container) {
    const name = el('input', { type: 'text', maxlength: 60, 'data-key': 'name' });
    inspector.fields.name = name;
    inspector.info = el('p', { class: 'muted inspector-info' });
    inspector.sections.selection = el('div', { class: 'inspector-grid' }, numberField('Range start (s)', 'selStart', 0.01), numberField('Range end (s)', 'selEnd', 0.01));
    inspector.sections.single = el('div', { class: 'inspector-grid' }, el('div', { class: 'field wide' }, el('label', { text: 'Clip name' }), name), numberField('Start (s)', 'start', 0.01), numberField('Length (s)', 'duration', 0.01), numberField('Trim in (s)', 'offset', 0.01));
    inspector.sections.shared = el('div', { class: 'inspector-grid' }, numberField('Gain (dB)', 'gain', 0.5), numberField('Fade in (s)', 'fadeIn', 0.01), numberField('Fade out (s)', 'fadeOut', 0.01));
    container.append(inspector.sections.selection, inspector.info, inspector.sections.single, inspector.sections.shared);
    inspector.empty = el('p', { class: 'muted', text: 'Click a clip or drag over a track to select something.' });
    container.append(inspector.empty);
    container.addEventListener('change', onInspectorChange);
    container.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.target.blur();
    });
  }

  function setValue(key, value, decimals) {
    const input = inspector.fields[key];
    if (document.activeElement === input) return;
    input.value = typeof value === 'number' ? value.toFixed(decimals === undefined ? 3 : decimals) : value;
  }

  function refreshInspector() {
    if (!inspector.empty) return;
    const range = state.selection;
    const entries = store.selectedEntries();
    inspector.sections.selection.classList.toggle('hidden', !range);
    inspector.sections.single.classList.toggle('hidden', entries.length !== 1);
    inspector.sections.shared.classList.toggle('hidden', !entries.length);
    inspector.info.classList.toggle('hidden', !entries.length);
    inspector.empty.classList.toggle('hidden', !!range || !!entries.length);
    if (range) {
      setValue('selStart', range.start);
      setValue('selEnd', range.end);
    }
    if (!entries.length) return;
    const first = entries[0].clip;
    if (entries.length === 1) {
      setValue('name', first.name);
      setValue('start', first.start);
      setValue('duration', first.duration);
      setValue('offset', first.offset);
      const buffer = first.asset.buffer;
      inspector.info.textContent = 'Source: ' + formatTime(buffer.duration, 2) + ', ' + (buffer.numberOfChannels === 1 ? 'mono' : 'stereo') + ', ' + buffer.sampleRate + ' Hz.';
    } else {
      inspector.info.textContent = entries.length + ' clips selected. Gain and fades change all of them.';
    }
    const decibels = gainToDb(first.gain);
    setValue('gain', isFinite(decibels) ? decibels : -80, 1);
    setValue('fadeIn', first.fadeIn);
    setValue('fadeOut', first.fadeOut);
  }

  function onInspectorChange(event) {
    const key = event.target.dataset.key;
    if (!key) return;
    const value = key === 'name' ? event.target.value : Number(event.target.value);
    if (key === 'name' && !value.trim()) return refreshInspector();
    if (key !== 'name' && !isFinite(value)) return refreshInspector();
    if (key === 'selStart' || key === 'selEnd') {
      const range = state.selection || { start: 0, end: 0 };
      store.setSelection(key === 'selStart' ? { start: value, end: range.end } : { start: range.start, end: value });
      return;
    }
    const entries = store.selectedEntries();
    for (const { clip } of entries) {
      const limit = clip.asset.buffer.duration;
      if (key === 'name') clip.name = value.trim();
      else if (key === 'start') clip.start = Math.max(0, value);
      else if (key === 'duration') clip.duration = clamp(value, MIN_CLIP * 10, limit - clip.offset);
      else if (key === 'offset') {
        clip.offset = clamp(value, 0, limit - MIN_CLIP * 10);
        clip.duration = Math.min(clip.duration, limit - clip.offset);
      } else if (key === 'gain') clip.gain = dbToGain(clamp(value, -80, 40));
      else if (key === 'fadeIn') clip.fadeIn = clamp(value, 0, clip.duration);
      else if (key === 'fadeOut') clip.fadeOut = clamp(value, 0, clip.duration);
    }
    if (entries.length) store.commit('Edit clip');
    refreshInspector();
  }

  function init() {
    buildEffectsList(document.getElementById('effects-list'));
    buildInspector(document.getElementById('inspector'));
    store.bus.on('selection', refreshInspector);
    store.bus.on('structure', refreshInspector);
    store.bus.on('clipLive', refreshInspector);
    refreshInspector();
  }

  root.panels = { init, openGenerate, openEffect };
})();
