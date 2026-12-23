/** The lines at the end of the film: where the facts, the shape and the voice come from. */
export function credits(info, story, spoken) {
  const names = [...new Set(story.sources.filter(Boolean).map((source) => source.title.replace(/ \(Wikipedia[^)]*\)$/, '')))].slice(0, 5), model = info.assembly, organ = model?.kind === 'reference-anatomy';
  const quoted = story.sources.some((source) => /CC BY-SA/.test(source?.title)); // sentences from the article itself
  return [
    names.length ? `${quoted ? 'Text' : 'Facts'}: Wikipedia, ${names.map((name) => `“${name}”`).join(', ')}${quoted ? ', CC BY-SA 4.0, shortened' : ''}.` : story.guessed ? 'The explanation was worked out from the names of the parts.' : '',
    story.unsure ? 'Some lines were written by a local AI and not matched to a source.' : '',
    model?.kind === 'artist-model' ? `3D model: “${model.title}” by ${model.author}, ${model.license}, shown with new light.${story.person ? ' Person: BodyParts3D © DBCLS, CC BY 4.0.' : ''}` : organ ? '3D model: BodyParts3D © DBCLS, CC BY 4.0, shown with new light.' : `The model is simplified${story.person ? ', and its size is typical, not measured. Person: BodyParts3D © DBCLS, CC BY 4.0' : ''}.`,
    `${spoken ? 'Voice: Kokoro. ' : ''}Made with FORM. A teaching film, not a simulation${organ ? ' or medical advice' : ''}.`,
  ].filter(Boolean);
}
