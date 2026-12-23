// The camera moves of a film: one slow move to a shot, and a cut on the beat.
// turn and tilt in degrees from the front, far in lengths that just fit the subject: [start, end]
const MOVES = {
  hook: { turn: [-34, -20], tilt: [3, 7], far: [0.92, 0.78] },
  title: { turn: [-24, 10], tilt: [7, 13], far: [1.22, 1.04] },
  person: { turn: [16, -10], tilt: [5, 9], far: [1.12, 1.12] },
  join: { turn: [-40, 14], tilt: [19, 8], far: [1.1, 1.02] },
  dive: { turn: [10, 34], tilt: [13, 17], far: [1.12, 1.04] },
  turn: { turn: [30, 6], tilt: [3, 7], far: [1.06, 0.98] },
  end: { turn: [-12, 12], tilt: [9, 17], far: [1.02, 1.5] },
};
const STEPS = [
  { turn: [-12, 6], tilt: [7, 11], far: [1.14, 0.98] },
  { turn: [22, 4], tilt: [15, 10], far: [1.04, 0.96] },
  { turn: [-26, -8], tilt: [3, 8], far: [1.0, 1.1] },
  { turn: [4, -4], tilt: [34, 14], far: [1.16, 1.0] }, // down from above
  { turn: [34, 16], tilt: [-4, 5], far: [0.94, 1.02] }, // low and close
  { turn: [-40, 2], tilt: [10, 10], far: [1.08, 1.08] }, // round it
];
// Close-ups of single parts: small quick moves, never the same twice in a row
const CLOSE = [
  { turn: [-24, -12], tilt: [8, 12], far: [1.18, 1.02] },
  { turn: [26, 14], tilt: [16, 10], far: [1.04, 1.16] },
  { turn: [-8, 6], tilt: [-2, 5], far: [1.12, 1.0] },
  { turn: [14, 28], tilt: [22, 18], far: [1.16, 1.04] },
];
const LONG = 7.5; // a shot that would stay longer than this is cut in two, at a line of speech

/** One entry for each camera position: { from, to, move, shot }. */
export function cuts(shots) {
  let count = 0;
  return shots.flatMap((shot) => {
    if (shot.id === 'parts') return shot.lines.map((line, i) => ({ from: i ? line.from - 0.14 : shot.from, to: i + 1 < shot.lines.length ? shot.lines[i + 1].from - 0.14 : shot.to, move: CLOSE[i % CLOSE.length], shot, parts: shot.each[i], second: i > 0 }));
    const middle = (shot.from + shot.to) / 2, gaps = shot.lines.slice(1).map((line) => line.from - 0.12), length = shot.to - shot.from;
    const at = length > LONG ? (gaps.length ? gaps.reduce((best, gap) => (Math.abs(gap - middle) < Math.abs(best - middle) ? gap : best)) : middle) : null;
    const moves = shot.id === 'step' ? [STEPS[count % STEPS.length], STEPS[(count + 2) % STEPS.length]] : [MOVES[shot.id], shot.id === 'end' ? MOVES.end : { ...MOVES[shot.id], turn: MOVES[shot.id].turn.map((value) => value + 40), far: MOVES[shot.id].far.map((value) => value * 0.86) }];
    if (shot.id === 'step') count += 1;
    // The last shot is one long pull back, and a shot in which the object opens is never cut.
    return at == null || ['end', 'dive', 'hook', 'person', 'join'].includes(shot.id) ? [{ from: shot.from, to: shot.to, move: moves[0], shot }] : [{ from: shot.from, to: at, move: moves[0], shot }, { from: at, to: shot.to, move: moves[1], shot, second: true }];
  });
}

/** When each part arrives while the object comes together: [seconds, ...], in order, all before the shot is over. */
export function landings(shot, count) {
  const from = shot.from + 0.9, to = Math.max(from, shot.to - 1.1);
  return Array.from({ length: count }, (_, i) => (count > 1 ? from + (to - from) * i / (count - 1) : from));
}
