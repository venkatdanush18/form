// Writes 3MF, the format Bambu Studio, Orca Slicer, PrusaSlicer and Cura open. Colours use a colour group,
// which Bambu Studio 2.5 and later reads. Each part is its own named object, so colours can also be set by hand.
import { zipSync, strToU8 } from '../../vendor/three/addons/libs/fflate.module.js';
import { hex } from './solid.js';

const escape = (text) => String(text).replace(/[<>&"]/g, (sign) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[sign]).replace(/[\u0000-\u001f]/g, ' ');
const number = (value) => String(Math.round(value * 1e4) / 1e4);

/** parts: [{ name, mesh, colour }] in millimetres with z up. together keeps them as one assembled object. */
export function threeMf({ name, parts, colours, together, note = '' }) {
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02">\n',
    `<metadata name="Title">${escape(name)}</metadata>\n<metadata name="Application">FORM</metadata>\n<metadata name="Description">${escape(note)}</metadata>\n<resources>\n<m:colorgroup id="1">`,
    ...colours.map((colour) => `<m:color color="${hex(colour)}FF"/>`), '</m:colorgroup>\n'];
  parts.forEach(({ name: title, mesh: { points, faces }, colour }, index) => {
    const out = [`<object id="${index + 2}" type="model" name="${escape(title)}" pid="1" pindex="${colour}"><mesh><vertices>`];
    for (let i = 0; i < points.length; i += 3) out.push(`<vertex x="${number(points[i])}" y="${number(points[i + 1])}" z="${number(points[i + 2])}"/>`);
    out.push('</vertices><triangles>');
    for (let i = 0; i < faces.length; i += 3) out.push(`<triangle v1="${faces[i]}" v2="${faces[i + 1]}" v3="${faces[i + 2]}"/>`);
    out.push('</triangles></mesh></object>\n');
    lines.push(out.join(''));
  });
  const whole = parts.length + 2;
  if (together) lines.push(`<object id="${whole}" type="model" name="${escape(name)}"><components>${parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object>\n`);
  lines.push('</resources>\n<build>', ...(together ? [`<item objectid="${whole}"/>`] : parts.map((_, i) => `<item objectid="${i + 2}"/>`)), '</build>\n</model>\n');
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(lines.join('')),
  }, { level: 6 });
}

/** One plain STL for printers and apps that do not read 3MF. It has no colours. */
export function stl(parts) {
  const count = parts.reduce((sum, { mesh }) => sum + mesh.faces.length / 3, 0);
  const view = new DataView(new ArrayBuffer(84 + count * 50));
  view.setUint32(80, count, true);
  let at = 84;
  for (const { mesh: { points, faces } } of parts) for (let i = 0; i < faces.length; i += 3) {
    at += 12; // the normal may stay zero: readers work it out from the corner order
    for (let k = 0; k < 3; k += 1) for (let axis = 0; axis < 3; axis += 1) { view.setFloat32(at, points[faces[i + k] * 3 + axis], true); at += 4; }
    at += 2;
  }
  return new Uint8Array(view.buffer);
}
