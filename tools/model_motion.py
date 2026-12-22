"""The movement an artist gave a model, carried over to the parts FORM makes from it.

FORM rearranges a model into parts, so the original node tree is gone. Each moving object is therefore followed
through its clip, and its path is written again as a turn and a shift of the new part.
"""
from __future__ import annotations

import re

import numpy as np

RUNNING = re.compile(r"work|run|loop|spin|rotat|turn|operat|cycle|idle|fly|drive|walk|main|take|action", re.I)
SHOWING = re.compile(r"explo|assembl|expan|open|close|appear|reveal|camera|part", re.I)
RATE, MOST = 30, 600  # samples a second, and in one clip


def _matrices(moves: np.ndarray, turns: np.ndarray, scales: np.ndarray) -> np.ndarray:
    x, y, z, w = (turns / np.maximum(np.linalg.norm(turns, axis=1, keepdims=True), 1e-12)).T
    result = np.zeros((len(moves), 4, 4))
    result[:, :3, :3] = np.stack([
        1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
        2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3) * scales[:, None, :]
    result[:, :3, 3], result[:, 3, 3] = moves, 1
    return result


def _track(times: np.ndarray, keys: np.ndarray, values: np.ndarray, how: str, turning: bool) -> np.ndarray:
    if how == "CUBICSPLINE":
        values = values[1::3]
    after = np.clip(np.searchsorted(keys, times, side="right"), 1, max(1, len(keys) - 1))
    if len(keys) == 1:
        return np.repeat(values[:1], len(times), 0)
    before = after - 1
    share = np.clip((times - keys[before]) / np.maximum(keys[after] - keys[before], 1e-9), 0, 1)[:, None]
    if how == "STEP":
        share = np.floor(share)
    a, b = values[before], values[after]
    if not turning:
        return a + (b - a) * share
    dot = np.sum(a * b, 1, keepdims=True)
    b, angle = np.where(dot < 0, -b, b), np.arccos(np.clip(np.abs(dot), 0, 1))
    near = angle < 1e-4
    sine = np.where(near, 1, np.sin(angle))
    return np.where(near, a + (b - a) * share, (np.sin((1 - share) * angle) * a + np.sin(share * angle) * b) / sine)


def _worlds(scene: dict, local, read, clip: dict | None) -> tuple[np.ndarray, list[np.ndarray | None]]:
    """The place of every node over time. Without a clip there is one moment: the pose the model is stored in."""
    nodes, tracks, times = scene["nodes"], {}, np.zeros(1)
    if clip:
        inputs = {index: read(entry["input"]).astype(float).reshape(-1) for index, entry in enumerate(clip["samplers"])}
        start, end = min(keys.min() for keys in inputs.values()), max(keys.max() for keys in inputs.values())
        times = np.linspace(start, end, int(np.clip(np.ceil((end - start) * RATE) + 1, 2, MOST)))
        for channel in clip["channels"]:
            node, path = channel["target"].get("node"), channel["target"]["path"]
            if node is None or path == "weights":
                continue
            entry = clip["samplers"][channel["sampler"]]
            values = read(entry["output"])
            top = {np.dtype("i1"): 127, np.dtype("u1"): 255, np.dtype("<i2"): 32767, np.dtype("<u2"): 65535}.get(values.dtype, 1)
            tracks[node, path] = _track(times, inputs[channel["sampler"]], np.maximum(values.astype(float) / top, -1), entry.get("interpolation", "LINEAR"), path == "rotation")
    result: list[np.ndarray | None] = [None] * len(nodes)
    waiting = [(root, np.eye(4)[None]) for root in scene["scenes"][scene.get("scene", 0)]["nodes"]]
    while waiting:
        index, parent = waiting.pop()
        node = nodes[index]
        if any((index, path) in tracks for path in ("translation", "rotation", "scale")):
            hold = lambda path, still: tracks.get((index, path), np.repeat(np.array([node.get(path, still)], float), len(times), 0))
            own = _matrices(hold("translation", (0, 0, 0)), hold("rotation", (0, 0, 0, 1)), hold("scale", (1, 1, 1)))
        else:
            own = local(node)[None]
        result[index] = parent @ own
        waiting += [(child, result[index]) for child in node.get("children", [])]
    return times - times[0], result


def _bone(scene: dict, piece: dict, read) -> int | None:
    """The one bone a skinned piece hangs on. None when several bones bend it."""
    names = piece["primitive"]["attributes"]
    skin = scene["nodes"][piece["node"]].get("skin")
    if skin is None or "JOINTS_0" not in names:
        return piece["node"]
    used = np.unique(piece["faces"])
    joints, weights = read(names["JOINTS_0"])[used], read(names["WEIGHTS_0"]).astype(float)[used]
    totals = np.bincount(joints.reshape(-1).astype(int), weights.reshape(-1))
    return scene["skins"][skin]["joints"][int(totals.argmax())] if totals.max() > 0.99 * totals.sum() else None


def _steps(change: np.ndarray, pivot: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """Shift, turn and stretch for each moment, or None when the change cannot be written that way."""
    scale = np.linalg.norm(change[:, :3, :3], axis=1)
    turn = change[:, :3, :3] / np.maximum(scale, 1e-9)[:, None, :]
    shown = scale.min(1) > 1e-4
    if np.abs(turn[shown].transpose(0, 2, 1) @ turn[shown] - np.eye(3)).max(initial=0) > 0.03 or (np.linalg.det(turn[shown]) < 0).any():
        return None
    turn[~shown] = np.eye(3)
    m = turn
    parts = np.sqrt(np.maximum(0, np.stack([1 + m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2], 1 - m[:, 0, 0] + m[:, 1, 1] - m[:, 2, 2], 1 - m[:, 0, 0] - m[:, 1, 1] + m[:, 2, 2], 1 + m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2]], 1))) / 2
    xx, yy, zz = m[:, 2, 1], m[:, 0, 2], m[:, 1, 0]
    x_, y_, z_ = m[:, 1, 2], m[:, 2, 0], m[:, 0, 1]
    rows = np.arange(len(m))
    # Every row gives the same turn. The one with the largest first number loses the least.
    options = np.stack([
        np.stack([4 * parts[:, 0] ** 2, z_ + zz, yy + y_, xx - x_], 1), np.stack([z_ + zz, 4 * parts[:, 1] ** 2, x_ + xx, yy - y_], 1),
        np.stack([yy + y_, x_ + xx, 4 * parts[:, 2] ** 2, zz - z_], 1), np.stack([xx - x_, yy - y_, zz - z_, 4 * parts[:, 3] ** 2], 1)], 1)
    quaternion = options[rows, parts.argmax(1)]
    quaternion /= np.linalg.norm(quaternion, axis=1, keepdims=True)
    for index in range(1, len(quaternion)):
        if quaternion[index] @ quaternion[index - 1] < 0:
            quaternion[index] *= -1
    return change[:, :3, :3] @ pivot + change[:, :3, 3], quaternion, scale


