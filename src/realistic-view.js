import * as THREE from 'three';
import { HDRLoader } from '../vendor/three/addons/loaders/HDRLoader.js';

// Neutral studio light for real materials. The default FORM look uses teal and orange lights, which tint
// every surface and make detailed models look drawn. This swaps those lights for a photographed studio.
export function createRealisticView(scene, renderer) {
  const tinted = scene.children.filter((item) => item.isLight);
  const plainEnvironment = scene.environment;
  const plainIntensity = scene.environmentIntensity;
  const plainTone = renderer.toneMapping;
  let studio = null;
  let loading = null;
  let active = false;

  const lights = new THREE.Group();
  lights.name = 'Realistic studio lights';
  const key = new THREE.DirectionalLight(0xfffaf2, 2.1);
  key.position.set(-4, 6.5, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 18 });
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xf2f6ff, 1.5);
  rim.position.set(4.5, 4, -5);
  const fill = new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.5); // keeps black rubber and engine parts readable
  lights.add(key, rim, fill);
  lights.visible = false;
  scene.add(lights);

  function apply() {
    for (const light of tinted) light.visible = !active;
    lights.visible = active;
    scene.environment = active && studio ? studio : plainEnvironment;
    scene.environmentIntensity = active && studio ? 1.2 : plainIntensity;
    renderer.toneMapping = active ? THREE.NeutralToneMapping : plainTone;
  }

  return {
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
      const level = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      root.traverse((object) => {
        if (!object.isMesh) return;
        for (const material of [object.material].flat()) {
          for (const value of Object.values(material)) if (value?.isTexture && value.anisotropy < level) { value.anisotropy = level; value.needsUpdate = true; }
        }
      });
    },
  };
}
