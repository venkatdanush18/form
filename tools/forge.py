#!/usr/bin/env python3
"""Draws a described object from its design: detailed separate parts, how they join, and which of them move.

Input: a design made by backend/assembly/describe.py. It holds names, numbers and known words, and no code from a model.
Output: model.glb (metres, one named node per part) and report.json (parts, sizes, joints, movements, checks).
Usage: forge.py design.json output-folder texture-folder
"""

from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

import mesh_kit as kit  # noqa: E402
from forge_body import FEATURES, on_a_body, on_a_frame  # noqa: E402
from forge_parts import LIGHT, Part, arm_link, bearing_house, bolts, bounds, cylinder_between, limb_hand, motor, write_glb  # noqa: E402
from mesh_kit import at, facing, turn  # noqa: E402


# ---- Rings

def strips(part: Part, radius: float, thick: float, wide: float, count: int, material: str, gap: float = 5, z: float = 0, start: float = 0) -> None:
    """Arcs of light or metal in a circle about z, with gaps between them."""
    piece = kit.hoop(radius + thick / 2, radius - thick / 2, wide, min(thick, wide) * 0.2, 160, 360 / count - gap)
    part.add(piece, material, [turn("z", start + 360 / count * index) @ at(0, 0, z) for index in range(count)])


STYLES = ["panelled", "ribbed", "toothed", "piped", "scaled", "finned"]


def ring(part: Part, outer: float, thick: float, wide: float, style: str, metal: str, trim: str, glow: str) -> None:
    """A strong ring about z. Every style is a real way to build one, and all have room for bearings."""
    inner, w = outer - thick, wide / 2
    c, g = thick * 0.14, thick * 0.24  # bevel and groove depth
    if style == "ribbed":  # two rails joined by ribs, light and stiff
        part.add(kit.hoop(outer, inner, wide * 0.24, c, 160), metal, at(0, 0, w * 0.76), at(0, 0, -w * 0.76))
        part.add(kit.hoop(inner + thick * 0.34, inner + thick * 0.12, wide * 0.6, c * 0.4, 160), "gunmetal")
        count = 36
        part.add(kit.box(thick * 0.72, outer * 0.022, wide * 0.6, thick * 0.05), metal, kit.around(count, outer - thick * 0.42))
        brace = kit.box(thick * 0.2, outer * 0.014, math.hypot(wide * 0.56, math.tau * outer / count), thick * 0.03)
        lean = math.degrees(math.atan2(math.tau * outer / count, wide * 0.56))
        part.add(brace, trim, [spot @ turn("x", lean if index % 2 else -lean) for index, spot in enumerate(kit.around(count, outer - thick * 0.3, 0, 180 / count))])
        strips(part, inner + thick * 0.38, thick * 0.08, wide * 0.12, 18, glow, 6)
        bolts(part, [turn("z", 360 / count * index) @ at(outer - thick * 0.45, 0, w) for index in range(0, count, 2)], thick * 0.11)
        return
    band = [(inner, -w + c), (inner + c, -w), (outer - c, -w), (outer, -w + c), (outer, -w * 0.36), (outer - g, -w * 0.28), (outer - g, w * 0.28), (outer, w * 0.36), (outer, w - c), (outer - c, w), (inner + c, w), (inner, w - c), (inner, w * 0.3), (inner + g, w * 0.22), (inner + g, -w * 0.22), (inner, -w * 0.3)]
    part.add(kit.lathe(band, 192), metal)
    strips(part, inner + g * 0.8, g * 0.7, wide * 0.14, 24, glow, 3.4)
    rail = kit.torus(outer - thick * 0.1, thick * 0.1, 160, 10)
    part.add(rail, trim, at(0, 0, w * 0.86), at(0, 0, -w * 0.86))
    if style == "panelled":
        count = 24
        plate = kit.hoop(outer - thick * 0.24, inner + thick * 0.2, thick * 0.16, thick * 0.05, 192, 360 / count - 1.7)
        for side in (1, -1):
            flip = turn("x", 180) if side < 0 else np.eye(4)
            part.add(plate, "black-chrome", [flip @ turn("z", 360 / count * index) @ at(0, 0, w + thick * 0.05) for index in range(count)])
            bolts(part, [flip @ turn("z", 360 / count * index + shift) @ at(outer - thick * 0.5, 0, w + thick * 0.13) for index in range(count) for shift in (-4.6, 4.6)], thick * 0.075)
        strips(part, outer - g * 0.8, g * 0.7, wide * 0.18, 12, glow, 7)
    elif style == "toothed":  # a ring gear, so a small gear can drive it
        module = 2 * outer / 132
        part.add(kit.gear(outer + module * 1.1, 132, wide * 0.3, outer - thick * 0.4), trim, at(0, 0, w * 0.62))
        strips(part, outer - g * 0.75, g * 0.7, wide * 0.16, 24, glow, 5)
        bolts(part, [turn("x", 180) @ spot for spot in kit.around(36, outer - thick * 0.5, w)], thick * 0.12)
    elif style == "piped":  # lines for power and fluid, held by clamps
        for z in (-0.17, 0.0, 0.17):
            part.add(kit.torus(outer - g * 0.35, wide * 0.055, 160, 10), "copper" if z else glow, at(0, 0, z * wide))
        clamp = kit.box(thick * 0.42, outer * 0.035, wide * 0.72, thick * 0.05)
        part.add(clamp, "black-chrome", kit.around(20, outer - thick * 0.04))
        for z in (-0.28, 0.28):
            bolts(part, [spot @ turn("y", 90) for spot in kit.around(20, outer + thick * 0.16, z * wide)], thick * 0.07)
        bolts(part, [flip @ spot for flip in (np.eye(4), turn("x", 180)) for spot in kit.around(30, outer - thick * 0.5, w)], thick * 0.1)
    elif style == "scaled":  # marks to read its angle from, as on an instrument
        for side in (1, -1):
            flip = turn("x", 180) if side < 0 else np.eye(4)
            part.add(kit.box(thick * 0.6, outer * 0.007, thick * 0.1, thick * 0.012), "brass", [flip @ turn("z", 10 * index) @ at(outer - thick * 0.5, 0, w) for index in range(36)])
            part.add(kit.box(thick * 0.3, outer * 0.004, thick * 0.08, thick * 0.008), "brass", [flip @ turn("z", 2 * index) @ at(outer - thick * 0.38, 0, w) for index in range(180) if index % 5])
        strips(part, outer - g * 0.8, g * 0.7, wide * 0.2, 36, glow, 3)
    elif style == "finned":  # thin fins that carry the heat away
        fin = kit.box(thick * 0.5, outer * 0.008, wide * 0.8, outer * 0.0016)
        part.add(fin, "gunmetal", [turn("z", 45 * group + 2.0 * (index - 7)) @ at(outer + thick * 0.06, 0, 0) for group in range(8) for index in range(15)])
        strips(part, outer - g * 0.8, g * 0.7, wide * 0.2, 8, glow, 33, start=22.5)
        bolts(part, [flip @ spot for flip in (np.eye(4), turn("x", 180)) for spot in kit.around(24, outer - thick * 0.5, w)], thick * 0.1)


