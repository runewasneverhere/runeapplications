import { readModel, readableFormats } from './readers.js';
import { writeModel, writableFormats } from './writers.js';
import { collectParts } from './flatten.js';

async function loadParts(buffer, formatId) {
  const root = await readModel(buffer, formatId);
  const parts = collectParts(root);
  if (parts.length === 0) throw new Error('No 3D surfaces were found in this file.');
  return parts;
}

async function convert(buffer, sourceId, targetId) {
  const parts = await loadParts(buffer, sourceId);
  return writeModel(parts, targetId);
}

export { convert, loadParts, readableFormats, writableFormats };
