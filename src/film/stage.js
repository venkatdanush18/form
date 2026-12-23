// The dark studio of a story film. It borrows FORM's scene and gives everything back afterwards.
import * as THREE from 'three';
import { Cinema } from '../look/cinema.js';
import { LENS, aim } from './camera.js';

const ease = (x) => { const at = Math.min(1, Math.max(0, x)); return at * at * (3 - 2 * at); };

export class Stage {
  constructor(app, { width, height, floats }) {
    Object.assign(this, { app, width, height });
    const { scene, renderer, modelRoot } = app;
    this.camera = new THREE.PerspectiveCamera(LENS, width / height, 0.1, 100);
    this.cinema = new Cinema(renderer);
    this.canvas = Object.assign(document.createElement('canvas'), { width, height });
    this.pen = this.canvas.getContext('2d', { alpha: false });
    this.keep = { hidden: [], environment: scene.environmentIntensity, shadows: renderer.shadowMap.autoUpdate };
    const caps = app.teacher.look.caps;
    for (const item of scene.children) if (item !== modelRoot && item !== caps && item.visible) { this.keep.hidden.push(item); item.visible = false; }
    this.level = Math.min(1, scene.environmentIntensity / 0.62); // pale objects get less light, so that they keep their detail
    const light = (colour, strength) => { const item = new THREE.DirectionalLight(colour, strength); item.userData.strength = strength; return item; };
    this.lights = new THREE.Group();
    this.key = light(0xfff0dc, 3.6); this.rim = light(0x8fc0ff, 4.4); this.edge = light(0x4f8dff, 2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0003; this.key.shadow.normalBias = 0.012; this.key.shadow.radius = 6;
    this.lights.add(this.key, this.rim, this.edge, this.key.target, this.rim.target, this.edge.target);
    scene.add(this.lights);
    renderer.shadowMap.autoUpdate = true;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    this.whole = this.sphere(null);
    if (!floats) this.addFloor(scene);
    this.room = this.paintRoom();
  }

  /** The middle and size of some parts, or of everything. */
  sphere(ids, least = 0) {
    const box = ids?.length ? this.app.teacher.boxOf(ids) : this.app.bounds();
    if (box.isEmpty()) return this.whole;
    const size = box.getSize(new THREE.Vector3());
    // A tall thin object needs the height of the picture, a flat wide one can use its width.
    const radius = Math.max(size.y / 2, Math.hypot(size.x, size.z) / 2 / 1.45, size.length() / 2 * 0.72);
    return { centre: box.getCenter(new THREE.Vector3()), radius: Math.max(radius, least), low: box.min.y };
  }

  addFloor(scene) {
    const size = 256, paint = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = paint.getContext('2d'), fade = pen.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    fade.addColorStop(0, '#fff'); fade.addColorStop(0.35, '#999'); fade.addColorStop(1, '#000');
    pen.fillStyle = fade; pen.fillRect(0, 0, size, size);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(this.whole.radius * 5, 64), new THREE.MeshStandardMaterial({ color: 0x0a1222, roughness: 0.42, metalness: 0.2, transparent: true, alphaMap: new THREE.CanvasTexture(paint) }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(this.whole.centre.x, this.whole.low - this.whole.radius * 0.004, this.whole.centre.z);
    this.floor.receiveShadow = true;
    this.floor.userData.formHelper = true;
    scene.add(this.floor);
  }

  paintRoom() {
    const { width, height } = this, room = Object.assign(document.createElement('canvas'), { width, height }), pen = room.getContext('2d'), glow = pen.createRadialGradient(width / 2, height * 0.46, 0, width / 2, height * 0.46, width * 0.6);
    glow.addColorStop(0, '#22375a'); glow.addColorStop(0.45, '#101c33'); glow.addColorStop(1, '#03060d');
    pen.fillStyle = glow; pen.fillRect(0, 0, width, height);
    return room;
  }

  /** Draws one picture. gloom is how much light there is, from 0 to 1. */
  draw(cut, time, subject, { gloom = 1, front, blur = 1 }) {
    const { app, camera, key, rim, edge, whole, pen, width, height } = this, { scene, renderer } = app;
    const { distance, way } = aim(camera, cut, time, subject, whole, front);
    const side = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3(0, 1, 0), reach = whole.radius * 2;
    const place = (light, ahead, across, above) => { light.target.position.copy(whole.centre); light.position.copy(whole.centre).addScaledVector(way, ahead * reach).addScaledVector(side, across * reach).addScaledVector(up, above * reach); };
    place(key, 1.2, -1.8, 1.7); place(rim, -1.7, 1.5, 1.1); place(edge, -1.2, -1.7, 0.5);
    const lens = key.shadow.camera, span = whole.radius * (this.open ? 2.6 : 1.7);
    if (lens.right !== span) { Object.assign(lens, { left: -span, right: span, top: span, bottom: -span, near: reach * 0.2, far: reach * 6 }); lens.updateProjectionMatrix(); }
    key.intensity = key.userData.strength * this.level * gloom; rim.intensity = rim.userData.strength * (0.5 + 0.5 * this.level) * (0.6 + 0.4 * gloom); edge.intensity = edge.userData.strength * this.level;
    scene.environmentIntensity = 0.42 * this.level * (0.3 + 0.7 * gloom);
    const close = Math.min(1, subject.radius / whole.radius);
    this.cinema.render(scene, camera, { radius: whole.radius * (0.35 + 0.65 * close), blur, shade: true, focus: { at: distance, deep: Math.max(subject.radius, whole.radius * 0.3) * 0.95 } });
    pen.globalAlpha = 1;
    pen.drawImage(this.room, 0, 0);
    pen.drawImage(renderer.domElement, 0, 0, width, height);
    return this.canvas;
  }

  /** The picture sinks into darkness at the very start and the very end. */
  dim(amount) { if (amount <= 0) return; this.pen.globalAlpha = ease(amount); this.pen.fillStyle = '#000'; this.pen.fillRect(0, 0, this.width, this.height); this.pen.globalAlpha = 1; }

  close() {
    const { scene, renderer } = this.app;
    scene.remove(this.lights);
    this.key.shadow.map?.dispose();
    if (this.floor) { scene.remove(this.floor); this.floor.geometry.dispose(); this.floor.material.alphaMap.dispose(); this.floor.material.dispose(); }
    for (const item of this.keep.hidden) item.visible = true;
    scene.environmentIntensity = this.keep.environment;
    renderer.shadowMap.autoUpdate = this.keep.shadows;
    for (const item of [this.cinema.main, this.cinema.rough, this.cinema.clean, this.cinema.soft]) item?.dispose();
    for (const step of Object.values(this.cinema.steps)) step.dispose();
  }
}
