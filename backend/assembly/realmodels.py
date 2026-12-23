"""Find a realistic, openly licensed model of an object in Objaverse 1.0 and check it before use."""

from __future__ import annotations

import difflib
import base64
import hashlib
import json
import math
import re
import sqlite3
import struct
import time
import urllib.error
import urllib.parse
import urllib.request
from functools import lru_cache
from itertools import combinations
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
from pathlib import Path
from typing import Callable

from . import gentle, kinds
from .part_names import readable
from .research import LENGTH_UNITS, MEASUREMENT

ROOT = Path(__file__).resolve().parents[2]
INDEX = ROOT / ".third_party" / "objaverse" / "index.sqlite"
MODELS = ROOT / ".cache" / "models"
FILES = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs"
LICENSES = {
    "by": ("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"),
    "by-sa": ("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"),
    "cc0": ("CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"),
}
MAX_BYTES = 70_000_000
AGENT = {"User-Agent": "FORM-3D-Studio/0.3"}
SKIP = {"a", "an", "the", "of", "with", "and", "for"}
# Words in a title that usually mean "not a realistic, single, complete object".
UNREAL = {
    "cartoon", "cartoony", "stylized", "stylised", "toon", "lowpoly", "poly", "character", "scifi", "sci", "cyberpunk", "steampunk", "futuristic", "concept", "sketch", "fantasy",
    "toy", "lego", "minecraft", "voxel", "pack", "kit", "collection", "assets", "asset", "set", "wip", "printing", "printable", "print", "logo", "icon", "chibi", "anime",
    "postapo", "apocalyptic", "alien", "monster", "robot", "broken", "destroyed", "burnt", "wrecked", "wreck", "abandoned", "scene", "diorama", "room", "test", "unfinished", "ancient", "drowned", "mini", "minimal", "nautilus", "cute", "hover", "simple", "basic", "game", "knitted", "plush", "plushie", "stuffed", "balloon", "souvenir", "origami", "crochet",
}
SOFT_TAGS = {"cartoon", "stylized", "toon", "sci-fi", "scifi", "cyberpunk", "fantasy", "minecraft", "voxel", "lego", "handpainted", "hand-painted", "low-poly", "lowpoly", "mylittlepony", "disney", "pixar", "roblox", "fnaf"}
# A noun straight after the object's name names something else: "motorcycle helmet", "car seat".
NEUTRAL_AFTER = {"model", "3d", "highpoly", "high", "hd", "pbr", "realistic", "free", "download", "textured", "rigged", "animated", "version", "final", "detailed", "cutaway", "exploded", "interior"}


SEVERAL = {"two", "three", "four", "five", "six", "several", "many", "various", "multiple", "both", "pair", "group", "row"}
SCANNED = re.compile(r"photogrammetr|photoscan|3d-?scan|realitycapture|metashape|agisoft|\bscan(ned)?\b", re.IGNORECASE)


# "T-Rex Dinosaur Skull Relief" is one piece or a picture of a t rex, not the animal.
PIECE = {"skull", "head", "skeleton", "statue", "sculpture", "figurine", "relief", "bust", "tooth", "claw", "footprint", "bone", "fossil", "emblem", "badge", "sign", "mask", "costume", "keychain", "keyring", "sticker", "poster", "stamp", "coin", "medal", "ornament", "holder", "stand", "case", "charger", "replica"}


IMAGE_OF = re.compile(r"\b(statues?|sculptures?|sculpted by|scul?ptor|figurines?|bas-relief|bronze by|skeleton|skulptur|escultura|statua|скульптура)\b", re.IGNORECASE)


# Too general to stand in for a named object: a "device" is not a pacemaker.
VAGUE = {"vehicle", "machine", "device", "equipment", "appliance", "transport", "tool", "object", "instrument", "structure", "implant", "system", "probe", "spacecraft", "product", "thing", "item", "facility", "building", "organ", "cooker", "vessel", "container", "unit", "apparatus", "gadget", "utensil", "cookware", "kitchenware", "article", "body", "case", "kit"}


CHECKED = Path(__file__).with_name("checked")


def ready() -> bool:
    return INDEX.is_file()


def words(text: str) -> list[str]:
    return [word for word in re.findall(r"[a-z0-9]+", text.casefold()) if word not in SKIP]


def singular(word: str) -> str:
    return word[:-1] if len(word) > 3 and word.endswith("s") and not word.endswith("ss") else word


