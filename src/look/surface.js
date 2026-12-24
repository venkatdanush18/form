// Real things are never perfectly even. This adds small changes in shine, colour and surface to any material while it
// is drawn. The model's own files and exports stay as they were. Materials with their own detail maps get less of it.
const NOISE = `
uniform float finely;
varying vec3 vSurfaceAt; varying vec2 vAlongAt;
float grainHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grain(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(grainHash(i), grainHash(i + vec3(1,0,0)), f.x), mix(grainHash(i + vec3(0,1,0)), grainHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(grainHash(i + vec3(0,0,1)), grainHash(i + vec3(1,0,1)), f.x), mix(grainHash(i + vec3(0,1,1)), grainHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

// What FORM's own builder says a part is made of (tools/cad_builder.py writes it into the file). Scans repeat and are heavy, so
// the fine surface is worked out while drawing: lines left by polishing, a few scratches, the ripple in paint and the grain of
// moulded plastic. Rounded edges are where things rub first, so they wear; hollows gather a little dirt.
const MADE = {
  // lines: marks along the part, marks: scratches, ripple and grain: height, wear: how much edges show, bare: what is under the surface
  steel: { lines: 0.5, marks: 0.5, wear: 0.5 }, 'dark-metal': { lines: 0.6, marks: 0.6, wear: 0.9 }, aluminium: { lines: 0.9, marks: 0.4, wear: 0.4 },
  copper: { lines: 0.3, marks: 0.5, wear: 0.5 }, brass: { lines: 0.3, marks: 0.5, wear: 0.5 },
  paint: { ripple: 0.05, marks: 0.25, wear: 0.75, bare: 1 }, ceramic: { ripple: 0.03, wear: 0 }, plastic: { grain: 0.35, marks: 0.3, wear: 0.4 },
  titanium: { lines: 0.7, marks: 0.4, wear: 0.4 }, chrome: { marks: 0.15 }, 'black-chrome': { marks: 0.2 }, gunmetal: { lines: 0.35, marks: 0.5, wear: 0.8 }, anodized: { lines: 0.3, marks: 0.3, wear: 0.6 },
  'carbon-fiber': { weave: 1 }, composite: { grain: 0.25, wear: 0.3 }, marble: { veins: 1 }, crystal: { inside: 1 }, energy: { energy: 1 },
  rubber: { grain: 0.5, wear: 0.4 }, wood: { wear: 0.6 }, leather: { wear: 0.6 },
};

// A plain colour in somebody else's file: FORM cannot know the material, so it only gets worn edges and a very fine grain.
const GUESSED = { metal: { wear: 0.4 }, plain: { grain: 0.12, wear: 0.25 } };

/** What a material needs. Pure, so it can be tested. */
export function surfaceKind(material, living = false) {
  if (!material?.isMeshStandardMaterial || material.isMeshBasicMaterial) return null;
  if (material.userData?.glass) return 'glass';
  if (!living && !material.map && MADE[material.userData?.surface]) return 'made';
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
  metal: { shine: 0.85, uneven: 0.35, bump: 0, size: 1, tone: 0.05 },
  plain: { shine: 0.8, uneven: 0.3, bump: 0, size: 1, tone: 0.06 },
  made: { shine: 1, uneven: 0.3, bump: 0, size: 1, tone: 0.04 },
  glass: { shine: 1, uneven: 0, bump: 0, size: 1, tone: 0 },
};
// A lamp is brighter than anything it shines on, so the film step can put a glow round it. A faint tint stays as it is.
const LAMP = `#include <emissivemap_fragment>
          totalEmissiveRadiance *= 1. + 4. * smoothstep(.4, 1., max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b)));`;
// Light that bends through a crystal shows the room upside down. Reading the picture of the room once in the bent direction
// gives that without drawing the whole scene a second time. Small flat clouds inside keep it from looking empty.
const INSIDE = `#ifdef ENVMAP_TYPE_CUBE_UV
          { vec3 eye = normalize(vViewPosition), facet = normalize(normal + (vec3(grain(vSurfaceAt * 5.), grain(vSurfaceAt * 5. + 7.), grain(vSurfaceAt * 5. + 13.)) - .5) * .5);
            vec3 bent = transformDirectionByInverseViewMatrix(refract(-eye, facet, .6), viewMatrix); float rim = pow(1. - abs(dot(eye, normal)), 2.);
            totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.), rim * .4) * textureCubeUV(envMap, envMapRotation * bent, .08).rgb * envMapIntensity * (.8 + rim) + diffuseColor.rgb * (.10 + .22 * smoothstep(.5, .75, grain(vSurfaceAt * 3.7)));
            diffuseColor.rgb *= .25; }
