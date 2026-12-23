// The words on the picture: a few at a time, large, and each one lights up as it is spoken.
const FACE = '"Avenir Next", "Segoe UI", Arial, sans-serif';
const settle = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

export function drawCaption(pen, width, height, groups, time) {
  const group = groups.find((item) => time >= item.from && time < item.to);
  if (!group) return;
  const unit = height / 1080, shade = pen.createLinearGradient(0, height * 0.66, 0, height);
  shade.addColorStop(0, 'rgba(0,2,8,0)'); shade.addColorStop(0.6, 'rgba(0,2,8,.62)');
  pen.fillStyle = shade; pen.fillRect(0, height * 0.66, width, height * 0.34);
  pen.save();
  pen.font = `800 ${104 * unit}px ${FACE}`; pen.textBaseline = 'alphabetic'; pen.textAlign = 'left'; pen.lineJoin = 'round';
  const gap = pen.measureText(' ').width, wide = group.words.map(({ word }) => pen.measureText(word).width), all = wide.reduce((sum, value) => sum + value, 0) + gap * (wide.length - 1);
  const fit = Math.min(1, width * 0.88 / all) * (1 + 0.05 * (1 - settle((time - group.from) / 0.18)));
  pen.translate(width / 2, height * 0.897); pen.scale(fit, fit); pen.globalAlpha = Math.min(1, (time - group.from) / 0.07 + 0.2);
  pen.lineWidth = 15 * unit; pen.strokeStyle = 'rgba(0,0,0,.9)';
  let x = -all / 2;
  group.words.forEach(({ word }, i) => { pen.strokeText(word, x, 0); x += wide[i] + gap; });
  x = -all / 2;
  group.words.forEach(({ word, at }, i) => {
    const now = time >= at - 0.05 && (i === group.words.length - 1 || time < group.words[i + 1].at - 0.05);
    pen.fillStyle = now ? '#ffd34d' : '#fff'; pen.fillText(word, x, 0); x += wide[i] + gap;
  });
  pen.restore();
}

/** Where the facts, the model and the voice come from, in the last seconds. */
export function drawCredits(pen, width, height, lines, shown) {
  if (shown <= 0) return;
  const unit = height / 1080;
  pen.save();
  pen.globalAlpha = Math.min(1, shown);
  const shade = pen.createLinearGradient(0, height * 0.62, 0, height);
  shade.addColorStop(0, 'rgba(0,2,8,0)'); shade.addColorStop(0.6, 'rgba(0,2,8,.85)');
  pen.fillStyle = shade; pen.fillRect(0, height * 0.62, width, height * 0.38);
  pen.textAlign = 'center'; pen.fillStyle = 'rgba(224,236,255,.9)'; pen.font = `500 ${28 * unit}px ${FACE}`;
  lines.forEach((line, i) => pen.fillText(line, width / 2, height - (lines.length - i) * 42 * unit - 12 * unit, width * 0.92));
  pen.restore();
}
