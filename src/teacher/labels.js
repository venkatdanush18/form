// Names beside the model with a line to each part. Labels sit in two columns, so they never overlap.
import * as THREE from 'three';

const ROW = 34;

/** Give each label a row near its part, in order, without overlaps. Pure, so it can be tested. */
export function stack(wanted, low, high, gap = ROW) {
  const rows = [...wanted].sort((a, b) => a - b);
  for (let i = 0; i < rows.length; i += 1) rows[i] = Math.max(rows[i], i ? rows[i - 1] + gap : low);
  for (let i = rows.length - 1; i >= 0; i -= 1) rows[i] = Math.min(rows[i], i < rows.length - 1 ? rows[i + 1] - gap : high);
  return rows;
}

export class Labels {
  constructor(app, stage) {
    this.app = app;
    this.on = true;
    try { this.on = localStorage.getItem('form-labels') !== 'off'; } catch (error) { /* the setting is optional */ }
    this.layer = Object.assign(document.createElement('div'), { className: 'part-labels' });
    this.layer.setAttribute('aria-hidden', 'true');
    this.lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.layer.append(this.lines);
    stage.append(this.layer);
    this.items = new Map();
    this.focus = null;
    this.score = () => 0;
  }

  set(value) {
    this.on = value;
    try { localStorage.setItem('form-labels', value ? 'on' : 'off'); } catch (error) { /* the setting is optional */ }
    if (!value) this.layer.hidden = true;
  }

  forget() { for (const item of this.items.values()) { item.node.remove(); item.line.remove(); item.dot.remove(); } this.items.clear(); this.focus = null; }

  item(part) {
    if (this.items.has(part.id)) return this.items.get(part.id);
    const node = Object.assign(document.createElement('button'), { type: 'button', className: 'part-label', textContent: part.name, title: part.name, tabIndex: -1 });
    node.addEventListener('click', () => this.app.openPart(part.id));
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '3');
    this.lines.append(line, dot);
    this.layer.append(node);
    const item = { node, line, dot, anchor: this.anchor(part) };
    this.items.set(part.id, item);
    return item;
  }

  /** Points on the part's surface, closest to its middle first, so the line always ends on the part. */
  anchor(part) {
    const group = this.app.geometryById.get(part.id);
    const point = new THREE.Vector3(), box = new THREE.Box3(), meshes = [];
    group.updateWorldMatrix(true, true);
    const inverse = group.matrixWorld.clone().invert();
    group.traverse((mesh) => { if (mesh.isMesh && !mesh.userData.isHologramShell && !mesh.userData.formHelper) meshes.push([mesh, inverse.clone().multiply(mesh.matrixWorld)]); });
    const each = (run) => { for (const [mesh, matrix] of meshes) { const position = mesh.geometry.attributes.position, step = Math.max(1, Math.floor(position.count / 1500)); for (let i = 0; i < position.count; i += step) run(point.fromBufferAttribute(position, i).applyMatrix4(matrix)); } };
    each((item) => box.expandByPoint(item));
    const centre = box.getCenter(new THREE.Vector3());
    const points = [];
    each((item) => points.push(item.clone()));
    points.sort((a, b) => a.distanceToSquared(centre) - b.distanceToSquared(centre));
    // A few spares further out, for when the closest point has been cut away.
    return points.filter((item, i) => i === 0 || i % Math.max(1, Math.floor(points.length / 40)) === 0);
  }

  /** hidden is true during a quiz, when names would give the answers away. */
  tick(hidden = false) {
    const { app } = this;
    const show = this.on && !hidden && app.components.length > 1 && !app.busy();
    this.layer.hidden = !show;
    if (!show) return;
    const width = this.layer.clientWidth, height = this.layer.clientHeight;
    if (!width) return;
    const narrow = width < 760;
    this.layer.classList.toggle('is-narrow', narrow);
    const [left, right, top, bottom] = [app.leftEdge(), width - app.rightEdge(), narrow ? 150 : 96, height - Math.max(app.bottomEdge(), narrow ? 210 : 170)];
    const most = Math.max(1, Math.floor((bottom - top) / ROW) + 1);
    const point = new THREE.Vector3();
    const focus = this.focus?.length ? new Set(this.focus) : null;
    const parts = app.components.filter((part) => !part.userHidden && !/^Unidentified part\b/.test(part.name) && app.geometryById.get(part.id)?.visible && (!focus || focus.has(part.id)))
      .sort((a, b) => this.score(b) - this.score(a)).slice(0, Math.min(narrow ? 6 : 16, most * 2));
    const placed = [];
    for (const part of parts) {
      const item = this.item(part);
      const group = app.geometryById.get(part.id);
      const spot = item.anchor.find((candidate) => !app.isCut(group.localToWorld(point.copy(candidate))));
      if (!spot) continue;
      group.localToWorld(point.copy(spot)).project(app.camera);
      if (point.z > 1) continue;
      placed.push({ part, item, x: (point.x + 1) / 2 * width, y: (1 - point.y) / 2 * height });
    }
    const box = app.screenBox(width, height);
    const middle = (box.left + box.right) / 2;
    const wide = narrow ? 112 : 240;
    // With a panel open there may be room on one side only.
    const only = narrow ? null : box.left - left < 120 && right - box.right > 150 ? 1 : right - box.right < 120 && box.left - left > 150 ? 0 : null;
    const sides = [[], []];
    for (const entry of [...placed].sort((a, b) => a.x - b.x)) {
      // A part near the middle keeps its side while the model turns, so labels do not jump about.
      const lean = entry.item.side == null ? 0 : entry.item.side ? 24 : -24;
      entry.item.side = only ?? (entry.x + lean > middle ? 1 : 0);
      sides[entry.item.side].push(entry);
    }
    if (only != null) sides[only].length = Math.min(sides[only].length, most);
    else for (const side of [0, 1]) while (sides[side].length > most || sides[side].length > sides[1 - side].length + 3) sides[1 - side].push(side ? sides[1].shift() : sides[0].pop());
    const used = new Set();
    sides.forEach((list, side) => {
      list.sort((a, b) => a.y - b.y);
      const rows = stack(list.map((entry) => entry.y), side ? top : Math.max(top, Math.min(app.headingEdge(), bottom - (list.length - 1) * ROW)), bottom);
      const x = side ? Math.min(right - wide, Math.max(box.right + 34, middle + 60)) : Math.max(left + wide, Math.min(box.left - 34, middle - 60));
      list.forEach(({ part, item, x: px, y: py }, i) => {
        used.add(part.id);
        const y = rows[i];
        item.node.style.transform = `translate(${x}px, ${y}px) translate(${side ? '0' : '-100%'}, -50%)`;
        item.line.setAttribute('d', `M${x + (side ? -4 : 4)} ${y} H${x + (side ? -16 : 16)} L${px} ${py}`);
        item.dot.setAttribute('cx', px);
        item.dot.setAttribute('cy', py);
      });
    });
    for (const [id, item] of this.items) for (const node of [item.node, item.line, item.dot]) node.style.display = used.has(id) ? '' : 'none';
  }
}
