/** What to say above the pictures. */
export function waitText(name, { none, similar_only: similar, closest, place }) {
  if (none) return { title: `No free 3D model of ${name}`, about: `FORM did not find the real one. These are only similar ${place ? 'places' : 'things'}. Choose one if it helps you, or none.` };
  if (similar) return { title: 'Only similar models found', about: `FORM found no model called ${name}. These are of the kind “${closest}”.` };
  return { title: 'Which one is right?', about: 'Tap the picture that looks like what you mean. FORM remembers your choice.' };
}
