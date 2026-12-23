// Orders a model's parts into a short explanation, and into quiz questions.
import { isGuess } from '../teacher/names.js';
const ANATOMY_ROUTE = [
  [/vena cava/i, 'Blood low in oxygen returns from the body'], [/right atrium/i, 'The right atrium fills'], [/tricuspid/i, 'The tricuspid valve lets it through one way'],
  [/right ventricle/i, 'The right ventricle pumps it to the lungs'], [/pulmonary (valve|trunk|arter)/i, 'It leaves for the lungs'], [/pulmonary vein|\blung/i, 'It picks up oxygen in the lungs'],
  [/left atrium/i, 'The left atrium receives it'], [/mitral/i, 'The mitral valve opens'], [/left ventricle/i, 'The left ventricle pumps it to the body'], [/aort/i, 'It leaves through the aortic valve'],
  [/coronary artery/i, 'Coronary arteries feed the heart muscle'],
];
const FLOW = [
  [/\b(battery|batteries|power cord|cord|plug|fuel tank|reservoir|intake|hopper|transformer)\b/i, 'Energy or material comes in'],
  [/\b(trigger|switch|button|control|lever|throttle|thermostat|timer|sensor|valve|gates?)\b/i, 'It is switched and controlled'],
  [/\b(stator|heating element|filament|bulb|cylinder|combustion|reactor|core|penstocks?|magnetron|windings)\b/i, 'It is turned into useful energy'],
  [/\b(rotor|pistons?|turbines?|armature|motor)\b/i, 'Something starts to move'],
  [/\b(crank\w*|shafts?|gears?|gearbox|chain|belt|sprocket|differential|axle|clutch|planetary)\b/i, 'Motion is passed along'],
  [/\b(fans?|blades?|wheels?|tires?|chuck|bit|burr|brush roll|propeller|generator|impeller|pedals?|lens)\b/i, 'The object does its job'],
  [/\b(housing|frame|body|casing|case|base|chassis|stand|cover|guard|grille|bearings?|fins|radiator|springs?|shock\w*)\b/i, 'The rest holds, guides and cools it'],
];
const MOVES = { spin: 'It turns in this model.', slide: 'It slides back and forth in this model.', glow: 'It lights up in this model to show energy.', beat: 'It squeezes and relaxes in this model.', breathe: 'It fills and empties in this model.', artist: 'It moves in this model.' };

const sentence = (text) => { const value = String(text || '').trim(); return !value ? '' : /[.!?]$/.test(value) ? value : `${value}.`; };
const list = (names) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
export const useful = (part) => {
  const text = sentence(part.description);
  return text && !/^Imported (from|component|mesh)|, from the BodyParts3D reference body\.$|^Part of the .+ as modelled by .+\.$/i.test(text) && text.replace(/\W/g, '').toLowerCase() !== part.name.replace(/\W/g, '').toLowerCase() ? text : '';
};
export const firstSentences = (text, limit = 230) => {
  let result = '';
  for (const piece of text.match(/[^.!?]+(?:[.!?]+(?!\s|$)[^.!?]*)*[.!?]+(\s|$)/g) || [text]) { if (result && (result + piece).length > limit) break; result += piece; }
  return result.trim();
};

/** Steps for "How it works". Each step names the parts it is about. */
export function buildStory(name, parts, motions, anatomy) {
  const motionOf = new Map(motions.map((motion) => [motion.id, motion.kind]));
  const used = new Set();
  const steps = [];
  for (const [pattern, title] of anatomy ? ANATOMY_ROUTE : FLOW) {
    const matches = parts.filter((part) => !used.has(part.id) && pattern.test(part.name));
    if (!matches.length) continue;
    matches.sort((a, b) => Number(motionOf.has(b.id)) - Number(motionOf.has(a.id)) || Number(!!useful(b)) - Number(!!useful(a)));
    matches.forEach((part) => used.add(part.id));
    const shown = matches.slice(0, anatomy ? 1 : 2);
    const text = shown.map((part) => {
      const role = useful(part);
      const lead = role && role.toLowerCase().includes(part.name.toLowerCase()) ? role : `${part.name}${role ? `: ${role}` : '.'}`;
      return firstSentences(lead, 200);
    }).join(' ');
    const kinds = [...new Set(shown.map((part) => motionOf.get(part.id)).filter(Boolean))];
    steps.push({ title, text: `${text} ${kinds.length === 1 && shown.length === 1 ? MOVES[kinds[0]] : ''}`.trim(), parts: matches.map((part) => part.id) });
  }
  if (steps.length < 2) return [];
  const lead = steps.slice(0, 5).map((step) => parts.find((part) => part.id === step.parts[0]).name);
  return [{ title: `How ${/^(the|a|an) /i.test(name) ? name : `the ${name.toLowerCase()}`} works`, text: anatomy ? `Follow the route through ${list(lead)}.` : `Follow the action through the ${list(lead.map((item) => item.toLowerCase()))}.`, parts: [] }, ...steps];
}

/** The parts worth teaching, best described first, then in story order. */
export function lessonParts(parts, story, limit = 10) {
  parts = parts.filter((part) => !/^Unidentified part\b/.test(part.name)); // nothing to teach about these
  const order = story.flatMap((step) => step.parts);
  const rank = (part) => { const at = order.indexOf(part.id); return at < 0 ? order.length : at; };
  const visible = parts.filter((part) => !part.userHidden && !isGuess(part)); // a guessed name must not be taught as a fact
  return [...visible].sort((a, b) => Number(!!useful(b)) - Number(!!useful(a)) || rank(a) - rank(b)).slice(0, limit).sort((a, b) => rank(a) - rank(b));
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The role of a part with its own name taken out, so the question does not give the answer. */
export function clue(part) {
  let text = firstSentences(useful(part), 150);
  if (!text) return '';
  text = text.replace(new RegExp(`^(the |a |an )?${escape(part.name)}\\s*(is|are|:|,)?\\s*`, 'i'), '');
  for (const word of part.name.split(/\s+/).filter((item) => item.length > 3)) text = text.replace(new RegExp(`\\b${escape(word.replace(/s$/i, ''))}\\w*`, 'gi'), '…');
  return /[a-z]{4}/i.test(text.replace(/…/g, '')) && (text.match(/…/g) || []).length < 2 ? text.trim() : '';
}

/** parts: the ones to ask first come first when there are more than eight. */
export function buildQuiz(all, random = Math.random) {
  const parts = all.slice(0, 8);
  const shuffled = parts.map((part) => [random(), part]).sort((a, b) => a[0] - b[0]).map(([, part]) => part);
  return shuffled.map((part, index) => {
    const hint = clue(part);
    return hint && index % 2 ? { id: part.id, name: part.name, kind: 'role', ask: `Point at the part with this job: ${hint}` } : { id: part.id, name: part.name, kind: 'name', ask: `Point at the ${part.name.toLowerCase()}.` };
  });
}
