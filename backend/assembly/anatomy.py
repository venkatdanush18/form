"""Select real, segmented anatomy from BodyParts3D 4.0 instead of inventing body geometry."""

from __future__ import annotations

import base64
import json
import re
import struct
from functools import lru_cache
from pathlib import Path

from .research import WIKIPEDIA, _get_json, stem

ATLAS = Path(__file__).resolve().parents[2] / ".third_party" / "human-atlas" / "public" / "models"
CREDIT = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International"
SOURCES = [
    {"title": "BodyParts3D 4.0 (Database Center for Life Science), CC BY 4.0", "url": "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html"},
    {"title": "Mitsuhashi et al. 2009, BodyParts3D: 3D structure database for anatomical concepts", "url": "https://doi.org/10.1093/nar/gkn613"},
    {"title": "Human Atlas (browser-ready conversion, MIT code)", "url": "https://github.com/ashemag/human-atlas"},
]
FILLER = {"human", "anatomy", "anatomical", "model", "adult", "male", "detailed", "3d", "study", "the", "a", "an", "of", "real", "full", "whole", "complete", "structure", "internal", "with", "parts", "organ", "organs"}
SYSTEM_LABELS = {
    "skeletal": "Skeletal", "muscular": "Muscular", "arterial": "Arteries", "venous": "Veins", "nervous": "Nervous", "respiratory": "Respiratory",
    "digestive": "Digestive", "sensory": "Sensory", "connective": "Connective tissue", "cardiac": "Heart", "reproductive": "Reproductive",
    "urinary": "Urinary", "integumentary": "Skin and hair", "endocrine": "Endocrine", "lymphatic": "Lymphatic",
}
BY_SYSTEM = {
    "skeleton": ["skeletal"], "skeletal system": ["skeletal"], "bones": ["skeletal"], "muscles": ["muscular"], "muscular system": ["muscular"],
    "nervous system": ["nervous"], "respiratory system": ["respiratory"], "digestive system": ["digestive"], "urinary system": ["urinary"],
    "circulatory system": ["cardiac", "arterial", "venous"], "cardiovascular system": ["cardiac", "arterial", "venous"], "endocrine system": ["endocrine"],
}
BY_CONCEPT = {
    "heart": ["heart"], "brain": ["brain"], "lungs": ["right lung", "left lung"], "lung": ["right lung", "left lung"], "kidneys": ["kidney"],
    "eye": ["right eye", "left eye"], "eyes": ["right eye", "left eye"], "spine": ["vertebral column"], "backbone": ["vertebral column"], "ribs": ["rib cage"],
    "teeth": ["tooth"], "hand": ["right hand"], "foot": ["right foot"], "arm": ["right upper limb"], "leg": ["right lower limb"], "knee": ["right knee"],
}
# The atlas counts the great vessels as separate structures. A heart without them cannot show where
# the blood comes from and goes to. Only the piece of the inferior vena cava next to the heart is used.
HEART_VESSELS = ["FJ3413", "FJ3411", "FJ2966", "FJ2924", "FJ3019", "FJ3645", "FJ3441", "FJ2925", "FJ2933", "FJ2944", "FJ2950", "FJ2955", "FJ3020", "FJ3040", "FJ2428"]
# Textbook colours follow the blood, not the vessel type: the lung arteries carry blood that is low in oxygen.
BLOOD = [
    (re.compile(r"pulmonary (?:trunk|artery)|vena cava|cavity of right", re.I), "venous"),
    (re.compile(r"pulmonary vein|aorta|cavity of left (?:atrium|ventricle)", re.I), "arterial"),
]


NOT_BONE = re.compile(r"\b(?:fibularis|tibialis|subscapularis|levator scapulae|iliotibial tract)\b", re.I)


def revision(name: str) -> str:
    """Added to the cache key, so that a change to one selection does not discard every other build."""
    query = _query(name)
    return "-vessels" if query == "heart" else "-bones-only" if set(BY_SYSTEM.get(query, [])) & {"skeletal", "muscular", "connective"} else ""


