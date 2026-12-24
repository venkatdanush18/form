#!/usr/bin/env python3
"""Build a laid-out FORM assembly as separate CAD solids (build123d / OpenCascade).

Input: a JSON recipe made by backend/assembly. It holds only names, numbers and known shape
words; no model-written code is executed. Output: model.glb (metres, named, textured parts),
model.step (millimetres, named solids) and report.json (measured sizes and checks).
"""

from __future__ import annotations

import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
import trimesh
from build123d import (
    Align, Axis, Box, BuildLine, BuildPart, BuildSketch, Circle, Color, Compound, Cone, Cylinder, Helix, Location, Locations, Plane, PolarLocations, Polygon,
    Pos, Rectangle, RectangleRounded, RegularPolygon, Rot, Solid, Sphere, Spline, Torus, chamfer, export_step, extrude, fillet, loft, revolve, scale, sweep,
)
from OCP.BRepTools import BRepTools
from PIL import Image
from scipy.interpolate import PchipInterpolator
from trimesh.visual.material import PBRMaterial

from cad_details import bent_ends, detailed

SCANNED = {"rubber", "wood", "concrete", "stone", "fabric", "leather"}  # the rest are too even for a photo, so src/look/surface.js draws them
FALLBACK = {  # base colour, metallic, roughness, texture tile in metres
    "steel": ((190, 196, 200), 1.0, 0.24, 0.25), "dark-metal": ((74, 78, 84), 1.0, 0.4, 0.25), "aluminium": ((214, 217, 220), 1.0, 0.34, 0.25),
    "copper": ((214, 122, 78), 1.0, 0.24, 0.25), "brass": ((222, 180, 96), 1.0, 0.22, 0.25), "painted-metal": ((168, 48, 40), 0.1, 0.38, 0.5), "white-paint": ((232, 235, 236), 0.0, 0.42, 0.5),
    "plastic": ((62, 72, 80), 0.0, 0.42, 0.15), "rubber": ((26, 27, 29), 0.0, 0.85, 0.15), "glass": ((170, 210, 220), 0.0, 0.08, 1.0),
    "wood": ((150, 104, 66), 0.0, 0.65, 0.6), "concrete": ((150, 150, 146), 0.0, 0.9, 1.5), "stone": ((130, 124, 116), 0.0, 0.9, 1.5),
    "fabric": ((92, 100, 112), 0.0, 0.95, 0.2), "leather": ((104, 68, 46), 0.0, 0.7, 0.3), "ceramic": ((236, 236, 230), 0.0, 0.16, 0.4),
    "titanium": ((146, 139, 130), 1.0, 0.42, 0.25), "chrome": ((232, 234, 238), 1.0, 0.07, 0.25), "black-chrome": ((44, 46, 51), 1.0, 0.1, 0.25),
    "gunmetal": ((98, 104, 113), 1.0, 0.34, 0.25), "anodized": ((52, 104, 176), 1.0, 0.36, 0.25), "carbon-fiber": ((26, 27, 30), 0.0, 0.32, 0.1),
    "composite": ((206, 209, 211), 0.0, 0.5, 0.2), "marble": ((232, 230, 225), 0.0, 0.2, 0.5), "frosted-glass": ((208, 226, 232), 0.0, 0.62, 1.0),
    "crystal": ((128, 194, 255), 0.0, 0.07, 0.3), "energy": ((58, 158, 255), 0.0, 0.5, 0.3),
    "water": ((54, 128, 176), 0.0, 0.08, 1.0), "organic": ((112, 140, 92), 0.0, 0.8, 0.3),
}
ROUND = {"sphere", "dome", "torus", "gear", "blades", "cage", "coil", "windings", "wheel", "tire", "bolt", "cone", "tube", "cylinder", "shaft", "finned"}
ROUND |= {"stator", "coils", "rotorcore", "rotorcage", "bearing", "piston", "flywheel", "pulley", "planetary", "brakedisc", "stages", "impeller", "casing", "crankshaft", "camshaft", "cell", "sleeve"}
PADDED = {"sphere", "dome", "torus", "blades"}
TAPERED = {"cone", "sphere", "dome"}  # a straight bore would break through their walls


def turned(profile: list[tuple[float, float]]):
    """A solid of revolution around Z. The profile lists (radius, height) in order around its edge."""
    return revolve(Plane.XZ * Polygon(*profile, align=None), Axis.Z, 360)


def around(count: int, solid, start: float = 0) -> list:
    return [Rot(0, 0, start + 360 / count * index) * solid for index in range(count)]


def toothed(r: float, teeth: int, length: float, bore: float):
    """A spur gear with curved tooth sides, cut out of one outline so it stays quick to draw."""
    root, points = r * (1 - 4.5 / (teeth + 2)), []
    pitch = 2 * math.pi / teeth
    for index in range(teeth):
        middle = index * pitch
        for radius, half in ((root, 0.30), (root + (r - root) * 0.35, 0.265), (root + (r - root) * 0.7, 0.20), (r, 0.115)):
            points.append((radius, middle - half * pitch))
        for radius, half in ((r, 0.115), (root + (r - root) * 0.7, 0.20), (root + (r - root) * 0.35, 0.265), (root, 0.30)):
            points.append((radius, middle + half * pitch))
    outline = Polygon(*[(radius * math.cos(angle), radius * math.sin(angle)) for radius, angle in points], align=None)
    return Pos(0, 0, -length / 2) * extrude(outline - Circle(bore), length)


def sheets(section, length: float, count: int) -> list:
    """A stack of steel sheets, drawn as thicker plates with fine gaps."""
    step = length / count
    plate = extrude(section, step * 0.9)
    return [Pos(0, 0, -length / 2 + step * (index + 0.05)) * plate for index in range(count)]


