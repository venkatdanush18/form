"""Solid pieces as triangles, with bevelled edges, for detailed objects that have to be drawn in seconds.

tools/cad_builder.py cuts exact CAD solids, which is slow for hundreds of bolts and teeth. Here every piece is made
once from a few numbers and then copied. All lengths are millimetres. A piece is centred, with its axis along z.
"""

from __future__ import annotations

import math

import numpy as np

TAU = 2 * math.pi


class Piece:
    """Closed triangles. `sharp` is the angle in degrees above which an edge stays an edge."""

    def __init__(self, points, faces, sharp: float = 34):
        self.points, self.faces, self.sharp = np.asarray(points, float), np.asarray(faces, int), sharp
        self._shaded = None

    def shaded(self) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Corners, their normals and the triangles, with a corner of its own for each side of a sharp edge."""
        if self._shaded is None:
            corners = self.points[self.faces]
            normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
            area = np.linalg.norm(normal, axis=1)
            faces, normal, area = self.faces[area > 1e-9], normal[area > 1e-9], area[area > 1e-9]
            unit = normal / area[:, None]
            at, face = faces.reshape(-1), np.repeat(np.arange(len(faces)), 3)
            order = np.argsort(at, kind="stable")
            starts = np.searchsorted(at[order], np.arange(len(self.points) + 1))
            result = np.zeros((len(at), 3))
            limit = math.cos(math.radians(self.sharp))
            most = int(np.diff(starts).max())
            # All faces round each corner, side by side, so the whole piece is done in one step.
            table = np.full((len(self.points), most), -1)
            place = np.arange(len(at)) - starts[at[order]]
            table[at[order], place] = face[order]
            for begin in range(0, len(at), 200_000):
                part = slice(begin, begin + 200_000)
                near = table[at[part]]
                like = np.einsum("ijk,ik->ij", unit[near], unit[face[part]])
                share = np.where((near >= 0) & (like > limit), 1.0, 0.0)
                result[part] = np.einsum("ij,ijk->ik", share, normal[near])
            result /= np.maximum(np.linalg.norm(result, axis=1, keepdims=True), 1e-12)
            key = np.column_stack([at, np.round(result * 500)]).astype(int)
            _, first, index = np.unique(key, axis=0, return_index=True, return_inverse=True)
            self._shaded = self.points[at[first]], result[first], index.reshape(-1, 3)
        return self._shaded

    def moved(self, matrix: np.ndarray) -> "Piece":
        return Piece(self.points @ matrix[:3, :3].T + matrix[:3, 3], self.faces, self.sharp)


# ---- Places

def at(x: float = 0, y: float = 0, z: float = 0) -> np.ndarray:
    matrix = np.eye(4)
    matrix[:3, 3] = x, y, z
    return matrix


def turn(axis: str | np.ndarray, degrees: float) -> np.ndarray:
    line = np.eye(3)["xyz".index(axis)] if isinstance(axis, str) else np.asarray(axis, float) / np.linalg.norm(axis)
    angle, matrix = math.radians(degrees), np.eye(4)
    cross = np.array([[0, -line[2], line[1]], [line[2], 0, -line[0]], [-line[1], line[0], 0]])
    matrix[:3, :3] = np.eye(3) + math.sin(angle) * cross + (1 - math.cos(angle)) * cross @ cross
    return matrix


def facing(point, along, up=(0, 1, 0)) -> np.ndarray:
    """The place where z points `along`, and y as near to `up` as it can."""
    z = np.asarray(along, float) / np.linalg.norm(along)
    y = np.asarray(up, float) - np.dot(up, z) * z
    if np.linalg.norm(y) < 1e-6:
        y = np.eye(3)[int(np.abs(z).argmin())]
        y = y - np.dot(y, z) * z
    y = y / np.linalg.norm(y)
    matrix = np.eye(4)
    matrix[:3, :3] = np.column_stack([np.cross(y, z), y, z])
    matrix[:3, 3] = point
    return matrix


def around(count: int, radius: float = 0, z: float = 0, start: float = 0, sweep: float = 360) -> list[np.ndarray]:
    """Places in a circle about z, each with its x pointing outwards."""
    step = sweep / count if sweep >= 360 else sweep / max(count - 1, 1)
    return [turn("z", start + step * index) @ at(radius, 0, z) for index in range(count)]


# ---- Pieces

def lathe(profile, segments: int = 96, arc: float = 360, sharp: float = 34) -> Piece:
    """Turned about z. The profile lists (radius, z) in order round a closed outline; an outline that starts and ends on the axis is a full solid."""
    line = np.asarray(profile, float)
    whole = arc >= 360
    on_axis = line[0, 0] < 1e-9 and line[-1, 0] < 1e-9
    area = np.sum(line[:, 0] * np.roll(line[:, 1], -1) - np.roll(line[:, 0], -1) * line[:, 1])
    if area < 0:
        line = line[::-1]
    count = segments if whole else max(2, int(round(segments * arc / 360)) + 1)
    angles = np.linspace(0, math.radians(arc), count, endpoint=not whole) - (0 if whole else math.radians(arc) / 2)
    points = np.stack([line[None, :, 0] * np.cos(angles)[:, None], line[None, :, 0] * np.sin(angles)[:, None], np.broadcast_to(line[:, 1], (count, len(line)))], axis=2).reshape(-1, 3)
    size, faces = len(line), []
    edges = [(i, (i + 1) % size) for i in range(size - 1 if on_axis else size)]
    for step in range(count if whole else count - 1):
        a, b = step * size, (step + 1) % count * size
        for i, j in edges:
            if line[i, 0] > 1e-9:
                faces.append((a + i, b + i, b + j))
            if line[j, 0] > 1e-9:
                faces.append((a + i, b + j, a + j))
    if not whole:
        last = (count - 1) * size
        for tri in ear_clip(line):
            faces += [tuple(tri), tuple(last + index for index in reversed(tri))]
    return Piece(*_welded(points, faces), sharp)


def _welded(points: np.ndarray, faces) -> tuple[np.ndarray, np.ndarray]:
    span = max(np.ptp(points, axis=0).max(), 1e-9)
    _, first, index = np.unique(np.round(points / span * 2e6), axis=0, return_index=True, return_inverse=True)
    faces = index.reshape(-1)[np.asarray(faces, int)]
    keep = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    return points[first], faces[keep]


def ear_clip(outline) -> list[tuple[int, int, int]]:
    """Triangles that fill an outline, counter-clockwise."""
    points = np.asarray(outline, float)
    left = list(range(len(points)))
    if np.sum(points[:, 0] * np.roll(points[:, 1], -1) - np.roll(points[:, 0], -1) * points[:, 1]) < 0:
        left.reverse()
    cross = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    result = []
    while len(left) > 3:
        for index in range(len(left)):
            a, b, c = left[index - 1], left[index], left[(index + 1) % len(left)]
            pa, pb, pc = points[a], points[b], points[c]
            if cross(pa, pb, pc) <= 1e-12:
                continue
            other = points[[p for p in left if p not in (a, b, c)]]
            inside = (cross(pa, pb, other.T) >= -1e-12) & (cross(pb, pc, other.T) >= -1e-12) & (cross(pc, pa, other.T) >= -1e-12)
            same = (np.abs(other - pa).sum(1) < 1e-9) | (np.abs(other - pb).sum(1) < 1e-9) | (np.abs(other - pc).sum(1) < 1e-9)
            if not (inside & ~same).any():
                break
        else:
            index = 0
            a, b, c = left[-1], left[0], left[1]
        result.append((a, b, c))
        left.pop(index)
    return [*result, tuple(left)]


def _inset(outline: np.ndarray, by: float) -> np.ndarray:
    """The outline moved inwards. Corners keep their number."""
    before, after = outline - np.roll(outline, 1, axis=0), np.roll(outline, -1, axis=0) - outline
    normal = lambda edge: np.column_stack([-edge[:, 1], edge[:, 0]]) / np.maximum(np.linalg.norm(edge, axis=1, keepdims=True), 1e-9)
    one, two = normal(before), normal(after)
    middle = one + two
    middle /= np.maximum((middle * one).sum(1, keepdims=True), 0.35)
    return outline + middle * by


def prism(outline, depth: float, bevel: float = 0, holes=(), sharp: float = 34) -> Piece:
    """A flat plate with a bevelled rim, along z. Holes are outlines inside it."""
    loops = [np.asarray(loop, float) for loop in (outline, *holes)]
    for index, loop in enumerate(loops):
        area = np.sum(loop[:, 0] * np.roll(loop[:, 1], -1) - np.roll(loop[:, 0], -1) * loop[:, 1])
        if (area < 0) == (index == 0):
            loops[index] = loop[::-1]
    bevel = min(bevel, depth * 0.45)
    points, faces, caps, start = [], [], [], 0
    for loop in loops:
        inner = _inset(loop, bevel) if bevel else loop
        rows = [(inner, -depth / 2), (loop, -depth / 2 + bevel), (loop, depth / 2 - bevel), (inner, depth / 2)] if bevel else [(loop, -depth / 2), (loop, depth / 2)]
        count = len(loop)
        for row, z in rows:
            points.append(np.column_stack([row, np.full(count, z)]))
        for level in range(len(rows) - 1):
            low, high = start + level * count, start + (level + 1) * count
            for i in range(count):
                j = (i + 1) % count
                faces += [(low + i, low + j, high + j), (low + i, high + j, high + i)]
        caps.append((inner, start, start + (len(rows) - 1) * count))
        start += len(rows) * count
    flat, low, high = caps[0][0], list(range(caps[0][1], caps[0][1] + len(caps[0][0]))), list(range(caps[0][2], caps[0][2] + len(caps[0][0])))
    for hole, hole_low, hole_high in sorted(caps[1:], key=lambda item: -item[0][:, 0].max()):  # join each hole to the rim with a cut
        start_at = int(hole[:, 0].argmax())
        apart = np.linalg.norm(flat - hole[start_at], axis=1) + np.where(flat[:, 0] < hole[start_at, 0], 1e6, 0)
        gate, ring = int(apart.argmin()), [(start_at + k) % len(hole) for k in range(len(hole) + 1)]
        flat = np.concatenate([flat[:gate + 1], hole[ring], flat[gate:]])
        low = [*low[:gate + 1], *[hole_low + k for k in ring], *low[gate:]]
        high = [*high[:gate + 1], *[hole_high + k for k in ring], *high[gate:]]
    for a, b, c in ear_clip(flat):
        faces += [(low[c], low[b], low[a]), (high[a], high[b], high[c])]
    return Piece(np.concatenate(points), faces, sharp)


def circle(radius: float, count: int = 48, centre=(0, 0)) -> np.ndarray:
    angles = np.arange(count) / count * TAU
    return np.column_stack([centre[0] + radius * np.cos(angles), centre[1] + radius * np.sin(angles)])


def rounded(width: float, height: float, radius: float, steps: int = 5) -> np.ndarray:
    radius = min(radius, width * 0.499, height * 0.499)
    corners = [(1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)]
    result = []
    for a, b, begin in corners:
        for angle in np.radians(np.linspace(begin, begin + 90, steps)):
            result.append((a * (width / 2 - radius) + radius * math.cos(angle), b * (height / 2 - radius) + radius * math.sin(angle)))
    return np.array(result)


def box(width: float, height: float, depth: float, bevel: float | None = None) -> Piece:
    bevel = min(width, height, depth) * 0.12 if bevel is None else min(bevel, min(width, height, depth) * 0.3)
    return prism(rounded(width, height, bevel * 1.4, 3), depth, bevel)


def rod(radius: float, length: float, bevel: float | None = None, segments: int = 32, hole: float = 0) -> Piece:
    bevel = min(radius, length) * 0.12 if bevel is None else min(bevel, radius * 0.45, length * 0.45)
    side = [(radius - bevel, -length / 2), (radius, -length / 2 + bevel), (radius, length / 2 - bevel), (radius - bevel, length / 2)]
    return lathe([(hole, -length / 2), *side, (hole, length / 2)] if hole else [(0, -length / 2), *side, (0, length / 2)], segments)


def cone(low: float, high: float, length: float, bevel: float | None = None, segments: int = 32) -> Piece:
    bevel = min(low, high, length) * 0.12 if bevel is None else bevel
    return lathe([(0, -length / 2), (max(low - bevel, 0.01), -length / 2), (low, -length / 2 + bevel), (high, length / 2 - bevel), (max(high - bevel, 0.01), length / 2), (0, length / 2)], segments)


def ball(radius: float, segments: int = 32) -> Piece:
    angles = np.linspace(-math.pi / 2, math.pi / 2, max(8, segments // 2))
    return lathe([(max(0.0, radius * math.cos(a)) if 0 < i < len(angles) - 1 else 0.0, radius * math.sin(a)) for i, a in enumerate(angles)], segments, sharp=60)


def torus(radius: float, thick: float, segments: int = 96, sides: int = 14, arc: float = 360) -> Piece:
    return lathe([(radius + thick * math.cos(a), thick * math.sin(a)) for a in np.arange(sides) / sides * TAU], segments, arc, 60)


def hoop(outer: float, inner: float, width: float, bevel: float, segments: int = 128, arc: float = 360) -> Piece:
    """A flat ring with bevelled edges."""
    w = width / 2
    b = min(bevel, (outer - inner) * 0.3, w * 0.6)
    return lathe([(inner, -w + b), (inner + b, -w), (outer - b, -w), (outer, -w + b), (outer, w - b), (outer - b, w), (inner + b, w), (inner, w - b)], segments, arc)


def pipe(path, radius: float, sides: int = 12, closed: bool = False) -> Piece:
    """A round bar along a line of points."""
    line = np.asarray(path, float)
    along = np.roll(line, -1, axis=0) - np.roll(line, 1, axis=0) if closed else np.gradient(line, axis=0)
    along /= np.maximum(np.linalg.norm(along, axis=1, keepdims=True), 1e-9)
    side = np.cross(along[0], np.eye(3)[int(np.abs(along[0]).argmin())])
    sides_at = []
    for direction in along:  # carried along the line, so the bar does not twist
        side = side - np.dot(side, direction) * direction
        side /= max(np.linalg.norm(side), 1e-9)
        sides_at.append(side)
    one = np.array(sides_at)
    two = np.cross(along, one)
    angles = np.arange(sides) / sides * TAU
    rings = line[:, None] + radius * (np.cos(angles)[None, :, None] * one[:, None] + np.sin(angles)[None, :, None] * two[:, None])
    count, faces = len(line), []
    for step in range(count if closed else count - 1):
        a, b = step * sides, (step + 1) % count * sides
        for i in range(sides):
            j = (i + 1) % sides
            faces += [(a + i, a + j, b + j), (a + i, b + j, b + i)]
    points = rings.reshape(-1, 3)
    if not closed:
        points = np.concatenate([points, line[[0, -1]]])
        first, last, end = len(points) - 2, len(points) - 1, (count - 1) * sides
        for i in range(sides):
            j = (i + 1) % sides
            faces += [(first, j, i), (last, end + i, end + j)]
    return Piece(points, faces, 50)


def curve(points, steps: int = 10) -> np.ndarray:
    """A smooth line through the points (Catmull-Rom)."""
    given = np.asarray(points, float)
    line = np.concatenate([[2 * given[0] - given[1]], given, [2 * given[-1] - given[-2]]])
    result = []
    for a, b, c, d in zip(line, line[1:], line[2:], line[3:]):
        for t in np.arange(steps) / steps:
            result.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    return np.array([*result, given[-1]])


def spring(radius: float, wire: float, length: float, turns: int) -> Piece:
    t = np.linspace(0, 1, turns * 18 + 1)
    return pipe(np.column_stack([radius * np.cos(t * turns * TAU), radius * np.sin(t * turns * TAU), (t - 0.5) * (length - 2 * wire)]), wire, 8)


def gear(radius: float, teeth: int, width: float, bore: float, spokes: int = 0) -> Piece:
    """A spur gear with curved tooth sides and bevelled teeth. `radius` is the pitch circle, where two gears touch."""
    module = 2 * radius / teeth
    outer, root, points = radius + module * 0.95, radius - module * 1.15, []
    pitch = TAU / teeth
    for index in range(teeth):
        middle = index * pitch
        flank = ((root, 0.29), (root + (outer - root) * 0.4, 0.262), (radius + module * 0.45, 0.19), (outer, 0.115))
        points += [(r, middle - half * pitch) for r, half in flank] + [(r, middle + half * pitch) for r, half in reversed(flank)]
    outline = np.array([(r * math.cos(a), r * math.sin(a)) for r, a in points])
    holes = [circle(bore, 28)]
    low, high = bore * 1.75, root * 0.84
    if spokes and high - low > radius * 0.16:
        for index in range(spokes):
            gap, begin = TAU / spokes, index * TAU / spokes
            wide = lambda r: max(0.08, gap / 2 - radius * 0.075 / r)
            outside = [(high * math.cos(begin + a), high * math.sin(begin + a)) for a in np.linspace(-wide(high), wide(high), 9)]
            inside = [(low * math.cos(begin + a), low * math.sin(begin + a)) for a in np.linspace(wide(low), -wide(low), 5)]
            holes.append(np.array(outside + inside))
    return prism(outline, width, min(module * 0.16, width * 0.12), holes)


def crystal(radius: float, length: float, sides: int = 6, waist: float = 0.62, seed: int = 3) -> Piece:
    """A crystal with a point at each end and flat faces of slightly different sizes."""
    rng = np.random.default_rng(seed)
    angles = (np.arange(sides) + rng.uniform(-0.09, 0.09, sides)) / sides * TAU
    reach = radius * rng.uniform(0.9, 1.0, sides)
    ring = lambda share, z, shift: np.column_stack([reach * share * np.cos(angles + shift), reach * share * np.sin(angles + shift), z * (1 + rng.uniform(-0.06, 0.06, sides))])
    half = length / 2
    rows = [ring(0.42, -half * 0.8, 0), ring(1, -half * waist * 0.72, 0), ring(1, half * waist * 0.72, 0), ring(0.42, half * 0.8, 0)]
    points = np.concatenate([*rows, [[0, 0, -half], [0, 0, half]]])
    faces = []
    for level in range(3):
        for i in range(sides):
            j, a, b = (i + 1) % sides, level * sides, (level + 1) * sides
            faces += [(a + i, a + j, b + j), (a + i, b + j, b + i)]
    for i in range(sides):
        j = (i + 1) % sides
        faces += [(4 * sides, j, i), (4 * sides + 1, 3 * sides + i, 3 * sides + j)]
    return Piece(points, faces, 1)


def pane(radius: float, thick: float, longitude: tuple[float, float], latitude: tuple[float, float], steps: int = 14) -> Piece:
    """A piece of a hollow ball between two angles round y and two heights, in degrees."""
    lon, lat = np.radians(np.linspace(*longitude, steps)), np.radians(np.linspace(*latitude, steps))
    points = []
    for r, trim in ((radius - thick / 2, 0.985), (radius + thick / 2, 0.985)):
        a, b = (lon - lon.mean()) * trim + lon.mean(), (lat - lat.mean()) * trim + lat.mean()
        grid_a, grid_b = np.meshgrid(a, b, indexing="ij")
        points.append(np.stack([r * np.cos(grid_b) * np.sin(grid_a), r * np.sin(grid_b), r * np.cos(grid_b) * np.cos(grid_a)], axis=2).reshape(-1, 3))
    n, faces = steps, []
    at_ = lambda layer, i, j: layer * n * n + i * n + j
    for i in range(n - 1):
        for j in range(n - 1):
            faces += [(at_(1, i, j), at_(1, i + 1, j), at_(1, i + 1, j + 1)), (at_(1, i, j), at_(1, i + 1, j + 1), at_(1, i, j + 1))]
            faces += [(at_(0, i, j), at_(0, i + 1, j + 1), at_(0, i + 1, j)), (at_(0, i, j), at_(0, i, j + 1), at_(0, i + 1, j + 1))]
    rim = [(i, 0) for i in range(n - 1)] + [(n - 1, j) for j in range(n - 1)] + [(i, n - 1) for i in range(n - 1, 0, -1)] + [(0, j) for j in range(n - 1, 0, -1)]
    for (i, j), (k, m) in zip(rim, rim[1:] + rim[:1]):
        faces += [(at_(0, i, j), at_(0, k, m), at_(1, k, m)), (at_(0, i, j), at_(1, k, m), at_(1, i, j))]
    return Piece(np.concatenate(points), faces, 40)


def loft(sections, sharp: float = 34) -> Piece:
    """A body through outlines with the same number of points: [(outline, z), ...]."""
    rows = [np.column_stack([np.asarray(outline, float), np.full(len(outline), z)]) for outline, z in sections]
    count, faces = len(rows[0]), []
    for level in range(len(rows) - 1):
        low, high = level * count, (level + 1) * count
        for i in range(count):
            j = (i + 1) % count
            faces += [(low + i, low + j, high + j), (low + i, high + j, high + i)]
    top = (len(rows) - 1) * count
    faces += [(c, b, a) for a, b, c in ear_clip(rows[0][:, :2])] + [(top + a, top + b, top + c) for a, b, c in ear_clip(rows[-1][:, :2])]
    return Piece(np.concatenate(rows), faces, sharp)
