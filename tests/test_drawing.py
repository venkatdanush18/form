"""The outlines of parts, and how they are drawn. No network, no model."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from backend.assembly import drawing, jobs

TURNED = {"make": "turned", "points": [[60, 0], [100, 35], [70, 80], [30, 100]], "curved": True, "open": "closed"}
LOFTED = {"make": "lofted", "points": [[0, 50, 60], [50, 100, 100], [100, 30, 40]], "curved": True, "round": 70, "open": "closed"}
BENT = {"make": "bent", "points": [[50, 0, 0], [50, 10, 100], [50, 90, 100], [50, 100, 0]], "curved": True, "thick": 20}
FLAT = {"make": "flat", "points": [[0, 0], [100, 35], [100, 70], [0, 100]], "curved": False}


def part(name="Body", shape="box", size=(100, 150, 100), axis="y", **extra):
    return {"name": name, "system": "S", "role": "", "shape": shape, "axis": axis, "size": list(size), "material": "steel", "place": "base", "target": "", "positions": [[0, 0, 0]], "cuts": [], "count": 1, "pattern": "single", "detail": 0, **extra}


class Answers(unittest.TestCase):
    def test_numbers_become_shares_that_fill_the_space(self):
        found = drawing.checked({**TURNED, "points": [[40, 80], [20, 20], [50, 50]]})
        self.assertEqual(found["points"], [[0.4, 0.0], [1.0, 0.5], [0.8, 1.0]])

    def test_an_answer_that_makes_no_sense_leaves_the_plain_shape(self):
        for name, answer in {
            "nothing": {}, "keep": {"make": "keep", "points": []}, "code": {"make": "import os", "points": [[1, 2]]}, "too few": {**TURNED, "points": [[50, 0]]},
            "no height": {**TURNED, "points": [[50, 9], [60, 9], [70, 9]]},
            "a flat outline that crosses itself": {**FLAT, "points": [[0, 0], [100, 100], [100, 0], [0, 100]]},
            "a line, not a sheet": {**FLAT, "points": [[0, 0], [50, 50], [100, 100]]}, "words for numbers": {**TURNED, "points": [["a", "b"], None, 7]}, "a dot": {**BENT, "points": [[5, 5, 5], [6, 6, 6], [7, 7, 7]]},
        }.items():
            with self.subTest(name):
                self.assertIsNone(drawing.checked(answer))


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the separate-part builder is not installed")
class Drawn(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        shaped = lambda name, answer, size, axis, **extra: part(name, size=size, axis=axis, drawing=drawing.checked(answer), **extra)
        cls.parts = [
            shaped("turned", TURNED, (100, 150, 100), "y"), shaped("turned open", {**TURNED, "open": "top"}, (100, 150, 100), "y"), shaped("turned housing", TURNED, (150, 100, 100), "x", hollow=True, wall=3),
            shaped("lofted", LOFTED, (60, 120, 200), "z"), shaped("lofted open", {**LOFTED, "curved": False, "open": "top"}, (60, 200, 120), "y"),
            shaped("bent", BENT, (20, 120, 80), "y"), shaped("bent sharply", {**BENT, "curved": False}, (20, 120, 80), "y"),
            *(shaped(f"flat {axis}", FLAT, [5 if index == thin else 100 + 50 * index for index in range(3)], "y") for thin, axis in enumerate("xyz")),
        ]
        waist = shaped("Waisted body", {**TURNED, "points": [[100, 0], [30, 50], [100, 100]]}, (100, 100, 100), "y")
        handle = part("Handle", size=(40, 20, 20), positions=[[70, 0, 0]], place="right", target="Waisted body")
        knob = part("Knob", size=(10, 10, 10), positions=[[70, 15, 0]], place="above", target="Handle")
        broken = part("Broken", "cylinder", (50, 50, 50), drawing={"make": "lofted", "points": [], "curved": True, "round": 0.5})
        cls.parts += [waist, handle, knob, broken]
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "recipe.json").write_text(json.dumps({"name": "Drawings", "parts": cls.parts}))
            done = subprocess.run([str(jobs.CAD_PYTHON), str(jobs.ROOT / "tools" / "cad_builder.py"), str(Path(folder) / "recipe.json"), folder, str(jobs.TEXTURES)], capture_output=True, text=True, timeout=170)
            if done.returncode:
                raise AssertionError(done.stderr[-1500:])
            cls.built = {item["name"]: item for item in json.loads((Path(folder) / "report.json").read_text())["parts"]}

    def test_every_way_of_drawing_gives_a_closed_solid_of_the_planned_size(self):
        for item in self.parts[:-1]:
            with self.subTest(item["name"]):
                built = self.built[item["name"]]
                self.assertEqual(built["notes"], [])
                self.assertTrue(built["watertight"])
                for found, planned in zip(built["measured_mm"], item["size"]):
                    self.assertAlmostEqual(found, planned, delta=planned * 0.02)

    def test_an_open_vessel_is_hollow(self):
        self.assertLess(self.built["turned open"]["volume_mm3"], self.built["turned"]["volume_mm3"] * 0.4)
        self.assertLess(self.built["turned housing"]["volume_mm3"], self.built["turned"]["volume_mm3"] * 0.4)

    def test_a_handle_follows_the_waist_it_is_mounted_on_and_takes_its_knob_along(self):
        self.assertLess(self.built["Handle"]["center_mm"][0], 45)
        self.assertAlmostEqual(self.built["Knob"]["center_mm"][0], self.built["Handle"]["center_mm"][0], delta=0.5)

    def test_a_drawing_that_fails_falls_back_to_the_plain_shape_and_says_so(self):
        self.assertIn("a plain cylinder is used", self.built["Broken"]["notes"][0])
        self.assertLess(self.built["Broken"]["volume_mm3"], 50**3 * 0.8)


if __name__ == "__main__":
    unittest.main()
