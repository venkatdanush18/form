#!/usr/bin/env python3
"""Build a small local search index of Objaverse 1.0, an open library of Creative Commons 3D models.

Only names, tags, licences and credits are stored, without the email addresses and phone numbers
that some artists wrote there. A packed copy of that list is downloaded (about
72 MB). When it cannot be had, the list is made again from the library, which streams about 570 MB.
Models themselves are downloaded one at a time when someone builds an object.

  build_model_index.py <index.sqlite>                      make the index
  build_model_index.py <index.sqlite> --pack <list.xz>     write the packed copy of an index
"""

from __future__ import annotations

import gzip
import hashlib
import json
import lzma
import os
import re
import sqlite3
import sys
import tempfile
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from pathlib import Path

BASE = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/"
# The packed copy, and what its SHA-256 has to be.
PACKED = os.environ.get("FORM_MODEL_LIST") or "https://github.com/venkatdanush18/form/releases/download/model-list-1/objaverse-list-2.jsonl.xz"
PACKED_SHA256 = "510beb7bf4c4e683cf6f33772d4c7e7989fbda72203009fb097eb0ca789010b2"
RETRY_WAIT = 3  # seconds
PAGE, PICTURE = "https://sketchfab.com/3d-models/", "https://media.sketchfab.com/models/"
COLUMNS = "uid, name, tags, categories, lvis, license, author, url, faces, likes, views, animations, picked, shard, thumb, description"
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


# name@example.com, name (at) example . com, and name@gmail without its end.
EMAIL = re.compile(r"""([\w.+-]+)(?:
    @[\w-]+(?:\.[\w-]+)+
  | @(?:gmail|hotmail|outlook|yahoo|icloud)\b(?:[\s.,]*com?\b)?
  | \s?[\[({]\s?(?:at|@)\s?[\])}]\s?[\w-]+(?:\s?(?:\.|[\[(]\s?dot\s?[\])])\s?[\w-]+)+
)""", re.I | re.X)
PHONE = re.compile(r"\+\d[\d ()-]{7,}\d")


def without_contacts(row: tuple) -> tuple:
    """A row without anybody's address or number. Names keep the part before the @, because artists must be credited."""
    uid, name, tags, categories, lvis, license, author, *rest, description = row
    clean = lambda text: PHONE.sub("", EMAIL.sub("", text))
    return (uid, EMAIL.sub(r"\1", name), clean(tags), categories, lvis, license, EMAIL.sub(r"\1", author), *rest, clean(description)[:200])


def rows(shard: str, categories: dict[str, str]) -> list[tuple]:
    result = []
    for uid, item in read(f"metadata/{shard}.json.gz").items():
        if item.get("license") not in LICENSES or item.get("isAgeRestricted"):
            continue
        thumbs = sorted((image for image in item.get("thumbnails", {}).get("images", []) if image.get("width")), key=lambda image: abs(image["width"] - 720))
        result.append(without_contacts((
            uid, item.get("name") or "", " ".join(tag["name"] for tag in item.get("tags") or [])[:400],
            " ".join(entry["name"] for entry in item.get("categories") or []), categories.get(uid, ""),
            item["license"], (item.get("user") or {}).get("displayName") or "Unknown", item.get("viewerUrl") or "",
            int(item.get("faceCount") or 0), int(item.get("likeCount") or 0), int(item.get("viewCount") or 0),
            int(item.get("animationCount") or 0), 1 if item.get("staffpickedAt") else 0, shard, thumbs[0]["url"] if thumbs else "",
            (item.get("description") or "")[:500],
        )))
    return result


def shorten(row: tuple) -> list:
    """A row without the parts of its addresses that repeat its own id."""
    uid, url, thumb = row[0], row[7], row[14]
    return [*row[:7], "" if url == PAGE + uid else url, *row[8:14], thumb.replace(f"{PICTURE}{uid}/thumbnails/", "~", 1), row[15]]


def restore(row: list) -> tuple:
    uid, url, thumb = row[0], row[7], row[14]
    return (*row[:7], url or PAGE + uid, *row[8:14], f"{PICTURE}{uid}/thumbnails/{thumb[1:]}" if thumb.startswith("~") else thumb, row[15])


