// Reads from the shape alone whether something can turn, around which line, and whether it is a wheel or a rotor.
// Artists' models often have no part names, or only guessed ones, but a wheel still looks like a wheel.
import * as THREE from 'three';

const BINS = 48;
const at = (geometry, i) => (geometry.index ? geometry.index.getX(i) : i);

/** Eigenvectors of a symmetric 3x3 matrix, by Jacobi turns. */
function axes(m) {
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let pass = 0; pass < 24; pass += 1) {
    const [p, q] = [[0, 1], [0, 2], [1, 2]].reduce((best, pair) => (Math.abs(m[pair[0]][pair[1]]) > Math.abs(m[best[0]][best[1]]) ? pair : best));
    if (Math.abs(m[p][q]) < 1e-12 * (m[0][0] + m[1][1] + m[2][2])) break;
    const angle = 0.5 * Math.atan2(2 * m[p][q], m[q][q] - m[p][p]), c = Math.cos(angle), s = Math.sin(angle);
    for (let k = 0; k < 3; k += 1) { const a = m[k][p], b = m[k][q]; m[k][p] = c * a - s * b; m[k][q] = s * a + c * b; }
    for (let k = 0; k < 3; k += 1) { const a = m[p][k], b = m[q][k]; m[p][k] = c * a - s * b; m[q][k] = s * a + c * b; }
    for (let k = 0; k < 3; k += 1) { const a = v[k][p], b = v[k][q]; v[k][p] = c * a - s * b; v[k][q] = s * a + c * b; }
  }
  return [0, 1, 2].map((i) => ({ value: m[i][i], way: new THREE.Vector3(v[0][i], v[1][i], v[2][i]).normalize() }));
}

/** How the surface is spread around its middle, by area, so a finely modelled bolt does not pull the middle over. */
function spread(geometry) {
  const { position } = geometry.attributes, count = geometry.index ? geometry.index.count : position.count;
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], centre = [0, 0, 0], sum = [0, 0, 0];
  const [a, b, c, ab, ac] = Array.from({ length: 5 }, () => new THREE.Vector3());
  let area = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    a.fromBufferAttribute(position, at(geometry, i)); b.fromBufferAttribute(position, at(geometry, i + 1)); c.fromBufferAttribute(position, at(geometry, i + 2));
    const weight = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length();
    if (!weight) continue;
    area += weight;
    for (let j = 0; j < 3; j += 1) { sum[j] = a.getComponent(j) + b.getComponent(j) + c.getComponent(j); centre[j] += weight * sum[j] / 3; }
    for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) m[j][k] += weight / 12 * (a.getComponent(j) * a.getComponent(k) + b.getComponent(j) * b.getComponent(k) + c.getComponent(j) * c.getComponent(k) + sum[j] * sum[k]);
  }
  if (!area) return null;
  for (let j = 0; j < 3; j += 1) centre[j] /= area;
  for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) m[j][k] = m[j][k] / area - centre[j] * centre[k];
  return { centre: new THREE.Vector3(...centre), m };
}

/** How far the shape reaches in each direction around a line, and how thick it is along that line. */
function outline(geometry, centre, way) {
  const { position } = geometry.attributes, count = geometry.index ? geometry.index.count : position.count;
  const side = new THREE.Vector3(Math.abs(way.x) < 0.8 ? 1 : 0, Math.abs(way.x) < 0.8 ? 0 : 1, 0).cross(way).normalize(), up = way.clone().cross(side);
  const reach = new Float32Array(BINS), p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], point = new THREE.Vector3();
  let low = Infinity, high = -Infinity;
  const step = 3 * Math.max(1, Math.floor(count / 3 / 40000));
  for (let i = 0; i + 2 < count; i += step) {
    for (let k = 0; k < 3; k += 1) p[k].fromBufferAttribute(position, at(geometry, i + k)).sub(centre);
    for (let k = 0; k < 3; k += 1) for (let part = 0; part < 4; part += 1) {
      point.copy(p[k]).lerp(p[(k + 1) % 3], part / 4);
      const along = point.dot(way), x = point.dot(side), y = point.dot(up);
      low = Math.min(low, along); high = Math.max(high, along);
      const bin = Math.floor((Math.atan2(y, x) / (Math.PI * 2) + 1) * BINS) % BINS;
      reach[bin] = Math.max(reach[bin], Math.hypot(x, y));
    }
  }
  return { reach, low, high };
}

