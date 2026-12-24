"""Place planned parts with contact rules. Pure arithmetic in millimetres; y is up, z faces the viewer."""

from __future__ import annotations

import math

AXES = {"x": 0, "y": 1, "z": 2}
FACES = {"above": (1, 1), "below": (1, -1), "left": (0, -1), "right": (0, 1), "front": (2, 1), "behind": (2, -1)}
ROUND = {"cylinder", "tube", "cone", "sphere", "dome", "torus", "gear", "blades", "cage", "coil", "windings", "wheel", "tire", "bolt", "shaft", "finned"}
HOLLOWABLE = {"box", "cylinder"}
# Shapes that already have open space in the middle: usable share of their width.
OPEN_CORE = {"tube": 0.78, "windings": 0.5, "torus": 0.5, "coil": 0.55, "cage": 0.9, "frame": 0.74, "lattice": 0.4, "tire": 0.7, "wheel": 0.15, "carbody": 0.7}
MAX_STRETCH = 0.94
HIDDEN_SIDE = {(1, -1): 1.8, (2, -1): 1.8, (0, -1): 1.15}


def _bounds(center: list[float], size: list[float]) -> tuple[list[float], list[float]]:
    return [c - s / 2 for c, s in zip(center, size)], [c + s / 2 for c, s in zip(center, size)]


def footprint(part: dict) -> list[float]:
    """Size of the whole group of copies."""
    lows, highs = zip(*(_bounds(position, part["size"]) for position in part["positions"]))
    return [max(high[i] for high in highs) - min(low[i] for low in lows) for i in range(3)]


def _shrink(part: dict, limits: list[float], reason: str) -> None:
    """Fit a part to its space. Only a size that was guessed may change quietly; a sourced one is reported."""
    before = list(part["size"])
    part["size"] = [min(size, limit) for size, limit in zip(before, limits)]
    if part["shape"] in ROUND:
        radial = [index for index in range(3) if index != AXES[part["axis"]]]
        width = min(part["size"][index] for index in radial)
        for index in radial:
            part["size"][index] = width
    if any(abs(new - old) > old * 0.005 for new, old in zip(part["size"], before)):
        part["adjusted"] = reason
        changed = {index for index in range(3) if abs(part["size"][index] - before[index]) > before[index] * 0.005}
        kept = [entry for entry in part.get("sourced_dimensions", []) if not changed & set(entry["indices"])]
        for entry in part.get("sourced_dimensions", []):
            if entry not in kept:
                part.setdefault("conflicts", []).append(f"Source gives {entry['dimension']} {entry['label']}, but {reason}.")
        part["sourced_dimensions"] = kept


def normalise_round(part: dict) -> None:
    if part["shape"] in ROUND:
        radial = [index for index in range(3) if index != AXES[part["axis"]]]
        sourced = [index for entry in part.get("sourced_dimensions", []) for index in entry["indices"] if index in radial]
        width = part["size"][sourced[0]] if sourced else sum(part["size"][index] for index in radial) / 2
        for index in radial:
            part["size"][index] = width


def _copies(part: dict, target: dict | None, center: list[float], span: list[float], axis: int) -> list[list[float]]:
    count, size = part["count"], part["size"]
    if count == 1:
        return [list(center)]
    if part["pattern"] == "corners" and count in {2, 4}:
        first, second = [index for index in range(3) if index != axis]
        # The corners of a round face lie on its circle, not on the square around it.
        reach = 0.92 if not target or target["shape"] not in ROUND else 0.66
        spots = []
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))[:: 1 if count == 4 else 2]:
            spot = list(center)
            spot[first] += a * max(0.0, span[first] - size[first]) / 2 * reach
            spot[second] += b * max(0.0, span[second] - size[second]) / 2 * reach
            spots.append(spot)
        return spots
    if part["pattern"] == "mirror" and count == 2:
        reach = max(size[0] * 0.55, (span[0] - size[0]) / 2 * 0.92)
        return [[center[0] + reach, *center[1:]], [center[0] - reach, *center[1:]]]
    if part["pattern"] in {"ring", "corners"}:
        first, second = [index for index in range(3) if index != axis]
        needed = max(size[first], size[second]) * 1.08 / (2 * math.sin(math.pi / count)) if count > 1 else 0
        available = max(0.0, min(span[first] - size[first], span[second] - size[second]) / 2 * 0.86)
        radius = max(needed, available)
        spots = []
        for index in range(count):
            angle = 2 * math.pi * (index + 0.5) / count
            spot = list(center)
            spot[first] += radius * math.cos(angle)
            spot[second] += radius * math.sin(angle)
            spots.append(spot)
        return spots
    choices = [index for index in range(3) if index != axis]
    along = max(choices, key=lambda index: span[index] / max(size[index], 1e-9))
    step = max(size[along] * 1.05, (span[along] * 0.94 - size[along]) / (count - 1))
    spots = []
    for index in range(count):
        spot = list(center)
        spot[along] += step * (index - (count - 1) / 2)
        spots.append(spot)
    return spots