def drive(design: "Design", child: Part, holder: Part, label: str, pose: np.ndarray, along: int, low: float, high: float, wide: float, top: float, speed: float) -> None:
    """The axle of a ring in the ring outside it: two bearings, and a motor that turns it through a pair of gears.

    pose is the holder's space, `along` the angle of the axle in its plane, low the ring's outer and high the holder's inner radius."""
    gap, glow = high - low, design.glow
    shaft = min(gap * 0.32, wide * 0.17)
    for end in (0, 180):
        place = turn("z", along + end) @ turn("y", 90)  # z points outwards
        child_place = np.linalg.inv(child.pose) @ pose @ place
        child.add(kit.rod(shaft, gap * 1.5, shaft * 0.1, 28), "chrome", child_place @ at(0, 0, (low + high) / 2))
        bearing_house(child, child_place @ at(0, 0, low + gap * 0.1), shaft * 1.55, gap * 0.34, "black-chrome", design.trim)
        bearing_house(holder, np.linalg.inv(holder.pose) @ pose @ place @ at(0, 0, high - gap * 0.08) @ turn("x", 180), shaft * 1.7, gap * 0.3, "gunmetal", design.trim)
    place = pose @ turn("z", along) @ turn("y", 90)
    middle, thick = low + gap * 0.55, gap * 0.3
    big, small = wide * 0.46, wide * 0.23
    axle = Part(f"{label} axle gear", "Drive", f"Turns {label.lower()} when the small gear pushes its teeth.", "brass", place @ at(0, 0, middle))
    axle.add(kit.gear(big, 36, thick, shaft * 0.98, 5), "brass").add(kit.rod(shaft * 1.6, thick * 1.35, shaft * 0.1, 28, shaft * 0.98), "steel")
    axle.spin((0, 0, 1), speed, holder if holder.moves else None).join(child)
    drive_part = Part(f"{label} drive motor", "Drive", f"Its small gear turns the axle of {label.lower()}.", "gunmetal", place @ at(0, big + small, middle))
    pinion = Part(f"{label} pinion", "Drive", "Small gear on the motor shaft. It turns twice for each turn of the axle gear.", "steel", place @ at(0, big + small, middle))
    pinion.add(kit.gear(small, 18, thick * 1.1, shaft * 0.4), "steel", turn("z", 90 + 10)).add(kit.rod(shaft * 0.42, top - middle + gap * 0.2, shaft * 0.05, 18), "chrome", at(0, 0, (top - middle) / 2))
    pinion.spin((0, 0, 1), -2 * speed, holder if holder.moves else None, gear=axle.name).join(axle, drive_part)
    motor(drive_part, at(0, 0, top - middle - gap * 0.04), small * 0.92, gap * 0.56, glow)
    drive_part.join(holder)
    if holder.moves:
        drive_part.carried(holder)
    design.parts += [axle, pinion, drive_part]


class Design:
    """What the description asks for, in numbers. Everything is drawn round a ball of radius 1000 and scaled at the end."""

    def __init__(self, given: dict):
        self.given, self.parts = given, []
        self.metal, self.trim = given.get("metal", "titanium"), given.get("trim", "chrome")
        self.glow = "glow-" + given.get("glow", "blue")
        self.skin, self.accent = given.get("skin", self.metal), given.get("accent", "painted-metal#orange")

    def feature(self, what: str) -> dict | None:
        return next((item for item in self.given.get("features", []) if item["what"] == what), None)