BODY = {"body", "human body", "human", "man", "person", ""}
MAX_NAMED = 420
# Major muscle groups, smallest region first, so a hand muscle is not swallowed by "upper limb".
MUSCLE_GROUPS = [
    ("muscle of hand", "Hand muscles"), ("muscle of foot", "Foot muscles"), ("muscle of free upper limb", "Arm muscles"), ("muscle of upper limb", "Shoulder and arm muscles"),
    ("muscle of free lower limb", "Leg muscles"), ("muscle of lower limb", "Hip and leg muscles"), ("muscle of head", "Head and face muscles"), ("muscle of neck", "Neck muscles"),
    ("muscle of back", "Back muscles"), ("muscle of abdomen", "Abdominal muscles"), ("muscle of thorax", "Chest muscles"), ("muscle of pelvis", "Pelvic muscles"),
]


@lru_cache(maxsize=1)
def load_atlas() -> dict | None:
    try:
        atlas = json.loads((ATLAS / "atlas.json").read_text(encoding="utf-8"))
        for part in atlas["parts"]:  # the atlas files these muscles, and one band of tissue, under the bones
            if part["system"] == "skeletal" and NOT_BONE.search(part["name"]):
                part["system"] = "connective" if "tract" in part["name"].casefold() else "muscular"
        return atlas
    except (OSError, ValueError):
        return None


def _query(name: str) -> str:
    return " ".join(word for word in re.findall(r"[a-z0-9]+", name.casefold()) if word not in FILLER)


def _both_sides(name: str) -> str:
    """Pair left and right copies under one name for whole-body studies."""
    plain = re.sub(r"\b(?:left|right)\s+", "", name, flags=re.IGNORECASE).strip()
    return plain[0].upper() + plain[1:] if plain else name


def select(name: str) -> dict | None:
    """Return the meshes for an anatomy request, or None when the request is not anatomy."""
    atlas = load_atlas()
    query = _query(name)
    words = set(re.findall(r"[a-z]+", name.casefold()))
    whole_body = query in BODY and bool(words & {"body", "human", "anatomy", "man", "person"})
    if not whole_body and query not in BY_SYSTEM and query not in BY_CONCEPT:
        if atlas is None:
            return None
        concepts = {item["name"].casefold(): item for item in atlas["concepts"]}
        if query not in concepts and f"right {query}" not in concepts:
            return None
    if atlas is None:
        return {"missing": True}
    concepts = {item["name"].casefold(): item for item in atlas["concepts"]}
    if whole_body:
        chosen = atlas["parts"]
    elif query in BY_SYSTEM:
        chosen = [part for part in atlas["parts"] if part["system"] in BY_SYSTEM[query]]
    else:
        names = BY_CONCEPT.get(query) or ([query] if query in concepts else [f"right {query}", f"left {query}"])
        wanted = {element for item in names if item in concepts for element in concepts[item]["elements"]}
        if query == "heart":
            wanted |= set(HEART_VESSELS)
        chosen = [part for part in atlas["parts"] if part["id"] in wanted]
        if query in {"skull", "spine", "backbone", "ribs"}:
            chosen = [part for part in chosen if part["system"] == "skeletal"]
    if not chosen:
        return None

    regions: dict[str, str] = {}
    if whole_body:
        for concept, label in reversed(MUSCLE_GROUPS):
            for element in concepts.get(concept, {}).get("elements", []):
                regions[element] = label
    groups: dict[str, dict] = {}
    for part in chosen:
        label = part["name"]
        if whole_body:
            # Hundreds of tiny vessel and ligament pieces stay together as one selectable system.
            label = {"arterial": "Arterial system", "venous": "Venous system", "connective": "Ligaments and connective tissue"}.get(part["system"]) \
                or (regions.get(part["id"], "Other muscles") if part["system"] == "muscular" else _both_sides(label))
        group = groups.setdefault(label, {"name": label, "system": SYSTEM_LABELS[part["system"]], "material": next((colour for pattern, colour in BLOOD if pattern.search(label)), part["system"]), "meshes": [], "concepts": []})
        group["meshes"].append(part["id"])
        if part["conceptId"] not in group["concepts"]:
            group["concepts"].append(part["conceptId"])
    ordered = sorted(groups.values(), key=lambda item: (item["system"], item["name"]))
    if len(ordered) > MAX_NAMED:
        by_system: dict[str, dict] = {}
        for group in ordered:
            target = by_system.setdefault(group["system"], {**group, "name": f"{group['system']} system", "meshes": [], "concepts": []})
            target["meshes"] += group["meshes"]
            target["concepts"] += group["concepts"][:4]
        ordered = list(by_system.values())
    return {"parts": ordered, "mesh_count": len(chosen), "whole_body": whole_body, "atlas_dir": str(ATLAS)}


