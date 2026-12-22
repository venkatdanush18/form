#!/usr/bin/env python3
"""Write selected BodyParts3D structures to a named GLB (metres, y up) and measure each one."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

COLOURS = {
    "skeletal": (232, 222, 198), "muscular": (160, 62, 56), "arterial": (196, 40, 44), "venous": (62, 88, 168), "nervous": (232, 200, 116),
    "respiratory": (222, 150, 150), "digestive": (206, 132, 104), "sensory": (208, 214, 220), "connective": (214, 208, 190), "cardiac": (174, 54, 58),
    "reproductive": (206, 150, 142), "urinary": (166, 84, 66), "integumentary": (224, 178, 150), "endocrine": (214, 160, 84), "lymphatic": (124, 92, 128),
}


def main() -> int:
    recipe, output = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2])
    folder = Path(recipe["atlas_dir"])
    atlas = json.loads((folder / "atlas.json").read_text(encoding="utf-8"))
    records = {part["id"]: part for part in atlas["parts"]}
    chunks: dict[int, bytes] = {}
    materials: dict[str, PBRMaterial] = {}
    scene, report = trimesh.Scene(), []
    for index, group in enumerate(recipe["parts"], start=1):
        positions, normals, faces, offset = [], [], [], 0
        for mesh_id in group["meshes"]:
            part = records[mesh_id]
            if part["chunk"] not in chunks:
                chunks[part["chunk"]] = (folder / f"body-{part['chunk']}.bin").read_bytes()
            blob, count = chunks[part["chunk"]], part["vertexCount"]
            positions.append(np.frombuffer(blob, "<f4", count * 3, part["positions"]).reshape(-1, 3))
            normals.append(np.frombuffer(blob, "<i2", count * 3, part["normals"]).reshape(-1, 3) / 32767.0)
            faces.append(np.frombuffer(blob, "<u4", part["indexCount"], part["indices"]).reshape(-1, 3).astype(np.int64) + offset)
            offset += count
        system = group["material"]
        see_through = system == "integumentary" and group["name"].casefold() == "skin" and len(recipe["parts"]) > 1
        key = f"{system}-clear" if see_through else system
        if key not in materials:
            materials[key] = PBRMaterial(name=key, baseColorFactor=[*COLOURS[system], 46 if see_through else 255], metallicFactor=0.0, roughnessFactor=0.55, doubleSided=not see_through, alphaMode="BLEND" if see_through else "OPAQUE")
        mesh = trimesh.Trimesh(np.concatenate(positions), np.concatenate(faces), vertex_normals=np.concatenate(normals), process=False)
        mesh.visual = trimesh.visual.TextureVisuals(material=materials[key])
        scene.add_geometry(mesh, node_name=group["name"], geom_name=group["name"])
        low, high = mesh.bounds
        report.append({"name": group["name"], "measured_mm": ((high - low) * 1000).tolist(), "center_mm": ((high + low) * 500).tolist(), "triangles": len(mesh.faces), "notes": []})
        if index % 10 == 0 or index == len(recipe["parts"]):
            print(json.dumps({"part": group["name"], "done": index, "total": len(recipe["parts"])}), flush=True)
    (output / "model.glb").write_bytes(scene.export(file_type="glb", include_normals=True))
    (output / "report.json").write_text(json.dumps({"parts": report}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