def machine_shape(part: dict, r: float, l: float):
    """The detailed machine parts that backend/assembly/machine_kit.py asks for. None for any other shape."""
    shape, detail, bore = part["shape"], int(part.get("detail") or 0), float(part.get("bore") or 0) * r
    if shape == "stator":
        slots, inner = max(6, min(detail or 12, 24)), r * 0.54
        pitch = 2 * math.pi / slots
        section = Circle(r) - Circle(inner)
        for index in range(slots):
            slot = Polygon(*[(radius * math.cos(angle), radius * math.sin(angle)) for radius, angle in (
                (inner * 0.9, -0.08 * pitch), (inner * 1.06, -0.08 * pitch), (inner * 1.10, -0.27 * pitch), (r * 0.87, -0.27 * pitch), (r * 0.87, 0.27 * pitch), (inner * 1.10, 0.27 * pitch), (inner * 1.06, 0.08 * pitch), (inner * 0.9, 0.08 * pitch))], align=None)
            section -= Rot(0, 0, 360 / slots * (index + 0.5)) * slot
        return sheets(section, l, 14)
    if shape == "coils":  # drawn inside a circle of radius r, which is the bottom of the core's slots
        slots, inner = max(6, min(detail or 12, 24)), r * 0.70
        pitch, layers = 2 * math.pi / slots, 3
        deep = (r - inner) / layers
        solids = []
        for layer in range(layers):
            radius = inner + deep * (layer + 0.5)
            wide, thick = radius * pitch * 0.98, radius * pitch * 0.20
            long = l - (layers - 1 - layer) * l * 0.012
            loop = RectangleRounded(long, wide, wide * 0.36) - RectangleRounded(long - 2 * thick, wide - 2 * thick, max(wide - 2 * thick, 1e-3) * 0.3)
            # The loop is flat on the tooth: its length runs along the axis and its thickness outwards.
            plane = Plane(origin=(radius - deep * 0.43, 0, 0), x_dir=(0, 0, 1), z_dir=(1, 0, 0))
            solids += around(slots, extrude(plane * loop, deep * 0.86))
        return solids
    if shape in {"rotorcore", "rotorcage"}:
        bars, hole = max(12, min(detail or 20, 32)), bore or r * 0.3
        bar, middle = min(r * 0.075, 0.8 * r / bars * 2), r * 0.90
        if shape == "rotorcore":
            section = Circle(r) - Circle(hole)
            for index in range(bars):
                turn = Rot(0, 0, 360 / bars * index)
                section -= turn * Pos(middle, 0) * RegularPolygon(bar, 8) + turn * Pos(r * 0.98, 0) * Rectangle(r * 0.1, bar * 0.5)
            return sheets(section, l, 8)
        ring = Pos(0, 0, l * 0.46) * (Cylinder(r, l * 0.08) - Cylinder(max(r * 0.70, hole * 1.05), l * 0.1))
        paddles = around(8, Pos(r * 0.86, 0, l * 0.44) * Box(r * 0.2, r * 0.05, l * 0.12))
        half = [ring, *paddles]
        return [*around(bars, Pos(middle, 0, 0) * Cylinder(bar * 0.97, l * 0.86)), *half, *[Rot(180, 0, 0) * solid for solid in half]]
    if shape == "bearing":
        hole = min(max(bore, r * 0.3), r * 0.76)
        wall = r - hole
        ball = min(wall * 0.29, l * 0.40)
        middle = (r + hole) / 2
        lip = min(wall * 0.05, l * 0.06)
        race = lambda radius: Torus(middle, radius)
        outer = turned([(r, -l / 2 + lip), (r, l / 2 - lip), (r - lip, l / 2), (middle + ball * 0.62, l / 2), (middle + ball * 0.62, -l / 2), (r - lip, -l / 2)]) - race(ball * 1.02)
        inner = turned([(hole + lip, -l / 2), (middle - ball * 0.62, -l / 2), (middle - ball * 0.62, l / 2), (hole + lip, l / 2), (hole, l / 2 - lip), (hole, -l / 2 + lip)]) - race(ball * 1.02)
        count = max(6, min(int(2 * math.pi * middle / (ball * 2.7)), 14))
        cage = Cylinder(middle + ball * 0.16, ball * 1.1) - Cylinder(middle - ball * 0.16, l) - around(count, Pos(middle, 0, 0) * Sphere(ball * 1.04))
        return [outer, inner, cage, *around(count, Pos(middle, 0, 0) * Sphere(ball))]
    if shape == "sleeve":  # a seal or a bush: a ring with a flange, open for its shaft
        hole = min(max(bore, r * 0.5), r * 0.85)
        lip = (r + hole) / 2 if r - hole > 0.1 * r else r
        return turned([(hole, -l / 2), (r, -l / 2), (r, -l * 0.2), (lip, -l * 0.2), (lip, l / 2), (hole, l / 2)])
    if shape == "piston":
        groove, land = l * 0.045, l * 0.075
        edge = [(0, l / 2 - l * 0.04), (r * 0.62, l / 2 - l * 0.04), (r * 0.74, l / 2), (r * 0.985, l / 2)]
        z = l / 2 - land
        for _ in range(3):
            edge += [(r * 0.985, z), (r * 0.90, z), (r * 0.90, z - groove), (r * 0.985, z - groove)]
            z -= groove + land * 0.62
        edge += [(r, z), (r, -l / 2), (r * 0.86, -l / 2), (r * 0.82, l * 0.10), (r * 0.66, l * 0.2), (0, l * 0.22)]
        body = turned(edge)
        pin = Pos(0, 0, -l * 0.10) * Rot(0, 90, 0) * Cylinder(r * 0.24, 2.2 * r)
        bosses = [(Pos(side * r * 0.62, 0, -l * 0.02) * Rot(0, 90, 0) * Cylinder(r * 0.36, r * 0.44)) & Cylinder(r * 0.9, l) for side in (-1, 1)]
        skirt = [Pos(side * r * 1.0, 0, -l * 0.42) * Box(r * 0.42, r * 1.1, l * 0.36) for side in (-1, 1)]
        return body + bosses - pin - skirt
    if shape == "flywheel":
        hub = max(bore, r * 0.1)
        disc = turned([(hub, -l / 2), (r * 0.3, -l / 2), (r * 0.34, -l * 0.18), (r * 0.76, -l * 0.18), (r * 0.80, -l / 2), (r, -l / 2), (r, l / 2), (r * 0.80, l / 2), (r * 0.76, l * 0.18), (r * 0.34, l * 0.18), (r * 0.3, l / 2), (hub, l / 2)])
        return disc - around(6, Pos(r * 0.55, 0, 0) * Cylinder(r * 0.115, l)) - around(6, Pos(r * 0.22, 0, 0) * Cylinder(r * 0.025, l * 1.2), 30)
    if shape == "pulley":
        grooves, hub = max(1, min(int(l / (r * 0.22)), 5)), max(bore, r * 0.14)
        step, edge = l / grooves, []
        for index in range(grooves):
            z = -l / 2 + index * step
            edge += [(r, z), (r, z + step * 0.14), (r * 0.80, z + step * 0.36), (r * 0.80, z + step * 0.64), (r, z + step * 0.86)]
        body = turned([(hub, -l / 2), *edge, (r, l / 2), (hub, l / 2)])
        return body - around(5, Pos(r * 0.48, 0, 0) * Cylinder(r * 0.13, l * 1.2)) if hub < r * 0.3 else body
    if shape == "planetary":
        ring_in, sun = r * 0.80, r * 0.26
        planet = (ring_in - sun) / 2 * 1.0
        ring = Cylinder(r, l) - toothed(ring_in * 1.045, 48, l * 1.1, 0.01 * r)
        carrier = Pos(0, 0, -l * 0.45) * (Cylinder(ring_in * 0.88, l * 0.1) - Cylinder(max(bore, r * 0.1), l))
        pins = around(3, Pos(sun + planet, 0, 0) * Cylinder(planet * 0.3, l * 0.98))
        return [ring, toothed(sun * 1.05, 16, l * 0.8, max(bore, sun * 0.4)), *around(3, Pos(sun + planet, 0, 0) * toothed(planet, 17, l * 0.76, planet * 0.33)), carrier, *pins]
    if shape == "brakedisc":
        plate = Cylinder(r, l * 0.2) - Cylinder(r * 0.56, l)
        holes = [Rot(0, 0, 360 / 18 * index + shift) * Pos(r * out, 0, 0) * Cylinder(r * 0.022, l) for index in range(18) for out, shift in ((0.66, 0), (0.78, 7), (0.90, 14))]
        plate -= holes
        vanes = around(30, Pos(r * 0.78, 0, 0) * Box(r * 0.40, r * 0.02, l * 0.2))
        hat = turned([(max(bore, r * 0.2), l / 2), (r * 0.46, l / 2), (r * 0.50, l * 0.42), (r * 0.50, -l * 0.3), (r * 0.58, -l * 0.3), (r * 0.58, -l * 0.42), (r * 0.44, -l * 0.42), (r * 0.44, l * 0.38), (max(bore, r * 0.2), l * 0.38)])
        return [Pos(0, 0, -l * 0.4) * plate, *[Pos(0, 0, -l * 0.2) * vane for vane in vanes], plate, hat - around(5, Pos(r * 0.32, 0, l * 0.44) * Cylinder(r * 0.035, l))]
    if shape == "stages":  # rows of blades on one drum, as in a compressor or a turbine
        rows, count = max(2, min(detail or 6, 12)), 30
        step, hub = l / rows, r * 0.62
        solids = [Cylinder(hub, l) - Cylinder(max(bore, r * 0.2), l * 1.1)]
        chord = min(step * 0.62, 2 * math.pi * hub / count * 1.5)
        for row in range(rows):
            lean = 32 if row % 2 else -32
            blade = Pos((hub * 0.97 + r) / 2, 0, -l / 2 + step * (row + 0.5)) * Rot(lean, 0, 0) * Box(r - hub * 0.97, r * 0.012, chord)
            solids += around(count, blade, 6 * (row % 2))
        return solids
    if shape == "impeller":
        vanes, hub = max(5, min(detail or 7, 12)), max(bore * 1.4, r * 0.24)
        points = [(hub * 0.9 + (r * 0.99 - hub * 0.9) * t, -72 * t**1.1) for t in (0, 0.25, 0.5, 0.75, 1)]
        thick = r * 0.028
        side = lambda sign: [(d * math.cos(math.radians(a)) + sign * thick * math.sin(math.radians(a - 40)), d * math.sin(math.radians(a)) - sign * thick * math.cos(math.radians(a - 40))) for d, a in points]
        vane = Pos(0, 0, -l * 0.36) * extrude(Polygon(*side(1), *reversed(side(-1)), align=None), l * 0.78)
        body = turned([(max(bore, r * 0.08), -l / 2), (r, -l / 2), (r, -l * 0.34), (hub, -l * 0.30), (hub * 0.8, l / 2), (max(bore, r * 0.08), l / 2)])
        return [body, *around(vanes, vane & Cylinder(r, 2 * l))]
    if shape == "casing":  # a motor frame: fins run along the length, where the fan blows
        fins = 40
        section = Circle(r * 0.88)
        for index in range(fins):
            section += Rot(0, 0, 360 / fins * index) * Pos(r * 0.93, 0) * Rectangle(r * 0.14, r * 0.028)
        body = Pos(0, 0, -l * 0.46) * extrude(section, l * 0.92)
        lips = [Pos(0, 0, side * l * 0.47) * Cylinder(r * 0.94, l * 0.06) for side in (-1, 1)]
        return body + lips
    if shape == "crankshaft":
        throws = max(1, min(detail or 4, 8))
        step, main, pin = l * 0.9 / throws, r * 0.34, r * 0.28
        phases = {1: [0], 2: [0, 180], 3: [0, 120, 240], 4: [0, 180, 180, 0], 6: [0, 120, 240, 240, 120, 0]}.get(throws) or [360 / throws * index for index in range(throws)]
        solids = [Pos(0, 0, -l * 0.475) * Cylinder(main, l * 0.05), Pos(0, 0, l * 0.475) * Cylinder(main, l * 0.05)]
        web = Pos(0, -r * 0.06, 0) * (Cylinder(r * 0.92, step * 0.17) & Pos(0, -r * 0.45, 0) * Box(r * 1.7, r * 1.1, step)) + Pos(0, r * 0.22, 0) * Box(r * 0.8, r * 0.9, step * 0.17) + Pos(0, r * 0.62, 0) * Cylinder(r * 0.38, step * 0.17)
        for index, phase in enumerate(phases):
            z = -l * 0.45 + step * (index + 0.5)
            throw = [Pos(0, 0, side * step * 0.22) * web for side in (-1, 1)] + [Pos(0, r * 0.6, 0) * Cylinder(pin, step * 0.32)] + [Pos(0, 0, side * step * 0.395) * Cylinder(main, step * 0.215) for side in (-1, 1)]
            solids += [Pos(0, 0, z) * Rot(0, 0, phase) * solid for solid in throw]
        return solids
    if shape == "camshaft":
        lobes = max(4, min(detail or 8, 16))
        step = l * 0.94 / lobes
        lobe = extrude(Circle(r * 0.62) + Polygon((-r * 0.60, 0), (r * 0.60, 0), (r * 0.22, r * 0.92), (0, r), (-r * 0.22, r * 0.92), align=None), step * 0.42)
        journals = [Pos(0, 0, -l * 0.47 + step * index) * Cylinder(r * 0.56, step * 0.24) for index in range(0, lobes + 1, 2)]
        return [Cylinder(r * 0.36, l), *journals, *[Pos(0, 0, -l * 0.47 + step * (index + 0.29)) * Rot(0, 0, (90 * index * 3 + 20 * (index % 2)) % 360) * lobe for index in range(lobes)]]
    if shape == "cell":
        body = turned([(0, -l / 2), (r * 0.96, -l / 2), (r, -l * 0.485), (r, l * 0.40), (r * 0.94, l * 0.415), (r * 0.94, l * 0.43), (r, l * 0.445), (r, l * 0.47), (r * 0.9, l * 0.48), (r * 0.5, l * 0.48), (r * 0.46, l / 2), (0, l / 2)])
        return body
    return None


