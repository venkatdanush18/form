// Blades that are separate pieces have to turn around the hub they stand on, not around themselves.
export const LOOSE = /\b(?:blades?|propellers?|props?|fans?)$/i;
const minus = (a, b) => a.map((value, i) => value - b[i]);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const size = (a) => Math.sqrt(dot(a, a));
const mean = (all) => [0, 1, 2].map((i) => all.reduce((sum, item) => sum + item[i], 0) / all.length);

/** The middle of some points, the way they stretch, how long that is, and whether they form one long blade. */
export function stretch(points) {
  const centre = mean(points), spread = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const point of points) { const away = minus(point, centre); for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) spread[i][j] += away[i] * away[j]; }
  let way = [0.61, 0.53, 0.59];
  for (let pass = 0; pass < 60; pass += 1) { const next = spread.map((row) => dot(row, way)), long = size(next) || 1; way = next.map((value) => value / long); }
  const most = dot(spread.map((row) => dot(row, way)), way), all = spread[0][0] + spread[1][1] + spread[2][2];
  const along = points.map((point) => dot(minus(point, centre), way));
  return { centre, way, length: Math.max(...along) - Math.min(...along), long: most > all * 0.75 };
}

/**
 * pieces: [{ centre, way, length, long, axis, lone }]. axis is the best guess so far.
 * Returns for each piece null when it may turn around its own middle, { pivot, axis } when it stands on a hub,
 * or { still: true } when there is no telling where the hub is.
 */
export function hangOnHubs(pieces) {
  const result = pieces.map(() => null), left = new Set(pieces.map((piece, i) => (piece.long ? i : -1)).filter((i) => i >= 0));
  while (left.size) {
    // Blades of one rotor are close together. Those of the next rotor are further away.
    const [first] = left, group = [first];
    left.delete(first);
    for (let at = 0; at < group.length; at += 1) for (const i of [...left]) {
      const a = pieces[group[at]], b = pieces[i];
      if (Math.min(a.length, b.length) < Math.max(a.length, b.length) * 0.7 || size(minus(a.centre, b.centre)) > Math.max(a.length, b.length) * 1.3) continue;
      group.push(i);
      left.delete(i);
    }
    if (group.length === 1) { if (pieces[first].lone) result[first] = { still: true }; continue; }
    const pivot = mean(group.map((i) => pieces[i].centre)), arms = group.map((i) => minus(pieces[i].centre, pivot)), reach = arms.map(size);
    const even = Math.min(...reach) > Math.max(...reach) * 0.75 && group.every((i, k) => Math.abs(dot(pieces[i].way, arms[k])) > reach[k] * 0.8);
    if (!even) { for (const i of group) result[i] = { still: true }; continue; }
    // The axle is square to every blade: the side on which the blades reach least.
    const flat = [0, 1, 2].map((axis) => arms.reduce((sum, arm) => sum + arm[axis] ** 2, 0));
    const least = flat.indexOf(Math.min(...flat)), guess = pieces[first].axis;
    const axis = group.length > 2 || flat[guess] > Math.max(...flat) * 0.3 ? least : guess;
    for (const i of group) result[i] = { pivot, axis };
  }
  return result;
}
