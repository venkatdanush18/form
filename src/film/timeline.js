// Puts the spoken lines on a clock. Scenes begin on a beat of the music, and the captions follow the voice.
export const BEAT = 60 / 66;
const LEAD = { hook: 0.6, title: 0.45, person: 0.7, dive: 0.4, parts: 0.35, join: 0.4, step: 0.45, turn: 0.7, end: 0.5 }, HOLD = { title: 0.9, person: 1.4, dive: 0.7, parts: 0.7, join: 2.2, turn: 0.9, end: 3.6 }, GAP = 0.38, SHOW = 0.85; // a part gets a moment of its own after its name

/** Without a voice, a line stays as long as it takes to read. */
export const readingTime = (text) => Math.max(1.4, text.length * 0.062 + 0.5);

/** When each word begins, from its share of the letters and the pauses at commas and full stops. */
export function wordTimes(text, from, to) {
  const words = text.split(/\s+/).filter(Boolean), weight = words.map((word) => word.replace(/[^\p{L}\p{N}]/gu, '').length + 1.6 + (/[,;:]$/.test(word) ? 2.2 : /[.!?]$/.test(word) ? 4.5 : 0));
  const whole = weight.reduce((sum, value) => sum + value, 0) - (/[.!?]$/.test(words.at(-1) || '') ? 4.5 : 0) || 1;
  let sum = 0;
  return words.map((word, i) => { const at = from + (to - from) * sum / whole; sum += weight[i]; return { word, at }; });
}

/** Groups of a few words that fit on one line of the picture. */
export function captions(lines) {
  const groups = [];
  for (const line of lines) {
    let group = [];
    const words = wordTimes(line.text, line.from, line.to), mine = [];
    words.forEach((item, i) => {
      group.push(item);
      const left = words.length - i - 1, rest = words.slice(i + 1).findIndex(({ word }) => /[.!?,]$/.test(word)), letters = group.reduce((sum, { word }) => sum + word.length + 1, 0);
      const stop = /[.!?]$/.test(item.word) || (/[,;:]$/.test(item.word) && group.length > 1 && left > 1);
      if (!left || stop || ((group.length >= 5 || letters > 26) && (rest < 0 ? left > 1 : rest >= 1)) || letters > 36) { mine.push(group); group = []; }
    });
    mine.forEach((words_, i) => groups.push({ words: words_, from: words_[0].at - 0.05, to: i + 1 < mine.length ? mine[i + 1][0].at - 0.05 : line.to + 0.3 }));
  }
  groups.forEach((group, i) => { if (groups[i + 1]) group.to = Math.min(group.to, groups[i + 1].from); });
  return groups;
}

/** scenes: from screenplay(). lengths: seconds of speech for each line, in order. */
export function timeline(scenes, lengths) {
  let at = 0, line = 0;
  const shots = scenes.map((scene, i) => {
    const from = at;
    let time = from + LEAD[scene.id];
    const lines = scene.say.map((text) => { const length = lengths[line++], item = { text, from: time, to: time + length }; time += length + (scene.id === 'parts' ? SHOW : GAP); return item; });
    time += (HOLD[scene.id] ?? 0.25) - GAP;
    at = Math.ceil((time - 1e-6) / BEAT) * BEAT;
    return { ...scene, index: i, from, to: at, lines };
  });
  return { shots, length: at, captions: captions(shots.flatMap((shot) => shot.lines)) };
}