def finned_block(part: dict):
    """A radiator core with its tubes and end tanks, or a heat sink with its base plate."""
    size = part["size"]
    thin = size.index(min(size))
    u, v = [index for index in range(3) if index != thin]
    if size[u] < size[v]:
        u, v = v, u

    def block(long: float, wide: float, deep: float, at: tuple[float, float, float] = (0, 0, 0)):
        box, spot = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        for index, value, place in ((u, long, at[0]), (v, wide, at[1]), (thin, deep, at[2])):
            box[index], spot[index] = value, place
        return Pos(*spot) * Box(*box)

    long, wide, deep = size[u], size[v], size[thin]
    if part["shape"] == "heatsink":
        fins = max(6, min(int(wide / max(deep * 0.22, 1e-6)), 24))
        gap = wide / (fins - 0.6)
        return [block(long, wide, deep * 0.22, (0, 0, -deep * 0.39)), *[block(long, gap * 0.4, deep * 0.80, (0, -wide / 2 + gap * (index + 0.2), deep * 0.10)) for index in range(fins)]]
    tubes, fins, tank = max(6, min(int(wide / max(deep * 0.35, 1e-6)), 20)), 46, long * 0.07
    core = long - 2 * tank
    solids = [block(tank, wide, deep, (side * (long - tank) / 2, 0, 0)) for side in (-1, 1)]
    solids += [block(core * 1.01, wide / tubes * 0.28, deep * 0.62, (0, wide * ((index + 0.5) / tubes - 0.5), 0)) for index in range(tubes)]
    solids += [block(core / fins * 0.18, wide * 0.985, deep * 0.72, (core * ((index + 0.5) / fins - 0.5), 0, 0)) for index in range(fins)]
    return solids


