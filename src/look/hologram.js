// The hologram: every mesh is drawn again in blue light with white edges. Materials are swapped only while
// that pass is drawn, so the model itself never changes, and it works for any object: moving parts, skins,
// hidden parts, see-through parts and cuts all follow the real model.
import * as THREE from 'three';

const VERTEX = `
#include <common>
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec3 vNormalView; varying vec3 vToEye; varying float vHeight; varying vec2 vAt;
void main() {
  vAt = uv;
  #include <beginnormal_vertex>
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
  vNormalView = transformedNormal; vToEye = -mvPosition.xyz;
  vHeight = (modelMatrix * vec4(transformed, 1.)).y;
}`;
const FRAGMENT = `
#include <common>
#include <clipping_planes_pars_fragment>
uniform sampler2D picture; uniform float pictured, strength, lit, time;
varying vec3 vNormalView; varying vec3 vToEye; varying float vHeight; varying vec2 vAt;
void main() {
  #include <clipping_planes_fragment>
  // Some models carry no surface directions, so the shape itself gives one.
  vec3 n = dot(vNormalView, vNormalView) > .0001 ? normalize(vNormalView) : normalize(cross(dFdx(vToEye), dFdy(vToEye)));
  float edge = smoothstep(.25, .92, 1. - abs(dot(n, normalize(vToEye))));
  float light = .5 + .5 * dot(n, normalize(vec3(-.5, .6, .6)));
  float up = smoothstep(.8, .98, (vec4(n, 0.) * viewMatrix).y);
  float detail = pictured > .5 ? smoothstep(.35, .85, dot(texture2D(picture, vAt).rgb, vec3(.33))) * .34 : 0.;
  vec3 colour = mix(vec3(.02, .17, .52), vec3(.16, .55, 1.), light * .75);
  colour = mix(colour, vec3(.94, .985, 1.), clamp(edge * 1.05 + pow(light, 4.) * .4 * (1. - up) + detail, 0., 1.));
  colour = mix(colour, vec3(.10, .36, .78), up * .72);
  colour = mix(colour, vec3(.8, .94, 1.), lit * .55);
  colour *= .84 + .16 * step(.35, fract(vHeight * 26. - time * .35));
  gl_FragColor = vec4(colour, (.62 + .38 * edge) * strength);
}`;
const EDGE_ANGLE = 38, EDGE_MESH = 60_000, EDGE_TOTAL = 400_000, EDGE_TIME = 5, EDGE_HERE = 2_500; // triangles, triangles, milliseconds a frame, triangles

export class Hologram {
  constructor(root) {
    this.root = root;
    this.twins = new WeakMap(); // the model's material -> its hologram material
    this.used = new Set();
    this.lines = new Map(); // mesh -> its white edge lines
    this.spent = 0;
    this.time = 0;
    this.edgeMaterial = new THREE.LineBasicMaterial({ color: 0xf2faff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.swapped = [];
    this.asked = new Map(); // question number -> the mesh whose edges a worker is looking for
  }

  twin(source) {
    let material = this.twins.get(source);
    if (!material) {
      material = new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, clipping: true, toneMapped: false, side: source.side,
        uniforms: { picture: { value: null }, pictured: { value: 0 }, strength: { value: 1 }, lit: { value: 0 }, time: { value: 0 } },
      });
      this.twins.set(source, material);
      this.used.add(material);
    }
    const { uniforms } = material, map = source.map?.image ? source.map : null;
    uniforms.picture.value = map;
    uniforms.pictured.value = map ? 1 : 0;
    // A part that is dimmed, see-through or lit up on the real model looks that way here too.
    const glass = source.userData.glass; // clear glass still needs an outline here
    uniforms.strength.value = !source.transparent ? 1 : glass ? source.opacity / glass * Math.max(0.5, glass) : source.opacity;
    uniforms.lit.value = source.emissive && source.emissiveIntensity === 0.35 && source.emissive.getHex() ? 1 : 0;
    uniforms.time.value = this.time;
    material.depthWrite = source.depthWrite;
    material.clippingPlanes = source.clippingPlanes;
    return material;
  }

  addEdges(mesh) {
    const { index, attributes } = mesh.geometry, triangles = (index ? index.count : attributes.position?.count || 0) / 3;
    this.lines.set(mesh, null);
    if (mesh.isSkinnedMesh || mesh.isInstancedMesh || !triangles || triangles > EDGE_MESH || this.spent + triangles > EDGE_TOTAL) return;
    this.spent += triangles;
    if (triangles > EDGE_HERE && this.askWorker(mesh, index, attributes.position)) return;
    this.addLine(mesh, new THREE.EdgesGeometry(mesh.geometry, EDGE_ANGLE));
  }

  /** Large meshes take up to a quarter of a second, so a worker does them. False when it cannot. */
  askWorker(mesh, index, position) {
    if (this.worker === null || position.isInterleavedBufferAttribute || !(position.array instanceof Float32Array) || position.itemSize !== 3) return false;
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./edges.worker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }) => {
          const waiting = this.asked.get(data.id);
          this.asked.delete(data.id);
          if (waiting && data.edges.length) this.addLine(waiting, new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(data.edges, 3)));
        };
        this.worker.onerror = () => { this.worker = null; this.asked.clear(); }; // the hologram also works without these lines
      }
      const id = this.question = (this.question || 0) + 1, points = position.array.slice(), faces = index?.array.slice();
      this.worker.postMessage({ id, points, faces, angle: EDGE_ANGLE }, faces ? [points.buffer, faces.buffer] : [points.buffer]);
      this.asked.set(id, mesh);
      return true;
    } catch { this.worker = null; return false; }
  }

  addLine(mesh, geometry) {
    const line = new THREE.LineSegments(geometry, this.edgeMaterial);
    line.userData.isHologramShell = true; // the exporters leave these out
    line.raycast = () => {};
    line.visible = false;
    mesh.add(line);
    this.lines.set(mesh, line);
  }

  begin(delta) {
    this.time += delta;
    const until = performance.now() + EDGE_TIME;
    const meshes = [];
    this.root.traverseVisible((object) => { if (object.isMesh && !object.userData.formHelper) meshes.push(object); });
    let planes = null;
    for (const mesh of meshes) {
      const own = mesh.material;
      this.swapped.push([mesh, own]);
      mesh.material = Array.isArray(own) ? own.map((item) => this.twin(item)) : this.twin(own);
      const first = Array.isArray(own) ? own[0] : own;
      planes ||= first.clippingPlanes;
      if (!this.lines.has(mesh) && performance.now() < until) this.addEdges(mesh);
      const line = this.lines.get(mesh);
      if (line) line.visible = !first.transparent || first.opacity > 0.5;
    }
    this.edgeMaterial.clippingPlanes = planes;
    this.edgeMaterial.opacity = 0.8;
  }

  end() {
    for (const [mesh, material] of this.swapped) {
      mesh.material = material;
      const line = this.lines.get(mesh);
      if (line) line.visible = false;
    }
    this.swapped.length = 0;
  }

  /** The model was replaced. */
  forget() {
    this.asked.clear();
    for (const line of this.lines.values()) if (line) { line.parent?.remove(line); line.geometry.dispose(); }
    for (const material of this.used) material.dispose();
    this.lines.clear();
    this.used.clear();
    this.twins = new WeakMap();
    this.spent = 0;
  }
}