#endif`;
// Something that gives light is brightest where one looks straight into it, and never quite even.
const ENERGY = `{ float face = abs(dot(normalize(vViewPosition), normal)), stream = grain(vSurfaceAt * 4.) * .6 + grain(vSurfaceAt * 13.) * .4;
            totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(dot(totalEmissiveRadiance, vec3(.4))) + totalEmissiveRadiance, face * face * .24) * (.3 + .65 * stream); }`;
// Glass itself is clear, but its reflections are not: they are as bright as on any other shiny thing.
const CLEAR = (base) => `#include <opaque_fragment>
          { vec3 shine = max(outgoingLight - totalDiffuse, 0.) * min(1., diffuseColor.a / ${number(base)}); float body = diffuseColor.a, all = min(1., body + max(shine.r, max(shine.g, shine.b)));
            gl_FragColor = vec4((totalDiffuse * body + shine) / max(all, .001), all); }`;
/** The fine surface costs the most, so a slow computer leaves it out (see Views.render). One number for all materials. */
export const FINELY = { value: 1 };
const FINE = (tile, { lines = 0, marks = 0, ripple = 0, grain = 0, wear = 0, bare = 0, weave = 0, veins = 0 }) => `#include <normal_fragment_maps>
          if (finely > .5) { vec2 on = vAlongAt * ${number(tile)}; float step1 = max(length(fwidth(on)), 1e-5), h = 0.;
            vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), nx = dFdx(normal), ny = dFdy(normal);
            float patchy = grain(vSurfaceAt * 2.3), size = max(dot(sx, sx) + dot(sy, sy), 1e-9);
            float bend = -(dot(nx, sx) + dot(ny, sy)) / size; // above zero on an outside edge, below zero in a corner
            ${lines ? `float line = grain(vec3(on.x * 1.3, on.y * 85., 2.)) * .6 + grain(vec3(on.x * .7, on.y * 41., 7.)) * .4 - .5, seen = 1. - smoothstep(.006, .03, step1);
            h += line * .0011 * ${number(lines)} * seen; roughnessFactor *= 1. + line * ${number(lines * 0.9)}; diffuseColor.rgb *= 1. + line * ${number(lines * 0.14)};` : ''}
            ${marks ? `vec2 a = mat2(.94, .34, -.34, .94) * on, b = mat2(.8, -.6, .6, .8) * on;
            float mark = (smoothstep(.83, .9, grain(vec3(a.x * 2.1, a.y * 120., 11.))) + smoothstep(.85, .92, grain(vec3(b.x * 2.7, b.y * 140., 17.)))) * smoothstep(.45, .7, patchy) * (1. - smoothstep(.004, .02, step1));
            roughnessFactor += mark * ${number(marks * 0.3)}; diffuseColor.rgb *= 1. + mark * ${number(marks * 0.2)};` : ''}
            ${ripple ? `h += grain(vSurfaceAt * 11.) * ${number(ripple * 0.012)};` : ''}
            ${grain ? `float near = 1. - smoothstep(.25, .9, length(fwidth(vSurfaceAt * 105.))); h += grain(vSurfaceAt * 105.) * ${number(grain * 0.0022)} * near;` : ''}
            ${weave ? `vec2 cell = on * 17., in1 = fract(cell); float over = mod(floor(cell.x) + floor(cell.y), 4.) < 2. ? 1. : 0., cloth = 1. - smoothstep(.12, .5, step1 * 17.);
            float thread = over > .5 ? in1.y : in1.x, strand = abs(sin((over > .5 ? in1.x : in1.y) * 18.85));
            diffuseColor.rgb *= mix(1., (over > .5 ? 3.4 : .6) * (.75 + .25 * strand), cloth); roughnessFactor *= mix(1., over > .5 ? .8 : 1.25, cloth); h += sin(thread * 3.1416) * .0022 * cloth;` : ''}
            ${veins ? `vec3 m = vSurfaceAt * 1.4; m += vec3(grain(m * 1.7), grain(m * 1.9 + 5.), grain(m * 2.3 + 9.)) * 1.6;
            float vein = pow(1. - abs(sin(m.x * 1.7 + m.y * 1.1 + grain(m * 3.) * 2.)), 9.) * .75 + pow(1. - abs(sin(m.y * 3.1 - m.z * 2.3 + grain(m * 5.) * 2.)), 14.) * .35;
            diffuseColor.rgb = mix(diffuseColor.rgb * (.94 + .1 * grain(m)), diffuseColor.rgb * vec3(.30, .31, .34), clamp(vein, 0., 1.) * smoothstep(.2, .7, patchy));` : ''}
            ${lines || ripple || grain || weave ? `vec3 r1 = cross(-sy, normal), r2 = cross(normal, -sx); float det = dot(-sx, r1) * faceDirection;
            normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));` : ''}
            ${wear ? `float worn = smoothstep(9., 26., bend) * smoothstep(.36, .62, grain(vSurfaceAt * 6.3) * .6 + grain(vSurfaceAt * 23.) * .4) * ${number(wear)};
            float dirt = smoothstep(4., 20., -bend) * ${number(wear)};
            ${bare ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .42, .41), worn * .8); metalnessFactor = mix(metalnessFactor, 1., worn * .8); roughnessFactor = mix(roughnessFactor, .4, worn);'
    : 'diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.45 + .02, vec3(1.)), worn);'}
            diffuseColor.rgb *= 1. - dirt * .35; roughnessFactor = min(1., roughnessFactor + dirt * .25);` : ''}
            roughnessFactor = clamp(roughnessFactor, .06, 1.);
          }`;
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
    const made = !this.living && kind !== 'glass' && !material.transparent && (MADE[material.userData.surface] || GUESSED[kind]);
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.finely = FINELY;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurfaceAt; varying vec2 vAlongAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceAt = position * length(modelMatrix[0].xyz); vAlongAt = uv * length(modelMatrix[0].xyz);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${NOISE}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float broad = grain(vSurfaceAt * 3.1) * .65 + grain(vSurfaceAt * 9.7) * .35, fine = grain(vSurfaceAt * 31.);
          roughnessFactor = clamp(roughnessFactor * ${number(shine)} * (1. + (broad * .7 + fine * .3 - .5) * ${number(uneven * 2)}), .06, 1.);
          diffuseColor.rgb *= 1. + (broad - .5) * ${number(tone * 2)};
          ${deep < 1 ? `diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), diffuseColor.rgb, 1.2), 0.) * ${number(deep)};` : ''}`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `${LAMP}\n${made?.inside ? INSIDE : ''}${made?.energy ? ENERGY : ''}`);
      if (kind === 'glass') shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', CLEAR(material.userData.glass));
      if (made) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', FINE(material.userData.tile || 0.25, made));
      else if (bump) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 at = vSurfaceAt * ${number(size)}; float near = 1. - smoothstep(.25, .9, length(fwidth(at))), h = grain(at);
            vec3 slope = vec3(grain(at + vec3(.2,0,0)) - h, grain(at + vec3(0,.2,0)) - h, grain(at + vec3(0,0,.2)) - h) * 5.;
            normal = normalize(normal - (viewMatrix * vec4(slope, 0.)).xyz * ${number(bump)} * near); }`);
    };
    material.customProgramCacheKey = () => `${key}|surface-${kind}${kind === 'glass' ? material.userData.glass : ''}${made ? `${material.userData.surface}${material.userData.tile}` : ''}`;
    material.needsUpdate = true;
  }
}