def unit_shape(part: dict):
    """Make a part centred on the origin with its axis along Z. Sizes are radial u, radial v, axial l."""
    shape, detail = part["shape"], int(part.get("detail") or 0)
    width, height, depth = part["size"]
    u, v, l = {"x": (depth, height, width), "y": (width, depth, height), "z": (width, height, depth)}[part["axis"]]
    r, small = min(u, v) / 2, min(u, v, l)
    hollow = bool(part.get("hollow"))
    if shape in ROUND:
        u = v = 2 * r
    made = machine_shape(part, r, l)
    if made is not None:
        return Compound(children=made) if isinstance(made, list) else made

    if shape == "sphere":
        return Sphere(r)
    if shape == "dome":
        solid = Sphere(r) & Pos(0, 0, r / 2) * Box(3 * r, 3 * r, r)
        return Pos(0, 0, -r / 2) * solid
    if shape == "torus":
        minor = min(l / 2, r * 0.45)
        return Torus(r - minor, minor)
    if shape == "tube":
        return Cylinder(r, l) - Cylinder(r * 0.8, l * 1.1)
    if shape == "cone":
        return Cone(r, r * 0.55, l)
    if shape == "tire":
        minor = min(l * 0.62, r * 0.3)
        body = Torus(r - minor, minor) & Cylinder(r, l) if minor * 2 > l else Torus(r - minor, minor)
        teeth = max(18, min(detail or 30, 40))
        groove = Box(minor * 0.5, r * 0.05, l * 1.2)
        return body - [Rot(0, 0, 360 / teeth * index) * Pos(r, 0, 0) * groove for index in range(teeth)]
    if shape == "wheel":
        rim = Cylinder(r, l) - Cylinder(r * 0.88, l * 1.1)
        hub = Cylinder(r * 0.16, l)
        spokes = max(5, min(detail or 12, 36))
        rod = Pos(r * 0.52, 0, 0) * Box(r * 0.78, max(r * 0.025, 0.05 * l), max(l * 0.18, r * 0.02))
        return rim + hub + [Rot(0, 0, 360 / spokes * index) * rod for index in range(spokes)]
    if shape == "gear":
        teeth, hole = max(8, min(detail or 24, 60)), max(float(part.get("bore") or 0) * r, r * 0.16)
        body = toothed(r, teeth, l, hole)
        root = r * (1 - 4.5 / (teeth + 2))
        if hole < root * 0.45 and l < r:  # a wide gear is thinner between its hub and its rim, with holes to save weight
            low, high = max(hole * 1.5, root * 0.30), root * 0.84
            recess = Cylinder(high, l * 0.3) - Cylinder(low, l)
            body = body - Pos(0, 0, l * 0.5) * recess - Pos(0, 0, -l * 0.5) * recess
            body -= around(6, Pos((low + high) / 2, 0, 0) * Cylinder((high - low) * 0.30, l * 1.2))
        return body
    if shape == "blades":
        count = max(2, min(detail or 3, 24))
        slender = r > 12 * l or r > 5000
        hub_r = r * (0.045 if slender else 0.2)
        hub = Cylinder(hub_r, l)
        root_c, tip_c = (r * 0.075, r * 0.018) if slender else (min(hub_r * 1.25, 2.4 * r / count), min(r * 0.62, 4.2 * r / count))
        stations = []
        for fraction, chord in ((0.0, root_c), (0.45, (root_c + tip_c) * (0.58 if slender else 0.56)), (1.0, tip_c)):
            distance = hub_r * 0.55 + (r * 0.985 - hub_r * 0.55) * fraction
            twist = math.radians(38 - 22 * fraction)
            # Keep the pitched blade inside the rotor's stated depth.
            chord = min(chord, l * 0.86 / math.sin(twist))
            plane = Plane(origin=(distance, 0, 0), x_dir=(0, math.cos(twist), math.sin(twist)), z_dir=(1, 0, 0))
            stations.append(plane * Rectangle(chord, max(chord * 0.07, r * 0.004)))
        blade = loft(stations) & Cylinder(r, l * 1.2)
        return hub + [Rot(0, 0, (-90 if part["axis"] == "y" else 90) + 360 / count * index) * blade for index in range(count)]  # the first blade points up, or forwards
    if shape == "cage":
        wire = max(r * 0.011, 0.4)
        wires = max(16, min(detail or 28, 40))
        rings = [Pos(0, 0, -l / 2 + wire) * Torus(r - wire, wire)]
        for fraction in (0.72, 0.46, 0.22):
            z = -l / 2 + wire + (l - 2 * wire) * math.sqrt(max(0.0, 1 - fraction**2.4))
            rings.append(Pos(0, 0, z) * Torus(r * fraction, wire * 0.8))
        with BuildPart() as spoke:
            with BuildLine():
                points = [((r - wire) * f, 0, -l / 2 + wire + (l - 2 * wire) * math.sqrt(max(0.0, 1 - f**2.4))) for f in (1.0, 0.92, 0.72, 0.46, 0.22, 0.08)]
                path = Spline(*points)
            with BuildSketch(Plane(origin=path @ 0, z_dir=path % 0)):
                Circle(wire * 0.7)
            sweep()
        cap = Pos(0, 0, l / 2 - wire) * Cylinder(r * 0.12, wire * 2)
        # Crossing wires stay as a compound: fusing hundreds of thin tubes is slow and adds nothing.
        return Compound(children=[*rings, cap, *[Rot(0, 0, 360 / wires * index) * spoke.part for index in range(wires)]])
    if shape == "coil":
        turns = max(3, min(detail or 8, 16))
        wire = min(r * 0.22, l / (turns * 2.4))
        path = Helix(pitch=(l - 2 * wire) / turns, height=l - 2 * wire, radius=r - wire)
        section = Plane(origin=path @ 0, z_dir=path % 0) * Circle(wire)
        return Pos(0, 0, -(l - 2 * wire) / 2) * sweep(section, path=path)
    if shape == "windings":
        slots = max(6, min(detail or 12, 24))
        core = Cylinder(r, l * 0.72) - Cylinder(r * 0.52, l)
        pack = Pos(r * 0.76, 0, 0) * fillet(Box(r * 0.34, min(r * 0.3, 3.6 * r / slots), l).edges().filter_by(Axis.X), min(r * 0.05, l * 0.1))
        return core + [Rot(0, 0, 360 / slots * index) * pack for index in range(slots)]
    if shape == "bolt":
        head = min(l * 0.3, r * 1.3)
        top = Pos(0, 0, l / 2 - head) * extrude(RegularPolygon(r, 6), head)
        return top + Pos(0, 0, -head / 2) * Cylinder(r * 0.55, l - head)
    if shape == "shaft":
        body = Cylinder(r * 0.8, l) + Cylinder(r, l * 0.45)
        body = chamfer(body.edges().group_by(Axis.Z)[0] + body.edges().group_by(Axis.Z)[-1], min(r * 0.12, l * 0.04))
        # The slot for the key that stops a wheel or pulley from slipping round.
        return body - Pos(0, r * 0.8, l / 2 - min(l * 0.09, r * 1.6)) * Box(r * 0.36, r * 0.36, min(l * 0.12, r * 2.2))
    if shape == "finned":
        fins = max(4, min(detail or 9, 20))
        gap = l / fins
        return Cylinder(r * 0.78, l) + [Pos(0, 0, -l / 2 + gap * (index + 0.5)) * Cylinder(r, gap * 0.45) for index in range(fins)]
    if shape == "cylinder":
        solid = Cylinder(r, l)
        solid = fillet(solid.edges(), min(r, l) * 0.09)
        return solid - Cylinder(r - part["wall"], l - 2 * part["wall"]) if hollow else solid
    if shape == "frame":
        bar = min(u, v) * 0.12
        return Box(u, v, l) - Box(u - 2 * bar, v - 2 * bar, l * 1.1)
    if shape == "beam":
        flange, web = v * 0.14, u * 0.14
        return Box(web, v, l) + Pos(0, (v - flange) / 2, 0) * Box(u, flange, l) + Pos(0, -(v - flange) / 2, 0) * Box(u, flange, l)
    if shape == "cable":
        # A sagging lead that fills the stated size along its longest direction.
        length, sag = max(u, v, l), sorted((u, v, l))[1]
        wire = max(small / 2, length * 0.006)
        with BuildPart() as lead:
            with BuildLine():
                rise = max(0.0, sag - 2 * wire)
                path = Spline((-length / 2, rise / 2, 0), (-length / 6, -rise / 2, 0), (length / 6, rise / 2, 0), (length / 2, -rise / 2, 0))
            with BuildSketch(Plane(origin=path @ 0, z_dir=path % 0)):
                Circle(wire)
            sweep()
        order = sorted(range(3), key=lambda index: -(u, v, l)[index])
        return {0: Rot(0, 0, 0), 1: Rot(0, 0, 90), 2: Rot(0, 90, 0)}[order[0]] * lead.part
    # Block family.
    if shape == "panel":
        return fillet(Box(u, v, l).edges().filter_by(Axis.Z), min(u, v) * 0.06) if small > 0 else Box(u, v, l)
    solid = Box(u, v, l)
    solid = fillet(solid.edges(), small * (0.05 if part["material"] in {"concrete", "stone", "wood"} else 0.12))
    return solid - Box(u - 2 * part["wall"], v - 2 * part["wall"], l - 2 * part["wall"]) if hollow else solid