def _group_center(part: dict) -> list[float]:
    lows, highs = zip(*(_bounds(position, part["size"]) for position in part["positions"]))
    return [(max(high[i] for high in highs) + min(low[i] for low in lows)) / 2 for i in range(3)]


def _fit_row(part: dict, span: list[float], free_axes: list[int]) -> None:
    """Shrink repeated parts that could not sit side by side in the space they were given."""
    if part["count"] == 1:
        return
    along = max(free_axes, key=lambda index: span[index] / max(part["size"][index], 1e-9))
    limit = span[along] * 0.94 / part["count"]
    if part["pattern"] == "row" and part["size"][along] > limit:
        factor = limit / part["size"][along]
        _shrink(part, [value * factor for value in part["size"]], f"{part['count']} copies had to fit side by side")


def solve(parts: list[dict], pack=None) -> None:
    """Give every part positions, hollow housings and openings. Parts must refer to earlier parts."""
    by_name = {part["name"]: part for part in parts}
    inside: dict[str, list[dict]] = {}
    for part in parts:
        part.update(positions=[], cuts=[], hollow=False, wall=0.0)
        normalise_round(part)
        if part["place"] == "inside":
            inside.setdefault(part["target"], []).append(part)

    faces: dict[tuple[str, str], list[dict]] = {}
    for part in parts:
        size, target = part["size"], by_name.get(part["target"])
        if part["place"] == "at":
            x, y, z = part["pos"]
            spots = [[x, y, z]]
            if part["count"] > 1 and part["pattern"] == "mirror":
                away = max(abs(x), size[0] * 0.55)
                spots = [[away, y, z], [-away, y, z]]
            elif part.get("spots"):
                spots = [list(spot) for spot in part["spots"]]
            elif part.get("ring_radius"):
                first, second = [index for index in range(3) if index != AXES[part["ring_axis"]]]
                spots = []
                for index in range(part["count"]):
                    angle = math.pi / 2 + 2 * math.pi * index / part["count"]
                    spot = [x, y, z]
                    spot[first] += part["ring_radius"] * math.cos(angle)
                    spot[second] += part["ring_radius"] * math.sin(angle)
                    spots.append(spot)
            elif part["count"] > 1:
                spots = _copies(part, None, [x, y, z], [value * part["count"] * 1.3 for value in size], AXES[part["axis"]] if part["pattern"] == "ring" else 1)
            part["positions"] = spots
        elif target is None:
            part["positions"] = _copies(part, None, [0.0, size[1] / 2, 0.0], [value * part["count"] * 1.2 for value in size], 1)
        elif part["place"] == "inside":
            if not part["positions"]:
                (pack or _pack)(target, inside[target["name"]])
        elif part["place"] in {"around", "through"}:
            _coaxial(part, target)
        else:
            axis, sign = FACES[part["place"]]
            span, center = footprint(target), _group_center(target)
            free = [index for index in range(3) if index != axis]
            _fit_row(part, span, free)
            key = (target["name"], part["place"])
            previous = faces.setdefault(key, [])
            anchor = list(center)
            anchor[axis] += sign * (span[axis] + part["size"][axis]) / 2
            part["positions"] = _copies(part, target, anchor, span, axis)
            if previous:
                _beside_or_beyond(part, previous, span, center, axis, sign, free)
            previous.append(part)

    lowest = min(position[1] - part["size"][1] / 2 for part in parts for position in part["positions"])
    for part in parts:
        for position in part["positions"]:
            position[1] -= lowest
        for cut in part["cuts"]:
            cut["center"][1] -= lowest


