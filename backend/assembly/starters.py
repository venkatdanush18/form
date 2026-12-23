"""The starter library: objects whose model a person looked at and approved, so they open without searching."""

from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from pathlib import Path

FILE = Path(__file__).with_name("starters.json")


def key(name: str) -> str:
    return " ".join(word for word in re.findall(r"[^\W_]+", name.casefold()) if word not in {"a", "an", "the"})


@lru_cache(maxsize=1)
def _all() -> list[dict]:
    # The blind test switches the library off, so that it measures FORM and not this list.
    if os.environ.get("FORM_STARTERS") == "0":
        return []
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


@lru_cache(maxsize=1)
def _by_name() -> dict[str, dict]:
    return {key(name): item for item in _all() for name in [item["name"], *item.get("also", [])]}


def approved(name: str) -> str:
    """The library id of the approved model for exactly this name, or nothing."""
    return _by_name().get(key(name), {}).get("uid", "")


def shelf() -> list[dict]:
    """What the page shows: names, groups, pictures and credits."""
    return [{field: item.get(field, "") for field in ("name", "group", "picture", "credit")} for item in _all()]
