// The giant name behind the object.
/** "V8 ENGINE" becomes "V8 engine". The name a person typed keeps its own capitals. */
export function spoken(title, typed = '') {
  const text = String(title || '').replace(/\s+/g, ' ').trim(), own = String(typed || '').replace(/\s+/g, ' ').trim();
  const name = own && own.toLowerCase() === text.toLowerCase() ? own : text === text.toUpperCase() ? text.split(' ').map((word) => (/\d/.test(word) ? word : word.toLowerCase())).join(' ') : text;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Long names go on two lines, split where the lines are most even. */
export function lines(name, most = 13) {
  const words = name.split(' ');
  if (name.length <= most || words.length < 2) return [name];
  let best = [name], widest = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')], wide = Math.max(pair[0].length, pair[1].length);
    if (wide < widest) { widest = wide; best = pair; }
  }
  return best;
}
