// Where things are in the background. No drawing here, so it can be tested on its own.

/** The same "random" numbers every time, so the sky does not change between visits. */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Keep a place between -wide/2 and wide/2: what leaves on one side comes back on the other. */
export const wrap = (value, wide) => ((value % wide) + wide) % wide - wide / 2;

/** Stars of a two-armed spiral galaxy: a warm round middle, and blue arms that follow a logarithmic spiral. */
export function spiral(count, random, size = 21) {
  const spread = () => (random() + random() + random()) / 1.5 - 1;
  return Array.from({ length: count }, (_, i) => {
    const middle = i < count * 0.28, far = middle ? random() ** 2 * 0.3 : 0.12 + random() ** 0.8 * 0.88;
    const angle = middle ? random() * Math.PI * 2 : Math.log(far / 0.1) * 2.5 + (i % 2) * Math.PI + spread() * (0.55 - far * 0.2);
    const pink = !middle && random() > 0.94, dim = (middle ? 0.5 : 0.62 * (1 - far * 0.6)) * (0.5 + random());
    return {
      at: [Math.cos(angle) * far * size, spread() * size * (middle ? 0.09 * (1 - far * 2) : 0.018), Math.sin(angle) * far * size],
      tint: (middle ? [1, 0.8, 0.56] : pink ? [1, 0.45, 0.6] : [0.55, 0.74, 1]).map((value) => value * dim),
      size: 1.4 + random() ** 4 * 3.2, phase: random() * 10,
    };
  });
}

/** A few things out of many, in a random order. */
export function pick(list, count, random) {
  const left = [...list], chosen = [];
  while (left.length && chosen.length < count) chosen.push(...left.splice(Math.floor(random() * left.length), 1));
  return chosen;
}
