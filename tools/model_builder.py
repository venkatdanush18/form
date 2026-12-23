#!/usr/bin/env python3
"""Turn a downloaded GLB into a FORM assembly: one named node per separate part, at real size.

The original vertices, textures and materials are kept. Only the node tree and, for models made
of a few merged meshes, the triangle lists are rewritten.
"""

from __future__ import annotations

import io
import json
import math
import re
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend" / "assembly"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from part_names import readable  # noqa: E402
from model_motion import follow  # noqa: E402

TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
MAX_UNITS = 44
PER_SHEET = 6
MAX_LOOSE = 18  # unconnected bodies kept as parts when the creator named none

def load(path: Path) -> tuple[dict, bytearray]:
    data = path.read_bytes()
    length = struct.unpack("<I", data[12:16])[0]
    scene = json.loads(data[20:20 + length])
    start = 20 + length
    return scene, bytearray(data[start + 8:start + 8 + struct.unpack("<I", data[start:start + 4])[0]])


def save(path: Path, scene: dict, blob: bytearray) -> None:
    blob += b"\0" * (-len(blob) % 4)
    scene["buffers"] = [{"byteLength": len(blob)}]
    text = json.dumps(scene, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    with path.open("wb") as output:
        output.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)))
        output.write(struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942))
        output.write(blob)


def read(scene: dict, blob: bytearray, index: int) -> np.ndarray:
    accessor = scene["accessors"][index]
    kind, width, count = np.dtype(TYPES[accessor["componentType"]]), WIDTHS[accessor["type"]], accessor["count"]
    if "bufferView" not in accessor:
        return np.zeros((count, width), kind)
    view = scene["bufferViews"][accessor["bufferView"]]
    start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    stride = view.get("byteStride") or kind.itemsize * width
    raw = np.frombuffer(blob, np.uint8, count=stride * (count - 1) + kind.itemsize * width, offset=start)
    if stride == kind.itemsize * width:
        return raw.view(kind).reshape(count, width)
    rows = np.lib.stride_tricks.as_strided(raw, (count, kind.itemsize * width), (stride, 1))
    return np.ascontiguousarray(rows).view(kind).reshape(count, width)


def local_matrix(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], float).reshape(4, 4).T
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    turn = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    result = np.eye(4)
    result[:3, :3] = turn * np.array(node.get("scale", (1, 1, 1)))
    result[:3, 3] = node.get("translation", (0, 0, 0))
    return result


class Unit:
    """Geometry that belongs together: a list of (primitive, world matrix, triangles or None)."""

    def __init__(self, pieces: list, label: str = ""):
        self.pieces, self.label = pieces, label
        self.low = np.min([piece["points"][np.unique(piece["faces"])].min(0) for piece in pieces], 0)
        self.high = np.max([piece["points"][np.unique(piece["faces"])].max(0) for piece in pieces], 0)

    size = property(lambda self: self.high - self.low)
    center = property(lambda self: (self.high + self.low) / 2)
    extent = property(lambda self: float(np.linalg.norm(self.high - self.low)))


