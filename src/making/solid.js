// Plain geometry for printing: welded meshes, closed-surface checks, colours and laying parts on the bed.
// No drawing and no page, so all of it can be tested. Meshes are { points: Float64Array, faces: Uint32Array }.

/** Join corners that sit on the same spot, and drop triangles that collapse to a line. */
export function weld(points, faces) {
  let low = Infinity, high = -Infinity;
  for (const value of points) { if (value < low) low = value; if (value > high) high = value; }
  const grid = 1e6 / Math.max(1e-12, high - low);
  const seen = new Map(), next = new Uint32Array(points.length / 3), kept = [];
  for (let i = 0; i < next.length; i += 1) {
    const key = `${Math.round(points[i * 3] * grid)},${Math.round(points[i * 3 + 1] * grid)},${Math.round(points[i * 3 + 2] * grid)}`;
    let at = seen.get(key);
    if (at === undefined) { at = kept.length / 3; seen.set(key, at); kept.push(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]); }
    next[i] = at;
  }
  const out = [];
  for (let i = 0; i < faces.length; i += 3) { const a = next[faces[i]], b = next[faces[i + 1]], c = next[faces[i + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  return { points: Float64Array.from(kept), faces: Uint32Array.from(out) };
}

/** Edges used in one direction only. A closed surface has none. */
export function openEdges({ points, faces }) {
  const count = points.length / 3, edges = new Map();
  for (let i = 0; i < faces.length; i += 3) for (let k = 0; k < 3; k += 1) {
    const a = faces[i + k], b = faces[i + (k + 1) % 3];
    const key = a < b ? a * count + b : b * count + a;
    edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1));
  }
  const open = [];
  for (const [key, sum] of edges) if (sum) { const a = Math.floor(key / count), b = key % count; for (let n = 0; n < Math.abs(sum); n += 1) open.push(sum > 0 ? [a, b] : [b, a]); }
  return open;
}

const edgeFaces = ({ points, faces }) => {
  const count = points.length / 3, edges = new Map();
  for (let i = 0; i < faces.length; i += 1) {
    const a = faces[i], b = faces[i % 3 === 2 ? i - 2 : i + 1], key = a < b ? a * count + b : b * count + a;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push([i, a < b]);
  }
  return edges;
};
/** Edges where a surface touches itself, so more than two triangles meet. Slicers call these non-manifold. */
export const touching = (mesh) => [...edgeFaces(mesh).values()].filter((uses) => uses.length > 2).length;

/** Give each sheet of a surface that touches itself its own edge, by adding a middle point per pair of triangles. */
export function separate(mesh) {
  const points = [...mesh.points];
  let faces = mesh.faces;
  for (let pass = 0; pass < 12; pass += 1) {
    const shared = [...edgeFaces({ points, faces }).values()].filter((uses) => uses.length > 2);
    if (!shared.length) break;
    const busy = new Set(), out = [];
    for (const uses of shared) {
      if (uses.some(([i]) => busy.has(Math.floor(i / 3)))) continue; // its triangle changes in this pass, so next time
      const up = uses.filter(([, way]) => way), down = uses.filter(([, way]) => !way);
      up.slice(0, down.length).forEach(([i], n) => {
        const middle = points.length / 3, a = faces[i] * 3, b = faces[i % 3 === 2 ? i - 2 : i + 1] * 3;
        points.push((points[a] + points[b]) / 2, (points[a + 1] + points[b + 1]) / 2, (points[a + 2] + points[b + 2]) / 2);
        for (const at of [i, down[n][0]]) {
          const first = at - at % 3, [p, q, r] = [0, 1, 2].map((k) => faces[first + (at + k) % 3]);
          busy.add(first / 3);
          out.push(p, middle, r, middle, q, r);
        }
      });
    }
    if (!busy.size) break;
    faces = Uint32Array.from([...faces.filter((_, i) => !busy.has(Math.floor(i / 3))), ...out]);
  }
  return { points: Float64Array.from(points), faces };
}

/** Close each hole with a fan of triangles from its middle. Returns the same mesh when it is already closed. */
export function closeHoles(mesh) {
  const open = openEdges(mesh);
  if (!open.length) return mesh;
  const next = new Map();
  for (const [a, b] of open) { if (!next.has(b)) next.set(b, []); next.get(b).push(a); }
  const points = [...mesh.points], faces = [...mesh.faces];
  for (const start of [...next.keys()]) while (next.get(start)?.length) {
    const loop = [start];
    for (let at = next.get(start).pop(); at !== start && at !== undefined && loop.length < open.length + 1; at = next.get(at)?.pop()) loop.push(at);
    if (loop.length < 3) continue;
    const middle = [0, 1, 2].map((axis) => loop.reduce((sum, i) => sum + points[i * 3 + axis], 0) / loop.length);
    const hub = points.length / 3;
    points.push(...middle);
    loop.forEach((a, i) => faces.push(a, loop[(i + 1) % loop.length], hub));
  }
  return { points: Float64Array.from(points), faces: Uint32Array.from(faces) };
}

