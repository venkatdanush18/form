/** Where a speck of gathering light is. near runs from 0, a wide ring, to 1, a tight core. Pure, so it can be tested. */
export function speck(seed, time, near) {
  const lane = (seed * 7.13) % 1, angle = seed * 6.2832 * 97 + time * (0.25 + lane * 0.5) * (1 + near), wide = (0.16 + lane * 0.84) * (1 - near * 0.62);
  const lift = Math.sin(time * 0.7 + seed * 40) * 0.05 + (((seed * 31.7) % 1) - 0.5) * (0.2 + near * 0.75);
  return { x: Math.cos(angle) * wide, y: Math.sin(angle) * wide * 0.3 - lift, back: Math.sin(angle) < 0 };
}