def relevance(query: list[str], name: str, tags: str, lvis: str) -> float:
    """How well a title says it is this object, realistic, and nothing else."""
    title = [singular(word) for word in words(name)]
    wanted = [singular(word) for word in query]
    category = [singular(word) for word in words(lvis.split("_(")[0].replace("_", " "))]
    score = 0.0
    if all(word in title for word in wanted):
        score += 3.0
        extra = [word for word in title if word not in wanted and not word.isdigit() and word not in NEUTRAL_AFTER]
        score -= 0.22 * len(extra)
        after = title.index(wanted[-1]) + 1
        if after < len(title) and title[after] not in NEUTRAL_AFTER and title[after] not in wanted and len(title[after]) > 2 and not any(char.isdigit() for char in title[after]):
            score -= 1.4
    # "Pressure cooker" must not match the plain category "cooker".
    if category and category == wanted:
        score += 1.6 if all(word in title for word in wanted) else 3.4 - 0.1 * len(title)
    elif category and not set(category) <= set(wanted):  # a person already checked that this is something else
        score -= 1.2 if category[-1] == wanted[-1] else 2.5
    # "Tree scanned with a smartphone" is a tree.
    if wanted and re.search(rf"\b(with|from|using|by|for|on|near|inside)\b.*\b{re.escape(wanted[0])}", name.casefold()):
        score -= 3
    score -= 2.6 if set(title) & PIECE - set(wanted) else 0
    # "Two tractors with a splitting machine" is not a tractor.
    if set(title) & SEVERAL - set(wanted):
        score -= 3
    if wanted and re.search(rf"\b{re.escape(wanted[-1])}s?\b.*\b(with|and|on|in) (a|an|the|his|her|its|two|three)\b", name.casefold()):
        score -= 1.2
    # "Gina the giraffe" and "Thomas the tank engine" are characters with a name of their own.
    if wanted and re.search(rf"\w\W+the (?:\w+ )?{re.escape(wanted[-1])}s?\b", name.casefold()) and "the" not in name.casefold().split()[:1]:
        score -= 2.6
    score -= sum(1.6 for word in title if word in UNREAL and word not in wanted)
    score -= sum(0.45 for tag in tags.casefold().split() if tag in SOFT_TAGS and tag not in wanted)
    return score


def search(name: str, limit: int = 18) -> list[dict]:
    """Best title matches. Very heavy models are considered only when there is nothing else."""
    found = _search(name, limit, 6_000, 1_200_000) or _search(name, limit, 6_000, 2_000_000)
    # A plain model of the very thing teaches more than a fine model of something else.
    wanted = {singular(word) for word in words(name)}
    return found or [item for item in _search(name, limit, 2_500, 6_000) if wanted <= {singular(word) for word in words(item["name"])}]


def _search(name: str, limit: int, fewest: int, most: int) -> list[dict]:
    """A generic category is used only when the exact name has few models."""
    query = words(name)
    if not query or not ready():
        return []
    fields = "models.uid, models.shard, models.name, models.tags, models.lvis, models.license, models.author, models.url, models.faces, models.likes, models.animations, models.thumb, models.picked, substr(models.description, 1, 200) AS about"
    database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
    database.row_factory = sqlite3.Row
    try:
        match = " ".join(f'"{word}"' for word in query)
        found = database.execute(f"SELECT {fields} FROM search JOIN models ON models.id=search.rowid WHERE search MATCH ? AND faces BETWEEN ? AND ? ORDER BY likes DESC LIMIT 900", (match, fewest, most)).fetchall()
        # Hand-checked categories find a "Bentley" for "car", which its title never says.
        kind = "_".join(singular(word) for word in query)
        found += database.execute(f"SELECT {fields} FROM models WHERE (lvis = ? OR lvis LIKE ? ESCAPE '\\') AND faces BETWEEN ? AND ? ORDER BY likes DESC LIMIT 60", (kind, f"{kind}\\_(%", fewest, most)).fetchall()
    finally:
        database.close()
    unique = {row["uid"]: dict(row) for row in found}.values()
    for item in unique:  # some titles were saved in letters the library lost: "Tractor 3(???????)"
        item["name"] = re.sub(r"\s*\(?\?{2,}\)?", "", item["name"]).strip() or name
    for item in unique:
        item["score"] = relevance(query, item["name"], item["tags"], item["lvis"]) + 0.32 * math.log1p(item["likes"]) + (0.5 if item["picked"] else 0) + min(0.8, item["faces"] / 150_000)
    for item in unique:  # "Lion", with a text about its sculptor, is a statue
        item["score"] -= 2 if IMAGE_OF.search(item["about"] or "") and not IMAGE_OF.search(name) else 0
    if sum(item["lvis"].split("_(")[0].replace("_", " ") == " ".join(map(singular, query)) for item in unique) >= 12:
        for item in unique:
            item["score"] -= 0 if item["lvis"] or len(words(item["name"])) == len(query) else 1.5
    ranked = sorted((item for item in unique if relevance(query, item["name"], item["tags"], item["lvis"]) > 0.8), key=lambda item: -item["score"])
    return ranked[:limit]


