"""Make src/process/organs.bin: small, real organ shapes for the process screen, from BodyParts3D.

Run with .third_party/cad/.venv/bin/python tools/process_organs.py after setup. BodyParts3D, (c) The Database Center for Life
Science, licensed under CC Attribution 4.0 International. Changes made here: merged, thinned out and centred.
"""

from __future__ import annotations

import json
import re
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.assembly import anatomy  # noqa: E402

RED, BLUE, FLESH = 0xD8322F, 0x4263C9, 0xC4574F
VESSEL = r"arter|aort|trunk|vein|venous|tribut|branch|vena|coronary"
# Each organ: the pieces (what to look up, which names to keep, colour, how solid), and the grid in metres that thins them out.
ORGANS = {
    "heart": ([("heart", r"^wall|^ascending aorta|^arch of aorta|^pulmonary trunk|^superior vena cava", FLESH, 0.36), ("heart", r"cavity of left", RED, 1), ("heart", r"cavity of right", BLUE, 1)], 0.0014),
    "lungs": ([("lungs", r"bronch", 0xE6C3B4, 1), ("lungs", r"^(?!right anterior segmental).*arter", BLUE, 1), ("lungs", r"vein", RED, 1), ("trachea", r".", 0xE6C3B4, 1)], 0.0032),
    "stomach": ([("stomach", r".", 0xD98A74, 1)], 0),
    "small intestine": ([("small intestine", r".", 0xE2A088, 1)], 0.0036),
    "large intestine": ([("large intestine", r"colon|rectum|junction", 0xC77B66, 1), ("transverse colon", r".", 0xC77B66, 1)], 0.0025),
    "liver": ([("liver", r"segment|lobe of liver", 0x8E3B32, 1), ("gallbladder", r".", 0x5E8A4A, 1)], 0.0026),
    "kidneys": ([("kidney", r".", 0x9A3E36, 1)], 0),
    "brain": ([("brain", r"gyrus|lobe|cerebell|medulla|pons|midbrain|gyri|cortex|lobule|cuneus", 0xE3B3A6, 1)], 0.003),
    "pancreas": ([("pancreas", r".", 0xE3B070, 1)], 0.0012),
    "mouth": ([("tongue", r".", 0xD8706E, 1), ("teeth", r".", 0xF6F1E2, 1)], 0.0011),
    "body": ([("skin", r".", 0xE2B79C, 1)], 0.0075),
}


def read(atlas: dict, folder: Path, ids: list[str]) -> tuple[np.ndarray, np.ndarray]:
    records, points, faces, offset = {part["id"]: part for part in atlas["parts"]}, [], [], 0
    for part in (records[item] for item in dict.fromkeys(ids)):
        blob = (folder / f"body-{part['chunk']}.bin").read_bytes()
        points.append(np.frombuffer(blob, "<f4", part["vertexCount"] * 3, part["positions"]).reshape(-1, 3))
        faces.append(np.frombuffer(blob, "<u4", part["indexCount"], part["indices"]).reshape(-1, 3).astype(np.int64) + offset)
        offset += part["vertexCount"]
    return np.concatenate(points).astype(float), np.concatenate(faces)


def thin(points: np.ndarray, faces: np.ndarray, grid: float) -> tuple[np.ndarray, np.ndarray]:
    """Join the points that share a small cube of space, and drop the triangles that vanish."""
    _, where = np.unique(np.round(points / (grid or 1e-6)).astype(np.int64), axis=0, return_inverse=True)
    where = where.reshape(-1)
    count = np.bincount(where)
    joined = np.stack([np.bincount(where, points[:, axis]) / count for axis in range(3)], axis=1)
    faces = where[faces]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    _, first = np.unique(np.sort(faces, axis=1), axis=0, return_index=True)
    faces = faces[np.sort(first)]
    kept, again = np.unique(faces, return_inverse=True)
    return joined[kept], again.reshape(-1, 3)


def main() -> None:
    atlas, header, body = anatomy.load_atlas(), {}, b""
    for name, (pieces, grid) in ORGANS.items():
        made = []
        for asked, keep, colour, solid in pieces:
            parts = [part for part in anatomy.select(asked)["parts"] if re.search(keep, part["name"], re.I)]
            if name == "heart" and colour == FLESH:
                parts = [part for part in parts if not re.search(r"branch|coronary", part["name"], re.I)]
            made.append((*thin(*read(atlas, anatomy.ATLAS, [mesh for part in parts for mesh in part["meshes"]]), grid), colour, solid))
        every = np.concatenate([points for points, *_ in made])
        middle, size = (every.min(0) + every.max(0)) / 2, float((every.max(0) - every.min(0)).max() / 2)
        header[name] = []
        for points, faces, colour, solid in made:
            wide = len(points) > 65535
            header[name].append({"points": len(points), "faces": len(faces), "wide": wide, "color": colour, "solid": solid, "at": len(body)})
            body += np.round((points - middle) / size * 32767).astype("<i2").tobytes()
            body += b"\0" * (-len(body) % 4) + faces.astype("<u4" if wide else "<u2").tobytes()
            body += b"\0" * (-len(body) % 4)
        print(name, sum(item["faces"] for item in header[name]))
    text = json.dumps(header, separators=(",", ":")).encode()
    text += b" " * (-(len(text) + 4) % 4)
    target = ROOT / "src" / "process" / "organs.bin"
    target.write_bytes(struct.pack("<I", len(text)) + text + body)
    print(target.stat().st_size)


if __name__ == "__main__":
    main()