def _beside_or_beyond(part: dict, previous: list[dict], span: list[float], center: list[float], axis: int, sign: int, free: list[int]) -> None:
    """A second part on one face goes next to the first when there is room, and otherwise beyond it."""
    size = footprint(part)
    for index in sorted(free, key=lambda item: -span[item]):
        for direction in (1, -1):
            edge = max(direction * (_group_center(other)[index] - center[index]) + footprint(other)[index] / 2 for other in previous)
            offset = edge + size[index] / 2 + span[index] * 0.02
            if offset + size[index] / 2 <= span[index] / 2 * 1.02:
                for position in part["positions"]:
                    position[index] += direction * offset
                return
    reach = max(sign * _group_center(other)[axis] + footprint(other)[axis] / 2 for other in previous)
    shift = sign * (reach + size[axis] / 2) - _group_center(part)[axis]
    for position in part["positions"]:
        position[axis] += shift


def _row_axis(child: dict, interior: list[float], axis: int) -> int:
    """Rows run across the parts, never end to end: four towers stand side by side."""
    own = AXES[child["axis"]]
    choices = [index for index in (0, 2, 1) if index != own]
    return axis if axis != own else max(choices, key=lambda index: interior[index])


def _pack(target: dict, children: list[dict]) -> None:
    """Line children up inside a housing in list order, sharing its length."""
    outer = target["size"]
    axis = AXES[target["axis"]] if target["shape"] in ROUND else outer.index(max(outer))
    radial = [index for index in range(3) if index != axis]
    if target["shape"] in HOLLOWABLE:
        target["hollow"] = True
        target["wall"] = min(outer) * 0.05
        interior = [value - 2.4 * target["wall"] for value in outer]
        if target["shape"] == "cylinder":
            for index in radial:
                interior[index] *= 0.98
    else:
        share = OPEN_CORE.get(target["shape"], 0.6)
        if target["shape"] == "tire":  # matches the ring thickness drawn by tools/cad_builder.py
            radius = min(outer[index] for index in radial) / 2
            share = 0.985 - 2 * min(outer[axis] * 0.62, radius * 0.3) / radius
        interior = [value * (share if index in radial else 0.96) for index, value in enumerate(outer)]
        if target["shape"] not in OPEN_CORE:
            # A solid shape needs a real cavity, so the child is not buried in material.
            target["cuts"].append({"center": None, "size": list(interior), "axis": "xyz"[axis], "round": target["shape"] in ROUND})
    origin = target["positions"][0]
    for cut in target["cuts"]:
        if cut["center"] is None:
            cut["center"] = [0.0, 0.0, 0.0]
    reason = f"it had to fit inside {target['name']}"
    for child in children:
        limits = list(interior)
        if child["count"] > 1 and child["pattern"] == "ring":
            limits = [value * (0.36 if index in radial else 1) for index, value in enumerate(interior)]
        elif child["count"] > 1:
            along = _row_axis(child, interior, axis)
            limits[along] = interior[along] * 0.94 / child["count"] * (0.8 if along == axis else 1)
        if child["shape"] not in ROUND and target["shape"] in ROUND and child["count"] == 1:
            # A square block inside a round bore is limited by its diagonal.
            diagonal = math.hypot(*(min(child["size"][index], interior[index]) for index in radial))
            if diagonal > interior[radial[0]]:
                factor = interior[radial[0]] / diagonal
                for index in radial:
                    limits[index] = min(child["size"][index], interior[index]) * factor
        _shrink(child, limits, reason)
    used = lambda child: child["size"][axis] * (child["count"] * 1.2 if child["count"] > 1 and child["pattern"] == "row" and _row_axis(child, interior, axis) == axis else 1)
    total = sum(used(child) for child in children)
    room = interior[axis] * MAX_STRETCH
    if total > room:
        for child in children:
            limits = list(child["size"])
            limits[axis] *= room / total
            if child["shape"] in ROUND and "xyz"[axis] != child["axis"]:
                limits = [value * room / total for value in child["size"]]
            _shrink(child, limits, reason)
        total = sum(used(child) for child in children)
    gap = (interior[axis] - total) / (len(children) + 1)
    # Vertical housings fill from the bottom up; others from the back to the front.
    cursor = -interior[axis] / 2 + gap
    for child in children:
        center = list(origin)
        length = used(child)
        center[axis] += cursor + length / 2
        cursor += length + gap
        if length > child["size"][axis] * 1.01:
            step = length / child["count"]
            child["positions"] = [[value + (step * (index - (child["count"] - 1) / 2) if i == axis else 0.0) for i, value in enumerate(center)] for index in range(child["count"])]
        else:
            child["positions"] = _copies(child, target, center, interior, axis)


