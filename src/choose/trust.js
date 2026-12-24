/** One honest word about how sure FORM is that this model is what was asked for. */
export function trustOf(info) {
  const about = info?.assembly;
  if (!about || info.sample) return null;
  if (about.kind === 'reference-anatomy') return { key: 'checked', label: 'Checked', why: 'Real anatomy from the BodyParts3D reference.' };
  if (about.closest) return { key: 'similar', label: 'Similar only', why: `FORM found no free model of ${info.name}. This is ${about.closest}.` };
  if (about.recognisable === false) return { key: 'similar', label: 'Parts diagram only', why: 'Its shape does not look like the real object.' };
  if (about.checked) return { key: 'checked', label: 'Checked', why: 'This model, its motion, lesson and sound were checked before it came with FORM.' };
  if (about.planned_by === 'FORM blueprint') return { key: 'checked', label: 'Checked layout', why: 'The parts and how they fit were laid out by hand for this object. Sizes are estimates unless a source is shown.' };
  if (about.design) return { key: about.asked?.complete ? 'made' : 'similar', label: about.asked?.complete ? 'Built from your words' : 'Built from your words, some things missing', why: 'FORM drew this itself from the description. It is a concept, not an exact model, and all sizes are estimates.' };
  if (about.planned_by?.startsWith('FORM temple kit')) return { key: 'made', label: 'Created by FORM', why: 'FORM built this itself from general pieces and the article it read. The halls and stated sizes come from the article. Shapes and carving are estimates.' };
  if (about.chosen_by_person) return { key: 'chosen', label: 'You chose this', why: 'You picked this model from the pictures.' };
  return { key: 'guess', label: 'AI guess', why: about.kind === 'cad-assembly' ? 'The parts were planned by the local AI, so check them.' : 'FORM chose this model by comparing pictures. Tap Wrong object if it is not right.' };
}