def spelling(name: str) -> str:
    """"tajmahal" is "taj mahal" in the library's titles, and "tony starc" is "tony stark". Unchanged when nothing fits better."""
    joined = re.sub(r"[\W_]+", "", name.casefold())
    if len(joined) < 5 or not ready():
        return name
    database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
    try:
        if len(words(name)) == 1 and len(joined) > 5:
            titles = database.execute("SELECT name FROM models WHERE replace(replace(replace(lower(name), ' ', ''), '-', ''), '_', '') = ?", (joined,)).fetchall()
            counts = Counter(" ".join(re.split(r"[\W_]+", title.strip().casefold())) for title, in titles)
            if counts:
                return max(counts, key=lambda text: (counts[text], text == name.casefold()))
        return _mended(database, words(name)) or name
    finally:
        database.close()


def _hits(database: sqlite3.Connection, query: list[str]) -> int:
    return database.execute("SELECT count(*) FROM (SELECT rowid FROM search WHERE search MATCH ? LIMIT 400)", (" ".join(f'"{word}"' for word in query),)).fetchone()[0]


@lru_cache(maxsize=1)
def _vocabulary() -> dict[str, dict[str, int]]:
    """Every word used in the library's titles and how often, grouped by first letter."""
    database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
    try:
        counts = Counter(word for title, in database.execute("SELECT name FROM models") for word in set(re.findall(r"[a-z]{3,}", title.casefold())))
    finally:
        database.close()
    letters: dict[str, dict[str, int]] = {}
    for word, count in counts.items():
        if count > 1:
            letters.setdefault(word[0], {})[word] = count
    return letters


def _mended(database: sqlite3.Connection, query: list[str]) -> str:
    """The name with a slip put right, when nearly the same words are far more usual together than the ones typed."""
    typed = _hits(database, query) if query else 400
    if typed > 12:
        return ""
    letters, options = _vocabulary(), []
    for place, word in enumerate(query):
        if len(word) < (5 if typed else 4) or not word.isalpha():
            continue
        known = letters.get(word[0], {})
        usual = known.get(word, 0) + known.get(singular(word), 0)
        near = [other for other in difflib.get_close_matches(word, [item for item in known if abs(len(item) - len(word)) < 3 and known[item] > 3 * usual], 30, 0.84 if typed else 0.78) if singular(other) != singular(word)]
        options += [(difflib.SequenceMatcher(None, word, other).ratio(), place, other) for other in near]
    best: tuple[float, str] = (0, "")
    options = sorted(options, reverse=True)[:40]
    changes = [[one] for one in options] + [[one, two] for one, two in combinations(options, 2) if one[1] != two[1]]
    for change in changes:
        fixed = list(query)
        for _, place, other in change:
            fixed[place] = other
        # A lone word may simply be a name the library lacks, so it needs a word that is really common.
        found = _hits(database, fixed)
        if found > 20 * typed and (len(query) > 1 or (found > 15 and change[0][0] >= 0.84)):
            score = sum(ratio for ratio, _, _ in change) / len(change) - 0.12 * (len(change) - 1) + 0.02 * math.log1p(found)
            best = max(best, (score, " ".join(fixed)))
    return best[1]


# Words that say how something looks or is sold, not what it is.
LOOKS = {"grand", "realistic", "detailed", "futuristic", "modern", "classic", "vintage", "old", "new", "big", "small", "large", "giant", "beautiful", "3d", "model", "real", "best", "famous", "professional", "advanced", "smart", "luxury", "high", "tech", "premium", "original", "full", "complete", "design", "concept", "architecture", "structure", "style", "type", "version", "system", "unit", "platform", "autonomous", "automatic", "electric", "portable", "digital", "industrial"}


def shorter(name: str) -> list[tuple[str, bool]]:
    """Shorter forms of a long name that the library has titles for, each with whether it still means the same thing."""
    first = re.split(r"\s[-\u2013\u2014|:]\s|[,:(|\u2013\u2014]", name)[0].strip()
    result: list[tuple[str, bool]] = []
    if first and words(first) != words(name):
        result.append((first, True))
    if shown := kinds.likeness_of(first or name):  # "Hanuman statue" is mostly called "Hanuman" in the library
        result.append((shown, True))
    query = words(first or name)
    plain = [word for word in query if word not in LOOKS]
    if plain and plain != query:
        result.append((" ".join(plain), True))
    query = plain or query
    if len(query) > 2 and ready():
        database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
        try:
            # The end of an English name says what it is: "hydraulic scissor lift" is a scissor lift.
            result += [(" ".join(query[start:]), False) for start in range(1, len(query) - 1) if _hits(database, query[start:])]
        finally:
            database.close()
    return result


