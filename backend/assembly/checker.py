"""Check a laid-out assembly for clashing, buried, crushed or floating parts, and repair it.

Works on axis-aligned boxes in millimetres, so it is quick and deliberately conservative. It
only moves or resizes estimated parts. A sourced size is never changed without a note.
"""

from __future__ import annotations

import math
import re

from . import layout

AXES, FACES, ROUND = layout.AXES, layout.FACES, layout.ROUND
OPENING = re.compile(r"\b(slots?|openings?|vents?|holes?|ports?|grilles?)$", re.I)
FLAT = re.compile(r"\b(door|panel|cover|lid|display|screen|keypad|badge|label|faceplate|window)$", re.I)
FACING = re.compile(r"\b(door|control panel|display|screen|keypad|faceplate)$", re.I)
CRUSHED = 0.7  # a part squeezed below this share of its planned size is packed again
CLEAR = 0.004  # clearance, as a share of the whole object


def remember(parts: list[dict]) -> None:
    """Keep the planned sizes. Solving shrinks parts, and scaling solves several times."""
    for part in parts:
        part["wanted"] = list(part["size"])


def restore(parts: list[dict]) -> None:
    """Undo earlier shrinking while keeping the scale that the main body ended up with."""
    root = parts[0]
    factor = math.prod(now / before for now, before in zip(root["size"], root["wanted"])) ** (1 / 3)
    for part in parts[1:]:
        part["size"] = [value * factor for value in part["wanted"]]


def prepare(parts: list[dict]) -> list[str]:
    """Correct plans that cannot be right: discs on edge, doors as deep as the oven, solid "slots"."""
    notes = []
    by_name = {part["name"]: part for part in parts}
    for part in parts:
        target = by_name.get(part["target"])
        if _face_round_way(part):
            notes.append(f"{part['name']} was turned to match its size.")
        if target and part["place"] in FACES and FLAT.search(part["name"]):
            if FACING.search(part["name"]) and target is parts[0] and part["place"] in {"above", "below", "behind"}:
                part["place"] = "front"
                notes.append(f"{part['name']} was moved to the front.")
            axis = FACES[part["place"]][0]
            limit = target["size"][axis] * 0.06
            if part["size"][axis] > limit and not any(entry for entry in part.get("sourced_dimensions", [])):
                part["size"][axis] = limit
                notes.append(f"{part['name']} was made thin enough for its place.")
        if not OPENING.search(part["name"]) or not target or part.get("sourced_dimensions"):
            continue
        if re.search(r"\b(bread|toast)", part["name"], re.I):
            part["place"] = "above"  # toast goes in from the top
        if part["place"] not in FACES:
            continue
        axis, sign = FACES[part["place"]]
        cover = next((other for other in parts if other is not part and other["target"] == target["name"] and other["place"] == part["place"] and not OPENING.search(other["name"])
                      and all(other["size"][index] >= target["size"][index] * 0.6 for index in range(3) if index != axis) and parts.index(other) < parts.index(part)), None)
        if cover:
            part["target"], target = cover["name"], cover
        first, second = [index for index in range(3) if index != axis]
        size = part["size"]
        if re.search(r"\b(bread|toast)", part["name"], re.I):
            long, short = (first, second) if target["size"][first] >= target["size"][second] else (second, first)
            size[long], size[short] = target["size"][long] * 0.72, target["size"][short] * 0.2
        for index in (first, second):
            size[index] = min(size[index], target["size"][index] * 0.85)
        size[axis] = max(min(size[first], size[second]) * 0.12, min(target["size"]) * 0.02)
        part.update(shape="frame", axis="xyz"[axis], opening=[axis, sign], detail=0)
        notes.append(f"{part['name']} became a real opening in {target['name']}.")
    return notes


def _face_round_way(part: dict) -> bool:
    """A 480 x 50 x 480 turntable turns about y, whatever axis the plan gave it."""
    if part["shape"] not in ROUND - {"sphere", "dome"}:
        return False
    alike = lambda axis: min(pair := [part["size"][index] for index in range(3) if index != axis]) / max(pair)
    best = max(range(3), key=alike)
    if alike(AXES[part["axis"]]) < 0.6 and alike(best) > 0.85:
        part["axis"] = "xyz"[best]
        return True
    return False


