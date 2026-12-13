(function () {
  const form = document.getElementById('qr-form');
  const input = document.getElementById('qr-input');
  const level = document.getElementById('qr-level');
  const size = document.getElementById('qr-size');
  const message = document.getElementById('qr-message');
  const result = document.getElementById('qr-result');
  const canvas = document.getElementById('qr-canvas');
  const copy = document.getElementById('qr-copy');
  const save = document.getElementById('qr-save');
  const status = document.getElementById('qr-status');

  const QUIET_ZONE = 4;

  qrcode.stringToBytes = (text) => Array.from(new TextEncoder().encode(text));

  function showError(text) {
    message.textContent = text;
    message.classList.remove('hidden');
    result.classList.add('hidden');
  }

  function draw(text) {
    const code = qrcode(0, level.value);
    code.addData(text);
    code.make();
    const modules = code.getModuleCount();
    const total = modules + QUIET_ZONE * 2;
    const cell = Math.max(1, Math.floor(Number(size.value) / total));
    canvas.width = total * cell;
    canvas.height = total * cell;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000000';
    for (let row = 0; row < modules; row++) {
      for (let column = 0; column < modules; column++) {
        if (code.isDark(row, column)) context.fillRect((column + QUIET_ZONE) * cell, (row + QUIET_ZONE) * cell, cell, cell);
      }
    }
  }

  function toBlob() {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image.'))), 'image/png');
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    status.textContent = '';
    if (!text) {
      showError('Type or paste a URL first.');
      return;
    }
    try {
      draw(text);
    } catch (error) {
      showError('That text is too long to fit in a QR code. Try a shorter link or a lower error correction level.');
      return;
    }
    message.classList.add('hidden');
    result.classList.remove('hidden');
  });

  copy.addEventListener('click', async () => {
    if (!navigator.clipboard || !window.ClipboardItem) {
      status.textContent = 'Your browser does not allow copying images here. Use Save image instead.';
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob() })]);
      status.textContent = 'Image copied to your clipboard.';
    } catch (error) {
      status.textContent = 'Copying was blocked by your browser. Use Save image instead.';
    }
  });

  save.addEventListener('click', async () => {
    try {
      const url = URL.createObjectURL(await toBlob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'qrcode.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'Image saved.';
    } catch (error) {
      status.textContent = 'Could not save the image.';
    }
  });
})();
