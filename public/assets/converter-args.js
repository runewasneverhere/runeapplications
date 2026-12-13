(function () {
  const RC = (window.RuneConverter = window.RuneConverter || {});

  const h264Crf = { high: 20, balanced: 24, small: 29 };
  const vp8Crf = { high: 8, balanced: 12, small: 20 };
  const mpegQuality = { high: 3, balanced: 5, small: 9 };
  const theoraQuality = { high: 8, balanced: 6, small: 4 };

  function scaleFilter(height) {
    if (!height) return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
    return "scale=-2:'min(trunc(ih/2)*2," + height + ")'";
  }

  function h264Options(options) {
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(h264Crf[options.quality]), '-pix_fmt', 'yuv420p'];
  }

  function aacOptions(options) {
    return ['-c:a', 'aac', '-b:a', options.audioBitrate + 'k'];
  }

  function videoCodecs(targetId, options) {
    const bitrate = options.audioBitrate + 'k';
    const level = mpegQuality[options.quality];
    switch (targetId) {
      case 'mp4':
        return [...h264Options(options), ...aacOptions(options), '-movflags', '+faststart'];
      case 'm4v':
        return [...h264Options(options), ...aacOptions(options), '-f', 'mp4'];
      case 'mov':
        return [...h264Options(options), ...aacOptions(options), '-f', 'mov'];
      case 'mkv':
        return [...h264Options(options), ...aacOptions(options), '-f', 'matroska'];
      case 'ts':
        return [...h264Options(options), ...aacOptions(options), '-f', 'mpegts'];
      case '3gp':
        return [...h264Options(options), ...aacOptions(options), '-f', '3gp'];
      case 'webm':
        return [
          '-c:v', 'libvpx', '-crf', String(vp8Crf[options.quality]), '-b:v', '4M', '-deadline', 'good', '-cpu-used', '5', '-pix_fmt', 'yuv420p',
          '-c:a', 'libvorbis', '-b:a', bitrate
        ];
      case 'avi':
        return ['-c:v', 'mpeg4', '-q:v', String(level), '-vtag', 'xvid', '-c:a', 'libmp3lame', '-b:a', bitrate];
      case 'flv':
        return ['-c:v', 'flv', '-q:v', String(level), '-c:a', 'libmp3lame', '-b:a', bitrate, '-ar', '44100'];
      case 'wmv':
        return ['-c:v', 'wmv2', '-q:v', String(level), '-c:a', 'wmav2', '-b:a', bitrate];
      case 'mpg':
        return ['-c:v', 'mpeg2video', '-q:v', String(level), '-c:a', 'mp2', '-b:a', bitrate, '-ar', '44100'];
      case 'ogv':
        return ['-c:v', 'libtheora', '-q:v', String(theoraQuality[options.quality]), '-c:a', 'libvorbis', '-b:a', bitrate];
      default:
        throw new Error('This video format cannot be created.');
    }
  }

  function videoArguments(target, options) {
    return {
      args: ['-map', '0:v:0?', '-map', '0:a:0?', '-vf', scaleFilter(options.height), ...videoCodecs(target.id, options)],
      outputName: 'output.' + target.ext
    };
  }

  function gifArguments(options) {
    const size = options.gifHeight ? "scale=-1:'min(" + options.gifHeight + ",ih)':flags=lanczos" : 'scale=iw:ih:flags=lanczos';
    const filter = 'fps=' + options.gifFps + ',' + size + ',split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse';
    return { args: ['-an', '-vf', filter, '-loop', '0'], outputName: 'output.gif' };
  }

  function audioCodecs(targetId, bitrate) {
    switch (targetId) {
      case 'mp3':
        return ['-c:a', 'libmp3lame', '-b:a', bitrate];
      case 'wav':
        return ['-c:a', 'pcm_s16le'];
      case 'ogg':
        return ['-c:a', 'libvorbis', '-b:a', bitrate];
      case 'opus':
        return ['-c:a', 'opus', '-strict', '-2', '-b:a', bitrate, '-ar', '48000'];
      case 'flac':
        return ['-c:a', 'flac'];
      case 'aac':
      case 'm4a':
        return ['-c:a', 'aac', '-b:a', bitrate];
      case 'wma':
        return ['-c:a', 'wmav2', '-b:a', bitrate];
      case 'aiff':
      case 'au':
        return ['-c:a', 'pcm_s16be'];
      case 'ac3':
        return ['-c:a', 'ac3', '-b:a', bitrate];
      case 'mp2':
        return ['-c:a', 'mp2', '-b:a', bitrate, '-ar', '44100'];
      case 'mka':
        return ['-c:a', 'libvorbis', '-b:a', bitrate];
      case 'caf':
        return ['-c:a', 'pcm_s16le'];
      default:
        throw new Error('This audio format cannot be created.');
    }
  }

  function audioArguments(target, options) {
    return {
      args: ['-vn', ...audioCodecs(target.id, options.audioBitrate + 'k')],
      outputName: 'output.' + target.ext
    };
  }

  RC.args = { video: videoArguments, gif: gifArguments, audio: audioArguments };
})();