def follow(scene: dict, pieces: list[dict], local, read, place: np.ndarray) -> dict | None:
    """The clip that best shows the object at work: {name, times, paths: {bone: (pivot, shifts, turns, stretches)}}.

    None when there is no clip, or when it bends parts, or throws them out of the picture.
    """
    if not scene.get("animations"):
        return None
    bones = [_bone(scene, piece, read) for piece in pieces]
    points = [np.array([piece["points"][np.unique(piece["faces"])].min(0), piece["points"][np.unique(piece["faces"])].max(0)]) @ place[:3, :3].T + place[:3, 3] for piece in pieces]
    span = float(np.linalg.norm(np.max([box[1] for box in points], 0) - np.min([box[0] for box in points], 0)))
    _, rest = _worlds(scene, local, read, None)
    back = np.linalg.inv(place)
    best = None
    for clip in scene["animations"]:
        try:
            times, worlds = _worlds(scene, local, read, clip)
        except (KeyError, ValueError, IndexError):
            continue
        if times[-1] < 0.05:
            continue
        paths, good, moved = {}, True, 0
        for bone in {bone for bone in bones if bone is not None}:
            if worlds[bone] is None or len(worlds[bone]) == 1 or abs(np.linalg.det(rest[bone][0][:3, :3])) < 1e-12:
                continue
            boxes = [box for box, owner in zip(points, bones) if owner == bone]
            low, high = np.min([box[0] for box in boxes], 0), np.max([box[1] for box in boxes], 0)
            change = place @ worlds[bone] @ np.linalg.inv(rest[bone][0]) @ back
            corners = np.array([[(low, high)[i >> axis & 1][axis] for axis in range(3)] for i in range(8)])
            travel = np.linalg.norm(np.einsum("tij,cj->tci", change[:, :3, :3], corners) + change[:, None, :3, 3] - corners, axis=2)
            if np.ptp(travel, axis=0).max() < span * 0.002:
                continue
            pivot = (low + high) / 2
            steps = _steps(change, pivot)
            if steps is None or np.linalg.norm(steps[0] - pivot, axis=1).max() > span * 0.9:
                good = False
                break
            paths[bone] = (pivot, *steps)
            moved += len(boxes)
        bent = [piece for piece, bone in zip(pieces, bones) if bone is None]
        if not good or not paths or bent:
            continue
        name = str(clip.get("name") or "")
        score = (2 if RUNNING.search(name) else 0) - (3 if SHOWING.search(name) else 0) + min(1, moved / len(pieces) * 2) + min(1, times[-1] / 10)
        if best is None or score > best[0]:
            best = (score, {"name": name[:60], "times": times, "paths": paths})
    if best is None or best[0] < 0:
        return None
    return {**best[1], "bones": {id(piece): bone for piece, bone in zip(pieces, bones)}}
