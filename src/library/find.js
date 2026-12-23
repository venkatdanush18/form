// Finding a ready object by its name. No page needed, so it can be tested.
export const key = (name) => (name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((word) => !['a', 'an', 'the'].includes(word)).join(' ');

/** The ready object with exactly this name. A name that is only similar is another object. */
export const named = (items, name) => items.find((item) => [item.name, ...(item.also || [])].some((other) => key(other) === key(name)));

/** Objects by group, in the order the list has them. */
export function shelves(items) {
  const groups = new Map();
  for (const item of items) { if (!groups.has(item.group)) groups.set(item.group, []); groups.get(item.group).push(item); }
  return [...groups];
}

export const size = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

/** Where the model is: beside the page, or at an address that starts with https. */
export function address(item) {
  if (item.bundled) return `/library/${item.id}/model.glb`;
  if (!/^https:\/\//.test(item.url || '')) throw new Error(`${item.name} has no download address yet.`);
  return item.url;
}
