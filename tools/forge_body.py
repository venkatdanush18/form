"""Objects made of a body with things fixed to it: vehicles, robots, aircraft, spacecraft, machines, devices and buildings.

A body is one smooth surface. Everything that sits on it asks the surface where it is, so a window follows a curved hull and nothing floats.
x is right, y is up and z is the front. The longest side of the body is about 1000.
"""

from __future__ import annotations

import math

import numpy as np

import mesh_kit as kit
from forge_parts import Part, arm_link, bearing_house, bolts, bounds, cylinder_between, limb_hand, motor
from mesh_kit import at, facing, turn

R90 = turn("y", 90)


def _smooth(x: np.ndarray, given: np.ndarray, values: np.ndarray) -> np.ndarray:
    """A curve through the values that never swings past them (monotone cubic)."""
    step, rise = np.diff(given), np.diff(values) / np.diff(given)
    slope = np.concatenate([[rise[0]], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(rise[:-1], rise[1:])], [rise[-1]]])
    i = np.clip(np.searchsorted(given, x, side="right") - 1, 0, len(step) - 1)
    t = (x - given[i]) / step[i]
    return (2 * t**3 - 3 * t**2 + 1) * values[i] + (t**3 - 2 * t**2 + t) * step[i] * slope[i] + (3 * t**2 - 2 * t**3) * values[i + 1] + (t**3 - t**2) * step[i] * slope[i + 1]


class Body:
    """Stations along the length: (place 0 to 1, half width, half height, centre height, squareness). `up` bodies stand, the others lie from back to front."""

    def __init__(self, length: float, stations, up: bool = False, straight: bool = False, deck: float = 0):
        self.length, self.up, self.straight, self.deck = length, up, straight, deck
        self.table = np.array(stations, float)

    def _station(self, v: np.ndarray) -> list[np.ndarray]:
        follow = np.interp if self.straight else _smooth
        return [follow(np.clip(v, 0, 1), self.table[:, 0], self.table[:, column]) for column in range(1, 5)]

    def points(self, u, v) -> np.ndarray:
        """u is the angle round the body in degrees (0 right, 90 top, or front when it stands), v the place along it."""
        u, v = np.radians(np.asarray(u, float)), np.asarray(v, float)
        wide, high, shift, square = self._station(v)
        c, s = np.cos(u), np.sin(u)
        if self.deck:  # a ship: flat above, round below
            high, square = np.where(s > 0, high * self.deck, high), np.where(s > 0, 9, square)
        reach = (np.abs(c) ** square + np.abs(s) ** square) ** (-1 / square)
        a, b = wide * c * reach, shift + high * s * reach
        along = (v - 0.5) * self.length
        return np.stack([a, along, b] if self.up else [a, b, along], axis=-1)

    def normals(self, u, v) -> np.ndarray:
        u, v = np.asarray(u, float), np.clip(np.asarray(v, float), 0.004, 0.996)
        cross = np.cross(self.points(u + 0.8, v) - self.points(u - 0.8, v), self.points(u, v + 0.003) - self.points(u, v - 0.003))
        cross /= np.maximum(np.linalg.norm(cross, axis=-1, keepdims=True), 1e-9)
        return -cross if self.up else cross

    def spot(self, side: str, along: float = 0.5, shift: float = 0) -> np.ndarray:
        """A place on the surface: z points out of the body, y as near to up as it can. `shift` turns it round the body, or moves it up on an end."""
        ends = {"top": 1, "bottom": 0} if self.up else {"front": 1, "back": 0}
        if side in ends:
            _, _, centre, _ = self._station(np.array(float(ends[side])))
            out = 1 if ends[side] else -1
            end = (out * 0.5) * self.length
            return facing((0, end, centre + shift), (0, out, 0), (0, 0, 1)) if self.up else facing((0, centre + shift, end), (0, 0, out))
        angle = {"right": 0, "left": 180, "top": 90, "bottom": 270, "front": 90, "back": 270}[side] + shift
        point, normal = self.points(angle, along), self.normals(angle, along)
        up = (0, 0, 1) if abs(normal[1]) > 0.9 else (0, 1, 0)
        return facing(point, normal, up)

    def size(self, v: float) -> tuple[float, float]:
        wide, high, *_ = self._station(np.array(float(v)))
        return float(wide), float(high)

    def patch(self, u0: float, u1: float, v0: float, v1: float, lift: float, thick: float, bevel: float = 0, corner: float = 0, steps: tuple[int, int] = (0, 0)) -> kit.Piece:
        """A plate that follows the surface between two angles and two places along it."""
        m, n = steps[0] or max(3, int(abs(u1 - u0) / 7) + 2), steps[1] or max(3, int(abs(v1 - v0) * 26) + 2)
        s, t = np.meshgrid(np.linspace(-1, 1, m), np.linspace(-1, 1, n), indexing="ij")
        pull = lambda value: 1 - corner * np.clip((np.abs(value) - 0.6) / 0.4, 0, 1) ** 2
        s, t = s * pull(t), t * pull(s)
        reach = max(float(np.linalg.norm(self.points((u0 + u1) / 2, v0) - self.points((u0 + u1) / 2, v1))), 1)
        across = max(float(np.linalg.norm(self.points(u0, (v0 + v1) / 2) - self.points(u1, (v0 + v1) / 2))), 1)

        def layer(height: float, inset: float) -> np.ndarray:
            u = (u0 + u1) / 2 + s * (u1 - u0) / 2 * (1 - 2 * inset / across)
            v = (v0 + v1) / 2 + t * (v1 - v0) / 2 * (1 - 2 * inset / reach)
            return (self.points(u, v) + self.normals(u, v) * height).reshape(-1, 3)

        rim = [i * n for i in range(m)] + [(m - 1) * n + j for j in range(1, n)] + [i * n + n - 1 for i in range(m - 2, -1, -1)] + [j for j in range(n - 2, 0, -1)]
        layers = [layer(lift, 0), layer(lift + thick - bevel, 0), *([layer(lift + thick, bevel)] if bevel else [])]
        points, faces = np.concatenate(layers), []
        last = (len(layers) - 1) * m * n
        for i in range(m - 1):
            for j in range(n - 1):
                a, b, c, d = i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1
                faces += [(a, c, b), (a, d, c), (last + a, last + b, last + c), (last + a, last + c, last + d)]
        for level in range(len(layers) - 1):
            for one, two in zip(rim, rim[1:] + rim[:1]):
                a, b, c, d = level * m * n + one, level * m * n + two, (level + 1) * m * n + two, (level + 1) * m * n + one
                faces += [(a, b, c), (a, c, d)]
        faces = np.array(faces)
        corners = points[faces]
        if np.einsum("ij,ij->", corners[:, 0], np.cross(corners[:, 1], corners[:, 2])) - np.einsum("ij,ij->", np.repeat(points.mean(0)[None], len(faces), 0), np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])) < 0:
            faces = faces[:, ::-1]
        return kit.Piece(points, faces, 30)

    def shell(self, inset: float = 0, segments: int = 72, levels: int = 48) -> kit.Piece:
        """The whole body as one closed solid."""
        v = np.linspace(0, 1, levels)
        if self.straight:
            v = np.unique(np.concatenate([self.table[:, 0], v]))
        u = np.arange(segments) * 360 / segments
        if self.table[:, 4].max() > 4:  # more points where a corner turns
            u = np.unique(np.round(np.concatenate([u, [45 + 90 * k + d for k in range(4) for d in (-4, -3, -2, -1, 0, 1, 2, 3, 4)]]), 3))
        segments = len(u)
        rows = [self.points(u, np.full(segments, level)) - inset * self.normals(u, np.full(segments, level)) for level in v]
        ends = [rows[0].mean(0), rows[-1].mean(0)]
        count, faces = segments, []
        for level in range(len(v) - 1):
            for i in range(count):
                j = (i + 1) % count
                a, b, c, d = level * count + i, level * count + j, (level + 1) * count + j, (level + 1) * count + i
                faces += [(a, b, c), (a, c, d)]
        low, high, top = len(v) * count, len(v) * count + 1, (len(v) - 1) * count
        for i in range(count):
            j = (i + 1) % count
            faces += [(low, j, i), (high, top + i, top + j)]
        faces = np.array(faces)
        return kit.Piece(np.concatenate([*rows, ends]), faces[:, ::-1] if self.up else faces, 40)


# Name: length, stations, stands up, straight sides, how many panels round and along
BODIES = {
    "car": (1000, [(0, .185, .062, .0, 5), (.06, .205, .082, .0, 5), (.3, .215, .09, .0, 5), (.62, .213, .083, -.004, 5), (.9, .208, .064, -.016, 4.5), (1, .18, .046, -.028, 4)], False, False, (8, 5)),
    "truck": (1000, [(0, .16, .15, .03, 9), (.02, .17, .16, .03, 9), (.98, .17, .16, .03, 9), (1, .16, .15, .03, 9)], False, True, (8, 6)),
    "chassis": (900, [(0, .25, .11, 0, 8), (.03, .265, .125, 0, 8), (.97, .265, .125, 0, 8), (1, .25, .11, 0, 8)], False, True, (8, 4)),
    "fuselage": (1000, [(0, .012, .016, .045, 2), (.12, .042, .046, .026, 2), (.32, .078, .082, .004, 2), (.72, .08, .084, .0, 2), (.88, .066, .066, -.006, 2), (.965, .036, .034, -.014, 2), (1, .008, .008, -.02, 2)], False, False, (8, 9)),
    "ship": (1000, [(0, .1, .062, .0, 3.4), (.15, .125, .07, .0, 3.4), (.6, .13, .072, .0, 3.2), (.85, .085, .076, .008, 2.8), (1, .008, .07, .03, 2.4)], False, False, (6, 8)),
    "pod": (800, [(0, .1, .1, 0, 2.3), (.1, .19, .18, 0, 2.3), (.45, .26, .24, 0, 2.3), (.8, .2, .18, 0, 2.2), (.96, .09, .08, 0, 2), (1, .03, .025, 0, 2)], False, False, (8, 5)),
    "drum": (900, [(0, .2, .2, 0, 2), (.03, .225, .225, 0, 2), (.97, .225, .225, 0, 2), (1, .2, .2, 0, 2)], False, True, (10, 5)),
    "saucer": (260, [(0, .13, .13, 0, 2), (.16, .27, .27, 0, 2), (.42, .5, .5, 0, 2), (.52, .5, .5, 0, 2), (.72, .33, .33, 0, 2), (1, .15, .15, 0, 2)], True, False, (16, 4)),
    "ball": (800, [(0, .02, .02, 0, 2), (.05, .174, .174, 0, 2), (.15, .286, .286, 0, 2), (.3, .367, .367, 0, 2), (.5, .4, .4, 0, 2), (.7, .367, .367, 0, 2), (.85, .286, .286, 0, 2), (.95, .174, .174, 0, 2), (1, .02, .02, 0, 2)], True, False, (10, 6)),
    "box": (760, [(0, .4, .3, 0, 26), (.015, .41, .31, 0, 26), (.985, .41, .31, 0, 26), (1, .4, .3, 0, 26)], True, True, (4, 3)),
    "cylinder": (900, [(0, .25, .25, 0, 2), (.02, .27, .27, 0, 2), (.98, .27, .27, 0, 2), (1, .25, .25, 0, 2)], True, True, (8, 4)),
    "tank": (900, [(0, .1, .1, 0, 2), (.06, .22, .22, 0, 2), (.16, .27, .27, 0, 2), (.84, .27, .27, 0, 2), (.94, .22, .22, 0, 2), (1, .1, .1, 0, 2)], True, False, (8, 6)),
    "tower": (1000, [(0, .2, .2, 0, 7), (.3, .165, .165, 0, 7), (.7, .13, .13, 0, 6), (1, .11, .11, 0, 6)], True, False, (4, 12)),
    "round tower": (1000, [(0, .19, .19, 0, 2), (.25, .15, .15, 0, 2), (.7, .125, .125, 0, 2), (1, .13, .13, 0, 2)], True, False, (10, 10)),
    "house": (560, [(0, .5, .38, 0, 40), (1, .5, .38, 0, 40)], True, True, (4, 2)),
    "rocket": (1000, [(0, .085, .085, 0, 2), (.05, .092, .092, 0, 2), (.62, .092, .092, 0, 2), (.8, .074, .074, 0, 2), (.93, .036, .036, 0, 2), (1, .006, .006, 0, 2)], True, False, (8, 9)),
    "torso": (400, [(0, .1, .072, 0, 3), (.14, .108, .076, 0, 3), (.36, .094, .07, 0, 3), (.68, .162, .104, .006, 3.2), (.9, .168, .096, 0, 3.2), (1, .105, .066, 0, 3)], True, False, (8, 4)),
    "slab": (70, [(0, .49, .29, 0, 9), (.2, .5, .3, 0, 9), (.8, .5, .3, 0, 9), (1, .49, .29, 0, 9)], True, True, (4, 1)),
    "cone": (900, [(0, .36, .36, 0, 2), (.03, .37, .37, 0, 2), (1, .1, .1, 0, 2)], True, True, (10, 5)),
    "pyramid": (640, [(0, .5, .5, 0, 16), (1, .02, .02, 0, 16)], True, True, (4, 6)),
}


class Whole:
    """The object while it is being made."""

    def __init__(self, design):
        self.design, self.given = design, design.given
        kind = self.given.get("body", "box")
        length, stations, up, straight, self.grid = BODIES[kind]
        stretch = self.given.get("stretch", 1.0)
        self.kind = kind
        self.body = Body(length * stretch, [(v, a * 1000 * self.given.get("squeeze", 1.0), b * 1000, c * 1000, n) for v, a, b, c, n in stations], up, straight, 0.45 if kind == "ship" else 0)
        self.skin, self.metal, self.trim, self.glow = design.skin, design.metal, design.trim, design.glow
        self.look = self.given.get("look", "industrial")
        self.wide, self.high = (max(self.body.table[:, column]) for column in (1, 2))
        self.low = -self.body.length / 2 if up else float(min(self.body.table[:, 3] - self.body.table[:, 2]))
        self.top = self.body.length / 2 if up else float(max(self.body.table[:, 3] + self.body.table[:, 2]))
        self.main: Part | None = None
        self.places: dict[str, float] = {}

    def part(self, name: str, system: str, role: str, material: str, pose=None, wish: str = "") -> Part:
        taken = {part.name for part in self.design.parts}
        number, own = 2, name
        while own in taken:
            own, number = f"{name} {number}", number + 1
        made = Part(own, system, role, material, pose, wish)
        self.design.parts.append(made)
        if self.main is not None:
            made.join(self.main)
        return made

    def named(self, wish: dict, name: str, index: int = 0, total: int = 1, side: str = "") -> str:
        own = wish.get("name") or name
        return f"{side} {own.lower()}".strip().capitalize() if side and total <= 2 else f"{side} {own.lower()} {index + 1}".strip().capitalize() if total > 1 else own

    def room_on_top(self, wide: float) -> float:
        """The next free place along the top, so two things never share one."""
        used = self.places.get("top", 0)
        self.places["top"] = used + 1
        return ([0.22, 0.36, 0.1] if w_has(self, "boom", "cockpit") else [0.42, 0.62, 0.25, 0.78, 0.14])[int(used) % (3 if w_has(self, "boom", "cockpit") else 5)]


def w_has(w: Whole, *kinds: str) -> bool:
    return any(w.design.feature(kind) for kind in kinds)


