// The camera moves of a film: one slow move to a shot, and a cut on the beat.
// turn and tilt in degrees from the front, far in lengths that just fit the subject: [start, end]
const MOVES = {
  hook: { turn: [-34, -20], tilt: [3, 7], far: [0.92, 0.78] },
  title: { turn: [-24, 10], tilt: [7, 13], far: [1.22, 1.04] },
  dive: { turn: [10, 34], tilt: [13, 17], far: [1.12, 1.04] },
  turn: { turn: [30, 6], tilt: [3, 7], far: [1.06, 0.98] },
  end: { turn: [-12, 12], tilt: [9, 17], far: [1.02, 1.5] },
};
const STEPS = [
  { turn: [-12, 6], tilt: [7, 11], far: [1.14, 0.98] },
  { turn: [22, 4], tilt: [15, 10], far: [1.04, 0.96] },
  { turn: [-26, -8], tilt: [3, 8], far: [1.0, 1.1] },
];
const LONG = 7.5; // a shot that would stay longer than this is cut in two, at a line of speech

/** One entry for each camera position: { from, to, move, shot }. */
export function cuts(shots) {
  let count = 0;
  return shots.flatMap((shot) => {
    const middle = (shot.from + shot.to) / 2, gaps = shot.lines.slice(1).map((line) => line.from - 0.12), length = shot.to - shot.from;
    const at = length > LONG ? (gaps.length ? gaps.reduce((best, gap) => (Math.abs(gap - middle) < Math.abs(best - middle) ? gap : best)) : middle) : null;
    const moves = shot.id === 'step' ? [STEPS[count % 3], STEPS[(count + 1) % 3]] : [MOVES[shot.id], shot.id === 'end' ? MOVES.end : { ...MOVES[shot.id], turn: MOVES[shot.id].turn.map((value) => value + 40), far: MOVES[shot.id].far.map((value) => value * 0.86) }];
    if (shot.id === 'step') count += 1;
    // The last shot is one long pull back, and a shot in which the object opens is never cut.
    return at == null || shot.id === 'end' || shot.id === 'dive' || shot.id === 'hook' ? [{ from: shot.from, to: shot.to, move: moves[0], shot }] : [{ from: shot.from, to: at, move: moves[0], shot }, { from: at, to: shot.to, move: moves[1], shot, second: true }];
  });
}
