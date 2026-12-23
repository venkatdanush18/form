"""New objects put together from drawn pieces. The model's choices are given here, so no model and no network."""
import copy
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

from backend.assembly import jobs, layout, looks, pieces, planner

DRILL = json.loads(pieces.EXAMPLE[pieces.EXAMPLE.index("{"):])


def choice(name, kind, on="Body", side="top", where="middle", size="normal", count=1):
    return {"name": name, "role": "r", "kind": kind, "on": on, "side": side, "where": where, "size": size, "count": count, "material": "plastic", "colour": "red"}


def put(kind, *parts, size=(200, 200, 200), stands="stands upright"):
    plan = pieces.assemble({"summary": "s", "body": {"name": "Body", "role": "r", "kind": kind, "stands": stands, "size_mm": list(size), "material": "plastic", "colour": "red"}, "parts": list(parts)})
    return {part["name"]: part for part in plan["parts"]}


class Library(unittest.TestCase):
    def test_every_piece_can_be_read_and_the_file_stays_small(self):
        self.assertGreaterEqual(len(pieces.library()), 100)
        self.assertLess(pieces.FILE.stat().st_size, 20_000)
        self.assertTrue(all(piece["fit"][1] > 0 and min(piece["size"]) > 0 for piece in pieces.library().values()))

    def test_a_part_name_finds_its_piece(self):
        for name, kind in {"Long curved spout": "curved spout", "Front wheel": "wheel", "Power cord": "cable", "Lid": "lid", "Zorble": ""}.items():
            self.assertEqual(pieces.kind_of(name), kind, name)

    def test_the_name_corrects_a_wrong_piece(self):
        self.assertEqual(pieces.fitting(choice("Control dial", "dome")), "round dial" if pieces.kind_of("Control dial") == "round dial" else "knob")
        self.assertEqual(pieces.fitting(choice("Handle", "lens", side="bottom")), "pistol grip")
        self.assertEqual(pieces.fitting(choice("Handle", "straight grip", side="bottom")), "straight grip")
        self.assertEqual(pieces.fitting(choice("Zorble", "cone")), "cone")


class Turning(unittest.TestCase):
    def test_a_turn_never_mirrors_a_piece(self):
        for stays in ("root", "out", "up"):
            for side in pieces.SIDES.values():
                self.assertEqual(round(np.linalg.det(pieces._turn(*side, stays))), 1)

    def test_a_piece_points_away_from_its_side(self):
        cone = pieces.library()["cone"]
        for name, (axis, sign) in pieces.SIDES.items():
            with self.subTest(name):
                part = pieces.turned(cone, pieces._turn(axis, sign, "root"))
                self.assertEqual("xyz".index(part["axis"]), axis)
                tip = min(part["drawing"]["points"])[1]
                self.assertEqual(tip, 1 if sign > 0 else 0)


class Assembling(unittest.TestCase):
    def test_parts_sit_where_they_were_put(self):
        parts = put("box housing", choice("Knob", "knob"), choice("Foot plate", "flat base", side="bottom"), choice("Spout", "curved spout", side="right"), choice("Handle", "loop handle", side="left"))
        self.assertGreater(parts["Knob"]["pos"][1], parts["Body"]["pos"][1])
        self.assertLess(parts["Foot plate"]["pos"][1], parts["Body"]["pos"][1])
        self.assertGreater(parts["Spout"]["pos"][0], 0)
        self.assertLess(parts["Handle"]["pos"][0], 0)
        self.assertAlmostEqual(min(part["pos"][1] - part["h"] / 2 for part in parts.values()), 0)

    def test_four_wheels_go_to_the_corners_and_stay_upright(self):
        wheels = put("car body", choice("Wheels", "wheel", side="corners", count=4), size=(150, 100, 350))["Wheels"]
        self.assertEqual(wheels["count"], 4)
        self.assertEqual({(np.sign(x), np.sign(z)) for x, _, z in wheels["spots"]}, {(-1, -1), (-1, 1), (1, -1), (1, 1)})
        self.assertEqual(wheels["axis"], "x")

    def test_a_pair_becomes_a_left_and_a_right_part(self):
        parts = put("box housing", choice("Wing", "wing", side="both sides"))
        self.assertAlmostEqual(parts["Left wing"]["pos"][0], -parts["Right wing"]["pos"][0])

    def test_a_part_inside_makes_its_home_hollow(self):
        parts = put("barrel tube", choice("Motor", "motor", side="inside"), size=(80, 80, 200))
        self.assertEqual(parts["Body"]["drawing"]["open"], "shell")
        self.assertTrue(all(parts["Motor"][key] < parts["Body"][key] for key in "whd"))

    def test_a_clear_size_decides_how_the_body_stands(self):
        self.assertEqual(put("gas cylinder", size=(100, 400, 100), stands="lies pointing to the front")["Body"]["axis"], "y")
        self.assertEqual(put("barrel tube", size=(100, 100, 400))["Body"]["axis"], "z")

    def test_nonsense_is_left_out(self):
        self.assertIsNone(pieces.assemble({}))
        parts = put("ball", {"name": ""}, "text", {"name": "Zorble"}, choice("Lid", "lid", on="Nothing by that name"))
        self.assertEqual(set(parts), {"Body", "Lid"})


