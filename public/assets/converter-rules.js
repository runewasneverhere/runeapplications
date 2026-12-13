(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});

  function isAllowedCategoryChange(format, target) {
    if (format.category === target.category) return true;
    if (format.category === 'video') return target.category === 'audio' || target.category === 'image';
    if (format.id === 'gif') return target.category === 'video';
    return false;
  }

  function categoryProblem(format, target) {
    const names = RC.formats.categorySentences;
    return (
      'This is ' + names[format.category] + ' file (' + format.label + '), so it cannot be converted to ' + target.label +
      ', which is ' + names[target.category] + ' format. It can only become ' + RC.formats.categoryTargets[format.category] + '.'
    );
  }

  function check(info, target) {
    const problems = [];
    if (info.emptyFile) {
      problems.push('This file is empty, so there is nothing to convert.');
    } else if (!info.format) {
      let message = 'The type of this file could not be recognised, so it cannot be reliably converted to ' + target.label + '.';
      if (info.extensionFormat) {
        message += ' Its name says .' + info.extension + ' (' + info.extensionFormat.label + '), but the contents do not match that format.';
      }
      problems.push(message);
    } else if (info.format.category === 'unsupported') {
      problems.push(info.format.reason + ' It cannot be converted to ' + target.label + '.');
    } else if (!isAllowedCategoryChange(info.format, target)) {
      problems.push(categoryProblem(info.format, target));
    }
    if (info.mismatch) problems.push(info.mismatchText + ' Converting it may fail or give a broken result.');
    return { ok: problems.length === 0, problems };
  }

  RC.rules = { check };
})();
