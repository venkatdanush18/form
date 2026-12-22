#!/usr/bin/env python3
"""Build a small local search index of Objaverse 1.0, an open library of Creative Commons 3D models.

Only names, tags, licences and credits are stored (about 570 MB is streamed and discarded).
Models themselves are downloaded one at a time when someone builds an object.
"""

from __future__ import annotations

import gzip
import json
import sqlite3
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/"
# Non-commercial and no-derivatives models are left out, so results can be edited and shared with credit.
LICENSES = {"by": "CC BY 4.0", "by-sa": "CC BY-SA 4.0", "cc0": "CC0 1.0"}


def read(path: str):
    for attempt in range(4):
        try:
            request = urllib.request.Request(BASE + path, headers={"User-Agent": "FORM-3D-Studio/0.3"})
            with urllib.request.urlopen(request, timeout=120) as response:
                return json.loads(gzip.decompress(response.read()))
        except OSError:
            if attempt == 3:
                raise


def rows(shard: str, categories: dict[str, str]) -> list[tuple]:
    result = []
    for uid, item in read(f"metadata/{shard}.json.gz").items():
        if item.get("license") not in LICENSES or item.get("isAgeRestricted"):
            continue
        thumbs = sorted((image for image in item.get("thumbnails", {}).get("images", []) if image.get("width")), key=lambda image: abs(image["width"] - 720))
        result.append((
            uid, item.get("name") or "", " ".join(tag["name"] for tag in item.get("tags") or [])[:400],
            " ".join(entry["name"] for entry in item.get("categories") or []), categories.get(uid, ""),
            item["license"], (item.get("user") or {}).get("displayName") or "Unknown", item.get("viewerUrl") or "",
            int(item.get("faceCount") or 0), int(item.get("likeCount") or 0), int(item.get("viewCount") or 0),
            int(item.get("animationCount") or 0), 1 if item.get("staffpickedAt") else 0, shard, thumbs[0]["url"] if thumbs else "",
            (item.get("description") or "")[:500],
        ))
    return result


def main() -> int:
    target = Path(sys.argv[1])
    if target.is_file():
        print("Model index: ready")
        return 0
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".partial")
    partial.unlink(missing_ok=True)
    categories = {uid: name for name, uids in read("lvis-annotations.json.gz").items() for uid in uids}
    paths = read("object-paths.json.gz")
    shards = sorted({path.split("/")[1] for path in paths.values()})
    database = sqlite3.connect(partial)
    database.execute("CREATE TABLE models(id INTEGER PRIMARY KEY, uid, name, tags, categories, lvis, license, author, url, faces INT, likes INT, views INT, animations INT, picked INT, shard, thumb, description)")
    with ThreadPoolExecutor(6) as pool:
        for number, batch in enumerate(pool.map(lambda shard: rows(shard, categories), shards), 1):
            database.executemany("INSERT INTO models VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
            if number % 20 == 0:
                print(f"Model index: {number} of {len(shards)}", flush=True)
    database.execute("CREATE VIRTUAL TABLE search USING fts5(name, tags, lvis, content='models', content_rowid='id', tokenize='porter unicode61')")
    database.execute("INSERT INTO search(rowid, name, tags, lvis) SELECT id, name, tags, replace(replace(lvis,'_',' '),'(',' ') FROM models")
    count = database.execute("SELECT count(*) FROM models").fetchone()[0]
    database.commit()
    database.close()
    partial.rename(target)
    print(f"Model index: {count} models")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
