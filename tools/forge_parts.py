"""Parts of a described object: how one is put together, the small working details they share, and the GLB file they are saved in."""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path

import numpy as np

import mesh_kit as kit
from mesh_kit import at, facing, turn


class Part:
    """One part that can be picked, moved and explained. Its pieces are drawn in its own space, and `pose` puts them in the object."""

    def __init__(self, name: str, system: str, role: str, material: str, pose: np.ndarray | None = None, wish: str = ""):
        self.name, self.system, self.role, self.material, self.wish = name, system, role, material, wish
        self.pose = np.eye(4) if pose is None else pose
        self.pieces: list[tuple[kit.Piece, str, list[np.ndarray]]] = []
        self.joins: list[str] = []
        self.moves: dict | None = None

    def add(self, piece: kit.Piece, material: str = "", *places) -> "Part":
        spots = [place for item in (places or (np.eye(4),)) for place in (item if isinstance(item, list) else [item])]
        self.pieces.append((piece, material or self.material, spots))
        return self

    def join(self, *others) -> "Part":
        self.joins += [other if isinstance(other, str) else other.name for other in others]
        return self

    def spin(self, axis, speed: float, on: "Part | None" = None, centre=(0, 0, 0), **more) -> "Part":
        """Turns about a line given in the part's own space. `on` is the moving part that carries it. Speed is in turns a second as shown."""
        line = self.pose[:3, :3] @ np.asarray(axis, float)
        self.moves = {"kind": "spin", "axis": (line / np.linalg.norm(line)).tolist(), "pivot": (self.pose @ [*centre, 1])[:3].tolist(), "speed": speed, **more}
        if on is not None:
            self.moves["on"] = on.name
        return self

    def hinge(self, axis, centre, low: float, high: float, on: "Part | None" = None) -> "Part":
        """Can turn between two angles, in degrees from how it is drawn. Nothing moves it yet by itself."""
        self.spin(axis, 0, on, centre)
        self.moves.update(kind="hinge", range=[low, high])
        return self

    def carried(self, on: "Part") -> "Part":
        """Does not move by itself, but goes round with another part."""
        self.moves = {"kind": "ride", "on": on.name}
        return self


# ---- Small working details, each with a reason to be where it is

def bolts(part: Part, places: list[np.ndarray], size: float, material: str = "steel") -> None:
    """Hexagon heads on washers, pointing along z."""
    part.add(kit.prism(kit.circle(size, 6), size * 0.72, size * 0.16), material, [place @ at(0, 0, size * 0.52) for place in places])
    part.add(kit.rod(size * 1.32, size * 0.24, size * 0.06, 20), material, [place @ at(0, 0, size * 0.1) for place in places])


def bearing_house(part: Part, place: np.ndarray, radius: float, depth: float, material: str, trim: str, count: int = 6) -> None:
    """The flanged seat of a shaft. z points along the shaft."""
    part.add(kit.lathe([(radius * 0.5, -depth / 2), (radius * 1.45, -depth / 2), (radius * 1.45, -depth * 0.2), (radius * 1.02, -depth * 0.12), (radius, depth * 0.42), (radius * 0.92, depth / 2), (radius * 0.5, depth / 2)], 48), material, place)
    part.add(kit.torus(radius * 0.72, radius * 0.1, 40, 10), trim, place @ at(0, 0, depth / 2))
    bolts(part, [place @ spot for spot in kit.around(count, radius * 1.24, -depth * 0.2, 180 / count)], radius * 0.11)


def motor(part: Part, place: np.ndarray, radius: float, length: float, glow: str) -> None:
    """A finned motor that stands on z = 0."""
    part.add(kit.rod(radius * 0.86, length * 0.86, radius * 0.08, 36), "gunmetal", place @ at(0, 0, length * 0.43))
    part.add(kit.box(radius * 0.2, radius * 0.05, length * 0.6, radius * 0.012), "gunmetal", [place @ spot for spot in kit.around(22, radius * 0.9, length * 0.44)])
    part.add(kit.rod(radius, length * 0.12, radius * 0.06, 36), "black-chrome", place @ at(0, 0, length * 0.06), place @ at(0, 0, length * 0.82))
    part.add(kit.torus(radius * 0.62, radius * 0.07, 36, 8), glow, place @ at(0, 0, length * 0.88))
    bolts(part, [place @ spot for spot in kit.around(4, radius * 0.42, length * 0.86, 45)], radius * 0.1)