export function bounds(points) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) for (let axis = 0; axis < 3; axis += 1) { const value = points[i + axis]; if (value < low[axis]) low[axis] = value; if (value > high[axis]) high[axis] = value; }
  return { low, high, size: low.map((value, axis) => high[axis] - value) };
}

/** Signed volume. A negative one means that the surface is inside out. */
export function volume({ points: p, faces: f }) {
  let sum = 0;
  for (let i = 0; i < f.length; i += 3) {
    const [a, b, c] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3];
    sum += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return sum / 6;
}

export function facingOut(mesh) {
  if (volume(mesh) >= 0) return mesh;
  const faces = mesh.faces.slice();
  for (let i = 0; i < faces.length; i += 3) [faces[i + 1], faces[i + 2]] = [faces[i + 2], faces[i + 1]];
  return { points: mesh.points, faces };
}

// The six ways to set a part down. Each keeps the part's handedness, so nothing is mirrored.
const TURNS = [([x, y, z]) => [x, y, z], ([x, y, z]) => [x, -y, -z], ([x, y, z]) => [x, -z, y], ([x, y, z]) => [x, z, -y], ([x, y, z]) => [z, y, -x], ([x, y, z]) => [-z, y, x]];
export function turned(mesh, turn) {
  const points = new Float64Array(mesh.points.length);
  for (let i = 0; i < points.length; i += 3) points.set(TURNS[turn]([mesh.points[i], mesh.points[i + 1], mesh.points[i + 2]]), i);
  return { points, faces: mesh.faces };
}

/** The side that touches the bed best: a lot of flat contact and few overhangs, then a low height. */
export function bestTurn(mesh) {
  let best = 0, score = -Infinity;
  TURNS.forEach((_, turn) => {
    const { points: p, faces: f } = turned(mesh, turn);
    const { low, size } = bounds(p);
    let contact = 0, hanging = 0, total = 0;
    for (let i = 0; i < f.length; i += 3) {
      const [a, b, c] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3];
      const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const area = Math.hypot(...n);
      total += area;
      if (n[2] > -0.7 * area) continue;
      if (Math.max(p[a + 2], p[b + 2], p[c + 2]) - low[2] < size[2] * 0.01 + 1e-9) contact += area; else hanging += area;
    }
    const value = (contact * 1.5 - hanging) / total - 0.12 * size[2] / Math.max(...size);
    if (value > score + 1e-6) { score = value; best = turn; }
  });
  return best;
}

/** Rows of parts on as few beds as this simple method can manage. Items are [width, depth]. */
export function layOut(items, bed, gap = 5) {
  const order = items.map((size, i) => ({ i, size })).sort((a, b) => b.size[1] - a.size[1]);
  const plates = [], result = [];
  for (const { i, size: [w, d] } of order) {
    let spot = null;
    for (const [plate, rows] of plates.entries()) {
      for (const row of rows) if (d <= row.depth + 1e-9 && row.x + w <= bed) { spot = { plate, x: row.x, y: row.y }; row.x += w + gap; break; }
      if (spot) break;
      const y = rows.at(-1).y + rows.at(-1).depth + gap;
      if (y + d <= bed) { rows.push({ y, depth: d, x: w + gap }); spot = { plate, x: 0, y }; break; }
    }
    if (!spot) { plates.push([{ y: 0, depth: d, x: w + gap }]); spot = { plate: plates.length - 1, x: 0, y: 0 }; }
    result[i] = spot;
  }
  return { spots: result, plates: plates.length };
}

const linear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
/** Colour as the eye sees it (Oklab), so close-looking colours are grouped together. */
export function lab([r, g, b]) {
  const [x, y, z] = [r, g, b].map((value) => linear(value / 255));
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z), m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z), s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Share a few filament colours between the parts. Returns the colours and each part's index. */
export function palette(colours, weights, most) {
  const spots = colours.map(lab), apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const picked = [weights.indexOf(Math.max(...weights))];
  while (picked.length < most) {
    let best = -1, far = 0.04; // closer than this looks like the same filament
    spots.forEach((spot, i) => { const distance = Math.min(...picked.map((at) => apart(spot, spots[at]))) ; if (distance > 0.04 && distance * (0.6 + Math.min(1, weights[i] / weights[picked[0]])) > far) { far = distance * (0.6 + Math.min(1, weights[i] / weights[picked[0]])); best = i; } });
    if (best < 0) break;
    picked.push(best);
  }
  const of = spots.map((spot) => { let best = 0; picked.forEach((at, i) => { if (apart(spot, spots[at]) < apart(spot, spots[picked[best]])) best = i; }); return best; });
  const used = [...new Set(of)];
  return { colours: used.map((i) => colours[picked[i]]), of: of.map((i) => used.indexOf(i)) };
}
export const hex = (rgb) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
