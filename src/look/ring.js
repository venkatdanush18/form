// Where the round buttons stand: on an ellipse on the floor around the object.
/** The first button is at the back left and the last at the back right. Those near the front are bigger. */
export function ringAngles(count) {
  if (count < 2) return [90];
  if (count < 5) return Array.from({ length: count }, (_, i) => 156 - (132 / (count - 1)) * i);
  // The two at the back stand well above their neighbours, so no button covers the name of another.
  return Array.from({ length: count }, (_, i) => (i === 0 ? 212 : i === count - 1 ? -32 : 168 - (156 / (count - 3)) * (i - 1)));
}

/** left and right are the widths taken by open panels. */
export function ringLayout({ width, height, left = 0, right = 0, count }) {
  const free = width - left - right;
  if (width < 900 || height < 560 || free < 760) return { flat: true, free, cx: left + free / 2, cy: height - 190, rx: 0, ry: 0, discs: [] };
  const rx = Math.min(640, free * 0.415), ry = Math.min(185, rx * 0.29, height * 0.17), scale = Math.max(0.62, Math.min(1, rx / 600));
  const cx = left + free / 2, few = count < 5 ? 1.36 : 1; // few buttons can be big
  const cy = height - ry - (few > 1 ? 104 : 92) * scale - (width < 1500 ? 58 : 14); // More stands below the ring in a smaller window
  const discs = ringAngles(count).map((angle) => {
    const a = angle * Math.PI / 180;
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), size: (76 + 24 * Math.sin(a)) * few * scale };
  });
  return { flat: false, free, cx, cy, rx, ry, discs };
}
