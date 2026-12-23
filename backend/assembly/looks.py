"""The colour and the light of each part of a drawn object.

A colour comes from the part's own name ("Red lamp"), from a sentence that names the part, from what the
part is for on every machine (a brake light is red), or from the plan. The rules are about kinds of part,
never about one object.
"""

from __future__ import annotations

import re

COLOURS = {  # as paint or plastic looks in daylight
    "white": (236, 236, 232), "black": (28, 29, 31), "grey": (134, 139, 144), "silver": (196, 200, 204), "red": (178, 28, 30), "orange": (226, 98, 22), "yellow": (240, 184, 20),
    "green": (32, 122, 62), "blue": (26, 82, 168), "brown": (112, 72, 44), "gold": (212, 168, 74), "pink": (222, 138, 156), "purple": (104, 60, 140), "cream": (232, 220, 190),
}
CHOICES = ["natural", *COLOURS]  # what a plan may say
SAME = {"gray": "grey", "amber": "orange", "golden": "gold", "beige": "cream", "violet": "purple", "clear": "natural"}
_WORDS = "|".join([*COLOURS, *SAME])
WORD = re.compile(rf"\b({_WORDS})\b", re.I)
PAINTABLE = {"painted-metal", "white-paint", "plastic", "fabric", "leather", "ceramic", "glass", "rubber", "organic", "water"}
METAL = {"steel", "dark-metal", "aluminium"}
PAINT = {"white", "black", "red", "orange", "yellow", "green", "blue", "cream"}  # on metal these can only be paint
MEANING = [  # colours that road and safety rules fix for every machine
    (re.compile(r"\b(?:tail|brake|stop|rear)[ -]?(?:lights?|lamps?)\b", re.I), "red"),
    (re.compile(r"\b(?:indicator|turn[ -]?signal|blinker|hazard)s?\b(?=.*\b(?:lights?|lamps?|lens(?:es)?)\b)|\b(?:turn[ -]?signal|blinker)s?\b", re.I), "orange"),
    (re.compile(r"\bemergency stop\b", re.I), "red"),
]
LAMP = re.compile(r"\b(?:lamps?|light ?bulbs?|bulbs?|(?:head|tail|fog|brake|stop|rear|side|flood|spot|search|signal|warning|indicator|navigation|landing|strobe)[ -]?(?:lights?|lamps?)|leds?|lights?|filaments?|beacons?|lantern)\b", re.I)
SCREEN = re.compile(r"\b(?:screen|display|monitor|touchscreen|lcd|oled)\b(?! *(?:door|filter|mesh|print))", re.I)
FIRE = re.compile(r"\b(?:flames?|embers?|lava|magma|molten \w+|plasma|sun'?s? core|heating (?:elements?|coils?)|glow plugs?)\b", re.I)
HOLDS = re.compile(r"\b(?:housing|holder|socket|switch|shade|cover|stand|post|pole|pipe|shield|guard|base|bracket|case|casing|frame|mount|cable|wire|wiring|driver|board|button|arm|neck|reflector|sensor|filter|bezel|cap|contact|screw|support|supports|ring|box|control(?:ler)?|panel|gate|duct|well|tube)\b", re.I)
CARRIES_LIGHT = {"glass", "plastic", "ceramic"}
WARM, COOL, HOT = (255, 214, 150), (150, 190, 255), (255, 92, 18)


def _known(word: object) -> str:
    word = str(word or "").strip().casefold()
    word = SAME.get(word, word)
    return word if word in COLOURS else ""


def colour_of(part: dict) -> str:
    """The colour word for a part, or nothing when the material's own colour is right."""
    name = part["name"]
    found = WORD.search(name)
    if found:
        return _known(found.group(1))
    for pattern, colour in MEANING:
        if pattern.search(name):
            return colour
    head = re.findall(r"[^\W\d_]{4,}", name)
    if head:
        stem = re.escape(re.sub(r"s$", "", head[-1]))
        beside = re.compile(rf"\b({_WORDS})(?:[ -](?!and\b|or\b)[a-z]+)?[ -]{stem}s?\b|\b{stem}s? (?:is|are|was|were) (?:usually |often |normally |typically |painted |coloured |colored )*({_WORDS})\b", re.I)
        for quote in part.get("evidence") or []:
            told = beside.search(str(quote.get("quote", "")))
            if told:
                return _known(told.group(1) or told.group(2))
    return _known(part.get("colour"))


def light_of(part: dict, colour: str) -> tuple[int, int, int] | None:
    """The light a part gives when the object works, or nothing."""
    name, material = part["name"], part["material"]
    if FIRE.search(name):
        return COOL if colour == "blue" else HOT  # a gas flame with enough air is blue
    if HOLDS.search(name):
        return None
    if LAMP.search(name) and (material in CARRIES_LIGHT or re.search(r"\b(?:filament|led)s?\b", name, re.I)):
        return COLOURS[colour] if colour in {"red", "orange", "yellow", "green", "blue", "purple", "pink"} else WARM
    return COOL if SCREEN.search(name) and material in CARRIES_LIGHT else None


def dress(parts: list[dict]) -> list[dict]:
    """Add `tint` and `glow` for tools/cad_builder.py. Doing it again changes nothing."""
    for part in parts:
        part.pop("tint", None)
        part.pop("glow", None)
        colour = colour_of(part)
        if colour and (part["material"] in PAINTABLE or ((part["material"] in METAL or part.get("painted")) and colour in PAINT)):
            part["tint"] = list(COLOURS[colour])
        light = light_of(part, colour)
        if light:
            part["glow"] = list(light)
    return parts
