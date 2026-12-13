import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { PLYExporter } from 'three/examples/jsm/exporters/PLYExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildScene } from './flatten.js';
import { write3mf, writeAmf, writeDae, writeOff } from './xmlWriters.js';

const encoder = new TextEncoder();

function toBytes(output) {
  if (typeof output === 'string') return encoder.encode(output);
  if (output instanceof ArrayBuffer) return new Uint8Array(output);
  return new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
}

async function exportGltf(parts, binary) {
  const result = await new GLTFExporter().parseAsync(buildScene(parts), { binary });
  return toBytes(binary ? result : JSON.stringify(result));
}

const writers = {
  'stl-binary': (parts) => toBytes(new STLExporter().parse(buildScene(parts), { binary: true })),
  'stl-ascii': (parts) => toBytes(new STLExporter().parse(buildScene(parts), { binary: false })),
  obj: (parts) => toBytes(new OBJExporter().parse(buildScene(parts))),
  'ply-binary': (parts) => toBytes(new PLYExporter().parse(buildScene(parts), undefined, { binary: true, littleEndian: true })),
  'ply-ascii': (parts) => toBytes(new PLYExporter().parse(buildScene(parts), undefined, { binary: false })),
  glb: (parts) => exportGltf(parts, true),
  gltf: (parts) => exportGltf(parts, false),
  '3mf': write3mf,
  dae: writeDae,
  amf: writeAmf,
  off: writeOff
};

export const writableFormats = Object.keys(writers);

export async function writeModel(parts, targetId) {
  const writer = writers[targetId];
  if (!writer) throw new Error('This 3D format cannot be written.');
  return writer(parts);
}