def pack(target: dict, children: list[dict]) -> None:
    """Line parts up as before. When that crushes them, stack them in rows and layers instead."""
    before = [list(child["size"]) for child in children]
    saved = [{key: child.get(key) for key in ("adjusted", "conflicts", "sourced_dimensions")} for child in children]
    layout._pack(target, children)
    if len(children) < 2 or min(now / planned for child, size in zip(children, before) for now, planned in zip(child["size"], size)) >= CRUSHED:
        return
    lined_up = [(child["size"], child["positions"]) for child in children]
    kept = sum(math.prod(child["size"]) ** (1 / 3) for child in children)
    for child, size, old in zip(children, before, saved):
        child["size"] = list(size)
        for key, value in old.items():
            child.pop(key, None) if value is None else child.__setitem__(key, value)
    if _stack(target, children) and sum(math.prod(child["size"]) ** (1 / 3) for child in children) > kept:
        return
    for child, (size, positions) in zip(children, lined_up):
        child["size"], child["positions"] = size, positions


def _room(target: dict) -> list[float]:
    outer = target["size"]
    axis = AXES[target["axis"]] if target["shape"] in ROUND else -1
    share = 0.94 if target.get("hollow") else layout.OPEN_CORE.get(target["shape"], 0.6)
    walls = 2.4 * target.get("wall", 0)
    # A round housing gives the square that fits inside its bore.
    return [(value - walls) * (0.95 if index == axis else share * (0.7 if axis >= 0 else 1)) for index, value in enumerate(outer)]


def _block(child: dict, scale: float) -> tuple[list[float], int]:
    """Size of a part with its copies side by side, and the direction the copies run."""
    size = [value * scale for value in child["size"]]
    if child["count"] == 1:
        return size, 0
    along = min((index for index in range(3) if index != AXES[child["axis"]]), key=lambda index: size[index])
    size[along] *= child["count"] * 1.15
    return size, along


def _stack(target: dict, children: list[dict]) -> bool:
    room = _room(target)
    origin = target["positions"][0]
    for child in children:  # one oversized part must not shrink all the others
        limit = min(1.0, *(space * 0.8 / size for space, size in zip(room, _block(child, 1)[0])))
        if limit < 1:
            layout._shrink(child, [value * limit for value in child["size"]], f"it had to fit inside {target['name']}")
    order = sorted(children, key=lambda child: -math.prod(_block(child, 1)[0]))
    scale = 1.0
    while scale > 0.15:
        spots = _place(room, [_block(child, scale)[0] for child in order])
        if spots:
            break
        scale *= 0.93
    else:
        return False
    if scale < 1:
        for child in children:
            layout._shrink(child, [value * scale for value in child["size"]], f"it had to fit inside {target['name']}")
    high = [max(spot[i] + _block(child, 1)[0][i] for spot, child in zip(spots, order)) for i in range(3)]
    for child, spot in zip(order, spots):
        block, along = _block(child, 1)
        # Rest on the floor of the housing and share the spare width and depth evenly.
        center = [origin[i] - room[i] / 2 + spot[i] + block[i] / 2 + (0 if i == 1 else (room[i] - high[i]) / 2) for i in range(3)]
        step = child["size"][along] * 1.15
        child["positions"] = [[value + (step * (index - (child["count"] - 1) / 2) if i == along else 0) for i, value in enumerate(center)] for index in range(child["count"])]
    return True