def crystal_core(design: Design, radius: float, holder: Part | None, pose: np.ndarray, wish: dict) -> Part:
    core = Part(wish.get("name") or "Energy core", "Core", wish.get("role") or "The glowing centre that everything turns round.", "crystal", pose, "core")
    shape = wish.get("shape", "crystal")
    if shape == "crystal":
        core.add(kit.crystal(radius * 0.5, radius * 1.9, 6), "crystal-" + design.glow[5:])
        core.add(kit.crystal(radius * 0.27, radius * 1.5, 6, seed=5), design.glow)
        for index in range(6):  # smaller crystals that grow out of the same root
            core.add(kit.crystal(radius * 0.15, radius * (0.72 + 0.1 * (index % 3)), 6, seed=11 + index), "crystal-" + design.glow[5:], turn("z", 60 * index + 30) @ at(radius * 0.34, 0, 0) @ turn("y", 24 + 5 * (index % 2)))
        core.add(kit.hoop(radius * 0.6, radius * 0.52, radius * 0.09, radius * 0.02, 72), design.trim)
        bolts(core, [spot @ turn("y", 90) for spot in kit.around(12, radius * 0.6)], radius * 0.025)
    else:
        core.add(kit.ball(radius * 0.56, 64), design.glow)
        core.add(kit.ball(radius * 0.72, 72), "crystal-" + design.glow[5:])
        for tilt in (0, 60, 120):
            core.add(kit.hoop(radius * 0.8, radius * 0.74, radius * 0.07, radius * 0.012, 96), design.trim, turn("y", tilt) @ turn("x", 90))
    core.spin((0, 0, 1), 0.12, holder, pulse=True)
    if holder is not None:
        grip = Part("Core holders", "Core", "Two sets of prongs hold the core by its ends and pass its power on.", "black-chrome", pose, "core")
        reach = radius * 1.32
        for flip in (np.eye(4), turn("x", 180)):
            for spin_at in kit.around(3, 0, 0, 30):
                grip.add(kit.pipe(kit.curve([(radius * 0.05, 0, radius * 0.93), (radius * 0.24, 0, radius * 1.02), (radius * 0.24, 0, radius * 1.2), (radius * 0.1, 0, reach)], 8), radius * 0.035, 10), design.trim, flip @ spin_at)
            grip.add(kit.cone(radius * 0.2, radius * 0.13, radius * 0.2, segments=36), "gunmetal", flip @ at(0, 0, reach))
            grip.add(kit.torus(radius * 0.17, radius * 0.025, 40, 8), design.glow, flip @ at(0, 0, reach - radius * 0.02))
        grip.join(holder, core)
        if holder.moves:
            grip.carried(holder)
        design.parts.append(grip)
        core.join(grip)
    design.parts.append(core)
    return core


def cage(design: Design, radius: float, sectors: int, glass: dict | None, open_front: bool) -> Part:
    """A round frame of ribs and hoops that holds everything still, with glass between the ribs."""
    frame = Part("Outer frame", "Frame", "Ribs and hoops that hold every bearing in line.", design.metal, wish="frame")
    upright = turn("x", 90)  # a ring about z becomes a ring about y
    band, thick = radius * 0.13, radius * 0.055
    outer = radius + thick * 0.5
    c = thick * 0.16
    frame.add(kit.lathe([(outer - thick, -band / 2 + c), (outer - thick + c, -band / 2), (outer - c, -band / 2), (outer, -band / 2 + c), (outer, -band * 0.16), (outer - thick * 0.25, -band * 0.11), (outer - thick * 0.25, band * 0.11), (outer, band * 0.16), (outer, band / 2 - c), (outer - c, band / 2), (outer - thick + c, band / 2), (outer - thick, band / 2 - c)], 224), design.metal, upright)
    strips(frame, outer - thick * 0.2, thick * 0.16, band * 0.13, sectors * 2, design.glow, 4)
    frame.pieces[-1] = (frame.pieces[-1][0], frame.pieces[-1][1], [upright @ place for place in frame.pieces[-1][2]])
    bolts(frame, [upright @ spot @ turn("y", 90) for z in (-1, 1) for spot in kit.around(sectors * 6, outer - thick * 0.02, z * band * 0.34, 180 / sectors / 6)], thick * 0.09)
    high, pole = 41, 71
    rib = kit.lathe([(radius - thick * 0.42, -thick * 0.22), (radius - thick * 0.3, -thick * 0.34), (radius + thick * 0.34, -thick * 0.34), (radius + thick * 0.44, -thick * 0.22), (radius + thick * 0.44, -thick * 0.09), (radius + thick * 0.3, -thick * 0.06), (radius + thick * 0.3, thick * 0.06), (radius + thick * 0.44, thick * 0.09), (radius + thick * 0.44, thick * 0.22), (radius + thick * 0.34, thick * 0.34), (radius - thick * 0.3, thick * 0.34), (radius - thick * 0.42, thick * 0.22)], 160, 2 * pole)
    sides = [turn("y", 360 / sectors * index) for index in range(sectors)]  # x points outwards
    frame.add(rib, design.metal, sides)
    light = kit.hoop(radius + thick * 0.37, radius + thick * 0.3, thick * 0.1, thick * 0.01, 160, 28)
    frame.add(light, design.glow, [side @ turn("z", tilt) for side in sides for tilt in (22, -22)])
    for sign in (1, -1):
        for latitude, size in ((high, 0.8), (pole, 1.0)):
            r, y = radius * math.cos(math.radians(latitude)), radius * math.sin(math.radians(latitude)) * sign
            frame.add(kit.hoop(r + thick * 0.45 * size, r - thick * 0.45 * size, thick * 0.8 * size, c, 160), design.trim if latitude == high else design.metal, at(0, y, 0) @ upright)
            for side in sides:  # a clamp where each rib crosses the hoop
                spot = side @ turn("z", latitude * sign) @ at(radius + thick * 0.4, 0, 0)
                frame.add(kit.box(thick * 0.4, thick * 1.5, thick * 1.05, thick * 0.07), "black-chrome", spot)
                bolts(frame, [spot @ at(thick * 0.2, shift, 0) @ turn("y", 90) for shift in (-thick * 0.45, thick * 0.45)], thick * 0.09)
    design.parts.append(frame)
    if glass:
        step = 360 / sectors
        for index in range(sectors):
            for sign, word in ((1, "Upper"), (-1, "Lower")):
                middle = step * (index + 0.5)
                panel = Part(f"{word} {glass.get('name', 'glass panel').lower()} {index + 1}", "Glass", glass.get("role") or "A clear window that keeps dust out and lets you see the rings.", "glass", turn("y", middle + 90), "panels")
                half, low = step / 2 - 2.4, 4.6
                panel.add(kit.pane(radius, radius * 0.012, (-half, half), (low, high - 2.2) if sign > 0 else (2.2 - high, -low)), "glass")
                for a in (-half + 1.2, half - 1.2):  # clips that fix the pane to the ribs
                    for b in (low + 6, high - 8):
                        spot = turn("y", a) @ turn("x", -b * sign) @ at(0, 0, radius)
                        panel.add(kit.box(radius * 0.05, radius * 0.036, radius * 0.03, radius * 0.004), "black-chrome", spot)
                        bolts(panel, [spot @ at(0, 0, radius * 0.015)], radius * 0.006)
                panel.pose = turn("y", middle)
                panel.join(frame)
                design.parts.append(panel)
    return frame


