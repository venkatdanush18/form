#!/usr/bin/env python3
"""Draw the pieces of a Nagara temple from the recipe that backend/assembly/temple_kit.py writes.

Usage: temple_builder.py recipe.json output-folder textures-folder
Every piece is made of closed solids. Pieces are drawn with x to the side, y away from the entrance and z up,
then stretched to the box in the recipe, so a piece always has the size its label states.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image, ImageFilter
from trimesh.visual.material import PBRMaterial

from cad_builder import in_file, painted

STONE = {"pink": (224, 198, 184), "red": (164, 92, 70), "yellow": (206, 172, 122), "grey": (150, 146, 138), "white": (226, 222, 212), "granite": (176, 168, 160)}
QUARTERS = [(1, 0), (0, 1), (-1, 0), (0, -1)]
SQUARE = [(1, -1), (1, 1), (-1, 1), (-1, -1)]
MOULDING = [(0, 1.0), (0.10, 1.0), (0.11, 0.97), (0.2, 0.99), (0.28, 0.955), (0.42, 0.955), (0.43, 0.985), (0.52, 0.985), (0.53, 0.945), (0.8, 0.945), (0.81, 0.985), (0.9, 1.0), (1, 1.0)]
PILLAR = [(0, 1.4), (0.06, 1.35), (0.08, 1.05), (0.30, 1.0), (0.31, 1.16), (0.35, 1.16), (0.36, 0.92), (0.58, 0.90), (0.60, 1.1), (0.64, 0.86), (0.78, 0.84), (0.83, 1.2), (0.86, 1.0), (0.94, 1.75), (1, 1.75)]
WALL = [(0, 1.0), (0.05, 1.0), (0.06, 0.96), (0.11, 0.985), (0.14, 0.94), (0.19, 0.94), (0.20, 0.97), (0.24, 0.97), (0.25, 0.92), (0.72, 0.92), (0.73, 0.955), (0.78, 0.955), (0.79, 0.925), (0.86, 0.925), (0.90, 0.97), (0.95, 1.0), (1, 1.0)]

Solid = tuple[np.ndarray, np.ndarray]


def closed(points, faces) -> Solid:
    """A solid with its surface facing outwards."""
    points, faces = np.asarray(points, float), np.asarray(faces, int)
    a, b, c = points[faces[:, 0]], points[faces[:, 1]], points[faces[:, 2]]
    return points, faces if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() >= 0 else faces[:, ::-1]


def ring_faces(low: int, high: int, count: int) -> list[tuple[int, int, int]]:
    return [face for i in range(count) for face in ((low + i, low + (i + 1) % count, high + (i + 1) % count), (low + i, high + (i + 1) % count, high + i))]


def loft(plan, profile, half: float = 1.0, half_y: float | None = None) -> Solid:
    """A plan outline carried upwards. The profile lists heights and how wide the outline is there."""
    half_y, count = half if half_y is None else half_y, len(plan)
    points = [(x * half * wide, y * half_y * wide, z) for z, wide in profile for x, y in plan]
    faces = [face for level in range(len(profile) - 1) for face in ring_faces(level * count, (level + 1) * count, count)]
    low, high = len(points), len(points) + 1
    last = (len(profile) - 1) * count
    points += [(0, 0, profile[0][0]), (0, 0, profile[-1][0])]
    faces += [(low, (i + 1) % count, i) for i in range(count)] + [(high, last + i, last + (i + 1) % count) for i in range(count)]
    return closed(points, faces)


def block(width: float, deep: float, tall: float) -> Solid:
    return loft(SQUARE, [(0, 1), (tall, 1)], width / 2, deep / 2)


def moved(solid: Solid, x: float = 0, y: float = 0, z: float = 0, scale: float = 1, turn: tuple[int, int] = (1, 0)) -> Solid:
    points, (c, s) = solid[0] * scale, turn
    return np.column_stack([points[:, 0] * c - points[:, 1] * s + x, points[:, 0] * s + points[:, 1] * c + y, points[:, 2] + z]), solid[1]


def joined(solids: list[Solid]) -> Solid:
    starts = np.cumsum([0, *(len(points) for points, _ in solids)])
    return np.vstack([points for points, _ in solids]), np.vstack([faces + start for (_, faces), start in zip(solids, starts)])


def stepped(steps: int) -> list[tuple[float, float]]:
    """The square plan of a Nagara tower, whose faces project in steps."""
    face = [1 - 0.055 * i for i in range(steps + 1)]
    reach = [0.36 + (face[-1] - 0.36) * i / max(1, steps) for i in range(steps + 1)]
    corner = []
    for i in range(steps + 1):
        if i:
            corner.append((face[i], reach[i - 1]))
        corner.append((face[i], reach[i]))
    # On the diagonal the last corner is its own mirror image.
    half = corner + [(y, x) for x, y in reversed(corner[:-1])]
    outline = [(x * c - y * s, x * s + y * c) for c, s in QUARTERS for x, y in half]
    return [point for i, point in enumerate(outline) if math.dist(point, outline[i - 1]) > 1e-6]


def circle(count: int, ribs: float = 0) -> list[tuple[float, float]]:
    return [((1 - ribs * (i % 2)) * math.cos(2 * math.pi * i / count), (1 - ribs * (i % 2)) * math.sin(2 * math.pi * i / count)) for i in range(count)]


def curved(bands: int, steps: int, top: float = 0.20, power: float = 1.75) -> Solid:
    """One spire of height 1 and half width 1, cut into the horizontal bands of a Nagara tower."""
    profile = []
    for band in range(bands):
        for share, cut in ((0, 1.0), (0.60, 1.0), (0.64, 0.95), (0.98, 0.95)):
            t = (band + share) / bands
            profile.append((t, (top + (1 - top) * (1 - t**power)) * cut))
    return loft(stepped(steps), [*profile, (1.0, top * 0.95)])


AMALAKA = [(0, 0.55), (0.18, 0.88), (0.48, 1.0), (0.80, 0.88), (1.0, 0.5)]
KALASHA = [(0, 0.55), (0.07, 0.86), (0.24, 1.0), (0.38, 0.66), (0.46, 0.3), (0.52, 0.5), (0.58, 0.3), (0.72, 0.24), (1.0, 0.015)]


def slab(w, d, h, detail):
    # The moulding is a share of the smaller side, so a long platform does not get wide steps.
    depth = min(1.0, 6 * h / min(w, d))
    long = [(z * h, 1 - (1 - wide) * depth) for z, wide in MOULDING]
    count, points = 4, []
    inset = [(1 - wide) * min(w, d) / 2 for _, wide in long]
    for (z, _), cut in zip(long, inset):
        points += [(x * (w / 2 - cut), y * (d / 2 - cut), z) for x, y in SQUARE]
    faces = [face for level in range(len(long) - 1) for face in ring_faces(level * count, (level + 1) * count, count)]
    last = (len(long) - 1) * count
    return closed(points, faces + [(2, 1, 0), (3, 2, 0), (last, last + 1, last + 2), (last, last + 2, last + 3)])


def stairs(w, d, h, detail):
    """Steps between two low side walls. The top step is at the back."""
    steps, wall = max(3, min(int(detail) or 10, 60)), w * 0.06
    section = [(0.0, 0.0)]
    for step in range(steps):
        out = d * (1 - step / steps)
        section += [(out, h * step / steps), (out, h * (step + 1) / steps)]
    section.append((0.0, h))
    inner, count = w - 2 * wall, len(section)
    points = [(side * inner / 2, -out, z) for side in (-1, 1) for out, z in section]
    faces = ring_faces(0, count, count)
    # Every step sees the bottom back corner, so its side closes as a fan.
    faces += [(0, i, i + 1) for i in range(1, count - 1)] + [(count, count + i + 1, count + i) for i in range(1, count - 1)]
    solids = [closed(points, faces)]
    slope = [(0.0, 0.0), (d, 0.0), (d, h * 0.16), (d * 0.94, h * 0.2), (0.0, h * 1.0)]
    for side in (-1, 1):
        x = side * (w - wall) / 2
        cheek = [(x + edge * wall / 2, -out, z) for edge in (-1, 1) for out, z in slope]
        solids.append(closed(cheek, ring_faces(0, 5, 5) + [(0, i, i + 1) for i in range(1, 4)] + [(5, 6 + i, 5 + i) for i in range(1, 4)]))
    return joined(solids)


def pillars(w, d, h, detail):
    thick = min(h * 0.17, w * 0.13)
    pitch = max(h * 0.95, w / 7)
    across, along = (max(2, min(8, 2 * round(size / pitch / 2 + 0.5))) for size in (w, d))
    one = loft(circle(8), [(z * h, wide) for z, wide in PILLAR], thick / 2)
    beam = thick * 1.75
    spots = [(i / (across - 1) - 0.5, j / (along - 1) - 0.5) for i in range(across) for j in range(along)]
    return joined([moved(one, x * (w - beam), y * (d - beam)) for x, y in spots])


def eaves(w, d, h, detail):
    """A beam, then a sloping stone edge that hangs out, then a low parapet."""
    out = min(h * 0.55, w * 0.06)
    levels = [(0, out), (0.30, out), (0.31, out * 0.8), (0.42, out * 0.5), (0.44, 0.0), (0.50, 0.0), (0.74, out * 0.75), (0.76, out * 0.9), (1.0, out * 0.9)]
    points = [(x * (w / 2 - cut), y * (d / 2 - cut), z * h) for z, cut in levels for x, y in SQUARE]
    faces = [face for level in range(len(levels) - 1) for face in ring_faces(level * 4, level * 4 + 4, 4)]
    last = (len(levels) - 1) * 4
    solids = [closed(points, faces + [(2, 1, 0), (3, 2, 0), (last, last + 1, last + 2), (last, last + 2, last + 3)])]
    bracket = block(h * 0.16, out * 1.1, h * 0.22)
    for (c, s), long, reach in zip(QUARTERS, (d, w, d, w), (w, d, w, d)):
        count = max(3, min(16, round(long / (h * 1.1))))
        for k in range(count):
            along = (k / (count - 1) - 0.5) * (long - 4 * out)
            solids.append(moved(bracket, c * (reach / 2 - out * 0.95) - s * along, s * (reach / 2 - out * 0.95) + c * along, h * 0.2, turn=(-s, c)))
    return joined(solids)


def walls(w, d, h, detail):
    """A thick wall around a square room, open at the doorway, with small carved shrines on the outside."""
    outline = stepped(3)
    gate = 0.24
    # Start and end the outline at the two sides of the doorway, which faces -y.
    front = [i for i, (x, y) in enumerate(outline) if y < -0.99]
    right = max(front, key=lambda i: outline[i][0])
    path = [(gate, -1.0), *(outline[(right + k) % len(outline)] for k in range(len(outline))), (-gate, -1.0)]
    room = 0.62
    inside = []
    for x, y in path:
        reach = max(abs(x), abs(y))
        inside.append((x / reach * room, y / reach * room))
    inside[0], inside[-1] = (gate, -room), (-gate, -room)
    count, levels = len(path), len(WALL)
    points = [(x * wide * w / 2, y * wide * d / 2, z * h) for z, wide in WALL for x, y in path]
    points += [(x * w / 2, y * d / 2, z * h) for z, _ in WALL for x, y in inside]
    for level in range(levels):  # the doorway has straight sides
        points[level * count] = (gate * w / 2, points[level * count][1], WALL[level][0] * h)
        points[(level + 1) * count - 1] = (-gate * w / 2, points[(level + 1) * count - 1][1], WALL[level][0] * h)
    shift, faces = levels * count, []
    quad = lambda a, b, c, e: faces.extend([(a, b, c), (a, c, e)])
    for level in range(levels - 1):
        a, b = level * count, (level + 1) * count
        for i in range(count - 1):
            quad(a + i, a + i + 1, b + i + 1, b + i)
            quad(shift + a + i + 1, shift + a + i, shift + b + i, shift + b + i + 1)
        quad(shift + a, a, b, shift + b)
        quad(a + count - 1, shift + a + count - 1, shift + b + count - 1, b + count - 1)
    top = (levels - 1) * count
    for i in range(count - 1):
        quad(i + 1, i, shift + i, shift + i + 1)
        quad(top + i, top + i + 1, shift + top + i + 1, shift + top + i)
    solids = [closed(points, faces), moved(block(gate * w * 1.02, d * 0.17, h * 0.3), 0, -d / 2 * 0.80, h * 0.7)]
    frame = block(w * 0.035, d * 0.03, h * 0.66)
    solids += [moved(frame, side * (gate + 0.02) * w / 2, -d / 2 * 0.955, h * 0.04) for side in (-1, 1)]
    niche_w, niche_h = w * 0.13, h * 0.36
    small = loft(circle(6), [(z * niche_h * 0.72, wide) for z, wide in ((0, 1.4), (0.15, 0.9), (0.8, 0.85), (1, 1.6))], niche_w * 0.06)
    niche = joined([
        moved(block(niche_w, d * 0.05, niche_h * 0.07)), *(moved(small, side * niche_w * 0.36, -d * 0.012, niche_h * 0.07) for side in (-1, 1)),
        moved(block(niche_w, d * 0.05, niche_h * 0.07), 0, 0, niche_h * 0.78), moved((curved(5, 1)[0] * [niche_w * 0.42, d * 0.024, niche_h * 0.3], curved(5, 1)[1]), 0, 0, niche_h * 0.84),
    ])
    for (c, s), half in zip(QUARTERS, (w / 2, d / 2, w / 2, d / 2)):
        for along, face in ((0.0, 0.915), (0.44, 0.865), (-0.44, 0.865), (0.75, 0.763), (-0.75, 0.763)):
            if (c, s) == (0, -1) and not along:
                continue  # the doorway is here
            reach, side = half * face, along * (d if c else w) / 2
            solids.append(moved(niche, c * reach - s * side, s * reach + c * side, h * 0.29, turn=(-s, c)))
    return joined(solids)


def roof(w, d, h, detail):
    tiers = max(5, min(12, round(w / 1.6)))
    wide = lambda t: 0.13 + 0.87 * (1 - t) ** 0.92 * (1 + 0.10 * math.sin(math.pi * t))
    profile = []
    for tier in range(tiers):
        z, part = tier / tiers * h, h / tiers
        profile += [(z, wide(tier / tiers) * 0.93), (z + part * 0.34, wide(tier / tiers) * 0.93), (z + part * 0.36, wide(tier / tiers) * 1.03), (z + part * 0.52, wide(tier / tiers) * 1.03), (z + part * 0.96, wide(tier / tiers) * 0.92)]
    profile.append((h, wide(1.0)))
    bell = loft(circle(6), [(0, 0.85), (0.3, 1), (0.8, 0.75), (1.0, 0.35), (1.1, 0.55), (1.75, 0.02)], 0.5)
    solids = [loft(stepped(2), profile, w / 2, d / 2)]
    for tier in range(tiers - 1):
        half, count = wide(tier / tiers) / 2, max(2, round((tiers - tier) * 0.7))
        for c, s in QUARTERS:
            for k in range(count):
                along = (k / (count - 1) * 2 - 1) * 0.80 * half
                out = half * (0.97 if abs(along) < 0.36 * half else 0.90)
                solids.append(moved(bell, (c * out - s * along) * w, (s * out + c * along) * d, (tier + 0.50) / tiers * h, h / tiers * 0.72))
    return joined(solids)


def spire(w, d, h, detail):
    points, faces = curved(32, 3)
    solids = [(points * [w / 2, d / 2, h], faces)]
    # A raised rib with small arches runs up the middle of every face.
    for c, s in QUARTERS:
        for k in range(16):
            t = (k + 0.3) / 17
            half = 0.20 + 0.80 * (1 - t**1.75)
            size = 0.34 * half
            arch = loft([(math.cos(a) * 0.5, math.sin(a) * 0.5 + 0.1) for a in np.linspace(0, 2 * math.pi, 10, endpoint=False)], [(0, 1.0), (0.7, 0.8), (1.0, 0.45)])
            # The disc is drawn flat, then stood up against the face.
            flat = arch[0] * [size * w, size * h * 0.22, w * 0.035]
            stood = closed(np.column_stack([flat[:, 0], -flat[:, 2], flat[:, 1]]), arch[1])
            reach = half * 0.99 * (w if c else d) / 2
            solids.append(moved(stood, c * reach, s * reach, t * h, turn=(-s, c)))
    return joined(solids)


def cluster(w, d, h, detail):
    """Half towers leaning on the main spire, with rows of smaller ones around its foot."""
    tall, middle, small = curved(16, 2), curved(8, 1), curved(4, 0)
    ribbed, pot = loft(circle(12, 0.13), AMALAKA[1:4]), loft(circle(6), KALASHA)
    solids = []

    def put(kind: Solid, out: float, along: float, c: int, s: int, wide: float, high: float, low: float = 0) -> None:
        x, y = c * out - s * along, s * out + c * along
        solids.append(moved((kind[0] * [wide / 2, wide / 2, high], kind[1]), x, y, low))
        solids.append(moved((ribbed[0] * [wide * 0.17, wide * 0.17, high * 0.08], ribbed[1]), x, y, low + high * 0.99))
        solids.append(moved((pot[0] * [wide * 0.1, wide * 0.1, high * 0.15], pot[1]), x, y, low + high * 1.06))

    for c, s in QUARTERS:
        put(tall, 0.270, 0, c, s, 0.44, 0.84)
        put(tall, 0.365, 0, c, s, 0.31, 0.56)
        put(tall, 0.430, 0, c, s, 0.20, 0.34)
        for side in (-1, 1):
            put(middle, 0.40, side * 0.235, c, s, 0.23, 0.44)
        put(middle, 0.335, 0.335, c, s, 0.30, 0.52)
        put(middle, 0.27, 0.27, c, s, 0.27, 0.44, 0.33)
        for along in (0.12, 0.24, 0.35, -0.12, -0.24, -0.35):
            put(small, 0.45, along, c, s, 0.12, 0.2)
    points, faces = joined(solids)
    return points * [w, d, h], faces


def amalaka(w, d, h, detail):
    return loft(circle(48, 0.12), [(z * h, wide) for z, wide in AMALAKA], w / 2, d / 2)


def finial(w, d, h, detail):
    return loft(circle(28), [(z * h, wide) for z, wide in KALASHA], w / 2, d / 2)


def flag(w, d, h, detail):
    pole = moved(loft(circle(10), [(0, 1), (h, 0.7)], w * 0.2), 0, -d / 2 + w * 0.2)
    rows, columns, thick = 7, 14, w * 0.05
    points = []
    for side in (-1, 1):
        for j in range(columns):
            t = j / (columns - 1)
            for i in range(rows):
                high = (i / (rows - 1) - 0.5) * 0.42 * (1 - 0.92 * t)
                points.append((math.sin(t * 9) * w * 0.4 * t + side * thick, -d / 2 + w * 0.2 + t * (d - w * 0.2), h * (0.72 + high - 0.04 * t)))
    faces, sheet = [], rows * columns
    index = lambda j, i: j * rows + i
    for j in range(columns - 1):
        for i in range(rows - 1):
            a, b, c, e = index(j, i), index(j + 1, i), index(j + 1, i + 1), index(j, i + 1)
            faces += [(a, b, c), (a, c, e), (sheet + a, sheet + c, sheet + b), (sheet + a, sheet + e, sheet + c)]
    edge = [index(j, 0) for j in range(columns)] + [index(columns - 1, i) for i in range(1, rows)] + [index(j, rows - 1) for j in range(columns - 2, -1, -1)] + [index(0, i) for i in range(rows - 2, 0, -1)]
    for a, b in zip(edge, edge[1:] + edge[:1]):
        faces += [(a, sheet + b, b), (a, sheet + a, sheet + b)]
    return joined([pole, closed(points, faces)])


def lamps(w, d, h, detail):
    """Four hanging lamps on thin chains."""
    size = h * 0.42
    one = joined([loft(circle(10), [(z * size, wide) for z, wide in ((0, 0.12), (0.18, 0.75), (0.45, 1.0), (0.75, 0.7), (1.0, 0.16))], size / 2), moved(loft(circle(4), [(0, 1), (h - size, 1)], h * 0.012), 0, 0, size)])
    return joined([moved(one, x * (w - size) / 2, y * (d - size) / 2) for x, y in SQUARE])


def diya(w, d, h, detail):
    """An oil lamp on a stand, with its flame."""
    return loft(circle(16), [(z * h, wide) for z, wide in ((0, 1.0), (0.05, 0.9), (0.1, 0.25), (0.6, 0.2), (0.66, 0.8), (0.72, 0.85), (0.73, 0.28), (0.82, 0.34), (1.0, 0.02))], w / 2, d / 2)


PIECES = {shape.__name__: shape for shape in (lamps, diya, slab, stairs, pillars, eaves, walls, roof, spire, cluster, amalaka, finial, flag)}


def shaped(part: dict) -> trimesh.Trimesh:
    """The piece in its place: metres, y up, the entrance towards +z."""
    w, h, d = part["size"]
    points, faces = PIECES[part["piece"]](w, d, h, part.get("detail", 0))
    if part["piece"] == "stairs":
        low, high = points.min(axis=0), points.max(axis=0)
        middle = np.array([(low[0] + high[0]) / 2, 0, low[2]])  # placed by its back edge, where it meets the platform
    else:
        low, high = points.min(axis=0), points.max(axis=0)
        middle = np.array([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]])
    points = (points - middle) * (np.array([w, d, h]) / (high - low))
    x, y, z = part["at"]
    return trimesh.Trimesh(np.column_stack([points[:, 0] + x, points[:, 2] + y, z - points[:, 1]]), faces, process=False)


def smooth(height: np.ndarray, reach: float) -> np.ndarray:
    """A soft copy of a picture that repeats without a seam."""
    tall, wide = height.shape
    around = Image.fromarray((np.tile(height, (3, 3)) * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(reach))
    return np.asarray(around.crop((wide, tall, 2 * wide, 2 * tall)), np.float32) / 255


def ornament(kind: str, size: int) -> np.ndarray:
    """How high the stone stands out at every point of the picture, from 0 to 1. Every pattern repeats on all sides."""
    across, down = np.meshgrid(np.arange(size) / size, np.arange(size) / size)
    wave = lambda value: 0.5 - 0.5 * np.cos(2 * np.pi * value)
    if kind == "tower":  # upright ribs cut into many low courses, with a small arch on each, as on a Nagara tower
        rib = np.clip(wave(across * 6) * 1.7, 0, 1) * 0.65 + np.clip(wave(across * 18), 0, 1) * 0.15
        course = np.clip(wave(down * 14) * 2.2, 0, 1)
        u, v = across * 12 % 1 - 0.5, down * 14 % 1 - 0.62
        arch = np.exp(-((np.hypot(u, v * 1.1) - 0.27) / 0.07) ** 2)
        return np.clip(rib * (0.35 + 0.65 * course) + arch * 0.25 * course, 0, 1)
    height = np.full((size, size), 0.45, np.float32)
    band = lambda low, high: (down >= low) & (down < high)
    # From the top: lotus petals, a row of beads, a wide field of arched niches, diamonds, and small blocks.
    petals = band(0.02, 0.15)
    u, v = across * 14 % 1 - 0.5, (down - 0.02) / 0.13
    height[petals] = (0.35 + 0.6 * np.clip(1 - (np.abs(u) / (0.47 * np.sqrt(np.clip(1.02 - v, 0, 1)) + 1e-3)) ** 3, 0, 1) * (0.55 + 0.45 * np.cos(u * 5)))[petals]
    beads = band(0.17, 0.21)
    height[beads] = (0.3 + 0.6 * np.sqrt(np.clip(1 - (np.hypot(across * 26 % 1 - 0.5, ((down - 0.17) / 0.04 - 0.5)) / 0.5) ** 2, 0, 1)))[beads]
    field = band(0.24, 0.70)
    u, v = across * 5 % 1 - 0.5, (0.70 - down) / 0.46
    inside = np.where(v < 0.62, np.abs(u) < 0.27, np.hypot(u, (v - 0.62) * 0.95) < 0.27) & (v > 0.09)
    edge = np.where(v < 0.62, np.abs(np.abs(u) - 0.31), np.abs(np.hypot(u, (v - 0.62) * 0.95) - 0.31)) < 0.045
    leaf = 0.34 * np.clip(1 - np.hypot(u / 0.15, (v - 0.42) / 0.27), 0, 1) ** 0.6 + 0.2 * np.exp(-((np.hypot(u, v - 0.70) - 0.06) / 0.025) ** 2)  # a small figure-like bud, no likeness
    post = np.abs(np.abs(u) - 0.45) < 0.035
    height[field] = np.where(inside, 0.12 + leaf, np.where(edge & (v > 0.05), 0.85, np.where(post, 0.75, 0.5)))[field]
    rhomb = band(0.74, 0.85)
    ring = np.abs(across * 10 % 1 - 0.5) + np.abs((down - 0.74) / 0.11 - 0.5)
    height[rhomb] = np.where(ring < 0.16, 0.85, np.where(ring < 0.27, 0.3, np.where(ring < 0.42, 0.8, 0.35)))[rhomb]
    dentils = band(0.89, 0.96)
    height[dentils] = np.where(np.abs(across * 20 % 1 - 0.5) < 0.31, 0.85, 0.2)[dentils]
    return height


def weathered(colour: tuple[int, int, int], textures: Path, kind: str = "", size: int = 1024) -> tuple[PBRMaterial, str]:
    """Stone in one colour, with the grain of a real photo when it is there. `kind` adds carving: "carved" for walls, pillars and beams, "tower" for spires."""
    source, folder = "", textures / "stone"
    random = np.random.default_rng(7)

    def cloud(cells: int) -> np.ndarray:
        # Drawn nine times over and cut from the middle, so the picture repeats without a seam.
        step = size // cells
        noise = Image.fromarray(np.tile(random.integers(0, 256, (cells, cells), dtype=np.uint8), (3, 3))).resize((3 * size,) * 2, Image.BICUBIC).filter(ImageFilter.GaussianBlur(step / 2))
        middle = np.asarray(noise.crop((size, size, 2 * size, 2 * size)), np.float32)
        return (middle - middle.mean()) / max(1.0, 2 * middle.std())

    if (folder / "color.jpg").is_file():
        photo = np.asarray(Image.open(folder / "color.jpg").convert("L").resize((size, size)), np.float32) / 255
        # Only the fine grain of the photo is used. Its large dark patches would make clean, cut stone look dirty.
        grain = np.clip(photo - smooth(photo, size / 40), -0.25, 0.25) * 0.28
        source = json.loads((folder / "material.json").read_text()).get("url", "") if (folder / "material.json").is_file() else ""
    else:
        grain = cloud(64) * 0.02 + cloud(256) * 0.03
    shade = 1 + grain + cloud(8) * 0.025
    warm = cloud(4)[..., None] * np.array([0.012, 0.0, -0.016], np.float32)  # no two blocks have quite the same colour
    if kind:
        height = smooth(ornament(kind, size), size / 700)
        deep = 1.7 if kind == "carved" else 2.2
        shade *= 1 - np.clip(smooth(height, size / 70) - height, 0, 0.5) * 0.95  # less light reaches the bottom of a carving
    else:  # courses of blocks: a fine dark joint every quarter of the picture, shifted by half a block on every other course
        height, deep = np.full((size, size), 0.6, np.float32), 1.4
        line = max(2, size // 340)
        for course in range(4):
            top = course * size // 4
            height[top:top + line] = 0.2
            for start in range((course % 2) * size // 4, size, size // 2):
                height[top:top + size // 4, start:start + line] = 0.2
                shade[top:top + size // 4, start:start + size // 2] *= 1 + float(random.uniform(-0.035, 0.035))
        shade[height < 0.4] *= 0.8
        height = smooth(height, 0.8)
    height = height + grain * 0.35
    slope_x, slope_y = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * size / 512 * deep, (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * size / 512 * deep
    normal = np.dstack([-slope_x, slope_y, np.ones_like(height)])  # rows run down, the picture's y runs up
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    relief = Image.fromarray(((normal * 0.5 + 0.5) * 255).astype(np.uint8))
    picture = np.clip((shade[..., None] + warm) * np.array(colour, np.float32), 0, 255).astype(np.uint8)
    image = Image.fromarray(picture)
    image.format = relief.format = "JPEG"
    return PBRMaterial(baseColorTexture=image, normalTexture=relief, metallicFactor=0.0, roughnessFactor=0.78), source


CARVED = {"walls": "carved", "pillars": "carved", "eaves": "carved", "spire": "tower", "cluster": "tower"}


def main() -> int:
    recipe_path, output, textures = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    recipe = json.loads(recipe_path.read_text(encoding="utf-8"))
    stone = STONE.get(recipe.get("stone"), STONE["yellow"])
    materials: dict[str, tuple[PBRMaterial, str]] = {
        "stone": weathered(stone, textures), "stone carved": weathered(stone, textures, "carved"), "stone tower": weathered(stone, textures, "tower"), "granite": weathered(STONE["granite"], textures),
        "lamp": (PBRMaterial(baseColorFactor=in_file((255, 214, 150), 0), emissiveFactor=[1.0, 0.62, 0.24], metallicFactor=0.0, roughnessFactor=0.5), ""),
        "gold": (PBRMaterial(baseColorFactor=[255, 196, 92, 255], metallicFactor=1.0, roughnessFactor=0.3), ""),
        "cloth": (PBRMaterial(baseColorFactor=in_file((236, 104, 20), 0), metallicFactor=0.0, roughnessFactor=0.9), ""),
    }
    # One picture covers one floor of a wall, so each floor shows every band of carving once.
    tiles = {"walls": 3.2, "spire": 4.2, "cluster": 3.2, "eaves": 2.4}
    scene, report, total = trimesh.Scene(), [], len(recipe["parts"])
    for index, part in enumerate(recipe["parts"], start=1):
        surface = shaped(part)
        kind = CARVED.get(part["piece"], "") if part["material"] == "stone" else ""
        material, texture = materials[f"{part['material']} {kind}".strip()]
        low, high = surface.bounds * 1000
        report.append({
            "name": part["name"], "measured_mm": (high - low).tolist(), "center_mm": ((high + low) / 2).tolist(), "volume_mm3": float(surface.volume) * 1e9,
            "watertight": bool(surface.is_watertight), "triangles": len(surface.faces), "texture": texture, "notes": [],
        })
        scene.add_geometry(painted(surface, material, tiles.get(part["piece"], 3.2)), node_name=part["name"], geom_name=part["name"])
        print(json.dumps({"part": part["name"], "done": index, "total": total}), flush=True)
    (output / "model.glb").write_bytes(scene.export(file_type="glb"))
    (output / "report.json").write_text(json.dumps({"parts": report}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
