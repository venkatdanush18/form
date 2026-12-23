#!/usr/bin/env python3
"""Tries many small changes to an object made of pieces, and keeps those that make its picture look more like its name.

The local model often picks the right pieces but puts one on the wrong side, or makes it too big. Asking it again takes
half a minute. Drawing a rough picture and scoring it with CLIP (MIT licence) takes less than half a second, so this
tries other pieces, colours, sides and sizes, one at a time. Nothing leaves the computer.
Usage: shape_search.py request.json clip-folder   with {"name", "names", "answer", "seconds"} in the request
"""

from __future__ import annotations

import copy
import json
import math
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.assembly import layout, looks, pieces, planner  # noqa: E402
from cad_builder import FALLBACK, flowing  # noqa: E402
from likeness_check import OTHERS, picture_of  # noqa: E402
from model_picker import Clip  # noqa: E402

RING = 20
SAYINGS = ["a 3D model of a {}", "a photo of a {}", "a {}"]
JUNK = ["random geometric shapes", "abstract sculpture", "pile of boxes", "broken machine part", "toy blocks"]
SMALLER = list(pieces.SIZES)
STEP, BIG_STEP = 0.2, 0.8  # a smaller gain is noise, and the body changes the whole object


def _grid(rows: np.ndarray, closed: bool = True) -> np.ndarray:
    """Triangles of a surface given as rings of points."""
    if closed:
        rows = np.concatenate([rows, rows[:, :1]], axis=1)
    a, b, c, d = rows[:-1, :-1], rows[1:, :-1], rows[1:, 1:], rows[:-1, 1:]
    return np.concatenate([np.stack([a, b, c], 2).reshape(-1, 3, 3), np.stack([a, c, d], 2).reshape(-1, 3, 3)])


def _capped(rings: np.ndarray, ends: str = "closed") -> np.ndarray:
    fans = [np.stack([np.broadcast_to(ring.mean(0), ring.shape), ring, np.roll(ring, -1, 0)], 1) for ring, open_ in ((rings[0], ends in {"bottom", "both"}), (rings[-1], ends in {"top", "both"})) if not open_]
    return np.concatenate([_grid(rings), *fans])


def _polygon(points: np.ndarray) -> list[tuple[int, int, int]]:
    """Triangles that fill an outline, cut off one corner at a time."""
    left, result = list(range(len(points))), []
    area = lambda a, b, c: (points[b][0] - points[a][0]) * (points[c][1] - points[a][1]) - (points[b][1] - points[a][1]) * (points[c][0] - points[a][0])
    if sum(points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1] for i in left) < 0:
        left.reverse()
    while len(left) > 3:
        for index in range(len(left)):
            a, b, c = left[index - 1], left[index], left[(index + 1) % len(left)]
            if area(a, b, c) > 0 and not any(area(a, b, p) >= 0 and area(b, c, p) >= 0 and area(c, a, p) >= 0 for p in left if p not in (a, b, c)):
                break
        else:
            index, a, b, c = 0, left[-1], left[0], left[1]
        result.append((a, b, c))
        left.pop(index)
    return [*result, tuple(left)]


def _tube(line: np.ndarray, radius: float) -> np.ndarray:
    along = np.gradient(line, axis=0)
    along /= np.maximum(np.linalg.norm(along, axis=1, keepdims=True), 1e-9)
    side = np.cross(along, [0.31, 0.17, 0.93])
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    turn = np.linspace(0, 2 * math.pi, 9)[:-1]
    return _capped(line[:, None] + radius * (np.cos(turn)[None, :, None] * side[:, None] + np.sin(turn)[None, :, None] * np.cross(along, side)[:, None]))