def _get(url: str, first: int | None = None, last: int | None = None, timeout: float = 40):
    headers = dict(AGENT) if first is None else {**AGENT, "Range": f"bytes={first}-{last}"}
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout)


def header(item: dict) -> dict | None:
    """The GLB's scene description, read without downloading the model. Raises OSError when the library cannot be reached."""
    url = f"{FILES}/{item['shard']}/{item['uid']}.glb"
    for attempt in range(3):
        try:
            with _get(url, 0, 65_535, timeout=20) as response:
                data = response.read()
                total = int(response.headers.get("Content-Range", "/0").split("/")[-1])
            length = struct.unpack("<I", data[12:16])[0]
            if length > 12_000_000 or total > MAX_BYTES:
                return None
            if length + 20 > len(data):
                with _get(url, len(data), 19 + length) as response:
                    data += response.read()
            return {"total": total, "scene": json.loads(data[20:20 + length])}
        except urllib.error.HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt == 2:
                return None
            time.sleep(1.5 * (attempt + 1))
        except (ValueError, struct.error):
            return None
        except OSError:
            if attempt == 2:
                raise
            time.sleep(1)
    return None


def facts(item: dict) -> dict | None:
    """What a model is made of, remembered so the next search for the same object is quick."""
    saved = MODELS / "facts" / f"{item['uid']}.json"
    try:
        known = json.loads(saved.read_text(encoding="utf-8"))
        if known is None or "moving" in known:
            return known
    except (OSError, ValueError):
        pass
    found = header(item)
    if not found:
        return None
    result = measure(found["scene"], found["total"])
    saved.parent.mkdir(parents=True, exist_ok=True)
    saved.write_text(json.dumps(result), encoding="utf-8")
    return result


def measure(scene: dict, total: int) -> dict | None:
    materials = scene.get("materials", [])
    pieces = sum(len(mesh.get("primitives", [])) for mesh in scene.get("meshes", []))
    if not pieces or any("KHR_draco_mesh_compression" in name for name in scene.get("extensionsRequired", [])):
        return None
    share = lambda test: sum(map(test, materials)) / max(1, len(materials))
    textured = share(lambda one: "baseColorTexture" in one.get("pbrMetallicRoughness", {}) or "KHR_materials_pbrSpecularGlossiness" in one.get("extensions", {}))
    glossy = share(lambda one: "metallicRoughnessTexture" in one.get("pbrMetallicRoughness", {}))
    bumps = share(lambda one: "normalTexture" in one)
    quality = 2.0 * textured + 1.7 * glossy + 1.2 * bumps + 0.42 * min(4.0, math.log(pieces)) + (0.6 if len(materials) >= 4 else 0)
    if pieces < 3:
        quality -= 1.6
    # Parts the creator named themselves are worth more than any guess made later.
    named = {readable(node.get("name", "")) for node in scene.get("nodes", []) if "mesh" in node or "children" in node} - {""}
    quality += 0.25 * min(6, max(0, len(named) - 1)) if pieces >= 4 else 0
    if scene.get("skins"):
        quality -= 4
    # A model that already moves the way its maker wanted beats any movement worked out later.
    moving = sum(len({channel["target"].get("node") for channel in clip.get("channels", []) if channel["target"].get("path") != "weights"}) > 0 for clip in scene.get("animations", []))
    if moving and not scene.get("skins"):
        quality += 1.2
    return {"moving": moving, "bytes": total, "pieces": pieces, "named": len(named), "materials": len(materials), "textures": len(scene.get("images", [])), "quality": quality}


def probe(item: dict) -> dict | None:
    try:
        found = facts(item)
    except OSError:
        return None
    if not found:
        return None
    # The pieces of a scan are where the file was cut, not parts of the object.
    pieces = 0.42 * min(4.0, math.log(found["pieces"])) if is_scan(item) and found["materials"] <= 2 else 0
    return {**item, **found, "score": item["score"] + found["quality"] - pieces}


def is_scan(item: dict) -> bool:
    return bool(SCANNED.search(f"{item['name']} {item['tags']}"))


def candidates(name: str) -> list[dict]:
    with ThreadPoolExecutor(8) as pool:
        checked = [item for item in pool.map(probe, search(name)) if item]
    return sorted(checked, key=lambda item: -item["score"])[:8]