/**
 * What a piece looks like to something that wants to turn it: { way, centre, radius, width, round, blades }.
 * round: its edge is a circle. blades: it repeats that many times in a turn. null when it would wobble.
 * likely is the direction expected from its name, needed only for a shape with two sides, such as a propeller.
 */
export function turning(geometry, likely = null) {
  const shape = spread(geometry);
  if (!shape) return null;
  const found = axes(shape.m.map((row) => [...row])).sort((a, b) => a.value - b.value), [small, middle, large] = found;
  const tries = [];
  if (middle.value > large.value * 0.88 && small.value < middle.value * 0.92) tries.push(small.way);
  if (small.value > middle.value * 0.88 && large.value > middle.value * 1.08) tries.push(large.way);
  if (likely) tries.push(found.map(({ way }) => way).sort((a, b) => Math.abs(b.dot(likely)) - Math.abs(a.dot(likely)))[0]);
  let best = null;
  for (const way of tries) {
    const { reach, low, high } = outline(geometry, shape.centre, way), radius = Math.max(...reach);
    if (!radius) continue;
    const width = high - low, base = { way: way.clone(), centre: shape.centre, radius, width };
    if (Math.min(...reach) > radius * 0.92) { best = { ...base, round: true, blades: 0 }; break; }
    for (const blades of [3, 4, 6, 8, 12, 2]) {
      if (blades === 2 && !likely) continue;
      const shift = BINS / blades;
      let off = 0;
      for (let i = 0; i < BINS; i += 1) off += Math.abs(reach[i] - reach[(i + shift) % BINS]);
      if (off / BINS < radius * 0.09) { best ||= { ...base, round: false, blades }; break; }
    }
  }
  if (!best) return null;
  const { way } = best, most = [way.x, way.y, way.z].reduce((top, value, i, all) => (Math.abs(value) > Math.abs(all[top]) ? i : top), 0);
  if (way.getComponent(most) < 0) way.negate();
  best.axis = most;
  return best;
}

const apart = (a, b, way) => { const gap = b.clone().sub(a), along = gap.dot(way); return { along: Math.abs(along), across: Math.sqrt(Math.max(0, gap.lengthSq() - along * along)) }; };

/**
 * Wheels nobody named. pieces: [{ shape, low, ... }] in the model's own space, y up. ground: where the model stands.
 * Returns groups of pieces: the wheel and what turns inside it, such as its rim. A wheel never stands alone.
 */
export function findWheels(pieces, ground, height) {
  const discs = pieces.filter(({ shape, low }) => shape?.round && Math.abs(shape.way.y) < 0.2 && shape.width < shape.radius * 1.7 && shape.width > shape.radius * 0.06
    && shape.radius > height * 0.02 && Math.abs(low - ground) < Math.max(height * 0.02, shape.radius * 0.16));
  const wheels = [];
  for (const disc of [...discs].sort((a, b) => b.shape.radius - a.shape.radius)) {
    if (wheels.some((wheel) => { const gap = apart(wheel.shape.centre, disc.shape.centre, wheel.shape.way); return gap.across < wheel.shape.radius * 0.3 && gap.along < wheel.shape.width; })) continue;
    wheels.push(disc);
  }
  const paired = wheels.filter((wheel) => wheels.some((other) => other !== wheel && Math.abs(other.shape.way.dot(wheel.shape.way)) > 0.96 && other.shape.radius > wheel.shape.radius * 0.4 && other.shape.radius < wheel.shape.radius * 2.5));
  return paired.map((wheel) => [wheel, ...pieces.filter((piece) => {
    if (piece === wheel || !piece.shape || Math.abs(piece.shape.way.dot(wheel.shape.way)) < 0.98 || piece.shape.radius > wheel.shape.radius * 1.03) return false;
    const gap = apart(wheel.shape.centre, piece.shape.centre, wheel.shape.way);
    return gap.across < wheel.shape.radius * 0.06 && gap.along < wheel.shape.width * 0.8 && piece.shape.width < wheel.shape.width * 1.6;
  })]);
}

