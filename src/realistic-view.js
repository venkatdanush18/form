import * as THREE from 'three';
import { HDRLoader } from '../vendor/three/addons/loaders/HDRLoader.js';

// Daylight for real materials: a warm sun, blue light from behind, and a photographed studio to reflect. The default FORM look uses teal and orange lights, which tint
// every surface and make detailed models look drawn. This swaps those lights for a photographed studio.
export function createRealisticView(scene, renderer) {
  const tinted = scene.children.filter((item) => item.isLight);
  const plainEnvironment = scene.environment;
  const plainIntensity = scene.environmentIntensity;
  const plainTone = renderer.toneMapping;
  let studio = null;
  let loading = null;
  let active = false;
  let lit = 1; // lower while the lights of the room are down
  let chosen = null; // the light a person chose (src/look/light.js), or null for the light of the place
  let place = null; // a photographed place around the object lights it instead of the studio

  const lights = new THREE.Group();
  lights.name = 'Realistic studio lights';
  const key = new THREE.DirectionalLight(0xffe6c4, 2.7);
  key.position.set(-5.6, 5.6, 4.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 18 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 7;
  const rim = new THREE.DirectionalLight(0xb9d4ff, 1.5);
  rim.position.set(3.2, 2.6, -6.5);
  const fill = new THREE.HemisphereLight(0xdcebff, 0xcfd8e6, 0.2); // keeps black rubber and engine parts readable
  lights.add(key, rim, fill);
  lights.visible = false;
  scene.add(lights);

  const strength = { key: key.intensity, rim: rim.intensity, fill: fill.intensity };
  let level = 1; // lower for pale objects, so white marble keeps its detail
  const canvas = Object.assign(document.createElement('canvas'), { width: 8, height: 8 });
  const pen = canvas.getContext('2d', { willReadFrequently: true });

  /** How light a material is, from 0 to 1, with its texture taken into account. */
  function paleness(material, known) {
    if (known.has(material)) return known.get(material);
    const tint = material.color || new THREE.Color(1, 1, 1);
    let value = 0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b;
    try {
      if (material.map?.image) {
        pen.clearRect(0, 0, 8, 8);
        pen.drawImage(material.map.image, 0, 0, 8, 8);
        const data = pen.getImageData(0, 0, 8, 8).data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += 0.2126 * (data[i] / 255) ** 2.2 + 0.7152 * (data[i + 1] / 255) ** 2.2 + 0.0722 * (data[i + 2] / 255) ** 2.2;
        value *= sum / 64;
      }
    } catch { value *= 0.4; } // a compressed texture cannot be drawn on a canvas
    known.set(material, value);
    return value;
  }

  function apply() {
    const own = chosen?.key ? chosen : null;
    key.intensity = (own ? own.key[1] : place ? place.about.sun[1] : strength.key) * level * (0.42 + 0.58 * lit);
    key.color.setHex(own ? own.key[0] : place ? place.about.sun[0] : 0xffe6c4);
    key.position.fromArray(own ? own.key[2] : [-5.6, 5.6, 4.4]);
    rim.intensity = (own ? own.rim[1] : strength.rim) * level * (0.8 + 0.2 * lit);
    rim.color.setHex(own ? own.rim[0] : 0xb9d4ff);
    rim.position.fromArray(own ? own.rim[2] : [3.2, 2.6, -6.5]);
    fill.intensity = (own ? own.fill : strength.fill) * level * lit;
    for (const light of tinted) light.visible = !active;
    lights.visible = active;
    const around = (own?.studio && studio) || place?.around || studio;
    scene.environment = active && around ? around : plainEnvironment;
    scene.environmentIntensity = active && around ? (own ? own.around : place ? place.about.light : 0.62) * level * (0.1 + 0.9 * lit) : plainIntensity;
    renderer.toneMapping = active ? THREE.NeutralToneMapping : plainTone;
  }

  return {
    /** The place that lights the object, or null for the studio. */
    setPlace(next) { if (next !== place) { place = next; apply(); } },
    /** The light a person chose. */
    setChosen(next) { if (next !== chosen) { chosen = next; apply(); } },
    /** How much of the room's light is on, from 0 to 1. */
    setLit(next) { if (next !== lit) { lit = next; apply(); } },
    set(enabled) {
      if (enabled === active) return;
      active = enabled;
      apply();
      if (active && !loading) {
        loading = new HDRLoader().loadAsync('/vendor/environments/studio_small_09_1k.hdr').then((texture) => {
          texture.mapping = THREE.EquirectangularReflectionMapping;
          studio = texture;
          apply();
        }).catch(() => { loading = null; }); // offline or missing file: the plain studio still works
      }
    },
    // Textures seen at a low angle blur without anisotropic filtering.
    sharpen(root) {
      const sharpness = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      root.traverse((object) => {
        if (!object.isMesh) return;
        for (const material of [object.material].flat()) {
          for (const value of Object.values(material)) if (value?.isTexture && value.anisotropy < sharpness) { value.anisotropy = sharpness; value.needsUpdate = true; }
        }
      });
      const known = new Map(), box = new THREE.Box3(), size = new THREE.Vector3();
      let total = 0, light = 0;
      root.traverse((object) => {
        if (!object.isMesh) return;
        const area = box.setFromObject(object).getSize(size).lengthSq();
        total += area;
        light += area * paleness([object.material].flat()[0], known);
      });
      level = 1 - 0.32 * THREE.MathUtils.clamp(((total ? light / total : 0) - 0.25) / 0.5, 0, 1);
      apply();
    },
  };
}
