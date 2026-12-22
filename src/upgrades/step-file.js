// Send a maker's STEP file to the local backend, wait for its parts, and open them.
const LIMIT = 200 * 1024 * 1024;
export const isStepFile = (file) => /\.(step|stp)$/i.test(file?.name || '');

export async function openStepFile(app, file, progress) {
  if (file.size > LIMIT) throw new Error('Choose a STEP file smaller than 200 MB.');
  const body = new FormData();
  body.append('file', file);
  const read = async (response) => {
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'The CAD file could not be opened.');
    return result;
  };
  let job = await read(await fetch('/api/step', { method: 'POST', body }));
  let missed = 0;
  while (job.state === 'queued' || job.state === 'running') {
    progress(job.detail, job.progress);
    await new Promise((done) => setTimeout(done, 600));
    try { job = await read(await fetch(`/api/assembly/${job.id}`, { cache: 'no-store' })); missed = 0; }
    catch (error) { missed += 1; if (missed > 10) throw error; }
  }
  if (job.state !== 'done') throw new Error(job.error || 'The CAD file could not be opened.');
  progress('Opening the parts…', 98);
  const manifest = await read(await fetch(`/api/assembly/${job.id}/manifest.json`));
  const glb = await fetch(`/api/assembly/${job.id}/model.glb`);
  if (!glb.ok) throw new Error('The finished model could not be read.');
  manifest.object.assembly.job = job.id;
  manifest.object.assembly.step = true;
  return app.importModel(new File([await glb.blob()], file.name.replace(/\.(step|stp)$/i, '.glb'), { type: 'model/gltf-binary' }), null, manifest);
}
