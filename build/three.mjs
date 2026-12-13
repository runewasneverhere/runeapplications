import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const result = await build({
  entryPoints: [join(root, 'src', 'converter', 'index.js')],
  outfile: join(root, 'public', 'assets', 'vendor', 'three-convert.js'),
  bundle: true,
  format: 'iife',
  globalName: 'RuneModel3D',
  minify: true,
  legalComments: 'none',
  target: 'es2020',
  metafile: true
});

const output = Object.values(result.metafile.outputs)[0];
console.log('three-convert.js', Math.round(output.bytes / 1024) + ' KB');