def gear_train(design: Design, frame: Part, radius: float, sign: int, speed: float, drives: str, wish: dict | None) -> Part:
    """A gearbox on one pole of the frame: a motor turns the middle gear, which turns three gears round it."""
    word = "Top" if sign > 0 else "Bottom"
    y = radius * math.sin(math.radians(71)) * sign
    room = radius * math.cos(math.radians(71))
    base = at(0, y, 0) @ turn("x", -90 * sign)  # z points away from the middle
    plate = Part(f"{word} gear plate", "Gears", "Holds the shafts of the gear train at the right distance.", "gunmetal", base, "gears")
    inner, planet = room * 0.27, room * 0.29
    away = inner + planet
    outline = kit.circle(room * 0.97, 72)
    plate.add(kit.prism(outline, room * 0.09, room * 0.015, [kit.circle(room * 0.17, 32), *[kit.circle(room * 0.13, 24, (away * math.cos(a), away * math.sin(a))) for a in np.radians([60, 180, 300])]]), "gunmetal")
    bolts(plate, kit.around(18, room * 0.88, room * 0.045), room * 0.025)
    plate.join(frame)
    sun = Part(f"{word} centre gear", "Gears", f"Turns with the axle of {drives.lower()}.", "brass", base @ at(0, 0, room * 0.17), "gears")
    sun.add(kit.gear(inner, 27, room * 0.13, room * 0.09, 5), "brass").add(kit.rod(room * 0.09, room * 0.6, room * 0.01, 28), "chrome", at(0, 0, -room * 0.1))
    sun.spin((0, 0, 1), speed)
    sun.join(plate)
    design.parts += [plate, sun]
    for index, angle in enumerate((0, 120, 240)):
        spot = turn("z", angle) @ at(away, 0, room * 0.17)
        wheel = Part(f"{word} side gear {index + 1}", "Gears", "Shares the load, so each tooth carries less.", "steel", base @ spot, "gears")
        teeth = 29
        # A gap of this gear has to face a tooth of the middle one.
        phase = 180 - (angle % (360 / 27)) * 27 / teeth + 180 / teeth
        wheel.add(kit.gear(planet, teeth, room * 0.11, room * 0.05, 5), "steel", turn("z", phase)).add(kit.rod(room * 0.05, room * 0.34, room * 0.006, 24), "chrome", at(0, 0, -room * 0.02))
        wheel.add(kit.rod(room * 0.085, room * 0.05, room * 0.008, 28), "black-chrome", at(0, 0, room * 0.09))
        wheel.spin((0, 0, 1), -speed * 27 / teeth, gear=sun.name).join(plate, sun)
        design.parts.append(wheel)
    return plate


OWN = {"rings", "core", "panels", "arms", "gears", "hydraulics", "frame"}  # what a ringed machine has in its own way


