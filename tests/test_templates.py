"""The ready templates: every line is readable, every object can be built, and names only match what they mean."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from backend.assembly import blueprints, jobs, layout, looks, machine_kit, planner, templates
from backend.assembly.research import Research

LIMIT_BYTES = 120_000
TITLES = [block.splitlines()[0].split("|")[0].strip() for block in templates._blocks()]


def ready(name: str) -> list[dict]:
    parts = planner.clean_plan(templates.find(name), name)
    planner.ground_plan(parts, Research([], [], []))
    layout.solve(parts)
    return looks.dress(machine_kit.detailed(parts))


class TemplateTests(unittest.TestCase):
    def test_a_good_online_model_comes_before_a_template(self):
        self.assertIsNotNone(blueprints.find_blueprint("teapot"))
        self.assertIsNone(blueprints.by_hand("teapot"))  # so the search is not cut short, see jobs._offer and jobs.build_real
        self.assertIsNotNone(blueprints.by_hand("desk fan"))

    def test_there_are_a_hundred_in_one_small_file(self):
        self.assertGreaterEqual(len(TITLES), 100)
        self.assertEqual(len(TITLES), len({name.casefold() for name in TITLES}))
        self.assertLess(templates.FILE.stat().st_size, LIMIT_BYTES)

    def test_every_template_is_a_plan_with_an_outline_and_a_reason_for_each_part(self):
        for name in TITLES:
            with self.subTest(name):
                raw = templates.find(name)
                kept = planner.clean_plan(raw, name)
                self.assertEqual({part["name"] for part in raw["parts"]}, {part["name"] for part in kept})
                self.assertGreaterEqual(len(kept), 2)
                self.assertTrue(all(part["role"] for part in kept))
                plain = {"box", "cube", "block"}
                self.assertTrue(any(part.get("drawing") or part["shape"] not in plain for part in kept))

    def test_parts_rest_on_the_ground_and_have_a_size(self):
        for name in TITLES:
            with self.subTest(name):
                parts = ready(name)
                self.assertTrue(all(min(part["size"]) > 0 for part in parts))
                low = min(at[1] - part["size"][1] / 2 for part in parts for at in part["positions"])
                high = max(at[1] + part["size"][1] / 2 for part in parts for at in part["positions"])
                self.assertLess(abs(low), (high - low) * 0.15)

    def test_names_match_only_what_they_mean(self):
        for asked, found in {"old wooden chair": "Chair", "Teapots": "Teapot", "mic": "Microphone"}.items():
            self.assertEqual(templates.find(asked), templates.find(found), asked)
        for asked in ("wheelchair", "electric chair", "chair lift", "tea", "jet engine", "bridge pose", "zebra", ""):
            self.assertIsNone(templates.find(asked), asked)

    @unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the building tools are not installed")
    def test_a_few_build_without_a_fallback(self):
        for name in ("Teapot", "Rowing boat", "Spring"):
            with self.subTest(name), tempfile.TemporaryDirectory() as folder:
                recipe = Path(folder) / "recipe.json"
                recipe.write_text(json.dumps({"name": name, "parts": ready(name)}), encoding="utf-8")
                done = subprocess.run([str(jobs.CAD_PYTHON), str(jobs.ROOT / "tools/cad_builder.py"), str(recipe), folder, str(jobs.TEXTURES)], capture_output=True, text=True)
                self.assertEqual(done.returncode, 0, done.stderr[-500:])
                report = json.loads((Path(folder) / "report.json").read_text(encoding="utf-8"))["parts"]
                self.assertEqual([part["notes"] for part in report if part["notes"]], [])


if __name__ == "__main__":
    unittest.main()
