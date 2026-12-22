#!/usr/bin/env python3
"""Mesh a STEP assembly again, finely enough that facets do not show at a chosen print size."""

from __future__ import annotations

import re
import sys
from pathlib import Path

import numpy as np
import trimesh
from build123d import import_step
from OCP.BRep import BRep_Tool
from OCP.BRepTools import BRepTools
from OCP.TopAbs import TopAbs_Orientation
from OCP.TopLoc import TopLoc_Location

STEP_MM = 0.04  # how far a printed curve may be from the true one, well under one layer


def surface(shape) -> tuple[np.ndarray, np.ndarray]:
    """The triangles of a meshed shape. build123d's own tessellate reads them far more slowly."""
    points, faces, count = [], [], 0
    for face in shape.faces():
        place = TopLoc_Location()
        mesh = BRep_Tool.Triangulation_s(face.wrapped, place)
        if mesh is None:
            continue
        move = place.Transformation()
        nodes = [mesh.Node(i).Transformed(move) for i in range(1, mesh.NbNodes() + 1)]
        points += [(node.X(), node.Y(), node.Z()) for node in nodes]
        corners = np.array([mesh.Triangle(i).Get() for i in range(1, mesh.NbTriangles() + 1)]).reshape(-1, 3)
        if face.wrapped.Orientation() == TopAbs_Orientation.TopAbs_REVERSED:
            corners = corners[:, [0, 2, 1]]
        faces.append(corners - 1 + count)
        count += len(nodes)
    return np.array(points), np.concatenate(faces)


def main() -> int:
    source, target, size = Path(sys.argv[1]), Path(sys.argv[2]), float(sys.argv[3])
    whole = import_step(str(source))
    scale = size / max(whole.bounding_box().size)
    groups: dict[str, list[trimesh.Trimesh]] = {}
    for shape in whole.children or [whole]:
        reach = max(shape.bounding_box().size)
        for angle in (0.12, 0.35):
            # Small parts get no more detail than a printer can show.
            shape.mesh(max(STEP_MM / scale, reach * 0.0002), angle)
            points, faces = surface(shape)
            if len(faces) < 40000:
                break
            # Springs have so many curves that they need fewer steps. The CAD library keeps an existing
            # fine mesh unless it is cleared first.
            BRepTools.Clean_s(shape.wrapped)
        # STEP files name the solids of one part "Front tires-0", "Front tires-1" and so on.
        groups.setdefault(re.sub(r"-\d+$", "", shape.label), []).append(trimesh.Trimesh(points / 1000.0, faces, process=False))
    scene = trimesh.Scene()
    for name, meshes in groups.items():
        # Loaders change names with spaces in them, so the exact name travels as metadata too.
        scene.add_geometry(trimesh.util.concatenate(meshes), node_name=name, geom_name=name, metadata={"part": name})
    target.write_bytes(scene.export(file_type="glb"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
