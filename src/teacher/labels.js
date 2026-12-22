// Names beside the model with a line to each part. Labels sit in two columns, so they never overlap.
import { isGuess } from './names.js';
import * as THREE from 'three';
import { Visible } from './visible.js';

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
    this.visible = new Visible(app);
    this.seeThrough = () => false;
    this.tag = document.querySelector('#focusLabel');
  }

  set(value) {
    this.on = value;
    try { localStorage.setItem('form-labels', value ? 'on' : 'off'); } catch (error) { /* the setting is optional */ }
    if (!value) this.layer.hidden = true;
  }

  forget() { for (const item of this.items.values()) { item.node.remove(); item.line.remove(); item.dot.remove(); } this.items.clear(); this.focus = null; this.visible.forget(); }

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
    const point = new THREE.Vector3(), meshes = [];
    group.updateWorldMatrix(true, true);
    const inverse = group.matrixWorld.clone().invert();
    group.traverse((mesh) => { if (mesh.isMesh && !mesh.userData.isHologramShell && !mesh.userData.formHelper) meshes.push([mesh, inverse.clone().multiply(mesh.matrixWorld)]); });
    const each = (run) => { for (const [mesh, matrix] of meshes) { const position = mesh.geometry.attributes.position, step = Math.max(1, Math.floor(position.count / 1500)); for (let i = 0; i < position.count; i += step) run(point.fromBufferAttribute(position, i).applyMatrix4(matrix)); } };
    const points = [];
    each((item) => points.push(item.clone()));
    // The average point, not the middle of the box: that is the hub of a three-bladed rotor.
    const centre = points.reduce((sum, item) => sum.add(item), new THREE.Vector3()).divideScalar(points.length || 1);
    points.sort((a, b) => a.distanceToSquared(centre) - b.distanceToSquared(centre));
    // A few spares further out, for when the closest point has been cut away.
    return points.filter((item, i) => i === 0 || i % Math.max(1, Math.floor(points.length / 90)) === 0);
  }

  /** Where on screen a part's label should point, and whether the part itself can be seen there. */
  spot(part, width, height, looked) {
    const { app } = this, item = this.item(part), group = app.geometryById.get(part.id), point = new THREE.Vector3();
    const project = (candidate) => {
      group.localToWorld(point.copy(candidate));
      if (app.isCut(point)) return null;
      point.project(app.camera);
      return point.z > 1 ? null : { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
    };
    const sees = (candidate) => { const at = project(candidate); return at && this.visible.shows(part.id, at.x, at.y) ? at : null; };
    if (looked || !item.at) {
      // Keep the same point while it can be seen, so lines do not jump about.
      if (!(item.at && !item.inside && sees(item.at))) {
        const seen = item.anchor.find(sees);
        item.inside = !seen;
        item.at = seen || item.anchor.find(project);
      }
    }
    const at = item.at && project(item.at);
    return at && { item, x: at.x * width, y: at.y * height };
  }

  /** The name of the chosen part, when the other labels are off. It sits on the part itself. */
  placeTag(width, height, looked) {
    const part = this.app.components.find((item) => item.id === this.app.selected());
    if (!part || !this.tag || this.tag.classList.contains('hidden')) return;
    const spot = this.app.geometryById.get(part.id)?.visible && this.spot(part, width, height, looked);
    this.tag.style.visibility = spot ? '' : 'hidden';
    if (!spot) return;
    this.tag.classList.toggle('is-inside', spot.item.inside);
    this.tag.style.left = `${Math.round(spot.x)}px`;
    this.tag.style.top = `${Math.round(spot.y)}px`;
  }

  /** hidden is true during a quiz, when names would give the answers away. */
  tick(hidden = false) {
    const { app } = this;
    const show = this.on && !hidden && app.components.length > 1 && !app.busy();
    this.layer.hidden = !show;
    if (!app.components.length || app.busy()) return;
    const stage = this.layer.parentElement;
    const looked = this.visible.look(stage.clientWidth || 1, stage.clientHeight || 1, this.seeThrough());
    if (!show) { this.placeTag(stage.clientWidth, stage.clientHeight, looked); return; }
    const width = this.layer.clientWidth, height = this.layer.clientHeight;
    if (!width) return;
    const narrow = width < 760;
    this.layer.classList.toggle('is-narrow', narrow);
    const [left, right, top, bottom] = [app.leftEdge(), width - app.rightEdge(), narrow ? 150 : 96, height - Math.max(app.bottomEdge(), narrow ? 210 : 170)];
    // The chosen part's name is at the bottom left. The note about speed is at the bottom right while the model runs.
    const lows = [narrow ? bottom : bottom - 18, narrow ? bottom : Math.min(bottom, app.noteTop() - 24)];
    // The title fills the top left corner, so fewer names fit on that side.
    const room = lows.map((low, side) => Math.max(1, Math.floor((low - (side ? top : Math.max(top, app.headingEdge()))) / ROW) + 1));
    const focus = this.focus?.length ? new Set(this.focus) : null;
    const parts = app.components.filter((part) => !part.userHidden && !/^Unidentified part\b/.test(part.name) && app.geometryById.get(part.id)?.visible && (!focus || focus.has(part.id)))
      .sort((a, b) => this.score(b) - this.score(a)).slice(0, Math.min(narrow ? 6 : 16, room[0] + room[1]));
    const placed = [];
    for (const part of parts) {
      if (isGuess(part) && !this.guesses) continue; // these are sorted last, so they take no room
      const spot = this.spot(part, width, height, looked);
      if (spot) placed.push({ part, ...spot });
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
    if (only != null) sides[only].length = Math.min(sides[only].length, room[only]);
    else for (const side of [0, 1]) while ((sides[side].length > room[side] || sides[side].length > sides[1 - side].length + 3) && sides[1 - side].length < room[1 - side]) sides[1 - side].push(side ? sides[1].shift() : sides[0].pop());
    const used = new Set();
    sides.forEach((list, side) => {
      list.sort((a, b) => a.y - b.y);
      const rows = stack(list.map((entry) => entry.y), side ? top : Math.max(top, Math.min(app.headingEdge(), lows[side] - (list.length - 1) * ROW)), lows[side]);
      const x = side ? Math.min(right - wide, Math.max(box.right + 34, middle + 60)) : Math.max(left + wide, Math.min(box.left - 34, middle - 60));
      list.forEach(({ part, item, x: px, y: py }, i) => {
        used.add(part.id);
        const y = rows[i];
        item.node.style.transform = `translate(${x}px, ${y}px) translate(${side ? '0' : '-100%'}, -50%)`;
        item.line.setAttribute('d', `M${x + (side ? -4 : 4)} ${y} H${x + (side ? -16 : 16)} L${px} ${py}`);
        for (const node of [item.node, item.line, item.dot]) node.classList.toggle('is-inside', !!item.inside);
        if (isGuess(part)) { item.node.textContent = `${part.name}?`; item.node.title = 'The local AI guessed this name from a picture, so it may be wrong.'; }
        else item.node.title = item.inside ? `${part.name} is inside or behind another part. Use Inside or Explode to see it.` : part.name;
        item.dot.setAttribute('cx', px);
        item.dot.setAttribute('cy', py);
      });
    });
    for (const [id, item] of this.items) for (const node of [item.node, item.line, item.dot]) node.style.display = used.has(id) ? '' : 'none';
  }
}
