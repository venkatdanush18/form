"""The small things that make a drawn part look made: rounded edges and rims, grooves, screws, air slots and open pipe ends.

What a part gets follows from its name, material and shape, never from the object. Every detail is tried on its own and
kept only when the part is still one sound solid of about the same size, so a detail can never spoil a part.
"""

from __future__ import annotations

import math
import re

import numpy as np
from build123d import Axis, Box, Compound, Cylinder, Plane, Pos, Rot, chamfer, fillet

TURNED_BY_HAND = re.compile(r"\b(?:knobs?|dials?|thumb ?wheels?|tuners?|turning handle|focus (?:wheel|ring)|(?:screw|bottle|filler|end|battery|tail) ?caps?)\b", re.I)
HELD = re.compile(r"\b(?:grips?|hand ?grips?|handle(?: sleeve| cover| grip)?|sleeve)\b", re.I)
PLATE = re.compile(r"\b(?:plates?|covers?|brackets?|panels?|hinges?|housing|mount(?:ing)?|faceplate|control box|junction box|base ?plate)\b", re.I)
AIRY = re.compile(r"\b(?:vents?|motor (?:housing|base|body|cover|case)|(?:engine|fan|heater|speaker|amplifier|battery|computer|power) ?(?:housing|cover|case|box|unit)|radiator cover|back panel)\b", re.I)
OPEN_PIPE = re.compile(r"\b(?:spouts?|nozzles?|pipes?|exhausts?|hoses?|tap|faucet|outlets?|inlets?|chimney|barrel|muzzle|straw)\b", re.I)
HARD = {"steel", "dark-metal", "aluminium", "brass", "copper", "plastic", "painted-metal", "white-paint", "titanium", "chrome", "black-chrome", "gunmetal", "anodized", "composite", "carbon-fiber"}
TURN = {"x": Rot(0, 90, 0), "y": Rot(-90, 0, 0), "z": Rot(0, 0, 0)}


def bent_ends(points: list[tuple]) -> list[tuple]:
    """Soften the corners of a line that is turned into a round part."""
    line, out = [np.array(point, float) for point in points], []
    for index, here in enumerate(line):
        if index in (0, len(line) - 1):
            out.append(tuple(here))
            continue
        before, after = line[index - 1] - here, line[index + 1] - here
        a, b = np.linalg.norm(before), np.linalg.norm(after)
        if min(a, b) < 1e-9 or float(np.dot(before, after)) / (a * b) < -0.92:  # nearly straight on
            out.append(tuple(here))
            continue
        cut = min(a * 0.4, b * 0.4, 0.035 * max(np.ptp(np.array(points), axis=0)))
        start, end = here + before / a * cut, here + after / b * cut
        out += [tuple((1 - t) ** 2 * start + 2 * t * (1 - t) * here + t * t * end) for t in (0, 0.25, 0.5, 0.75, 1)]
    return out


def _flat(face) -> bool:
    """Resizing turns a plane into a free surface that happens to be flat, so its type does not tell."""
    middle = face.normal_at(0.5, 0.5)
    return all(middle.dot(face.normal_at(u, v)) > 0.9999 for u, v in ((0.1, 0.1), (0.9, 0.2), (0.2, 0.9)))


def _soft(shape, part: dict):
    """No real edge is perfectly sharp. A rounded one catches a line of light."""
    size, drawing = sorted(part["size"]), part.get("drawing") or {}
    make = drawing.get("make")
    if make == "flat":
        across = drawing.get("across", int(np.argmin(part["size"])))
        axis = (Axis.X, Axis.Y, Axis.Z)[across]
        faces = shape.faces().filter_by(axis)
        edges = [edge for face in faces for edge in face.edges()]
        small = min(part["size"][across] * 0.2, size[1] * 0.05)
        return chamfer(edges, small) if len(edges) <= 90 else shape
    if make == "lofted" and not drawing.get("strokes"):
        ends = shape.faces().sort_by({"x": Axis.X, "y": Axis.Y, "z": Axis.Z}[part["axis"]])
        ends = [face for face in (ends[0], ends[-1]) if _flat(face)]
        return fillet([edge for face in ends for edge in face.edges()], size[0] * 0.035)
    if part["shape"] in {"panel", "frame", "beam", "bolt"} and not drawing:
        return chamfer(shape.edges(), size[0] * 0.07)
    if make == "turned" and drawing.get("open", "closed") != "closed":
        ends = shape.edges().group_by({"x": Axis.X, "y": Axis.Y, "z": Axis.Z}[part["axis"]])
        return fillet([*ends[-1], *ends[0]], size[0] * 0.012)
    return shape


def _fluted(shape, part: dict):
    """Fine grooves round something that fingers turn."""
    along = part["size"]["xyz".index(part["axis"])]
    r = min(value for index, value in enumerate(part["size"]) if index != "xyz".index(part["axis"])) / 2
    count, groove = 28, r * 0.055
    cuts = [TURN[part["axis"]] * Rot(0, 0, 360 / count * index) * Pos(r * 1.012, 0, 0) * Cylinder(groove, along * 1.1) for index in range(count)]
    return shape - cuts


