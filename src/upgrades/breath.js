// One breathing rhythm for both the moving lungs and their sound.
export const BREATH = 4; // seconds for one breath at rest
/** How full the lungs are, from 0 to 1. Breathing out takes a little longer than breathing in. */
export function lungs(time) {
  const at = ((time / BREATH) % 1 + 1) % 1;
  return at < 0.4 ? (1 - Math.cos(at / 0.4 * Math.PI)) / 2 : at < 0.85 ? (1 + Math.cos((at - 0.4) / 0.45 * Math.PI)) / 2 : 0;
}
