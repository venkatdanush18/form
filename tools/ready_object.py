"""Puts a finished build into library/<id>/ as a ready object, and fits its lesson to the parts the model really has.

    python tools/ready_object.py <id> <build folder> <lesson.json> <library folder>

A lesson is written before anybody knows the part names of the model. A part that the model has gets its real names. A part it
does not have moves to "missing", so FORM can say that it is not in the model.
"""

import json
import re
import shutil
import sys
from pathlib import Path

# Words of a lesson that mean a part with another name.
SAME = {
    "blades": ["blade"], "blade irons": ["blade holder"], "canopy": ["ceiling cap"], "downrod": ["hanging rod"], "motor housing": ["motor disc", "motor ring"],
    "chainring": ["down tube and chainring"], "chain": ["chain and pedal"], "frame": ["top tube", "down tube and chainring", "lower frame stay", "rear frame stay"], "fork": ["front fork leg"],
    "saddle": ["saddle and seat tube"], "rear tire": ["rear wheel"], "gears": ["large gear", "small gear"], "housing": ["lower housing", "upper housing"], "bolts": ["housing bolts"],
    "main rotor blades": ["main rotor blade"], "rotor mast": ["main rotor mast"], "tail boom": ["body and tail"], "tail rotor": ["body and tail"],
    "coarse focus knob": ["focus knobs"], "base": ["stand leg", "wooden base"], "stand": ["pillar", "tripod leg"], "tube": ["tube", "tube and eyepiece"], "eyepiece": ["eyepiece", "tube and eyepiece"],
    "satellite body": ["body and solar panel"], "dish": ["dish antenna and solar panel"], "antenna": ["dish antenna and solar panel"], "solar panels": ["solar panel"],
    "envelope": ["virus body and spikes"], "virus": ["virus body and spikes"], "spikes": ["spike"],
    "cone": ["volcano cone"], "layers of ash and lava": ["rock layer"], "backbone": ["section of the helix"], "base pairs": ["section of the helix"],
    "mitochondria": ["mitochondrion", "mitochondrion folds", "mitochondrion edge"], "right pedal": ["chain and pedal"], "left pedal": ["chain and pedal"], "motor": ["motor disc", "motor ring"],
    "filament": ["filament", "filament coil"], "outer surface": ["pyramid"], "stone blocks": ["pyramid"], "top": ["pyramid"],
}


def plain(name: str) -> str:
    return re.sub(r"\s+\d+$", "", name).casefold().strip()


def single(name: str) -> str:
    return re.sub(r"(?<=[a-z]{2})s$", "", name)


def fit(lesson: dict, parts: list[str]) -> dict:
    known: dict[str, list[str]] = {}
    for part in parts:
        known.setdefault(plain(part), []).append(part)

    def real(name: str) -> list[str]:
        if name in parts:
            return [name]
        wanted = SAME.get(name.casefold(), [])
        found = [part for key in wanted for part in known.get(key, [])]
        return found or [part for key, group in known.items() if single(key) == single(name.casefold()) for part in group]

    for step in lesson["steps"]:
        fitted = {name: real(name) for name in step["parts"]}
        step["parts"] = list(dict.fromkeys(part for group in fitted.values() for part in group))
        step["missing"] = list(dict.fromkeys([*step.get("missing", []), *(name for name, group in fitted.items() if not group)]))
    return lesson


def main() -> None:
    name, build, lesson, library = sys.argv[1], *map(Path, sys.argv[2:5])
    folder = library / name
    folder.mkdir(parents=True, exist_ok=True)
    for file in ("model.glb", "manifest.json"):
        shutil.copyfile(build / file, folder / file)
    parts = [part["mesh_name"] for part in json.loads((build / "manifest.json").read_text(encoding="utf-8"))["parts"]]
    fitted = fit(json.loads(lesson.read_text(encoding="utf-8")), parts)
    (folder / "lesson.json").write_text(json.dumps(fitted, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    without = [step["title"] for step in fitted["steps"] if not step["parts"]]
    print(f"{name}: {len(parts)} parts, {len(fitted['steps'])} steps, {len(without)} without a part to show {without}")


if __name__ == "__main__":
    main()
