// Real things are never perfectly even. This adds small changes in shine, colour and surface to any material while it
// is drawn. The model's own files and exports stay as they were. Materials with their own detail maps get less of it.
const NOISE = `
varying vec3 vSurfaceAt;
float grainHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grain(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(grainHash(i), grainHash(i + vec3(1,0,0)), f.x), mix(grainHash(i + vec3(0,1,0)), grainHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(grainHash(i + vec3(0,0,1)), grainHash(i + vec3(1,0,1)), f.x), mix(grainHash(i + vec3(0,1,1)), grainHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

/** What a material needs. Pure, so it can be tested. */
export function surfaceKind(material, living = false) {
  if (!material?.isMeshStandardMaterial || material.isMeshBasicMaterial) return null;
  if (material.userData?.glass) return 'glass';
  if (material.roughnessMap && material.normalMap) return 'detailed'; // already has its own detail
  if (living) return 'living';
  if (material.map) return 'pictured';
  return material.metalness > 0.5 ? 'metal' : 'plain';
}

const RECIPES = {
  // shine: how much of the roughness is kept, uneven: how much it varies, bumps: height and size, tone: colour change,
  // deep: living tissue is a little darker and richer. Everything else keeps the colour its file gives.
  detailed: { shine: 1, uneven: 0.18, bump: 0, size: 1, tone: 0.05 },
  living: { shine: 0.62, uneven: 0.5, bump: 0.16, size: 16, tone: 0.2, deep: 0.88 },
  pictured: { shine: 0.95, uneven: 0.4, bump: 0.03, size: 30, tone: 0.06 },
  metal: { shine: 0.85, uneven: 0.45, bump: 0.025, size: 34, tone: 0.06 },
  plain: { shine: 0.8, uneven: 0.35, bump: 0.02, size: 40, tone: 0.07 },
  glass: { shine: 1, uneven: 0, bump: 0, size: 1, tone: 0 },
};
// A lamp is brighter than anything it shines on, so the film step can put a glow round it. A faint tint stays as it is.
const LAMP = `#include <emissivemap_fragment>
          totalEmissiveRadiance *= 1. + 8. * smoothstep(.4, 1., max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)));`;
// Glass itself is clear, but its reflections are not: they are as bright as on any other shiny thing.
const CLEAR = (base) => `#include <opaque_fragment>
          { vec3 shine = max(outgoingLight - totalDiffuse, 0.) * min(1., diffuseColor.a / ${number(base)}); float body = diffuseColor.a, all = min(1., body + max(shine.r, max(shine.g, shine.b)));
            gl_FragColor = vec4((totalDiffuse * body + shine) / max(all, .001), all); }`;
const number = (value) => value.toFixed(4);

export class Surfaces {
  constructor(root) { this.root = root; this.done = new WeakSet(); this.living = false; this.count = 0; }

  /** Copies of a material are made while teaching, so new ones are looked for all the time. */
  tick() { if (!((this.count += 1) % 6)) this.all(); }

  all(root = this.root) {
    root.traverseVisible((mesh) => {
      if (!mesh.isMesh || mesh.userData.formHelper || mesh.userData.isHologramShell) return;
      if (Array.isArray(mesh.material)) mesh.material.forEach((item) => this.dress(item)); else this.dress(mesh.material);
    });
  }

  dress(material) {
    if (this.done.has(material)) return;
    this.done.add(material);
    const kind = surfaceKind(material, this.living);
    if (!kind) return;
    const { shine, uneven, bump, size, tone, deep = 1 } = RECIPES[kind], before = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurfaceAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceAt = position * length(modelMatrix[0].xyz);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${NOISE}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float broad = grain(vSurfaceAt * 3.1) * .65 + grain(vSurfaceAt * 9.7) * .35, fine = grain(vSurfaceAt * 31.);
          roughnessFactor = clamp(roughnessFactor * ${number(shine)} * (1. + (broad * .7 + fine * .3 - .5) * ${number(uneven * 2)}), .06, 1.);
          diffuseColor.rgb *= 1. + (broad - .5) * ${number(tone * 2)};
          ${deep < 1 ? `diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), diffuseColor.rgb, 1.2), 0.) * ${number(deep)};` : ''}`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', LAMP);
      if (kind === 'glass') shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', CLEAR(material.userData.glass));
      if (bump) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 at = vSurfaceAt * ${number(size)}; float near = 1. - smoothstep(.25, .9, length(fwidth(at))), h = grain(at);
            vec3 slope = vec3(grain(at + vec3(.2,0,0)) - h, grain(at + vec3(0,.2,0)) - h, grain(at + vec3(0,0,.2)) - h) * 5.;
            normal = normalize(normal - (viewMatrix * vec4(slope, 0.)).xyz * ${number(bump)} * near); }`);
    };
    material.customProgramCacheKey = () => `${key}|surface-${kind}${kind === 'glass' ? material.userData.glass : ''}`;
    material.needsUpdate = true;
  }
}
