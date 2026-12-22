// How the model is drawn while teaching: the parts being discussed stand out, the outside can turn
// to glass, and the whole object can be cut open. The model's own materials are never changed.
import * as THREE from 'three';

const OUTSIDE = /^wall of|\b(housing|casing|case|shell|cover|main body|body|hood|bonnet|door|panel|nacelle|cowl|duct|containment|cabinet|enclosure|shroud|chassis|skin)\b/i;
const LIQUID = /^cavity of/i;
const CARRIES = /^wall of|aorta|vena cava|pulmonary (?:trunk|artery|vein)/i;

/** Parts that sit wholly inside a bigger one, so they cannot be seen from outside. */
export function hiddenParts(parts) {
  const holds = (big, small) => big.center.every((value, axis) => Math.abs(small.center[axis] - value) + small.size[axis] / 2 <= big.size[axis] / 2 * 1.02);
  return new Set(parts.filter((part) => parts.some((other) => other !== part && holds(other, part) && Math.max(...other.size) > Math.max(...part.size) * 1.15)).map((part) => part.id));
}

/** Parts that hide others: named like a housing, or with several other parts inside their box. */
export function outsideParts(parts) {
  const inside = (a, b) => a.center.every((value, axis) => Math.abs(value - b.center[axis]) < b.size[axis] / 2);
  return new Set(parts.filter((part) => {
    if (LIQUID.test(part.name)) return false;
    const held = parts.filter((other) => other !== part && inside(other, part) && Math.max(...other.size) < Math.max(...part.size)).length;
    return (OUTSIDE.test(part.name) && held > 0) || held >= Math.max(3, parts.length * 0.3);
  }).map((part) => part.id));
}

export class Look {
  constructor(app) {
    this.app = app;
    this.plain = new Map();
    this.variants = new Map();
    this.helpers = [];
    this.raised = new Map(); // meshes drawn after the faded ones, with their own order
    this.focus = null; // { ids, tint, keep }: keep is how visible the other parts stay
    this.inside = 'solid'; // solid, glass or cut
    this.cutAxis = 2;
    this.cutAt = 0.5;
    this.plane = new THREE.Plane();
    this.caps = new THREE.Group();
    this.caps.userData.formHelper = true;
    app.scene.add(this.caps);
    app.renderer.localClippingEnabled = true;
  }

  forget() { this.clear(); this.plain.clear(); this.focus = null; this.inside = 'solid'; this.cutAt = 0.5; this.outside = null; }

  clear() {
    for (const [mesh, material] of this.plain) mesh.material = material;
    for (const [mesh, order] of this.raised) mesh.renderOrder = order;
    this.raised.clear();
    this.plain.clear();
    for (const material of this.variants.values()) material.dispose();
    this.variants.clear();
    for (const helper of this.helpers) { helper.parent?.remove(helper); helper.material.dispose(); }
    this.helpers = [];
    for (const cap of [...this.caps.children]) { this.caps.remove(cap); cap.geometry.dispose(); cap.material.dispose(); }
  }

  opacityOf(part, wanted) {
    // Walls and vessels turn to glass while blood is shown inside them.
    if (this.inside === 'glass' && this.flowing && (!wanted.size || wanted.has(part.id))) {
      if (LIQUID.test(part.name)) return wanted.size ? 0.22 : 0.12;
      if (CARRIES.test(part.name)) return wanted.size ? 0.34 : 0.22;
    }
    if (wanted.size && !wanted.has(part.id)) return this.focus.keep ?? 0.12;
    if (this.inside === 'glass' && !wanted.has(part.id)) {
      this.outside ||= outsideParts(this.app.measured());
      if (this.outside.has(part.id)) return 0.13;
      if (LIQUID.test(part.name)) return 0.3;
    }
    return 1;
  }