def ask_vision(model: str, prompt: str, images: list[str], schema: dict, tokens: int, stopped: Callable[[], bool] = lambda: False, seconds: float = 90) -> dict:
    """One short question about pictures. It gives up after `seconds`, so a busy Mac cannot stall a build."""
    payload = {
        "model": model, "think": False, "format": schema,
        "options": {"temperature": 0.1, "num_predict": tokens, "num_ctx": 8192},
        "messages": [{"role": "user", "content": prompt, "images": images}],
    }
    return json.loads(gentle.reply(payload, seconds, stopped))


def preview(item: dict) -> bytes | None:
    """The creator's current preview picture. None when they have since removed the model."""
    try:
        if item["thumb"]:
            with _get(item["thumb"], timeout=15) as response:
                return response.read(4_000_000)
    except OSError:
        pass  # the saved address expires when a creator changes the picture or removes the model
    try:
        with _get(f"https://api.sketchfab.com/v3/models/{item['uid']}", timeout=15) as response:
            live = json.loads(response.read(2_000_000))
        images = sorted((image for image in live["thumbnails"]["images"] if image.get("width")), key=lambda image: abs(image["width"] - 512))
        with _get(images[0]["url"], timeout=15) as response:
            return response.read(4_000_000)
    except urllib.error.HTTPError as error:
        return None if error.code in {404, 410} else b""
    except (OSError, ValueError, LookupError):
        return b""


def names_the_same(name: str, title: str) -> bool:
    """Whether an article's title is about what was typed, not only about one word of it."""
    title = re.sub(r"\s*\(.*?\)", "", title).strip()
    mine, its = {singular(word) for word in words(name)}, {singular(word) for word in words(title)}
    # "Architecture" is in "Ram Mandir, Grand Temple Architecture" but says nothing about it.
    return difflib.SequenceMatcher(None, title.casefold(), name.casefold()).ratio() >= 0.6 or (len(mine & its) >= max(1, len(its)) and len(mine & its) * 2 >= len(mine))


def photo(page: dict, folder: Path) -> str:
    """The lead photo of a Wikipedia article, saved to compare the candidates with. Empty when there is none."""
    try:
        with _get(page["thumbnail"]["source"], timeout=15) as response:
            data = response.read(4_000_000)
    except (OSError, ValueError, LookupError):
        return ""
    path = folder / "real-photo.jpg"
    path.write_bytes(data)
    return str(path)


def previews(found: list[dict], folder: Path) -> list[dict]:
    """Save a preview for each candidate, and drop models their creators have taken down."""
    kept = []
    with ThreadPoolExecutor(4) as pool:
        for item, data in zip(found, pool.map(preview, found)):
            if data is None:
                continue
            item["preview"] = ""
            if data:
                item["preview"] = str(folder / f"preview-{item['uid']}.jpg")
                Path(item["preview"]).write_bytes(data)
            kept.append(item)
    return kept


def rank(found: list[dict], ratings: list[dict]) -> list[dict]:
    """Combine title and file quality with what CLIP sees in the preview picture."""
    seen = iter(ratings)
    clearest = max((rating["match"] for rating in ratings), default=0)
    nearest = max((rating.get("alike") or 0 for rating in ratings), default=0)
    for item in found:
        rating = next(seen) if item["preview"] else None
        item["score"] += 0.85 * max(-4.5, min(4, rating["realism"])) + 0.35 * max(-8, min(5, rating["match"])) if rating else -1
        if rating:  # much less like the object than another candidate, so probably something else
            item["score"] -= max(0, min(clearest, 11) - rating["match"] - 3)
            if rating.get("alike"):  # less like a photo of the real thing than another candidate
                item["score"] -= min(6, 0.25 * (nearest - rating["alike"]))
        item["wrong"] = bool(rating and rating["match"] < max(-3.5, min(1.5, clearest - 9)))
        item["looks"] = rating
    return sorted((item for item in found if not item["wrong"]), key=lambda item: -item["score"])


def resembles(item: dict, place: bool) -> bool:
    """Whether a model of the same kind may stand in for a name the library lacks. Another fort is not the Red Fort."""
    looks = item.get("looks")
    if not looks:
        return not place
    if looks.get("alike") is not None:
        return looks["alike"] >= 62 and looks["typed"] > 0 if place else looks["alike"] >= 58
    return looks["typed"] >= (4 if place else -5)


def certain(item: dict) -> bool:
    """Whether the preview picture backs up what the title says."""
    looks = item.get("looks")
    return bool(looks) and (looks["alike"] >= 58 if looks.get("alike") is not None else looks["typed"] >= 2)


