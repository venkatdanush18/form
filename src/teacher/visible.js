// Finds which parts can really be seen, so a label never points at a part through whatever hides it.
// Each part is drawn in its own flat colour into a small picture, and the picture is read back.
// The graphics chip hands the picture over when it is done, a moment later, because waiting for it would stop everything.
import * as THREE from 'three';

const WIDE = 384;

export class Visible {
  constructor(app) { this.app = app; this.target = null; this.pixels = null; this.paint = new Map(); this.at = -1e9; this.key = ''; this.through = false; this.tall = 1; this.turn = 0; this.reading = this.arrived = false; }

  /** Looks again when the view or the model has moved, at most about twice a second. True when there is a new picture. */
  look(width, height, through) {
    const { app } = this, now = performance.now();
    this.through = through;
    if (this.arrived) { this.arrived = false; return true; }
    if (this.reading || now - this.at < 450) return false;
    const key = [...app.camera.matrixWorld.elements, ...app.modelRoot.matrixWorld.elements, app.apart(), app.moving() ? now : 0, app.components.filter((part) => !part.userHidden).length, width, height].map((value) => Number(value).toFixed(3)).join();
    this.at = now;
    if (key === this.key) return false;
    this.key = key;
    const tall = Math.max(1, Math.round(WIDE * height / width));
    if (!this.target || this.target.height !== tall) { this.target?.dispose(); this.target = new THREE.WebGLRenderTarget(WIDE, tall); }
    const numbers = new Map(app.components.map((part, i) => [part.id, i + 1]));
    const owner = new Map(app.components.map((part, i) => [app.geometryById.get(part.id), i + 1]));
    const numberOf = (object) => { for (let node = object; node && node !== app.modelRoot; node = node.parent) if (owner.has(node)) return owner.get(node); return 0; };
    const { renderer } = app, changed = [];
    app.modelRoot.traverse((object) => {
      if (!object.isMesh && !object.isPoints && !object.isLine) return;
      const number = object.isMesh && !object.userData.formHelper && !object.userData.isHologramShell && numberOf(object);
      changed.push([object, object.visible, object.material, object.renderOrder]);
      if (!number) { object.visible = false; return; }
      const first = [object.material].flat()[0];
      const clear = first.transparent && first.opacity < 0.6; // glass and water do not hide what is behind them
      object.material = this.flat(number, clear, first.clippingPlanes);
      if (clear) object.renderOrder = -1;
    });
    const old = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.autoUpdate };
    try {
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(app.modelRoot, app.camera);
      this.read(tall, numbers);
    } finally {
      renderer.setRenderTarget(old.target);
      renderer.setClearColor(old.colour, old.alpha);
      renderer.shadowMap.autoUpdate = old.shadows;
      for (const [object, visible, material, order] of changed) { object.visible = visible; object.material = material; object.renderOrder = order; }
    }
    return false;
  }

  async read(tall, numbers) {
    const turn = this.turn, pixels = new Uint8Array(WIDE * tall * 4);
    this.reading = true;
    try {
      await this.app.renderer.readRenderTargetPixelsAsync(this.target, 0, 0, WIDE, tall, pixels);
      if (turn === this.turn) Object.assign(this, { pixels, numbers, tall, arrived: true });
    } catch (error) { console.warn('FORM could not see which parts are in front.', error); } finally { if (turn === this.turn) this.reading = false; }
  }

  flat(number, clear, planes) {
    const key = `${number}${clear}`;
    if (!this.paint.has(key)) this.paint.set(key, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((number & 255) / 255, (number >> 8) / 255, 0, THREE.LinearSRGBColorSpace), side: THREE.DoubleSide, toneMapped: false, fog: false, depthWrite: !clear }));
    const material = this.paint.get(key);
    material.clippingPlanes = planes || null;
    return material;
  }

  /** Is this part what you see at this place on screen? x and y run from 0 to 1, from the top left. */
  shows(id, x, y) {
    if (this.through || !this.pixels || !this.numbers) return true;
    const column = Math.floor(x * WIDE), row = Math.floor((1 - y) * this.tall), wanted = this.numbers.get(id);
    // One pixel of slack, because the picture is much smaller than the screen.
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const c = column + dx, r = row + dy;
      if (c < 0 || r < 0 || c >= WIDE || r >= this.tall) continue;
      const at = (r * WIDE + c) * 4;
      if (this.pixels[at] + (this.pixels[at + 1] << 8) === wanted) return true;
    }
    return false;
  }

  /** The part at this place on screen, as it was when the picture was last taken. */
  partAt(x, y) {
    if (!this.pixels || !this.numbers || x < 0 || y < 0 || x >= 1 || y >= 1) return null;
    const at = (Math.floor((1 - y) * this.tall) * WIDE + Math.floor(x * WIDE)) * 4, number = this.pixels[at] + (this.pixels[at + 1] << 8);
    return number ? this.app.components[number - 1] || null : null;
  }

  forget() { this.key = ''; this.at = -1e9; this.numbers = null; this.turn += 1; this.reading = this.arrived = false; }
}
