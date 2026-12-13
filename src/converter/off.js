function cleanLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim())
    .filter((line) => line.length > 0);
}

export function parseOff(text) {
  const lines = cleanLines(text);
  const firstLine = (lines.shift() || '').split(/\s+/);
  if (!/OFF$/.test(firstLine[0])) throw new Error('This file does not start with an OFF header.');
  const counts = firstLine.length > 1 ? firstLine.slice(1) : (lines.shift() || '').split(/\s+/);
  const vertexCount = Number(counts[0]);
  const faceCount = Number(counts[1]);
  if (!Number.isInteger(vertexCount) || !Number.isInteger(faceCount) || lines.length < vertexCount + faceCount) {
    throw new Error('The OFF file is damaged or incomplete.');
  }
  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    const [x, y, z] = lines[i].split(/\s+/).map(Number);
    positions.set([x, y, z], i * 3);
  }
  const triangles = [];
  for (let f = 0; f < faceCount; f++) {
    const values = lines[vertexCount + f].split(/\s+/).map(Number);
    const corners = values.slice(1, 1 + values[0]);
    for (let k = 1; k + 1 < corners.length; k++) triangles.push(corners[0], corners[k], corners[k + 1]);
  }
  if (triangles.some((index) => !(index >= 0 && index < vertexCount))) {
    throw new Error('The OFF file refers to vertices that do not exist.');
  }
  return { positions, indices: Uint32Array.from(triangles) };
}
