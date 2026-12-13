import { copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'public', 'assets', 'vendor');
const PART_SIZE = 10 * 1024 * 1024;

const ffmpegDir = join(vendor, 'ffmpeg');
rmSync(ffmpegDir, { recursive: true, force: true });
mkdirSync(ffmpegDir, { recursive: true });

const ffmpegUmd = join(root, 'node_modules', '@ffmpeg', 'ffmpeg', 'dist', 'umd');
for (const name of ['ffmpeg.js', '814.ffmpeg.js']) {
  copyFileSync(join(ffmpegUmd, name), join(ffmpegDir, name));
}

const coreUmd = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'umd');
copyFileSync(join(coreUmd, 'ffmpeg-core.js'), join(ffmpegDir, 'ffmpeg-core.js'));

const wasm = readFileSync(join(coreUmd, 'ffmpeg-core.wasm'));
const parts = [];
for (let offset = 0, index = 0; offset < wasm.length; offset += PART_SIZE, index++) {
  const name = `core-${index}.bin`;
  writeFileSync(join(ffmpegDir, name), wasm.subarray(offset, offset + PART_SIZE));
  parts.push(name);
}
writeFileSync(join(ffmpegDir, 'core.json'), JSON.stringify({ size: wasm.length, parts }));

copyFileSync(join(root, 'node_modules', 'lamejs', 'lame.min.js'), join(vendor, 'lame.min.js'));
copyFileSync(join(root, 'node_modules', 'qrcode-generator', 'dist', 'qrcode.js'), join(vendor, 'qrcode.js'));

console.log(readdirSync(ffmpegDir).join('\n'));