def _sliced(shape, part: dict, axis: int, places: list[float], wide: float, deep: float, shrunk, keep=None):
    """Grooves of an even depth that follow the surface, whatever its shape."""
    skin = shape - shrunk(shape, 1 - 2 * deep)
    slabs = []
    for place in places:
        size, middle = [value * 1.2 for value in part["size"]], [0.0, 0.0, 0.0]
        size[axis], middle[axis] = wide, place
        if keep:
            for index, (at, room) in keep.items():
                size[index], middle[index] = room, at
        slabs.append(Pos(*middle) * Box(*size))
    return shape - [skin & slab for slab in slabs]


def _ribbed(shape, part: dict, shrunk):
    """Rings on a soft grip, so it does not slip."""
    axis = int(np.argmax(part["size"]))
    length = part["size"][axis]
    return _sliced(shape, part, axis, [length * (index / 8 - 0.5) * 0.72 for index in range(9)], length * 0.014, 0.03, shrunk)


def _slotted(shape, part: dict, shrunk):
    """A row of air slots low on each side of a case that gets warm."""
    wide = 0 if part["size"][0] <= part["size"][2] else 2
    room, tall = part["size"][2 - wide], part["size"][1]
    return _sliced(shape, part, 1, [-tall * 0.3 + tall * 0.05 * index for index in range(6)], tall * 0.018, 0.035, shrunk, {2 - wide: (0.0, room * 0.5)})


def _screwed(shape, part: dict):
    """A screw near each corner of a plate, with a cross in its head."""
    size = part["size"]
    axis = int(np.argmin(size))
    others = [index for index in range(3) if index != axis]
    r = min(min(size[index] for index in others) * 0.055, max(size) * 0.022)
    face, high = 1 if axis != 1 or part["positions"][0][1] >= 0 else -1, r * 0.5
    turn = {0: Rot(0, 90 * face, 0), 1: Rot(-90 * face, 0, 0), 2: Rot(0, 0 if face > 0 else 180, 0)}[axis]
    head = Cylinder(r, high)
    head = fillet(head.edges().group_by(Axis.Z)[-1], high * 0.6) - Pos(0, 0, high * 0.4) * Box(r * 1.3, r * 0.26, high) - Pos(0, 0, high * 0.4) * Box(r * 0.26, r * 1.3, high)
    for number, (a, b) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1))):
        at = [0.0, 0.0, 0.0]
        at[axis] = face * (size[axis] / 2 + high * 0.4)
        at[others[0]], at[others[1]] = a * (size[others[0]] / 2 - 2.6 * r), b * (size[others[1]] / 2 - 2.6 * r)
        shape = shape + Pos(*at) * turn * Rot(0, 0, 25 + 40 * number) * head
    return shape


def _opened(shape, part: dict):
    """A pipe is open at its ends."""
    flats = sorted((face for face in shape.faces() if _flat(face)), key=lambda face: -face.area)[:2]
    for face in flats:
        r = math.sqrt(face.area / math.pi)
        inwards = Plane(origin=face.center(), z_dir=-face.normal_at())
        shape = shape - inwards * Cylinder(r * 0.78, r * 2.8)
    return shape


def detailed(shape, part: dict, shrunk) -> object:
    name, material, drawing = part["name"], part["material"], part.get("drawing") or {}
    make = drawing.get("make")
    turned = make == "turned" or part["shape"] == "cylinder" and not drawing
    count = part.get("count") or len(part["positions"])
    several = count > 24 or bool(drawing.get("strokes"))
    steps = [_soft]
    if turned and material in HARD | {"rubber"} and TURNED_BY_HAND.search(name) and count <= 8:
        steps.append(_fluted)
    if material in {"rubber", "plastic"} and HELD.search(name) and make in {"turned", "lofted"} | ({None} if part["shape"] == "cylinder" else set()) and not several:
        steps.append(lambda item, about: _ribbed(item, about, shrunk))
    if AIRY.search(name) and material in HARD and not several:
        steps.append(lambda item, about: _slotted(item, about, shrunk))
    if part["shape"] in {"box", "panel"} and not drawing and PLATE.search(name) and material in HARD and count <= 8 and not part.get("cuts"):
        steps.append(_screwed)
    if make == "bent" and OPEN_PIPE.search(name) and not several:
        steps.append(_opened)
    for step in steps:
        try:
            made = step(shape, part)
            if isinstance(made, (list, tuple)):
                made = Compound(children=list(made))
            if made.volume and (0.5 if step is _opened else 0.8) * shape.volume < made.volume < 1.1 * shape.volume and all(solid.is_valid for solid in made.solids()):
                shape = made
        except Exception:
            pass  # only a detail
    return shape