def rough(part: dict) -> np.ndarray:
    """Triangles of one part round its own middle. Good enough for a small picture."""
    size, axis = np.array(part["size"], float), "xyz".index(part["axis"])
    drawn, shape = part.get("drawing"), part["shape"]
    if not drawn:
        ball = [[math.sin(a) or 0.02, 0.5 - 0.5 * math.cos(a)] for a in np.linspace(0.05, math.pi - 0.05, 9)]
        if shape in {"blades", "cage"}:
            across = [index for index in range(3) if index != axis]
            count, leaves = part.get("detail") or 4, []
            for number in range(count):
                angles = 2 * math.pi * number / count + np.array([-0.3, 0.3]) * (1 if shape == "blades" else 0.12)
                leaf = np.zeros((4, 3))
                leaf[1:3, across[0]], leaf[1:3, across[1]] = np.cos(angles) * size[across[0]] / 2, np.sin(angles) * size[across[1]] / 2
                leaf[1, axis], leaf[2, axis] = -size[axis] / 3, size[axis] / 3
                leaves.append(leaf[[0, 1, 2]])
            return np.array(leaves)
        if shape == "coil":
            turns = np.linspace(0, 2 * math.pi * (part.get("detail") or 6), 90)
            line = np.zeros((90, 3))
            across = [index for index in range(3) if index != axis]
            line[:, across[0]], line[:, across[1]], line[:, axis] = np.cos(turns) * size[across[0]] * 0.45, np.sin(turns) * size[across[1]] * 0.45, np.linspace(-0.45, 0.45, 90) * size[axis]
            return _tube(line, min(size) * 0.05)
        if shape == "frame":
            w, h, d = size
            bar = min(w, h) * 0.08
            return np.concatenate([rough({"size": s, "axis": "y", "shape": "box"}) + np.array(at) for s, at in (((w, bar, d), (0, h / 2 - bar / 2, 0)), ((w, bar, d), (0, bar / 2 - h / 2, 0)), ((bar, h, d), (w / 2 - bar / 2, 0, 0)), ((bar, h, d), (bar / 2 - w / 2, 0, 0)))])
        round_one = shape not in {"box", "panel", "circuit", "beam", "wedge"}
        drawn = {"make": "turned", "points": ball if shape in {"sphere"} else [[1, 0], [1, 1]], "curved": False} if round_one else {"make": "lofted", "points": [[0, 1, 1], [1, 1, 1]], "curved": False, "round": 0}
    make, points = drawn["make"], np.array(drawn["points"], float)
    if make in {"turned", "lofted"}:
        points = flowing(points, 3) if drawn.get("curved") and len(points) > 2 else points
        turn = np.linspace(0, 2 * math.pi, RING + 1)[:-1]
        circle = np.stack([np.cos(turn), np.sin(turn)], 1)
        u, v = {0: (2, 1), 1: (0, 2), 2: (0, 1)}[axis]
        rings = np.zeros((len(points), RING, 3))
        if make == "turned":
            rings[:, :, u], rings[:, :, v], rings[:, :, axis] = points[:, :1] * circle[:, 0] * size[u] / 2, points[:, :1] * circle[:, 1] * size[v] / 2, (points[:, 1:] - 0.5) * size[axis]
        else:
            power = 2 / (2 + 8 * (1 - drawn.get("round", 0.3)))  # from an oval to a rounded block
            block = np.sign(circle) * np.abs(circle) ** power
            rings[:, :, u], rings[:, :, v], rings[:, :, axis] = points[:, 1:2] * block[:, 0] * size[u] / 2, points[:, 2:3] * block[:, 1] * size[v] / 2, (points[:, :1] - 0.5) * size[axis]
        return _capped(rings, drawn.get("open", "closed"))
    if make == "bent":
        thick = max(sorted(size)[1] * drawn["thick"], max(size) * 0.012) if min(size) > max(size) * 0.02 else min(size)
        radius = min(thick, max(min(size), max(size) * 0.012)) / 2
        lines = [np.array(line, float) for line in [*(drawn.get("strokes") or []), points]]
        room = np.maximum(size - 2 * radius, 0)
        return np.concatenate([_tube((flowing(line, 4) if drawn["curved"] and len(line) > 2 else line) * room - room / 2, radius) for line in lines])
    thin = drawn.get("across", int(size.argmin()))
    outline = flowing([*points, points[0]], 3)[:-1] if drawn["curved"] else points
    a, b = {0: (2, 1), 1: (0, 2), 2: (0, 1)}[thin]
    sheet = np.zeros((2, len(outline), 3))
    sheet[:, :, a], sheet[:, :, b] = (outline[:, 0] - 0.5) * size[a], (outline[:, 1] - 0.5) * size[b] * (-1 if thin == 1 else 1)
    sheet[0, :, thin], sheet[1, :, thin] = -size[thin] / 2, size[thin] / 2
    faces = np.array(_polygon(outline))
    return np.concatenate([_grid(sheet), sheet[0][faces], sheet[1][faces]])


