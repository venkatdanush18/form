"""Checks for objects built from a description. Run: python -m unittest tests.test_describe"""
import json
import os
import struct
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from backend.assembly import describe, jobs, thinkers

AETHERION = ("A futuristic spherical mechanical structure with six rotating metallic rings, a glowing crystal core at its center, intricate gears, interconnected hydraulic components, "
             "transparent glass panels, and symmetrical mechanical arms. The rings rotate independently around the central energy core. Highly detailed industrial design with titanium, chrome, and electric-blue illumination.")


def feature(design, what):
    return next((item for item in design["features"] if item["what"] == what), None)


class Words(unittest.TestCase):
    def setUp(self):
        patch = mock.patch.object(thinkers, "choose", return_value=None)  # without any AI
        patch.start()
        self.addCleanup(patch.stop)

    def test_every_part_of_a_long_description_is_found(self):
        plan = describe.plan("AETHERION", AETHERION)
        design = plan["design"]
        self.assertEqual({"rings", "core", "gears", "hydraulics", "panels", "arms"} - {item["what"] for item in design["features"]}, set())
        self.assertEqual(feature(design, "rings")["count"], 6)
        self.assertEqual(design["glow"], "blue")
        self.assertLessEqual(len(plan["questions"]), 3)
        self.assertFalse(plan["warning"])

    def test_answers_go_into_the_design(self):
        plan = describe.plan("AETHERION", AETHERION)
        design = describe.answered(plan["design"], {"count:arms": "8", "size": "As big as a room (5 m)", "body": "nonsense"})
        self.assertEqual((feature(design, "arms")["count"], design["size_mm"]), (8, 5000))

    def test_a_change_touches_only_what_was_named(self):
        design = describe.answered(describe.plan("AETHERION", AETHERION)["design"], {})
        for words, what, key in (("make the arms longer", "arms", "long"), ("add two more rings", "rings", "count"), ("paint the arms red", "arms", "colour")):
            after = describe.change(design, words)
            self.assertTrue(after["changed"], words)
            self.assertNotEqual(feature(after["design"], what).get(key), feature(design, what).get(key), words)
            self.assertEqual([item for item in after["design"]["features"] if item["what"] != what], [item for item in design["features"] if item["what"] != what], words)
        self.assertIsNone(feature(describe.change(design, "remove the glass panels")["design"], "panels"))

    def test_what_is_not_understood_changes_nothing_and_says_so(self):
        design = describe.answered(describe.plan("AETHERION", AETHERION)["design"], {})
        after = describe.change(design, "give it a soul")
        self.assertEqual((after["changed"], after["design"]), ([], design))

    def test_living_things_get_a_warning(self):
        self.assertIn("living", describe.plan("Dragon", "A green dragon with scales and big teeth")["warning"])

    def test_a_design_from_outside_is_cut_down(self):
        design = describe.clean({"name": "<b>x</b>", "scheme": "evil", "body": "../../etc", "size_mm": float("nan"), "features": [{"what": "wheels", "count": 9999, "scale": 1e9}, {"what": "import os"}, "x"], "skin": "a;b"})
        self.assertEqual((design["scheme"], design["body"], design["size_mm"], design["skin"]), ("body", "box", 1000, "titanium"))
        self.assertEqual([(item["what"], item["count"], item["fewer"], item["scale"]) for item in design["features"]], [("wheels", 24, 9999, 3)])

    def test_a_missing_part_is_never_called_built(self):
        design = describe.answered(describe.plan("AETHERION", AETHERION)["design"], {})
        result = describe.checked(design, [{"wish": "rings"}])
        self.assertEqual((result["built"], result["complete"]), (1, False))


class Thinkers(unittest.TestCase):
    def test_nothing_leaves_the_computer_unless_a_server_was_named(self):
        with mock.patch.dict(os.environ, {"FORM_THINKER_URL": ""}):
            self.assertEqual([name for name, _ in thinkers.available()], ["local model"])
        with mock.patch.dict(os.environ, {"FORM_THINKER_URL": "http://127.0.0.1:9999"}):
            self.assertEqual([name for name, _ in thinkers.available()], ["own server", "local model"])

    def test_a_missing_ai_gives_no_answer_and_no_error(self):
        with mock.patch.object(thinkers, "available", return_value=[("gone", mock.Mock(side_effect=OSError))]), mock.patch.dict(thinkers._resting, clear=True):
            self.assertIsNone(thinkers.choose("", "", {}, 10))


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the part builder is not installed")
class Drawn(unittest.TestCase):
    def draw(self, name, words):
        with mock.patch.object(thinkers, "choose", return_value=None):
            design = describe.answered(describe.plan(name, words)["design"], {})
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "design.json").write_text(json.dumps(design), encoding="utf-8")
            subprocess.run([str(jobs.CAD_PYTHON), str(jobs.ROOT / "tools" / "forge.py"), str(Path(folder) / "design.json"), folder, str(jobs.TEXTURES)], check=True, capture_output=True, timeout=120)
            data = (Path(folder) / "model.glb").read_bytes()
            return design, json.loads((Path(folder) / "report.json").read_text(encoding="utf-8")), json.loads(data[20:20 + struct.unpack_from("<I", data, 12)[0]])

    def check(self, name, words, least):
        design, report, scene = self.draw(name, words)
        parts = {part["name"]: part for part in report["parts"]}
        self.assertGreaterEqual(len(parts), least)
        self.assertEqual([node["name"] for node in scene["nodes"] if "mesh" in node], list(parts))
        self.assertTrue(describe.checked(design, report["parts"])["complete"], describe.checked(design, report["parts"]))
        for part in parts.values():
            self.assertGreater(part["triangles"], 0)
            self.assertTrue(part["joins"], part["name"])
            self.assertLessEqual({*part["joins"], *filter(None, [(part["moves"] or {}).get("on")])}, set(parts), part["name"])
        return parts

    def test_six_rings_hang_in_each_other_and_turn_by_themselves(self):
        parts = self.check("AETHERION", AETHERION, 60)
        rings = [parts[f"Ring {index}"] for index in range(1, 7)]
        self.assertEqual([ring["moves"].get("on") for ring in rings[1:]], [ring["name"] for ring in rings[:-1]])
        self.assertEqual(len({ring["moves"]["speed"] for ring in rings}), 6)
        self.assertEqual([max(ring["measured_mm"]) for ring in rings], sorted((max(ring["measured_mm"]) for ring in rings), reverse=True))

    def test_a_ringed_machine_also_takes_other_parts(self):
        self.check("Orb", "A round machine with three rings around a glowing crystal core, on four legs, with two lights, an antenna and solar panels.", 25)

    def test_a_vehicle_with_a_body_stands_on_its_wheels(self):
        parts = self.check("Courier", "A delivery robot shaped like a rounded box with six wheels, two arms, a glowing blue screen and an antenna. 1.2 metres tall.", 12)
        low = min(part["center_mm"][1] - part["measured_mm"][1] / 2 for part in parts.values())
        wheels = [part for part in parts.values() if part["wish"] == "wheels" and part["moves"] and part["moves"]["kind"] == "spin"]
        self.assertGreaterEqual(len(wheels), 6)
        for wheel in wheels:
            self.assertAlmostEqual(wheel["center_mm"][1] - wheel["measured_mm"][1] / 2, low, delta=12)


if __name__ == "__main__":
    unittest.main()