/** Spokes, valves and hubs: pieces of the wheel's own part that lie wholly inside it, so they go round with it. */
export function insideWheel(wheel, pieces) {
  const { way, centre, radius, width } = wheel.shape, point = new THREE.Vector3();
  return pieces.filter((piece) => {
    if (piece.id !== wheel.id) return false;
    const { position } = piece.geometry.attributes, count = piece.geometry.index ? piece.geometry.index.count : position.count;
    for (let i = 0; i < count; i += 1) {
      point.fromBufferAttribute(position, at(piece.geometry, i)).add(piece.home).sub(centre);
      const along = point.dot(way);
      if (Math.abs(along) > width || point.lengthSq() - along * along > radius * radius) return false;
    }
    return true;
  });
}

/**
 * Rotors nobody named, for things that are known to have one. A rotor is flat and either one star-shaped or two-sided
 * piece, or blades set evenly around a hub. Returns [{ items, pivot, way }] in the model's own space.
 */
export function findRotors(pieces, height) {
  const round = pieces.filter(({ shape }) => shape?.round), rotors = [];
  const hub = (pivot, way, reach) => round.some(({ shape }) => Math.abs(shape.way.dot(way)) > 0.95 && shape.radius < reach * 0.6 && shape.radius > reach * 0.02 && apart(pivot, shape.centre, way).across < reach * 0.07 && apart(pivot, shape.centre, way).along < reach);
  const blades = [];
  for (const piece of pieces) {
    if (piece.shape?.round) continue;
    if (piece.shape?.blades > 2 && piece.shape.width < piece.shape.radius * 0.8 && piece.shape.radius > height * 0.05) { rotors.push({ items: [piece], pivot: piece.shape.centre, way: piece.shape.way, reach: piece.shape.radius }); continue; }
    const shape = spread(piece.geometry);
    if (!shape) continue;
    const [thin, broad, long] = axes(shape.m.map((row) => [...row])).sort((a, b) => a.value - b.value);
    // Long and flat: the spread along it is far greater than across it, and it is thinner still.
    if (long.value < broad.value * 5 || broad.value < thin.value * 2.5 || Math.sqrt(long.value) < height * 0.035) continue;
    const centre = shape.centre.clone().add(piece.home);
    blades.push({ piece, centre, way: long.way, flat: thin.way, length: Math.sqrt(long.value * 12) });
  }
  // Blades that belong together are alike, lie in one plane and point at one hub.
  const left = new Set(blades);
  for (const first of blades) {
    if (!left.has(first)) continue;
    const alike = [...left].filter((item) => Math.abs(item.length / first.length - 1) < 0.12 && Math.abs(item.flat.dot(first.flat)) > 0.8 && apart(first.centre, item.centre, first.flat).along < first.length * 0.2);
    const options = [];
    for (const { shape } of round) {
      if (Math.abs(shape.way.dot(first.flat)) < 0.85 || shape.radius > first.length * 0.6) continue;
      const set = alike.filter((item) => { const arm = item.centre.clone().sub(shape.centre); arm.addScaledVector(shape.way, -arm.dot(shape.way)); const far = arm.length(); return far > item.length * 0.3 && far < item.length * 1.1 && Math.abs(arm.dot(item.way)) > far * 0.93 && Math.abs(item.centre.clone().sub(shape.centre).dot(shape.way)) < item.length; });
      // One blade can be several layers. Each side of the hub counts once, or the layers would pull the middle over.
      const sides = [];
      for (const item of set) {
        const arm = item.centre.clone().sub(shape.centre).normalize(), side = sides.find((other) => other.arm.dot(arm) > 0.96);
        if (side) { side.sum.add(item.centre); side.count += 1; } else sides.push({ arm, sum: item.centre.clone(), count: 1 });
      }
      if (sides.length < 2) continue;
      const middle = sides.reduce((sum, side) => sum.addScaledVector(side.sum, 1 / side.count), new THREE.Vector3()).divideScalar(sides.length);
      if (set.length > 1 && set.includes(first) && apart(shape.centre, middle, shape.way).across < first.length * 0.08) options.push({ set, way: shape.way, pivot: middle });
    }
    const best = options.sort((a, b) => b.set.length - a.set.length)[0];
    if (!best) {
      // One piece with a blade on each side of the hub.
      const two = turning(first.piece.geometry, first.flat);
      if (two?.blades === 2 && Math.abs(two.way.dot(first.flat)) > 0.95 && hub(first.centre, first.flat, two.radius)) rotors.push({ items: [first.piece], pivot: first.centre, way: first.flat, reach: two.radius });
      continue;
    }
    best.set.forEach((item) => left.delete(item));
    rotors.push({ items: best.set.map((item) => item.piece), pivot: best.pivot, way: best.way, reach: first.length * 1.1 });
  }
  const largest = Math.max(0, ...rotors.map(({ reach }) => reach));
  return rotors.filter(({ reach }) => reach > largest * 0.25);
}