def scene(answer: dict, name: str) -> tuple[np.ndarray, np.ndarray] | None:
    plan = pieces.assemble(answer)
    parts = planner.clean_plan(plan, name) if plan else []
    if len(parts) < 3:
        return None
    layout.solve(parts)
    for part in parts:
        part["evidence"] = []
    triangles, colours = [], []
    for part in looks.dress(parts):
        shape = rough(part)
        colour = np.array(part.get("tint") or FALLBACK[part["material"]][0]) / 255
        for at in part["positions"]:
            triangles.append(shape + np.array(at))
            colours.append(np.tile(colour, (len(shape), 1)))
    return np.concatenate(triangles), np.concatenate(colours)


class Judge:
    def __init__(self, clip: Clip, names: list[str]):
        self.clip = clip
        others = [other for other in OTHERS if other not in JUNK and not any(other in name or name in other for name in names)]
        self.own = clip.words([saying.format(name) for name in names for saying in SAYINGS])
        self.other = clip.words([f"a 3D model of a {other}" for other in [*others, *JUNK]])

    def score(self, answer: dict, name: str) -> float:
        try:
            made = scene(answer, name)
        except (ValueError, KeyError, ZeroDivisionError, IndexError, TypeError):
            return -99.0
        if made is None:
            return -99.0
        seen = self.clip.pictures(picture_of(*made, tile=224, dots=160_000))
        like, unlike = (seen @ self.own.T).mean(1) * 100, np.sort(seen @ self.other.T, axis=1)[:, -3:].mean(1) * 100
        # It has to look right from every side, and most of all from the front left, where people first see it.
        return float(np.average(like - 0.6 * unlike, weights=[2, 1, 1]))


def _with(answer: dict, index: int | None, **values) -> dict:
    other = copy.deepcopy(answer)
    (other["body"] if index is None else other["parts"][index]).update(values)
    return other


def _alike(kind: str) -> list[str]:
    known = pieces.library()
    return [other for other in known if other != kind and known[other]["group"] == known[kind]["group"]] if kind in known else []


def body_kinds(answer: dict) -> list[dict]:
    """Only bodies of much the same form: a cylinder may become a bottle, and never a cone, whatever the picture score says."""
    def form(kind: str) -> tuple[str, float, float]:
        piece = pieces.library()[kind]
        drawn = piece.get("drawing") or {"make": piece["shape"], "points": [[0.8, 0.8]]}
        at = 0 if drawn["make"] == "turned" else 1
        return drawn["make"], float(np.mean([point[min(at, len(point) - 1)] for point in drawn["points"]])), piece["size"][1] / max(piece["size"][0], piece["size"][2])
    kind = answer["body"].get("kind", "")
    if kind not in pieces.library():
        return []
    make, full, tall = form(kind)
    near = [(other, form(other)) for other in _alike(kind)]
    return [_with(answer, None, kind=other) for other, (way, fill, height) in near if way == make and abs(fill - full) < 0.25 and 0.4 < height / tall < 2.5]