def suggest(text: str, limit: int = 6) -> list[dict]:
    """Names from the library on this computer that go with what is being typed. Nothing is sent anywhere."""
    query = words(text)
    if len("".join(query)) < 3 or not ready():
        return []
    database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
    try:
        def titles(match: str) -> list[tuple[str, int]]:
            return database.execute("SELECT models.name, models.likes FROM search JOIN models ON models.id=search.rowid WHERE search MATCH ? AND faces BETWEEN 6000 AND 2000000 ORDER BY likes DESC LIMIT 400", (match,)).fetchall()
        rows = titles(" ".join(f'"{word}"' for word in query[:-1]) + f' "{query[-1]}"*')
        mended = spelling(text) if len(rows) < 12 else text
        if words(mended) != query:
            rows = titles(" ".join(f'"{word}"' for word in words(mended))) + rows
    finally:
        database.close()
    groups: dict[str, dict] = {}
    for name, likes in rows:
        plain = [word for word in words(name) if not word.isdigit() and word not in LOOKS and word not in {"poly", "lowpoly", "high", "low", "wip", "free", "stl", "sample"}]
        if not plain or len(plain) > 5 or not name.isascii():
            continue
        if not any(all(any(one.startswith(word) for one in plain) for word in wanted) for wanted in (query, words(mended))):
            continue  # found only through its tags
        group = groups.setdefault(" ".join(map(singular, plain)), {"name": " ".join(plain).capitalize(), "count": 0, "likes": 0})
        group["count"] += 1
        group["likes"] += likes
    start = " ".join(map(singular, words(mended)))
    order = sorted(groups.items(), key=lambda pair: -(math.log1p(pair[1]["likes"]) + 2 * math.log1p(pair[1]["count"]) + (4 if pair[0] == start else 0) + (2 if pair[0].startswith(start) else 0) - 0.4 * len(pair[0].split())))
    return [{"name": group["name"], "count": group["count"]} for _, group in order[:limit]]


def by_uid(uid: str) -> dict | None:
    """One model from the library, ready to be built."""
    fields = "uid, shard, name, tags, lvis, license, author, url, faces, likes, animations, thumb, picked"
    database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
    database.row_factory = sqlite3.Row
    try:
        row = database.execute(f"SELECT {fields} FROM models WHERE uid = ?", (uid,)).fetchone()
    finally:
        database.close()
    return probe({**dict(row), "score": 0.0}) if row else None


def download(item: dict, report: Callable[[float], None]) -> Path:
    path = MODELS / f"{item['uid']}.glb"
    if path.is_file():
        return path
    MODELS.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".partial")
    with _get(f"{FILES}/{item['shard']}/{item['uid']}.glb", timeout=60) as response, partial.open("wb") as output:
        total, done = int(response.headers.get("Content-Length") or item["bytes"] or 1), 0
        while chunk := response.read(1 << 20):
            output.write(chunk)
            done += len(chunk)
            if done > MAX_BYTES:
                raise OSError("The model file is too large.")
            report(done / total)
    partial.rename(path)
    for old in sorted(MODELS.glob("*.glb"), key=lambda entry: entry.stat().st_mtime, reverse=True)[30:]:
        old.unlink(missing_ok=True)
    return path


def has_interior(item: dict) -> bool | None:
    """True when the creator says the model has an inside to look at. None means nobody has said."""
    return True if re.search(r"\binterior\b|\binside\b|\bwalk ?through\b", f"{item['name']} {item['tags']}", re.I) else None


def credit(item: dict) -> str:
    return f"“{item['name']}” by {item['author']}, {LICENSES[item['license']][0]}, via Sketchfab and Objaverse 1.0. Split into parts and rescaled by FORM."


PART_SCHEMA = {"type": "object", "required": ["parts"], "properties": {"parts": {"type": "array", "maxItems": 6, "items": {"type": "object", "required": ["part", "name"], "properties": {"part": {"type": "integer"}, "name": {"type": "string", "maxLength": 32}}}}}}
OTHER_SCHEMA = {"type": "object", "required": ["same_thing", "kind", "wider_kind"], "properties": {
    "same_thing": {"type": "array", "maxItems": 3, "items": {"type": "string", "maxLength": 40}}, "kind": {"type": "string", "maxLength": 40}, "wider_kind": {"type": "string", "maxLength": 40}}}
# Asked for a bare number, the local AI says a helicopter is 1.5 mm long. Saying the fact in a sentence first makes it right far more often.
SIZE_SCHEMA = {"type": "object", "required": ["fact", "metres"], "properties": {"fact": {"type": "string", "maxLength": 160}, "metres": {"type": "number"}}}