def _place(room: list[float], blocks: list[list[float]]) -> list[list[float]] | None:
    """Put each block at the lowest, then rearmost free corner."""
    margin = min(room) * 0.02
    placed: list[tuple[list[float], list[float]]] = []
    corners = [[0.0, 0.0, 0.0]]
    for block in blocks:
        fits = [corner for corner in corners if all(corner[i] + block[i] <= room[i] + 1e-6 for i in range(3))
                and not any(all(corner[i] < spot[i] + size[i] + margin * 0.99 and spot[i] < corner[i] + block[i] + margin * 0.99 for i in range(3)) for spot, size in placed)]
        if not fits:
            return None
        best = min(fits, key=lambda corner: (round(corner[1], 3), corner[2], corner[0]))
        placed.append((best, block))
        for axis in range(3):
            corner = list(best)
            corner[axis] += block[axis] + margin
            corners.append(corner)
            # Also slide the new corner back to each wall, so gaps beside short parts are used.
            corners.extend([[0.0 if i == other else value for i, value in enumerate(corner)] for other in range(3) if other != axis])
    return [spot for spot, _ in placed]


def _boxes(part: dict):
    return [layout._bounds(position, part["size"]) for position in part["positions"]]


def _depth(a: dict, b: dict) -> float:
    """How far two parts run into each other, along the easiest way out. 0 means clear."""
    return max(0.0, *(min(min(high_a[i], high_b[i]) - max(low_a[i], low_b[i]) for i in range(3)) for low_a, high_a in _boxes(a) for low_b, high_b in _boxes(b)))


def _gap(a: dict, b: dict) -> float:
    return min(math.hypot(*(max(0.0, low_a[i] - high_b[i], low_b[i] - high_a[i]) for i in range(3))) for low_a, high_a in _boxes(a) for low_b, high_b in _boxes(b))


def _chain(part: dict, by_name: dict) -> list[str]:
    names = []
    while part and part["target"] and part["target"] not in names:
        names.append(part["target"])
        part = by_name.get(part["target"])
    return names


def _housed(part: dict, by_name: dict) -> str:
    """The nearest part that encloses this one, or an empty string for outer parts."""
    while part:
        if part["place"] == "inside":
            return part["target"]
        part = by_name.get(part["target"])
    return ""


def _may_touch(a: dict, b: dict, by_name: dict) -> bool:
    """Overlapping boxes that are meant to be: a housing and its contents, a shaft and its bore."""
    for one, other in ((a, b), (b, a)):
        if one["place"] in {"around", "through"} or one.get("opening"):
            return True
        if other["name"] in _chain(one, by_name) and _housed(one, by_name) and (other.get("hollow") or other["cuts"] or other["shape"] in layout.OPEN_CORE):
            return True
        if other["shape"] in layout.OPEN_CORE and other["shape"] not in {"wheel", "lattice"} and all(size < outer * layout.OPEN_CORE[other["shape"]] for i, (size, outer) in enumerate(zip(one["size"], other["size"])) if i != AXES[other["axis"]]):
            return True  # it sits in the open middle
    return False


def _whole(parts: list[dict]) -> float:
    return max(layout.overall_size(parts))


def check(parts: list[dict]) -> list[dict]:
    """Every problem found, as {kind, part, other, amount in mm}."""
    by_name = {part["name"]: part for part in parts}
    slack = _whole(parts) * CLEAR
    found = []
    for index, part in enumerate(parts):
        for other in parts[:index]:
            depth = _depth(part, other)
            if depth > max(slack, min(*part["size"], *other["size"]) * 0.12) and not _may_touch(part, other, by_name):
                found.append({"kind": "overlap", "part": part["name"], "other": other["name"], "amount": depth})
        target = by_name.get(part["target"])
        if target and part["place"] == "inside":
            out = max(max(target_low[i] - low[i], high[i] - target_high[i]) for low, high in _boxes(part) for target_low, target_high in _boxes(target)[:1] for i in range(3))
            if out > slack:
                found.append({"kind": "outside", "part": part["name"], "other": target["name"], "amount": out})
        elif len(parts) > 1 and not _housed(part, by_name):
            gap = min(_gap(part, other) for other in parts if other is not part)
            if gap > slack:
                found.append({"kind": "floating", "part": part["name"], "other": part["target"], "amount": gap})
    return found


def _family(part: dict, parts: list[dict]) -> list[dict]:
    """The part and everything mounted on it or in it."""
    names, result = {part["name"]}, [part]
    for other in parts:
        if other["target"] in names and other["name"] not in names:
            names.add(other["name"])
            result.append(other)
    return result