def body_colours(answer: dict) -> list[dict]:
    """Paint on metal is a colour too: a fire extinguisher is red, whatever it is made of."""
    material = answer["body"].get("material")
    if material in {"wood", "glass", "stone", "concrete"}:
        return []
    painted = {"material": "painted-metal"} if material in {"steel", "aluminium", "dark-metal", "copper", "brass"} else {}
    return [_with(answer, None, colour=colour, **painted) for colour in looks.COLOURS if colour != answer["body"].get("colour")]


def body_sizes(answer: dict) -> list[dict]:
    w, h, d = answer["body"].get("size_mm") or (100, 100, 100)
    return [_with(answer, None, size_mm=[w * a, h * b, d * c]) for a, b, c in ((0.7, 1, 1), (1.4, 1, 1), (1, 0.7, 1), (1, 1.4, 1), (1, 1, 0.7), (1, 1, 1.4), (0.7, 1, 0.7), (1.4, 1, 1.4))]


def part_places(answer: dict, index: int) -> list[dict]:
    part = answer["parts"][index]
    kind = pieces.fitting(part)
    if pieces.library().get(kind, {}).get("stays") == "roll" or kind in pieces.UNDER:
        return []
    if kind in pieces.OVER:
        return [_with(answer, index, where=where) for where in ("middle", "front", "back")]
    if kind in pieces.POSTS and part.get("side") in {"bottom", "top"}:  # what carries the object stays under it
        return []
    result = [_with(answer, index, side=side, where=where) for side in ("top", "bottom", "front", "back") for where in ("middle", "high", "front", "back")
              if not (side in {"top", "bottom"} and where == "high" or side in {"front", "back"} and where in {"front", "back"})]
    return [*result, _with(answer, index, side="both sides", where="middle"), _with(answer, index, side="both sides", where="low")]


def part_kinds(answer: dict, index: int) -> list[dict]:
    part, known = answer["parts"][index], pieces.library()
    said = pieces.kind_of(part["name"])
    if pieces.fitting(part) in pieces.OVER | pieces.UNDER:  # a seat stays a seat, and a foot stays a foot
        return []
    return [_with(answer, index, kind=other) for other in _alike(pieces.fitting(part))  # and only what its name allows
            if pieces.fitting({**part, "kind": other}) == other and (not said or known[other]["group"] == known[said]["group"])]


def part_sizes(answer: dict, index: int) -> list[dict]:
    at = SMALLER.index(answer["parts"][index].get("size")) if answer["parts"][index].get("size") in SMALLER else 2
    return [_with(answer, index, size=SMALLER[near]) for near in (at - 1, at + 1) if 0 <= near < len(SMALLER)]


def search(answer: dict, name: str, judge: Judge, seconds: float) -> tuple[dict, float, float, int]:
    began, tried = time.monotonic(), 0
    first = best = judge.score(answer, name)
    late = lambda: time.monotonic() - began >= seconds
    seen = [index for index, part in enumerate(answer["parts"]) if part.get("side") != "inside"]
    steps = [body_kinds, body_colours, *(lambda now, index=index, way=way: way(now, index) for index in seen for way in (part_places, part_kinds)), body_sizes, *(lambda now, index=index: part_sizes(now, index) for index in seen)]
    for _ in range(3):
        start = best
        for step in steps:
            options = []
            for other in step(answer):
                if late():
                    break
                tried += 1
                options.append((judge.score(other, name), other))
            top = max(options, key=lambda item: item[0], default=(-99.0, None))
            if top[0] > best + (BIG_STEP if step in (body_kinds, body_colours) else STEP):
                best, answer = top
        if late() or best <= start:
            break
    return answer, first, best, tried


def main() -> int:
    request = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    judge = Judge(Clip(Path(sys.argv[2])), [name.casefold() for name in request["names"]])
    answer, first, best, tried = search(request["answer"], request["name"], judge, request.get("seconds", 45))
    print(json.dumps({"answer": answer, "before": round(first, 2), "after": round(best, 2), "tried": tried}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