def centred(design: Design) -> None:
    """An object built round its centre: a core, rings that turn inside each other, a round frame, and arms outside."""
    given, big = design.given, 1000.0
    rings, core, glass, arms = (design.feature(what) for what in ("rings", "core", "panels", "arms"))
    gears, hydraulics = design.feature("gears"), design.feature("hydraulics")
    count = int(rings.get("count") or 3) if rings else 0
    more = [wish for wish in given.get("features", []) if wish["what"] in FEATURES and wish["what"] not in (OWN if arms else OWN - {"hydraulics"})]
    has_frame = bool(glass or arms or gears or hydraulics or more or design.feature("frame")) or not count
    sectors = 8
    frame = None
    if has_frame:
        if arms and int(arms.get("count") or 4) not in (2, 4, 8):
            sectors = int(arms.get("count") or 4) * (1 if int(arms.get("count") or 4) > 5 else 2)
        frame = cage(design, big, sectors, glass, False)
    # The rings, from the outside in. Each one hangs on two bearings in the ring outside it, a quarter turn from that ring's own.
    edge, heart = big * 0.925, big * (0.26 if count > 3 else 0.32) * min(max((core or {}).get("scale", 1.0), 0.5), 1.6)
    pitch = (edge - heart * 1.36) / max(count, 1)
    thick = min(pitch * 0.42, big * 0.075) * min(max((rings or {}).get("scale", 1.0), 0.5), 1.3)
    holder, inside, pose = frame, big * 0.945, np.eye(4)
    tilts = [26, -36, 40, 44, 34, -22, 40, 26, 34, -30, 30, 20]
    speeds = [0.10, -0.14, 0.17, -0.21, 0.25, -0.30, 0.34, -0.38, 0.42, -0.46, 0.5, -0.54]
    own_name = (rings or {}).get("name") or "Ring"
    made = []
    for index in range(count):
        outer = edge - pitch * index
        wide = max(thick * 1.6, big * (0.135 - 0.07 * index / max(count - 1, 1)))
        along = 90 if index % 2 == 0 else 0
        tilted = pose @ (turn("y", tilts[index % 12]) if along else turn("x", tilts[index % 12]))
        label = f"{own_name} {index + 1}"
        about = "outermost" if index == 0 else "innermost" if index == count - 1 else "next one inwards"
        part = Part(label, "Rings", (rings.get("role") or f"The {about}. It turns on its own axle, at its own speed.") if index in (0, count - 1) else f"Turns on its own axle inside {own_name.lower()} {index}.", _material_of(rings) or design.metal, tilted, "rings")
        ring(part, outer, thick, wide, STYLES[index % len(STYLES)], part.material, design.trim, design.glow)
        line = (0, 1, 0) if along else (1, 0, 0)
        part.spin(line, speeds[index % 12], made[-1] if made else None)
        design.parts.append(part)
        if holder is not None and not (index == 0 and holder is frame):
            part.join(holder)
            drive(design, part, holder, label, pose, along, outer, inside, wide, inside + thick, speeds[index % 12])
        elif holder is frame and frame is not None:
            for sign in (1, -1):  # held at the two poles, where the gear trains are
                stub = np.linalg.inv(part.pose) @ turn("x", -90 * sign)
                part.add(kit.rod(big * 0.03, big * 0.16, big * 0.004, 32), "chrome", stub @ at(0, 0, outer + big * 0.05))
                bearing_house(part, stub @ at(0, 0, outer + big * 0.006), big * 0.046, big * 0.03, "black-chrome", design.trim)
            part.join(frame)
        made.append(part)
        holder, inside, pose = part, outer - thick, tilted
    if frame is not None:
        first = f"{own_name} 1" if count else "the core"
        speed = speeds[0] if count else 0.12
        for sign in (1, -1):
            if gears or count:
                gear_train(design, frame, big, sign, speed * sign, first, gears)
        top = Part("Main drive motor", "Drive", f"Turns {first.lower()} through the top gear train.", "gunmetal", at(0, big * 1.04, 0) @ turn("x", -90), "gears")
        motor(top, np.eye(4), big * 0.1, big * 0.17, design.glow)
        for spot in kit.around(3, 0, 0, 60):  # the legs of the motor stand on the gear plate
            top.add(kit.pipe([(big * 0.09, 0, big * 0.012), (big * 0.2, 0, -big * 0.03), (big * 0.2, 0, -big * 0.08)], big * 0.012, 12), "steel", spot)
        top.join("Top gear plate", "Top centre gear")
        design.parts.append(top)
    # The core sits in the innermost ring and points up when the rings are at rest.
    if core:
        last = made[-1] if made else None
        crystal_core(design, heart if count else big * 0.5, last, pose @ turn("x", -90), core)
        if last is not None:
            spare, size = inside, heart
            grip = next(part for part in design.parts if part.name == "Core holders")
            for flip in (np.eye(4), turn("x", 180)):  # struts from the holders to the ring
                start = size * 1.38
                grip.add(kit.rod(size * 0.09, max(spare - start, 1) + thick * 0.3, size * 0.01, 24), "chrome", flip @ at(0, 0, (start + spare) / 2))
                bearing_house(grip, flip @ at(0, 0, spare - size * 0.02) @ turn("x", 180), size * 0.13, size * 0.1, "gunmetal", design.trim)
    if arms and frame is not None:
        limbs(design, frame, big, int(arms.get("count") or 4), sectors, bool(hydraulics), arms)
    elif frame is not None and not any(design.feature(what) for what in ("legs", "wheels", "tracks", "base")):
        pedestal(design, frame, big)
    if more:  # everything else is mounted on the round frame, as it would be on a round body
        on_a_frame(design, frame, big * 1.01, more)


