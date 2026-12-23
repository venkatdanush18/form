// What light does to a material: lamps glow, glass is clear and shines, and a colour stays the colour it is. It reads
// only what the model's file says about each material, so it works for any object.
import * as THREE from 'three';

const CHOSEN = 0x0c4c4c;
const resting = new WeakMap(); // the glow each material has when nobody has chosen its part
const pen = typeof document === 'undefined' ? null : Object.assign(document.createElement('canvas'), { width: 32, height: 32 }).getContext('2d', { willReadFrequently: true });
const materialsOf = (mesh) => [mesh.material].flat().filter(Boolean);

/** The dots of a small copy of a picture, or null when a browser cannot draw it. */
function dots(texture) {
  try {
    if (!pen || !texture?.image) return null;
    pen.clearRect(0, 0, 32, 32);
    pen.drawImage(texture.image, 0, 0, 32, 32);
    return pen.getImageData(0, 0, 32, 32).data;
  } catch { return null; }
}

/** How much of a picture gives light, from 0 to 1. Pure, so it can be tested. */
export function litShare(data) {
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) if (Math.max(data[i], data[i + 1], data[i + 2]) > 70) lit += 1;
  return lit / (data.length / 4);
}

/** Does no place in this picture let light through? */
export function solid(data) {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 245) return false;
  return true;
}

/** How see-through clear glass is drawn. A second drawing of the whole scene behind each glass would be too slow for a
 *  small laptop, so glass is a thin clear layer that keeps its reflections. */
export function clearGlass({ r, g, b }, transmission) {
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Black, fully clear glass is a common mistake in files: nothing could be seen through it.
  if (light < 0.02) return { colour: [0.9, 0.95, 1], opacity: 0.1 };
  return { colour: [r, g, b], opacity: 0.1 + 0.5 * (1 - light) * transmission + 0.6 * (1 - transmission) };
}

/** Prepare the materials of a model that was just opened. */
export function prepare(root) {
  const seen = new Set();
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.formHelper) return;
    for (const material of materialsOf(mesh)) {
      if (seen.has(material) || !material.isMeshStandardMaterial) continue;
      seen.add(material);
      // Older versions of FORM saved the light of a chosen part into the model.
      if (material.emissive.getHex() === CHOSEN && !material.emissiveMap) material.emissive.setHex(0);
      if (material.transmission > 0.05) {
        const { colour, opacity } = clearGlass(material.color, material.transmission);
        material.color.setRGB(...colour);
        Object.assign(material, { transmission: 0, transparent: true, depthWrite: false, opacity, metalness: 0 });
      } else if (material.transparent && material.opacity > 0.98 && material.map) {
        // Some files call every material see-through. Then the far side is drawn over the near side.
        const data = dots(material.map);
        if (data && solid(data)) Object.assign(material, { transparent: false, depthWrite: true });
      }
      if (material.transparent && material.opacity < 0.9 && material.metalness < 0.5) material.userData.glass = material.opacity;
      if (material.emissiveMap && material.emissive.getHex()) {
        // Light over the whole picture is not a lamp. It is a model without shading, which would look flat.
        const data = dots(material.emissiveMap);
        if (data && litShare(data) > 0.6) material.emissiveIntensity = Math.min(material.emissiveIntensity, 0.12);
      }
      material.needsUpdate = true;
    }
  });
}

/** Show which part a person chose. Every other part keeps its own glow. */
export function tint(mesh, chosen) {
  for (const material of materialsOf(mesh)) {
    if (!material.emissive) continue;
    if (!resting.has(material)) resting.set(material, { colour: material.emissive.getHex(), strength: material.emissiveIntensity });
    const own = resting.get(material), lamp = own.colour && own.strength > 0;
    if (chosen && !lamp) { material.emissive.setHex(CHOSEN); material.emissiveIntensity = 0.28; }
    else { material.emissive.setHex(own.colour); material.emissiveIntensity = own.strength; }
  }
}
