"""Open a maker's STEP file as separate FORM parts, with sizes measured from the file itself."""

from __future__ import annotations

import hashlib
import json
import shutil
import threading
from pathlib import Path

from . import jobs, planner

REVISION = "step-v1"
MAX_BYTES = 200 * 1024 * 1024


def start(file_name: str, upload: Path) -> jobs.Job:
    """Queue an import. `upload` is moved into the job, so the caller must not reuse it."""
    name = Path(file_name).stem.replace("_", " ").replace("-", " ").strip()[:90] or "CAD model"
    digest = hashlib.sha256(REVISION.encode() + name.encode())
    with upload.open("rb") as stream:
        while block := stream.read(1 << 20):
            digest.update(block)
    job_id = digest.hexdigest()[:20]
    with jobs._JOBS_LOCK:
        job = jobs.JOBS.get(job_id)
        if job and job.state in {"queued", "running", "done"} and not job.cancelled.is_set() and (job.state != "done" or (job.folder / "manifest.json").is_file()):
            upload.unlink(missing_ok=True)
            return job
        job = jobs.Job(job_id, name, "", [], "")
        jobs.JOBS[job_id] = job
        threading.Thread(target=run, args=(job, upload, file_name), daemon=True, name=f"step-{job_id[:6]}").start()
        return job


def run(job: jobs.Job, upload: Path, file_name: str) -> None:
    work = job.folder.with_name(job.id + ".partial")
    try:
        job.state = "running"
        job.report(1, 4, "Reading the CAD file")
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True)
        source = work / "source.step"
        shutil.move(str(upload), source)
        built = jobs._run_builder(job, "step_importer.py", {"file": str(source)}, work, 8, 94)
        source.unlink(missing_ok=True)
        manifest = describe(job, file_name, json.loads((work / "report.json").read_text(encoding="utf-8")), built)
        job.report(3, 97, "Saving the model")
        (work / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
        shutil.rmtree(job.folder, ignore_errors=True)
        work.rename(job.folder)
        job.result = jobs.summary(manifest, job.folder)
        job.progress, job.detail, job.state = 100, "Model ready", "done"
        jobs._trim()
    except Exception as error:
        problem = _problem(work)
        shutil.rmtree(work, ignore_errors=True)
        upload.unlink(missing_ok=True)
        job.error = problem or (str(error) if isinstance(error, jobs.BuildStopped) else f"The CAD file could not be opened ({type(error).__name__}).")
        job.state = "cancelled" if job.cancelled.is_set() else "error"


def _problem(work: Path) -> str:
    try:
        return (work / "problem.txt").read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def describe(job: jobs.Job, file_name: str, report: dict, built: dict) -> dict:
    names = list(built)
    vectors = jobs._explode(built, names)
    source = f"{file_name}" + (f", written by {report['written_by']}" if report.get("written_by") else "")
    parts = []
    for index, name in enumerate(names):
        part = built[name]
        copies = f" · {part['copies']} copies" if part["copies"] > 1 else ""
        volume = part["volume_mm3"] / 1000
        parts.append({
            "id": f"part-{index}", "mesh_name": name, "system": part["trail"][-1] if part["trail"] else "CAD assembly", "parent": job.name,
            "summary": f"{name}, as drawn in the maker's CAD file.", "role": "",
            "evidence": [f"Measured from {file_name}: {planner.describe_size(part['size_mm'])}" + (f", {volume:,.4g} cm³ of material" if volume > 0 else "")],
            "anchor_local": [value / 1000 for value in part["center_mm"]], "explode_vector": vectors[name],
            "specs": {"dimensions": f"{planner.describe_size(part['size_mm'])} (W × H × D){copies}", "materials": "Colour from the CAD file" if part["colour"] else "Not given in the CAD file", "accuracy": "Exact size from the CAD file"},
            "sound_key": "ambient", "sources": [], "provenance": "maker CAD",
        })
    evidence = {"kind": "maker-cad", "total": len(parts), "named_in_sources": len(parts), "sized_from_sources": len(parts), "estimated": 0, "overall": f"{planner.describe_size(report['overall_mm'])} overall", "warnings": []}
    return jobs._manifest(job.name, f"Opened from {source}.", "maker CAD", "STEP file", "Shapes and sizes come from the STEP file as supplied. FORM draws curved surfaces with small flat facets; the original file is kept for Export STEP.", [], evidence, parts, sound_key="", asset_license="As set by the maker of the CAD file", asset_credit=file_name)