def pedestal(design: Design, frame: Part, big: float) -> None:
    foot = Part("Base", "Support", "Carries the weight and keeps the object upright.", "gunmetal", at(0, -big * 1.32, 0) @ turn("x", -90), "frame")
    foot.add(kit.lathe([(0, 0), (big * 0.62, 0), (big * 0.64, big * 0.02), (big * 0.62, big * 0.07), (big * 0.42, big * 0.12), (big * 0.4, big * 0.17), (big * 0.36, big * 0.19), (0, big * 0.19)], 128), "gunmetal")
    foot.add(kit.torus(big * 0.52, big * 0.008, 128, 8), design.glow, at(0, 0, big * 0.1))
    foot.add(kit.rod(big * 0.13, big * 0.22, big * 0.01, 48), design.trim, at(0, 0, big * 0.27))
    bolts(foot, kit.around(12, big * 0.31, big * 0.19), big * 0.014)
    design.parts.append(foot.join(frame, "Bottom gear plate"))


def limbs(design: Design, frame: Part, big: float, count: int, sectors: int, fluid: bool, wish: dict) -> None:
    """The same arm repeated evenly round the frame. The object stands on them."""
    name = wish.get("name") or "Arm"
    wide = big * (0.13 if count <= 4 else 0.1)
    shoulder, elbow, wrist = np.array([1.13, 0.0]) * big, np.array([1.58, 0.36]) * big, np.array([1.8, -0.72]) * big
    flat = lambda point, z=0.0: (point[0], point[1], z)
    start = 360 / sectors if count * 2 == sectors else 0
    start = 45 if count == 4 else 0 if count == 2 else start
    if fluid:
        pump = Part("Hydraulic pump", "Hydraulics", "Pushes oil round the ring line to every arm.", "gunmetal", at(0, -big * 1.0, 0) @ turn("x", 90), "hydraulics")
        pump.add(kit.rod(big * 0.17, big * 0.16, big * 0.014, 56), "gunmetal", at(0, 0, big * 0.1)).add(kit.ball(big * 0.15, 48), design.metal, at(0, 0, big * 0.16))
        pump.add(kit.torus(big * 0.172, big * 0.008, 72, 8), design.glow, at(0, 0, big * 0.1))
        bolts(pump, [spot @ turn("y", 90) for spot in kit.around(count * 3, big * 0.17, big * 0.05)], big * 0.01)
        line = Part("Hydraulic ring line", "Hydraulics", "Joins all the cylinders, so they get the same pressure.", "copper", None, "hydraulics")
        level = -big * 0.105
        line.add(kit.torus(big * 1.05, big * 0.014, 200, 12), "copper", at(0, level, 0) @ turn("x", 90))
        line.add(kit.torus(big * 1.05, big * 0.009, 200, 10), "steel", at(0, level - big * 0.034, 0) @ turn("x", 90))
        for index in range(sectors):  # brackets on the ribs
            line.add(kit.box(big * 0.05, big * 0.075, big * 0.03, big * 0.004), "black-chrome", turn("y", 360 / sectors * index) @ at(big * 1.03, level - big * 0.016, 0))
        for index in range(count):  # feed pipes run down the outside of the frame to the pump
            angles = np.radians(np.linspace(-6, -74, 26))
            path = [(big * 1.05 * math.cos(a), big * 1.05 * math.sin(a), big * 0.05) for a in angles]
            path += [(big * 0.24, -big * 1.07, big * 0.03), (big * 0.16, -big * 1.08, 0)]
            line.add(kit.pipe(path, big * 0.012, 12), "copper", turn("y", start + 360 / count * index))
            line.add(kit.prism(kit.circle(big * 0.022, 6), big * 0.03, big * 0.004), "brass", turn("y", start + 360 / count * index) @ at(big * 0.185, -big * 1.08, big * 0.008) @ turn("y", 90))
        pump.join("Bottom gear plate", line)
        line.join(frame, pump)
        design.parts += [pump, line]
    for index in range(count):
        place = turn("y", start + 360 / count * index)
        label = f"{name} {index + 1}"
        mount = Part(f"{label} shoulder", "Arms", "Bolted to the frame. It carries the pin the arm turns on.", "gunmetal", place, "arms")
        mount.add(kit.box(big * 0.05, big * 0.3, wide * 2.0, big * 0.01), "gunmetal", at(big * 1.045, -big * 0.03, 0))
        cheek = np.array([(1.05, -0.17), (1.10, -0.17), (1.2, -0.05), (1.2, 0.04), (1.15, 0.08), (1.05, 0.12)]) * big
        for side in (1, -1):
            mount.add(kit.prism(cheek, wide * 0.18, wide * 0.03), design.metal, at(0, 0, side * wide * 0.78))
        mount.add(kit.rod(big * 0.03, wide * 1.9, big * 0.004, 28), "chrome", at(*flat(shoulder)))
        bolts(mount, [at(big * 1.07, y * big, z * wide) @ turn("y", 90) for y in (-0.15, -0.03, 0.09) for z in (-0.92, 0.92)], big * 0.011)
        mount.join(frame)
        upper = Part(f"{label} upper link", "Arms", "Lifts and lowers the arm.", design.metal, place, "arms")
        way = elbow - shoulder
        arm_link(upper, at(*flat(shoulder)) @ turn("z", math.degrees(math.atan2(way[1], way[0]))), float(np.linalg.norm(way)), big * 0.078, big * 0.07, wide, design.metal, design.glow, 3)
        upper.join(mount).hinge((0, 0, 1), flat(shoulder), -20, 25)
        lower = Part(f"{label} lower link", "Arms", "Reaches down to the hand.", design.metal, place, "arms")
        way = wrist - elbow
        arm_link(lower, at(*flat(elbow)) @ turn("z", math.degrees(math.atan2(way[1], way[0]))), float(np.linalg.norm(way)), big * 0.066, big * 0.045, wide * 0.62, design.metal, design.glow, 5)
        lower.join(upper).hinge((0, 0, 1), flat(elbow), -25, 30, upper)
        hand = Part(f"{label} claw", "Arms", "Three fingers that grip, or stand on the ground.", "gunmetal", place @ at(*flat(wrist)) @ turn("x", 90), "arms")  # z points down
        limb_hand(hand, big, design.metal, design.glow)
        hand.join(lower).hinge((0, 0, 1), (0, 0, 0), -180, 180, lower)
        design.parts += [mount, upper, lower, hand]
        if fluid:
            rams = Part(f"{label} hydraulic cylinders", "Hydraulics", "Oil pushes the polished rods out and moves the arm.", design.metal, place, "hydraulics")
            along = lambda a, b, t, off=0.0: (a + (b - a) * t) + np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a) * off * big
            low, high = np.array([1.13, -0.135]) * big, along(shoulder, elbow, 0.66, -0.05)
            cylinder_between(rams, flat(low), flat(high), big * 0.034, design.glow)
            one, two = along(shoulder, elbow, 0.62, 0.1), along(elbow, wrist, 0.3, 0.085)
            for side in (1, -1):
                cylinder_between(rams, flat(one, side * wide * 0.3), flat(two, side * wide * 0.3), big * 0.024, design.glow)
            for link_at, side_off in ((0.62, 0.1), (0.3, 0.085)):  # the lugs the cylinders pull on
                a, b = (shoulder, elbow) if link_at > 0.5 else (elbow, wrist)
                root, tip = along(a, b, link_at, 0.02), along(a, b, link_at, side_off)
                lug = np.array([root + (-0.05 * big, 0), root + (0.05 * big, 0), tip + (0.02 * big, 0.01 * big), tip + (-0.02 * big, 0.01 * big)])
                order = np.argsort(np.arctan2(*(lug - lug.mean(0)).T[::-1]))
                rams.add(kit.prism(lug[order], wide * 0.2, wide * 0.03), "gunmetal")
            hoses = Part(f"{label} hoses", "Hydraulics", "Bend with the arm and bring the oil to its cylinders.", "rubber", place, "hydraulics")
            level = -big * 0.105
            for side in (1, -1):
                bend = [(big * 1.05, level, side * wide * 0.7), (big * 1.12, -big * 0.2, side * wide * 0.95), (big * 1.3, -big * 0.12, side * wide * 1.0), (big * 1.38, big * 0.12, side * wide * 0.8), (one[0] - big * 0.03, one[1] - big * 0.02, side * wide * 0.55), (one[0] + big * 0.05, one[1] + big * 0.012, side * wide * 0.34)]
                hoses.add(kit.pipe(kit.curve(bend, 9), big * 0.012, 12), "rubber")
                for point, following in ((bend[0], bend[1]), (bend[-1], bend[-2])):
                    hoses.add(kit.prism(kit.circle(big * 0.02, 6), big * 0.035, big * 0.004), "brass", facing(point, np.subtract(following, point)))
            hoses.add(kit.pipe(kit.curve([(big * 1.05, level, 0), (big * 1.09, -big * 0.17, wide * 0.2), (big * 1.14, -big * 0.15, wide * 0.1), (*(low + (high - low) * 0.2), big * 0.03)], 9), big * 0.01, 12), "rubber")
            rams.join(mount, upper, lower, hoses)
            hoses.join("Hydraulic ring line", rams)
            design.parts += [rams, hoses]


