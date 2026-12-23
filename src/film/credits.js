/** The lines at the end of the film. */
export function credits(info, story, spoken) {
  const names = [...new Set(story.sources.filter(Boolean).map((source) => source.title.replace(/ \(Wikipedia\)$/, '')))].slice(0, 5), model = info.assembly;
  return [
    names.length ? `Facts: Wikipedia, ${names.map((name) => `“${name}”`).join(', ')}.${story.unsure ? ' Some lines were written by a local AI and not matched to a source.' : ''}` : story.guessed ? 'The explanation was worked out from the names of the parts.' : '',
    `${model?.kind === 'artist-model' ? `3D model: “${model.title}” by ${model.author}, ${model.license}, shown with new light.` : model?.kind === 'reference-anatomy' ? 'Heart model: BodyParts3D © DBCLS, CC BY 4.0, shown with new light.' : story.person ? 'The model is simplified, and its size is typical, not measured.' : 'The model is simplified.'} ${story.person && model?.kind !== 'reference-anatomy' ? 'Person: BodyParts3D © DBCLS, CC BY 4.0. ' : ''}${spoken ? 'Voice: Kokoro. ' : ''}Made with FORM. A teaching film, not a simulation${story.heart ? ' or medical advice' : ''}.`,
  ].filter(Boolean);
}