CAR_PROFILE = [(-0.5, -0.5), (0.5, -0.5), (0.5, -0.08), (0.44, 0.02), (0.2, 0.08), (0.04, 0.5), (-0.26, 0.5), (-0.42, 0.1), (-0.5, 0.06)]


def _car_outline(width: float, height: float, depth: float, inset: float = 0):
    return _extrude_section(Polygon(*[(-z * (depth - inset), y * (height - inset)) for z, y in CAR_PROFILE], align=None), width - inset)


def _car_openings(width: float, height: float, depth: float) -> list:
    """Side windows, then the windscreen and the rear window, which follow the sloped front and back."""
    sides = [((0.15, 0.12), (0.025, 0.43), (-0.1, 0.43), (-0.1, 0.12)), ((-0.13, 0.12), (-0.13, 0.43), (-0.245, 0.43), (-0.36, 0.12))]
    return [
        *(_extrude_section(Polygon(*[(-z * depth, y * height) for z, y in side], align=None), width * 1.2) for side in sides),
        *(Pos(0, height * 0.28, z * depth) * Box(width * 0.8, height * 0.26, depth * 0.13) for z in (0.12, -0.34)),
    ]


def world_shape(part: dict):
    """Shapes whose design depends on which way is up are drawn directly in world axes."""
    width, height, depth = part["size"]
    if part["shape"] == "wedge":  # gravity-dam section: vertical upstream face, battered downstream face
        crest = max(depth * 0.12, min(depth, height * 0.04))
        section = Polygon((-depth / 2, -height / 2), (depth / 2, -height / 2), (-depth / 2 + crest, height / 2 - height * 0.12), (-depth / 2 + crest, height / 2), (-depth / 2, height / 2), align=None)
        return _extrude_section(section, width)
    if part["shape"] == "bikeframe":  # front is +z; tubes meet at the head, seat and pedal axle
        tube = max(width * 0.42, height * 0.03) if width < height * 0.2 else width * 0.13
        at = lambda y, z, x=0.0: (x, (y - 0.5) * (height - tube), (z - 0.5) * (depth - tube))
        side = (width - tube) / 2
        head_top, head_low, seat_top, pedal = at(1.0, 0.86), at(0.72, 0.93), at(0.97, 0.3), at(0.0, 0.42)
        rods = [(head_top, head_low, 0.62), (head_top, seat_top, 0.5), (head_low, pedal, 0.55), (seat_top, pedal, 0.5)]
        for sign in (-1, 1):
            axle = at(0.08, 0.0, sign * side)
            rods += [(pedal, axle, 0.34), (at(0.88, 0.31), axle, 0.3)]
        joints = [Pos(*point) * Sphere(tube * 0.55) for point in (head_top, head_low, seat_top, pedal)]
        return Compound(children=[*[_rod(a, b, tube * thickness) for a, b, thickness in rods], *joints])
    if part["shape"] == "fork":
        leg = min(width * 0.16, depth * 0.45)
        solids = [Pos(0, height * 0.12, 0) * Box(width, height * 0.05, depth * 0.8), Pos(0, height * 0.31, 0) * Rot(-90, 0, 0) * Cylinder(leg * 0.7, height * 0.38)]
        return Compound(children=solids + [Pos(sign * (width - leg) / 2, -height * 0.2, 0) * Rot(-90, 0, 0) * Cylinder(leg / 2, height * 0.6) for sign in (-1, 1)])
    if part["shape"] == "handlebar":
        wire = min(height, depth) * 0.13
        with BuildPart() as bar:
            with BuildLine():
                reach = lambda x, y, z: (x * (width / 2), y * (height / 2 - wire), z * (depth / 2 - wire))
                path = Spline(reach(-1, 0.5, -1), reach(-0.55, 0.9, -0.5), reach(-0.18, -0.9, 0.9), reach(0.18, -0.9, 0.9), reach(0.55, 0.9, -0.5), reach(1, 0.5, -1))
            with BuildSketch(Plane(origin=path @ 0, z_dir=path % 0)):
                Circle(wire)
            sweep()
        return bar.part
    if part["shape"] == "carbody":
        skin = min(width, height) * 0.035
        shell = _car_outline(width, height, depth) - Pos(0, -skin, 0) * _car_outline(width, height, depth, 2 * skin)
        for z in (0.302, -0.302):
            shell -= Pos(0, -height * 0.5, z * depth) * Rot(0, 90, 0) * Cylinder(height * 0.33, width * 1.2)
        for opening in _car_openings(width, height, depth):
            shell -= opening
        return shell
    if part["shape"] == "carglass":  # drawn for the whole body, so the panes fill the openings of the carbody shape exactly
        width, height, depth = part["body"]
        skin = min(width, height) * 0.035
        sheet = Pos(0, -skin * 0.35, 0) * _car_outline(width, height, depth, skin * 0.7) - Pos(0, -skin * 0.65, 0) * _car_outline(width, height, depth, skin * 1.3)
        return Compound(children=[solid for opening in _car_openings(width, height, depth) for solid in (sheet & opening).solids()])
    if part["shape"] == "lattice":
        leg = max(min(width, depth) * 0.045, 0.5)
        solids, levels = [], max(3, min(int(height / max(width, 1)) + 2, 9))
        half = lambda y: (0.5 - 0.3 * (y / height + 0.5))
        corners = lambda y: [(sx * (width - leg) * half(y), y, sz * (depth - leg) * half(y)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        stations = [corners(-height / 2 + leg / 2 + (height - leg) * index / levels) for index in range(levels + 1)]
        for low, high in zip(stations, stations[1:]):
            for index in range(4):
                following = (index + 1) % 4
                solids += [_rod(low[index], high[index], leg / 2), _rod(low[index], high[following], leg / 3.4), _rod(low[following], high[index], leg / 3.4), _rod(high[index], high[following], leg / 3)]
        return Compound(children=solids)
    if part["shape"] in {"radiator", "heatsink"}:
        return Compound(children=finned_block(part))
    if part["shape"] == "circuit":
        axis = part["size"].index(min(part["size"]))
        u, v = [part["size"][index] for index in range(3) if index != axis]
        thick = part["size"][axis]
        board = Pos(0, 0, -thick * 0.35) * Box(u, v, thick * 0.3)
        for index in range(9):
            row, column = divmod(index, 3)
            tall = thick * (0.7 if index % 4 == 0 else 0.35)
            board += Pos(u * (column - 1) * 0.29, v * (row - 1) * 0.29, -thick * 0.2 + tall / 2) * Box(u * (0.2 - 0.04 * (index % 3)), v * (0.18 - 0.03 * (index % 2)), tall)
        return {0: Rot(0, 90, 0) * Rot(0, 0, 90), 1: Rot(-90, 0, 0), 2: Rot(0, 0, 0)}[axis] * board
    return {"x": Rot(0, 90, 0), "y": Rot(-90, 0, 0), "z": Rot(0, 0, 0)}[part["axis"]] * unit_shape(part)


def _extrude_section(section, width: float):
    # The sketch holds (z, y). Rotating +90 degrees about Y maps its x to -z and its normal to +x.
    return Rot(0, 90, 0) * extrude(section, width / 2, both=True)


def _rod(start, end, radius: float):
    direction = np.subtract(end, start)
    length = float(np.linalg.norm(direction))
    return Plane(origin=tuple(start), z_dir=tuple(direction / length)) * Cylinder(radius, length, align=(Align.CENTER, Align.CENTER, Align.MIN))


def _box(shape, exact: bool) -> tuple[np.ndarray, np.ndarray]:
    """The box around a solid. OpenCascade pads the box of some curved solids, so those are measured on a mesh."""
    if not exact:
        box = shape.bounding_box()
        return np.array([*box.min]), np.array([*box.max])
    points = np.array([[p.X, p.Y, p.Z] for p in shape.tessellate(max(shape.bounding_box().size) * 0.002, 0.3)[0]])
    BRepTools.Clean_s(shape.wrapped)  # scaling a solid that still carries this mesh crashes OpenCascade
    return points.min(axis=0), points.max(axis=0)


def fit_to_size(shape, part: dict):
    """Make the solid fill the planned size, whatever the shape code did."""
    size, exact = part["size"], part["shape"] in PADDED or bool(part.get("drawing"))
    if isinstance(shape, (list, tuple)):
        shape = Compound(children=list(shape))
    low, high = _box(shape, exact)
    turned_part = part["drawing"]["make"] == "turned" if part.get("drawing") else part["shape"] in ROUND
    axis = "xyz".index(part["axis"]) if turned_part else None
    factors = [target / max(b - a, 1e-9) for target, a, b in zip(size, low, high)]
    if axis is not None:
        # Round parts keep their centre line and stay round. Three blades fill less of the box than their circle does.
        radial = [index for index in range(3) if index != axis]
        reach = max(max(abs(low[index]), abs(high[index])) for index in radial)
        if part["shape"] == "blades":
            reach = max(reach, min(size[index] for index in radial) / 2)
        factors = [factor if index == axis else size[index] / 2 / max(reach, 1e-9) for index, factor in enumerate(factors)]
    if max(abs(factor - 1) for factor in factors) > 1e-4:
        shape = scale(shape, by=tuple(factors))
        low, high = _box(shape, exact)
    # Centred last: a scaled solid does not keep the place it was moved to before.
    return Pos(*[-(a + b) / 2 if axis is None or index == axis else 0.0 for index, (a, b) in enumerate(zip(low, high))]) * shape


def shrunk(shape, factor: float):
    """A smaller copy with the same middle."""
    small = scale(shape, by=factor)
    (low, high), (inner_low, inner_high) = _box(shape, True), _box(small, True)
    return Pos(*((low + high - inner_low - inner_high) / 2)) * small


def cutter(cut: dict):
    axis, size = cut["axis"], cut["size"]
    along = size["xyz".index(axis)] * 1.02
    radial = [size[index] for index in range(3) if index != "xyz".index(axis)]
    turn = {"x": Rot(0, 90, 0), "y": Rot(-90, 0, 0), "z": Rot(0, 0, 0)}[axis]
    solid = turn * Cylinder(max(radial) / 2, along) if cut["round"] else Box(*[value * (1.02 if index == "xyz".index(axis) else 1) for index, value in enumerate(size)])
    return Pos(*cut["center"]) * solid


TURN = {"x": Rot(0, 90, 0), "y": Rot(-90, 0, 0), "z": Rot(0, 0, 0)}


def flowing(points: list, steps: int = 6) -> np.ndarray:
    """More points between the given ones. The curve never swings wider than the points themselves."""
    points = np.array(points, float)
    places = np.concatenate([[0], np.cumsum(np.maximum(np.linalg.norm(np.diff(points, axis=0), axis=1), 1e-6))])
    fine = np.unique(np.concatenate([np.linspace(a, b, steps, endpoint=False) for a, b in zip(places, places[1:])] + [places[-1:]]))
    return PchipInterpolator(places, points)(fine)


def closed_surface(shape) -> bool:
    size = max(shape.bounding_box().size)
    vertices, faces = shape.tessellate(size * 0.004, 0.5)
    BRepTools.Clean_s(shape.wrapped)
    _, inverse = np.unique(np.round(np.array([[p.X, p.Y, p.Z] for p in vertices]) / (size * 2e-6)), axis=0, return_inverse=True)
    faces = inverse.reshape(-1)[np.array(faces)]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    return bool(trimesh.Trimesh(np.zeros((faces.max() + 1, 3)), faces, process=False).is_watertight)


def drawn_shape(part: dict):
    """The outline that backend/assembly/drawing.py checked, in shares of the part's own space. Sizes are fitted afterwards."""
    drawing, size = part["drawing"], np.array(part["size"], float)
    points, make = drawing["points"], drawing["make"]
    width, height, depth = part["size"]
    u, v, l = {"x": (depth, height, width), "y": (width, depth, height), "z": (width, height, depth)}[part["axis"]]
    opened = drawing.get("open", "closed")
    if part.get("hollow") and opened == "closed":
        opened = "shell"
    if make == "turned":
        r = min(u, v) / 2
        line = flowing(points) if drawing["curved"] else np.array(points, float)
        line = [(float(radius) * r, (float(at) - 0.5) * l) for radius, at in line]
        if opened == "closed":
            return TURN[part["axis"]] * turned(bent_ends([(0, line[0][1]), *line, (0, line[-1][1])]))
        wall = min(r, l) * 0.08
        inner = [(max(radius - wall, r * 0.01), at) for radius, at in line]
        low, high = line[0][1] + (0 if opened in {"bottom", "both"} else wall), line[-1][1] - (0 if opened in {"top", "both"} else wall)
        radius_at = lambda at: float(np.interp(at, [item[1] for item in inner], [item[0] for item in inner]))
        core = [(radius_at(low), low), *[item for item in inner if low < item[1] < high], (radius_at(high), high)]
        # Cut a little past an open end, so no thin skin is left there.
        core = [(core[0][0], low - (wall if opened in {"bottom", "both"} else 0)), *core, (core[-1][0], high + (wall if opened in {"top", "both"} else 0))]
        return TURN[part["axis"]] * (turned([(0, line[0][1]), *line, (0, line[-1][1])]) - turned([(0, core[0][1]), *core, (0, core[-1][1])]))
    if make == "lofted":
        def body(inset: float, low: float = 0, high: float = 0):
            sections = []
            for index, (at, wide, deep) in enumerate(points):
                a, b = max(wide * u - 2 * inset, u * 0.02), max(deep * v - 2 * inset, v * 0.02)
                place = (at - 0.5) * l + (low if index == 0 else high if index == len(points) - 1 else 0)
                sections.append(Pos(0, 0, place) * RectangleRounded(a, b, min(a, b) * (0.06 + 0.43 * drawing["round"])))
            return loft(sections, ruled=not drawing["curved"])
        solid = body(0)
        if opened != "closed":
            wall = min(u, v, l) * 0.06
            solid -= body(wall, -wall if opened in {"bottom", "both"} else wall, wall if opened in {"top", "both"} else -wall)
        return TURN[part["axis"]] * solid
    if drawing.get("strokes"):
        lines = [*drawing["strokes"], points]
        return Compound(children=[drawn_shape({**part, "drawing": {**drawing, "points": line, "strokes": None}}) for line in lines])
    if make == "bent":
        thick = max(sorted(size)[1] * drawing["thick"], max(size) * 0.012) if min(size) > max(size) * 0.02 else min(size)
        radius = min(thick, max(min(size), max(size) * 0.012)) / 2
        room = np.maximum(size - 2 * radius, 0)
        path = [tuple(point) for point in (np.array(points) - 0.5) * room]
        path = [point for index, point in enumerate(path) if index == 0 or math.dist(point, path[index - 1]) > radius * 0.4]
        if drawing["curved"]:
            line = Spline(*path)
            try:
                tube = sweep(Plane(origin=line @ 0, z_dir=line % 0) * Circle(radius), path=line)
                if closed_surface(tube):
                    return tube
            except Exception:
                pass
            # A bend tighter than the tube folds the surface into itself, so it is built from short rods instead.
            path = [tuple(line @ (index / 28)) for index in range(29)]
        return Compound(children=[*[_rod(a, b, radius) for a, b in zip(path, path[1:])], *[Pos(*point) * Sphere(radius) for point in path]])
    # Flat: cut from a sheet that lies across the thinnest direction, seen from its front, from above or from the right.
    thin = drawing.get("across", int(size.argmin()))
    outline = np.array(points, float) - 0.5
    if drawing["curved"]:
        closed = flowing([*outline, outline[0]])
        outline = closed[:-1]
    across, up = {0: (depth, height), 1: (width, depth), 2: (width, height)}[thin]
    sheet = Polygon(*[(float(a) * across, float(b) * up) for a, b in outline], align=None)
    if thin == 0:  # the sheet's own x runs along z, and its y up
        return Rot(0, -90, 0) * extrude(sheet, size[0] / 2, both=True)
    if thin == 1:
        return Rot(-90, 0, 0) * extrude(sheet, size[1] / 2, both=True)
    return extrude(sheet, size[2] / 2, both=True)


def solid_of(part: dict, make):
    shape = fit_to_size(make(part), part)
    if not shape.volume or shape.volume <= 0:
        raise ValueError("empty solid")
    return shape


def seamed(shape, part: dict):
    """The fine line where the two halves of a housing meet."""
    across, size = "xyz".index(part["seam"]), part["size"]
    slab = [value * 1.1 for value in size]
    slab[across] = max(size) * 0.005
    return shape - ((shape - shrunk(shape, 0.982)) & Box(*slab))


def build_part(part: dict):
    notes, shape = [], None
    if part.get("drawing"):
        try:
            shape = solid_of(part, drawn_shape)
        except Exception as error:
            notes.append(f"Its own outline could not be drawn ({type(error).__name__}); a plain {part['shape']} is used.")
            part = {key: value for key, value in part.items() if key != "drawing"}
    try:
        shape = shape or solid_of(part, world_shape)
    except Exception as error:
        notes.append(f"Detailed {part['shape']} failed ({type(error).__name__}); a plain block of the same size is used.")
        shape = Box(*part["size"])
    if not part.get("plain"):
        shape = detailed(shape, part, shrunk)
    if part.get("seam"):
        try:
            line = seamed(shape, part)
            shape = line if line.volume > shape.volume * 0.9 else shape
        except Exception:
            pass  # only a detail
    for cut in part.get("cuts", []):
        try:
            along = "xyz".index(cut["axis"])
            if part["shape"] in TAPERED and cut["round"] and not any(cut["center"]) and cut["size"][along] < part["size"][along]:
                # Room for the parts inside follows the wall, so a tapered tower stays closed to the top.
                result = shape - shrunk(shape, 0.9)
            else:
                result = shape - cutter(cut)
            if result.volume > shape.volume * 0.02:
                shape = result
            else:
                notes.append("An opening was skipped because it would remove the whole part.")
        except Exception:
            notes.append("An opening for a neighbouring part could not be cut.")
    copies = [Pos(*position) * shape for position in part["positions"]]
    return (copies[0] if len(copies) == 1 else Compound(children=copies)), notes


TOWARDS = {"above": (1, -1), "below": (1, 1), "left": (0, 1), "right": (0, -1), "front": (2, -1), "behind": (2, 1)}


def close_gaps(parts: list[dict], shapes: list) -> list:
    """Slide a part up to the one it is mounted on. The plan let their boxes touch, and a drawn outline can be slimmer than its box."""
    shapes, at = list(shapes), {part["name"]: index for index, part in enumerate(parts)}
    for index, part in enumerate(parts):
        home, place = at.get(part.get("target") or part.get("home")), part.get("mount") or part.get("place")
        if home is None or place not in TOWARDS or part["count"] != 1 or not (part.get("drawing") or parts[home].get("drawing")):
            continue
        axis, sign = TOWARDS[place]
        limit, near = (part["size"][axis] + parts[home]["size"][axis]) / 2, max(part["size"]) * 0.004
        moved, step = 0.0, [0.0, 0.0, 0.0]
        for _ in range(16):  # each step is the free distance, so the part cannot run into the other one
            step[axis] = sign * moved
            gap = (Pos(*step) * shapes[index]).distance_to(shapes[home])
            if gap <= near or moved > limit:
                break
            moved += gap
        if gap <= near < moved <= limit:
            pass
        elif part.get("mount") and gap > near:  # beside a slimmer outline there is nothing in that direction, so take the shortest way
            _, here, there = shapes[index].distance_to_with_closest_points(shapes[home])
            step = [b - a for a, b in zip(here, there)]
        else:
            continue
        family = {part["name"]}
        for other_index, other in enumerate(parts):
            if other_index == index or (other.get("target") or other.get("home")) in family:
                family.add(other["name"])
                shapes[other_index] = Pos(*step) * shapes[other_index]
    return shapes


# Some scans are near black, which hides detail on FORM's dark stage.
BRIGHTNESS = {"plastic": 168, "aluminium": 176, "leather": 84, "wood": 112, "stone": 118}


def brighten(image: Image.Image, target: float) -> Image.Image:
    """Lift a texture to a target average brightness while keeping its pattern."""
    mean = float(np.asarray(image.convert("L")).mean())
    if not target or mean >= target:
        return image
    pixels = np.asarray(image).astype(float)
    return Image.fromarray(np.clip((pixels - mean) * min(1.6, target / max(mean, 1)) * (0.25 if mean < 20 else 1) + target, 0, 255).astype(np.uint8))


GILT = {(212, 168, 74): "brass", (196, 200, 204): "aluminium"}  # gold and silver, as backend/assembly/looks.py gives them
PAINTED = {"painted-metal", "white-paint"}
METALS = {"steel", "dark-metal", "aluminium", "copper", "brass"}
GLAZED = {"ceramic": (1.0, 0.03), "carbon-fiber": (1.0, 0.04), "marble": (0.6, 0.08), "crystal": (1.0, 0.02), "energy": (0.6, 0.1)}  # a clear top layer: how much, and how rough
CLEAR = {"glass": 46, "water": 120, "frosted-glass": 150}  # how much of it is seen, from 0 to 255


def recoloured(image: Image.Image, colour: tuple[int, int, int]) -> Image.Image:
    """The grain of a photo in another colour."""
    grain = np.asarray(image.convert("L"), np.float32)
    shade = np.clip(1 + (grain / max(1.0, grain.mean()) - 1) * 0.6, 0.5, 1.5)
    return Image.fromarray(np.clip(shade[..., None] * np.array(colour, np.float32), 0, 255).astype(np.uint8))


def in_file(colour, metallic: float, alpha: int = 255) -> list[int]:
    """A colour for the file. Paint is given as it looks on a screen, and the file wants the amount of light. Metals are given as that already."""
    return [*colour, alpha] if metallic > 0.5 else [*(round(255 * (value / 255) ** 2.2) for value in colour), alpha]


def material_for(part: dict, textures: Path, cache: dict) -> tuple[PBRMaterial, float, str]:
    """The surface of a part: its material, and the tint and glow that backend/assembly/looks.py gave it."""
    name, tint, glow = part["material"], part.get("tint"), part.get("glow")
    if tint and tuple(tint) in GILT and name not in {"glass", "water", "fabric", "leather", "rubber"}:
        name, tint = GILT[tuple(tint)], None  # gold on a cup or a trophy is metal, not yellow paint
    key = (name, tuple(tint or ()), tuple(glow or ()))
    if key in cache:
        return cache[key]
    colour, metallic, roughness, tile = FALLBACK.get(name, FALLBACK["steel"])
    if name == "energy" and not glow:
        glow = tint or colour
    if tint:
        colour = tuple(tint)
        if name in METALS:  # colour on metal is paint
            metallic, roughness = 0.0, 0.38
    folder = textures / name
    source, options = "", {}
    if name in SCANNED and (folder / "color.jpg").is_file() and not glow and not (tint and name in METALS):
        load = lambda file: Image.open(folder / file).convert("RGB")
        options["baseColorTexture"] = recoloured(load("color.jpg"), colour) if tint else brighten(load("color.jpg"), BRIGHTNESS.get(name, 0))
        if (folder / "normal.jpg").is_file():
            options["normalTexture"] = load("normal.jpg")
        if (folder / "orm.jpg").is_file():
            options["metallicRoughnessTexture"] = load("orm.jpg")
            metallic = roughness = 1.0
        source = json.loads((folder / "material.json").read_text()).get("url", "")
    else:
        clear = CLEAR.get(name, 255) if not glow else 255
        options["baseColorFactor"] = in_file(colour, metallic, clear if not tint else max(clear, 150 if name in CLEAR else 255))
        if options["baseColorFactor"][3] < 255:
            options["alphaMode"] = "BLEND"
    if glow:
        options["emissiveFactor"] = [round((value / max(glow)) ** 2.2 * (1 if min(glow) > 100 else 0.6), 4) for value in glow]  # a coloured lamp keeps its colour in the middle
    label = name + (" #" + "".join(f"{value:02x}" for value in tint) if tint else "") + (" lit" if glow else "")
    cache[key] = (PBRMaterial(name=label, metallicFactor=metallic, roughnessFactor=roughness, doubleSided=True, **options), tile, source)
    return cache[key]


def finished(glb: bytes) -> bytes:
    """Give paint and glaze their clear top coat, and say what each material is, so FORM can draw its fine surface.
    trimesh cannot write these parts of the glTF format, so they are added to the file."""
    length = struct.unpack_from("<I", glb, 12)[0]
    scene = json.loads(glb[20:20 + length])
    coated = False
    for material in scene.get("materials", []):
        name = material.get("name", "").split(" lit")[0].split(" #")
        painted_metal = name[0] in PAINTED or (len(name) > 1 and name[0] in METALS)
        material["extras"] = {"surface": "paint" if painted_metal else name[0], "tile": FALLBACK.get(name[0], FALLBACK["steel"])[3]}
        if painted_metal or name[0] in GLAZED:
            coat, rough = (0.8, 0.07) if painted_metal else GLAZED[name[0]]
            material.setdefault("extensions", {})["KHR_materials_clearcoat"] = {"clearcoatFactor": coat, "clearcoatRoughnessFactor": rough}
            coated = True
    if coated:
        scene["extensionsUsed"] = sorted({*scene.get("extensionsUsed", []), "KHR_materials_clearcoat"})
    text = json.dumps(scene, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = glb[20 + length:]
    return struct.pack("<4sII", b"glTF", 2, 20 + len(text) + len(rest)) + struct.pack("<I4s", len(text), b"JSON") + text + rest


def painted(surface, material: PBRMaterial, tile: float):
    """Smooth shading, and a box projection in real metres, so every part shows its texture at one consistent scale.
    The texture runs along the part, as wood grain and the lines on brushed metal do."""
    mesh = trimesh.graph.smooth_shade(surface, angle=math.radians(32))
    # Each face looks straight at one side of the box. A corner between two sides needs one copy for each, or the texture smears there.
    facing = np.repeat(np.abs(mesh.face_normals).argmax(axis=1), 3)
    keys, corners = np.unique(mesh.faces.reshape(-1) * 3 + facing, return_inverse=True)
    points, normals = mesh.vertices[keys // 3], mesh.vertex_normals[keys // 3]
    order = np.argsort(-mesh.extents, kind="stable")
    pairs = np.array([[axis for axis in order if axis != side] for side in range(3)])[keys % 3]
    mesh = trimesh.Trimesh(points, corners.reshape(-1, 3), vertex_normals=normals, process=False)
    mesh.visual = trimesh.visual.TextureVisuals(uv=np.take_along_axis(points, pairs, axis=1) / tile, material=material)
    return mesh


def textured_mesh(shape, part: dict, textures: Path, cache: dict):
    size = max(part["size"])
    thin = part["shape"] in {"cage", "lattice", "cable", "torus", "bikeframe", "handlebar"}
    smooth = part["shape"] == "sphere" or (part.get("drawing") or {}).get("make") == "turned"
    vertices, faces = shape.tessellate(max(size * (0.006 if thin else 0.0015), 0.01), 0.5 if thin else 0.4 if part["shape"] == "coil" else 0.15 if smooth else 0.22)
    points = np.array([[p.X, p.Y, p.Z] for p in vertices])
    # Faces are meshed one by one, so weld their shared edges before checking the surface. The small shift keeps
    # round numbers, where most edges lie, away from the border between two rounding steps.
    _, first, inverse = np.unique(np.round(points / (size * 2e-6) + 0.3137), axis=0, return_index=True, return_inverse=True)
    faces = inverse.reshape(-1)[np.array(faces)]
    faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
    watertight = trimesh.Trimesh(points[first] / 1000.0, faces, process=False)
    material, tile, source = material_for(part, textures, cache)
    mesh = painted(watertight, material, max(tile, size / 1000 / 6))
    return mesh, bool(watertight.is_watertight), source


def main() -> int:
    recipe_path, output, textures = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    recipe = json.loads(recipe_path.read_text(encoding="utf-8"))
    scene, solids, report, cache = trimesh.Scene(), [], [], {}
    total = len(recipe["parts"])
    built = [build_part(part) for part in recipe["parts"]]
    shapes = close_gaps(recipe["parts"], [shape for shape, _ in built])
    for index, (part, shape, (_, notes)) in enumerate(zip(recipe["parts"], shapes, built), start=1):
        mesh, watertight, texture = textured_mesh(shape, part, textures, cache)
        node = part["name"]
        scene.add_geometry(mesh, node_name=node, geom_name=node)
        shape.label = node
        shape.color = Color(*[value / 255 for value in part.get("tint") or FALLBACK.get(part["material"], FALLBACK["steel"])[0]])
        solids.append(shape)
        # Measure the mesh itself: OpenCascade pads the box of curved, scaled solids.
        low, high = mesh.bounds * 1000
        report.append({
            "name": node, "measured_mm": (high - low).tolist(), "center_mm": ((high + low) / 2).tolist(),
            "volume_mm3": shape.volume, "watertight": watertight, "triangles": len(mesh.faces), "texture": texture, "notes": notes,
        })
        print(json.dumps({"part": node, "done": index, "total": total}), flush=True)
    (output / "model.glb").write_bytes(finished(scene.export(file_type="glb")))
    try:
        export_step(Compound(label=recipe["name"], children=solids), str(output / "model.step"))
    except Exception as error:
        print(json.dumps({"warning": f"STEP export failed: {type(error).__name__}"}), flush=True)
    (output / "report.json").write_text(json.dumps({"parts": report}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
