"""Ready layouts for common objects, so their names never fall back to plain blocks and build without the local model.

They are plain text in templates.txt, about one kilobyte per object. Nothing is loaded until an object is asked for.
A template says what the parts are, how big they usually are, and their outlines in one of four ways of
drawing (backend/assembly/drawing.py). There is no code per object.

    # Mug | coffee mug, cup          name | other names (all sizes are millimetres)
    = One sentence about the object.
    Handle|Body|Keeps the fingers away from the heat.|bent y|14,70,34|ceramic white|52,48,0|50,100,0 50,60,100 50,0,0 t30

Columns: name | system | what it does | way of drawing, or a plain shape, and its axis | width,height,depth | material colour |
middle x,y,z (y from the ground; more copies after ";", or "x,y,z y300*5" for five in a circle of radius 300 about y) | outline points and options.
Options: sharp (straight sides), top, bottom, both (open ends), shell (closed and hollow), t = thickness, r = roundness, n = number of blades, teeth or turns.
A bent part can have several lines with " / " between them, such as the tines of a fork.
"""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from . import drawing

FILE = Path(__file__).with_name("templates.txt")
# Words in front of a name that do not make it a different kind of object.
DESCRIBING = set("a an the my old new modern classic antique vintage simple basic plain normal standard typical big large small little mini tall short round wooden wood metal steel iron brass copper plastic glass ceramic clay stone red blue green white black yellow pink brown grey gray silver golden kitchen household traditional".split())


def _words(name: str) -> list[str]:
    return re.findall(r"[^\W_]+", name.casefold())


def _outline(text: str) -> tuple[dict, int]:
    answer: dict = {"points": [], "curved": True, "open": "closed", "round": 25, "thick": 20}
    detail = 0
    for word in text.split():
        if re.fullmatch(r"[\d.]+(?:,[\d.]+)+", word):
            answer["points"].append([float(value) for value in word.split(",")])
        elif word == "/":
            answer.setdefault("strokes", []).append(answer["points"])
            answer["points"] = []
        elif word == "sharp":
            answer["curved"] = False
        elif word in {"top", "bottom", "both", "shell"}:
            answer["open"] = word
        elif re.fullmatch(r"[trn]\d+", word):
            number = int(word[1:])
            if word[0] == "n":
                detail = number
            else:
                answer["thick" if word[0] == "t" else "round"] = number
        else:
            raise ValueError(f"unknown outline word {word}")
    return answer, detail


def shaped(name: str, way: str, outline: str) -> dict:
    """The form of a part: a plain shape, or a drawing with the shape to fall back on."""
    way, axis = [*way.split(), ""][:2]
    answer, detail = _outline(outline)
    if way not in drawing.WAYS:
        return {"shape": way, "axis": axis or "y", "detail": detail}
    found = drawing.checked({**answer, "make": way})
    if not found:
        raise ValueError(f"{name}: this outline cannot be drawn")
    if way == "flat" and axis:
        found["across"] = "xyz".index(axis)
    return {"shape": "cylinder" if way == "turned" else "box", "axis": axis or "y", "detail": detail, "drawing": found}


def _part(line: str) -> dict:
    name, system, role, shape, size, surface, place, *rest = [cell.strip() for cell in line.split("|")]
    axis = [*shape.split(), ""][1]
    width, height, depth = (float(value) for value in size.split(","))
    material, colour = [*surface.split(), "natural"][:2]
    part = {"name": name, "system": system, "role": role, "axis": axis or "y", "w": width, "h": height, "d": depth, "material": material, "colour": colour, "painted": True, "place": "at", "target": "", "pattern": "single", "count": 1}
    part.update({**shaped(name, shape, rest[0] if rest else ""), "axis": axis or "y"})
    circle = re.fullmatch(r"(\S+) ([xyz])([\d.]+)\*(\d+)", place)
    if circle:
        part.update(pos=[float(value) for value in circle[1].split(",")], ring=circle[2] + circle[3], count=int(circle[4]), pattern="ring")
        return part
    spots = [[float(value) for value in spot.split(",")] for spot in place.split(";")]
    part["pos"] = spots[0]
    if len(spots) > 1:
        part.update(count=len(spots), pattern="row", spots=spots)
    return part


def _blocks() -> list[str]:
    return re.split(r"^# ", FILE.read_text(encoding="utf-8"), flags=re.M)[1:]


@lru_cache(maxsize=1)
def names() -> dict[str, int]:
    """Every name and other name, and which template it belongs to."""
    result: dict[str, int] = {}
    for index, block in enumerate(_blocks()):
        title, _, others = block.splitlines()[0].partition("|")
        for name in [title, *others.split(",")]:
            if key := " ".join(_words(name)):
                result.setdefault(key, index)
    return result


def find(name: str) -> dict | None:
    """The layout for a name, in the form of a plan. "Old wooden chair" is a chair, and "wheelchair" is not."""
    try:
        known, words = names(), _words(name)
    except OSError:
        return None
    while words:
        text = " ".join(words)
        for key in (text, re.sub(r"s$", "", text), re.sub(r"es$", "", text)):
            if key in known:
                return read(_blocks()[known[key]])
        if words[0] not in DESCRIBING:
            return None
        words = words[1:]
    return None


def read(block: str) -> dict:
    title, summary, *lines = [line for line in block.splitlines() if line.strip()]
    return {"ready": True, "summary": summary.removeprefix("=").strip(), "unit": "mm", "parts": [_part(line) for line in lines]}