def cylinder_between(part: Part, a, b, radius: float, glow: str, side=(0, 0, 1)) -> None:
    """A hydraulic cylinder with its barrel, polished rod and an eye at each end, from pin a to pin b."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    length = float(np.linalg.norm(b - a))
    place = facing(a, b - a, side)
    barrel = length * 0.56
    eye = kit.lathe([(radius * 0.42, -radius * 0.55), (radius * 0.95, -radius * 0.55), (radius * 1.02, -radius * 0.45), (radius * 1.02, radius * 0.45), (radius * 0.95, radius * 0.55), (radius * 0.42, radius * 0.55)], 32)
    across = turn("x", 90)
    part.add(eye, "gunmetal", place @ turn("x", -90), place @ at(0, 0, length) @ across)
    part.add(kit.rod(radius * 0.4, radius * 2.7, radius * 0.06, 20), "chrome", place @ across, place @ at(0, 0, length) @ across)
    part.add(kit.rod(radius, barrel, radius * 0.1, 36), "titanium", place @ at(0, 0, radius * 0.7 + barrel / 2))
    part.add(kit.rod(radius * 1.16, radius * 0.5, radius * 0.08, 36), "black-chrome", place @ at(0, 0, radius * 1.0), place @ at(0, 0, radius * 0.7 + barrel))
    part.add(kit.torus(radius * 1.02, radius * 0.07, 36, 8), glow, place @ at(0, 0, barrel * 0.55))
    part.add(kit.rod(radius * 0.52, length - barrel - radius * 1.2, radius * 0.05, 28), "chrome", place @ at(0, 0, (length + barrel + radius * 0.2) / 2))
    # Tie rods hold the two caps of the barrel together.
    part.add(kit.rod(radius * 0.11, barrel, radius * 0.02, 10), "steel", [place @ at(0, 0, radius * 0.7 + barrel / 2) @ spot for spot in kit.around(4, radius * 1.05, 0, 45)])


def link(length: float, big: float, small: float, holes: int = 3) -> tuple[np.ndarray, list[np.ndarray]]:
    """The side plate of an arm, from a joint at 0 to a joint at x = length, with openings that save weight."""
    lean = math.asin((big - small) / length)
    start = [(big * math.cos(a), big * math.sin(a)) for a in np.linspace(math.pi / 2 - lean, 3 * math.pi / 2 + lean, 18)]
    end = [(length + small * math.cos(a), small * math.sin(a)) for a in np.linspace(-math.pi / 2 + lean, math.pi / 2 - lean, 14)]
    inner = []
    first, last = big * 1.35, length - small * 1.45
    step = (last - first) / max(holes, 1)
    for index in range(holes if step > small * 0.8 else 0):
        left, right = first + step * index + step * 0.07, first + step * (index + 1) - step * 0.07
        half = lambda x: (big + (small - big) * x / length) * 0.56
        inner.append(np.array([(left, -half(left)), (right, -half(right)), (right, half(right)), (left, half(left))]))
    return np.array(start + end), inner


def arm_link(part: Part, place: np.ndarray, length: float, big: float, small: float, wide: float, skin: str, glow: str, holes: int = 3) -> None:
    """Two side plates joined by cross bars, with a covered spine and a light line."""
    outline, inner = link(length, big, small, holes)
    plate = kit.prism(outline, wide * 0.16, wide * 0.035, inner)
    part.add(plate, skin, place @ at(0, 0, wide * 0.42), place @ at(0, 0, -wide * 0.42))
    core, _ = link(length, big * 0.66, small * 0.66, 0)
    part.add(kit.prism(core, wide * 0.5, wide * 0.05), "gunmetal", place)
    for x, r in ((0, big), (length, small)):
        part.add(kit.rod(r * 0.62, wide * 1.16, r * 0.05, 36), "black-chrome", place @ at(x, 0, 0))
        part.add(kit.rod(r * 0.3, wide * 1.3, r * 0.04, 24), "chrome", place @ at(x, 0, 0))
        for side in (1, -1):
            bolts(part, [place @ at(x, 0, side * wide * 0.5) @ (turn("x", 180) if side < 0 else np.eye(4)) @ spot for spot in kit.around(6, r * 0.8, 0)], r * 0.075)
    strip = length - big - small
    for side in (1, -1):
        part.add(kit.box(strip * 0.86, big * 0.09, wide * 0.05), glow, place @ at(big + strip / 2, 0, side * wide * 0.27))


def limb_hand(hand: Part, big: float, skin: str, glow: str) -> None:
    """A turning wrist with three fingers. z points away from the arm, and the finger tips are at 0.49 of `big`."""
    hand.add(kit.rod(big * 0.06, big * 0.08, big * 0.008, 40), "black-chrome", at(0, 0, big * 0.07)).add(kit.torus(big * 0.058, big * 0.006, 48, 8), glow, at(0, 0, big * 0.1))
    hand.add(kit.rod(big * 0.075, big * 0.05, big * 0.008, 40), "gunmetal", at(0, 0, big * 0.135))
    finger = kit.loft([(kit.rounded(w * big, t * big, 0.006 * big) + [x * big, 0], z * big) for x, z, w, t in ((0.055, 0.14, 0.05, 0.036), (0.105, 0.2, 0.05, 0.034), (0.13, 0.29, 0.042, 0.03), (0.125, 0.38, 0.032, 0.026), (0.098, 0.46, 0.02, 0.02), (0.085, 0.49, 0.012, 0.014))])
    fingers = kit.around(3, 0, 0, 0)
    hand.add(finger, skin, fingers)
    hand.add(kit.rod(big * 0.016, big * 0.055, big * 0.002, 20), "chrome", [spot @ at(big * 0.105, 0, big * 0.2) @ turn("x", 90) for spot in fingers])


def bounds(part: Part) -> tuple[np.ndarray, np.ndarray]:
    lows, highs = [], []
    for piece, _, places in part.pieces:
        for place in places:
            whole = part.pose @ place
            points = piece.points @ whole[:3, :3].T + whole[:3, 3]
            lows.append(points.min(0))
            highs.append(points.max(0))
    return np.min(lows, axis=0), np.max(highs, axis=0)


# ---- The file

# colour (as light, 0 to 1), metal, roughness, folder with a fine surface, how strongly it shows, size of one tile in metres
SURFACES = {
    "titanium": ((0.44, 0.42, 0.40), 1.0, 0.36, "steel", 0.5, 0.16), "steel": ((0.56, 0.57, 0.58), 1.0, 0.28, "steel", 0.5, 0.2), "aluminium": ((0.80, 0.81, 0.82), 1.0, 0.32, "aluminium", 0.5, 0.2),
    "chrome": ((0.86, 0.87, 0.89), 1.0, 0.07, "", 0, 1), "black-chrome": ((0.055, 0.058, 0.065), 1.0, 0.2, "", 0, 1), "gunmetal": ((0.13, 0.14, 0.155), 1.0, 0.42, "dark-metal", 0.4, 0.2),
    "dark-metal": ((0.05, 0.055, 0.06), 0.9, 0.5, "dark-metal", 0.5, 0.2), "brass": ((0.74, 0.50, 0.20), 1.0, 0.26, "steel", 0.35, 0.2), "copper": ((0.80, 0.36, 0.20), 1.0, 0.26, "steel", 0.35, 0.2), "gold": ((0.95, 0.62, 0.22), 1.0, 0.18, "", 0, 1),
    "painted-metal": ((0.42, 0.03, 0.025), 0.0, 0.34, "", 0, 1), "white-paint": ((0.78, 0.79, 0.80), 0.0, 0.36, "", 0, 1), "plastic": ((0.05, 0.06, 0.07), 0.0, 0.46, "plastic", 0.5, 0.15), "rubber": ((0.012, 0.012, 0.013), 0.0, 0.72, "rubber", 0.6, 0.15),
    "carbon": ((0.02, 0.021, 0.023), 0.3, 0.3, "fabric", 0.3, 0.08), "ceramic": ((0.80, 0.80, 0.77), 0.0, 0.16, "", 0, 1), "wood": ((0.30, 0.15, 0.07), 0.0, 0.55, "wood", 1, 0.5), "stone": ((0.24, 0.22, 0.20), 0.0, 0.85, "stone", 1, 1.0),
    "concrete": ((0.32, 0.32, 0.30), 0.0, 0.88, "concrete", 1, 1.0), "leather": ((0.13, 0.055, 0.025), 0.0, 0.6, "leather", 1, 0.3), "fabric": ((0.10, 0.12, 0.16), 0.0, 0.9, "fabric", 1, 0.2),
}
LIGHT = {"blue": (0.0, 0.2, 1.0), "cyan": (0.0, 0.62, 0.9), "white": (0.85, 0.92, 1.0), "green": (0.08, 1.0, 0.25), "red": (1.0, 0.05, 0.03), "orange": (1.0, 0.30, 0.03), "gold": (1.0, 0.55, 0.10), "purple": (0.42, 0.10, 1.0), "pink": (1.0, 0.16, 0.5)}
PAINT = {"white": (0.80, 0.80, 0.78), "black": (0.015, 0.016, 0.018), "grey": (0.24, 0.26, 0.28), "silver": (0.55, 0.57, 0.60), "red": (0.44, 0.012, 0.014), "orange": (0.75, 0.12, 0.01), "yellow": (0.86, 0.47, 0.01), "green": (0.014, 0.19, 0.05), "blue": (0.012, 0.085, 0.39), "brown": (0.16, 0.065, 0.025), "gold": (0.65, 0.39, 0.07), "pink": (0.73, 0.25, 0.33), "purple": (0.14, 0.045, 0.26), "cream": (0.80, 0.70, 0.50)}


PICTURED = {"wood", "stone", "concrete", "leather", "fabric"}  # these take their look from a photo; FORM draws the fine surface of the others itself


def _material(name: str, textures: Path, book: dict) -> dict:
    kind, _, colour = name.partition("-")
    light = LIGHT.get(colour, LIGHT["blue"])
    plain = lambda label, tone, metal, rough, surface="", tile=0.25, **more: {"name": label, "pbrMetallicRoughness": {"baseColorFactor": [*tone, more.pop("clear", 1)], "metallicFactor": metal, "roughnessFactor": rough}, **({"extras": {"surface": surface, "tile": tile}} if surface else {}), **more}
    coat = lambda much, rough: {"extensions": {"KHR_materials_clearcoat": {"clearcoatFactor": much, "clearcoatRoughnessFactor": rough}}}
    if kind == "glow":
        return plain(f"energy {colour} lit", [0.12 * value + 0.01 for value in light], 0, 0.4, "energy", 0.3, emissiveFactor=[0.75 * value for value in light])
    if kind == "crystal":
        return plain(f"crystal {colour}", [0.12 + 0.75 * value for value in light], 0, 0.07, "crystal", 0.3, emissiveFactor=[round(0.3 * value, 3) for value in light], **coat(1, 0.02))
    if name == "glass":
        return plain("glass", (0.42, 0.62, 0.7), 0, 0.06, clear=0.16, alphaMode="BLEND")
    if name == "tint":  # dark glass that mirrors the surroundings
        return plain("tinted glass", (0.015, 0.03, 0.045), 0, 0.05, clear=0.72, alphaMode="BLEND")
    if name == "lens":
        return plain("lens", (0.012, 0.02, 0.045), 0.2, 0.04, **coat(1, 0.02))
    if name == "solar":
        return plain("solar cells", (0.008, 0.02, 0.09), 0.4, 0.16, **coat(1, 0.04))
    if name == "sail":
        return plain("sail cloth", (0.72, 0.66, 0.54), 0, 0.92)
    if kind == "screen":
        return plain("screen lit", (0.004, 0.01, 0.02), 0, 0.1, emissiveFactor=[0.05 * value for value in light])
    base, _, paint = name.partition("#")  # "painted-metal#blue"
    tone, metal, rough, folder, strength, _tile = SURFACES.get(base, SURFACES["steel"])
    metals = {"steel", "aluminium", "titanium", "painted-metal", "dark-metal"}
    if paint in PAINT:
        tone, metal, rough = PAINT[paint], 0.0 if base in metals else metal, 0.36 if base in metals else rough
    painted = base in {"painted-metal", "white-paint"} or (paint and base in metals)
    surface = "paint" if painted else {"carbon": "carbon-fiber", "gold": "brass"}.get(base, base)
    result = plain(base + (f" #{paint}" if paint else ""), tone, metal, rough, surface, 1.0, **(coat(0.8, 0.07) if painted else coat(1, 0.04) if base in {"carbon", "ceramic"} else {}))
    if base in PICTURED and (textures / folder / "color.jpg").is_file():
        result["normalTexture"] = {"index": book["picture"](textures / folder / "normal.jpg"), "scale": strength}
        if not paint:
            result["pbrMetallicRoughness"] = {"baseColorTexture": {"index": book["picture"](textures / folder / "color.jpg")}, "metallicFactor": 0, "roughnessFactor": rough}
    return result


def write_glb(design, path: Path, textures: Path, metres: float) -> dict[str, int]:
    blob, views, accessors, meshes, nodes, pictures = bytearray(), [], [], [], [], {}
    materials, material_at, counts = [], {}, {}

    def store(data: bytes, target: int | None = None) -> int:
        blob.extend(b"\0" * (-len(blob) % 4))
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), **({"target": target} if target else {})})
        blob.extend(data)
        return len(views) - 1

    def picture(file: Path) -> int:
        if file not in pictures:
            pictures[file] = (len(pictures), store(file.read_bytes()))
        return pictures[file][0]

    def numbers(array: np.ndarray, kind: str, target: int, limits: bool = False) -> int:
        code = {np.dtype("float32"): 5126, np.dtype("uint32"): 5125, np.dtype("uint16"): 5123, np.dtype("int16"): 5122}[array.dtype]
        entry = {"bufferView": store(array.tobytes(), target), "componentType": code, "count": len(array), "type": kind}
        if array.dtype == np.int16:
            entry["normalized"] = True
            views[-1]["byteStride"] = 8
        if limits:
            entry.update(min=array.min(0).tolist(), max=array.max(0).tolist())
        accessors.append(entry)
        return len(accessors) - 1

    for part in design.parts:
        by_material: dict[str, list] = {}
        for piece, material, places in part.pieces:
            points, normals, faces = piece.shaded()
            for place in places:
                whole = part.pose @ place
                turned = whole[:3, :3]
                aim = normals @ np.linalg.inv(turned)  # also right for a part that was stretched
                by_material.setdefault(material, []).append((points @ turned.T + whole[:3, 3], aim / np.maximum(np.linalg.norm(aim, axis=1, keepdims=True), 1e-9), faces, points, normals))
        primitives, total = [], 0
        for material, items in by_material.items():
            if material not in material_at:
                material_at[material] = len(materials)
                materials.append(_material(material, textures, {"picture": picture}))
            sizes = np.cumsum([0, *[len(item[0]) for item in items]])
            points = np.concatenate([item[0] for item in items]) * metres
            normals = np.concatenate([item[1] for item in items])
            faces = np.concatenate([item[2] + size for item, size in zip(items, sizes)])
            total += len(faces)
            attributes = {"POSITION": numbers(points.astype(np.float32), "VEC3", 34962, True)}
            small = np.zeros((len(normals), 4), np.int16)
            small[:, :3] = np.round(normals * 32767)
            attributes["NORMAL"] = numbers(small, "VEC3", 34962)
            if "extras" in materials[material_at[material]]:
                # A flat projection from the nearest side, in the piece's own space and in metres, so lines and grain run along the part.
                tile = SURFACES.get(material.partition("#")[0], SURFACES["steel"])[5] if "normalTexture" in materials[material_at[material]] else 1.0
                flat = []
                for *_, own, facing_way in items:
                    order = np.argsort(-np.ptp(own, axis=0), kind="stable")
                    pairs = np.array([[axis for axis in order if axis != side] for side in range(3)])
                    flat.append(np.take_along_axis(own, pairs[np.abs(facing_way).argmax(1)], axis=1))
                attributes["TEXCOORD_0"] = numbers((np.concatenate(flat) * metres / tile).astype(np.float32), "VEC2", 34962)
            index = faces.reshape(-1).astype(np.uint32 if len(points) > 65535 else np.uint16)
            primitives.append({"attributes": attributes, "indices": numbers(index, "SCALAR", 34963), "material": material_at[material]})
        counts[part.name] = total
        meshes.append({"name": part.name, "primitives": primitives})
        nodes.append({"name": part.name, "mesh": len(meshes) - 1})
    scene = {"asset": {"version": "2.0", "generator": "FORM"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes, "materials": materials, "accessors": accessors, "bufferViews": views}
    used = {"KHR_materials_clearcoat"} if any("extensions" in item for item in materials) else set()
    scene["extensionsUsed"] = sorted(used | {"KHR_mesh_quantization"})
    scene["extensionsRequired"] = ["KHR_mesh_quantization"]
    if pictures:
        scene["images"] = [{"bufferView": view, "mimeType": "image/jpeg"} for _, view in pictures.values()]
        scene["samplers"] = [{"wrapS": 10497, "wrapT": 10497}]
        scene["textures"] = [{"source": index, "sampler": 0} for index in range(len(pictures))]
    blob.extend(b"\0" * (-len(blob) % 4))
    scene["buffers"] = [{"byteLength": len(blob)}]
    text = json.dumps(scene, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(blob)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
    return counts