  apply() {
    this.clear();
    const wanted = new Set(this.focus?.ids || []);
    const cut = this.inside === 'cut';
    if (!wanted.size && this.inside === 'solid') return;
    if (cut) this.placePlane();
    const variant = (material, opacity, bright) => {
      const key = `${material.uuid}|${opacity}|${bright}`;
      if (!this.variants.has(key)) {
        const next = material.clone();
        if (bright && next.emissive) { next.emissive.setHex(this.focus.tint); next.emissiveIntensity = 0.35; }
        // Drawn after the faded parts, or many thin layers in front would hide a small part completely.
        if (bright && opacity === 1 && !cut) next.transparent = true;
        if (opacity < 1) { next.transparent = true; next.opacity = (material.opacity ?? 1) * opacity; next.depthWrite = false; }
        if (cut) { next.clippingPlanes = [this.plane]; next.clipShadows = true; next.side = THREE.DoubleSide; }
        this.variants.set(key, next);
      }
      return this.variants.get(key);
    };
    this.app.components.forEach((part, order) => {
      const meshes = [];
      this.app.geometryById.get(part.id)?.traverse((mesh) => { if (mesh.isMesh && !mesh.userData.isHologramShell && !mesh.userData.formHelper) meshes.push(mesh); });
      const opacity = this.opacityOf(part, wanted), bright = wanted.has(part.id) && !!this.focus.tint;
      for (const mesh of meshes) {
        this.plain.set(mesh, mesh.material);
        const source = [mesh.material].flat()[0];
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map((item) => variant(item, opacity, bright)) : variant(mesh.material, opacity, bright);
        if (bright && opacity === 1 && !cut) { this.raised.set(mesh, mesh.renderOrder); mesh.renderOrder += 5; }
        if (cut && opacity > 0.5 && part.userHidden !== true) this.capHelpers(mesh, order);
        if (cut && opacity > 0.5 && mesh === meshes[0] && !part.userHidden) this.cap(source, order, bright);
      }
    });
  }

  // A cut solid would look hollow. The stencil buffer marks where the cut passes through material,
  // and a flat cap is drawn only there.
  capHelpers(mesh, order) {
    for (const [side, operation] of [[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]]) {
      const material = new THREE.MeshBasicMaterial({ side, clippingPlanes: [this.plane], colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: operation, stencilZFail: operation, stencilZPass: operation });
      const helper = new THREE.Mesh(mesh.geometry, material);
      helper.userData.formHelper = true;
      helper.raycast = () => {};
      helper.renderOrder = 10 + order;
      mesh.add(helper);
      this.helpers.push(helper);
    }
  }

  cap(source, order, bright) {
    const material = new THREE.MeshStandardMaterial({
      color: source.map ? 0x9fb0c2 : source.color ? source.color.clone().lerp(new THREE.Color(0xffffff), 0.12) : 0xb8c4d0, roughness: 0.85, metalness: 0, side: THREE.DoubleSide,
      stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp,
    });
    if (bright) { material.emissive.setHex(this.focus.tint); material.emissiveIntensity = 0.35; }
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(this.reach, this.reach), material);
    cap.userData.formHelper = true;
    cap.raycast = () => {};
    cap.renderOrder = 10 + order + 0.5;
    cap.onAfterRender = (renderer) => renderer.clearStencil();
    this.caps.add(cap);
    this.placeCaps();
  }

  placePlane() {
    const box = this.app.bounds();
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    this.reach = size.length() * 1.6;
    const normal = new THREE.Vector3().setComponent(this.cutAxis, 1);
    // Take away the half that is nearer to the viewer.
    if (normal.dot(this.app.camera.position.clone().sub(centre)) > 0) normal.negate();
    const low = box.min.getComponent(this.cutAxis), high = box.max.getComponent(this.cutAxis);
    const place = normal.getComponent(this.cutAxis) < 0 ? high - (high - low) * this.cutAt : low + (high - low) * this.cutAt;
    const point = centre.setComponent(this.cutAxis, place);
    this.plane.setFromNormalAndCoplanarPoint(normal, point);
    this.point = point;
    this.placeCaps();
  }

  placeCaps() {
    for (const cap of this.caps.children) {
      cap.position.copy(this.point);
      cap.lookAt(this.point.clone().sub(this.plane.normal));
    }
  }

  setInside(mode) { this.inside = mode; this.apply(); }
  setCut(at) { this.cutAt = Math.min(0.98, Math.max(0.02, at)); if (this.inside === 'cut') this.placePlane(); }
  turnCut() { this.cutAxis = [2, 0, 1][([2, 0, 1].indexOf(this.cutAxis) + 1) % 3]; if (this.inside === 'cut') this.apply(); }
  emphasise(ids = [], options = {}) { this.focus = ids.length ? { ids, tint: 0x1f6f9c, ...options } : null; this.apply(); }
}
