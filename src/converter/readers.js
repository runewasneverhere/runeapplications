import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { parseOff } from './off.js';

const decoder = new TextDecoder();

function wrapGeometry(geometry) {
  return new Group().add(new Mesh(geometry));
}

function readPly(buffer) {
  const geometry = new PLYLoader().parse(buffer);
  if (!geometry.index) throw new Error('This PLY file only holds points and has no surfaces to convert.');
  return wrapGeometry(geometry);
}

function readGltf(buffer) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(buffer, '', (gltf) => resolve(gltf.scene), reject);
  });
}

function readOff(buffer) {
  const { positions, indices } = parseOff(decoder.decode(buffer));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return wrapGeometry(geometry);
}

const readers = {
  stl: (buffer) => wrapGeometry(new STLLoader().parse(buffer)),
  obj: (buffer) => new OBJLoader().parse(decoder.decode(buffer)),
  ply: readPly,
  glb: readGltf,
  gltf: readGltf,
  '3mf': (buffer) => new ThreeMFLoader().parse(buffer),
  dae: (buffer) => new ColladaLoader().parse(decoder.decode(buffer), '').scene,
  amf: (buffer) => new AMFLoader().parse(buffer),
  fbx: (buffer) => new FBXLoader().parse(buffer, ''),
  '3ds': (buffer) => new TDSLoader().parse(buffer, ''),
  off: readOff
};

export const readableFormats = Object.keys(readers);

export async function readModel(buffer, formatId) {
  const reader = readers[formatId];
  if (!reader) throw new Error('This 3D format cannot be read.');
  return reader(buffer);
}