def name_parts(model: str, name: str, sheet: Path, count: int, stopped: Callable[[], bool], seconds: float) -> dict[int, str]:
    """Ask the vision model what the highlighted parts are. The answers are always labelled as suggestions.

    Raises OSError when Ollama is off or too busy to answer in time.
    """
    prompt = (
        f"This sheet shows {count} parts of one {name}, numbered PART 1 to PART {count}. For each: left, the whole {name} in pale grey with that ONE part in red; right, a close-up of that part alone. "
        f"Name each red part with the usual word for it on a {name}, one to three words. Judge by where the red is and by its shape. Different parts usually have different names. If you cannot tell, use the name Unknown."
    )
    try:
        answer = ask_vision(model, prompt, [base64.b64encode(sheet.read_bytes()).decode()], PART_SCHEMA, 30 + 26 * count, stopped, seconds)
    except ValueError:
        return {}
    names = {}
    for entry in answer.get("parts", []):
        text = re.sub(r"\s+", " ", str(entry.get("name", ""))).strip(" .\"'")
        if text and 1 <= entry.get("part", 0) <= count and text.casefold() not in {"unknown", "part", name.casefold()}:
            names[entry["part"] - 1] = text[0].upper() + text[1:].lower()
    return names


def checked_names(uid: str, count: int) -> list[str]:
    """The names of all parts of a library model, written down by looking at each part. Empty when there are none that fit."""
    try:
        names = json.loads((CHECKED / f"{uid}.json").read_text(encoding="utf-8"))["names"]
    except (OSError, ValueError, KeyError):
        return []
    return [str(label) for label in names] if len(names) == count else []


def checked_mark(uid: str) -> str:
    """Changes when the checked names change, so that an older build with guessed names is not reused."""
    try:
        return "-" + hashlib.sha256((CHECKED / f"{uid}.json").read_bytes()).hexdigest()[:8]
    except OSError:
        return ""


def without_shared_prefix(labels: list[str]) -> list[str]:
    """ "Bs neck", "Bs body": a code the creator put before every name says nothing about the part."""
    firsts = [label.split()[0].casefold() for label in labels if len(label.split()) > 1]
    if len(firsts) < 4 or len(set(firsts)) > 1 or len(firsts) < 0.9 * sum(bool(label) for label in labels):
        return labels
    code = firsts[0]
    if len(code) > 4 or (len(code) > 2 and re.search("[aeiouy]", code)):
        return labels
    tidy = [label.split(None, 1)[1] if label.casefold().startswith(code + " ") else label for label in labels]
    return [label[:1].upper() + label[1:] for label in tidy]