def _hull(w: Whole) -> None:
    body, (round_, along) = w.body, w.grid
    smooth = w.look == "smooth"
    label = {"torso": "Chest frame", "house": "Walls", "tower": "Tower core", "round tower": "Tower core", "slab": "Platform"}.get(w.kind, "Main body")
    main = w.part(label, "Body", "Carries everything else.", "dark-metal" if w.look != "building" else w.skin)
    main.add(body.shell(4 if w.look != "building" else 0), "dark-metal" if w.look != "building" else w.skin)
    w.main = main
    if w.look == "building":
        return
    gap_u, gap_v = 0.9, 0.0035 * 1000 / max(body.length, 200)
    step = 360 / round_
    shift = 22.5 if w.kind in ("car", "ship") else 0 if body.table[:, 4].max() < 6 else 45  # square bodies split at their edges
    pointed = min(body.size(1)) < 40
    first, last = 0.02, 0.997 if pointed else 0.98
    thick = 7 if smooth else 9
    groups: dict[str, Part] = {}
    for i in range(round_):
        u0, u1 = shift + i * step + gap_u, shift + (i + 1) * step - gap_u
        middle = ((u0 + u1) / 2) % 360
        if body.up:
            word = "Front" if 45 <= middle < 135 else "Left" if 135 <= middle < 225 else "Back" if 225 <= middle < 315 else "Right"
        else:
            word = "Top" if 50 <= middle < 130 else "Left" if 130 <= middle < 230 else "Underside" if 230 <= middle < 310 else "Right"
        if word not in groups:
            groups[word] = w.part(f"{word} panels", "Skin", "Covers and stiffens the body. The seams are where the plates meet.", w.skin)
        for j in range(along):
            v0, v1 = first + (last - first) * j / along + gap_v, first + (last - first) * (j + 1) / along - gap_v
            groups[word].add(body.patch(u0, u1, v0, v1, -4, 4 + thick, 1.6), w.skin if w.look != "industrial" or (i * 3 + j) % 7 else w.metal)
            if not smooth and u1 - u0 > 12:
                size = 5.5
                spots = [facing(body.points(u, v) + body.normals(u, v) * thick, body.normals(u, v)) for u in (u0 + step * 0.1, u1 - step * 0.1) for v in (v0 + (v1 - v0) * 0.09, v1 - (v1 - v0) * 0.09)]
                bolts(groups[word], spots, size)
    if w.look == "glowing":  # light lines run in the seams
        lines = w.part("Light lines", "Lights", "Thin lights in the seams that show the object is on.", w.glow)
        for u in ((shift, shift + 180) if body.up else (shift + 0.1, 180.1)):
            for v0, v1 in ((0.1, 0.36), (0.4, 0.66), (0.7, 0.9)):
                lines.add(body.patch(u - 0.9, u + 0.9, v0, v1, 0, thick * 0.9), w.glow)


# ---- Things that go on a body. Each takes the whole object and what was asked.

def _pairs(count: int) -> list[tuple[float, int]]:
    """Places from front to back, left and right, for a count of wheels, legs or the like."""
    rows = max(1, math.ceil(count / 2))
    spots = np.linspace(0.8, 0.2, rows) if rows > 1 else [0.5]
    result = [(float(v), side) for v in spots for side in (1, -1)]
    if count % 2:
        result = [(0.86, 0), *[(float(v), side) for v in (np.linspace(0.3, 0.16, rows - 1) if rows > 1 else []) for side in (1, -1)]]
    return result[:count]


def _side(side: int) -> str:
    return {1: "Right", -1: "Left", 0: "Front"}[side]


def _span(w: Whole, v: float) -> tuple[float, float, float]:
    """Half the width at a place from back to front, the z there, and the height of the underside."""
    if w.body.up:
        return w.body.size(0.1)[0], (v - 0.5) * 2 * w.body.size(0.1)[1] * 0.92, w.low
    wide, high = w.body.size(v)
    centre = float(w.body._station(np.array(v))[2])
    return wide, (v - 0.5) * w.body.length, centre - high


