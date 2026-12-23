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
    (r"\b(?:shaft seals?|mechanical seals?|oil seals?|bushings?|bush)$", {"cylinder", "tube", "torus"}, "sleeve"),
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


# What sits on a shaft, by how near it is to the middle of the machine. Bearings go to the ends.
CARRIED = [
    (re.compile(r"\b(?:impellers?|rotor|armature|turbine wheel|fly ?wheel)$", re.I), 0), (re.compile(r"\b(?:shaft seals?|mechanical seals?|oil seals?|bushings?|bush|collar)$", re.I), 1),
    (re.compile(r"\b(?:bearings?)$", re.I), 2),
]


def _carried(part: dict) -> int | None:
    return next((order for pattern, order in CARRIED if pattern.search(part["name"]) and part["shape"] in ROUND), None)


def _turned(part: dict, axis: str) -> None:
    """Point a round part along another axis and keep its own length and width."""
    size, old, new = part["size"], AXES[part["axis"]], AXES[axis]
    size[old], size[new] = size[new], size[old]
    part["axis"] = axis


def one_shaft(parts: list[dict]) -> dict | None:
    """The only shaft of a machine with something on it. With two or more shafts, no rule can tell what sits where."""
    shafts = [part for part in parts if part["shape"] == "shaft" and part["count"] == 1 and re.search(r"\bshaft$", part["name"], re.I)]
    return shafts[0] if len(shafts) == 1 and any(_carried(part) == 0 and part["count"] == 1 for part in parts) else None


def point_along(parts: list[dict]) -> None:
    """Before the layout is solved: the shaft and all that turns on it point the same way. Small models often cross them."""
    shaft = one_shaft(parts)
    if not shaft:
        return
    main = next(part for part in parts if _carried(part) == 0 and part["count"] == 1)
    longest = max(range(3), key=lambda index: shaft["size"][index])
    shaft["axis"] = "xyz"[longest]
    _turned(shaft, main["axis"])
    thick = sorted(shaft["size"])[1]
    axis = AXES[main["axis"]]
    for part in parts:
        order = _carried(part)
        if order is None or part is main:
            continue
        _turned(part, main["axis"])
        if part["sourced_dimensions"] if "sourced_dimensions" in part else False:
            continue
        # A ring round a shaft is wider than the shaft and not much longer than it is wide.
        width = thick * (2.2 if order == 2 else 1.7)
        part["size"] = [min(part["size"][index], width * 0.45) if index == axis else width for index in range(3)]


def line_up(parts: list[dict]) -> None:
    """After the layout is solved: thread them on the shaft, bearings at its ends, with none inside another."""
    shaft = one_shaft(parts)
    if not shaft:
        return
    axis = AXES[shaft["axis"]]
    centre, half = shaft["positions"][0], shaft["size"][axis] / 2
    carried = sorted((part for part in parts if _carried(part) is not None and part["axis"] == shaft["axis"]), key=_carried)
    main = next((part for part in carried if _carried(part) == 0 and part["count"] == 1), None)
    if main is None:
        return
    house = next((part for part in parts if part["name"] == main["target"] and part.get("hollow")), None)
    room = min(half, house["size"][axis] / 2 - 2 * house["wall"]) if house else half
    at = lambda along: [centre[index] + along if index == axis else centre[index] for index in range(3)]
    middle = max(-room * 0.35, min(room * 0.35, main["positions"][0][axis] - centre[axis]))
    main["size"][axis] = min(main["size"][axis], room * 0.9, 0.6 * min(value for index, value in enumerate(main["size"]) if index != axis) if re.search("impeller", main["name"], re.I) else room * 2)
    main["positions"], main["cuts"] = [at(middle)], []
    side, reach = 1, {1: middle + main["size"][axis] / 2, -1: middle - main["size"][axis] / 2}
    for part in carried:
        if part is main:
            continue
        places, long = [], part["size"][axis]
        for _ in range(part["count"]):
            if _carried(part) == 2:  # as far apart as the housing allows
                spot = side * max(abs(reach[side]) + long * 0.6, min(room - long * 0.6, half - long))
            else:
                spot = reach[side] + side * long * 0.6
                reach[side] = spot + side * long * 0.5
            places.append(at(spot))
            side = -side
        part["positions"], part["cuts"] = places, []


GLASS = ((0.984, 0.31, 0.557), (0.0, 0.275, -0.1125))  # the box round all the panes, and its middle, as shares of the body
# What every car, van or cab body carries: name, words that show the plan has it already, material, role, size and place as shares of the body.
CAR_PARTS = [
    ("Windows", r"window|windscreen|windshield|glass", "glass", "Clear panes that keep wind and rain out.", None, None),
    ("Headlights", r"head ?(?:light|lamp)", "glass", "Light the road ahead.", (0.2, 0.1, 0.012), (0.36, -0.19, 0.5)),
    ("Tail lights", r"(?:tail|rear|brake) ?(?:light|lamp)", "glass", "Show drivers behind where the car is and when it brakes.", (0.16, 0.12, 0.012), (0.37, -0.06, -0.5)),
]


def _fitted_out(body: dict, taken: set[str]) -> list[dict]:
    made = []
    for name, known, material, role, share, spot in CAR_PARTS:
        if any(re.search(known, other) for other in taken):
            continue
        extra = {**body, "name": _free(name, taken), "material": material, "colour": "natural", "role": role, "target": body["name"], "evidence": [], "sourced_dimensions": [], "cuts": [], "bore": None, "hollow": None, "count": 1, "pattern": "single"}
        centre = body["positions"][0]
        if share is None:
            extra |= {"shape": "carglass", "body": list(body["size"]), "size": [size * part for size, part in zip(body["size"], GLASS[0])], "positions": [[at + size * part for at, size, part in zip(centre, body["size"], GLASS[1])]]}
        else:
            extra |= {"shape": "box", "size": [size * part for size, part in zip(body["size"], share)], "count": 2, "pattern": "mirror"}
            extra["positions"] = [[at + side * size * part if index == 0 else at + size * part for index, (at, size, part) in enumerate(zip(centre, body["size"], spot))] for side in (1, -1)]
        made.append(extra)
    return made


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
        if part["shape"] == "carbody":
            made += [part, *_fitted_out(part, taken)]
            continue
        for pattern, shapes, shape in RULES:
            if part["shape"] in shapes and pattern.search(name) and not (part.get("hollow") and shape != "bearing"):
                part["shape"] = shape
                break
        made.append(part)
    return made
