"""The outlines that make a part look like itself, instead of a box or a cylinder.

An outline is one of four ways of making a solid: turned on a lathe, bent along a line, lofted through
cross-sections, or cut from a flat sheet. It is a few numbers from 0 to 100 inside the part's own space.
templates.txt and pieces.txt are written in this form, checked() reads it, and tools/cad_builder.py draws it.
No code comes from the local model, and an outline can never move a part or change its size.
"""

from __future__ import annotations

import math

WAYS = ["turned", "bent", "lofted", "flat"]
OPEN = ["closed", "top", "bottom", "both", "shell"]  # shell = closed and hollow
POINTS = 40


def _stretched(values: list[float]) -> list[float]:
    low, high = min(values), max(values)
    return [(value - low) / (high - low) for value in values] if high - low > 1e-6 else []


def _numbers(points: object, count: int, most: int = POINTS) -> list[list[float]]:
    result: list[list[float]] = []
    for point in points if isinstance(points, list) else []:
        try:
            values = [min(100.0, max(0.0, float(value))) for value in point[:count]]
        except (TypeError, ValueError):
            continue
        if len(values) == count and all(map(math.isfinite, values)) and (not result or values != result[-1]):
            result.append(values)
    return result[:most]


def _crosses(points: list[list[float]]) -> bool:
    """Whether an outline runs through itself, which gives no solid."""
    turn = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    edges = list(zip(points, points[1:] + points[:1]))
    return any(turn(*first, second[0]) * turn(*first, second[1]) < 0 and turn(*second, first[0]) * turn(*second, first[1]) < 0
               for index, first in enumerate(edges) for second in edges[index + 2:])


def checked(answer: dict) -> dict | None:
    """The outline in shares of the part's own space, or None when it gives no solid."""
    make, curved, end = answer.get("make"), bool(answer.get("curved")), answer.get("open") if answer.get("open") in OPEN else "closed"
    numbers = lambda count: _numbers(answer.get("points"), count)
    share = lambda key, default: min(100.0, max(0.0, float(answer[key]))) / 100 if isinstance(answer.get(key), (int, float)) else default
    if make == "turned":
        points = sorted(numbers(2), key=lambda point: point[1])
        heights = _stretched([point[1] for point in points]) if len(points) >= 2 else []
        widest = max((point[0] for point in points), default=0)
        if not heights or widest <= 0:
            return None
        radii = [max(point[0] / widest, 0.02) for point in points]
        return {"make": make, "points": [list(pair) for pair in zip(radii, heights)], "curved": curved, "open": end}
    if make == "lofted":
        points = sorted(numbers(3), key=lambda point: point[0])
        points = [point for index, point in enumerate(points) if index == 0 or point[0] - points[index - 1][0] >= 2]
        along = _stretched([point[0] for point in points]) if len(points) >= 2 else []
        wide, deep = (max((point[index] for point in points), default=0) for index in (1, 2))
        if not along or not wide or not deep:
            return None
        sections = [[at, max(point[1] / wide, 0.08), max(point[2] / deep, 0.08)] for at, point in zip(along, points)]
        return {"make": make, "points": sections, "curved": curved, "round": share("round", 0.3), "open": end}
    if make == "bent":
        points = numbers(3)
        if len(points) < 2 or max(max(axis) - min(axis) for axis in zip(*points)) < 20:
            return None
        shares = lambda line: [[value / 100 for value in point] for point in line]
        strokes = [shares(_numbers(line, 3)) for line in answer.get("strokes", [])]
        return {"make": make, "points": shares(points), "curved": curved, "thick": min(1.0, max(0.05, share("thick", 0.2))), **({"strokes": strokes} if strokes else {})}
    if make == "flat":
        points = numbers(2)
        points = points[:-1] if len(points) > 3 and points[0] == points[-1] else points
        across, up = (_stretched([point[index] for point in points]) if len(points) >= 3 else [] for index in (0, 1))
        if not across or not up or _crosses(points):
            return None
        area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(list(zip(across, up)), [*zip(across, up)][1:] + [(across[0], up[0])]))) / 2
        if area < 0.04:
            return None
        return {"make": make, "points": [list(pair) for pair in zip(across, up)], "curved": curved}
    return None
