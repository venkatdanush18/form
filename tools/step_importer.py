#!/usr/bin/env python3
"""Open a maker's STEP file and split it into named FORM parts at their exact size.

Arguments: recipe.json (holds the STEP path), output folder. Output: model.glb in metres,
model.step (the untouched original) and report.json with measured sizes.
"""

from __future__ import annotations

import json
import math
import re
import shutil
import sys
from collections import Counter, OrderedDict
from pathlib import Path

import numpy as np
import trimesh
from build123d import Location, import_step
from trimesh.visual.material import PBRMaterial

MAX_PARTS = 400
GROUP_FROM = 4  # this many identical fasteners or fittings become one part with copies


def clean(name: str) -> str:
    text = re.sub(r"\s+", " ", re.sub(r"[_{}\[\]<>|\\/:]+", " ", name or "")).strip()
    return "" if re.fullmatch(r"(=>)?\W*\d*(:\d+)*\W*|(solid|compound|shape|part|body|open cascade.*)\W*\d*", text, re.I) else text[:60]


def leaves(shape, trail: list[str], colour=None, place=Location()):
    """Every solid with its own name, its assembly path, colour and position."""
    colour = shape.color or colour
    label = clean(shape.label)
    if shape.children:
        place = place * shape.location  # a child's position is relative to its assembly
        for child in shape.children:
            yield from leaves(child, [*trail, label] if label else trail, colour, place)
        return
    shape = shape.moved(place)
    solids = list(shape.solids())
    if 1 < len(solids) <= 60:
        for index, solid in enumerate(solids, start=1):
            yield f"{label or 'Body'} {index}", [*trail, label] if label else trail, colour, solid
    else:
        yield label, trail, colour, shape


def written_by(header: str) -> str:
    """The program named in the file header, which is the sixth field of FILE_NAME."""
    record = re.search(r"FILE_NAME\s*\((.*?)\)\s*;", header, re.S)
    fields = re.findall(r"'((?:[^']|'')*)'", record.group(1)) if record else []
    return fields[-2].strip() if len(fields) > 5 else ""


def upright(header: str) -> bool:
    """FORM's own exports are y-up, and name build123d as their program. Most CAD programs use z-up."""
    return written_by(header) == "build123d"


def likeness(shape) -> tuple:
    """Equal for copies of one part, however they are turned, and different when the sizes differ."""
    return tuple(float(f"{value:.4g}") for value in (abs(shape.volume), shape.area))


def mesh_of(shape, tolerance: float):
    vertices, faces = shape.tessellate(tolerance, 0.35)
    if not faces:
        return None
    mesh = trimesh.Trimesh(np.array([[p.X, p.Y, p.Z] for p in vertices]), np.array(faces), process=False)
    return mesh


def main() -> int:
    recipe, output = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2])
    source = Path(recipe["file"])
    header = source.open("rb").read(4096).decode("latin-1")
    if "ISO-10303-21" not in header:
        (output / "problem.txt").write_text("This is not a STEP file.", encoding="utf-8")
        return 0
    print(json.dumps({"part": "the CAD file", "done": 0, "total": 1}), flush=True)
    root = import_step(str(source))
    y_up = upright(header)
    found = [item for item in leaves(root, []) if item[3].faces()]
    if not found:
        (output / "problem.txt").write_text("This STEP file has no solid or surface geometry.", encoding="utf-8")
        return 0

    groups: OrderedDict[tuple, dict] = OrderedDict()
    kinds = [(label, likeness(shape)) for label, _, _, shape in found]
    copies = Counter(kinds)
    for index, (label, trail, colour, shape) in enumerate(found):
        same = label and copies[kinds[index]] >= (2 if len(found) > MAX_PARTS else GROUP_FROM)
        key = (*kinds[index], tuple(trail)) if same else (label, index)
        group = groups.setdefault(key, {"label": label, "trail": trail, "colour": colour, "shapes": []})
        group["shapes"].append(shape)
    if len(groups) > MAX_PARTS:
        (output / "problem.txt").write_text(f"This file has {len(groups)} different parts. FORM can open up to {MAX_PARTS}. Export a smaller assembly from your CAD program.", encoding="utf-8")
        return 0

    whole = root.bounding_box()
    overall = max(whole.size.X, whole.size.Y, whole.size.Z)
    scene, report, used = trimesh.Scene(), [], set()
    turn = np.eye(3) if y_up else np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=float)
    total = len(groups)
    for index, group in enumerate(groups.values(), start=1):
        name = group["label"] or f"Part {index}"
        base, copy = name, 2
        while name.casefold() in used:
            name, copy = f"{base} ({copy})", copy + 1
        used.add(name.casefold())
        meshes, volume, sizes = [], 0.0, []
        for shape in group["shapes"]:
            bounds = shape.bounding_box()
            size = [bounds.size.X, bounds.size.Y, bounds.size.Z]
            sizes.append(size)
            mesh = mesh_of(shape, max(max(size) * 0.0015, overall * 0.00015, 0.005))
            if mesh is not None:
                meshes.append(mesh)
            volume += abs(shape.volume)
        if not meshes:
            continue
        mesh = trimesh.util.concatenate(meshes)
        mesh.vertices = mesh.vertices @ turn.T
        low, high = mesh.bounds
        mesh.vertices = mesh.vertices / 1000
        mesh = trimesh.graph.smooth_shade(mesh, angle=math.radians(30))
        rgba = [round(value * 255) for value in tuple(group["colour"])] if group["colour"] else [176, 182, 188, 255]
        mesh.visual = trimesh.visual.TextureVisuals(material=PBRMaterial(name="cad", baseColorFactor=rgba, metallicFactor=0.25, roughnessFactor=0.45, doubleSided=True, **({"alphaMode": "BLEND"} if rgba[3] < 250 else {})))
        scene.add_geometry(mesh, node_name=name, geom_name=name)
        report.append({
            "name": name, "trail": [item for item in group["trail"] if item], "copies": len(group["shapes"]), "size_mm": (np.abs(turn) @ np.array(sizes[0])).tolist(),
            "measured_mm": (high - low).tolist(), "center_mm": ((high + low) / 2).tolist(), "volume_mm3": volume, "triangles": len(mesh.faces),
            "colour": rgba[:3] if group["colour"] else None,
        })
        print(json.dumps({"part": name, "done": index, "total": total}), flush=True)
    (output / "model.glb").write_bytes(scene.export(file_type="glb"))
    shutil.copyfile(source, output / "model.step")
    (output / "report.json").write_text(json.dumps({
        "parts": report, "written_by": program if len(program := written_by(header)) > 1 else "",
        "overall_mm": (np.abs(turn) @ np.array([whole.size.X, whole.size.Y, whole.size.Z])).tolist(),
    }), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