SCHEMES = {"centred": centred, "body": on_a_body}


def _material_of(wish: dict) -> str:
    material, colour = wish.get("material", ""), {"cyan": "blue"}.get(wish.get("colour", ""), wish.get("colour", ""))
    if material == "glass":
        return "tint"
    if not material:
        return {"gold": "gold", "silver": "aluminium", "white": "white-paint"}.get(colour) or (f"painted-metal#{colour}" if colour else "")
    return f"{material}#{colour}" if colour and colour != material and material in {"titanium", "steel", "aluminium", "plastic", "leather", "fabric", "ceramic", "wood"} else material


def personal(design: Design) -> None:
    """The wishes about single features: their own colour or material, and their size. Nothing else in the object changes."""
    rng = np.random.default_rng(2)
    main = design.parts[0]
    ground = surface(main, 1500, rng)
    for wish in design.given.get("features", []):
        mine = [part for part in design.parts if part.wish == wish["what"]]
        if not mine:
            continue
        surface_name, glows = _material_of(wish), wish["what"] in {"core", "lights"}
        for part in mine:
            if glows and wish.get("colour") in LIGHT:
                part.pieces = [(piece, name.split("-")[0] + "-" + wish["colour"] if name.startswith(("glow-", "crystal-")) and part.name != "Rear lights" else name, places) for piece, name, places in part.pieces]
            elif surface_name and not glows:
                old = {part.material, design.skin} - {"rubber", "tint", "glass"} if part.material not in {"gunmetal", "dark-metal"} else {design.skin, design.metal}
                part.pieces = [(piece, surface_name if name in old else name, places) for piece, name, places in part.pieces]
                part.material = surface_name if part.material in old else part.material
        scale, long = wish.get("scale", 1.0), wish.get("long", 1.0)
        if abs(scale - 1) < 0.01 and abs(long - 1) < 0.01:
            continue
        if design.given["scheme"] == "centred" and wish["what"] in {"rings", "core", "gears", "panels"}:
            continue  # these fit inside each other, so the plan itself uses the size
        left = {part.name: part for part in mine}
        while left:  # what hangs together is changed together, from the place where it is fixed
            group = [left.pop(next(iter(left)))]
            for part in group:
                for name in [name for name, other in left.items() if name in part.joins or part.name in other.joins]:
                    group.append(left.pop(name))
            points = np.concatenate([surface(part, 900, rng) for part in group])
            gap = np.linalg.norm(points[:, None] - ground[None], axis=2).min(1)
            root = points[gap <= gap.min() + 3].mean(0)
            change = np.eye(4)
            way = np.abs(np.ptp(points, axis=0)).argmax()
            sizes = np.full(3, scale)
            sizes[way] *= long
            change[:3, :3] = np.diag(sizes)
            change = at(*root) @ change @ at(*-root)
            for part in group:
                part.pose = change @ part.pose
                if part.moves and "pivot" in part.moves:
                    part.moves["pivot"] = (change @ [*part.moves["pivot"], 1])[:3].tolist()