class Correcting(unittest.TestCase):
    def test_only_the_named_parts_change(self):
        found = {"body": {"kind": "egg", "stands": "stands upright"}, "changes": [{"do": "remove", "name": "trigger"}, {"do": "change", **choice("Grip", "straight grip", "Motor housing", "bottom")}, {"do": "add", **choice("Belt clip", "hook", "Grip", "back")}]}
        better = pieces.changed(DRILL, found)
        self.assertEqual([part["name"] for part in better["parts"]], ["Grip", "Battery pack", "Chuck", "Bit", "Motor", "Belt clip"])
        self.assertEqual(better["body"]["size_mm"], DRILL["body"]["size_mm"])
        self.assertEqual(better["parts"][1], DRILL["parts"][1])
        self.assertEqual(pieces.changed(DRILL, {}), DRILL)

    def rounds(self, margins):
        looks_like = iter({"recognisable": margin > -2, "margin": margin, "others": ["box"], "loose": []} for margin in margins)

        def look(job, folder, picture=None):
            picture.write_bytes(b"jpg")
            return next(looks_like)
        answers = iter({"changes": [{"do": "change", **choice("Grip", "straight grip", "Motor housing", "bottom", size=size)}]} for size in ("tiny", "small", "large", "huge"))
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(pieces, "ask", return_value=copy.deepcopy(DRILL)), mock.patch.object(pieces, "review", side_effect=lambda *_: next(answers)), mock.patch.object(jobs, "_run_builder"), mock.patch.object(jobs, "_look", side_effect=look):
            return jobs._put_together(jobs.Job("t", "drill", "", [], "m"), jobs_research(), Path(folder))

    def test_it_stops_when_the_shape_is_good(self):
        self.assertEqual(self.rounds([3.0])[1], 1)

    def test_it_gives_up_after_a_few_rounds_and_keeps_the_best(self):
        plan, tries = self.rounds([-6, -3, -5, -7])
        self.assertEqual(tries, jobs.TRIES)
        grip = next(part for part in plan["parts"] if part["name"] == "Grip")
        usual = next(part for part in pieces.assemble(DRILL)["parts"] if part["name"] == "Grip")
        self.assertLess(grip["h"], usual["h"])  # the second try, with the tiny grip, was the best


def jobs_research():
    from backend.assembly.research import Research
    return Research([], [], [])


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the building tools are not installed")
class Built(unittest.TestCase):
    def test_the_example_builds_in_one_piece(self):
        parts = planner.clean_plan(pieces.assemble(DRILL), "drill")
        layout.solve(parts)
        for part in parts:
            part["evidence"] = []
        with tempfile.TemporaryDirectory() as folder:
            recipe = Path(folder) / "recipe.json"
            recipe.write_text(json.dumps({"name": "drill", "parts": looks.dress(parts)}), encoding="utf-8")
            done = subprocess.run([str(jobs.CAD_PYTHON), str(jobs.ROOT / "tools/cad_builder.py"), str(recipe), folder, str(jobs.TEXTURES)], capture_output=True, text=True, timeout=170)
            self.assertEqual(done.returncode, 0, done.stderr[-800:])
            report = json.loads((Path(folder) / "report.json").read_text(encoding="utf-8"))["parts"]
            self.assertEqual([part["notes"] for part in report if part["notes"]], [])
            code = "import sys; sys.path.insert(0, 'tools'); from pathlib import Path; from likeness_check import loose; print(loose(Path(sys.argv[1])))"
            found = subprocess.run([str(jobs.CAD_PYTHON), "-c", code, str(Path(folder) / "model.glb")], capture_output=True, text=True, cwd=jobs.ROOT)
            self.assertEqual(found.stdout.strip(), "[]", found.stderr[-500:])


if __name__ == "__main__":
    unittest.main()
