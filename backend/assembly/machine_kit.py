"""Turns plain solids in a parts plan into the machine parts they stand for.

Every plan, laid out by hand or by the local model, uses a few plain shapes. A part called a bearing gets
rings, balls and a cage, and a motor's stator gets its steel core and its copper coils as two parts. The
rules go by what a part is, never by which object it belongs to, so any machine benefits. Sizes and places
stay as the plan has them. tools/cad_builder.py draws the shapes named here.
"""

from __future__ import annotations

import re

AXES = {"x": 0, "y": 1, "z": 2}
ROUND = {"cylinder", "tube", "torus", "finned", "gear", "shaft", "wheel", "cone", "blades", "windings", "cage", "coil"}
# What the part is called, the plain shapes it may replace, and the detailed shape.
RULES = [
    (r"\b(?:ball |roller |main |front |rear |wheel |shaft )*bearings?$", {"cylinder", "tube", "torus"}, "bearing"),
    (r"\bcrank ?shaft\b", {"shaft", "cylinder"}, "crankshaft"),
    (r"\bcam ?shafts?\b", {"shaft", "cylinder"}, "camshaft"),
    (r"^(?!.*\b(?:rod|pin|rings?|caliper|housing)\b).*\bpistons?\b", {"cylinder", "tube"}, "piston"),
    (r"\bfly ?wheel\b", {"cylinder", "wheel", "gear"}, "flywheel"),
    (r"\bpulleys?\b", {"cylinder", "wheel", "gear", "tube"}, "pulley"),
    (r"\bplanetary\b|\bepicyclic\b", {"gear", "cylinder"}, "planetary"),
    (r"\b(?:brake (?:discs?|disks?|rotors?)|disc rotors?)\b", {"cylinder", "tube", "wheel"}, "brakedisc"),
    (r"\b(?:compressor|turbine)\b(?!.*\b(?:casing|case|housing|hall|shaft|blades?|scroll)\b)", {"finned", "cylinder"}, "stages"),
    (r"\bimpellers?\b", {"blades", "cylinder", "finned", "gear"}, "impeller"),
    (r"\b(?:housing|frame|casing|motor body)\b", {"finned"}, "casing"),
    (r"\b(?:radiator|intercooler|heat exchanger|condenser coil)\b(?!.*\b(?:cap|hose|fan|bracket)\b)", {"box", "panel"}, "radiator"),
    (r"\bheat ?sinks?\b", {"box", "panel"}, "heatsink"),
    (r"\b(?:battery |18650 )?cells?\b", {"cylinder"}, "cell"),
]
RULES = [(re.compile(pattern, re.I), shapes, shape) for pattern, shapes, shape in RULES]
COIL = re.compile(r"\b(?:windings?|coils?|copper)\b", re.I)
TURNING = re.compile(r"\b(?:rotor|armature)\b(?!.*\b(?:blades?|hub|shaft|brake|disc|disk)\b)", re.I)
MOTOR = re.compile(r"\b(?:stator|windings?|armature|field coils?)\b", re.I)


def _resized(part: dict, along: float, across: float) -> list[float]:
    axis = AXES[part["axis"]]
    return [size * (along if index == axis else across) for index, size in enumerate(part["size"])]


def _bore(part: dict, parts: list[dict]) -> float:
    """The width of the opening for a shaft, as a share of the part's own width."""
    axis = AXES[part["axis"]]
    across = [index for index in range(3) if index != axis]
    width = min(part["size"][index] for index in across)
    openings = [max(cut["size"][index] for index in across) for cut in part.get("cuts", []) if cut["round"] and cut["axis"] == part["axis"] and not any(abs(cut["center"][index]) > 0.02 * width for index in across)]
    for other in parts:
        if other is part or other["shape"] != "shaft" or other["axis"] != part["axis"]:
            continue
        for mine in part["positions"][:1]:
            for spot in other["positions"]:
                reach = (other["size"][axis] + part["size"][axis]) / 2
                if all(abs(mine[index] - spot[index]) < 0.04 * width for index in across) and abs(mine[axis] - spot[axis]) < reach:
                    openings.append(max(other["size"][index] for index in across))
    fitting = [value / width for value in openings if value < 0.8 * width]
    return max(fitting) if fitting else 0.0


def _free(name: str, taken: set[str]) -> str:
    label, number = name, 2
    while label.casefold() in taken:
        label, number = f"{name} {number}", number + 1
    taken.add(label.casefold())
    return label


def detailed(parts: list[dict]) -> list[dict]:
    """The same plan with real machine parts. Call it once every part has its size and position."""
    taken, made = {part["name"].casefold() for part in parts}, []
    motor = any(part["shape"] == "windings" or MOTOR.search(part["name"]) for part in parts)
    for part in parts:
        part = {**part, "bore": _bore(part, parts)}
        name = part["name"]
        if part["shape"] == "windings":
            coils = bool(COIL.search(name))
            slots = max(6, min(int(part.get("detail") or 12), 24))
            # The coil ends stand out of the steel core on both sides.
            core = {**part, "shape": "stator", "material": "steel", "size": _resized(part, 0.74, 1), "detail": slots}
            copper = {**part, "shape": "coils", "material": "copper", "size": _resized(part, 1, 0.88), "detail": slots, "cuts": []}
            extra = {"evidence": [], "sourced_dimensions": []}
            if coils:
                made += [copper, {**core, **extra, "name": _free("Stator core" if "stator core" not in taken else f"{name} core", taken), "role": "Stack of thin steel sheets that guides the magnetic field.", "target": name}]
            else:
                made += [core, {**copper, **extra, "name": _free(f"{name} windings", taken), "role": "Copper coils around the steel teeth. Current in them makes the magnetic field.", "target": name}]
            continue
        if motor and TURNING.search(name) and part["shape"] in {"finned", "cylinder", "windings"}:
            # The words in brackets are left out when FORM decides what turns, so these bars turn with their rotor.
            bars = max(12, min(2 * int(part.get("detail") or 10), 32))
            made += [
                {**part, "shape": "rotorcore", "material": "steel", "size": _resized(part, 0.84, 1), "detail": bars},
                {**part, "name": _free(f"{name} (bars and end rings)", taken), "shape": "rotorcage", "material": "aluminium", "size": _resized(part, 1, 0.985), "detail": bars, "target": name, "evidence": [], "sourced_dimensions": [], "cuts": part["cuts"],
                 "role": "Metal bars joined by a ring at each end. The current induced in them turns the rotor."},
            ]
            continue
        for pattern, shapes, shape in RULES:
            if part["shape"] in shapes and pattern.search(name) and not (part.get("hollow") and shape != "bearing"):
                part["shape"] = shape
                break
        made.append(part)
    return made