def wheels(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 4
    length = w.body.length if not w.body.up else w.high * 2
    rows = math.ceil(count / 2)
    radius = min(length * (0.088 if w.kind == "car" else 0.105 if not w.body.up else 0.16), length * 0.62 / max(rows, 2) / 2 * 0.95 + 20)
    wide = radius * (0.62 if w.look == "smooth" else 0.8)
    for index, (v, side) in enumerate(_pairs(count)):
        half, z, floor = _span(w, v)
        y = floor + radius * (0.42 if w.kind == "car" else 0.1)
        x = side * (half + wide * (0.12 if w.kind == "car" else 0.62)) if side else 0
        out = side or 1
        pose = at(x, y, z) @ turn("y", 90 * out)  # z points out of the wheel
        where = ("Front" if v > 0.7 else "Rear" if v < 0.35 else "Middle") if count <= 6 else f"{index // 2 + 1}"
        wheel = w.part(f"{where} {_side(side).lower()} wheel" if side else "Front wheel", "Wheels", "Rolls and carries the weight.", "rubber", pose, "wheels")
        h, r = wide / 2, radius
        wheel.add(kit.lathe([(r * .66, -h * .8), (r * .8, -h), (r * .93, -h * .92), (r * .965, -h * .7), (r * .965, h * .7), (r * .93, h * .92), (r * .8, h), (r * .66, h * .8)], 72), "rubber")
        block = kit.box(r * .05, r * .085, wide * .4, r * .012)
        lugs = 30
        wheel.add(block, "rubber", [turn("z", 360 / lugs * (i + (0.5 if s > 0 else 0))) @ at(r * .975, 0, s * wide * .22) @ turn("x", 14 * s) for i in range(lugs) for s in (1, -1)])
        rim = [(r * .56, -h * .82), (r * .69, -h * .86), (r * .69, -h * .74), (r * .6, -h * .6), (r * .6, h * .5), (r * .69, h * .74), (r * .69, h * .88), (r * .63, h * .88), (r * .56, h * .5)]
        wheel.add(kit.lathe(rim, 64), w.metal)
        spokes = 5 if w.look == "smooth" else 6
        spoke = kit.loft([(kit.rounded(r * .19, r * .09, r * .02) + [0, h * .52], r * .1), (kit.rounded(r * .13, r * .07, r * .015) + [0, h * .56], r * .36), (kit.rounded(r * .16, r * .07, r * .015) + [0, h * .52], r * .6)])
        wheel.add(spoke, w.metal, [turn("z", 360 / spokes * i) @ facing((0, 0, 0), (1, 0, 0), (0, 0, 1)) @ turn("y", 0) @ at(d * r * .09, 0, 0) for i in range(spokes) for d in (1, -1)])
        wheel.add(kit.rod(r * .2, h * .7, r * .03, 32), "gunmetal", at(0, 0, h * .42)).add(kit.rod(r * .1, h * .2, r * .02, 28), w.trim, at(0, 0, h * .84))
        bolts(wheel, kit.around(5, r * .145, h * .77), r * .022)
        wheel.spin((0, 0, 1), -0.35 * out)
        brake = w.part(f"{wheel.name} mount", "Wheels", "Holds the wheel, with a brake disc and a spring.", "gunmetal", pose, "wheels")
        brake.add(kit.lathe([(r * .2, -h * .3), (r * .5, -h * .3), (r * .5, -h * .18), (r * .2, -h * .18)], 48), "steel").add(kit.box(r * .2, r * .3, h * .5, r * .03), w.design.accent, at(r * .42, 0, -h * .24))
        brake.add(kit.rod(r * .12, wide * 1.5, r * .02, 24), "steel", at(0, 0, -wide * .7))
        if w.kind != "car":
            post = max(r * .7, 1)
            for s in (1, -1):
                brake.add(kit.spring(r * .1, r * .022, post, 7), w.design.accent, at(s * r * .24, post / 2 + r * .02, -wide * .78) @ turn("x", 90))
                brake.add(kit.rod(r * .05, post, r * .01, 16), "chrome", at(s * r * .24, post / 2, -wide * .78) @ turn("x", 90))
            brake.add(kit.box(r * .7, r * .14, r * .3, r * .03), "gunmetal", at(0, 0, -wide * .78))
        else:  # the dark arch and its edge
            arch = kit.prism(kit.circle(r * 1.16, 48), wide * .06, wide * .02)
            brake.add(arch, "rubber", at(0, 0, -wide * .1))
            brake.add(kit.hoop(r * 1.2, r * 1.1, wide * .5, wide * .05, 96, 190), w.skin, turn("z", 90) @ at(0, 0, wide * .1))
        wheel.join(brake)


def tracks(w: Whole, wish: dict) -> None:
    half, _, floor = _span(w, 0.5)
    long = (w.body.length if not w.body.up else w.high * 2) * 1.02
    r, wide = long * .1, max(half * .5, long * .1)
    for side in (1, -1):
        pose = at(side * (half + wide * .56), floor + r * .3, 0) @ turn("y", 90 * side)
        name = f"{_side(side)} track"
        unit = w.part(f"{name} wheels", "Tracks", "Road wheels that press the track on the ground.", "gunmetal", pose, "tracks")
        belt = w.part(name, "Tracks", "A belt of steel links. It spreads the weight, so the object does not sink.", "dark-metal", pose, "tracks")
        run = long / 2 - r
        for x in np.linspace(-run, run, 5):
            end = abs(x) > run * .9
            rr = r * (.86 if end else .62)
            y = 0 if end else -r * .3
            unit.add(kit.lathe([(rr * .2, -wide * .36), (rr * .7, -wide * .3), (rr * .78, -wide * .42), (rr, -wide * .42), (rr, -wide * .1), (rr * .8, -wide * .06), (rr * .8, wide * .06), (rr, wide * .1), (rr, wide * .42), (rr * .78, wide * .42), (rr * .7, wide * .3), (rr * .2, wide * .36)], 48), "gunmetal", at(x, y, 0))
            unit.add(kit.rod(rr * .24, wide * .92, rr * .04, 24), w.trim, at(x, y, 0))
            bolts(unit, [at(x, y, wide * .33) @ spot for spot in kit.around(6, rr * .45)], rr * .06)
        unit.add(kit.box(long * .62, r * .5, wide * .5, r * .08), w.skin, at(0, r * .1, 0))
        path = [(run + r * math.sin(a), -r * math.cos(a)) for a in np.linspace(0, math.pi, 12)] + [(-run - r * math.sin(a), r * math.cos(a)) for a in np.linspace(0, math.pi, 12)]
        path = np.array(path + path[:1])
        steps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        links = int(steps[-1] / (r * .3))
        shoe, grip = kit.box(steps[-1] / links * .92, r * .1, wide, r * .02), kit.box(r * .05, r * .09, wide * .94, r * .012)
        spots = []
        for i in range(links):
            here, ahead = (np.array([np.interp((i * steps[-1] / links + extra) % steps[-1], steps, path[:, c]) for c in (0, 1)]) for extra in (0, 4))
            way = ahead - here
            spots.append(at(*here, 0) @ turn("z", math.degrees(math.atan2(way[1], way[0]))))
        belt.add(shoe, "dark-metal", spots).add(grip, "steel", [spot @ at(0, -r * .09, 0) for spot in spots]).add(kit.rod(r * .035, wide * 1.04, r * .006, 10), "steel", [spot @ at(steps[-1] / links / 2, 0, 0) for spot in spots])
        belt.join(unit)


def legs(w: Whole, wish: dict) -> None:
    count = wish.get("count") or (2 if w.kind == "torso" else 4)
    if w.kind == "torso" or count <= 2:
        return _walking_legs(w, wish, count)
    if wish.get("still") or w.look == "building":
        return struts(w, wish)
    size = max(w.wide, (w.body.length / 2 if not w.body.up else w.high) * .7)
    for index in range(count):
        angle = 360 / count * (index + .5)
        way = np.array([math.cos(math.radians(angle)), math.sin(math.radians(angle))])
        if w.body.up:
            v = .22
            start = w.body.points(math.degrees(math.atan2(way[1], way[0])), v)
        else:
            v = .5 + .36 * way[1] / max(abs(way[1]), .6)
            start = w.body.points(-18 if way[0] > 0 else 198, v)
        name = f"{wish.get('name') or 'Leg'} {index + 1}"
        frame = np.eye(4)
        frame[:3, 0], frame[:3, 1], frame[:3, 2], frame[:3, 3] = (way[0], 0, way[1]), (0, 1, 0), (-way[1], 0, way[0]), start
        thick = size * .2
        hip, knee, foot = np.array([thick * .5, 0]), np.array([size * .62, size * .5]), np.array([size * 1.05, -size * .85 + min(0, w.low - start[1])])
        mount = w.part(f"{name} hip", "Legs", "Joins the leg to the body and swings it forwards.", "gunmetal", frame, "legs")
        mount.add(kit.rod(thick * .62, thick * 1.1, thick * .08, 36), "gunmetal", turn("x", 90) @ at(0, 0, 0)).add(kit.torus(thick * .63, thick * .05, 40, 8), w.glow, turn("x", 90))
        for s in (1, -1):
            mount.add(kit.box(thick * .9, thick * .6, thick * .14, thick * .04), w.metal, at(hip[0], 0, s * thick * .5))
        previous = mount
        for word, a, b, big, small, role in (("upper leg", hip, knee, thick * .46, thick * .36, "Lifts the leg."), ("lower leg", knee, foot, thick * .36, thick * .17, "Reaches down to the ground.")):
            line = b - a
            piece = w.part(f"{name} {word}", "Legs", role, w.skin, frame, "legs")
            arm_link(piece, at(*a, 0) @ turn("z", math.degrees(math.atan2(line[1], line[0]))), float(np.linalg.norm(line)), big, small, thick * (.8 if word == "upper leg" else .5), w.skin, w.glow, 3)
            piece.joins = []
            piece.join(previous).hinge((0, 0, 1), (*a, 0), -25, 25, previous if previous is not mount else None)
            previous = piece
        ram = w.part(f"{name} cylinder", "Hydraulics", "Pushes the knee straight.", w.metal, frame, "hydraulics")
        a, b = hip + (knee - hip) * .35 + np.array([thick * .2, -thick * .5]), knee + (foot - knee) * .33 + np.array([-thick * .28, 0])
        cylinder_between(ram, (*a, 0), (*b, 0), thick * .13, w.glow)
        ram.add(kit.box(thick * .3, thick * .5, thick * .2, thick * .04), "gunmetal", at(*(hip + (knee - hip) * .35 + np.array([thick * .1, -thick * .3])), 0))
        ram.joins = [f"{name} upper leg", f"{name} lower leg"]
        toe = w.part(f"{name} foot", "Legs", "Turns to lie flat on the ground.", "gunmetal", frame @ at(*foot, 0), "legs")
        toe.add(kit.ball(thick * .19, 32), "chrome").add(kit.lathe([(0, -thick * .42), (thick * .5, -thick * .42), (thick * .54, -thick * .34), (thick * .3, -thick * .2), (thick * .22, -thick * .06), (0, -thick * .06)], 48), "gunmetal", turn("x", -90))
        toe.joins = [previous.name]
        toe.hinge((0, 0, 1), (0, 0, 0), -30, 30, previous)


def _joint(part: Part, place, radius: float, wide: float, trim: str, glow: str) -> None:
    """A round joint housing. z runs along the pin."""
    part.add(kit.lathe([(0, -wide / 2), (radius * .7, -wide / 2), (radius * .76, -wide * .42), (radius, -wide * .36), (radius, wide * .36), (radius * .76, wide * .42), (radius * .7, wide / 2), (0, wide / 2)], 48), "gunmetal", place)
    part.add(kit.torus(radius * .86, radius * .06, 48, 8), glow, place @ at(0, 0, wide * .4), place @ at(0, 0, -wide * .4))
    for s in (0, 180):
        bolts(part, [place @ turn("x", s) @ at(0, 0, wide * .5) @ spot for spot in kit.around(6, radius * .48)], radius * .08)


def _limb(part: Part, place, length: float, start: tuple, middle: tuple, end: tuple, skin: str, w: Whole) -> None:
    """A covered limb along z: a frame inside and shaped shells outside. Each size is (width, depth)."""
    part.add(kit.rod(min(end) * .28, length, 1, 20), "steel", place @ at(0, 0, length / 2))
    outline = lambda size, angle0, angle1, grow=1.0: np.array([(size[0] * grow * math.copysign(abs(math.cos(a)) ** .7, math.cos(a)), size[1] * grow * math.copysign(abs(math.sin(a)) ** .7, math.sin(a))) for a in np.linspace(angle0, angle1, 14)])
    for angle in (0, math.pi):
        rows = []
        for t, size in ((.1, start), (.16, start), (.42, middle), (.8, end), (.88, end)):
            shrink = .9 if t in (.1, .88) else 1
            rows.append((np.concatenate([outline(size, angle + .1, angle + math.pi - .1, shrink / 2), outline(size, angle + math.pi - .1, angle + .1, shrink * .36)]), t * length))
        part.add(kit.loft(rows, 40), skin, place)
    part.add(kit.rod(min(start) * .33, length * .78, min(start) * .03, 24), "dark-metal", place @ at(0, 0, length * .5))
    for t, size in ((.24, start), (.7, end)):
        part.add(kit.hoop(max(size) * .3, min(size) * .22, length * .03, 1, 32), w.trim, place @ at(0, 0, t * length))


def _walking_legs(w: Whole, wish: dict, count: int) -> None:
    unit = w.body.length if w.kind == "torso" else min(w.wide, w.high) * 1.7
    x0 = w.wide * (.38 if w.kind == "torso" else .6)
    hips = w.part("Hips", "Legs", "Carries the body on both legs.", "gunmetal", at(0, w.low - unit * .06, 0), "legs")
    hips.add(kit.loft([(kit.rounded(unit * .3, unit * .22, unit * .06), -unit * .1), (kit.rounded(unit * .46, unit * .3, unit * .08), 0), (kit.rounded(unit * .4, unit * .26, unit * .06), unit * .08)]), "gunmetal", turn("x", -90))
    hips.add(kit.rod(unit * .13, unit * .1, unit * .01, 40), w.trim, at(0, unit * .06, 0) @ turn("x", 90))
    for side in ((1, -1) if count == 2 else (0,)):
        name = _side(side) if side else "Middle"
        x, hip = side * x0, w.low - unit * .14
        knee, ankle = hip - unit * .52, hip - unit * 1.02
        thigh = w.part(f"{name} thigh", "Legs", "The upper leg.", w.skin, at(x, hip, 0), "legs")
        _joint(thigh, R90, unit * .1, unit * .2, w.trim, w.glow)
        _limb(thigh, turn("x", 90), unit * .52, (unit * .2, unit * .23), (unit * .2, unit * .24), (unit * .14, unit * .16), w.skin, w)
        thigh.joins = []
        thigh.join(hips).hinge((1, 0, 0), (0, 0, 0), -45, 70)
        shin = w.part(f"{name} shin", "Legs", "The lower leg. A cylinder behind it moves the foot.", w.skin, at(x, knee, 0), "legs")
        _joint(shin, R90, unit * .078, unit * .18, w.trim, w.glow)
        _limb(shin, turn("x", 90), unit * .5, (unit * .14, unit * .16), (unit * .17, unit * .22), (unit * .1, unit * .12), w.skin, w)
        cylinder_between(shin, (0, -unit * .12, -unit * .12), (0, -unit * .47, -unit * .09), unit * .02, w.glow)
        shin.add(kit.loft([(kit.rounded(unit * .1, unit * .03, unit * .01), -unit * .09), (kit.rounded(unit * .12, unit * .05, unit * .015), 0), (kit.rounded(unit * .07, unit * .03, unit * .01), unit * .08)]), w.metal, at(0, 0, unit * .1) @ turn("x", 90))
        shin.joins = []
        shin.join(thigh).hinge((1, 0, 0), (0, 0, 0), 0, 110, thigh)
        foot = w.part(f"{name} foot", "Legs", "A wide foot keeps the balance.", "gunmetal", at(x, ankle, 0), "legs")
        _joint(foot, R90, unit * .058, unit * .15, w.trim, w.glow)
        shape = [(kit.rounded(unit * a, unit * h, unit * .02) + [0, unit * (h / 2 - .14)], unit * z) for z, a, h in ((-.12, .11, .06), (-.06, .15, .11), (.05, .16, .12), (.16, .17, .07), (.23, .14, .04))]
        foot.add(kit.loft(shape), w.skin).add(kit.box(unit * .185, unit * .025, unit * .34, unit * .006), "rubber", at(0, -unit * .145, unit * .055))
        foot.joins = []
        foot.join(shin).hinge((1, 0, 0), (0, 0, 0), -30, 40, shin)


def struts(w: Whole, wish: dict) -> None:
    """Fixed legs with flat feet."""
    count = wish.get("count") or 4
    reach = {"slab": .85}.get(w.kind, .8)
    drop = (w.wide * 1.35 if w.kind == "slab" else max(w.wide, w.high) * .75)
    for index in range(count):
        angle = math.radians(360 / count * (index + .5))
        corner = 1 / max(abs(math.cos(angle)), abs(math.sin(angle))) if count == 4 else 1
        half, deep = (w.wide, w.high) if w.body.up else (w.wide, w.body.length / 2)
        x, z = half * reach * math.cos(angle) * corner, deep * reach * math.sin(angle) * corner
        floor = w.low
        if w.kind != "slab" and w.body.up:
            foot_wide, foot_deep = w.body.size(0.0)
            x, z = foot_wide * .88 * math.cos(angle), foot_deep * .88 * math.sin(angle)
        elif not w.body.up:
            x, floor, z = w.body.points(270 + 38 * math.copysign(1, math.cos(angle)), .5 + .24 * math.sin(angle) * 1.4)
        lean = 1.06 if w.kind == "slab" else 1.35
        start, end = np.array([x, floor + 6, z]), np.array([x * lean, w.low - drop, z * lean])
        leg = w.part(f"{wish.get('name') or 'Leg'} {index + 1}", "Legs", "Carries the weight to the ground.", w.metal, None, "legs")
        r = min(half, deep) * (.055 if w.kind == "slab" else .07)
        leg.add(kit.rod(r * 1.9, r * .8, r * .1, 32) if w.body.up else kit.ball(r * 1.5, 32), "gunmetal", at(*start) @ turn("x", 90))
        leg.add(kit.cone(r * .75, r * 1.05, float(np.linalg.norm(end - start)), r * .1), w.metal, facing((start + end) / 2, start - end))
        leg.add(kit.lathe([(0, 0), (r * 2, 0), (r * 2.1, r * .2), (r * 1.1, r * .8), (0, r * .8)], 40), "rubber" if w.kind == "slab" else "gunmetal", at(*end) @ turn("x", -90))
        if w.kind != "slab":
            inner = np.array([x * .4, floor if w.body.up else w.low + 4, z * .4])
            leg.add(kit.rod(r * .4, float(np.linalg.norm(inner - (start + end) / 2)), r * .05, 20), w.trim, facing((inner + (start + end) / 2) / 2, inner - (start + end) / 2))


def arms(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    unit = w.body.length if w.kind == "torso" else min(w.body.length if w.body.up else 1e9, max(w.wide, w.high) * (1.5 if w.body.up else 2.6))
    for index in range(count):
        side = 1 if index % 2 == 0 else -1
        row = index // 2
        v = (.86 if w.kind == "torso" else .72) - row * .26 if w.body.up else .72 - row * .24
        name = _side(side) + (f" {row + 1}" if count > 2 else "")
        spot = w.body.spot("right" if side > 0 else "left", v)
        root = spot[:3, 3] + np.array([side * unit * .06, 0, 0])
        shoulder = w.part(f"{name} shoulder", "Arms", "Turns the whole arm.", w.skin, at(*root), "arms")
        _joint(shoulder, R90 @ turn("y", 0 if side > 0 else 180), unit * .105, unit * .16, w.trim, w.glow)
        shoulder.add(kit.ball(unit * .112, 40), w.skin, at(side * unit * .06, unit * .012, 0))
        shoulder.hinge((1, 0, 0), (0, 0, 0), -170, 60)
        out, elbow = np.array([side * unit * .12, -unit * .02, 0]), np.array([side * unit * .2, -unit * .42, unit * .02])
        wrist = elbow + np.array([side * unit * .03, -unit * .3, unit * .22])
        upper = w.part(f"{name} upper arm", "Arms", "From the shoulder to the elbow.", w.skin, at(*(root + out)), "arms")
        way = elbow - out
        _limb(upper, facing((0, 0, 0), way, (0, 0, 1)), float(np.linalg.norm(way)), (unit * .13, unit * .14), (unit * .13, unit * .15), (unit * .1, unit * .11), w.skin, w)
        upper.joins = []
        upper.join(shoulder).carried(shoulder)
        fore = w.part(f"{name} forearm", "Arms", "From the elbow to the hand.", w.skin, at(*(root + elbow)), "arms")
        _joint(fore, R90, unit * .062, unit * .14, w.trim, w.glow)
        way = wrist - elbow
        _limb(fore, facing((0, 0, 0), way, (0, 1, 0)), float(np.linalg.norm(way)), (unit * .11, unit * .11), (unit * .13, unit * .14), (unit * .08, unit * .08), w.skin, w)
        fore.joins = []
        fore.join(upper).hinge((1, 0, 0), (0, 0, 0), -90, 45, shoulder)
        hand = w.part(f"{name} hand", "Arms", "Three fingers that grip things.", "gunmetal", at(*(root + wrist)) @ facing((0, 0, 0), way, (0, 1, 0)) @ at(0, 0, -unit * .035), "arms")
        limb_hand(hand, unit * .5, w.metal, w.glow)
        hand.joins = []
        hand.join(fore).hinge((0, 0, 1), (0, 0, 0), -180, 180, fore)


def head(w: Whole, wish: dict) -> None:
    unit = w.body.length if w.kind == "torso" else max(w.wide, 1) * 1.1
    neck = w.body.spot("top", .85) if w.body.up else w.body.spot("top", .8)
    base = neck[:3, 3]
    part = w.part("Neck", "Head", "Turns and tilts the head.", "gunmetal", at(*base), "head")
    part.add(kit.rod(unit * .07, unit * .12, unit * .01, 36), "gunmetal", at(0, unit * .05, 0) @ turn("x", 90))
    for h in (.03, .06, .09):
        part.add(kit.torus(unit * .073, unit * .009, 40, 8), w.trim, at(0, unit * h, 0) @ turn("x", 90))
    skull = w.part(wish.get("name") or "Head", "Head", "Holds the eyes and the sensors.", w.skin, at(*base) @ at(0, unit * .26, 0), "head")
    shape = Body(unit * .34, [(0, unit * .07, unit * .08, unit * .01, 3), (.2, unit * .11, unit * .125, unit * .005, 3), (.55, unit * .135, unit * .15, 0, 2.8), (.85, unit * .115, unit * .125, -unit * .006, 2.5), (1, unit * .05, unit * .06, -unit * .01, 2.2)], True)
    skull.add(shape.shell(3), "dark-metal")
    for u0, u1, v0, v1, color in ((-40, 12, .1, .97, w.skin), (168, 220, .1, .97, w.skin), (223, 317, .06, .97, w.metal), (15, 165, .74, .97, w.skin), (15, 165, .06, .36, w.skin)):
        skull.add(shape.patch(u0, u1, v0, v1, -3, unit * .018, unit * .004), color)
    skull.add(shape.patch(22, 158, .39, .71, -3, unit * .012, unit * .003, .1), "black-chrome")
    eyes = w.part("Eyes", "Head", "Cameras that see where to go.", w.glow, skull.pose, "head")
    for u in (62, 118):
        eyes.add(shape.patch(u - 12, u + 12, .5, .61, unit * .009, unit * .006, 0, .25), w.glow)
    for s in (0, 180):
        spot = shape.spot("right" if s == 0 else "left", .55)
        _joint(skull, spot, unit * .045, unit * .05, w.trim, w.glow)
    skull.joins = []
    skull.join(part).hinge((0, 1, 0), (0, -unit * .15, 0), -70, 70)
    eyes.joins = []
    eyes.join(skull).carried(skull)


def _foil(chord: float, thick: float, steps: int = 12) -> np.ndarray:
    """A wing section along x, with its nose at +x."""
    t = (1 - np.cos(np.linspace(0, math.pi, steps))) / 2
    half = 5 * thick * (.2969 * np.sqrt(t) - .126 * t - .3516 * t**2 + .2843 * t**3 - .1036 * t**4)
    top = np.column_stack([chord * (.5 - t), chord * half])
    return np.concatenate([top[:-1], [[-chord * .5, chord * .002]], [[-chord * .5, -chord * .002]], (top * [1, -.7])[1:-1][::-1]])[::-1]


def _wing(part: Part, place, span: float, root: float, tip: float, sweep: float, lift: float, skin: str, thick: float = .11) -> None:
    """A wing that runs along z of its place, with its nose at +x."""
    rows = [(_foil(root + (tip - root) * t, thick) + [-sweep * t, lift * t], span * t) for t in (0, .33, .66, .97)]
    rows.append((_foil(tip * .8, thick * .5) + [-sweep * 1.02, lift], span))
    part.add(kit.loft(rows, 30), skin, place)


def wings(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    long = w.body.length if not w.body.up else max(w.body.length, w.wide * 2) * 1.5
    rows = max(1, count // 2)
    for row in range(rows):
        for side in (1, -1):
            v = .52 - row * .24
            spot = w.body.points(-8 if side > 0 else 188, v) if not w.body.up else w.body.points(-52 if side > 0 else 232, .72 - row * .2)
            span, root, tip = long * .48 * (1 - .4 * row), long * .25 * (1 - .4 * row), long * .09
            pose = at(spot[0] - side * long * .02, spot[1], spot[2]) @ (turn("z", side * 28) @ turn("x", -70) if w.body.up else np.eye(4))
            wing = w.part(f"{_side(side)} wing" + (f" {row + 1}" if rows > 1 else ""), "Wings", "Its shape makes the air lift it.", w.skin, pose, "wings")
            place = facing((0, 0, 0), (side, 0, 0), (0, 1, 0))  # z out, y up, x to the back or front
            flip = place @ (turn("z", 180) @ np.diag([1, -1, 1, 1]) if place[2, 0] < 0 else np.eye(4))
            sweep = long * .13
            piece_rows = [(_foil(root + (tip - root) * t, .13 if t < 1 else .07) + [-sweep * t, span * .05 * t], span * t) for t in (0, .33, .66, 1)]
            solid = kit.loft(piece_rows, 30)
            wing.add(_mirrored(solid, flip), w.skin)
            # The flaps at the back edge, a hair lower, and a light at the tip.
            for t0, t1, word in ((.1, .5, "flap"), (.55, .92, "aileron")):
                chord = lambda t: root + (tip - root) * t
                rows2 = [(np.array([(-.5, -.006), (-.27, -.022), (-.27, .034), (-.5, .006)]) * chord(t) + [-sweep * t, span * .05 * t - 1.5], span * t) for t in (t0, t1)]
                wing.add(_mirrored(kit.loft(rows2), flip), w.metal)
            wing.add(kit.ball(tip * .09, 20), "glow-red" if side < 0 else "glow-green", at(side * span, span * .05, tip * .3 - sweep))


def _mirrored(piece: kit.Piece, matrix: np.ndarray) -> kit.Piece:
    """The piece moved by a matrix that may also mirror it."""
    moved = piece.moved(matrix)
    if np.linalg.det(matrix[:3, :3]) < 0:
        moved.faces = moved.faces[:, ::-1]
    return moved


def tail(w: Whole, wish: dict) -> None:
    long = w.body.length
    if w.body.up:  # fins at the foot of a rocket
        count = wish.get("count") or 4
        for index, spot in enumerate(kit.around(count, 0, 0, 45)):
            half = w.body.size(.05)[0]
            fin = w.part(f"Fin {index + 1}", "Fins", "Keeps the flight straight.", w.metal, at(0, w.low, 0) @ turn("y", 360 / count * index), "tail")
            outline = np.array([(half * .9, long * .01), (half * 2.5, -long * .05), (half * 2.6, long * .02), (half * 1.7, long * .12), (half * .9, long * .19)])
            fin.add(kit.prism(outline, half * .12, half * .04), w.metal)
        return
    top = w.body.points(90, .07)
    fin = w.part("Tail fin", "Tail", "Keeps the nose pointing forwards.", w.skin, at(top[0], top[1] - long * .02, top[2]), "tail")
    _wing(fin, facing((0, 0, 0), (0, 1, 0), (-1, 0, 0)), long * .17, long * .15, long * .07, long * .1, 0, w.skin, .09)
    for side in (1, -1):
        spot = w.body.points(0 if side > 0 else 180, .07)
        plane = w.part(f"{_side(side)} tailplane", "Tail", "Tilts the nose up or down.", w.skin, at(spot[0] - side * long * .012, spot[1], spot[2]), "tail")
        place = facing((0, 0, 0), (side, 0, 0), (0, 1, 0))
        flip = place @ (turn("z", 180) @ np.diag([1, -1, 1, 1]) if place[2, 0] < 0 else np.eye(4))
        plane.add(_mirrored(kit.loft([(_foil(long * (.11 - .055 * t), .09) + [-long * .06 * t, 0], long * .16 * t) for t in (0, .5, 1)], 30), flip), w.skin)


def _blades(part: Part, count: int, radius: float, hub: float, chord: float, material: str, twist: float = 16, drop: float = 0) -> None:
    """Blades about z."""
    blade = kit.loft([(_foil(chord * c, .12) @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]]), radius * t) for t, c, a in ((hub / radius, .6, math.radians(twist * 2.2)), (.35, 1, math.radians(twist * 1.6)), (.7, .85, math.radians(twist)), (1, .45, math.radians(twist * .6)))], 30)
    part.add(blade, material, [turn("z", 360 / count * i) @ facing((0, 0, drop), (1, 0, 0), (0, 0, 1)) for i in range(count)])


def rotors(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 4
    if count <= 2:
        spots = [(at(0, w.top, 0), "Main")] if count == 1 else [(at(0, w.top, w.body.length * s * .4), n) for s, n in ((1, "Front"), (-1, "Rear"))]
        for place, word in spots:
            size = max(w.body.length if not w.body.up else 0, w.wide * 2.2) * (.62 if count == 1 else .5)
            mast = w.part(f"{word} rotor mast", "Rotors", "Brings the engine's power up to the blades.", "gunmetal", place @ turn("x", -90), "rotors")
            mast.add(kit.cone(size * .07, size * .035, size * .13), "gunmetal", at(0, 0, size * .05)).add(kit.rod(size * .018, size * .22, 1), "chrome", at(0, 0, size * .12))
            mast.add(kit.lathe([(size * .02, size * .15), (size * .06, size * .15), (size * .06, size * .165), (size * .02, size * .165)], 40), w.metal)
            rotor = w.part(f"{word} rotor", "Rotors", "Turning blades push the air down.", "dark-metal", place @ turn("x", -90) @ at(0, 0, size * .22), "rotors")
            rotor.add(kit.rod(size * .035, size * .05, size * .006), w.trim).add(kit.box(size * .1, size * .028, size * .022, size * .004), "gunmetal", [turn("z", 90 * i) @ at(size * .06, 0, 0) for i in range(4)])
            _blades(rotor, 4, size, size * .08, size * .065, "dark-metal", 7)
            rotor.joins = []
            rotor.join(mast).spin((0, 0, 1), 1.2)
        return
    reach = max(w.wide, w.body.length / 2 if not w.body.up else w.high) * 1.3
    size = min(reach * .5, reach * math.sin(math.pi / count) * 1.25 * .72)
    level = 0
    for index in range(count):
        angle = 360 / count * (index + .5)
        spin_at = turn("y", -angle)
        name = f"{index + 1}"
        end = reach * 1.12
        start = w.wide * .5
        boom = w.part(f"Boom {name}", "Rotors", "Holds a motor away from the body.", w.metal, spin_at, "rotors")
        boom.add(kit.loft([(kit.rounded(size * .3, size * .26, size * .06), start), (kit.rounded(size * .2, size * .15, size * .04), (start + end) / 2), (kit.rounded(size * .16, size * .12, size * .03), end)]), w.metal, facing((0, level, 0), (1, 0, 0), (0, 1, 0)))
        boom.add(kit.box(end * .3, size * .02, size * .03), w.glow, at(end * .66, level + size * .085, 0))
        pod = w.part(f"Motor {name}", "Rotors", "An electric motor turns the blades.", "gunmetal", spin_at @ at(end, level, 0) @ turn("x", -90), "rotors")
        motor(pod, at(0, 0, -size * .04), size * .15, size * .26, w.glow)
        guard = w.part(f"Guard ring {name}", "Rotors", "Keeps hands and branches away from the blades.", w.skin, spin_at @ at(end, level, 0) @ turn("x", -90), "rotors")
        guard.add(kit.lathe([(size * 1.04, -size * .02), (size * 1.1, -size * .06), (size * 1.17, -size * .02), (size * 1.17, size * .2), (size * 1.12, size * .26), (size * 1.04, size * .22)], 96), w.skin)
        guard.add(kit.torus(size * 1.175, size * .012, 96, 8), w.glow, at(0, 0, size * .1))
        guard.add(kit.box(size * .98, size * .035, size * .05, size * .008), "gunmetal", [turn("z", 60 + 120 * i) @ at(size * .58, 0, 0) for i in range(3)])
        rotor = w.part(f"Rotor {name}", "Rotors", "Neighbouring rotors turn opposite ways, so the body does not spin.", "carbon", spin_at @ at(end, level, 0) @ turn("x", -90) @ at(0, 0, size * .25), "rotors")
        rotor.add(kit.lathe([(0, -size * .04), (size * .11, -size * .04), (size * .11, size * .01), (size * .06, size * .06), (0, size * .075)], 40), w.trim)
        _blades(rotor, 3, size * .98, size * .09, size * .17, "carbon", 13, -size * .01)
        rotor.joins, pod.joins, guard.joins = [], [], []
        rotor.join(pod).spin((0, 0, 1), 1.6 * (1 if index % 2 else -1))
        pod.join(boom)
        guard.join(pod)


def propeller(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 1
    ship = w.kind == "ship"
    size = w.body.length * (.05 if ship else .15) if not w.body.up else w.wide * .7
    behind = ship or w.body.up or wish.get("back")
    places = [w.body.spot("back" if behind else "front")] if count == 1 else [at((i - (count - 1) / 2) * w.body.length * .36, w.body.points(0, .55)[1], w.body.points(0, .62)[2] + w.body.length * .1) for i in range(count)]
    for index, place in enumerate(places):
        name = w.named(wish, "Propeller", index, count)
        if count > 1:
            pod = w.part(f"Engine {index + 1}", "Engines", "Turns the propeller.", w.metal, place, "propeller")
            pod.add(kit.lathe([(0, -size * 1.5), (size * .1, -size * 1.4), (size * .26, -size * .8), (size * .28, -size * .2), (size * .22, 0), (0, 0)], 48), w.skin)
        if ship:
            place = place @ at(0, -w.body.length * .055, w.body.length * .02)
            w.main.add(kit.rod(size * .1, w.body.length * .16, 1), "steel", place @ at(0, 0, -w.body.length * .07))
        prop = w.part(name, "Propeller", "Pushes the air or water back, so the object goes forwards.", "brass" if ship else "dark-metal", place @ at(0, 0, size * .05), "propeller")
        prop.add(kit.lathe([(0, -size * .06), (size * .15, -size * .06), (size * .15, size * .02), (size * .1, size * .17), (0, size * .26)], 40), w.trim)
        _blades(prop, 4 if ship else 3, size, size * .1, size * (.55 if ship else .2), "brass" if ship else "dark-metal", 22)
        prop.spin((0, 0, 1), 1.4)


def _nozzle(part: Part, place, radius: float, w: Whole) -> None:
    """A rocket or jet outlet. z points the way the gas goes."""
    r = radius
    part.add(kit.lathe([(r * .42, 0), (r * .52, 0), (r * .6, r * .3), (r * .86, r * .9), (r, r * 1.5), (r * .94, r * 1.5), (r * .78, r * .9), (r * .5, r * .3)], 64), "gunmetal", place)
    for t, size in ((.34, .63), (.62, .77), (.9, .885), (1.2, .955)):
        part.add(kit.torus(r * size, r * .03, 64, 8), w.trim, place @ at(0, 0, r * t))
    part.add(kit.lathe([(0, r * .28), (r * .5, r * .28), (r * .5, r * .36), (r * .2, r * .5), (0, r * .52)], 48), w.glow, place)
    part.add(kit.rod(r * .62, r * .5, r * .06, 48), w.metal, place @ at(0, 0, -r * .14))
    for i in range(6):  # cooling pipes from the ring to the head
        part.add(kit.pipe(kit.curve([(r * .6, 0, -r * .2), (r * .78, 0, 0), (r * .74, 0, r * .3), (r * .7, 0, r * .55)], 5), r * .035, 8), "copper", place @ turn("z", 60 * i))
    bolts(part, [place @ spot @ turn("y", 90) for spot in kit.around(12, r * .62, -r * .25)], r * .035)


def thrusters(w: Whole, wish: dict) -> None:
    count = wish.get("count") or (1 if w.body.up else 2)
    side = "bottom" if w.body.up else "back"
    v = .02 if not w.body.up else 0
    half = min(w.body.size(.1 if not w.body.up else .03)) if w.kind != "saucer" else w.wide * .3
    base = w.body.spot(side) if side in ("back", "bottom") else None
    place = base if base is not None else w.body.spot(side, v)
    if count == 1:
        spots, radius = [np.eye(4)], half * .72
    elif count == 2:
        radius = half * .52
        spots = [at(s * radius * 1.12, 0, 0) for s in (1, -1)]
    else:
        ringed = half * .62
        radius = min(half * .4, ringed * math.sin(math.pi / count) * .92)
        spots = [at(*(ringed * np.array([math.cos(a), math.sin(a)])), 0) for a in np.arange(count) / count * math.tau + math.pi / 4]
    plate = w.part("Engine plate", "Engines", "Passes the push of the engines to the body.", "gunmetal", place, "thrusters")
    plate.add(kit.rod(half * 1.0, half * .3, half * .03, 64), "gunmetal", at(0, 0, -half * .02))
    for index, spot in enumerate(spots):
        engine = w.part(w.named(wish, "Engine", index, count), "Engines", "Throws hot gas backwards, which pushes the object forwards.", "gunmetal", place @ spot @ at(0, 0, half * .1 + radius * .34), "thrusters")
        _nozzle(engine, np.eye(4), radius, w)
        engine.joins = [plate.name]


def jets(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    long = w.body.length if not w.body.up else w.wide * 2.4
    r = long * .034
    for index in range(count):
        side, row = (1 if index % 2 == 0 else -1), index // 2
        x = side * (w.body.size(.5)[0] + long * (.12 + .13 * row))
        half = w.body.points(-8, .52)
        place = at(x, half[1] - r * 1.25, half[2] + long * (.05 - .06 * row))
        jet = w.part(f"{_side(side)} jet engine" + (f" {row + 1}" if count > 2 else ""), "Engines", "Sucks air in at the front, burns fuel and throws the gas out.", w.skin, place, "jets")
        jet.add(kit.lathe([(r * .82, r * 1.5), (r * .94, r * 1.62), (r * 1.06, r * 1.4), (r * 1.1, r * .6), (r * 1.0, -r * .8), (r * .8, -r * 1.5), (r * .72, -r * 1.5), (r * .86, -r * .6), (r * .84, r * .8)], 64), w.skin)
        jet.add(kit.lathe([(0, -r * 2.1), (r * .3, -r * 1.7), (r * .5, -r * 1.1), (r * .5, r * .9), (0, r * .9)], 40), "gunmetal").add(kit.torus(r * .95, r * .06, 64, 10), w.trim, at(0, 0, r * 1.52))
        jet.add(kit.loft([(kit.rounded(r * 1.9, r * .22, r * .1), 0), (kit.rounded(r * 2.6, r * .3, r * .12), r * 1.1)]), w.skin, facing((0, r * .8, -r * .3), (0, 1, 0), (1, 0, 0)))
        fan = w.part(f"{jet.name} fan", "Engines", "Spinning blades that pull the air in.", "titanium", place @ at(0, 0, r * 1.05), "jets")
        fan.add(kit.lathe([(0, -r * .1), (r * .28, -r * .1), (r * .24, r * .1), (0, r * .42)], 40), "black-chrome")
        _blades(fan, 16, r * .82, r * .22, r * .24, "titanium", 24)
        fan.joins = [jet.name]
        fan.spin((0, 0, 1), 1.5)
        jet.join(f"{_side(side)} wing")


def cockpit(w: Whole, wish: dict) -> None:
    if w.kind == "car":
        long = w.body.length
        cabin = Body(long * .56, [(0, .13 * long, .004 * long, 0, 4), (.24, .165 * long, .098 * long, 0, 3.4), (.45, .168 * long, .118 * long, 0, 3.4), (.62, .165 * long, .11 * long, 0, 3.4), (1, .15 * long, .004 * long, 0, 4)], False)
        frame = w.part("Cabin frame", "Cabin", "Pillars and a roof that protect the people inside.", w.skin, at(0, w.body.size(.5)[1] - long * .006, -long * .06), "cockpit")
        glass = w.part(wish.get("name") or "Windows", "Cabin", "Lets the driver see all round.", "tint", frame.pose, "cockpit")
        for u0, u1, v0, v1 in ((10, 60, .16, .455), (10, 60, .475, .8), (120, 170, .16, .455), (120, 170, .475, .8), (62, 118, .02, .25), (62, 118, .68, .975)):
            glass.add(cabin.patch(u0, u1, v0, v1, 0, 5, 1.2, .08), "tint")
        for u0, u1, v0, v1 in ((61, 119, .255, .675), (0, 9.5, .02, .97), (170.5, 180, .02, .97), (9, 62, .455, .475), (118, 171, .455, .475), (9, 62, .02, .16), (118, 171, .02, .16), (9, 62, .8, .97), (118, 171, .8, .97)):
            frame.add(cabin.patch(u0, u1, v0, v1, -3, 9, 1.2), w.skin)
        inside = w.part("Seats and dashboard", "Cabin", "Where the driver and passengers sit.", "leather", frame.pose, "cockpit")
        for x in (-.075, .075):
            for z in (-.08, .05):
                inside.add(kit.box(long * .1, long * .03, long * .1, long * .012), "leather", at(x * long, long * .012, z * long)).add(kit.box(long * .095, long * .11, long * .026, long * .01), "leather", at(x * long, long * .05, (z - .055) * long) @ turn("x", -14))
        inside.add(kit.box(long * .29, long * .04, long * .05, long * .012), "plastic", at(0, long * .03, long * .15)).add(kit.torus(long * .032, long * .005, 40, 8), "rubber", at(-long * .075, long * .062, long * .11) @ turn("x", 25))
        glass.join(frame)
        inside.join(frame)
        return
    if w.kind == "truck":
        glass = w.part(wish.get("name") or "Cab windows", "Cab", "The driver looks out here.", "tint", None, "cockpit")
        for u0, u1, v0, v1 in ((8, 40, .82, .95), (140, 172, .82, .95)):
            glass.add(w.body.patch(u0, u1, v0, v1, 8, 8, 2, .1), "tint")
        spot = w.body.spot("front", 1, w.high * .38)
        glass.add(kit.box(w.wide * 1.7, w.high * .72, 14, 5), "tint", spot @ at(0, 0, 4))
        glass.add(kit.pipe([(-w.wide * .5, -w.high * .3, 13), (-w.wide * .1, w.high * .2, 13)], 3, 8), "rubber", spot)
        glass.add(kit.pipe([(w.wide * .1, -w.high * .3, 13), (w.wide * .5, w.high * .2, 13)], 3, 8), "rubber", spot)
        return
    glass = w.part(wish.get("name") or "Canopy", "Cockpit", "A clear cover. The pilot sits under it.", "tint", None, "cockpit")
    rim = w.part("Canopy frame", "Cockpit", "Metal bows that hold the glass.", w.metal, None, "cockpit")
    if w.body.up:
        place = w.body.spot("top") if w.kind in ("saucer", "slab", "cylinder", "drum", "box") else w.body.spot("front", .7)
        r = (w.body.size(1)[0] if w.kind == "saucer" else min(w.wide, w.high) * .55) * 1.05
        glass.add(kit.lathe([(r * math.cos(a), r * .8 * math.sin(a)) if a < 1.56 else (0, r * .8) for a in np.linspace(0, math.pi / 2, 16)] + [(0, r * .78)] + [(r * .97 * math.cos(a), r * .77 * math.sin(a)) for a in np.linspace(math.pi / 2 - .05, 0, 15)], 72, sharp=60), "tint", place)
        rim.add(kit.torus(r, r * .05, 72, 10), w.trim, place)
        bolts(rim, [place @ spot @ turn("y", 90) for spot in kit.around(16, r * 1.04)], r * .025)
        rim.add(kit.box(r * .5, r * .14, r * .42, r * .04), "leather", place @ at(0, 0, r * .12)).add(kit.box(r * .5, r * .12, r * .5, r * .04), "leather", place @ at(0, -r * .26, r * .34))
        return
    long = w.body.length
    v0, v1 = (.68, .87) if w.kind == "fuselage" else (.52, .86)
    base = w.body
    bubble = Body(long * (v1 - v0), [(0, base.size(v0)[0] * .3, 2, 0, 2), (.3, base.size(v0)[0] * .62, base.size(v0)[1] * .58, 0, 2), (.6, base.size((v0 + v1) / 2)[0] * .62, base.size((v0 + v1) / 2)[1] * .55, 0, 2), (1, base.size(v1)[0] * .22, 2, 0, 2)], False)
    points = [base.points(90, v) for v in (v0, v1)]
    slope = math.degrees(math.atan2(points[1][1] - points[0][1], points[1][2] - points[0][2]))
    pose = at(*((points[0] + points[1]) / 2)) @ turn("x", -slope) @ at(0, -base.size(v0)[1] * .06, 0)
    glass.pose = rim.pose = pose
    for a, b in ((.02, .34), (.36, .66), (.68, .98)):
        glass.add(bubble.patch(4, 176, a, b, 0, 3, 0), "tint")
    for a in (.35, .67):
        rim.add(bubble.patch(0, 180, a - .015, a + .015, -2, 8, 1.5), w.metal)
    for u in (1, 179):
        rim.add(bubble.patch(u - 4, u + 4, .01, .99, -2, 8, 1.5), w.metal)
    rim.add(kit.box(base.size(v0)[0] * .5, base.size(v0)[1] * .1, long * .05, 3), "leather", at(0, base.size(v0)[1] * .1, 0)).add(kit.box(base.size(v0)[0] * .5, base.size(v0)[1] * .45, long * .012, 3), "leather", at(0, base.size(v0)[1] * .25, -long * .03) @ turn("x", -12))
    glass.join(rim)


def windows(w: Whole, wish: dict) -> None:
    part = w.part(wish.get("name") or "Windows", "Windows", "Let light in and let people see out.", "tint", None, "windows")
    frame = w.part("Window frames", "Windows", "Hold the glass and keep the water out.", w.trim if w.look != "building" else w.design.accent, None, "windows")
    count = wish.get("count")
    if w.look == "building" or w.kind in ("tower", "round tower", "house"):
        round_, floors = {"house": (4, 1), "round tower": (10, 9), "tower": (12, 12)}.get(w.kind, (12, 6))
        floors = max(1, min(int(w.given.get("floors") or floors), 40))
        for floor in range(floors):
            v0, v1 = .06 + .9 * floor / floors, .06 + .9 * (floor + .68) / floors
            if w.kind in ("tower", "house"):
                cells = [(side, k) for side in (0, 90, 180, 270) for k in ((-1, 1) if w.kind == "house" else (-1, 0, 1))]
                spots = [(side + math.degrees(math.atan(k * .52)), 9) for side, k in cells if not (w.kind == "house" and side == 90 and k == 0)]
            else:
                spots = [(360 / round_ * i, 360 / round_ * .3) for i in range(round_)]
            if w.kind == "house":
                v0, v1 = (.38, .74) if floors == 1 else (floor / floors + .32 / floors, floor / floors + .8 / floors)
            for u, half in spots:
                part.add(w.body.patch(u - half, u + half, v0, v1, 1, 3, 0), "glow-gold" if (floor * 7 + int(u)) % 5 == 0 and w.kind != "house" else "tint")
                for a, b, c, d in ((u - half - 1, u - half + .4, v0, v1), (u + half - .4, u + half + 1, v0, v1), (u - half - 1, u + half + 1, v0 - .006, v0 + .002), (u - half - 1, u + half + 1, v1 - .002, v1 + .006), (u - .35, u + .35, v0, v1)):
                    frame.add(w.body.patch(a, b, c, d, 0, 8), w.design.accent)
        if w.kind != "house":
            bands = w.part("Floor edges", "Structure", "The floors tie the walls together.", w.metal, None, "windows")
            for floor in range(floors + 1):
                v = .035 + .9 * floor / floors
                bands.add(_belt(w.body, v, .008, 0, 14), w.metal)
        return
    number = min(count or (12 if w.kind == "fuselage" else 8 if not w.body.up else 6), 60)
    if w.body.up:
        spots = [(360 / number * i + 90, .62) for i in range(number)]
        size_u = min(360 / number * .3, 14)
        size_v = .05 if w.kind == "saucer" else math.radians(size_u) * w.body.size(.62)[0] / w.body.length
        if w.kind == "saucer":
            spots = [(u, .62) for u, _ in spots]
    else:
        per = max(1, math.ceil(number / 2))
        low, high = (.3, .68) if w.kind == "fuselage" else (.2, .74)
        spots = [(u, v) for v in (np.linspace(low, high, per) if per > 1 else [.5]) for u in (24, 156)][:number]
        size_u, size_v = (7 if per > 5 else 10), min((high - low) / max(per, 2) * .34, .035)
    for u, v in spots:
        frame.add(w.body.patch(u - size_u * 1.25, u + size_u * 1.25, v - size_v * 1.3, v + size_v * 1.3, 4, 9, 2, .3), w.trim)
        part.add(w.body.patch(u - size_u, u + size_u, v - size_v, v + size_v, 10, 5, 1.2, .3), "tint")
    part.join(frame)


def _belt(body: Body, v: float, half: float, lift: float, thick: float) -> kit.Piece:
    """A closed band round the body."""
    u = np.arange(96) * 3.75
    rows = []
    for level, height in ((v - half, lift - 6), (v - half, lift + thick), (v + half, lift + thick), (v + half, lift - 6)):
        level = np.full(96, np.clip(level, 0, 1))
        rows.append(body.points(u, level) + body.normals(u, level) * height)
    faces = []
    for k in range(4):
        for i in range(96):
            j, a, b = (i + 1) % 96, k * 96, (k + 1) % 4 * 96
            faces += [(a + i, a + j, b + j), (a + i, b + j, b + i)]
    faces = np.array(faces)
    return kit.Piece(np.concatenate(rows), faces if body.up else faces[:, ::-1])


def doors(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 1
    for index in range(count):
        if w.body.up:
            u = 90 + (360 / count * index if count > 2 else 180 * index)
            wide, v0, v1 = (13, 0.0, min(.62, 90 / w.body.length)) if w.look == "building" else (18, .3, .3 + min(.4, .75 * w.wide / w.body.length)) if w.kind == "rocket" else (18, .06, .5)
            if w.kind == "house":
                wide, v1 = 8, .7
        else:
            u, wide, v0, v1 = (6 if index % 2 == 0 else 174), 24, .5 - .2 * (index // 2), .64 - .2 * (index // 2)
        door = w.part(w.named(wish, "Door", index, count), "Doors", "The way in.", w.design.accent, None, "doors")
        door.add(w.body.patch(u - wide, u + wide, v0, v1, 2, 14, 3), w.metal)
        door.add(w.body.patch(u - wide * .82, u + wide * .82, v0 + (v1 - v0) * .04, v1 - (v1 - v0) * .07, 14, 7, 2, .04), w.design.accent)
        door.add(w.body.patch(u - wide * .55, u + wide * .55, v0 + (v1 - v0) * .55, v1 - (v1 - v0) * .16, 19, 4, 1, .06), "tint")
        point = w.body.points(u + wide * .62, v0 + (v1 - v0) * .45) + w.body.normals(u, (v0 + v1) / 2) * 30
        spot = facing(point, w.body.normals(u, (v0 + v1) / 2))
        door.add(kit.rod(5, 50, 1.5, 16), w.trim, spot @ turn("x", 90)).add(kit.rod(3.5, 18, 1, 12), w.trim, spot @ at(0, 18, -7), spot @ at(0, -18, -7))


def lights(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    color = "glow-" + wish["colour"] if wish.get("colour") in ("red", "blue", "green", "white", "orange", "purple", "gold", "cyan", "pink") else "glow-white"
    part = w.part(wish.get("name") or "Headlights", "Lights", "Light the way ahead.", color, None, "lights")
    if w.body.up:
        for i in range(max(count, 2)):
            u = 90 + (30 if count <= 2 else 360 / count) * (i - .5 if count <= 2 else i)
            spot = facing(w.body.points(u, .8), w.body.normals(u, .8)) @ at(0, 0, 8)
            _lamp(part, spot, min(w.wide, w.high) * .1, color, w)
        return
    for i in range(count):
        side, row = (1 if i % 2 == 0 else -1), i // 2
        if w.kind in ("car", "truck"):
            wide, high = w.body.size(1)
            r = high * (.4 if w.kind == "car" else .16)
            _lamp(part, w.body.spot("front") @ at(side * (wide * .74 - row * r * 2.3), high * (.12 if w.kind == "car" else -.55), -2), r, color, w)
        else:
            point = w.body.points(40 if side > 0 else 140, .9 - row * .1)
            _lamp(part, facing(point, (0, .1, 1)), w.wide * .12, color, w)
    if w.kind in ("car", "truck"):
        rear = w.part("Rear lights", "Lights", "Show others that the vehicle slows down.", "glow-red", None, "lights")
        wide, high = w.body.size(0)
        for side in (1, -1):
            rear.add(kit.box(wide * .42, high * .2, 10, 3), "glow-red", w.body.spot("back") @ at(side * wide * .66, high * (.35 if w.kind == "car" else -.55), 2))


def _lamp(part: Part, place, r: float, color: str, w: Whole) -> None:
    part.add(kit.lathe([(0, -r * .5), (r * .8, -r * .5), (r * 1.1, -r * .2), (r * 1.1, r * .28), (r * .92, r * .34), (r * .88, r * .1), (r * .4, -r * .2), (0, -r * .24)], 48), w.trim, place)
    part.add(kit.ball(r * .36, 28), color, place @ at(0, 0, 0))
    part.add(kit.lathe([(0, r * .2), (r * .9, r * .16), (r * .9, r * .2), (r * .5, r * .3), (0, r * .34)], 48), "glass", place)


def vents(w: Whole, wish: dict) -> None:
    part = w.part(wish.get("name") or "Air vents", "Cooling", "Let warm air out.", "gunmetal", None, "vents")
    if w.kind == "car":
        wide, high = w.body.size(1)
        spot = w.body.spot("front") @ at(0, -high * .25, 0)
        part.add(kit.box(wide * .95, high * .72, 14, 3), "black-chrome", spot)
        part.add(kit.box(wide * .9, high * .06, 8, 1.5), w.trim, [spot @ at(0, high * y, 9) for y in np.linspace(-.27, .27, 6)])
        return
    for u in ((20, 160) if not w.body.up else (0, 180, 270)):
        for k in range(8):
            v = (.3 if not w.body.up else .62) + k * .014 * 1000 / max(w.body.length, 400)
            part.add(w.body.patch(u - 12, u + 12, v, v + .006 * 1000 / max(w.body.length, 400), 8, 9, 1.5), "gunmetal")


def antenna(w: Whole, wish: dict) -> None:
    for index in range(wish.get("count") or 1):
        along = w.room_on_top(1)
        place = at(*(w.body.spot("top", along)[:3, 3])) if not w.body.up else w.body.spot("top") @ at((index - .5 * ((wish.get("count") or 1) - 1)) * w.wide * .5 + (w.wide * .3 if w.places.get("top", 0) > 1 else 0), 0, 0) @ turn("x", 90)
        size = max(w.wide, w.high) * 1.0
        part = w.part(w.named(wish, "Antenna", index, wish.get("count") or 1), "Signals", "Sends and receives radio signals.", w.metal, place, "antenna")
        stand = turn("x", -90)
        part.add(kit.lathe([(0, -size * .03), (size * .11, -size * .03), (size * .11, size * .02), (size * .05, size * .07), (size * .03, size * .16), (0, size * .16)], 40), "gunmetal", stand)
        part.add(kit.cone(size * .022, size * .007, size * .8, 1, 20), w.trim, stand @ at(0, 0, size * .52))
        for t, r in ((.36, .1), (.5, .075), (.64, .05)):
            part.add(kit.torus(size * r, size * .007, 40, 8), w.trim, stand @ at(0, 0, size * t)).add(kit.rod(size * .006, size * r * 2, .5, 10), w.trim, stand @ at(0, 0, size * t) @ R90, stand @ at(0, 0, size * t) @ turn("x", 90))
        part.add(kit.ball(size * .022, 24), "glow-red", stand @ at(0, 0, size * .93))


def dish(w: Whole, wish: dict) -> None:
    along = w.room_on_top(1)
    place = at(*(w.body.spot("top", along)[:3, 3])) if not w.body.up else at(0, w.top, 0)
    r = max(min(w.wide, w.high) * .8, 60)
    foot = w.part("Dish mount", "Signals", "Turns the dish to face the signal.", "gunmetal", place, "dish")
    foot.add(kit.cone(r * .34, r * .16, r * .5, r * .02), "gunmetal", at(0, r * .22, 0) @ turn("x", -90)).add(kit.gear(r * .3, 40, r * .06, r * .1), "steel", at(0, r * .46, 0) @ turn("x", 90))
    for s in (1, -1):
        foot.add(kit.box(r * .06, r * .5, r * .16, r * .015), w.metal, at(s * r * .17, r * .66, 0))
    bowl = w.part(wish.get("name") or "Dish", "Signals", "Its curve sends every signal to the point in front of it.", w.skin, place @ at(0, r * .84, 0) @ turn("x", -38), "dish")
    profile = [(r * t, r * .32 * t * t + r * .1) for t in np.linspace(0, 1, 14)]
    bowl.add(kit.lathe([*[(a, b - r * .02) for a, b in profile], *profile[::-1]], 96, sharp=50), w.skin).add(kit.torus(r, r * .018, 96, 8), w.trim, at(0, 0, r * .41))
    bowl.add(kit.rod(r * .1, r * .42, r * .01, 24), "chrome", R90).add(kit.rod(r * .16, r * .14, r * .02, 32), "gunmetal", at(0, 0, r * .04))
    for i in range(3):
        a = math.radians(120 * i + 90)
        bowl.add(kit.pipe([(r * .8 * math.cos(a), r * .8 * math.sin(a), r * .3), (0, 0, r * .9)], r * .014, 8), w.trim)
    bowl.add(kit.cone(r * .05, r * .09, r * .12, 1), "gunmetal", at(0, 0, r * .9)).add(kit.ball(r * .035, 20), w.glow, at(0, 0, r * .84))
    for i in range(12):  # ribs behind the bowl
        bowl.add(kit.pipe([(r * t * math.cos(math.tau * i / 12), r * t * math.sin(math.tau * i / 12), r * .32 * t * t + r * .07) for t in np.linspace(.15, .98, 8)], r * .012, 6), w.metal)
    bowl.joins = [foot.name]
    bowl.hinge((1, 0, 0), (0, 0, 0), -40, 40)


def solar(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    long = max(w.body.length if not w.body.up else 0, w.wide * 2, w.high * 2)
    for index in range(count):
        side, row = (1 if index % 2 == 0 else -1), index // 2
        v = .5 if count <= 2 else .72 - .44 * row / max(1, math.ceil(count / 2) - 1)
        start = w.body.points(0 if side > 0 else 180, v)
        wide, high = long * .62, long * (.24 if count <= 2 else .17)
        name = f"{_side(side)} solar panel" + (f" {row + 1}" if count > 2 else "")
        panel = w.part(name, "Power", "Turns sunlight into electricity.", w.metal, at(*start), "solar")
        panel.add(kit.rod(high * .035, wide * .3, 1, 20), "chrome", at(side * wide * .1, 0, 0) @ R90)
        panel.add(kit.rod(high * .09, high * .16, 2, 28), "gunmetal", at(side * high * .06, 0, 0) @ R90)
        tilt = at(side * wide * .72, 0, 0) @ turn("x", -62)
        for k in range(3):
            cell = tilt @ at((k - 1) * wide * .335, 0, 0)
            panel.add(kit.box(wide * .325, high, high * .035, 2), w.metal, cell)
            grid = [cell @ at((i - 2.5) * wide * .052, (j - 2.5) * high * .16, high * .02) for i in range(6) for j in range(6)]
            panel.add(kit.box(wide * .049, high * .15, high * .016, 1), "solar", grid)
            panel.add(kit.rod(high * .03, high * .9, 1, 16), w.trim, *([tilt @ at((k - .5) * wide * .335, 0, 0) @ turn("x", 90)] if k < 2 else [tilt @ at(-wide * .5 * side, 0, 0) @ turn("x", 90)]))
        panel.hinge((1, 0, 0), (0, 0, 0), -90, 90)


def pipes(w: Whole, wish: dict) -> None:
    part = w.part(wish.get("name") or "Pipes", "Pipes", "Carry fluid between the systems.", "copper", None, "pipes")
    count = min(wish.get("count") or 3, 8)
    for k in range(count):
        if w.body.up:
            u0 = -40 - 14 * k
            line = [(u0, .12), (u0, .3 + .08 * k), (u0 - 40, .36 + .08 * k), (u0 - 40, .85)]
        else:
            u0 = 196 + 9 * k if k % 2 else -16 - 9 * (k // 2)
            line = [(u0, .14), (u0, .4), (u0 + (6 if k % 2 else -6), .46), (u0 + (6 if k % 2 else -6), .84)]
        r = max(min(w.wide, w.high) * .035, 5)
        path = [w.body.points(u, v) + w.body.normals(u, v) * r * 2.6 for u, v in line]
        first, last = (w.body.points(*line[i]) for i in (0, -1))
        full = kit.curve([first, *path, last], 8)
        part.add(kit.pipe(full, r, 14), "copper" if k % 2 == 0 else "steel")
        for u, v in ((line[0][0], (line[0][1] + line[1][1]) / 2), (line[-1][0], (line[-1][1] + line[-2][1]) / 2)):
            spot = facing(w.body.points(u, v) + w.body.normals(u, v) * r * 1.6, w.body.normals(u, v))
            part.add(kit.box(r * 3.4, r * 3.4, r * 3, r * .3), "gunmetal", spot)
            bolts(part, [spot @ at(s * r, t * r, r * 1.5) for s in (1, -1) for t in (1, -1)], r * .28)
        for i, (u, v) in ((0, line[0]), (-1, line[-1])):
            part.add(kit.prism(kit.circle(r * 1.7, 6), r * 1.6, r * .15), "brass", facing(w.body.points(u, v) + w.body.normals(u, v) * r, w.body.normals(u, v)))


def tanks(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    for index in range(count):
        side = 1 if index % 2 == 0 else -1
        row = index // 2
        if w.body.up:
            r, long = w.wide * .24, w.body.length * .5
            u = 270 + (index - (count - 1) / 2) * 52
            point = w.body.points(u, .5) + w.body.normals(u, .5) * r * .95
            place = at(*point) @ turn("x", -90)
        else:
            r, long = min(w.wide, w.high) * .34, w.body.length * .3
            point = w.body.points(12 if side > 0 else 168, .42 - row * .3) + np.array([side * r * .92, 0, 0])
            place = at(*point)
        tank = w.part(w.named(wish, "Tank", index, count), "Tanks", "Stores fuel, gas or water under pressure.", w.metal, place, "tanks")
        h = long / 2
        tank.add(kit.lathe([(0, -h), *[(r * math.sin(a), -h + r * .5 * (1 - math.cos(a))) for a in np.linspace(.3, math.pi / 2, 6)], *[(r * math.sin(a), h - r * .5 * (1 - math.cos(a))) for a in np.linspace(math.pi / 2, .3, 6)], (0, h)], 56), w.metal)
        tank.add(kit.hoop(r * 1.05, r * .97, long * .05, 1.5, 64), "gunmetal", at(0, 0, -long * .25), at(0, 0, long * .25))
        tank.add(kit.rod(r * .16, r * .3, 2, 20), "brass", at(0, 0, h + r * .05)).add(kit.torus(r * .2, r * .035, 24, 8), "painted-metal#red", at(0, 0, h + r * .24))
        tank.add(kit.box(r * .5, r * .5, long * .06, 2), "gunmetal", *[facing(np.zeros(3), (0, 0, 1)) @ at(*(np.linalg.inv(place) @ [*(point - (w.body.normals(270 + (index - (count - 1) / 2) * 52, .5) if w.body.up else np.array([side, 0, 0])) * r * .95), 1])[:2] * np.array([1.0, 1.0]), z) for z in (-long * .25, long * .25)])


def chimney(w: Whole, wish: dict) -> None:
    for index in range(wish.get("count") or 1):
        count = wish.get("count") or 1
        shift = (index - (count - 1) / 2) * w.wide * .5
        r = min(w.wide, w.high) * .13
        roof = w.top + w.given.get("roof_high", 0) * .7
        z = -w.high * .45 if w.body.up else (w.room_on_top(1) - .5) * w.body.length
        base = at(shift + w.wide * .28 * (w.body.up), roof, z) if w.body.up else at(shift, w.body.spot("top", .5)[1, 3], z)
        part = w.part(w.named(wish, "Chimney", index, count), "Exhaust", "Lets hot gas and smoke out, high above.", w.metal, base @ turn("x", -90), "chimney")
        if w.given.get("roof_high"):
            part.joins = [other.name for other in w.design.parts if other.system == "Roof"]
        h = r * 5
        part.add(kit.lathe([(r * .75, -r * .5), (r * 1.3, -r * .5), (r * 1.3, 0), (r, r * .3), (r * .9, h), (r * 1.08, h), (r * 1.08, h + r * .4), (r * .75, h + r * .4)], 56), "gunmetal" if w.look != "building" else w.skin)
        part.add(kit.torus(r * .97, r * .06, 48, 8), w.trim, at(0, 0, h * .4), at(0, 0, h * .7))


def screen(w: Whole, wish: dict) -> None:
    v = .68 if w.body.up else .5
    part = w.part(wish.get("name") or "Screen", "Controls", "Shows what the object is doing.", "black-chrome", None, "screen")
    if w.body.up:
        half, v0, v1 = (32, v - .16, v + .18) if w.kind == "box" else (24, v - .12, v + .13)
        u = 90
        part.add(w.body.patch(u - half, u + half, v0, v1, 6, 14, 4, .06), "black-chrome").add(w.body.patch(u - half * .92, u + half * .92, v0 + .015, v1 - .015, 18, 4, 0, .05), "screen-" + w.glow[5:])
        width = lambda k: half * (.75 - .13 * (k % 3))
        for k in range(6):  # lines of text and a graph
            y = v1 - .05 - k * (v1 - v0 - .08) / 6
            part.add(w.body.patch(u - half * .8, u - half * .8 + width(k), y - .006, y + .002, 22, 1.4), w.glow)
    else:
        place = w.body.spot("top", .6)
        s = w.wide * .7
        part.pose = at(*place[:3, 3]) @ turn("x", -30)
        part.add(kit.box(s * 1.5, s, s * .1, s * .03), "black-chrome", at(0, s * .5, 0)).add(kit.box(s * 1.38, s * .88, s * .02, 1), "screen-" + w.glow[5:], at(0, s * .5, s * .055)).add(kit.rod(s * .08, s * .5, 2), w.trim, at(0, s * .1, -s * .08) @ turn("x", 90))


def controls(w: Whole, wish: dict) -> None:
    part = w.part(wish.get("name") or "Control panel", "Controls", "Buttons, dials and switches to work it.", "gunmetal", None, "controls")
    u, v = (90, .34) if w.body.up else (60, .4)
    size = min(w.wide, w.high) * .06
    if w.body.up:
        part.add(w.body.patch(u - 30, u + 30, v - .12, v + .1, 6, 10, 3, .05), "gunmetal")
    else:
        part.add(w.body.patch(u - 22, u + 22, v - .1, v + .1, 6, 10, 3, .05), "gunmetal")
    count = wish["count"] if wish.get("count", 1) > 1 else 12
    colors = ["glow-red", w.glow, "glow-green", "white-paint", "glow-orange"]
    for i in range(count):
        row, column = divmod(i, 6)
        du, dv = (column - 2.5) * (8.4 if w.body.up else 6), (row - min(count - 1, 11) // 6 / 2) * -.07
        spot = facing(w.body.points(u - du, v + dv), w.body.normals(u - du, v + dv)) @ at(0, 0, 15)
        if row == 0 and column in (0, 5):
            part.add(kit.gear(size * .8, 24, size * .9, size * .2), "black-chrome", spot @ at(0, 0, size * .3)).add(kit.box(size * .12, size * .7, size * .1), "white-paint", spot @ at(0, size * .35, size * .76))
        else:
            part.add(kit.rod(size * .62, size * .3, size * .05, 28), w.trim, spot).add(kit.rod(size * .46, size * .7, size * .1, 28), colors[i % 5], spot @ at(0, 0, size * .1))


def camera(w: Whole, wish: dict) -> None:
    place = w.body.spot("front", .6) if w.body.up else w.body.spot("front")
    size = min(w.wide, w.high) * (.42 if w.body.up else .34)
    if not w.body.up:
        size = max(size, w.body.size(.95)[1] * .5)
        place = w.body.spot("front") @ at(0, 0, 0)
    count = wish.get("count") or 1
    size *= 1 if count == 1 else 1.3 / count
    for index in range(count):
        _lens(w, w.named(wish, "Lens", index, count), place @ at((index - (count - 1) / 2) * size * 2.3, 0, 0), size)


def _lens(w: Whole, name: str, place, r: float) -> None:
    part = w.part(name, "Optics", "Gathers light and makes a sharp picture.", "black-chrome", place, "camera")
    part.add(kit.lathe([(r * .7, -r * .2), (r * 1.05, -r * .2), (r * 1.05, r * .1), (r * .98, r * .14), (r * .98, r * .6), (r, r * .64), (r, r * .8), (r * .9, r * .84), (r * .86, r * .8), (r * .8, r * .5), (r * .7, r * .4)], 80), "black-chrome")
    part.add(kit.hoop(r * 1.0, r * .9, r * .03, 1, 80), w.glow, at(0, 0, r * .66))
    ridge = kit.box(r * .05, r * .06, r * .3, r * .012)
    part.add(ridge, "rubber", kit.around(48, r * 1.0, r * .37))
    part.add(kit.lathe([(0, r * .42), (r * .5, r * .38), (r * .8, r * .24), (r * .8, r * .2), (0, r * .2)], 64, sharp=50), "lens")
    part.add(kit.hoop(r * .62, r * .5, r * .03, 1, 64), "gunmetal", at(0, 0, r * .36))


def crate(w: Whole, wish: dict) -> None:
    """A box for the load: hung under what flies or walks, carried on top or on the back of the rest."""
    under = not w.body.up and w_has(w, "rotors", "wings", "legs", "propeller", "jets")
    place = w.body.spot("back", .52) if w.body.up else w.body.spot("bottom" if under else "top", .46 if under else .3)
    wide, long, deep = w.wide * (1.0 if w.body.up else 1.15), min(w.body.length * (.42 if w.body.up else .4), w.wide * 2.2), min(w.wide, w.high) * .62
    part = w.part(wish.get("name") or "Cargo box", "Cargo", "Carries the load. Its lid opens on two hinges and locks with two catches.", w.given.get("accent", "painted-metal#orange"), place, "crate")
    sunk = min(w.wide, w.high) * .1  # feet reach into the curved body
    part.add(kit.box(wide, long, deep, deep * .07), part.material, at(0, 0, deep * .5 + deep * .12))
    for x in (-1, 1):
        part.add(kit.box(wide * .12, long * .9, sunk + deep * .16, deep * .03), "gunmetal", at(x * wide * .33, 0, deep * .06 - sunk / 2))
        for y in (-.36, 0, .36):  # pressed ribs along the sides
            part.add(kit.box(deep * .05, long * .07, deep * .66, deep * .02), part.material, at(x * wide * .5, y * long, deep * .56))
        for y in (-1, 1):
            for z in (.16, 1.08):  # steel corners
                part.add(kit.box(wide * .1, wide * .1, deep * .1, deep * .02), "steel", at(x * wide * .462, y * (long / 2 - wide * .035), deep * z))
    lid = w.part("Cargo lid", "Cargo", "Keeps the load dry.", w.metal, place @ at(0, 0, deep * 1.15), "crate")
    lid.add(kit.box(wide * 1.03, long * 1.02, deep * .12, deep * .04), w.metal, at(0, 0, 0)).add(kit.box(wide * .74, long * .78, deep * .05, deep * .02), w.metal, at(0, 0, deep * .07))
    lid.hinge((1, 0, 0), (0, long * .51, 0), 0, 100)
    lid.joins = [part.name]
    for x in (-.28, .28):
        lid.add(kit.box(wide * .1, deep * .06, deep * .3, deep * .02), "steel", at(x * wide, -long * .515, -deep * .1))
        lid.add(kit.rod(deep * .05, wide * .16, deep * .01, 20), "steel", at(x * wide, long * .515, 0) @ turn("y", 90))


def winch(w: Whole, wish: dict) -> None:
    """A cable drum with a hook: under what flies, on the front of the rest."""
    flies = not w.body.up and w_has(w, "rotors", "wings", "propeller")
    r = min(w.wide, w.high) * .16
    drop = w.high * (.45 if w_has(w, "legs") else 1.4) if flies else w.high * .5
    side = w.body.spot("bottom", .78 if w_has(w, "crate") else .5) if flies else w.body.spot("front", .3) if w.body.up else w.body.spot("front", shift=-w.high * .5)
    middle = side[:3, 3] + side[:3, 2] * r * 1.35
    pose = at(*middle)  # upright, whatever it hangs on
    part = w.part(wish.get("name") or "Winch", "Lifting", "Winds the cable in to lift the load.", "gunmetal", pose, "winch")
    back = np.linalg.inv(pose) @ side
    for x in (-1, 1):
        part.add(kit.box(r * .22, r * 2.0, r * 2.9, r * .06), "gunmetal", back @ at(x * r * 1.3, 0, r * .5))
        part.add(kit.rod(r * .95, r * .1, r * .02, 48), w.metal, at(x * r * 1.05, 0, 0) @ turn("y", 90))
    drum = kit.rod(r * .62, r * 2.1, r * .02, 48)
    part.add(drum, "steel", turn("y", 90))
    part.add(kit.torus(r * .66, r * .055, 48, 8), "dark-metal", [at((index - 8.5) * r * .11, 0, 0) @ turn("y", 90) for index in range(18)])
    motor(part, at(r * 1.42, 0, 0) @ turn("y", 90), r * .5, r * .9, w.glow)
    front = np.array([0, 0, r * .7])
    cable = w.part("Lifting cable", "Lifting", "Steel rope that carries the load.", "steel", pose, "winch")
    cable.add(kit.pipe([front, front - [0, drop, 0]], r * .06, 12), "steel")
    cable.joins = [part.name]
    hook = w.part("Hook", "Lifting", "Holds the sling. A spring latch stops it from slipping off.", w.given.get("accent", "painted-metal#orange"), pose @ at(*(front - [0, drop, 0])), "winch")
    hook.add(kit.rod(r * .2, r * .5, r * .05, 24), hook.material, at(0, -r * .1, 0) @ turn("x", 90))
    path = [(0, -r * .3), (0, -r * .62), (r * .1, -r * .8), (r * .34, -r * .98), (r * .38, -r * 1.3), (r * .1, -r * 1.56), (-r * .26, -r * 1.46), (-r * .4, -r * 1.16)]
    hook.add(kit.pipe(kit.curve([(x, y, 0) for x, y in path]), r * .12, 16), "steel").add(kit.ball(r * .12, 16), "steel", at(-r * .4, -r * 1.16, 0))
    hook.add(kit.pipe([(r * .02, -r * .7, 0), (-r * .38, -r * 1.14, 0)], r * .035, 8), "chrome")
    hook.joins = [cable.name]


def handle(w: Whole, wish: dict) -> None:
    if (wish.get("count") or 1) > 1:  # one on each side
        for side, word in ((1, "right"), (-1, "left")):
            place = w.body.spot(word, .5)
            r = min(w.wide, w.high) * .07
            long = (w.body.length if w.body.up else w.high * 2) * .22
            part = w.part(f"{word} handle".capitalize(), "Handle", "Hold it here.", "rubber", place, "handle")
            path = kit.curve([(0, -long, -r), (0, -long, r * 3), (0, -long * .8, r * 4.4), (0, long * .8, r * 4.4), (0, long, r * 3), (0, long, -r)], 8)
            part.add(kit.pipe(path, r * .7, 18), w.metal).add(kit.pipe(path[12:-12], r, 20), "rubber").add(kit.rod(r * 1.7, r * .8, r * .1, 28), "gunmetal", at(0, -long, r * .8), at(0, long, r * .8))
        return
    part = w.part(wish.get("name") or "Handle", "Handle", "Hold it here.", "rubber", None, "handle")
    if w.body.up:
        r = min(w.wide, w.high) * .07
        a, b = w.wide * .6, w.top
        path = kit.curve([(-a, b - r, 0), (-a, b + r * 3, 0), (-a * .8, b + r * 5, 0), (a * .8, b + r * 5, 0), (a, b + r * 3, 0), (a, b - r, 0)], 8)
    else:
        r = w.wide * .09
        a, b = w.body.length * .2, w.top
        path = kit.curve([(0, b - r, -a), (0, b + r * 3.4, -a), (0, b + r * 5, -a * .75), (0, b + r * 5, a * .75), (0, b + r * 3.4, a), (0, b - r, a)], 8)
    part.add(kit.pipe(path, r * .7, 18), w.metal)
    middle = path[len(path) // 4: -len(path) // 4]
    part.add(kit.pipe(middle, r, 20), "rubber").add(kit.torus(r * 1.02, r * .12, 28, 8), "rubber", [facing(point, path[i + 1] - path[i]) for i, point in list(enumerate(path))[len(path) // 4 + 2: -len(path) // 4 - 2: 2]])
    for end in (path[0], path[-1]):
        part.add(kit.rod(r * 1.7, r * .8, r * .1, 28), "gunmetal", at(*end) @ at(0, r * 1.2, 0) @ turn("x", 90))


def dome(w: Whole, wish: dict) -> None:
    r = min(w.body.size(1)) * 1.0 if w.body.up else w.wide * .7
    along = .5
    place = w.body.spot("top") if w.body.up else w.body.spot("top", along)
    glassy = wish.get("material") in ("glass", None) and w.look != "building"
    part = w.part(wish.get("name") or "Dome", "Dome", "A round roof is strong, as it spreads its load evenly.", "tint" if glassy else wish.get("material") or w.metal, place, "dome")
    arc = np.linspace(0, math.pi / 2, 18)
    shape = [(r * .96 * max(math.cos(a), 0), r * .9 * math.sin(a)) for a in arc[:-1]] + [(0, r * .9), (0, r * .87)] + [(r * .93 * math.cos(a), r * .87 * math.sin(a)) for a in arc[:-1][::-1]]
    part.add(kit.lathe(shape, 80, sharp=50), part.material)
    part.add(kit.torus(r * .97, r * .045, 80, 10), w.trim)
    for i in range(12):
        part.add(kit.pipe([(r * .97 * math.cos(a), 0, r * .91 * math.sin(a)) for a in np.linspace(0, 1.45, 14)], r * .014, 8), w.trim, turn("z", 30 * i))
    part.add(kit.rod(r * .14, r * .1, 2, 32), w.trim, at(0, 0, r * .92))
    w.top += r * .95


def spire(w: Whole, wish: dict) -> None:
    r = min(w.body.size(1)) * .5
    part = w.part(wish.get("name") or "Spire", "Spire", "The highest point, with a rod that catches lightning.", w.metal, at(0, w.top, 0) @ turn("x", -90), "spire")
    h = max(w.body.length * .28, r * 4)
    part.add(kit.lathe([(0, -r * .1), (r * 1.2, -r * .1), (r * 1.2, r * .15), (r, r * .25), (r * .8, h * .2), (r * .86, h * .21), (r * .86, h * .24), (r * .5, h * .26), (r * .34, h * .52), (r * .4, h * .53), (r * .4, h * .55), (r * .16, h * .57), (r * .05, h), (0, h)], 48), w.metal)
    part.add(kit.ball(r * .1, 24), "glow-red", at(0, 0, h))
    w.top += h


def columns(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 6
    high = w.body.length * (.62 if w.kind == "house" else .3)
    porch = w.high * .42
    front = w.body.points(90, .3)[2]
    part = w.part("Porch", "Entrance", "A roof over the entrance, carried by the columns.", w.design.accent, None, "columns")
    wide = w.wide * (1.3 if w.kind == "house" else 1.8)
    part.add(kit.box(wide * 1.08, high * .07, porch * 1.15, 4), "stone", at(0, w.low + high * .035, front + porch * .5)).add(kit.box(wide * 1.08, high * .1, porch * 1.15, 4), w.design.accent, at(0, w.low + high * 1.07, front + porch * .5))
    peak = np.array([(-wide * .56, 0), (wide * .56, 0), (0, high * .26)])
    part.add(kit.prism(peak, porch * 1.18, 3), w.skin, at(0, w.low + high * 1.12, front + porch * .5))
    for i in range(count):
        x = (i / max(count - 1, 1) - .5) * wide * .92 if count > 1 else 0
        r = min(high * .055, wide * .3 / max(count, 2))
        column = w.part(f"Column {i + 1}", "Entrance", "Carries the porch roof.", w.design.accent, at(x, w.low + high * .07, front + porch * .9) @ turn("x", -90), "columns")
        h = high * .95
        column.add(kit.lathe([(0, 0), (r * 1.4, 0), (r * 1.4, r * .4), (r * 1.15, r * .7), (r, r), (r * 1.02, h * .4), (r * .86, h - r * 1.2), (r * 1.05, h - r * .9), (r * 1.3, h - r * .4), (r * 1.3, h), (0, h)], 40), w.design.accent)
        column.joins = [part.name]
        column.add(kit.rod(r * .1, h - r * 2.6, 1, 8), w.design.accent, [spot for spot in kit.around(14, r * .93, h / 2)])


def roof(w: Whole, wish: dict) -> None:
    wide, deep = w.wide, w.high
    part = w.part(wish.get("name") or "Roof", "Roof", "Keeps rain out. It slopes, so water runs off.", w.design.accent, at(0, w.top, 0), "roof")
    if w.kind == "round tower" or (w.body.up and w.body.table[:, 4].max() < 3):
        r = w.body.size(1)[0] * 1.25
        part.add(kit.lathe([(0, 0), (r, 0), (r, r * .05), (r * .55, r * .75), (r * .2, r * 1.6), (0, r * 2)], 64), part.material, turn("x", -90))
        w.top += r * 2
        return
    top = w.body.size(1)
    wide, deep = top[0] * 1.12, top[1] * 1.14
    h = min(wide, deep) * .85
    part.add(kit.prism(np.array([(-top[0] * .985, 0), (top[0] * .985, 0), (0, h * .96)]), top[1] * 1.96, 2), w.skin)
    slope = math.degrees(math.atan2(h, top[0]))
    run = math.hypot(h, top[0]) * 1.14
    tile = kit.box(run / 12 * 1.25, 9, deep * 2 / 16 * .96, 2)
    for side in (1, -1):
        frame = at(0, h + 8, 0) @ (turn("y", 180) if side < 0 else np.eye(4)) @ turn("z", -slope)
        part.add(kit.box(run, 10, deep * 2, 2), "wood", frame @ at(run / 2, 0, 0))
        part.add(tile, part.material, [frame @ at((i + .5) * run / 12, 12 + 3, (j - 7.5) * deep * 2 / 16) @ turn("z", 4) for i in range(12) for j in range(16)])
    part.add(kit.rod(14, deep * 2.02, 3, 20), part.material, at(0, h + 20, 0))
    w.given["roof_high"] = h


def stairs(w: Whole, wish: dict) -> None:
    front = w.body.points(90, .02)[2] + (w.high * .5 if w.design.feature("columns") else 0)
    part = w.part(wish.get("name") or "Steps", "Entrance", "Lead up to the door.", "stone", None, "stairs")
    count, high = wish.get("count") or 5, w.body.length * .02
    for i in range(count):
        part.add(kit.box(w.wide * (.7 + .1 * i), high, w.high * .1 * (i + 1) * 2, 2), "stone", at(0, w.low - high * (i + .5), front))
    w.low -= high * count


def balcony(w: Whole, wish: dict) -> None:
    for index in range(wish.get("count") or 1):
        v = .52 + index * .14
        front = w.body.points(90, v)
        wide, deep = w.wide * .8, w.high * .3
        part = w.part(w.named(wish, "Balcony", index, wish.get("count") or 1), "Balcony", "A small platform outside, with a railing.", w.metal, at(0, front[1], front[2]), "balcony")
        part.add(kit.box(wide, 14, deep, 3), "stone", at(0, 0, deep / 2 - 4))
        rail = [(-wide * .48, 60, 0), (-wide * .48, 60, deep * .92), (wide * .48, 60, deep * .92), (wide * .48, 60, 0)]
        part.add(kit.pipe(rail, 5, 10), w.trim)
        for x in np.linspace(-.48, .48, 14):
            part.add(kit.rod(2.4, 58, .6, 8), w.trim, at(x * wide, 32, deep * .92) @ turn("x", 90))


def boom(w: Whole, wish: dict) -> None:
    """A lifting arm on a turntable, with cylinders and a working tool."""
    tool = wish.get("tool", "bucket")
    unit = max(w.body.length if not w.body.up else w.wide * 2, w.wide * 2) * .5
    base = w.body.spot("top", .55 if w.kind == "truck" else .74) if not w.body.up else at(0, w.top, 0) @ turn("x", -90)
    place = at(*base[:3, 3])
    seat = w.part("Turntable", "Lifting arm", "A big bearing that turns the arm round.", "gunmetal", place, "boom")
    seat.add(kit.gear(unit * .23, 60, unit * .05, unit * .1), "steel", at(0, unit * .03, 0) @ turn("x", 90)).add(kit.rod(unit * .2, unit * .1, unit * .01, 56), "gunmetal", at(0, unit * .09, 0) @ turn("x", 90))
    for s in (1, -1):
        seat.add(kit.prism(np.array([(-.17, .1), (.17, .1), (.1, .34), (.02, .38), (-.06, .34)]) * unit, unit * .04, unit * .008), w.skin, R90 @ at(0, 0, s * unit * .1))
    seat.hinge((0, 1, 0), (0, 0, 0), -180, 180)
    frame = place @ turn("y", -90)  # x is now the front
    root, elbow, tip = np.array([0, .3]) * unit, np.array([.62, 1.02]) * unit, np.array([1.38, .5]) * unit
    first = w.part("Main arm", "Lifting arm", "Lifts the load.", w.skin, frame, "boom")
    second = w.part("Fore arm", "Lifting arm", "Pulls the tool in and pushes it out.", w.skin, frame, "boom")
    for part, a, b, big, small, wide in ((first, root, elbow, .085, .075, .15), (second, elbow, tip, .07, .05, .1)):
        line = b - a
        arm_link(part, at(*a, 0) @ turn("z", math.degrees(math.atan2(line[1], line[0]))), float(np.linalg.norm(line)), big * unit, small * unit, wide * unit, w.skin, w.glow, 3)
    first.joins = []
    first.join(seat).hinge((0, 0, 1), (*root, 0), -25, 30, seat)
    second.joins = []
    second.join(first).hinge((0, 0, 1), (*elbow, 0), -40, 45, first)
    ram = w.part("Arm cylinders", "Hydraulics", "Oil under pressure pushes the rods out and moves the arm.", w.metal, frame, "hydraulics")
    for s in (1, -1):
        cylinder_between(ram, (unit * .2, unit * .16, s * unit * .1), (*(root + (elbow - root) * .6), s * unit * .1), unit * .032, w.glow)
    a, b = root + (elbow - root) * .55 + np.array([-.09, .1]) * unit, elbow + (tip - elbow) * .12 + np.array([.05, .11]) * unit
    cylinder_between(ram, (*a, 0), (*b, 0), unit * .034, w.glow)
    for point, on in ((a, root + (elbow - root) * .55), (b, elbow + (tip - elbow) * .12)):
        ram.add(kit.pipe([(*on, 0), (*point, 0)], unit * .03, 10), "gunmetal")
    ram.joins = [first.name, second.name, seat.name]
    end = w.part({"bucket": "Bucket", "drill": "Drill", "hook": "Hook", "claw": "Claw", "laser": "Cutting head"}.get(tool, "Tool"), "Lifting arm", "The part that does the work.", "gunmetal", frame @ at(*tip, 0), "boom")
    r = unit * .06
    end.add(kit.rod(r * .8, unit * .16, r * .1, 32), "chrome")
    if tool == "bucket":
        outline = [(math.cos(a) * unit * .2 + unit * .02, math.sin(a) * unit * .2 - unit * .2) for a in np.linspace(math.radians(70), math.radians(255), 14)]
        inner = [(x * .9 + unit * .003, y * .9 - unit * .02) for x, y in outline][::-1]
        end.add(kit.prism(np.array(outline + inner), unit * .34, unit * .006), "gunmetal")
        for s in (1, -1):
            end.add(kit.prism(np.array(outline), unit * .014, unit * .003), w.skin, at(0, 0, s * unit * .17))
        x, y = outline[-1]
        end.add(kit.loft([(kit.rounded(unit * .04, unit * .025, 2), 0), (kit.rounded(unit * .02, unit * .006, 1), unit * .07)]), "steel", [facing((x, y + unit * .01, k * unit * .068), (1, -.25, 0), (0, 0, 1)) @ turn("z", 90) for k in (-2, -1, 0, 1, 2)])
        end.add(kit.box(unit * .1, unit * .12, unit * .09, 4), "gunmetal", at(unit * .03, -unit * .04, 0))
        end.hinge((0, 0, 1), (0, 0, 0), -60, 60, second)
    elif tool in ("drill", "laser"):
        down = turn("x", 90)
        motor(end, at(0, -unit * .02, 0) @ turn("x", -90) @ at(0, 0, -unit * .06), unit * .07, unit * .2, w.glow)
        if tool == "drill":
            end.add(kit.cone(unit * .05, unit * .012, unit * .42, 2), "steel", at(0, -unit * .28, 0) @ down)
            end.add(kit.pipe([(unit * (.066 - .05 * t) * math.cos(t * 34), -unit * (.09 + .4 * t), unit * (.066 - .05 * t) * math.sin(t * 34)) for t in np.linspace(0, 1, 120)], unit * .012, 8), "steel")
        else:
            end.add(kit.cone(unit * .06, unit * .02, unit * .16, 2), w.metal, at(0, -unit * .16, 0) @ down).add(kit.rod(unit * .006, unit * .3, 1, 12), w.glow, at(0, -unit * .36, 0) @ down)
        end.hinge((0, 0, 1), (0, 0, 0), -60, 60, second)
    elif tool == "hook":
        end.add(kit.pipe([(0, -r, 0), (0, -unit * .42, 0)], unit * .008, 8), "steel").add(kit.box(unit * .1, unit * .12, unit * .07, 3), "painted-metal#yellow", at(0, -unit * .46, 0))
        end.add(kit.pipe(kit.curve([(0, -unit * .5, 0), (0, -unit * .58, 0), (unit * .07, -unit * .66, 0), (0, -unit * .74, 0), (-unit * .08, -unit * .68, 0), (-unit * .07, -unit * .62, 0)], 8), unit * .016, 12), "steel")
        end.carried(second)
    else:
        limb_hand(end, unit * .5, w.metal, w.glow)
        end.pieces = [(piece, material, [turn("x", 90) @ place for place in places]) for piece, material, places in end.pieces]
        end.hinge((0, 1, 0), (0, 0, 0), -180, 180, second)
    end.joins = [second.name]


def rings(w: Whole, wish: dict) -> None:
    from forge import STYLES, ring
    count = min(wish.get("count") or 1, 8)
    inner = max(math.hypot(w.wide, w.high) if w.body.up else max(w.wide, w.high) * 1.15, w.wide * 1.1) * 1.05
    if w.body.up and w.kind != "saucer":
        inner = max(w.wide, w.high) * (1.12 if w.body.table[:, 4].max() < 4 else 1.45)
    for index in range(count):
        thick = inner * .08
        outer = inner + thick + index * thick * 1.7
        tilt = (8 + 9 * index) * (1 if index % 2 else -1)
        if count > 1 and (w.body.length > inner * 1.6):
            place = (at(0, (index / (count - 1) - .5) * w.body.length * .6, 0) if w.body.up else at(0, 0, (index / (count - 1) - .5) * w.body.length * .6)) @ (turn("x", 90) if w.body.up else np.eye(4))
            outer = inner + thick
        else:
            place = turn("z", tilt if w.body.up else 0) @ (turn("x", 90) if w.body.up else np.eye(4))
        part = w.part(w.named(wish, "Ring", index, count), "Rings", "Turns round the body.", wish.get("material") or w.metal, place, "rings")
        ring(part, outer, thick, inner * .16, STYLES[index % 6], part.material, w.trim, w.glow)
        rollers = w.part(f"{part.name} rollers", "Rings", "Carry the ring and let it turn.", "gunmetal", place, "rings")
        for i in range(4):  # arms from the body to rollers inside the ring
            a = 45 + 90 * i
            rollers.add(kit.rod(thick * .3, outer - thick * 1.3 - inner * .5, 1, 16), w.trim, turn("z", a) @ at((outer - thick * 1.3 + inner * .5) / 2, 0, 0) @ R90)
            rollers.add(kit.rod(thick * .4, inner * .15, thick * .05, 24), "chrome", turn("z", a) @ at(outer - thick * 1.38, 0, 0)).add(kit.box(thick * .7, thick * .5, inner * .19, thick * .06), "gunmetal", turn("z", a) @ at(outer - thick * 1.95, 0, 0))
        part.joins = [rollers.name]
        part.spin((0, 0, 1), .12 * (1 if index % 2 else -1) * (1 + index * .3))


def gears(w: Whole, wish: dict) -> None:
    """Three gears in a row on a plate. Their teeth fit, so one turns the next."""
    count = min(max(wish.get("count") or 3, 2), 6)
    place = w.body.spot("right", .5) if not w.body.up else w.body.spot("front" if not w.design.feature("screen") else "right", .4)
    size = min(w.high if not w.body.up else w.wide, (w.body.length * .3 if w.body.up else w.body.length * .16)) * .42
    teeth = [30, 18, 24, 16, 28, 20][:count]
    module = size * 2 / 30
    x, spin, angle, spots = 0.0, .2, 0.0, []
    for i, n in enumerate(teeth):
        r = module * n / 2
        if i:
            x += spots[-1][1] + r
            spin *= -teeth[i - 1] / n
            angle = 180 / n + 180 + (angle * -teeth[i - 1] / n)
        spots.append((x, r, n, spin, angle))
    shift = (x + spots[-1][1] - spots[0][1]) / 2
    plate = w.part("Gear plate", "Gears", "Holds the gear shafts at the right distance.", "gunmetal", place, "gears")
    whole = x + spots[0][1] + spots[-1][1]
    plate.add(kit.prism(kit.rounded(whole * 1.06, size * 2.3, size * .3), size * .5, size * .05), "gunmetal", at(0, 0, 0))
    bolts(plate, [at(sx * whole * .48, sy * size, size * .25) for sx in (1, -1) for sy in (1, -1)], size * .07)
    before = None
    for i, (x, r, n, spin, angle) in enumerate(spots):
        wheel = w.part(f"Gear {i + 1}", "Gears", "Its teeth push the next gear the other way.", "brass" if i % 2 == 0 else "steel", place @ at(x - shift, 0, size * .42), "gears")
        wheel.add(kit.gear(r, n, size * .2, r * .2, 5 if n > 20 else 0), wheel.material, turn("z", angle)).add(kit.rod(r * .2, size * .5, r * .03, 24), "chrome")
        wheel.joins = [plate.name]
        wheel.spin((0, 0, 1), spin, **({"gear": before.name} if before else {}))
        if before:
            wheel.join(before)
        before = wheel


def core(w: Whole, wish: dict) -> None:
    if w.kind in ("torso", "box", "cylinder", "tank", "house", "cone", "ball") or w.body.up:
        place, r = w.body.spot("front", .72 if w.kind == "torso" else .55) @ at(0, 0, 12), min(w.wide, w.high) * (.36 if w.kind == "torso" else .42)
    else:
        place, r = w.body.spot("top", .3), w.wide * .4
    part = w.part(wish.get("name") or "Energy core", "Core", "Glows while it gives power.", w.glow, place, "core")
    part.add(kit.lathe([(r * .7, -r * .35), (r * 1.1, -r * .35), (r * 1.1, r * .12), (r * 1.0, r * .2), (r * .82, r * .2), (r * .76, r * .05), (r * .7, 0)], 72), w.trim)
    bolts(part, kit.around(10, r * .92, r * .2), r * .05)
    if wish.get("shape") == "crystal":
        part.add(kit.crystal(r * .3, r * 1.3, 6), "crystal-" + w.glow[5:], turn("x", 90)).add(kit.crystal(r * .15, r * 1.0, 6), w.glow, turn("x", 90))
    else:
        part.add(kit.lathe([(0, -r * .1), (r * .72, -r * .1), (r * .72, 0), (r * .4, r * .12), (0, r * .16)], 64), w.glow)
    part.add(kit.box(r * .5, r * .07, r * .06, 1), "gunmetal", [turn("z", 60 * i) @ at(r * .5, 0, r * .12) for i in range(6)])
    part.moves = {"kind": "pulse", "speed": .4}


def base(w: Whole, wish: dict) -> None:
    r = max(w.body.size(.05)) * 1.25 if w.body.up else w.wide * 1.6
    deep = r if w.body.up else w.body.length * .34
    drop = r * .35 if w.body.up else w.wide * 1.1
    part = w.part(wish.get("name") or "Base", "Support", "Keeps the object steady.", "gunmetal", at(0, w.low - drop, 0) @ turn("x", -90), "base")
    part.add(kit.lathe([(0, 0), (r * 1.04, 0), (r * 1.06, r * .04), (r, r * .13), (r * .5, r * .19), (0, r * .19)], 96), "gunmetal").add(kit.torus(r * .8, r * .014, 96, 8), w.glow, at(0, 0, r * .165))
    part.add(kit.rod(r * .28, drop + r * .1, r * .02, 48), w.trim, at(0, 0, drop / 2 + r * .05))
    bolts(part, kit.around(10, r * .42, r * .195), r * .025)


def speaker(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    for index in range(count):
        v = .72 - .4 * index / max(count - 1, 1) if count > 1 else .5
        place = w.body.spot("front", v) if w.body.up else w.body.spot("front") @ at((index - (count - 1) / 2) * w.wide * .9, 0, 0)
        r = min(w.wide * .62, w.body.length * .36 / count if w.body.up else w.wide * .4) * (1 if index else .8)
        part = w.part(w.named(wish, "Speaker", index, count), "Sound", "Its cone moves in and out and pushes the air, which makes sound.", "rubber", place @ at(0, 0, 8), "speaker")
        part.add(kit.lathe([(r * .86, -r * .1), (r * 1.08, -r * .1), (r * 1.08, r * .04), (r * 1.0, r * .08), (r * .9, r * .06), (r * .86, 0)], 72), w.trim).add(kit.torus(r * .8, r * .08, 72, 12), "rubber", at(0, 0, r * .01))
        part.add(kit.lathe([(0, -r * .3), (r * .22, -r * .28), (r * .76, 0), (r * .76, r * .02), (r * .22, -r * .22), (0, -r * .24)], 72), "carbon").add(kit.ball(r * .22, 32), "black-chrome", at(0, 0, -r * .22))
        bolts(part, kit.around(8, r * 1.0, r * .06), r * .035)


def fan(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 1
    for index in range(count):
        place = w.body.spot("front", .5) @ at((index - (count - 1) / 2) * w.wide * 1.1, 0, 0) if w.body.up else w.body.spot("top", .5 - .22 * (index - (count - 1) / 2))
        r = min(w.wide, w.high if not w.body.up else 1e9, w.body.length * .45) * (.75 if count == 1 else .48)
        house = w.part(w.named(wish, "Fan housing", index, count), "Cooling", "Guides the air.", "black-chrome", place, "fan")
        house.add(kit.lathe([(r * .98, -r * .1), (r * 1.12, -r * .1), (r * 1.12, r * .32), (r * 1.04, r * .38), (r * .98, r * .34)], 80), "black-chrome")
        house.add(kit.torus(r * .35, r * .014, 72, 8), w.trim, at(0, 0, r * .36)).add(kit.torus(r * .7, r * .014, 72, 8), w.trim, at(0, 0, r * .36)).add(kit.box(r, r * .025, r * .02, 1), w.trim, [turn("z", 45 * i) @ at(r * .5, 0, r * .36) for i in range(8)])
        blades = w.part(w.named(wish, "Fan", index, count), "Cooling", "Moves air to keep things cool.", w.metal, place @ at(0, 0, r * .14), "fan")
        blades.add(kit.rod(r * .22, r * .18, r * .03, 40), "gunmetal")
        _blades(blades, 7, r * .95, r * .18, r * .42, w.metal, 24)
        blades.joins = [house.name]
        blades.spin((0, 0, 1), 1.1)


def masts(w: Whole, wish: dict) -> None:
    count = wish.get("count") or 2
    long = w.body.length if not w.body.up else w.wide * 2
    for index in range(count):
        v = .5 if count == 1 else .76 - .5 * index / (count - 1)
        foot = w.body.points(90, v) if not w.body.up else np.array([0, w.top, 0])
        high = long * (.72 if index == (count - 1) // 2 else .6)
        mast = w.part(w.named(wish, "Mast", index, count), "Sails", "Holds the sails up.", "wood", at(*foot), "masts")
        mast.add(kit.cone(long * .013, long * .006, high, 1, 20), "wood", at(0, high / 2, 0) @ turn("x", -90))
        sail = w.part(w.named(wish, "Sail", index, count) if count == 1 else f"Sail {index + 1}", "Sails", "Catches the wind, which pulls the ship along.", "sail", mast.pose, "masts")
        for k, (y0, y1, half) in enumerate(((.12, .5, .17), (.53, .78, .13), (.8, .95, .09))):
            half, y0, y1 = half * long, y0 * high, y1 * high
            mast.add(kit.rod(long * .006, half * 2.1, 1, 14), "wood", at(0, y1, long * .012) @ R90)
            rows, thick = 12, long * .003
            s, t = np.meshgrid(np.linspace(-1, 1, 14), np.linspace(0, 1, rows), indexing="ij")
            belly = long * .05 * (1 - s**2) * np.sin(math.pi * (t * .85 + .08)) + long * .015
            front = np.stack([s * half * (1 - .06 * t), y0 + (y1 - y0) * t, belly], -1).reshape(-1, 3)
            grid = [(i * rows + j, (i + 1) * rows + j, (i + 1) * rows + j + 1, i * rows + j + 1) for i in range(13) for j in range(rows - 1)]
            n = len(front)
            faces = [f for a, b, c, d in grid for f in ((a, b, c), (a, c, d), (n + a, n + c, n + b), (n + a, n + d, n + c))]
            rim = [i * rows for i in range(14)] + [13 * rows + j for j in range(1, rows)] + [i * rows + rows - 1 for i in range(12, -1, -1)] + list(range(rows - 2, 0, -1))
            faces += [f for a, b in zip(rim, rim[1:] + rim[:1]) for f in ((a, n + a, n + b), (a, n + b, b))]
            sail.add(kit.Piece(np.concatenate([front, front - [0, 0, thick]]), faces), "sail")
        for side in (1, -1):  # ropes to the deck edge
            edge = w.body.points(35 if side > 0 else 145, v - .04) if not w.body.up else np.array([side * w.wide * .8, w.top, 0])
            mast.add(kit.pipe([(0, high * .93, 0), tuple(edge - foot)], long * .0015, 6), "rubber")
        sail.joins = [mast.name]


def deckhouse(w: Whole, wish: dict) -> None:
    """The bridge of a ship: floors that get smaller, with windows all round."""
    long = w.body.length
    level = w.body.points(90, .3)
    part = w.part(wish.get("name") or "Bridge", "Bridge", "The crew steers from here.", "white-paint", at(0, level[1] - long * .006, level[2]), "deckhouse")
    glass = w.part("Bridge windows", "Bridge", "The crew sees all round.", "tint", part.pose, "deckhouse")
    y = 0
    for k, (wide, deep, high) in enumerate(((.17, .26, .045), (.14, .19, .042), (.115, .11, .04))):
        block = Body(high * long, [(0, wide * long / 2, deep * long / 2, 0, 8), (1, wide * long / 2 * .97, deep * long / 2 * .97, 0, 8)], True, True)
        place = at(0, y + high * long / 2, -k * long * .012)
        part.add(block.shell(0), "white-paint", place).add(_belt(block, .97, .03, 0, long * .006), w.metal, place)
        for u in range(0, 360, 15):
            glass.add(block.patch(u + 2, u + 13, .42, .8, 0, 2.5, 0), "tint", place)
        y += high * long
    w.places["bridge"] = y


def railing(w: Whole, wish: dict) -> None:
    part = w.part(wish.get("name") or "Railing", "Safety", "Stops people from falling.", w.trim, None, "railing")
    high = max(w.body.length if not w.body.up else 0, w.wide * 2) * .03
    if w.body.up:
        path = np.array([w.body.points(u, .985) * [.94, 1, .94] for u in np.arange(0, 360, 6)])
    else:
        side = [w.body.points(52, v) for v in np.linspace(.03, .97, 26)]
        path = np.array(side + [point * [-1, 1, 1] for point in side[::-1]])
    path[:, 1] = path[:, 1] if not w.body.up else w.body.length / 2
    for h in (.5, 1):
        part.add(kit.pipe(path + [0, high * h, 0], high * .045, 8, True), w.trim)
    part.add(kit.rod(high * .05, high * 1.1, .5, 8), w.trim, [at(*(point + [0, high * .5, 0])) @ turn("x", 90) for point in path[::2]])


def hydraulics(w: Whole, wish: dict) -> None:
    if any(part.system == "Hydraulics" for part in w.design.parts):
        return
    count = wish.get("count") or 2
    for index in range(count):
        side = 1 if index % 2 == 0 else -1
        u = (18 if side > 0 else 162) if not w.body.up else (0 if side > 0 else 180)
        v0, v1 = (.28, .62) if not w.body.up else (.2, .7)
        r = min(w.wide, w.high) * .075
        part = w.part(w.named(wish, "Hydraulic cylinder", index, count, _side(side)), "Hydraulics", "Oil under pressure pushes the polished rod out.", w.metal, None, "hydraulics")
        shift = (index // 2) * 14 * side
        ends = [w.body.points(u + shift, v) + w.body.normals(u + shift, v) * r * 2.4 for v in (v0, v1)]
        cylinder_between(part, ends[0], ends[1], r, w.glow, w.body.normals(u, .5))
        for v, end in zip((v0, v1), ends):
            normal = w.body.normals(u + shift, v)
            part.add(kit.box(r * 1.6, r * 2.6, r * 2.6, r * .2), "gunmetal", facing(end - normal * r * 1.5, normal))


def backrest(w: Whole, wish: dict) -> None:
    high, z = w.wide * 1.35, -w.high * .92
    part = w.part(wish.get("name") or "Backrest", "Seat", "Supports the back.", w.skin, at(0, w.top - 8, z) @ turn("x", -8), "backrest")
    for x in (-.88, .88):
        part.add(kit.box(w.wide * .11, high, w.wide * .1, 8), w.skin, at(x * w.wide, high / 2, 0))
    part.add(kit.box(w.wide * 1.7, high * .16, w.wide * .08, 8), w.skin, at(0, high * .93, 0), at(0, high * .25, 0))
    part.add(kit.box(w.wide * .1, high * .56, w.wide * .045, 5), w.skin, [at(x * w.wide, high * .58, 0) for x in (-.6, -.3, 0, .3, .6)])


def cushion(w: Whole, wish: dict) -> None:
    part = w.part(wish.get("name") or "Cushion", "Seat", "Soft, so sitting is comfortable.", "leather", at(0, w.top, 0), "cushion")
    size = w.wide * .12
    part.add(kit.loft([(kit.rounded(w.wide * a, w.high * b, w.high * .3, 8), h * size) for a, b, h in ((1.7, 1.62, -.1), (1.78, 1.72, .3), (1.78, 1.72, .65), (1.6, 1.54, .95), (1.2, 1.1, 1.08))], 50), "leather", turn("x", -90))


FEATURES = {
    "wheels": wheels, "tracks": tracks, "legs": legs, "arms": arms, "head": head, "wings": wings, "tail": tail, "rotors": rotors, "propeller": propeller, "thrusters": thrusters, "jets": jets,
    "cockpit": cockpit, "windows": windows, "doors": doors, "lights": lights, "vents": vents, "antenna": antenna, "dish": dish, "solar": solar, "pipes": pipes, "tanks": tanks, "chimney": chimney,
    "screen": screen, "controls": controls, "camera": camera, "handle": handle, "dome": dome, "spire": spire, "columns": columns, "roof": roof, "stairs": stairs, "balcony": balcony, "boom": boom,
    "rings": rings, "gears": gears, "core": core, "base": base, "speaker": speaker, "fan": fan, "masts": masts, "deckhouse": deckhouse, "railing": railing, "hydraulics": hydraulics,
    "backrest": backrest, "cushion": cushion, "crate": crate, "winch": winch,
}
LATER = ["antenna", "chimney", "hydraulics", "spire"]  # these need to know what else is there


def on_a_body(design) -> None:
    w = Whole(design)
    _hull(w)
    wishes = sorted(design.given.get("features", []), key=lambda wish: LATER.index(wish["what"]) + 1 if wish["what"] in LATER else 0)
    for wish in wishes:
        if wish["what"] in FEATURES:
            FEATURES[wish["what"]](w, wish)


def on_a_frame(design, frame: Part, radius: float, wishes: list[dict]) -> None:
    """Puts features on the outside of a round open frame."""
    design.given["body"] = "ball"
    w = Whole(design)
    size = radius / w.wide
    w.body.length *= size
    w.body.table[:, 1:4] *= size
    w.wide = w.high = w.top = radius
    w.low, w.main = -radius, frame
    for wish in sorted(wishes, key=lambda wish: LATER.index(wish["what"]) + 1 if wish["what"] in LATER else 0):
        FEATURES[wish["what"]](w, {key: value for key, value in wish.items() if key != "still"})  # posts would stand under the pole
