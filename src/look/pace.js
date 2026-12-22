// Keeps FORM smooth on any computer. When frames take too long for a while, the film look does less work,
// and it tries the full look again later. 0 is the full look, 1 leaves out the blur and the soft shade, 2 is a plain picture.
const SLOW = 0.026, FAST = 0.0185; // seconds a frame: under 40 a second is slow, over 54 is fast

export class Pace {
  constructor() { this.forget(); }

  forget() { this.level = 0; this.average = 1 / 60; this.time = 0; this.tries = 0; }

  /** Returns the level to draw at. */
  tick(delta) {
    this.average += (delta - this.average) * Math.min(1, delta * 0.5);
    this.time += delta;
    if (this.level < 2 && this.average > SLOW && this.time > 1.5) { this.level += 1; this.time = 0; this.average = 1 / 60; }
    // Going back up waits longer each time, so the look does not switch to and fro.
    else if (this.level > 0 && this.average < FAST && this.time > 12 * 2 ** this.tries) { this.level -= 1; this.tries += 1; this.time = 0; }
    return this.level;
  }
}
