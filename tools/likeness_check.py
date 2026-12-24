#!/usr/bin/env python3
"""Does a finished model look like what it is called?

Draws the model from three sides and asks CLIP (MIT licence) whether its name fits better than other object names.
It also finds parts that hang in the air, and can save the picture for the vision model to look at.
Usage: likeness_check.py model.glb clip-folder [--picture file.jpg] name [other name ...]
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

from model_builder import load, pieces_of
from model_picker import Clip

OTHERS = [
    "wind turbine", "house", "bicycle", "motorcycle", "car", "table", "bottle", "computer", "airplane", "boat", "guitar", "clock", "shoe", "camera", "tree", "dog", "bridge",
    "tower", "pump", "pipe", "box", "toaster", "desk fan", "electric motor", "refrigerator", "vacuum cleaner", "table lamp", "armchair", "violin", "drill", "dam", "jet engine",
    "pile of boxes", "stack of slabs", "random geometric shapes", "abstract sculpture", "cylinder", "machine part",
]
# Measured on 18 of FORM's own builds: every clear likeness scored above -1.5, every jumble of shapes below -2.4.
MARGIN = -2.0


def draw(path: Path, tile: int = 336) -> list[Image.Image]:
    scene, blob = load(path)
    materials = scene.get("materials", [])
    corners, colours = [], []
    for _, piece in pieces_of(scene, blob):
        triangles = piece["points"][piece["faces"]]
        colour, material = [0.75, 0.75, 0.75], piece["primitive"].get("material")
        surface = materials[material].get("pbrMetallicRoughness", {}) if material is not None else {}
        if surface and "baseColorTexture" not in surface:
            colour = np.clip(surface.get("baseColorFactor", [0.8, 0.8, 0.8, 1])[:3], 0, 1) ** (1 / 2.2)
        corners.append(triangles)
        colours.append(np.tile(colour, (len(triangles), 1)))
    return picture_of(np.concatenate(corners), np.concatenate(colours), tile)


def picture_of(triangles: np.ndarray, colours: np.ndarray, tile: int = 336, dots: int = 900_000) -> list[Image.Image]:
    """The object as a cloud of shaded dots, from the front left, the front and the right."""
    middle = (triangles.reshape(-1, 3).min(0) + triangles.reshape(-1, 3).max(0)) / 2
    normal = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    area = np.linalg.norm(normal, axis=1)
    rng = np.random.default_rng(7)
    pick = rng.choice(len(triangles), dots, p=area / area.sum())
    a, b = rng.random((2, len(pick)))
    flip = a + b > 1
    a[flip], b[flip] = 1 - a[flip], 1 - b[flip]
    chosen = triangles[pick]
    points = chosen[:, 0] + a[:, None] * (chosen[:, 1] - chosen[:, 0]) + b[:, None] * (chosen[:, 2] - chosen[:, 0]) - middle
    facing = normal[pick] / np.maximum(area[pick], 1e-20)[:, None]
    images = []
    for turn, tilt in ((-35, 15), (0, 8), (-90, 8)):
        turn, tilt = math.radians(turn), math.radians(tilt)
        view = np.array([[1, 0, 0], [0, math.cos(tilt), -math.sin(tilt)], [0, math.sin(tilt), math.cos(tilt)]]) @ np.array([[math.cos(turn), 0, math.sin(turn)], [0, 1, 0], [-math.sin(turn), 0, math.cos(turn)]])
        seen = points @ view.T
        low, high = seen.min(0), seen.max(0)
        seen = (seen - (low + high) / 2) / (max(high[0] - low[0], high[1] - low[1]) * 1.12)
        shade = 0.35 + 0.65 * np.abs(facing @ view.T @ np.array([0.35, 0.6, 0.72]))
        column, row = ((seen[:, 0] + 0.5) * tile).astype(int), ((0.5 - seen[:, 1]) * tile).astype(int)
        order = np.argsort(seen[:, 2])
        image = np.full((tile, tile, 3), 255, np.uint8)
        image[row[order], column[order]] = (colours[pick][order] * shade[order][:, None] * 255).astype(np.uint8)
        images.append(Image.fromarray(image))
    return images


def loose(path: Path) -> list[str]:
    """Parts that touch neither the rest of the object nor the ground."""
    scene, blob = load(path)
    rng, clouds = np.random.default_rng(7), {}
    for _, piece in pieces_of(scene, blob):
        triangles = piece["points"][piece["faces"]]
        area = np.linalg.norm(np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]), axis=1)
        if area.sum() > 0:
            chosen = triangles[rng.choice(len(triangles), 2500, p=area / area.sum())]
            share = rng.dirichlet((1, 1, 1), len(chosen))
            clouds.setdefault(piece["label"] or str(piece["node"]), []).append((chosen * share[:, :, None]).sum(1))
    clouds = {name: np.concatenate(points) for name, points in clouds.items()}
    everything = np.concatenate(list(clouds.values()))
    low, high = everything.min(0), everything.max(0)
    near, names = max(high - low) * 0.012, list(clouds)
    trees = [cKDTree(clouds[name]) for name in names]
    lows, highs = np.array([clouds[name].min(0) for name in names]), np.array([clouds[name].max(0) for name in names])
    group = list(range(len(names)))
    for a in range(len(names)):
        for b in range(a):
            if group[a] == group[b] or (lows[a] > highs[b] + near).any() or (lows[b] > highs[a] + near).any():
                continue
            # Points on a large face lie far apart, so what counts is how dense the larger part's own points are.
            apart = near + max(np.linalg.norm(highs[index] - lows[index]) for index in (a, b)) * 0.012
            inside = ((lows[a] >= lows[b] - near) & (highs[a] <= highs[b] + near)).all() or ((lows[b] >= lows[a] - near) & (highs[b] <= highs[a] + near)).all()
            if inside or trees[a].query(clouds[names[b]], distance_upper_bound=apart)[0].min() < apart:
                old, new = group[a], group[b]
                group = [new if item == old else item for item in group]
    size = {item: sum(np.prod(highs[index] - lows[index]) for index in range(len(names)) if group[index] == item) for item in set(group)}
    main_group = max(size, key=size.get)
    grounded = {group[index] for index in range(len(names)) if lows[index][1] < low[1] + near}
    return [name for index, name in enumerate(names) if group[index] != main_group and group[index] not in grounded]


def main() -> int:
    given, picture = sys.argv[3:], None
    if given[0] == "--picture":
        picture, given = given[1], given[2:]
    names = [name.casefold() for name in given]
    others = [other for other in OTHERS if not any(other in name or name in other for name in names)]
    clip = Clip(Path(sys.argv[2]))
    views = draw(Path(sys.argv[1]))
    if picture:
        sheet = Image.new("RGB", (sum(view.width for view in views), views[0].height), "white")
        for index, view in enumerate(views):
            sheet.paste(view, (index * view.width, 0))
        sheet.save(picture, quality=88)
    pictures, words = clip.pictures(views), clip.words([f"a 3D model of a {name}" for name in [*names, *others]])
    best = (pictures @ words.T).max(0) * 100
    margin = float(best[:len(names)].max() - best[len(names):].max())
    print(json.dumps({"recognisable": margin > MARGIN, "margin": round(margin, 1), "closest": [*names, *others][int(best.argmax())],
                      "others": [others[int(index)] for index in np.argsort(-best[len(names):])[:3]], "loose": loose(Path(sys.argv[1]))}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
