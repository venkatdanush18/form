/** Where on an object a sound comes from, and why. It goes by the kind of sound, never by the object. */
import { isGuess, isUnknown } from '../teacher/names.js';

const word = (words) => new RegExp(`\\b(?:${words})`, 'i');
// [what the sound is called, the part that makes it, why]. The first match wins.
const SOURCES = [
  [word('horns?\\b|honk|hoot'), word('horn'), 'A thin plate or the air inside the horn shakes very fast, and the open end makes it loud.'],
  [word('whistl'), word('whistle'), 'Air or steam rushes past a sharp edge, and that makes the air inside shake.'],
  [word('unlock|lock(?:ing|s)?\\b'), word('door|lock|handle'), 'Small pieces slide and knock inside the lock.'],
  [word('chirp|tweet|birdsong|crow(?:ing|s)\\b|cluck|quack'), word('beak|bill|throat|head'), 'A bird shakes thin walls at the bottom of its windpipe. The beak lets the sound out.'],
  [word('bark|growl|roar|howl|whin|purr|meow|miaow|moo|neigh|bleat|snarl|trumpet(?:ing|s)\\b|yelp|snor'), word('mouth|muzzle|snout|jaw|throat|head'), 'Air from the lungs shakes folds in the throat, and the mouth shapes the sound.'],
  [word('buzz'), word('wing'), 'The wings beat hundreds of times a second and push the air each time.'],
  [word('heartbeat|heart sound|heart\\b|lub'), word('mitral|tricuspid|aortic valve|valve'), 'The sound is the valves closing: first the two between the chambers, then the two at the exits.'],
  [word('breath'), word('lung|trachea|bronch'), 'Air rubs along the airways as it moves in and out.'],
  [word('brak|screech|squeal|skid'), word('brake|tyre|tire|wheel'), 'Two surfaces grip and slip many times a second, so they squeal.'],
  [word('siren|alarm'), word('siren|alarm|speaker|beacon'), 'A speaker or spinning disc pushes the air in fast pulses, going higher and lower.'],
  [word('rail|over .*joints'), word('wheel|bogie'), 'Each wheel knocks as it crosses the small gap between two rails.'],
  [word('rotor|propeller|blades?\\b|fans?\\b|helicopter|fly(?:ing|over|by)'), word('main rotor|rotor|propeller|blade|fan'), 'Each blade pushes the air as it passes. Many pushes a second make the hum or chop you hear.'],
  [word('jet|turbine|turbofan'), word('fan|compressor|turbine|nozzle|exhaust'), 'Fast blades make the whine, and the hot air rushing out makes the roar.'],
  [word('steam'), word('cylinder|piston|chimney|funnel|smokestack'), 'Used steam leaves the cylinders in puffs, one for each push of a piston.'],
  [word('start|ignition|idl|rev(?:s|ving)?\\b|engines?\\b|driv|accelerat|motor(?:cycle|bike)?s?\\b|exhaust'), word('engine|motor|exhaust|cylinder'), 'The engine or motor turns many times a second and shakes the air around it. Faster turning gives a higher sound.'],
  [word('shutter|camera'), word('shutter'), 'The shutter snaps open and closed.'],
  [word('tick'), word('escapement|pallet|balance|second hand|seconds?'), 'A small tooth is caught and let go again and again. Each catch is one tick.'],
  [word('bell|chim|gong|ring'), word('bell|gong|chime'), 'The metal keeps shaking after it is hit, and that shakes the air.'],
  [word('string|chord|strum|pluck|lick|guitar|violin|cello|bow(?:ed|ing)\\b|scale'), word('strings?\\b'), 'The strings shake after they are touched. A shorter or tighter string gives a higher note.'],
  [word('keys?\\b|typing|piano'), word('keys?\\b|keyboard'), 'Each key sets off its own small hit when it is pressed.'],
  [word('drum|water|wash'), word('drum|pump|impeller'), 'The moving part throws the water around, and the water hits the walls.'],
  [word('hum|compressor'), word('compressor|transformer|motor'), 'Electric current pulls on the metal many times a second, so it hums.'],
];

/** { ids, why }. ids is empty when no part is certainly the source, and then the whole object is shown. */
export function sourceOf(label, components) {
  const known = components.filter((part) => !isUnknown(part) && !isGuess(part));
  for (const [sound, place, why] of SOURCES) {
    if (!sound.test(label)) continue;
    return { ids: known.filter((part) => place.test(part.name)).slice(0, 12).map((part) => part.id), why };
  }
  return { ids: [], why: '' };
}