def summaries(names: list[str], limit: int = 60) -> dict[str, dict[str, str]]:
    """Fetch the opening of each structure's own article. Missing articles simply stay missing."""
    wanted: dict[str, list[str]] = {}
    for name in names:
        wanted.setdefault(_both_sides(name).casefold(), []).append(name)
    titles, found = list(wanted)[:limit], {}
    for start in range(0, len(titles), 20):
        try:
            payload = _get_json(WIKIPEDIA, {"action": "query", "prop": "extracts|info|pageprops", "exintro": 1, "explaintext": 1, "exsentences": 2, "exlimit": 20, "inprop": "url", "redirects": 1, "titles": "|".join(titles[start:start + 20])})
        except Exception:
            break
        query = payload.get("query", {})
        origin = {}
        for step in ("normalized", "redirects"):
            for item in query.get(step, []):
                origin[item["to"].casefold()] = origin.get(item["from"].casefold(), item["from"].casefold())
        for page in query.get("pages", []):
            text = re.sub(r"\s+", " ", page.get("extract") or "").strip()
            if not text or "disambiguation" in (page.get("pageprops") or {}):
                continue
            key = origin.get(page["title"].casefold(), page["title"].casefold())
            # A redirect to a broad article is only useful if it still names this structure.
            if key in wanted and stem(key.split()[-1]) in {stem(word) for word in re.findall(r"[A-Za-z]+", text)}:
                for name in wanted[key]:
                    found[name] = {"quote": text[:420], "title": page["title"], "url": page.get("fullurl", "")}
    return found


@lru_cache(maxsize=1)
def _skin() -> dict | None:
    """The outline of a person, as smooth as a shop dummy: 22,902 points in metres, standing on the floor and facing +z."""
    atlas = load_atlas()
    part = next((item for item in (atlas or {}).get("parts", []) if item["name"] == "Skin"), None)
    if part is None or part["vertexCount"] > 65535:
        return None
    try:
        with (ATLAS / f"body-{part['chunk']}.bin").open("rb") as file:
            file.seek(part["positions"])
            points = list(struct.iter_unpack("<3f", file.read(part["vertexCount"] * 12)))
            file.seek(part["indices"])
            corners = struct.unpack(f"<{part['indexCount']}I", file.read(part["indexCount"] * 4))
    except (OSError, struct.error):
        return None
    points = [_modest(*point) for point in points]
    return {
        "height": part["bounds"][1][1],
        "positions": base64.b64encode(b"".join(struct.pack("<3f", *point) for point in points)).decode(),
        "indices": base64.b64encode(struct.pack(f"<{len(corners)}H", *corners)).decode(),
    }


def _modest(x: float, y: float, z: float) -> tuple[float, float, float]:
    """The front of the hips is flattened, so the figure is a plain outline and not a nude."""
    if abs(x) < 0.1 and 0.68 < y < 0.96:
        edge = min(1.0, (0.96 - y) / 0.05, (0.1 - abs(x)) / 0.03)
        z = min(z, z + (0.055 - z) * edge) if z > 0.055 else z
    return x, y, z


def figure(name: str) -> dict | None:
    """A person for story films. For an organ it also says where the organ is, because both come from the same body."""
    skin = _skin()
    if skin is None:
        return None
    chosen = select(name) if name else None
    if not chosen or chosen.get("missing") or chosen["whole_body"]:
        return {**skin, "place": None}
    wanted = {mesh for part in chosen["parts"] for mesh in part["meshes"]}
    boxes = [part["bounds"] for part in load_atlas()["parts"] if part["id"] in wanted]
    return {**skin, "place": [[min(box[0][axis] for box in boxes) for axis in range(3)], [max(box[1][axis] for box in boxes) for axis in range(3)]]}