def _move(group: list[dict], axis: int, distance: float) -> None:
    for part in group:
        for position in part["positions"]:
            position[axis] += distance


def _clashes(group: list[dict], parts: list[dict], by_name: dict) -> float:
    names = {part["name"] for part in group}
    return sum(_depth(part, other) for part in group for other in parts if other["name"] not in names and not _may_touch(part, other, by_name))


def _separate(part: dict, other: dict, parts: list[dict], by_name: dict) -> bool:
    """Slide one part clear by the shortest way that makes things better and keeps it attached."""
    group = _family(part, parts)
    if other in group:
        return False
    before, target = _clashes(group, parts, by_name), by_name.get(part["target"])
    margin = _whole(parts) * CLEAR * 0.25
    low, high = [min(low[i] for low, _ in _boxes(part)) for i in range(3)], [max(high[i] for _, high in _boxes(part)) for i in range(3)]
    options = []
    for axis in range(3):
        for sign in (1, -1):
            distance = max(high_b[axis] - low[axis] for _, high_b in _boxes(other)) if sign > 0 else max(high[axis] - low_b[axis] for low_b, _ in _boxes(other))
            step = sign * (distance + margin)
            _move(group, axis, step)
            after = _clashes(group, parts, by_name)
            loose = _gap(part, target) if target else 0.0
            _move(group, axis, -step)
            if after < before * 0.6:
                options.append((after + 2 * loose + abs(step) * 0.25, axis, step))
    if not options:
        return False
    _, axis, step = min(options)
    _move(group, axis, step)
    return True


def _bring_in(part: dict, home: dict, parts: list[dict]) -> bool:
    """Shift copies that stick out of their housing back inside it."""
    low, high = _boxes(home)[0]
    moves = [[max(low[i] - a[i], 0.0) - max(b[i] - high[i], 0.0) if part["size"][i] <= high[i] - low[i] else 0.0 for i in range(3)] for a, b in _boxes(part)]
    if part["count"] == 1:
        for axis in range(3):
            _move(_family(part, parts), axis, moves[0][axis])
    else:
        for position, move in zip(part["positions"], moves):
            for axis in range(3):
                position[axis] += move[axis]
    return any(any(abs(value) > 1e-6 for value in move) for move in moves)


def _tile(parts: list[dict], by_name: dict) -> None:
    """Flat parts that share one face sit side by side: a door next to its control panel."""
    faces: dict[tuple[str, str], list[dict]] = {}
    for part in parts:
        if part["place"] in FACES and part["count"] == 1 and FLAT.search(part["name"]) and part["target"]:
            faces.setdefault((part["target"], part["place"]), []).append(part)
    for (name, place), group in faces.items():
        target, (axis, sign) = by_name[name], FACES[place]
        free = [index for index in range(3) if index != axis]
        along = max(free, key=lambda index: target["size"][index])
        room = target["size"][along] * 0.98
        if len(group) < 2 or len(group) > 4:
            continue
        shares = [0.3 if re.search(r"control|display|keypad|badge|label", part["name"], re.I) else 1.0 for part in group]
        order = sorted(zip(shares, group), key=lambda item: -item[0])
        cursor = target["positions"][0][along] - room / 2
        for share, part in order:
            before = list(part["positions"][0])
            width = room * share / sum(shares)
            if part["size"][along] > width * 0.97:
                layout._shrink(part, [width * 0.97 if index == along else value for index, value in enumerate(part["size"])], "it shares one face with another part")
            spot = list(before)
            spot[along] = cursor + width / 2
            spot[axis] = target["positions"][0][axis] + sign * (target["size"][axis] + part["size"][axis]) / 2
            cursor += width
            for index in range(3):
                _move(_family(part, parts), index, spot[index] - before[index])


