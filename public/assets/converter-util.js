(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});
  const scripts = new Map();

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    const units = ['KB', 'MB', 'GB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return value.toFixed(value >= 100 ? 0 : 1) + ' ' + units[unit];
  }

  function extension(name) {
    const dot = name.lastIndexOf('.');
    return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
  }

  function baseName(name) {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(0, dot) : name;
  }

  function loadScript(source) {
    if (!scripts.has(source)) {
      scripts.set(
        source,
        new Promise((resolve, reject) => {
          const tag = document.createElement('script');
          tag.src = source;
          tag.onload = resolve;
          tag.onerror = () => {
            scripts.delete(source);
            reject(new Error('Could not load a required part of the converter.'));
          };
          document.head.append(tag);
        })
      );
    }
    return scripts.get(source);
  }

  function cancelledError() {
    const error = new Error('Conversion cancelled.');
    error.name = 'CancelledError';
    return error;
  }

  function isCancelled(error) {
    return Boolean(error) && error.name === 'CancelledError';
  }

  function pause() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  RC.util = { formatBytes, extension, baseName, loadScript, cancelledError, isCancelled, pause };
})();
