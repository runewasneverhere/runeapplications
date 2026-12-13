import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';

function weldVertices(positions) {
  const lookup = new Map();
  const welded = [];
  const indices = new Uint32Array(positions.length / 3);
  for (let i = 0; i < indices.length; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const key = x + ',' + y + ',' + z;
    let slot = lookup.get(key);
    if (slot === undefined) {
      slot = welded.length / 3;
      lookup.set(key, slot);
      welded.push(x, y, z);
    }
    indices[i] = slot;
  }
  return { positions: Float32Array.from(welded), indices };
}

function dropDegenerateTriangles(indices) {
  const kept = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    if (a !== b && b !== c && a !== c) kept.push(a, b, c);
  }
  return Uint32Array.from(kept);
}

function bakeWorldPositions(attribute, matrix) {
  const point = new Vector3();
  const positions = new Float32Array(attribute.count * 3);
  for (let i = 0; i < attribute.count; i++) {
    point.fromBufferAttribute(attribute, i).applyMatrix4(matrix);
    positions[i * 3] = point.x;
    positions[i * 3 + 1] = point.y;
    positions[i * 3 + 2] = point.z;
  }
  return positions;
}

function flipWinding(indices) {
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const swap = indices[i + 1];
    indices[i + 1] = indices[i + 2];
    indices[i + 2] = swap;
  }
}

export function collectParts(root) {
  root.updateWorldMatrix(true, true);
  const parts = [];
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    const attribute = node.geometry.getAttribute('position');
    if (!attribute || attribute.count === 0) return;
    const baked = bakeWorldPositions(attribute, node.matrixWorld);
    if (baked.some((value) => !Number.isFinite(value))) throw new Error('The 3D data in this file is invalid.');
    const source = node.geometry.index;
    const part = source ? { positions: baked, indices: Uint32Array.from(source.array) } : weldVertices(baked);
    if (node.matrixWorld.determinant() < 0) flipWinding(part.indices);
    part.indices = dropDegenerateTriangles(part.indices);
    if (part.indices.length > 0) parts.push({ name: node.name || 'part' + (parts.length + 1), ...part });
  });
  return parts;
}

export function buildScene(parts) {
  const group = new Group();
  const material = new MeshStandardMaterial({ color: 0xcccccc, name: 'default' });
  parts.forEach((part) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(part.positions, 3));
    geometry.setIndex(new BufferAttribute(part.indices, 1));
    const mesh = new Mesh(geometry, material);
    mesh.name = part.name;
    group.add(mesh);
  });
  return group;
}