def pack(index: Path, target: Path) -> None:
    database = sqlite3.connect(index)
    with lzma.open(target, "wt", encoding="utf-8", newline="\n") as file:
        for row in database.execute(f"SELECT {COLUMNS} FROM models ORDER BY id"):
            file.write(json.dumps(shorten(without_contacts(row)), ensure_ascii=False, separators=(",", ":")) + "\n")
    database.close()
    print(f"{target.stat().st_size / 1e6:.0f} MB, SHA-256 {hashlib.sha256(target.read_bytes()).hexdigest()}")


def fetch_packed(file) -> None:
    """Write the packed copy to a file and check it."""
    digest, size = hashlib.sha256(), 0
    file.seek(0)
    file.truncate()
    with urllib.request.urlopen(urllib.request.Request(PACKED, headers={"User-Agent": "FORM-3D-Studio/0.3"}), timeout=60) as response:
        while block := response.read(1 << 20):
            file.write(block)
            digest.update(block)
            size += len(block)
            print(f"Model list: {size / 1e6:.0f} MB downloaded", flush=True)
    if digest.hexdigest() != PACKED_SHA256:
        raise ValueError("The packed model list did not match its checksum.")
    file.seek(0)


def packed_rows(folder: Path):
    """Batches of rows from the packed copy. It is read piece by piece to keep memory low."""
    with tempfile.TemporaryFile(dir=folder) as file:
        try:
            fetch_packed(file)
        except (OSError, ValueError, HTTPException) as error:
            # A weak connection can cut a download short. A second try is far smaller than the way through the library.
            print(f"Model list: trying once more ({error})", flush=True)
            time.sleep(RETRY_WAIT)
            fetch_packed(file)
        batch = []
        with lzma.open(file, "rt", encoding="utf-8", newline="\n") as lines:
            for line in lines:
                batch.append(restore(json.loads(line)))
                if len(batch) == 5000:
                    yield batch
                    batch = []
        yield batch


def library_rows():
    """Batches of rows made from the library itself."""
    categories = {uid: name for name, uids in read("lvis-annotations.json.gz").items() for uid in uids}
    shards = sorted({path.split("/")[1] for path in read("object-paths.json.gz").values()})
    with ThreadPoolExecutor(6) as pool:
        for number, batch in enumerate(pool.map(lambda shard: rows(shard, categories), shards), 1):
            yield batch
            if number % 20 == 0:
                print(f"Model index: {number} of {len(shards)}", flush=True)


def fill(partial: Path, batches) -> int:
    partial.unlink(missing_ok=True)
    database = sqlite3.connect(partial)
    try:
        database.execute("CREATE TABLE models(id INTEGER PRIMARY KEY, uid, name, tags, categories, lvis, license, author, url, faces INT, likes INT, views INT, animations INT, picked INT, shard, thumb, description)")
        for batch in batches:
            database.executemany("INSERT INTO models VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", batch)
        database.execute("CREATE VIRTUAL TABLE search USING fts5(name, tags, lvis, content='models', content_rowid='id', tokenize='porter unicode61')")
        database.execute("INSERT INTO search(rowid, name, tags, lvis) SELECT id, name, tags, replace(replace(lvis,'_',' '),'(',' ') FROM models")
        count = database.execute("SELECT count(*) FROM models").fetchone()[0]
        database.commit()
        return count
    finally:
        database.close()  # Windows cannot replace a file that is still open


def main() -> int:
    target = Path(sys.argv[1])
    if "--pack" in sys.argv:
        pack(target, Path(sys.argv[sys.argv.index("--pack") + 1]))
        return 0
    if target.is_file():
        print("Model index: ready")
        return 0
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".partial")
    try:
        count = fill(partial, packed_rows(target.parent))
    except (OSError, ValueError, EOFError, HTTPException, lzma.LZMAError) as error:
        print(f"Model list: made from the library instead ({error})", flush=True)
        count = fill(partial, library_rows())
    partial.rename(target)
    print(f"Model index: {count} models")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
