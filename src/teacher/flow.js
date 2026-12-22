// Blood moving through the real heart meshes. The route is measured from the vessels and chambers
// themselves, so it follows the model at any size. Timing follows the same clock as the beating walls.
import * as THREE from 'three';

export const RATE = 1.1; // heartbeats a second at normal speed: 66 a minute
export const SQUEEZE = [0.16, 0.48]; // the part of each beat in which the ventricles contract
const BLUE = new THREE.Color(0x3f86e8), RED = new THREE.Color(0xe8433c);

export const beatPhase = (time) => ((time * RATE) % 1 + 1) % 1;
export const squeezing = (time) => { const phase = beatPhase(time); return phase > SQUEEZE[0] && phase < SQUEEZE[1]; };
export const valveOpen = (name, time) => (/tricuspid|mitral/i.test(name) ? !squeezing(time) : squeezing(time));

/** How fast blood moves through each stretch at this moment. Each averages about 1 over a beat. */
export function pace(kind, phase, fault = '') {
  const pump = phase > SQUEEZE[0] && phase < SQUEEZE[1] ? Math.sin((phase - SQUEEZE[0]) / (SQUEEZE[1] - SQUEEZE[0]) * Math.PI) : 0;
  if (kind === 'fill') {
    if (pump) return fault === 'leak' ? -0.9 * pump : 0;
    return 1.45;
  }
  if (kind === 'eject') return (fault === 'narrow' ? 0.35 : 1) * (0.12 + 4.3 * pump);
  return 0.66 + (pump ? 0.2 : 0.4); // veins never stop
}

const ROUTES = [
  { id: 'right-superior', side: 'right', stops: [['vein', /superior vena cava/i], ['chamber', /cavity of right atrium/i]] },
  { id: 'right-inferior', side: 'right', stops: [['vein', /inferior vena cava/i], ['chamber', /cavity of right atrium/i]] },
  { id: 'right-valve', side: 'right', kind: 'fill', stops: [['chamber', /cavity of right atrium/i], ['valve', /tricuspid/i], ['tip', /cavity of right ventricle/i]] },
  { id: 'right-out-left', side: 'right', kind: 'eject', stops: [['tip', /cavity of right ventricle/i], ['valve', /pulmonary valve/i], ['vessel', /pulmonary trunk/i], ['vessel', /left pulmonary artery/i]] },
  { id: 'right-out-right', side: 'right', kind: 'eject', stops: [['tip', /cavity of right ventricle/i], ['valve', /pulmonary valve/i], ['vessel', /pulmonary trunk/i], ['vessel', /right pulmonary artery/i]] },
  ...['left superior', 'left inferior', 'right superior', 'right inferior'].map((side) => ({ id: `left-${side.replace(' ', '-')}`, side: 'left', stops: [['vein', new RegExp(`${side} pulmonary vein`, 'i')], ['chamber', /cavity of left atrium/i]] })),
  { id: 'left-valve', side: 'left', kind: 'fill', stops: [['chamber', /cavity of left atrium/i], ['valve', /mitral/i], ['tip', /cavity of left ventricle/i]] },
  { id: 'left-out', side: 'left', kind: 'eject', stops: [['tip', /cavity of left ventricle/i], ['valve', /aortic valve/i], ['vessel', /ascending aorta/i], ['vessel', /arch of aorta/i]] },
];

/** Points along the middle of a tube, ordered away from one end, each with the tube's radius there. */
export function centreline(points, from, count = 7) {
  let far = 0, near = Infinity;
  const distance = points.map((point) => { const value = point.distanceTo(from); far = Math.max(far, value); near = Math.min(near, value); return value; });
  const bins = Array.from({ length: count }, () => []);
  points.forEach((point, i) => bins[Math.min(count - 1, Math.floor((distance[i] - near) / (far - near + 1e-9) * count))].push(point));
  return bins.filter((bin) => bin.length > 3).map((bin) => {
    const centre = bin.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(bin.length);
    return { point: centre, radius: bin.reduce((sum, point) => sum + point.distanceTo(centre), 0) / bin.length };
  });
}

export class BloodFlow {
  constructor(app) { this.app = app; this.mesh = null; this.only = null; this.fault = ''; this.planes = null; }

  static fits(components) { return /cavity of left ventricle/i.test(components.map((part) => part.name).join('|')); }

  verticesOf(pattern) {
    const points = [];
    for (const part of this.app.components.filter((item) => pattern.test(item.name))) {
      const group = this.app.geometryById.get(part.id);
      group.updateWorldMatrix(true, true);
      const inverse = this.app.modelRoot.matrixWorld.clone().invert();
      group.traverse((mesh) => {
        if (!mesh.isMesh || mesh.userData.isHologramShell || mesh.userData.formHelper) return;
        const matrix = inverse.clone().multiply(mesh.matrixWorld), position = mesh.geometry.attributes.position;
        const step = Math.max(1, Math.floor(position.count / 900));
        for (let i = 0; i < position.count; i += step) points.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
      });
    }
    return points;
  }