/**
 * Broad blades, as on a table fan: solid leaves set evenly around one line, each reaching from near the hub to the same
 * distance. The wires of a cage lie in the same place but are mostly holes. Same result as findRotors().
 */
export function findBroadBlades(pieces, height) {
  const lines = [], rotors = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const { shape } of pieces) {
    if (!shape?.round || shape.radius < height * 0.015) continue;
    if (!lines.some((line) => Math.abs(line.way.dot(shape.way)) > 0.99 && apart(line.centre, shape.centre, line.way).across < height * 0.015)) lines.push({ centre: shape.centre, way: shape.way });
  }
  for (const { centre, way } of lines.slice(0, 40)) {
    const u = new THREE.Vector3(way.y, way.z, way.x).cross(way).normalize(), v = way.clone().cross(u), leaves = [];
    for (const piece of pieces) {
      if (piece.shape?.round) continue;
      const { position } = piece.geometry.attributes, { index } = piece.geometry, count = index ? index.count : position.count;
      if (count > 90000) continue;
      const spots = [];
      let area = 0, whole = 0, x = 0, y = 0, near = Infinity, far = 0, low = Infinity, high = -Infinity;
      const flat = (at, to) => { to.fromBufferAttribute(position, index ? index.getX(at) : at).add(piece.home).sub(centre); const up = to.dot(way); low = Math.min(low, up); high = Math.max(high, up); to.set(to.dot(u), to.dot(v), 0); const out = to.length(); near = Math.min(near, out); far = Math.max(far, out); spots.push([to.x, to.y]); };
      for (let i = 0; i + 2 < count; i += 3) {
        const corner = (k) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k), p = corner(0);
        whole += corner(1).sub(p).cross(corner(2).sub(p)).length() / 4;
        flat(i, a); flat(i + 1, b); flat(i + 2, c);
        const part = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 4; // a leaf has two sides
        area += part; x += part * (a.x + b.x + c.x) / 3; y += part * (a.y + b.y + c.y) / 3;
      }
      // A tail fin stands edge-on to the line it sits around. A blade faces along it.
      if (area < whole * 0.35) continue;
      if (!area || far < height * 0.08 || near > far * 0.5 || high - low > far * 0.6) continue;
      x /= area; y /= area;
      const out = Math.hypot(x, y), around = outlineArea(spots);
      // A leaf with only one side drawn has half the area.
      if (out < far * 0.3 || out > far * 0.85 || area < around * 0.3) continue;
      leaves.push({ piece, angle: Math.atan2(y, x), out, far, low, high, around });
    }
    for (const first of leaves) {
      const alike = leaves.filter((item) => Math.abs(item.far / first.far - 1) < 0.15 && Math.abs(item.out / first.out - 1) < 0.3 && item.low < first.high && item.high > first.low && item.around > first.around * 0.5 && item.around < first.around * 2).sort((p, q) => p.angle - q.angle);
      // One blade can be several layers, such as a front and a back. They count as one.
      const angles = alike.map(({ angle }) => angle).filter((angle, k, all) => !k || angle - all[k - 1] > 0.2);
      if (angles.length > 1 && angles[0] + Math.PI * 2 - angles.at(-1) < 0.2) angles.pop();
      if (angles.length < 3 || angles.length > 9) continue;
      const step = Math.PI * 2 / angles.length;
      if (angles.some((angle, k) => Math.abs((k ? angle - angles[k - 1] : angle + Math.PI * 2 - angles.at(-1)) - step) > step * 0.2)) continue;
      if (!rotors.some((rotor) => rotor.items.some((item) => alike.some(({ piece }) => piece === item)))) rotors.push({ items: alike.map(({ piece }) => piece), pivot: centre, way, reach: first.far });
    }
  }
  return rotors;
}

/** The area inside a line drawn around all the points. */
function outlineArea(points) {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]), cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const half = (list) => { const line = []; for (const point of list) { while (line.length > 1 && cross(line.at(-2), line.at(-1), point) <= 0) line.pop(); line.push(point); } return line.slice(0, -1); };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return Math.abs(hull.reduce((sum, [x, y], i) => { const [nx, ny] = hull[(i + 1) % hull.length]; return sum + x * ny - nx * y; }, 0)) / 2;
}
