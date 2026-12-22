// Part names, and how far they can be trusted. An artist's model can have parts nobody could name, and
// names the local AI guessed from a picture. A lesson never points at a part because of a guess.
export const isUnknown = (part) => /^Unidentified part\b/.test(part.name);
export const isGuess = (part) => /^The name “[^”]*” is an AI guess/.test(part.description || '');

/** "Minaret 3" and "Minarets" are the same kind of part. */
export const plain = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/ \d+$/, '').trim().replace(/([^s])s$/, '$1');

/** Parts grouped by plain name, each group with the name to show, its ids, and whether that name is only a guess. */
export function grouped(components) {
  const groups = new Map();
  for (const part of components) {
    if (isUnknown(part)) continue;
    const key = plain(part.name), group = groups.get(key) || { name: part.name.replace(/ \d+$/, ''), ids: [], guess: false };
    if (!isGuess(part)) group.ids.push(part.id);
    groups.set(key, group);
  }
  for (const group of groups.values()) group.guess = !group.ids.length;
  return groups;
}