def _bore(parts: list[dict], by_name: dict) -> None:
    """Drill every part that a shaft passes through, not only the one it was planned for."""
    for shaft in parts:
        if shaft["place"] != "through" or shaft["count"] != 1:
            continue
        axis = AXES[shaft["axis"]]
        radial = [index for index in range(3) if index != axis]
        spot = shaft["positions"][0]
        for other in parts:
            if other is shaft or other["count"] != 1 or other["name"] == shaft["target"] or other.get("opening") or _depth(shaft, other) <= 0:
                continue
            place = other["positions"][0]
            if all(shaft["size"][i] < other["size"][i] * 0.8 and abs(spot[i] - place[i]) + shaft["size"][i] / 2 < other["size"][i] / 2 for i in radial):
                size = [value * 1.03 for value in shaft["size"]]
                other["cuts"].append({"center": [a - b for a, b in zip(spot, place)], "size": size, "axis": shaft["axis"], "round": True})


def _open(parts: list[dict]) -> None:
    """Cut each opening through its panel and the wall behind it."""
    for part in parts:
        if not part.get("opening"):
            continue
        axis, sign = part["opening"]
        target = next(other for other in parts if other["name"] == part["target"])
        behind = next((other for other in parts if other["name"] == target["target"]), None) if not target.get("hollow") else None
        for hit in filter(None, (target, behind)):
            wall = hit["wall"] * 1.5 if hit.get("hollow") else hit["size"][axis]
            if hit is behind and not hit.get("hollow"):
                continue
            face = hit["positions"][0][axis] + sign * hit["size"][axis] / 2
            for spot in part["positions"]:
                size = [value * 0.8 for value in part["size"]]
                size[axis] = wall * 2.1
                center = [a - b for a, b in zip(spot, hit["positions"][0])]
                center[axis] = face - hit["positions"][0][axis]
                hit["cuts"].append({"center": center, "size": size, "axis": "xyz"[axis], "round": False})


def repair(parts: list[dict], rounds: int = 24) -> dict:
    """Fix what can be fixed on a solved layout, and report what was found, fixed and left."""
    by_name = {part["name"]: part for part in parts}
    first = check(parts)
    _tile(parts, by_name)
    stuck: set[tuple] = set()
    for _ in range(rounds):
        issues = sorted((issue for issue in check(parts) if (issue["kind"], issue["part"], issue["other"]) not in stuck), key=lambda issue: -issue["amount"])
        if not issues:
            break
        issue = issues[0]
        part, other = by_name[issue["part"]], by_name.get(issue["other"])
        done = False
        if issue["kind"] == "overlap":
            # Move the smaller part first. The main body stays where it is.
            pair = sorted((item for item in (part, other) if item is not parts[0]), key=lambda item: math.prod(item["size"]))
            done = any(_separate(item, other if item is part else part, parts, by_name) for item in pair)
        elif issue["kind"] == "floating":
            near = min((item for item in parts if item is not part), key=lambda item: _gap(part, item))
            group = _family(part, parts)
            moves = []
            for axis in range(3):
                low, high = zip(*(( low[axis], high[axis]) for low, high in _boxes(part)))
                low_b, high_b = zip(*((low[axis], high[axis]) for low, high in _boxes(near)))
                moves.append(min(high_b) - min(low) if min(low) > max(high_b) else min(low_b) - max(high) if max(high) < min(low_b) else 0.0)
            before = _clashes(group, parts, by_name)
            if near not in group:
                for axis, distance in enumerate(moves):
                    _move(group, axis, distance)
                done = _clashes(group, parts, by_name) <= before + 1e-6
                if not done:
                    for axis, distance in enumerate(moves):
                        _move(group, axis, -distance)
        elif issue["kind"] == "outside":
            done = _bring_in(part, other, parts)
        if not done:
            stuck.add((issue["kind"], issue["part"], issue["other"]))
    _bore(parts, by_name)
    _open(parts)
    lowest = min(low[1] for part in parts for low, _ in _boxes(part))
    for part in parts:
        for position in part["positions"]:
            position[1] -= lowest
    left = check(parts)
    return {"found": len(first), "fixed": max(0, len(first) - len(left)), "left": [describe(issue) for issue in left[:6]]}


def describe(issue: dict) -> str:
    if issue["kind"] == "overlap":
        return f"{issue['part']} still overlaps {issue['other']}."
    if issue["kind"] == "outside":
        return f"{issue['part']} sticks out of {issue['other']}."
    return f"{issue['part']} is not touching another part."
