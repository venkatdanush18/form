// How a part bends and when it breaks, with the beam theory taught at school. Millimetres, newtons and megapascals.

/** Handbook values. stiff: how hard it is to stretch, strong: the stress at which it breaks or stays bent, weight: grams per cubic centimetre. */
export const MATERIALS = {
  pla: { name: 'PLA plastic', stiff: 3000, strong: 50, weight: 1.24, printed: true, breaks: true },
  petg: { name: 'PETG plastic', stiff: 2000, strong: 45, weight: 1.27, printed: true, breaks: false },
  abs: { name: 'ABS plastic', stiff: 2100, strong: 38, weight: 1.04, printed: true, breaks: true },
  pine: { name: 'Pine wood', stiff: 9000, strong: 40, weight: 0.5, breaks: true },
  aluminium: { name: 'Aluminium', stiff: 69000, strong: 240, weight: 2.7, breaks: false },
  steel: { name: 'Steel', stiff: 200000, strong: 250, weight: 7.85, breaks: false },
};
export const GRAVITY = 9.81;
// Layers hold each other less well than the plastic itself. Printed lying down the layers run along the arm.
export const LAYERS = { lying: 0.8, standing: 0.45 };

/** The usable strength of a material for one way of printing it. */
export const strength = (material, print = 'lying') => material.strong * (material.printed ? LAYERS[print] : 1);

/** Stiffness of a section: rectangles { wide, tall, at } where at is the height of its middle. Returns I and the far edge. */
export function section(blocks) {
  const area = blocks.reduce((sum, { wide, tall }) => sum + wide * tall, 0), middle = blocks.reduce((sum, { wide, tall, at }) => sum + wide * tall * at, 0) / area;
  return {
    I: blocks.reduce((sum, { wide, tall, at }) => sum + wide * tall ** 3 / 12 + wide * tall * (at - middle) ** 2, 0),
    edge: Math.max(...blocks.map(({ tall, at }) => Math.max(at + tall / 2 - middle, middle - at + tall / 2))),
  };
}

/**
 * An arm held at one end, pushed at the other: per newton, how far the end moves, and where the stress is highest.
 * shape(x) gives the section x millimetres from the held end. A bridge is two such arms, each half as long with half the load.
 */
export function arm(length, shape, stiff, steps = 200) {
  const dx = length / steps, line = [];
  let sag = 0, slope = 0, worst = { stress: 0, x: 0 };
  for (let i = 0; i <= steps; i += 1) {
    const x = i * dx, { I, edge } = shape(x), moment = length - x, stress = moment * edge / I;
    if (stress > worst.stress) worst = { stress, x };
    line.push({ x, stress, sag });
    const bend = (length - x - dx / 2) / (stiff * shape(Math.min(length, x + dx / 2)).I);
    sag += slope * dx + bend * dx * dx / 2;
    slope += bend * dx;
  }
  return { line, sag: line.at(-1).sag, worst };
}

/** What happens to a design under a load in kilograms. */
export function test(beam, material, print, kilograms) {
  const newtons = kilograms * GRAVITY * (beam.half ? 0.5 : 1), result = arm(beam.length, beam.shape, material.stiff), limit = strength(material, print);
  const most = limit / result.worst.stress / GRAVITY * (beam.half ? 2 : 1);
  return { ...result, sag: result.sag * newtons, stress: result.worst.stress * newtons, limit, most, share: result.worst.stress * newtons / limit, newtons, failed: kilograms > most };
}
