// Where the things of a process stand, and what each one looks like.

/** What a thing looks like, from its name. The first match counts, so narrower words come first. */
const LOOKS = [
  ['moon', /\bmoon\b/i], ['earth', /^(the )?(earth|globe|planet)\b/i], ['flower', /\b(flowers?|blossoms?|stigma)\b/i], ['volcano', /\b(volcano\w*|vent|crater)\b/i], ['magma', /\b(magma|lava)\b/i], ['town', /\b(town|city|houses?|buildings?)\b/i], ['seed', /\bseeds?\b/i], ['bee', /\b(bees?|insects?|butterfl(y|ies))\b/i],
  ['sun', /\b(sun|sunlight|star|solar)\b/i], ['cloud', /\bclouds?\b/i], ['rock', /\b(rocks?|crust|mantle|plates?|iron|rust|metal|fault)\b/i], ['mountain', /\b(mountains?|hills?|land|slopes?)\b/i], ['river', /\b(rivers?|streams?|runoff)\b/i],
  ['sea', /\b(seas?|oceans?|lakes?|surface water|water bod(y|ies)|water)\b/i], ['roots', /\broots?\b/i], ['leaf', /\b(leaf|leaves|plants?|chloroplasts?|chlorophyll|trees?)\b/i], ['soil', /\b(soil|groundwater|ground|earth|sand|mud|sediment|dough)\b/i],
  ['nucleus', /\b(nucleus|nuclei|atoms?|uranium|molecules?)\b/i], ['small', /\b(neutrons?|electrons?|protons?|ions?|photons?)\b/i], ['cell', /\b(cells?|mitochondri\w+|bacteri\w+|ribosomes?|embryo|egg)\b/i],
  ['blood', /\b(blood|arter(y|ies)|veins?|capillar(y|ies)|plasma)\b/i], ['organ', /\b(heart|atri(um|a)|ventricles?|lungs?|alveoli|liver|gall ?bladder|stomach|intestines?|colon|duodenum|mouth|saliva\w*|teeth|tongue|kidneys?|brain|pancreas|body|muscles?|skin|throat)\b/i],
  ['air', /\b(air|atmosphere|gas(es)?|sky|wind|vapou?r|oxygen|carbon dioxide|nitrogen)\b/i], ['fire', /\b(fire|flames?|furnace|heat|combustion|burner)\b/i],
];
export const lookOf = (name) => LOOKS.find(([, words]) => words.test(name))?.[0] || 'plain';

/** Real organ shapes that come with FORM, in organs.bin. */
const ORGANS = [['heart', /heart|atri(um|a)|ventricle/i], ['lungs', /lung|alveol/i], ['stomach', /stomach/i], ['large intestine', /large intestine|colon/i], ['small intestine', /intestine|duodenum/i], ['liver', /liver|gall ?bladder/i], ['kidneys', /kidney/i], ['brain', /brain/i], ['pancreas', /pancreas/i], ['mouth', /mouth|saliva|teeth|tongue/i], ['body', /\bbody/i]];
export const organOf = (name) => (lookOf(name) === 'organ' && ORGANS.find(([, words]) => words.test(name))?.[0]) || '';

/** Where things belong when that is known: the Sun and the clouds above, roots and soil below. */
const HEIGHT = { sun: 3.1, moon: 2.4, volcano: 0.4, flower: 0, bee: 1.5, town: 0.3, magma: -2, rock: -1.4, cloud: 2.6, air: 1.7, mountain: 0.5, river: -0.5, sea: -0.9, roots: -1.7, soil: -1.9 };

/** steps: [{ from, to }]. line: names that stand in one straight line, in this order, when that matters. Gives every thing one place, in the order it is met: { name, look, organ, x, y }. */
export function arrange(steps, line = null) {
  const names = new Map((line || []).map((name) => [name.toLowerCase(), name]));
  for (const step of steps) for (const name of [step.from, step.to]) if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  const all = [...names.values()].map((name) => ({ name, look: lookOf(name), organ: organOf(name) })), wide = Math.min(2.9, 11 / Math.max(1, all.length - 1));
  const outside = all.some((item) => ['sun', 'cloud', 'sea', 'mountain', 'leaf', 'volcano'].includes(item.look));
  all.forEach((item, index) => {
    item.x = (index - (all.length - 1) / 2) * wide;
    item.y = line ? 0 : outside && HEIGHT[item.look] != null ? HEIGHT[item.look] : (index % 2 ? 0.85 : -0.85);
  });
  // Two things at the same height that nearly touch are moved apart.
  for (let i = 1; !line && i < all.length; i += 1) if (Math.hypot(all[i].x - all[i - 1].x, all[i].y - all[i - 1].y) < 2.1) all[i].y += all[i].y > all[i - 1].y ? 0.8 : -0.8;
  return all;
}

/** The colour of what moves, so water is always blue and sugar never is. */
const MOVES = [[/oxygen/i, 0x4fc3ff], [/carbon dioxide|smoke|waste|leftover|ash|soot/i, 0x9aa5b4], [/shadow/i, 0x2b3a5c], [/magma|lava|melted/i, 0xff5a1e], [/light|energy|heat|ATP|electric/i, 0xffc23c], [/water|rain|snow|drops|vapou?r|ice/i, 0x3b8cff], [/blood/i, 0xe0353a], [/sugar|glucose|nutrient|food|starch/i, 0xff9a3c], [/neutron|proton|electron|ion/i, 0xb8c4d6]];
export function colourOf(words) {
  if (/blood/i.test(words)) return /little|poor|used/i.test(words) ? 0x7a3cc2 : 0xe0353a;
  return MOVES.find(([test]) => test.test(words))?.[1] ?? 0x5fd3a3;
}
