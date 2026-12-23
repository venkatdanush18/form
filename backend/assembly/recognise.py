"""Say what a photo shows, with the local model. The photo never leaves this computer and is not saved."""

from __future__ import annotations

import base64
import json
import re

from . import gentle

TEXT = {"type": "string", "maxLength": 60}
PEOPLE = r"(?:young |old )?(?:person|people|man|woman|boy|girl|child|student|face|human(?: face)?)"
SCHEMA = {
    "type": "object", "required": ["seen", "name", "maybe", "certain"],
    "properties": {
        "seen": {"type": "string", "maxLength": 260},
        "name": TEXT, "maybe": {"type": "array", "items": TEXT, "maxItems": 3}, "certain": {"enum": ["yes", "partly", "no"]},
    },
}
PROMPT = (
    "A student holds something up to the camera and wants a 3D model of it. First seen: one sentence on the shape, parts, material and any words or logo on the main thing in the middle of the picture. "
    "Hands, clothes, the table and the room do not count. "
    "name: the everyday English name of the main thing in one to four words, as you would type it to find a 3D model, such as \"claw hammer\" or \"acoustic guitar\". "
    "Add the make or model only when you can read it. Write person only when there is nothing but a person, and nothing when no thing can be made out. maybe: up to three other things it could be, the likeliest first. certain: whether you are sure of the name."
)


def tidy(raw: dict) -> dict:
    clean = lambda text: re.sub(r"\s+", " ", re.sub(r"[^\w\s'&+./-]", " ", str(text or ""))).strip(" .-")[:60]
    name = re.sub(r"^(?:an?|the)\s+", "", clean(raw.get("name")), flags=re.I)
    if not name or re.fullmatch(PEOPLE + r"|object|unknown|unclear|nothing.*|none|thing|blur\w*|background|wall", name, re.I):
        return {"kind": "person" if re.fullmatch(PEOPLE, name, re.I) else "unclear", "names": [], "sure": False, "seen": ""}
    names = {}
    for text in [name, *raw.get("maybe", [])]:
        text = re.sub(r"^(?:an?|the)\s+", "", clean(text), flags=re.I)
        if text:
            names.setdefault(text.casefold(), text[:1].upper() + text[1:])
    seen = re.sub(r"\s+", " ", str(raw.get("seen") or "")).strip()[:260]
    if seen[:40].casefold() in PROMPT.casefold() and len(seen) > 40:  # a small model sometimes repeats the question
        seen = ""
    return {"kind": "thing", "names": list(names.values())[:4], "sure": raw.get("certain") == "yes", "seen": seen}


def look(photo: bytes, model: str, stopped=lambda: False) -> dict:
    payload = {
        "model": model, "think": False, "format": SCHEMA, "options": {"temperature": 0.1, "num_predict": 260, "num_ctx": 8192},
        "messages": [{"role": "user", "content": PROMPT, "images": [base64.b64encode(photo).decode()]}],
    }
    return tidy(json.loads(gentle.reply(payload, 90, stopped)))
