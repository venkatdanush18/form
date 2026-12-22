// Which parts two models share, by their certain names. A guessed name is never used.
import { grouped } from '../teacher/names.js';

const LAST = (key) => key.split(' ').at(-1);

/** a and b: lists of parts. Returns the kinds both have, and those only one of them has. */
export function matchParts(a, b) {
  const sure = (parts) => new Map([...grouped(parts)].filter(([, group]) => !group.guess));
  const left = sure(a), right = sure(b), both = [], used = new Set();
  for (const [key, group] of left) if (right.has(key)) { both.push({ name: group.name, a: group.ids, b: right.get(key).ids }); used.add(`a${key}`).add(`b${key}`); }
  // "Front wheel" and "Wheel" are the same kind of part when nothing else on either side ends in that word.
  const only = (map, side) => [...map].filter(([key]) => !used.has(side + key));
  for (const [key, group] of only(left, 'a')) {
    const near = only(right, 'b').filter(([other]) => LAST(other) === LAST(key) && (other === LAST(other) || key === LAST(key)));
    if (near.length !== 1 || only(left, 'a').filter(([other]) => LAST(other) === LAST(key)).length !== 1) continue;
    both.push({ name: key.length < near[0][0].length ? group.name : near[0][1].name, a: group.ids, b: near[0][1].ids });
    used.add(`a${key}`).add(`b${near[0][0]}`);
  }
  return { both, onlyA: only(left, 'a').map(([, group]) => group), onlyB: only(right, 'b').map(([, group]) => group) };
}

/** 4.76 m, 32 cm or 8 mm, from metres. */
export function length(metres) {
  const [value, unit] = metres >= 1 ? [metres, 'm'] : metres >= 0.01 ? [metres * 100, 'cm'] : [metres * 1000, 'mm'];
  return `${value >= 100 ? Math.round(value).toLocaleString('en') : Number(value.toPrecision(3))} ${unit}`;
}

/** "The first is about 3 times as long." null when they are about the same. */
export function timesBigger(a, b) {
  const factor = Math.max(a, b) / Math.min(a, b);
  return Number.isFinite(factor) && factor >= 1.15 ? { first: a > b, times: factor >= 10 ? Math.round(factor) : Number(factor.toFixed(1)) } : null;
}
