/** What to tell the student about a photo. Only the student decides which name is right. */
export function said({ kind, names = [], sure } = {}) {
  if (kind === 'person') return { title: 'I see a person', text: 'FORM looks at things, not at people. Hold the thing closer, so that it fills the frame.', names: [] };
  if (!names.length) return { title: 'I cannot tell what this is', text: 'Try again closer, in better light, with only that one thing in the picture.', names: [] };
  return sure ? { title: `This looks like: ${names[0].toLowerCase()}`, text: 'Tap the right name and FORM builds it.', names } : { title: 'I am not sure. Is it one of these?', text: 'Tap the right name and FORM builds it.', names };
}
