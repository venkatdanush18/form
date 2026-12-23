/**
 * Decides how often and how finely FORM draws, so that it never makes a computer freeze.
 * - Nothing moves and nobody touches it: a few pictures a second.
 * - The local AI is at work on the same graphics chip: only a few, or 15 while someone turns the model.
 * - Setup is at work in front of FORM: one a second, so that a computer without a graphics chip can finish it.
 * - Pictures come too slowly: the quality steps down by itself, and back up when there is room again.
 */
export const LEVELS = [
  { ratio: 1.7, shadows: true, gap: 0 },
  { ratio: 1.25, shadows: true, gap: 0 },
  { ratio: 1, shadows: false, gap: 0 },
  { ratio: 0.8, shadows: false, gap: 32 },
];
const SLOW = 38, ROOMY = 19; // milliseconds between pictures
const AWAKE = 1500, IDLE_GAP = 120, BUILD_GAP = 400, BUILD_TOUCHED_GAP = 66, REST_GAP = 1000;

export class Pace {
  constructor(change = () => {}) { this.change = change; this.level = 0; this.lowest = 0; this.until = 0; this.drawn = -1e9; this.asked = -1e9; this.steady = -1e9; this.forget(); }

  forget() { this.gaps = []; }

  /** Something moves or was touched, so draw smoothly for a while. */
  wake(now, ms = AWAKE) { this.until = Math.max(this.until, now + ms); }

  /** True when this frame should be drawn. */
  due(now, { building = false, resting = false } = {}) {
    const awake = now < this.until, gap = resting ? REST_GAP : building ? (awake ? BUILD_TOUCHED_GAP : BUILD_GAP) : awake ? LEVELS[this.level].gap : IDLE_GAP;
    const beat = now - this.asked;
    this.asked = now;
    // Only frames that follow each other tell how fast this computer is.
    if (building || resting || !awake || beat > 500) this.forget(); else this.measure(beat, now);
    if (now - this.drawn < gap - 2) return false;
    this.drawn = now;
    return true;
  }

  measure(beat, now) {
    this.gaps.push(beat);
    if (this.gaps.length < 45) return;
    const middle = [...this.gaps].sort((a, b) => a - b)[22];
    this.forget();
    if (middle > SLOW && this.level < LEVELS.length - 1) { this.set(this.level + 1); this.steady = now; }
    else if (middle < ROOMY && this.level > this.lowest && now - this.steady > 20000) { this.set(this.level - 1); this.steady = now; }
  }

  set(level) { this.level = Math.max(this.lowest, Math.min(LEVELS.length - 1, level)); this.forget(); this.change(this.level, LEVELS[this.level]); }

  /** The person's own choice: "fast" never goes back to the finest level. */
  limit(level) { this.lowest = level; this.set(level); }
}