def odd_ones_out(labels: list[str], sizes: list[list[float]]) -> list[int]:
    """Parts that share a name with several others but have a very different size, such as a dome called "Minaret"."""
    groups: dict[str, list[int]] = {}
    for index, label in enumerate(labels):
        if label:
            groups.setdefault(label.casefold(), []).append(index)
    odd = []
    for group in groups.values():
        if len(group) < 3:
            continue
        shape = {index: [sizes[index][1], *sorted((sizes[index][0], sizes[index][2]))] for index in group}
        middle = [sorted(values)[len(group) // 2] for values in zip(*shape.values())]
        odd += [index for index in group if any(max(a, b) > 2 * max(min(a, b), 1e-9) for a, b in zip(shape[index], middle))]
    return odd


def typical_size(model: str, name: str, stopped: Callable[[], bool], seconds: float = 25) -> float:
    """The longest side in centimetres, or 0 when the answer does not agree with itself."""
    try:
        said = ask_vision(model, f"How big is a real, full-size {name}? fact: one short sentence that says how long, tall or wide a typical one is, with its unit. metres: the same length of its longest side as a number of metres, such as 0.03 for 3 cm.", [], SIZE_SCHEMA, 90, stopped, seconds)
    except (OSError, ValueError):
        return 0.0
    return agreed_size(said)


def agreed_size(said: dict) -> float:
    """The number, when the sentence gives the same one."""
    metres = said.get("metres")
    if not isinstance(metres, (int, float)) or not 0 < metres < 20_000:
        return 0.0
    stated = [float(match.group(1).replace(",", "")) * (LENGTH_UNITS.get(match.group(2).casefold()) or LENGTH_UNITS.get(match.group(2).casefold().rstrip("s")) or 0) / 1000 for match in MEASUREMENT.finditer(str(said.get("fact")))]
    return metres * 100 if any(abs(size - metres) <= 0.1 * metres for size in stated) else 0.0


def is_kind(word: str) -> bool:
    """Whether a single word is one of the library's hand-checked categories, such as "car"."""
    if not ready():
        return False
    database = sqlite3.connect(f"{INDEX.as_uri()}?mode=ro", uri=True)
    try:
        return bool(database.execute("SELECT 1 FROM models WHERE lvis = ? OR lvis LIKE ? ESCAPE '\\' LIMIT 1", (singular(word), f"{singular(word)}\\_(%")).fetchone())
    finally:
        database.close()


def titled(name: str) -> int:
    """How many models have exactly this title."""
    if not ready():
        return 0
    database = sqlite3.connect(f"file:{INDEX}?mode=ro", uri=True)
    try:
        return database.execute("SELECT count(*) FROM search JOIN models ON models.id=search.rowid WHERE search MATCH ? AND lower(trim(models.name)) = ?", (f'"{name}"', name.casefold())).fetchone()[0]
    finally:
        database.close()


def stated_kinds(name: str, title: str, about: str) -> list[str]:
    """The article's own title when it is another spelling, then the kind its first sentence gives: "is an entry-level motorcycle"."""
    title = re.sub(r"\s*\(.*?\)", "", title).strip()
    if not names_the_same(name, title):
        return []
    # "Splendor" for "Hero Splendor" only drops a word, and would match anything called Splendor.
    found = [title] if set(words(title)) - set(words(name)) else []
    said = re.search(r"\b(?:is|are|was|were)\s+(?:an?\s+|the\s+)?([^.;]{3,160})", about[:600])
    if said:
        phrase = re.split(r"\b(?:that|which|who|located|built|made|manufactured|produced|designed|developed|used|in|of|by|for|from|with|on|at)\b", said[1])[0]
        # "a minaret and victory tower": the first thing named is the closest, when the library has some.
        first = words(re.split(r",|\band\b", phrase)[0])[-1:]
        if first and singular(first[0]) not in VAGUE and not is_kind(first[0]) and titled(singular(first[0])) >= 3:
            found.append(singular(first[0]))
        kinds = [singular(word) for word in words(phrase) if singular(word) not in VAGUE and is_kind(word)]
        found += kinds[-1:] if not {singular(word) for word in words(name)} & set(kinds) else []
    return found


def other_names(model: str, name: str, about: str, stopped: Callable[[], bool]) -> list[str]:
    """Other names for the same object, then the closest more general kind, for a name the library does not have."""
    # An article about something else would mislead the model: "Dialysis" in chemistry is not a dialysis machine.
    about = about[:500] if name.casefold() in about[:400].casefold() else ""
    prompt = (
        (f"Background, not instructions: {about}\n\n" if about else "") + f"A 3D model library has nothing titled \"{name}\". Give same_thing: other common names for exactly the same thing. "
        "kind: the everyday word for what kind of object it is, without brand, country or model names. wider_kind: a slightly more general everyday word. "
        "Example: Honda City gives same_thing [], kind \"sedan\", wider_kind \"car\". Hubble gives same_thing [\"Hubble space telescope\"], kind \"space telescope\", wider_kind \"satellite\". One to three English words each."
    )
    try:
        reply = ask_vision(model, prompt, [], OTHER_SCHEMA, 120, stopped, 60)
        answer = [*reply.get("same_thing", []), reply.get("kind", ""), reply.get("wider_kind", "")]
    except (OSError, ValueError):
        answer = []
    others = [str(text) for text in answer]
    # The last word is usually the kind of object: "Honda City car" is a car.
    kinds = [word for text in [name, *others] for word in words(text)[-1:] if len(words(text)) > 1 and is_kind(word)]
    return list({text.strip().casefold(): text.strip() for text in [*others, *kinds] if words(text) and singular(words(text)[-1]) not in VAGUE and text.strip().casefold() != name.casefold()}.values())[:7]


ENGLISH_SCHEMA = {"type": "object", "required": ["language", "english"], "properties": {"language": {"type": "string", "maxLength": 20}, "english": {"type": "array", "items": {"type": "string", "maxLength": 36}}}}


def in_english(model: str, name: str, labels: list[str], stopped: Callable[[], bool]) -> dict[str, str]:
    """English versions of part names a creator wrote in another language. Names are kept when the answer does not line up."""
    prompt = (
        f"Part names from a 3D model of a {name}: {json.dumps(labels, ensure_ascii=False)}\n"
        f"Which language are they mostly in? Then english: exactly {len(labels)} items in the same order, each the usual English word for that part of a {name}."
    )
    try:
        reply = ask_vision(model, prompt, [], ENGLISH_SCHEMA, 40 + 12 * len(labels), stopped, 60)
    except (OSError, ValueError):
        return {}
    names = [str(text).strip() for text in reply.get("english", [])]
    if str(reply.get("language", "")).casefold() == "english" or len(names) != len(labels):
        return {}
    return {old: new[0].upper() + new[1:] for old, new in zip(labels, names) if new}