  /** Only works on the untouched, assembled model, so the caller rests the mechanism first. */
  build() {
    this.remove();
    const cache = new Map();
    const read = (pattern) => { if (!cache.has(pattern.source)) cache.set(pattern.source, this.verticesOf(pattern)); return cache.get(pattern.source); };
    const middle = (points) => new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    this.routes = [];
    for (const route of ROUTES) {
      const samples = [];
      let missing = false;
      route.stops.forEach(([type, pattern], index) => {
        const points = read(pattern);
        if (points.length < 8) { if (type !== 'vessel') missing = true; return; }
        const centre = middle(points);
        const spread = points.reduce((sum, point) => sum + point.distanceTo(centre), 0) / points.length;
        if (type === 'vessel') { samples.push(...centreline(points, samples.at(-1).point)); return; }
        if (type === 'vein') { samples.push(...centreline(points, middle(read(route.stops[index + 1][1]))).reverse()); return; }
        if (type === 'tip') {
          // The far end of the ventricle: blood runs down to it and turns back up to the way out.
          const valve = middle(read(route.stops.find(([kind]) => kind === 'valve')[1]));
          const far = [...points].sort((a, b) => b.distanceTo(valve) - a.distanceTo(valve)).slice(0, Math.ceil(points.length * 0.12));
          samples.push({ point: middle(far).lerp(centre, 0.35), radius: spread * 0.45 });
          return;
        }
        samples.push({ point: centre, radius: type === 'valve' ? spread * 0.45 : spread * 0.6 });
      });
      if (missing || samples.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(samples.map((sample) => sample.point), false, 'centripetal');
      this.routes.push({ ...route, curve, length: curve.getLength(), radii: samples.map((sample) => sample.radius), table: curve.getSpacedPoints(80) });
    }
    if (!this.routes.length) return false;
    const total = this.routes.reduce((sum, route) => sum + route.length, 0);
    const size = total / 760;
    const beads = [];
    for (const route of this.routes) {
      const count = Math.max(10, Math.round(route.length / total * 620));
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2, away = Math.sqrt(Math.random()) * 0.5;
        beads.push({ route, at: (i + Math.random() * 0.8) / count, offset: new THREE.Vector3(Math.cos(angle) * away, Math.sin(angle) * away, (Math.random() - 0.5) * away), turn: Math.random() * 6 });
      }
    }
    // Red blood cells are discs, so the beads are flattened balls.
    const geometry = new THREE.SphereGeometry(size, 10, 8).scale(1, 0.45, 1);
    this.mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ toneMapped: false }), beads.length);
    beads.forEach((bead, i) => this.mesh.setColorAt(i, bead.route.side === 'right' ? BLUE : RED));
    this.mesh.userData.formHelper = true;
    this.mesh.raycast = () => {};
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.beads = beads;
    this.app.modelRoot.add(this.mesh);
    this.tick(0, 0);
    return true;
  }

  show(ids) { this.only = ids?.length ? new Set(ids) : null; }

  tick(delta, time) {
    if (!this.mesh) return;
    if (this.mesh.material.clippingPlanes !== this.planes) { this.mesh.material.clippingPlanes = this.planes; this.mesh.material.needsUpdate = true; }
    const phase = beatPhase(time), matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler();
    const scale = new THREE.Vector3(), none = new THREE.Vector3(0, 0, 0), spot = new THREE.Vector3();
    this.beads.forEach((bead, i) => {
      const { route } = bead;
      const fault = (this.fault === 'leak' && route.id === 'left-valve') || (this.fault === 'narrow' && route.id === 'left-out') ? this.fault : '';
      bead.at = (((bead.at + delta * 0.62 * pace(route.kind || 'vein', phase, fault) * (this.longest() / route.length) * 0.5) % 1) + 1) % 1;
      const along = bead.at * (route.table.length - 1), index = Math.min(route.table.length - 2, Math.floor(along));
      spot.copy(route.table[index]).lerp(route.table[index + 1], along - index);
      const place = bead.at * (route.radii.length - 1), low = Math.floor(place);
      const radius = THREE.MathUtils.lerp(route.radii[low], route.radii[Math.min(route.radii.length - 1, low + 1)], place - low);
      spot.addScaledVector(bead.offset, radius);
      euler.set(bead.turn + time, bead.turn * 2, time * 0.7 + bead.turn);
      const shown = !this.only || this.only.has(route.id);
      matrix.compose(spot, quaternion.setFromEuler(euler), shown ? scale.setScalar(1) : none);
      this.mesh.setMatrixAt(i, matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  longest() { return this.longestRoute ||= Math.max(...this.routes.map((route) => route.length)); }

  remove() {
    if (!this.mesh) return;
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = this.longestRoute = null;
  }
}