def pieces_of(scene: dict, blob: bytearray) -> list[tuple[str, dict]]:
    """Every drawn primitive with world-space points, tagged with the object it came from."""
    result = []
    materials = scene.get("materials", [])

    def visit(index: int, matrix: np.ndarray, parent: int | None) -> None:
        node = scene["nodes"][index]
        world = matrix @ local_matrix(node)
        if "mesh" in node:
            for number, primitive in enumerate(scene["meshes"][node["mesh"]]["primitives"]):
                if primitive.get("mode", 4) != 4 or "POSITION" not in primitive["attributes"]:
                    continue
                local = read(scene, blob, primitive["attributes"]["POSITION"]).astype(float)
                faces = read(scene, blob, primitive["indices"]).astype(np.int64).reshape(-1) if "indices" in primitive else np.arange(len(local))
                faces = faces[: len(faces) // 3 * 3].reshape(-1, 3)
                if not len(faces) or not np.isfinite(local).all():
                    continue
                points = local @ world[:3, :3].T + world[:3, 3]
                material = materials[primitive["material"]].get("name", "") if "material" in primitive else ""
                # Sketchfab splits one object into sibling nodes, one for each material.
                owner = index
                if parent is not None:
                    siblings = scene["nodes"][parent].get("children", [])
                    base = scene["nodes"][parent].get("name", "")
                    if base and len(siblings) <= 14 and all("mesh" in scene["nodes"][child] and str(scene["nodes"][child].get("name", "")).startswith(base) for child in siblings):
                        owner = parent
                result.append((str(owner), {
                    "primitive": primitive, "node": index, "world": world, "points": points, "faces": faces, "whole": True, "material": material,
                    "label": readable(scene["nodes"][owner].get("name", ""), material if owner == index else ""),
                }))
        for child in node.get("children", []):
            visit(child, world, index)

    for root in scene["scenes"][scene.get("scene", 0)]["nodes"]:
        visit(root, np.eye(4), None)
    return result


def split_loose(pieces: list[dict], limit: int) -> list[Unit]:
    """Separate a merged model into its physically unconnected bodies, and add each small one to its closest large one."""
    span = float(np.linalg.norm(np.max([piece["points"].max(0) for piece in pieces], 0) - np.min([piece["points"].min(0) for piece in pieces], 0)))
    extents, owners, chunks = [], [], []
    for number, piece in enumerate(pieces):
        points, faces = piece["points"], piece["faces"]
        _, same = np.unique(np.round(points / max(span, 1e-9) * 40_000).astype(np.int64), axis=0, return_inverse=True)
        joined = same.reshape(-1)[faces]
        count = int(joined.max()) + 1
        links = coo_matrix((np.ones(len(faces) * 2, np.int32), (np.r_[joined[:, 0], joined[:, 1]], np.r_[joined[:, 1], joined[:, 2]])), (count, count))
        body = connected_components(links, directed=False)[1][joined[:, 0]]
        order = np.argsort(body, kind="stable")
        starts = np.r_[0, np.flatnonzero(np.diff(body[order])) + 1]
        corners = points[faces[order]]
        low, high = np.minimum.reduceat(corners.min(1), starts), np.maximum.reduceat(corners.max(1), starts)
        extents.append(np.linalg.norm(high - low, axis=1))
        owners.append(np.full(len(starts), number))
        chunks.extend(np.split(order, starts[1:]))
    extents, owners = np.concatenate(extents), np.concatenate(owners)
    if len(extents) > 250_000 or extents.max() < 0.08 * span:  # loose triangles or a scan, not a set of parts
        return [Unit(pieces)]
    sizes = np.array([len(chunk) for chunk in chunks])
    ranked = np.argsort(-extents)
    # A scan is one skin with torn scraps around it. Cutting it up would only invent parts.
    if sizes.max() > 0.8 * sizes.sum():
        ranked = ranked[sizes[ranked] > 0.01 * sizes.sum()]
    keep = [index for index in ranked[:limit] if extents[index] > span * 0.1]
    if len(keep) < 2:
        return [Unit(pieces)]
    samples, home = [], []
    for slot, index in enumerate(keep):
        corners = pieces[owners[index]]["points"][pieces[owners[index]]["faces"][chunks[index]]].reshape(-1, 3)
        corners = corners[:: max(1, len(corners) // 3000)]
        samples.append(corners)
        home.append(np.full(len(corners), slot))
    rest = np.setdiff1d(np.arange(len(extents)), keep)
    groups = [[index] for index in keep]
    if len(rest):
        middles = np.array([pieces[owners[index]]["points"][pieces[owners[index]]["faces"][chunks[index]]].reshape(-1, 3).mean(0) for index in rest])
        nearest = np.concatenate(home)[cKDTree(np.concatenate(samples)).query(middles)[1]]
        for index, slot in zip(rest, nearest):
            groups[slot].append(index)
    units = []
    for group in groups:
        by_piece: dict[int, list[np.ndarray]] = {}
        for index in group:
            by_piece.setdefault(int(owners[index]), []).append(chunks[index])
        units.append(Unit([{**pieces[number], "faces": pieces[number]["faces"][np.sort(np.concatenate(parts))], "whole": sum(map(len, parts)) == len(pieces[number]["faces"]), "label": ""} for number, parts in by_piece.items()]))
    return units


def merge_small(units: list[Unit], limit: int) -> list[Unit]:
    """Keep the largest parts and attach every smaller one to the closest of them."""
    whole = float(np.linalg.norm(np.max([unit.high for unit in units], 0) - np.min([unit.low for unit in units], 0)))
    ranked = sorted(units, key=lambda unit: -(unit.extent * (1.25 if unit.label else 1)))
    keep = [unit for unit in ranked[:limit] if unit.extent > whole * 0.025] or ranked[:1]
    rest = [unit for unit in ranked if all(unit is not other for other in keep)]
    if not rest:
        return units
    samples, owner = [], []
    for index, unit in enumerate(keep):
        points = np.concatenate([piece["points"][np.unique(piece["faces"])] for piece in unit.pieces])
        points = points[:: max(1, len(points) // 1500)]
        samples.append(points)
        owner.append(np.full(len(points), index))
    tree, owner = cKDTree(np.concatenate(samples)), np.concatenate(owner)
    groups = [list(unit.pieces) for unit in keep]
    for unit in rest:
        points = np.concatenate([piece["points"][np.unique(piece["faces"])] for piece in unit.pieces])
        _, hits = tree.query(points[:: max(1, len(points) // 60)])
        groups[int(np.bincount(owner[hits]).argmax())].extend(unit.pieces)
    return [Unit(group, unit.label) for group, unit in zip(groups, keep)]


def remove_backdrop(units: list[Unit]) -> tuple[list[Unit], int]:
    """Drop ground planes and sky domes that creators add for their preview pictures."""
    dropped = 0
    count = lambda group: sum(len(piece["faces"]) for unit in group for piece in unit.pieces)
    while len(units) > 2:
        biggest = max(units, key=lambda unit: unit.extent)
        others = [unit for unit in units if unit is not biggest]
        low, high = np.min([unit.low for unit in others], 0), np.max([unit.high for unit in others], 0)
        size, rest = biggest.size, high - low
        flat = size[1] < 0.03 * max(size[0], size[2]) and biggest.high[1] <= low[1] + 0.06 * max(rest[1], 1e-9)
        wide = size[0] > 1.12 * rest[0] and size[2] > 1.12 * rest[2]
        if (flat and wide) or (biggest.extent > 2.6 * np.linalg.norm(rest) and count([biggest]) < min(4000, 0.25 * count(units))):  # a shark's body is not the backdrop of its teeth
            units, dropped = others, dropped + 1
        else:
            break
    return units, dropped


def remove_copies(tagged: list[tuple[str, dict]]) -> tuple[list[tuple[str, dict]], int]:
    """Drop a surface that lies exactly on top of another one, which only flickers and is counted as a second part."""
    seen, kept = set(), []
    everything = np.concatenate([piece["points"] for _, piece in tagged])
    step = max(float(np.linalg.norm(np.ptp(everything, 0))) * 1e-5, 1e-12)
    for owner, piece in tagged:
        corners = piece["points"][piece["faces"]].reshape(-1, 3)
        # A second coat such as glass over paint has another material, and is wanted.
        key = (len(piece["faces"]), piece["material"], *np.round(np.concatenate([corners.min(0), corners.max(0), corners.mean(0), corners.std(0)]) / step / 4).astype(np.int64).tolist())
        if key not in seen:
            seen.add(key)
            kept.append((owner, piece))
    return kept, len(tagged) - len(kept)


def remove_studio(units: list[Unit]) -> tuple[list[Unit], int]:
    """Drop the room and the light panels a creator put round the object to take its picture."""
    count = lambda group: sum(len(piece["faces"]) for unit in group for piece in unit.pieces)
    total = count(units)
    plain = [unit for unit in units if count([unit]) <= max(12, min(600, total * 0.004))]
    detailed = [unit for unit in units if all(unit is not other for other in plain)]
    if total < 3000 or not detailed or not plain:
        return units, 0
    low, high = np.min([unit.low for unit in detailed], 0), np.max([unit.high for unit in detailed], 0)
    size, slack = high - low, 0.02 * np.linalg.norm(high - low)
    outside = lambda unit: bool((unit.low > high + slack).any() or (unit.high < low - slack).any())
    # Walls and a floor go well past the object on two sides and are only a few triangles.
    around = lambda unit: int((unit.size > 1.5 * size).sum()) >= 2
    studio = [unit for unit in plain if around(unit)]
    if studio:  # with a room, the plain panels standing clear of the object are its lamps
        studio += [unit for unit in plain if all(unit is not other for other in studio) and outside(unit)]
    return [unit for unit in units if all(unit is not other for other in studio)], len(studio)


SCENERY = re.compile(r"\b(?:ground|floor|terrain|backdrop|sky ?box|sky ?dome|podium|grass|bo+den)\b|schiene|rail ?(?:track|way)", re.I)


def remove_scenery(units: list[Unit]) -> tuple[list[Unit], int]:
    """Drop ground and track that the creator named, when it lies under the object."""
    named = [unit for unit in units if SCENERY.search(unit.label) or all(SCENERY.search(piece["material"]) for piece in unit.pieces)]
    rest = [unit for unit in units if all(unit is not other for other in named)]
    faces = lambda group: sum(len(piece["faces"]) for unit in group for piece in unit.pieces)
    if not named or not rest or faces(rest) < 0.4 * faces(units):
        return units, 0
    low, high = min(unit.low[1] for unit in rest), max(unit.high[1] for unit in rest)
    under = [unit for unit in named if unit.high[1] <= low + 0.25 * (high - low)]
    return [unit for unit in units if all(unit is not other for other in under)], len(under)


def join_repeats(units: list[Unit], most: int = 6) -> list[Unit]:
    """Twenty objects called "Bolt" are more useful as one part than as twenty."""
    same: dict[str, list[Unit]] = {}
    for unit in units:
        same.setdefault(unit.label.casefold(), []).append(unit)
    result = []
    for label, group in same.items():
        result += [Unit([piece for unit in group for piece in unit.pieces], group[0].label)] if label and len(group) > most else group
    return result


def gather(scene: dict, blob: bytearray) -> tuple[list[Unit], int, bool]:
    tagged = pieces_of(scene, blob)
    if not tagged:
        raise SystemExit("The model has no usable triangles.")
    tagged, copies = remove_copies(tagged)
    groups: dict[str, list[dict]] = {}
    for owner, piece in tagged:
        groups.setdefault(owner, []).append(piece)
    units = [Unit(group, next((piece["label"] for piece in group if piece["label"]), "")) for group in groups.values()]
    units, studio = remove_studio(units)
    units, dropped = remove_backdrop(units)
    dropped += studio + copies
    units, under = remove_scenery(units)
    units, dropped = join_repeats(units), dropped + under
    loose = False
    if len(units) < 7:
        # Labelled parts stay whole. Everything else is split together, so a small piece can join its true neighbour.
        named = [unit for unit in units if unit.label]
        plain = [piece for unit in units if not unit.label for piece in unit.pieces]
        bodies = split_loose(plain, max(4, MAX_LOOSE - len(named))) if plain else []
        if len(named) + len(bodies) < 5:
            bodies = split_loose([piece for unit in units for piece in unit.pieces], MAX_LOOSE)
            named = []
        if len(named) + len(bodies) > len(units):
            units, loose = named + bodies, True
    whole = float(np.linalg.norm(np.max([unit.high for unit in units], 0) - np.min([unit.low for unit in units], 0)))
    if len(units) > MAX_UNITS or any(unit.extent < whole * 0.012 for unit in units):
        units = merge_small(units, MAX_UNITS)
    return sorted(units, key=lambda unit: -unit.extent), dropped, loose


def count_objects(units: list[Unit]) -> int:
    """How many separate things stand side by side, such as three turbines in one scene."""
    tallest = max(unit.size[1] for unit in units)
    boxes = [(unit.low, unit.high) for unit in units if unit.size[1] > 0.1 * tallest]  # ground and paths join everything
    merged = True
    while merged:
        merged = False
        for a in range(len(boxes)):
            for b in range(a + 1, len(boxes)):
                (low, high), (low2, high2) = boxes[a], boxes[b]
                if all(low[axis] <= high2[axis] and low2[axis] <= high[axis] for axis in (0, 2)):
                    boxes[a] = (np.minimum(low, low2), np.maximum(high, high2))
                    boxes.pop(b)
                    merged = True
                    break
            if merged:
                break
    top = max(high[1] - low[1] for low, high in boxes)
    return int(sum(high[1] - low[1] > 0.6 * top for low, high in boxes))


SAME_SHAPE = np.array([0.15, 0.03, 0.08, 0.08])  # triangles, height, and the two sideways sizes


def find_twins(units: list[Unit]) -> list[int]:
    """For each part, the first part with the same shape, so four identical columns get one name."""
    shapes, first = [], []
    for index, unit in enumerate(units):
        width, height, depth = unit.size
        shape = np.array([sum(len(piece["faces"]) for piece in unit.pieces), height, *sorted((width, depth))], float)
        same = next((other for other, seen in enumerate(shapes) if np.all(np.abs(shape - seen) <= SAME_SHAPE * np.maximum(seen, 1e-9))), index)
        shapes.append(shape)
        first.append(first[same] if same < index else index)
    return first


def render_parts(units: list[Unit], targets: list[int], folder: Path) -> list[dict]:
    """For each part, draw the object with that part in red beside a close-up, for the vision model to name."""
    rng = np.random.default_rng(7)
    low, high = np.min([unit.low for unit in units], 0), np.max([unit.high for unit in units], 0)
    middle, span = (low + high) / 2, float(np.linalg.norm(high - low))
    turn, tilt = math.radians(-38), math.radians(20)
    view = np.array([[1, 0, 0], [0, math.cos(tilt), -math.sin(tilt)], [0, math.sin(tilt), math.cos(tilt)]]) @ np.array([[math.cos(turn), 0, math.sin(turn)], [0, 1, 0], [-math.sin(turn), 0, math.cos(turn)]])
    tile = 200

    def cloud(unit: Unit, count: int):
        triangles = np.concatenate([piece["points"][piece["faces"]] for piece in unit.pieces])
        normal = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
        area = np.linalg.norm(normal, axis=1)
        if area.sum() <= 0:
            return np.zeros((0, 3)), np.zeros(0)
        pick = rng.choice(len(triangles), count, p=area / area.sum())
        a, b = rng.random((2, count))
        flip = a + b > 1
        a[flip], b[flip] = 1 - a[flip], 1 - b[flip]
        chosen = triangles[pick]
        points = chosen[:, 0] + a[:, None] * (chosen[:, 1] - chosen[:, 0]) + b[:, None] * (chosen[:, 2] - chosen[:, 0])
        facing = np.abs((normal[pick] / np.maximum(area[pick], 1e-20)[:, None]) @ view.T @ np.array([0.3, 0.5, 0.81]))
        return (points - middle) @ view.T / span, 0.35 + 0.65 * facing

    clouds = [cloud(unit, int(9000 + 50_000 * min(1, unit.extent / span))) for unit in units]

    def draw(which: list[int], zoom: float, colour) -> np.ndarray:
        image, depth = np.full((tile, tile, 3), 255, np.uint8), np.full((tile, tile), -np.inf)
        for index in which:
            points, shade = clouds[index]
            across, up = (points[:, 0] * zoom + 0.5) * tile, (0.5 - points[:, 1] * zoom) * tile
            for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
                column, row = (across + dx).astype(int), (up + dy).astype(int)
                inside = (column >= 0) & (column < tile) & (row >= 0) & (row < tile)
                order = np.argsort(points[inside, 2])
                r, c, z, s = row[inside][order], column[inside][order], points[inside, 2][order], shade[inside][order]
                front = z >= depth[r, c]
                depth[r[front], c[front]] = z[front]
                image[r[front], c[front]] = (np.array(colour) * s[front][:, None]).astype(np.uint8)
        return image

    everything = draw(list(range(len(units))), 1.12, (205, 208, 212))
    pairs = []
    for index in targets:
        points, shade = clouds[index]
        if not len(points):
            continue
        red = draw([index], 1.12, (235, 24, 24))
        mask = (red != 255).any(2)
        place = (everything * 0.6 + 255 * 0.4).astype(np.uint8)
        place[mask] = red[mask]
        reach = max(np.ptp(points[:, 0]), np.ptp(points[:, 1]), 1e-6)
        shift = np.array([(points[:, 0].max() + points[:, 0].min()) / 2, (points[:, 1].max() + points[:, 1].min()) / 2, 0])
        clouds[index] = (points - shift, shade)
        close = draw([index], 0.9 / reach, (190, 192, 196))
        clouds[index] = (points, shade)
        pairs.append((index, place, close))
    sheets = []
    for start in range(0, len(pairs), PER_SHEET):
        group = pairs[start:start + PER_SHEET]
        sheet = Image.new("RGB", (2 * (tile * 2 + 24), 3 * (tile + 26)), "white")
        pen = ImageDraw.Draw(sheet)
        for slot, (_, place, close) in enumerate(group):
            x, y = slot % 2 * (tile * 2 + 24), slot // 2 * (tile + 26)
            pen.text((x + 6, y + 3), f"PART {slot + 1}", fill="black", font_size=18)
            sheet.paste(Image.fromarray(place), (x, y + 26))
            sheet.paste(Image.fromarray(close), (x + tile + 6, y + 26))
        name = f"part-sheet-{len(sheets)}.jpg"
        sheet.save(folder / name, quality=88)
        sheets.append({"parts": [index for index, _, _ in group], "file": name})
    return sheets


def picture(scene: dict, blob: bytearray, texture: dict) -> Image.Image | None:
    """The picture of a texture that lies inside the file."""
    try:
        view = scene["bufferViews"][scene["images"][scene["textures"][texture["index"]]["source"]]["bufferView"]]
        start = view.get("byteOffset", 0)
        return Image.open(io.BytesIO(bytes(blob[start:start + view["byteLength"]]))).convert("RGBA")
    except (KeyError, IndexError, OSError, ValueError):
        return None


def new_texture(scene: dict, blob: bytearray, image: Image.Image, like: dict) -> dict:
    """Store a picture and use it the way another texture is used."""
    data = io.BytesIO()
    if image.mode == "RGBA":
        image.save(data, "PNG")
    else:
        image.save(data, "JPEG", quality=92)
    view = append(scene, blob, data.getvalue(), 0)
    del scene["bufferViews"][view]["target"]
    scene["images"].append({"bufferView": view, "mimeType": "image/png" if image.mode == "RGBA" else "image/jpeg"})
    scene["textures"].append({**scene["textures"][like["index"]], "source": len(scene["images"]) - 1})
    return {**like, "index": len(scene["textures"]) - 1}


def from_shine(scene: dict, blob: bytearray, old: dict) -> dict:
    """The new kind of material from an old one that has a picture of its shine. Polished places stay polished and metal stays metal."""
    shine = picture(scene, blob, old["specularGlossinessTexture"])
    if shine is None:
        return {}
    shine.thumbnail((2048, 2048))
    values = np.asarray(shine, np.float32) / 255
    specular = values[..., :3] ** 2.2 * np.array(old.get("specularFactor", [1, 1, 1])[:3], np.float32)
    gloss = values[..., 3] * old.get("glossinessFactor", 1.0)
    metal = np.clip((specular.max(axis=2) - 0.12) / 0.3, 0, 1)
    rough = Image.fromarray(np.dstack([np.full_like(gloss, 255), np.clip(1 - gloss, 0.04, 1) * 255, metal * 255]).astype(np.uint8), "RGB")
    result = {"metallicFactor": 1.0, "roughnessFactor": 1.0, "metallicRoughnessTexture": new_texture(scene, blob, rough, old["specularGlossinessTexture"])}
    if metal.mean() > 0.02:  # the old kind keeps the colour of metal in its shine, and the new kind keeps it in the colour
        diffuse = picture(scene, blob, old["diffuseTexture"]) if "diffuseTexture" in old else Image.new("RGBA", shine.size, (255, 255, 255, 255))
        if diffuse is not None:
            paint = np.asarray(diffuse.resize(shine.size), np.float32) / 255
            factor = np.array(old.get("diffuseFactor", [1, 1, 1, 1]), np.float32)
            colour = (paint[..., :3] ** 2.2 * factor[:3]) * (1 - metal[..., None]) + specular * metal[..., None]
            clear = paint[..., 3].min() < 0.99
            pixels = np.dstack([np.clip(colour, 0, 1) ** (1 / 2.2), *([paint[..., 3]] if clear else [])])
            result["baseColorTexture"] = new_texture(scene, blob, Image.fromarray((pixels * 255).astype(np.uint8)), old.get("diffuseTexture") or old["specularGlossinessTexture"])
            result["baseColorFactor"] = [1, 1, 1, float(factor[3])]
    return result


def modern_materials(scene: dict, blob: bytearray) -> None:
    """three.js no longer reads the old specular-glossiness material type, so convert it."""
    done: dict[str, dict] = {}
    for material in scene.get("materials", []):
        old = material.get("extensions", {}).pop("KHR_materials_pbrSpecularGlossiness", None)
        if old:
            strongest = max(old.get("specularFactor", [1, 1, 1])[:3])
            shiny = {}
            if "specularGlossinessTexture" in old:
                key = json.dumps(old, sort_keys=True)
                shiny = done[key] = done.get(key) or from_shine(scene, blob, old)
            if shiny or "pbrMetallicRoughness" not in material:
                material["pbrMetallicRoughness"] = {
                    "baseColorFactor": old.get("diffuseFactor", [1, 1, 1, 1]), "metallicFactor": 0.0 if strongest < 0.4 or "diffuseTexture" in old else 0.8, "roughnessFactor": max(0.08, 1 - old.get("glossinessFactor", 0.5) * 0.8),
                    **({"baseColorTexture": old["diffuseTexture"]} if "diffuseTexture" in old else {}), **shiny,
                }
        if not material.get("extensions"):
            material.pop("extensions", None)
        named_finish(material)
    for key in ("extensionsUsed", "extensionsRequired"):
        kept = [name for name in scene.get(key, []) if name != "KHR_materials_pbrSpecularGlossiness"]
        scene.pop(key, None)
        if kept:
            scene[key] = kept


GLASS = re.compile(r"\b(?:glass|windshield|windscreen|window ?glass|lens)\b", re.I)
SHINY = re.compile(r"\b(?:chrome|gold|silver|brass|copper|bronze|steel|aluminium|aluminum|polished metal)\b", re.I)
LIT = re.compile(r"\b(?:head ?lights?|tail ?lights?|brake ?lights?|leds?|neon|light ?bulb|filament|emissive|emission|glowing|lava|flames?)\b", re.I)
UNLIT = re.compile(r"\b(?:holder|housing|frame|rim|case|base|off|cover|paint|plastic|rubber|wood|cloth|fabric)\b", re.I)


def named_finish(material: dict) -> None:
    """Many creators name a surface "chrome" or "headlight" and leave it as dull paint. Only plain surfaces without pictures are changed."""
    name = re.sub(r"[\W_\d]+", " ", re.sub(r"(?<=[a-z])(?=[A-Z])", " ", material.get("name", "")))
    surface = material.setdefault("pbrMetallicRoughness", {})
    if "metallicRoughnessTexture" in surface or "baseColorTexture" in surface or "normalTexture" in material or material.get("extensions") or UNLIT.search(name):
        return
    colour = surface.get("baseColorFactor", [1, 1, 1, 1])
    if LIT.search(name):
        if not any(material.get("emissiveFactor", [0])) and max(colour[:3]) > 0.05:
            material["emissiveFactor"] = [round(value / max(colour[:3]), 4) for value in colour[:3]]
    elif GLASS.search(name):
        if material.get("alphaMode", "OPAQUE") == "OPAQUE":  # not fully clear, because the inside is often left empty
            material["alphaMode"] = "BLEND"
            surface.update(baseColorFactor=[*colour[:3], 0.45], metallicFactor=0.0, roughnessFactor=min(surface.get("roughnessFactor", 1.0), 0.08))
    elif SHINY.search(name) and surface.get("metallicFactor", 1.0) < 0.5:
        surface.update(metallicFactor=1.0, roughnessFactor=min(surface.get("roughnessFactor", 1.0), 0.3))


def write(scene: dict, blob: bytearray, units: list[Unit], names: list[str], scale: float, path: Path) -> list[dict]:
    low, high = np.min([unit.low for unit in units], 0), np.max([unit.high for unit in units], 0)
    base = np.array([(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2])
    place = np.eye(4)
    place[:3, :3] *= scale
    place[:3, 3] = -base * scale
    nodes, meshes, roots, report, moving = [], [], [], [], []
    motion = follow(scene, [piece for unit in units for piece in unit.pieces], local_matrix, lambda index: read(scene, blob, index), place)
    for unit, name in zip(units, names):
        children = []
        for piece in unit.pieces:
            primitive = {"attributes": {key: value for key, value in piece["primitive"]["attributes"].items() if not key.startswith(("JOINTS", "WEIGHTS"))}}
            if "material" in piece["primitive"]:
                primitive["material"] = piece["primitive"]["material"]
            if piece["whole"]:
                if "indices" in piece["primitive"]:
                    primitive["indices"] = piece["primitive"]["indices"]
            else:
                # Give each split body its own compact vertices, so saving one part does not carry the whole model.
                used, faces = np.unique(piece["faces"], return_inverse=True)
                for key, accessor in list(primitive["attributes"].items()):
                    source = scene["accessors"][accessor]
                    values = read(scene, blob, accessor)[used]
                    width = values.dtype.itemsize * values.shape[1]
                    padded = np.zeros((len(values), width + -width % 4), np.uint8)
                    padded[:, :width] = np.ascontiguousarray(values).view(np.uint8).reshape(len(values), width)
                    extra = {"byteStride": padded.shape[1]} if width % 4 else {}
                    fresh = {"bufferView": append(scene, blob, padded.tobytes(), 34962, extra), "componentType": source["componentType"], "count": len(values), "type": source["type"]}
                    if source.get("normalized"):
                        fresh["normalized"] = True
                    if key == "POSITION":
                        fresh["min"], fresh["max"] = values.min(0).tolist(), values.max(0).tolist()
                    scene["accessors"].append(fresh)
                    primitive["attributes"][key] = len(scene["accessors"]) - 1
                scene["accessors"].append({"bufferView": append(scene, blob, faces.astype(np.uint32).tobytes(), 34963), "componentType": 5125, "count": int(faces.size), "type": "SCALAR"})
                primitive["indices"] = len(scene["accessors"]) - 1
            meshes.append({"primitives": [primitive]})
            nodes.append({"mesh": len(meshes) - 1, "matrix": (place @ piece["world"]).T.reshape(-1).tolist()})
            bone = motion["bones"][id(piece)] if motion else None
            if motion and bone in motion["paths"]:
                # The part hangs in a holder at its own middle, and the holder moves.
                pivot = motion["paths"][bone][0]
                shift = np.eye(4)
                shift[:3, 3] = -pivot
                nodes[-1]["matrix"] = (shift @ place @ piece["world"]).T.reshape(-1).tolist()
                nodes.append({"name": f"moving-{len(moving) + 1}", "translation": pivot.tolist(), "children": [len(nodes) - 1]})
                moving.append((len(nodes) - 1, bone))
            children.append(len(nodes) - 1)
        nodes.append({"name": name, "children": children})
        roots.append(len(nodes) - 1)
        report.append({
            "name": name, "center_mm": ((unit.center - base) * scale * 1000).tolist(), "measured_mm": (unit.size * scale * 1000).tolist(),
            "materials": sorted({text for text in (readable(piece["material"]) for piece in unit.pieces) if text})[:4], "triangles": int(sum(len(piece["faces"]) for piece in unit.pieces)),
        })
    nodes.append({"name": "Assembly", "children": roots})
    scene.update(nodes=nodes, meshes=meshes, scenes=[{"nodes": [len(nodes) - 1]}], scene=0)
    for key in ("animations", "skins", "cameras"):
        scene.pop(key, None)
    if moving:
        scene["animations"] = [animation(scene, blob, motion, moving)]
    modern_materials(scene, blob)
    compact(scene, blob)
    save(path, scene, blob)
    return report


def animation(scene: dict, blob: bytearray, motion: dict, moving: list[tuple[int, int]]) -> dict:
    """The artist's own movement, for the holders the moving parts hang in."""
    def store(values: np.ndarray, kind: str, limits: bool = False) -> int:
        values = values.astype(np.float32)
        view = append(scene, blob, values.tobytes(), 0)
        del scene["bufferViews"][view]["target"]
        scene["accessors"].append({"bufferView": view, "componentType": 5126, "count": len(values), "type": kind, **({"min": [float(values.min())], "max": [float(values.max())]} if limits else {})})
        return len(scene["accessors"]) - 1

    times = store(motion["times"], "SCALAR", True)
    samplers, channels, known = [], [], {}
    for node, bone in moving:
        if bone not in known:
            known[bone] = []
            _, shifts, turns, stretches = motion["paths"][bone]
            for path, values, kind in (("translation", shifts, "VEC3"), ("rotation", turns, "VEC4"), ("scale", stretches, "VEC3")):
                if path == "scale" and np.abs(values - 1).max() < 1e-3:
                    continue
                samplers.append({"input": times, "output": store(values, kind), "interpolation": "LINEAR"})
                known[bone].append((path, len(samplers) - 1))
        channels += [{"sampler": sampler, "target": {"node": node, "path": path}} for path, sampler in known[bone]]
    return {"name": motion["name"] or "Movement", "samplers": samplers, "channels": channels}


def append(scene: dict, blob: bytearray, data: bytes, target: int, extra: dict | None = None) -> int:
    blob += b"\0" * (-len(blob) % 4)
    scene["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target, **(extra or {})})
    blob += data
    return len(scene["bufferViews"]) - 1


def compact(scene: dict, blob: bytearray) -> None:
    """Remove geometry and pictures that no part uses any more."""
    used = sorted({index for mesh in scene["meshes"] for primitive in mesh["primitives"] for index in [*primitive["attributes"].values(), *([primitive["indices"]] if "indices" in primitive else [])]} | {index for clip in scene.get("animations", []) for entry in clip["samplers"] for index in (entry["input"], entry["output"])})
    renumber = {old: new for new, old in enumerate(used)}
    scene["accessors"] = [scene["accessors"][index] for index in used]
    for mesh in scene["meshes"]:
        for primitive in mesh["primitives"]:
            primitive["attributes"] = {key: renumber[index] for key, index in primitive["attributes"].items()}
            if "indices" in primitive:
                primitive["indices"] = renumber[primitive["indices"]]
    for clip in scene.get("animations", []):
        for entry in clip["samplers"]:
            entry["input"], entry["output"] = renumber[entry["input"]], renumber[entry["output"]]
    holders = [item for item in [*scene["accessors"], *scene.get("images", [])] if "bufferView" in item]
    views, fresh, moved = [], bytearray(), {}
    for index in sorted({item["bufferView"] for item in holders}):
        view = dict(scene["bufferViews"][index])
        fresh += b"\0" * (-len(fresh) % 8)
        start = view.get("byteOffset", 0)
        data = blob[start:start + view["byteLength"]]
        view["byteOffset"], moved[index] = len(fresh), len(views)
        fresh += data
        views.append(view)
    for item in holders:
        item["bufferView"] = moved[item["bufferView"]]
    scene["bufferViews"] = views
    blob[:] = fresh


def main() -> int:
    """`inspect` writes part pictures and parts.json. `write` uses the names and scale chosen from them."""
    mode, recipe_path, folder = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    recipe = json.loads(recipe_path.read_text(encoding="utf-8"))
    scene, blob = load(Path(recipe["model"]))
    units, dropped, loose = gather(scene, blob)
    if mode == "inspect":
        twins = find_twins(units)
        targets = [index for index, unit in enumerate(units) if not unit.label and twins[index] == index][:18]
        pictures = render_parts(units, targets, folder)
        low, high = np.min([unit.low for unit in units], 0), np.max([unit.high for unit in units], 0)
        (folder / "parts.json").write_text(json.dumps({
            "labels": [unit.label for unit in units], "pictures": pictures, "size": (high - low).tolist(), "dropped": dropped, "split_by_body": loose,
            "objects": count_objects(units), "twins": twins, "sizes": [unit.size.tolist() for unit in units],
            "materials": [next((text for text in (readable(piece["material"]) for piece in unit.pieces) if text), "") for unit in units],
        }), encoding="utf-8")
    else:
        parts = write(scene, blob, units, recipe["names"], recipe["scale"], folder / "model.glb")
        (folder / "report.json").write_text(json.dumps({"parts": parts}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
