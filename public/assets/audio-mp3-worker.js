importScripts('/assets/vendor/lame.min.js');

self.onmessage = (event) => {
  const { channels, sampleRate, kbps } = event.data;
  const encoder = new lamejs.Mp3Encoder(channels.length, sampleRate, kbps);
  const blockSize = 1152 * 8;
  const total = channels[0].length;
  const parts = [];
  let lastReport = 0;
  for (let offset = 0; offset < total; offset += blockSize) {
    const left = channels[0].subarray(offset, offset + blockSize);
    const right = channels.length > 1 ? channels[1].subarray(offset, offset + blockSize) : undefined;
    const chunk = right ? encoder.encodeBuffer(left, right) : encoder.encodeBuffer(left);
    if (chunk.length) parts.push(chunk);
    const fraction = offset / total;
    if (fraction - lastReport > 0.02) {
      lastReport = fraction;
      self.postMessage({ progress: fraction });
    }
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(tail);
  self.postMessage({ done: true, parts });
};