def finished(design: Design) -> float:
    """Scale to the asked size and put the object on the ground. Returns millimetres per drawn unit."""
    lows, highs = zip(*(bounds(part) for part in design.parts))
    low, high = np.min(lows, axis=0), np.max(highs, axis=0)
    factor = float(design.given.get("size_mm") or 1000) / float(max(high - low))
    middle = (low + high) / 2
    move = at(-middle[0], -low[1], -middle[2])
    for part in design.parts:
        part.pose = move @ part.pose
        if part.moves and "pivot" in part.moves:
            part.moves["pivot"] = (move @ [*part.moves["pivot"], 1])[:3].tolist()
    return factor


def surface(part: Part, count: int, rng) -> np.ndarray:
    """Points spread evenly over a part."""
    corners = np.concatenate([(piece.points @ (part.pose @ place)[:3, :3].T + (part.pose @ place)[:3, 3])[piece.faces] for piece, _, places in part.pieces for place in places])
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    picked = corners[rng.choice(len(corners), count, p=area / area.sum())]
    a, b = rng.random((2, count, 1))
    flip = a + b > 1
    a, b = np.where(flip, 1 - a, a), np.where(flip, 1 - b, b)
    return picked[:, 0] + a * (picked[:, 1] - picked[:, 0]) + b * (picked[:, 2] - picked[:, 0])


def fasten(design: Design) -> list[str]:
    """Checks that every part touches one it is joined to, and puts a bracket in the gap when it does not. Returns the parts that needed one."""
    rng, by_name = np.random.default_rng(1), {part.name: part for part in design.parts}
    points = {part.name: surface(part, 1400, rng) for part in design.parts}
    lows, highs = zip(*(bounds(part) for part in design.parts))
    allowed = float(np.linalg.norm(np.max(highs, axis=0) - np.min(lows, axis=0))) * 0.012
    # Joins are said once, by either side.
    joins = {name: {other for other in part.joins if other in by_name} for name, part in by_name.items()}
    for name, others in list(joins.items()):
        for other in others:
            joins[other].add(name)
    fixed = []
    for name, part in by_name.items():
        part.joins = sorted(joins[name])
        if len(by_name) == 1:
            break
        best = (math.inf, None, None)
        for other in joins[name] or set(by_name) - {name}:
            gap = np.linalg.norm(points[name][:, None] - points[other][None], axis=2)
            i, j = np.unravel_index(gap.argmin(), gap.shape)
            if gap[i, j] < best[0]:
                best = (float(gap[i, j]), points[name][i], points[other][j])
            if best[0] < allowed:
                break
        if best[0] >= allowed:
            here, there = best[1], best[2]
            inside = np.linalg.inv(part.pose)
            part.add(kit.rod(allowed * 0.5, best[0] + allowed * 0.6, allowed * 0.05, 20), "steel", inside @ facing((here + there) / 2, there - here))
            part.add(kit.rod(allowed * 1.1, allowed * 0.3, allowed * 0.05, 24), "gunmetal", inside @ facing(there, here - there))
            fixed.append(name)
    return fixed


def main() -> int:
    print(json.dumps({"part": "the design", "done": 0, "total": 3}), flush=True)
    began = time.monotonic()
    given, output, textures = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2]), Path(sys.argv[3])
    design = Design(given)
    SCHEMES[given["scheme"]](design)
    print(json.dumps({"part": f"{len(design.parts)} separate parts", "done": 1, "total": 3}), flush=True)
    personal(design)
    fixed = fasten(design)
    factor = finished(design)
    print(json.dumps({"part": "surfaces and materials", "done": 2, "total": 3}), flush=True)
    triangles = write_glb(design, output / "model.glb", textures, factor / 1000)
    report = []
    for part in design.parts:
        low, high = (value * factor for value in bounds(part))
        moves = part.moves and {**part.moves, **({"pivot": [value * factor / 1000 for value in part.moves["pivot"]]} if "pivot" in part.moves else {})}
        report.append({"name": part.name, "system": part.system, "role": part.role, "material": part.material, "wish": part.wish, "joins": sorted(set(part.joins)), "moves": moves,
                       "measured_mm": (high - low).tolist(), "center_mm": ((low + high) / 2).tolist(), "triangles": triangles[part.name]})
    (output / "report.json").write_text(json.dumps({"parts": report, "fixed": fixed, "seconds": round(time.monotonic() - began, 1)}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
