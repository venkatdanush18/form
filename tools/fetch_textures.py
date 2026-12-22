#!/usr/bin/env python3
"""Download CC0 PBR materials from ambientCG and pack them as small glTF-ready maps."""

from __future__ import annotations

import io
import json
import sys
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

SIZE = 512
# Painted metal stays a clean flat colour: the available scans are chipped and rusty.
MATERIALS = {
    "steel": "Metal032", "dark-metal": "Metal009", "aluminium": "Metal036",
    "plastic": "Plastic006", "rubber": "Rubber004", "wood": "Wood051", "concrete": "Concrete034",
    "stone": "Rock030", "fabric": "Fabric030", "leather": "Leather026", "ceramic": "Porcelain001",
}


def fetch(target: Path, name: str, asset: str) -> str:
    folder = target / name
    if (folder / "material.json").is_file():
        return f"{name}: ready"
    request = urllib.request.Request(f"https://ambientcg.com/get?file={asset}_1K-JPG.zip", headers={"User-Agent": "FORM-3D-Studio/0.2"})
    with urllib.request.urlopen(request, timeout=90) as response:
        data = response.read(40_000_000)
    maps: dict[str, Image.Image] = {}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for member in archive.namelist():
            for key in ("Color", "NormalGL", "Roughness", "Metalness"):
                if member.endswith(f"_{key}.jpg"):
                    maps[key] = Image.open(io.BytesIO(archive.read(member))).resize((SIZE, SIZE), Image.LANCZOS)
    if "Color" not in maps:
        raise RuntimeError(f"{asset} has no colour map")
    folder.mkdir(parents=True, exist_ok=True)
    blank = Image.new("L", (SIZE, SIZE), 0)
    maps["Color"].convert("RGB").save(folder / "color.jpg", quality=86)
    if "NormalGL" in maps:
        maps["NormalGL"].convert("RGB").save(folder / "normal.jpg", quality=88)
    roughness = maps["Roughness"].convert("L") if "Roughness" in maps else Image.new("L", (SIZE, SIZE), 150)
    metal = maps["Metalness"].convert("L") if "Metalness" in maps else blank
    Image.merge("RGB", (Image.new("L", (SIZE, SIZE), 255), roughness, metal)).save(folder / "orm.jpg", quality=88)
    (folder / "material.json").write_text(json.dumps({"asset": asset, "url": f"https://ambientcg.com/a/{asset}", "license": "CC0 1.0"}))
    return f"{name}: {asset}"


def main() -> int:
    target = Path(sys.argv[1])
    failed = 0
    with ThreadPoolExecutor(4) as pool:
        jobs = {name: pool.submit(fetch, target, name, asset) for name, asset in MATERIALS.items()}
        for name, job in jobs.items():
            try:
                print(job.result())
            except Exception as error:  # a missing texture falls back to a flat colour
                failed += 1
                print(f"{name}: skipped ({error})", file=sys.stderr)
    return 1 if failed == len(MATERIALS) else 0


if __name__ == "__main__":
    raise SystemExit(main())
