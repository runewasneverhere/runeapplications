import { zipSync, strToU8 } from 'fflate';

const header = '<?xml version="1.0" encoding="UTF-8"?>\n';

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch]);
}

function number(value) {
  return Number(value.toPrecision(9)).toString();
}

function joinLines(build, count) {
  const lines = new Array(count);
  for (let i = 0; i < count; i++) lines[i] = build(i);
  return lines.join('\n');
}

export function writeOff(parts) {
  const positions = [];
  const faces = [];
  let offset = 0;
  parts.forEach((part) => {
    for (let i = 0; i < part.positions.length; i += 3) {
      positions.push(number(part.positions[i]) + ' ' + number(part.positions[i + 1]) + ' ' + number(part.positions[i + 2]));
    }
    for (let i = 0; i < part.indices.length; i += 3) {
      faces.push('3 ' + (part.indices[i] + offset) + ' ' + (part.indices[i + 1] + offset) + ' ' + (part.indices[i + 2] + offset));
    }
    offset += part.positions.length / 3;
  });
  return strToU8('OFF\n' + positions.length + ' ' + faces.length + ' 0\n' + positions.join('\n') + '\n' + faces.join('\n') + '\n');
}

function threeMfObject(part, id) {
  const vertices = joinLines((i) => {
    const at = i * 3;
    return '<vertex x="' + number(part.positions[at]) + '" y="' + number(part.positions[at + 1]) + '" z="' + number(part.positions[at + 2]) + '"/>';
  }, part.positions.length / 3);
  const triangles = joinLines((i) => {
    const at = i * 3;
    return '<triangle v1="' + part.indices[at] + '" v2="' + part.indices[at + 1] + '" v3="' + part.indices[at + 2] + '"/>';
  }, part.indices.length / 3);
  return '<object id="' + id + '" type="model" name="' + escapeXml(part.name) + '"><mesh><vertices>\n' + vertices + '\n</vertices><triangles>\n' + triangles + '\n</triangles></mesh></object>';
}

export function write3mf(parts) {
  const objects = parts.map((part, i) => threeMfObject(part, i + 1)).join('\n');
  const items = parts.map((part, i) => '<item objectid="' + (i + 1) + '"/>').join('');
  const model =
    header +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>\n' +
    objects +
    '\n</resources><build>' +
    items +
    '</build></model>';
  const contentTypes =
    header +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const relationships =
    header +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(relationships),
    '3D/3dmodel.model': strToU8(model)
  });
}

function floatList(values) {
  const items = new Array(values.length);
  for (let i = 0; i < values.length; i++) items[i] = number(values[i]);
  return items.join(' ');
}

function colladaGeometry(part, index) {
  const id = 'mesh' + index;
  const name = escapeXml(part.name);
  return (
    '<geometry id="' + id + '" name="' + name + '"><mesh>' +
    '<source id="' + id + '-positions"><float_array id="' + id + '-positions-array" count="' + part.positions.length + '">' +
    floatList(part.positions) +
    '</float_array><technique_common><accessor source="#' + id + '-positions-array" count="' + part.positions.length / 3 + '" stride="3">' +
    '<param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>' +
    '<vertices id="' + id + '-vertices"><input semantic="POSITION" source="#' + id + '-positions"/></vertices>' +
    '<triangles count="' + part.indices.length / 3 + '"><input semantic="VERTEX" source="#' + id + '-vertices" offset="0"/><p>' +
    part.indices.join(' ') +
    '</p></triangles></mesh></geometry>'
  );
}

function colladaNode(part, index) {
  return '<node id="node' + index + '" name="' + escapeXml(part.name) + '"><instance_geometry url="#mesh' + index + '"/></node>';
}

export function writeDae(parts) {
  const geometries = parts.map(colladaGeometry).join('');
  const nodes = parts.map(colladaNode).join('');
  return strToU8(
    header +
      '<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">' +
      '<asset><contributor><authoring_tool>Rune Applications</authoring_tool></contributor><unit name="meter" meter="1"/><up_axis>Y_UP</up_axis></asset>' +
      '<library_geometries>' + geometries + '</library_geometries>' +
      '<library_visual_scenes><visual_scene id="scene" name="scene">' + nodes + '</visual_scene></library_visual_scenes>' +
      '<scene><instance_visual_scene url="#scene"/></scene></COLLADA>'
  );
}

function amfObject(part, id) {
  const vertices = joinLines((i) => {
    const at = i * 3;
    return '<vertex><coordinates><x>' + number(part.positions[at]) + '</x><y>' + number(part.positions[at + 1]) + '</y><z>' + number(part.positions[at + 2]) + '</z></coordinates></vertex>';
  }, part.positions.length / 3);
  const triangles = joinLines((i) => {
    const at = i * 3;
    return '<triangle><v1>' + part.indices[at] + '</v1><v2>' + part.indices[at + 1] + '</v2><v3>' + part.indices[at + 2] + '</v3></triangle>';
  }, part.indices.length / 3);
  return '<object id="' + id + '"><metadata type="name">' + escapeXml(part.name) + '</metadata><mesh><vertices>\n' + vertices + '\n</vertices><volume>\n' + triangles + '\n</volume></mesh></object>';
}

export function writeAmf(parts) {
  return strToU8(header + '<amf unit="millimeter" version="1.1">\n' + parts.map((part, i) => amfObject(part, i)).join('\n') + '\n</amf>');
}
