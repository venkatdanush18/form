/** Splits text into pieces of one or two sentences, so the first one can start while the next is made. */
export function sentences(text, longest = 220) {
  const pieces = [];
  for (const sentence of String(text || '').replace(/\s+/g, ' ').trim().match(/.+?(?:[.!?]+["')\]]*(?=\s+[^a-z\s])|$)/g) || []) {
    let rest = sentence.trim();
    while (rest.length > longest) { // a very long sentence is cut at a comma, or else between two words
      const part = rest.slice(0, longest), at = Math.max(part.lastIndexOf(', ') + 1, part.lastIndexOf('; ') + 1) || part.lastIndexOf(' ') || longest;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (!rest) continue;
    const last = pieces.at(-1);
    if (last && last.length < 24) pieces[pieces.length - 1] = `${last} ${rest}`; else pieces.push(rest);
  }
  return pieces;
}

/** A title and its text as one thing to say. */
export const titled = (title, text) => `${title}${/[.!?]$/.test(title) ? '' : '.'} ${text}`;
