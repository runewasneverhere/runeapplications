(function () {
  const root = window.RuneAudio;
  const { buffers } = root;
  const { dbToGain, nextTask, clamp } = root.util;

  async function renderThrough(buffer, build, extraSeconds, channelCount) {
    const rate = buffer.sampleRate;
    const length = Math.ceil((buffer.duration + (extraSeconds || 0)) * rate);
    const context = new OfflineAudioContext(channelCount || buffer.numberOfChannels, length, rate);
    const source = context.createBufferSource();
    source.buffer = buffer;
    build(context, source, context.destination);
    source.start();
    return context.startRendering();
  }

  function mapChannels(buffer, transform) {
    const channels = buffers.channelCopies(buffer);
    for (const data of channels) transform(data);
    return buffers.create(channels, buffer.sampleRate);
  }

  function fadeShape(curve, position) {
    if (curve === 'smooth') return 0.5 - 0.5 * Math.cos(Math.PI * position);
    if (curve === 'exponential') return position * position;
    return position;
  }

  function fade(direction) {
    return (buffer, values) => {
      return mapChannels(buffer, (data) => {
        const last = Math.max(1, data.length - 1);
        for (let index = 0; index < data.length; index++) {
          const position = direction === 'in' ? index / last : 1 - index / last;
          data[index] *= fadeShape(values.curve, position);
        }
      });
    };
  }

  function normalize(buffer, values) {
    const target = dbToGain(values.target);
    const channels = buffers.channelCopies(buffer);
    const peaks = channels.map((data) => {
      let highest = 0;
      for (let index = 0; index < data.length; index++) highest = Math.max(highest, Math.abs(data[index]));
      return highest;
    });
    const overall = Math.max(...peaks);
    channels.forEach((data, channel) => {
      const reference = values.independent ? peaks[channel] : overall;
      if (reference <= 0.0000001) return;
      const factor = target / reference;
      for (let index = 0; index < data.length; index++) data[index] *= factor;
    });
    return buffers.create(channels, buffer.sampleRate);
  }

  function removeDc(buffer) {
    return mapChannels(buffer, (data) => {
      let sum = 0;
      for (let index = 0; index < data.length; index++) sum += data[index];
      const mean = sum / data.length;
      for (let index = 0; index < data.length; index++) data[index] -= mean;
    });
  }

  function envelopeCoefficient(milliseconds, rate) {
    return Math.exp(-1 / Math.max(1, (milliseconds / 1000) * rate));
  }

  function compress(buffer, values) {
    const rate = buffer.sampleRate;
    const channels = buffers.channelCopies(buffer);
    const attack = envelopeCoefficient(values.attack, rate);
    const release = envelopeCoefficient(values.release, rate);
    const slope = 1 / values.ratio - 1;
    const knee = Math.max(0.01, values.knee);
    const length = buffer.length;
    let envelope = 0;
    for (let index = 0; index < length; index++) {
      let level = 0;
      for (const data of channels) level = Math.max(level, Math.abs(data[index]));
      const coefficient = level > envelope ? attack : release;
      envelope = coefficient * envelope + (1 - coefficient) * level;
      const over = 20 * Math.log10(envelope + 1e-9) - values.threshold;
      let reduction = 0;
      if (over >= knee / 2) reduction = over * slope;
      else if (over > -knee / 2) reduction = (slope * Math.pow(over + knee / 2, 2)) / (2 * knee);
      const factor = Math.pow(10, (reduction + values.makeup) / 20);
      for (const data of channels) data[index] *= factor;
    }
    return buffers.create(channels, rate);
  }

  function gate(buffer, values) {
    const rate = buffer.sampleRate;
    const channels = buffers.channelCopies(buffer);
    const detectAttack = envelopeCoefficient(2, rate);
    const detectRelease = envelopeCoefficient(30, rate);
    const attack = envelopeCoefficient(values.attack, rate);
    const release = envelopeCoefficient(values.release, rate);
    const threshold = dbToGain(values.threshold);
    const floor = dbToGain(-values.reduction);
    const holdLength = Math.round((values.hold / 1000) * rate);
    let envelope = 0;
    let smoothed = floor;
    let hold = 0;
    for (let index = 0; index < buffer.length; index++) {
      let level = 0;
      for (const data of channels) level = Math.max(level, Math.abs(data[index]));
      const coefficient = level > envelope ? detectAttack : detectRelease;
      envelope = coefficient * envelope + (1 - coefficient) * level;
      if (envelope > threshold) hold = holdLength;
      const target = hold > 0 ? 1 : floor;
      hold -= 1;
      const smoothing = target > smoothed ? attack : release;
      smoothed = smoothing * smoothed + (1 - smoothing) * target;
      for (const data of channels) data[index] *= smoothed;
    }
    return buffers.create(channels, rate);
  }

  function filterEffect(type) {
    return async (buffer, values) => {
      const stages = values.slope === '24' ? 2 : 1;
      return renderThrough(buffer, (context, source, destination) => {
        let node = source;
        for (let stage = 0; stage < stages; stage++) {
          const filter = context.createBiquadFilter();
          filter.type = type;
          filter.frequency.value = values.frequency;
          filter.Q.value = values.q;
          node.connect(filter);
          node = filter;
        }
        node.connect(destination);
      });
    };
  }

  function equalize(buffer, values) {
    return renderThrough(buffer, (context, source, destination) => {
      const bass = context.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 160;
      bass.gain.value = values.bass;
      const mid = context.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 0.8;
      mid.gain.value = values.mid;
      const treble = context.createBiquadFilter();
      treble.type = 'highshelf';
      treble.frequency.value = 5000;
      treble.gain.value = values.treble;
      source.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(destination);
    });
  }

  function echo(buffer, values) {
    const delaySeconds = values.delay / 1000;
    const feedbackAmount = values.feedback / 100;
    let tail = 0;
    if (values.tail) tail = feedbackAmount > 0.01 ? Math.min(12, (delaySeconds * Math.log(0.001)) / Math.log(feedbackAmount)) : delaySeconds;
    return renderThrough(
      buffer,
      (context, source, destination) => {
        const dry = context.createGain();
        const wet = context.createGain();
        wet.gain.value = values.mix / 100;
        const delay = context.createDelay(Math.max(1, delaySeconds));
        delay.delayTime.value = delaySeconds;
        const feedback = context.createGain();
        feedback.gain.value = feedbackAmount;
        source.connect(dry);
        dry.connect(destination);
        source.connect(delay);
        delay.connect(wet);
        wet.connect(destination);
        delay.connect(feedback);
        feedback.connect(delay);
      },
      tail
    );
  }

  function buildImpulse(context, seconds, damping, preDelayMs) {
    const rate = context.sampleRate;
    const length = Math.max(1, Math.floor(seconds * rate));
    const impulse = context.createBuffer(2, length, rate);
    const preDelay = Math.floor((preDelayMs / 1000) * rate);
    const smoothing = 1 - 0.96 * damping;
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let filtered = 0;
      for (let index = preDelay; index < length; index++) {
        const time = (index - preDelay) / rate;
        const noise = Math.random() * 2 - 1;
        filtered += smoothing * (noise - filtered);
        data[index] = filtered * Math.exp((-6.9 * time) / seconds);
      }
    }
    return impulse;
  }

  function reverb(buffer, values) {
    const tail = values.tail ? values.size : 0;
    return renderThrough(
      buffer,
      (context, source, destination) => {
        const convolver = context.createConvolver();
        convolver.buffer = buildImpulse(context, values.size, values.damping / 100, values.preDelay);
        const dry = context.createGain();
        dry.gain.value = 1 - values.mix / 100;
        const wet = context.createGain();
        wet.gain.value = values.mix / 100;
        source.connect(dry);
        dry.connect(destination);
        source.connect(convolver);
        convolver.connect(wet);
        wet.connect(destination);
      },
      tail,
      Math.max(2, buffer.numberOfChannels)
    );
  }

  function resampleBySpeed(buffer, factor) {
    const rate = buffer.sampleRate;
    const length = Math.max(1, Math.ceil(buffer.length / factor));
    const context = new OfflineAudioContext(buffer.numberOfChannels, length, rate);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = factor;
    source.connect(context.destination);
    source.start();
    return context.startRendering();
  }

  async function stretch(buffer, tempo, helpers) {
    const rate = buffer.sampleRate;
    const frame = Math.round((rate * 0.046) / 2) * 2;
    const hop = frame / 2;
    const seek = Math.round(rate * 0.012);
    const inputs = buffers.channelCopies(buffer);
    const length = buffer.length;
    const mono = new Float32Array(length);
    for (const data of inputs) for (let index = 0; index < length; index++) mono[index] += data[index] / inputs.length;
    const outLength = Math.max(1, Math.floor(length / tempo));
    const outputs = inputs.map(() => new Float32Array(outLength + frame));
    const taper = new Float32Array(frame);
    for (let index = 0; index < frame; index++) taper[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / frame);
    const latest = Math.max(0, length - frame);
    let previous = 0;
    const frames = Math.ceil(outLength / hop);
    for (let current = 0; current < frames; current++) {
      const nominal = Math.min(latest, Math.round(current * hop * tempo));
      let position = nominal;
      if (current > 0) {
        const reference = previous + hop;
        const low = Math.max(0, nominal - seek);
        const high = Math.min(latest, nominal + seek);
        let best = -Infinity;
        for (let candidate = low; candidate <= high; candidate += 2) {
          let score = 0;
          const span = Math.min(hop, length - reference, length - candidate);
          for (let offset = 0; offset < span; offset += 4) score += mono[candidate + offset] * mono[reference + offset];
          if (score > best) {
            best = score;
            position = candidate;
          }
        }
      }
      const writeAt = current * hop;
      for (let channel = 0; channel < inputs.length; channel++) {
        const source = inputs[channel];
        const target = outputs[channel];
        const available = Math.min(frame, length - position);
        for (let index = 0; index < available; index++) target[writeAt + index] += source[position + index] * taper[index];
      }
      previous = position;
      if (current % 96 === 0) {
        helpers.progress(current / frames);
        await nextTask();
      }
    }
    return buffers.create(outputs.map((data) => data.subarray(0, outLength)), rate);
  }

  function pan(buffer, values) {
    const position = clamp(values.pan / 100, -1, 1);
    const channels = buffers.channelCopies(buffer);
    const length = buffer.length;
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    if (channels.length === 1) {
      const angle = ((position + 1) / 2) * (Math.PI / 2);
      const leftGain = Math.cos(angle);
      const rightGain = Math.sin(angle);
      for (let index = 0; index < length; index++) {
        left[index] = channels[0][index] * leftGain;
        right[index] = channels[0][index] * rightGain;
      }
    } else {
      const angle = (position <= 0 ? position + 1 : position) * (Math.PI / 2);
      for (let index = 0; index < length; index++) {
        const inLeft = channels[0][index];
        const inRight = channels[1][index];
        if (position <= 0) {
          left[index] = inLeft + inRight * Math.cos(angle);
          right[index] = inRight * Math.sin(angle);
        } else {
          left[index] = inLeft * Math.cos(angle);
          right[index] = inRight + inLeft * Math.sin(angle);
        }
      }
    }
    return buffers.create([left, right], buffer.sampleRate);
  }

  function channelsEffect(buffer, values) {
    const source = buffers.channelCopies(buffer);
    const left = source[0];
    const right = source[1] || source[0];
    const rate = buffer.sampleRate;
    if (values.mode === 'mono') return buffers.create(buffers.mixToChannels(buffer, 1), rate);
    if (values.mode === 'stereo') return buffers.create([left, left.slice()], rate);
    if (values.mode === 'swap') return buffers.create([right.slice(), left.slice()], rate);
    if (values.mode === 'left') return buffers.create([left, left.slice()], rate);
    if (values.mode === 'right') return buffers.create([right, right.slice()], rate);
    const middle = new Float32Array(buffer.length);
    for (let index = 0; index < middle.length; index++) middle[index] = (left[index] - right[index]) / 2;
    return buffers.create([middle, middle.slice()], rate);
  }

  async function resampleTo(buffer, values) {
    const rate = Number(values.rate);
    const length = Math.max(1, Math.round(buffer.duration * rate));
    const context = new OfflineAudioContext(buffer.numberOfChannels, length, rate);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
    return context.startRendering();
  }

  const slopeOptions = [
    { value: '12', label: '12 dB per octave' },
    { value: '24', label: '24 dB per octave' }
  ];

  const fadeCurves = [
    { value: 'linear', label: 'Linear' },
    { value: 'smooth', label: 'Smooth (S-curve)' },
    { value: 'exponential', label: 'Exponential' }
  ];

  function filterParams(frequency, withQ) {
    return [
      { key: 'frequency', label: 'Frequency', type: 'range', min: 20, max: 20000, step: 1, value: frequency, unit: 'Hz', scale: 'log' },
      { key: 'q', label: withQ.label, type: 'range', min: 0.1, max: 18, step: 0.1, value: withQ.value, unit: '' },
      { key: 'slope', label: 'Steepness', type: 'select', value: '12', options: slopeOptions }
    ];
  }

  const list = [
    { id: 'gain', label: 'Amplify', group: 'Volume', params: [{ key: 'db', label: 'Gain', type: 'range', min: -40, max: 40, step: 0.5, value: 6, unit: 'dB' }], process: (buffer, values) => mapChannels(buffer, (data) => { const factor = dbToGain(values.db); for (let index = 0; index < data.length; index++) data[index] *= factor; }) },
    { id: 'normalize', label: 'Normalize', group: 'Volume', params: [{ key: 'target', label: 'Peak level', type: 'range', min: -24, max: 0, step: 0.5, value: -1, unit: 'dB' }, { key: 'independent', label: 'Normalize each channel on its own', type: 'checkbox', value: false }], process: normalize },
    { id: 'fadeIn', label: 'Fade in', group: 'Volume', params: [{ key: 'curve', label: 'Curve', type: 'select', value: 'linear', options: fadeCurves }], process: fade('in') },
    { id: 'fadeOut', label: 'Fade out', group: 'Volume', params: [{ key: 'curve', label: 'Curve', type: 'select', value: 'linear', options: fadeCurves }], process: fade('out') },
    { id: 'invert', label: 'Invert polarity', group: 'Volume', params: [], process: (buffer) => mapChannels(buffer, (data) => { for (let index = 0; index < data.length; index++) data[index] = -data[index]; }) },
    { id: 'silence', label: 'Silence', group: 'Volume', params: [], process: (buffer) => mapChannels(buffer, (data) => data.fill(0)) },
    { id: 'dc', label: 'Remove DC offset', group: 'Volume', params: [], process: removeDc },
    { id: 'compressor', label: 'Compressor', group: 'Dynamics', params: [
      { key: 'threshold', label: 'Threshold', type: 'range', min: -60, max: 0, step: 1, value: -20, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', type: 'range', min: 1, max: 20, step: 0.5, value: 4, unit: ':1' },
      { key: 'attack', label: 'Attack', type: 'range', min: 1, max: 200, step: 1, value: 10, unit: 'ms' },
      { key: 'release', label: 'Release', type: 'range', min: 10, max: 1000, step: 10, value: 150, unit: 'ms' },
      { key: 'knee', label: 'Knee', type: 'range', min: 0, max: 24, step: 1, value: 6, unit: 'dB' },
      { key: 'makeup', label: 'Make-up gain', type: 'range', min: 0, max: 24, step: 0.5, value: 4, unit: 'dB' }
    ], process: compress },
    { id: 'gate', label: 'Noise gate', group: 'Dynamics', params: [
      { key: 'threshold', label: 'Open above', type: 'range', min: -80, max: -10, step: 1, value: -45, unit: 'dB' },
      { key: 'reduction', label: 'Reduce by', type: 'range', min: 6, max: 80, step: 1, value: 40, unit: 'dB' },
      { key: 'attack', label: 'Attack', type: 'range', min: 1, max: 100, step: 1, value: 5, unit: 'ms' },
      { key: 'hold', label: 'Hold', type: 'range', min: 0, max: 500, step: 5, value: 80, unit: 'ms' },
      { key: 'release', label: 'Release', type: 'range', min: 10, max: 1000, step: 10, value: 150, unit: 'ms' }
    ], process: gate },
    { id: 'reverse', label: 'Reverse', group: 'Time and pitch', params: [], process: (buffer) => mapChannels(buffer, (data) => data.reverse()) },
    { id: 'speed', label: 'Speed (changes pitch)', group: 'Time and pitch', params: [{ key: 'factor', label: 'Speed', type: 'range', min: 0.25, max: 4, step: 0.01, value: 1.25, unit: 'x', scale: 'log' }], process: (buffer, values) => resampleBySpeed(buffer, values.factor) },
    { id: 'tempo', label: 'Tempo (keeps pitch)', group: 'Time and pitch', params: [{ key: 'tempo', label: 'Tempo', type: 'range', min: 0.5, max: 2, step: 0.01, value: 1.25, unit: 'x', scale: 'log' }], process: (buffer, values, helpers) => stretch(buffer, values.tempo, helpers) },
    { id: 'pitch', label: 'Pitch shift (keeps length)', group: 'Time and pitch', params: [{ key: 'semitones', label: 'Shift', type: 'range', min: -12, max: 12, step: 0.5, value: 2, unit: 'semitones' }], process: async (buffer, values, helpers) => {
      const ratio = Math.pow(2, values.semitones / 12);
      const stretched = await stretch(buffer, 1 / ratio, helpers);
      return resampleBySpeed(stretched, ratio);
    } },
    { id: 'lowpass', label: 'Low-pass filter', group: 'Tone', params: filterParams(4000, { label: 'Resonance (Q)', value: 0.7 }), process: filterEffect('lowpass') },
    { id: 'highpass', label: 'High-pass filter', group: 'Tone', params: filterParams(120, { label: 'Resonance (Q)', value: 0.7 }), process: filterEffect('highpass') },
    { id: 'bandpass', label: 'Band-pass filter', group: 'Tone', params: filterParams(1000, { label: 'Width (Q)', value: 1.2 }), process: filterEffect('bandpass') },
    { id: 'notch', label: 'Notch filter', group: 'Tone', params: filterParams(1000, { label: 'Width (Q)', value: 8 }), process: filterEffect('notch') },
    { id: 'eq', label: 'Bass / mid / treble', group: 'Tone', params: [
      { key: 'bass', label: 'Bass', type: 'range', min: -18, max: 18, step: 0.5, value: 3, unit: 'dB' },
      { key: 'mid', label: 'Mid', type: 'range', min: -18, max: 18, step: 0.5, value: 0, unit: 'dB' },
      { key: 'treble', label: 'Treble', type: 'range', min: -18, max: 18, step: 0.5, value: 3, unit: 'dB' }
    ], process: equalize },
    { id: 'echo', label: 'Echo / delay', group: 'Space', params: [
      { key: 'delay', label: 'Delay', type: 'range', min: 20, max: 1500, step: 10, value: 350, unit: 'ms' },
      { key: 'feedback', label: 'Repeats', type: 'range', min: 0, max: 90, step: 1, value: 40, unit: '%' },
      { key: 'mix', label: 'Echo level', type: 'range', min: 0, max: 100, step: 1, value: 50, unit: '%' },
      { key: 'tail', label: 'Extend the clip so the echoes can fade out', type: 'checkbox', value: true }
    ], process: echo },
    { id: 'reverb', label: 'Reverb', group: 'Space', params: [
      { key: 'size', label: 'Room size (decay time)', type: 'range', min: 0.2, max: 8, step: 0.1, value: 2, unit: 's' },
      { key: 'damping', label: 'Damping', type: 'range', min: 0, max: 100, step: 1, value: 40, unit: '%' },
      { key: 'preDelay', label: 'Pre-delay', type: 'range', min: 0, max: 120, step: 1, value: 15, unit: 'ms' },
      { key: 'mix', label: 'Wet mix', type: 'range', min: 0, max: 100, step: 1, value: 30, unit: '%' },
      { key: 'tail', label: 'Extend the clip so the reverb can fade out', type: 'checkbox', value: true }
    ], process: reverb },
    { id: 'pan', label: 'Pan / balance', group: 'Channels', params: [{ key: 'pan', label: 'Position (left to right)', type: 'range', min: -100, max: 100, step: 1, value: 0, unit: '%' }], process: pan },
    { id: 'channels', label: 'Channel layout', group: 'Channels', params: [{ key: 'mode', label: 'Convert to', type: 'select', value: 'mono', options: [
      { value: 'mono', label: 'Mono (mix both channels)' },
      { value: 'stereo', label: 'Stereo (copy the first channel to both sides)' },
      { value: 'swap', label: 'Swap left and right' },
      { value: 'left', label: 'Left channel on both sides' },
      { value: 'right', label: 'Right channel on both sides' },
      { value: 'vocals', label: 'Remove centre (vocal reduction)' }
    ] }], process: channelsEffect },
    { id: 'resample', label: 'Change sample rate', group: 'Channels', params: [{ key: 'rate', label: 'New sample rate', type: 'select', value: '22050', options: [8000, 11025, 16000, 22050, 32000, 44100, 48000, 96000].map((rate) => ({ value: String(rate), label: rate + ' Hz' })) }], process: resampleTo }
  ];

  const byId = new Map(list.map((effect) => [effect.id, effect]));

  function defaultValues(effect) {
    const values = {};
    for (const param of effect.params) values[param.key] = param.value;
    return values;
  }

  root.effects = { list, byId, defaultValues };
})();