def _coaxial(part: dict, target: dict) -> None:
    """Shafts pass through a bored target; sleeves are bored to clear what they surround."""
    axis = AXES[part["axis"]]
    radial = [index for index in range(3) if index != axis]
    center = _group_center(target)
    span = footprint(target)
    if part["place"] == "through":
        limits = [value if index == axis else span[index] * 0.7 for index, value in enumerate(part["size"])]
        _shrink(part, limits, f"it had to pass through {target['name']}")
        part["positions"] = _copies(part, target, center, span, axis)
        for origin in target["positions"]:
            for position in part["positions"]:
                target["cuts"].append({"center": [a - b for a, b in zip(position, origin)], "size": [value * 1.03 if index in radial else max(span[index], value) for index, value in enumerate(part["size"])], "axis": part["axis"], "round": part["shape"] in ROUND})
            break
        return
    if part["count"] == 1 or part["pattern"] == "row":
        inner = max(target["size"][index] for index in radial)
        for index in radial:
            if part["size"][index] < inner * 1.12:
                part["size"][index] = inner * 1.3
                part["adjusted"] = f"it had to surround {target['name']}"
        bore = [inner * 1.02 if index in radial else part["size"][index] * 1.1 for index in range(3)]
        part["cuts"].append({"center": [0.0, 0.0, 0.0], "size": bore, "axis": part["axis"], "round": target["shape"] in ROUND})
    if part["count"] == 1:
        part["positions"] = [center]
    elif part["pattern"] == "row":
        length = span[axis]
        step = max(part["size"][axis] * 1.05, (length * 0.72 - part["size"][axis]) / (part["count"] - 1))
        part["positions"] = [[center[i] + (step * (index - (part["count"] - 1) / 2) if i == axis else 0.0) for i in range(3)] for index in range(part["count"])]
    else:
        wide = [span[index] + 2.4 * part["size"][index] if index in radial else span[index] for index in range(3)]
        part["positions"] = _copies(part, target, center, wide, axis)


def scale_all(parts: list[dict], factor: float) -> None:
    for part in parts:
        part["size"] = [value * factor for value in part["size"]]
        part["pos"] = [value * factor for value in part.get("pos", (0, 0, 0))]
        part["ring_radius"] = part.get("ring_radius", 0) * factor
        if part.get("spots"):
            part["spots"] = [[value * factor for value in spot] for spot in part["spots"]]


def overall_size(parts: list[dict]) -> list[float]:
    lows, highs = zip(*(_bounds(position, part["size"]) for part in parts for position in part["positions"]))
    return [max(high[i] for high in highs) - min(low[i] for low in lows) for i in range(3)]


def explode_vectors(boxes: list[tuple[list[float], list[float]]], parents: list[int | None] | None = None) -> list[list[float]]:
    """Offsets that separate every part's bounding box from the rest, keeping the assembly order.

    boxes are (center, size). Larger parts stay near home; smaller and enclosed parts move clear.
    """
    lows, highs = zip(*(_bounds(center, size) for center, size in boxes))
    middle = [(max(high[i] for high in highs) + min(low[i] for low in lows)) / 2 for i in range(3)]
    extent = [max(high[i] for high in highs) - min(low[i] for low in lows) for i in range(3)]
    margin = max(extent) * 0.025
    order = sorted(range(len(boxes)), key=lambda index: -math.prod(boxes[index][1]))
    placed: list[tuple[list[float], list[float]]] = []
    result: list[list[float]] = [[0.0, 0.0, 0.0] for _ in boxes]
    for index in order:
        center, size = boxes[index]
        away = [center[i] - middle[i] for i in range(3)]
        candidates = []
        for axis in range(3):
            for sign in (1, -1):
                offset = [value * 0.35 for value in away]
                for _ in range(len(placed) + 1):
                    spot = [center[i] + offset[i] for i in range(3)]
                    blockers = [other for other in placed if all(abs(spot[i] - other[0][i]) < (size[i] + other[1][i]) / 2 + margin * 0.98 for i in range(3))]
                    if not blockers:
                        break
                    edge = max(sign * other[0][axis] + other[1][axis] / 2 for other in blockers)
                    offset[axis] = sign * (edge + size[axis] / 2 + margin) - center[axis]
                travel = math.dist(offset, (0, 0, 0))
                # Prefer the direction a part already leans, and avoid the sides the viewer cannot see.
                lean = sign * away[axis] / max(extent)
                candidates.append((travel * (1.0 - 0.5 * lean) * HIDDEN_SIDE.get((axis, sign), 1.0), offset))
        offset = min(candidates, key=lambda item: item[0])[1]
        result[index] = offset
        placed.append(([center[i] + offset[i] for i in range(3)], size))
    return result
