// The cloth over an object that is being made. It is a real sheet of threads that hangs, folds and slides by itself,
// over any shape at all: the shape is only a map of heights seen from above. No drawing here, so it can be tested.

/** Exact distance to the nearest marked cell along one line of cells (Felzenszwalb and Huttenlocher). */
function spread(line, count, out, spots, edges) {
  let k = 0;
  spots[0] = 0; edges[0] = -1e20; edges[1] = 1e20;
  for (let q = 1; q < count; q += 1) {
    let s;
    do { const p = spots[k]; s = (line[q] + q * q - line[p] - p * p) / (2 * q - 2 * p); } while (s <= edges[k] && (k -= 1) >= 0);
    k += 1;
    spots[k] = q; edges[k] = s; edges[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < count; q += 1) { while (edges[k + 1] < q) k += 1; const p = spots[k]; out[q] = (q - p) * (q - p) + line[p]; }
}

const ROUND = 0.19; // a tip or an edge under the cloth is at least this round, or it would go between two threads

/** A solid shape under the cloth, from a square map of heights. half is half the width of the map. Knows how far any point is from it. */
export class Shape {
  constructor(heights, count, half) {
    const cell = this.cell = (2 * half) / count, high = Math.max(cell, ...heights);
    // Thin and rough things become a little thicker and rounder, so that the cloth hangs in folds and nothing pokes through.
    const wideBy = Math.ceil(ROUND / cell), margin = this.margin = wideBy + 4, tips = [];
    for (let z = -wideBy; z <= wideBy; z += 1) for (let x = -wideBy; x <= wideBy; x += 1) { const off = Math.hypot(x, z) * cell; if (off < ROUND) tips.push(x, z, ROUND - Math.sqrt(ROUND * ROUND - off * off)); }
    this.high = high;
    this.wide = count + 2 * margin;
    this.tall = Math.ceil(high / cell) + margin;
    this.edge = half + margin * cell;
    const { wide, tall } = this, total = wide * wide * tall, outside = new Float32Array(total), inside = new Float32Array(total);
    const soft = new Float32Array(wide * wide);
    for (let z = 0; z < count; z += 1) for (let x = 0; x < count; x += 1) {
      const height = heights[z * count + x];
      if (height > 0) for (let i = 0; i < tips.length; i += 3) { const to = (z + margin + tips[i + 1]) * wide + x + margin + tips[i]; soft[to] = Math.max(soft[to], height - tips[i + 2]); }
    }
    for (let z = 0; z < wide; z += 1) for (let x = 0; x < wide; x += 1) {
      const height = soft[z * wide + x];
      for (let y = 0; y < tall; y += 1) { const solid = height > 0 && (y + 0.5) * cell < height, i = (z * tall + y) * wide + x; outside[i] = solid ? 0 : 1e10; inside[i] = solid ? 1e10 : 0; }
    }
    const most = Math.max(wide, tall), line = new Float64Array(most), out = new Float64Array(most), spots = new Int32Array(most), edges = new Float64Array(most + 1);
    for (const field of [outside, inside]) {
      for (const [count1, step1, count2, step2, count3, step3] of [[wide, 1, tall, wide, wide, wide * tall], [tall, wide, wide, 1, wide, wide * tall], [wide, wide * tall, wide, 1, tall, wide]]) {
        for (let a = 0; a < count2; a += 1) for (let b = 0; b < count3; b += 1) {
          const start = a * step2 + b * step3;
          for (let i = 0; i < count1; i += 1) line[i] = field[start + i * step1];
          spread(line, count1, out, spots, edges);
          for (let i = 0; i < count1; i += 1) field[start + i * step1] = out[i];
        }
      }
    }
    this.far = outside;
    this.tops = soft;
    for (let i = 0; i < total; i += 1) outside[i] = (Math.min(1e4, Math.sqrt(outside[i])) - Math.min(1e4, Math.sqrt(inside[i]))) * cell;
  }

  /** How high the shape is at one place. */
  top(x, z) {
    const { wide, cell, edge } = this, ix = Math.floor((x + edge) / cell), iz = Math.floor((z + edge) / cell);
    return ix >= 0 && iz >= 0 && ix < wide && iz < wide ? this.tops[iz * wide + ix] : 0;
  }

  /** How far a point is from the shape. Below zero is inside. */
  distance(x, y, z) {
    const { wide, tall, cell, edge, far, margin } = this, fx = (x + edge) / cell - 0.5, fy = Math.max(0, y / cell - 0.5), fz = (z + edge) / cell - 0.5;
    if (!(fx >= 0 && fz >= 0 && fx < wide - 1 && fz < wide - 1 && fy < tall - 1)) return cell * margin;
    const ix = fx | 0, iy = fy | 0, iz = fz | 0, tx = fx - ix, ty = fy - iy, tz = fz - iz, i = (iz * tall + iy) * wide + ix, up = wide, deep = wide * tall;
    const a = far[i] + (far[i + 1] - far[i]) * tx, b = far[i + up] + (far[i + up + 1] - far[i + up]) * tx, c = far[i + deep] + (far[i + deep + 1] - far[i + deep]) * tx, d = far[i + deep + up] + (far[i + deep + up + 1] - far[i + deep + up]) * tx;
    const near = a + (b - a) * ty;
    return near + (c + (d - c) * ty - near) * tz;
  }
}

const STEP = 1 / 60;

export class Cloth {
  /** count threads each way. */
  constructor(count = 60) {
    this.count = count;
    this.at = new Float32Array(count * count * 3);
    this.was = new Float32Array(count * count * 3);
    this.gap = 0.045; // how thick the cloth is, with the air under it
    this.grip = 0.35; // how much it holds on to what it touches
    this.keep = 0.985; // how much of its speed it keeps. The air takes the rest
    this.lift = 1; // below 1, it is not thrown up by something that grows under it
    this.passes = 9;
    this.held = null;
    this.time = 0;
    this.wind = 0;
    this.shapes = [];
    this.mix = 1;
    // Neighbours along the threads, across them, and two apart, which keeps the folds round. Threads far apart are tied as
    // well, so that the whole cloth hangs from one tip without stretching.
    const pairs = [];
    const join = (dx, dz, kind) => { for (let z = 0; z < count; z += 1) for (let x = 0; x < count; x += 1) if (x + dx >= 0 && x + dx < count && z + dz < count) pairs.push(z * count + x, (z + dz) * count + x + dx, kind); };
    join(1, 0, 0); join(0, 1, 1); join(1, 1, 2); join(-1, 1, 2); join(2, 0, 3); join(0, 2, 4);
    this.ties = [];
    for (const far of [5, 14]) { const kind = 3 + 2 * this.ties.push(far); join(far, 0, kind); join(0, far, kind + 1); }
    this.pairs = Int32Array.from(pairs);
  }

  /** The cloth is as large as the thing needs: over the top and down both sides. */
  size(wide, deep) { this.wide = wide; this.deep = deep; }

  static fitting(shape, sizeX, sizeZ) { return [sizeX + 2 * shape.high + 0.1, sizeZ + 2 * shape.high + 0.1]; }

  /** Hold the cloth flat above the shape, a little uneven, so that it falls in folds. */
  above(shape, height = shape.high + 0.25) {
    const { count, at } = this;
    this.shapes = [shape];
    this.mix = 1;
    for (let z = 0; z < count; z += 1) for (let x = 0; x < count; x += 1) {
      const i = (z * count + x) * 3, u = x / (count - 1) - 0.5, v = z / (count - 1) - 0.5;
      at[i] = u * this.wide; at[i + 2] = v * this.deep;
      at[i + 1] = height + 0.05 * Math.sin(u * 23 + v * 9) + 0.05 * Math.cos(v * 19 - u * 7);
    }
    this.was.set(at);
  }

  /** From now on the thing under the cloth turns into another shape. mix goes from 0 to 1. */
  onto(shape) { this.shapes = [this.shapes.at(-1), shape]; this.mix = 0; }

  top(x, z) { const { shapes: [one, two], mix } = this; return two ? one.top(x, z) * (1 - mix) + two.top(x, z) * mix : one.top(x, z); }

  distance(x, y, z) {
    const { shapes: [one, two], mix } = this;
    if (!two || mix <= 0) return one.distance(x, y, z);
    return mix >= 1 ? two.distance(x, y, z) : one.distance(x, y, z) * (1 - mix) + two.distance(x, y, z) * mix;
  }

  /** Someone takes the edge on one side (x: 1 or -1, z: 1 or -1, one of them 0) and walks away with it. */
  hold(x, z) {
    const { count } = this, list = [], last = count - 1;
    for (let i = Math.round(count * 0.2); i < count * 0.8; i += 1) list.push(x ? i * count + (x > 0 ? last : 0) : (z > 0 ? last : 0) * count + i);
    this.held = { list, start: list.flatMap((i) => [...this.at.subarray(i * 3, i * 3 + 3)]) };
  }

  /** Where the held edge is now, measured from where it was taken. */
  carry(x, y, z) { this.held.move = [x, y, z]; }

  step() {
    const { at, was, pairs, count, gap, held } = this, many = count * count, fall = -9.8 * STEP * STEP;
    this.time += STEP;
    const cellX = this.wide / (count - 1), cellZ = this.deep / (count - 1), long = [cellX, cellZ, Math.hypot(cellX, cellZ), cellX * 2, cellZ * 2, ...this.ties.flatMap((far) => [cellX * far, cellZ * far])], pull = [1, 1, 0.12, 0.05, 0.05, 1, 1, 1, 1];
    const gust = this.wind * STEP * STEP;
    for (let i = 0; i < many * 3; i += 3) {
      const push = gust ? gust * (0.6 + 0.4 * Math.sin(this.time * 5 + at[i + 2] * 2.2)) * Math.sin(at[i] * 1.4 - this.time * 3.4 + at[i + 1]) : 0;
      for (let k = 0; k < 3; k += 1) { const now = at[i + k], move = (now - was[i + k]) * this.keep, speed = Math.max(-0.35, Math.min(0.35, k === 1 && move > 0 ? move * this.lift : move)); was[i + k] = now; at[i + k] = now + speed + (k === 1 ? fall : push * (k ? 0.6 : 1)); }
    }
    for (let pass = 0; pass < this.passes; pass += 1) {
      for (let p = 0; p < pairs.length; p += 3) {
        const a = pairs[p] * 3, b = pairs[p + 1] * 3, kind = pairs[p + 2], x = at[b] - at[a], y = at[b + 1] - at[a + 1], z = at[b + 2] - at[a + 2], now = Math.sqrt(x * x + y * y + z * z) || 1e-6;
        if (kind > 4 ? now < long[kind] : kind > 2 && now > long[kind]) continue; // folds only push back, and ties only pull
        const half = (now - long[kind]) / now * 0.5 * pull[kind];
        at[a] += x * half; at[a + 1] += y * half; at[a + 2] += z * half;
        at[b] -= x * half; at[b + 1] -= y * half; at[b + 2] -= z * half;
      }
      if (held?.move) held.list.forEach((i, k) => { for (let c = 0; c < 3; c += 1) at[i * 3 + c] = held.start[k * 3 + c] + held.move[c]; });
      if (pass % 3 === 2) this.touch();
    }
    for (let i = 1; i < many * 3; i += 3) if (at[i] < gap * 0.4) { at[i] = gap * 0.4; const hold = held ? 0.2 : this.time < 1.6 ? 0.06 : 0.6; // it slides in over the floor while it falls, and then lies still
      was[i - 1] += (at[i - 1] - was[i - 1]) * hold; was[i + 1] += (at[i + 1] - was[i + 1]) * hold; }
  }

  /** Nothing goes through the shape. */
  touch() {
    const { at, was, gap, grip } = this, many = this.count * this.count * 3, e = this.shapes[0].cell * 0.5;
    for (let i = 0; i < many; i += 3) {
      const x = at[i], y = at[i + 1], z = at[i + 2], far = this.distance(x, y, z);
      if (far >= gap) continue;
      let nx = this.distance(x + e, y, z) - this.distance(x - e, y, z), ny = this.distance(x, y + e, z) - this.distance(x, y - e, z), nz = this.distance(x, y, z + e) - this.distance(x, y, z - e);
      const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      let out = Math.min(gap - far, 0.12);
      nx /= size; ny /= size; nz /= size;
      // Near the top of a tip the cloth is carried, not pushed aside, or the tip would come out between two threads.
      const under = this.top(x, z) - y;
      if (under > -gap && under < 0.4) { nx = 0; nz = 0; ny = 1; out = under + gap; was[i + 1] = Math.max(was[i + 1], y + out); }
      at[i] += nx * out; at[i + 1] += ny * out; at[i + 2] += nz * out;
      // Rubbing slows only the movement along the surface.
      const mx = at[i] - was[i], my = at[i + 1] - was[i + 1], mz = at[i + 2] - was[i + 2], away = mx * nx + my * ny + mz * nz;
      was[i] += (mx - away * nx) * grip; was[i + 1] += (my - away * ny) * grip; was[i + 2] += (mz - away * nz) * grip;
    }
  }
}

/** What stands under the cloth before FORM knows the object: a plain, rounded thing that gives nothing away. */
export function unknownShape(count = 44, half = 1.75) {
  const heights = new Float32Array(count * count);
  for (let i = 0; i < heights.length; i += 1) {
    const x = ((i % count) + 0.5) / count * 2 - 1, z = (Math.floor(i / count) + 0.5) / count * 2 - 1;
    const body = Math.abs(x / 0.74) ** 3 + Math.abs(z / 0.6) ** 3, top = Math.hypot((x + 0.12) / 0.42, z / 0.4);
    heights[i] = body < 1 ? 1.25 * (1 - body * 0.16) + 0.75 * Math.sqrt(Math.max(0, 1 - top * top)) : 0;
  }
  return new Shape(heights, count, half);
}
