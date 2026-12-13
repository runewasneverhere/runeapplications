(function () {
  const root = window.RuneAudio;
  const { el } = root.util;

  function formatNumber(value, step) {
    const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    return Number(value).toFixed(decimals);
  }

  function sliderToValue(param, position) {
    const ratio = position / 1000;
    const raw = param.scale === 'log' ? param.min * Math.pow(param.max / param.min, ratio) : param.min + (param.max - param.min) * ratio;
    const stepped = Math.round(raw / param.step) * param.step;
    return Math.min(param.max, Math.max(param.min, Number(stepped.toFixed(4))));
  }

  function valueToSlider(param, value) {
    const ratio = param.scale === 'log' ? Math.log(value / param.min) / Math.log(param.max / param.min) : (value - param.min) / (param.max - param.min);
    return Math.round(Math.min(1, Math.max(0, ratio)) * 1000);
  }

  function createRange(param, notify) {
    const readout = el('output', { class: 'field-readout' });
    const input = el('input', { type: 'range', min: 0, max: 1000, step: 1 });
    let current = param.value;
    const show = () => {
      readout.textContent = formatNumber(current, param.step) + (param.unit ? ' ' + param.unit : '');
    };
    input.value = valueToSlider(param, current);
    show();
    input.addEventListener('input', () => {
      current = sliderToValue(param, Number(input.value));
      show();
      notify();
    });
    const element = el('div', { class: 'field' }, el('label', null, param.label, readout), input);
    return {
      element,
      get: () => current,
      set: (value) => {
        current = value;
        input.value = valueToSlider(param, value);
        show();
      },
      input
    };
  }

  function createSelect(param, notify) {
    const input = el('select', null, param.options.map((option) => el('option', { value: option.value, text: option.label })));
    input.value = param.value;
    input.addEventListener('change', notify);
    const element = el('div', { class: 'field' }, el('label', { text: param.label }), input);
    return { element, get: () => input.value, set: (value) => (input.value = value), input };
  }

  function createCheckbox(param, notify) {
    const input = el('input', { type: 'checkbox', checked: !!param.value });
    input.addEventListener('change', notify);
    const element = el('label', { class: 'field-check' }, input, el('span', { text: param.label }));
    return { element, get: () => input.checked, set: (value) => (input.checked = value), input };
  }

  function createNumber(param, notify) {
    const input = el('input', { type: 'number', min: param.min, max: param.max, step: param.step, value: param.value });
    input.addEventListener('input', notify);
    const element = el('div', { class: 'field' }, el('label', { text: param.label + (param.unit ? ' (' + param.unit + ')' : '') }), input);
    return { element, get: () => Number(input.value), set: (value) => (input.value = value), input };
  }

  function createText(param, notify) {
    const input = el('input', { type: 'text', value: param.value, maxlength: param.maxlength || 80 });
    input.addEventListener('input', notify);
    const element = el('div', { class: 'field' }, el('label', { text: param.label }), input);
    return { element, get: () => input.value, set: (value) => (input.value = value), input };
  }

  const builders = { range: createRange, select: createSelect, checkbox: createCheckbox, number: createNumber, text: createText };

  function buildForm(params, onChange) {
    const fields = new Map();
    const container = el('div', { class: 'dialog-form' });
    const notify = () => {
      if (onChange) onChange();
    };
    for (const param of params) {
      const field = builders[param.type](param, notify);
      fields.set(param.key, field);
      container.append(field.element);
    }
    return {
      element: container,
      field: (key) => fields.get(key),
      values() {
        const values = {};
        for (const [key, field] of fields) values[key] = field.get();
        return values;
      }
    };
  }

  function openModal(title, options) {
    const settings = options || {};
    const body = el('div', { class: 'dialog-body' });
    const footer = el('div', { class: 'dialog-footer' });
    const heading = el('h2', { text: title });
    const dialog = el('dialog', { class: 'audio-dialog' + (settings.wide ? ' wide' : '') }, el('div', { class: 'dialog-head' }, heading), body, footer);
    document.body.append(dialog);
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (settings.onClose) settings.onClose();
    });
    if (settings.locked) dialog.addEventListener('cancel', (event) => event.preventDefault());
    dialog.showModal();
    return {
      dialog,
      body,
      footer,
      heading,
      close() {
        if (dialog.open) dialog.close();
      }
    };
  }

  function createProgress() {
    const bar = el('div', { class: 'progress-fill' });
    const track = el('div', { class: 'progress-track' }, bar);
    return {
      element: track,
      set(fraction) {
        if (fraction === null) {
          track.classList.add('indeterminate');
          bar.style.width = '';
          return;
        }
        track.classList.remove('indeterminate');
        bar.style.width = Math.round(Math.min(1, Math.max(0, fraction)) * 100) + '%';
      }
    };
  }

  function showBusy(title) {
    const modal = openModal(title, { locked: true });
    const line = el('p', { class: 'busy-line', text: '' });
    const note = el('p', { class: 'muted busy-note', text: '' });
    const progress = createProgress();
    progress.set(null);
    modal.body.append(line, progress.element, note);
    root.store.state.busy = true;
    return {
      line: (text) => (line.textContent = text),
      note: (text) => (note.textContent = text),
      progress: (fraction) => progress.set(fraction),
      close() {
        root.store.state.busy = false;
        modal.close();
      }
    };
  }

  function confirm(title, message, confirmLabel) {
    return new Promise((resolve) => {
      let answer = false;
      const modal = openModal(title, { onClose: () => resolve(answer) });
      modal.body.append(el('p', { text: message }));
      modal.footer.append(
        el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', on: { click: () => modal.close() } }),
        el('button', { class: 'btn', type: 'button', text: confirmLabel || 'OK', on: { click: () => { answer = true; modal.close(); } } })
      );
    });
  }

  root.dialog = { buildForm, openModal, showBusy, confirm, createProgress };
})();
