"""Offline checks for the separate-part pipeline. Run: .venv/bin/python -m unittest discover tests"""

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from backend.assembly import anatomy, blueprints, checker, jobs, layout, planner, teacher
from backend.assembly.research import Document, Research, extract_measurements, find_evidence, split_sentences


def document(text, title="Example"):
    item = Document("D1", title, "https://example.org", text)
    item.sentences = split_sentences(text)
    return item


def research(text):
    item = document(text)
    return Research([item], extract_measurements(item), [])


def part(name, shape="box", size=(100, 100, 100), place="above", target="", **extra):
    return {"name": name, "system": "S", "role": "", "shape": shape, "axis": "y", "size": list(size), "material": "steel", "place": place, "target": target, "count": 1, "pattern": "single", "detail": 0, **extra}


class Measurements(unittest.TestCase):
    def test_reads_value_unit_and_dimension_once(self):
        found = extract_measurements(document("The tower of this machine is 80 meters (260 ft) high and is made of steel."))
        self.assertEqual([(item.value_mm, item.dimension) for item in found], [(80_000, "height")])

    def test_ignores_speeds_areas_and_the_word_in(self):
        self.assertEqual(extract_measurements(document("It reached a height of flow at 5 m/s over 20 m² in width during 1936 in Nevada.")), [])

    def test_number_does_not_take_the_next_numbers_dimension(self):
        found = extract_measurements(document("The machines were on 24-metre towers with four-bladed 23-metre diameter rotors in use."))
        self.assertEqual([(item.value_mm, item.dimension) for item in found], [(23_000, "diameter")])


class Blueprints(unittest.TestCase):
    NAMES = ["Desk fan", "Wind turbine", "Hoover Dam", "Nuclear reactor", "Motorcycle", "Bicycle", "Car", "Cordless drill", "Office chair", "Electric motor", "Jet engine"]

    def test_every_layout_places_every_part_and_can_explode(self):
        for name in self.NAMES:
            with self.subTest(name):
                raw = blueprints.find_blueprint(name)
                parts = planner.clean_plan(raw, name)
                self.assertEqual(len(parts), len(raw["parts"]))
                layout.solve(parts)
                self.assertTrue(all(len(item["positions"]) == item["count"] for item in parts))
                self.assertAlmostEqual(min(spot[1] - item["size"][1] / 2 for item in parts for spot in item["positions"]), 0, places=3)

    def test_similar_names_do_not_borrow_a_layout(self):
        for name in ["Car battery", "Drill press", "Ceiling fan blade balancer", "Motor oil", "Exercise motor boat"]:
            with self.subTest(name):
                self.assertIsNone(blueprints.find_blueprint(name))


class Grounding(unittest.TestCase):
    def test_only_a_matching_sentence_makes_a_size_sourced(self):
        parts = [part("Tower", "cone", (4000, 70_000, 4000)), part("Gearbox", size=(2000, 2000, 2000))]
        planner.ground_plan(parts, research("A typical wind turbine has a tower 80 meters high beside the access road."))
        planner.apply_sourced_dimensions(parts)
        self.assertEqual(parts[0]["size"][1], 80_000)
        self.assertEqual(parts[1]["sourced_dimensions"], [])
        self.assertEqual(parts[1]["evidence"], [])

    def test_a_far_off_figure_is_not_applied(self):
        parts = [part("Tower", "cone", (4, 70, 4))]
        planner.ground_plan(parts, research("A typical wind turbine has a tower 80 meters high beside the access road."))
        self.assertEqual(parts[0]["sourced_dimensions"], [])

    def test_the_users_own_words_are_not_evidence(self):
        item = document("Please include a flux capacitor inside the housing of it.")
        item.kind = "user"
        self.assertEqual(find_evidence(Research([item], [], []), "Flux capacitor"), [])


class Plans(unittest.TestCase):
    def test_a_cut_off_reply_keeps_its_finished_parts(self):
        text = '{"summary": "x", "unit": "mm", "parts": [{"name": "A", "w": 1}, {"name": "B {x}", "w": 2}, {"name": "C", "w'
        self.assertEqual([item["name"] for item in planner.complete_objects(text)], ["A", "B {x}"])

    def test_bad_fields_are_repaired_or_dropped(self):
        base = {"system": "S", "role": "r", "axis": "y", "w": 10, "h": 10, "d": 10, "material": "steel", "pattern": "single", "detail": 0, "count": 1, "shape": "box"}
        raw = {"unit": "cm", "parts": [
            {**base, "name": "Base", "place": "base", "target": ""}, {**base, "name": "Lid", "place": "sideways", "target": "missing"},
            {**base, "name": "Broken", "w": "wide", "place": "above", "target": "Base"}, {**base, "name": "Lamp", "place": "above", "target": "Base"},
        ]}
        parts = planner.clean_plan(raw, "Lamp")
        self.assertEqual([item["name"] for item in parts], ["Base", "Lid"])
        self.assertEqual((parts[0]["size"], parts[1]["target"], parts[1]["place"]), ([100, 100, 100], "Base", "above"))

    def test_position_words_keep_parts_distinct(self):
        base = {"system": "S", "role": "r", "axis": "y", "w": 10, "h": 10, "d": 10, "material": "steel", "pattern": "single", "detail": 0, "count": 1, "shape": "tube", "place": "above", "target": ""}
        raw = {"unit": "mm", "parts": [{**base, "name": name} for name in ("Front bearing", "Rear bearing", "Blades", "Fan blade")]}
        self.assertEqual([item["name"] for item in planner.clean_plan(raw, "Desk fan")], ["Front bearing", "Rear bearing", "Blades"])


class Layout(unittest.TestCase):
    def test_every_blueprint_nests_and_explodes_cleanly(self):
        for name in ("Desk fan", "Wind turbine", "Hoover Dam", "Nuclear reactor"):
            with self.subTest(name):
                parts = planner.clean_plan(blueprints.find_blueprint(name), name)
                layout.solve(parts)
                by_name = {item["name"]: item for item in parts}
                for item in parts:
                    self.assertEqual(len(item["positions"]), item["count"])
                    if item["place"] == "inside":
                        home = by_name[item["target"]]
                        for spot in item["positions"]:
                            for axis in range(3):
                                reach = abs(spot[axis] - home["positions"][0][axis]) + item["size"][axis] / 2
                                self.assertLessEqual(reach, home["size"][axis] / 2 * 1.001, f"{item['name']} leaves {home['name']}")
                boxes = [(layout._group_center(item), layout.footprint(item)) for item in parts]
                moved = [([c + v for c, v in zip(center, vector)], size) for (center, size), vector in zip(boxes, layout.explode_vectors(boxes))]
                for i, (a, size_a) in enumerate(moved):
                    for b, size_b in moved[:i]:
                        self.assertFalse(all(abs(a[k] - b[k]) < (size_a[k] + size_b[k]) / 2 for k in range(3)))

    def test_an_oversized_child_is_resized_and_its_source_conflict_is_reported(self):
        child = part("Motor", size=(300, 50, 50), place="inside", target="Case")
        child["sourced_dimensions"] = [{"indices": [0], "dimension": "length", "label": "300 mm", "value_mm": 300}]
        parts = [part("Case", place="base"), child]
        layout.solve(parts)
        self.assertLess(child["size"][0], 100)
        self.assertEqual(child["sourced_dimensions"], [])
        self.assertIn("300 mm", child["conflicts"][0])


class Checker(unittest.TestCase):
    def solve(self, parts):
        checker.prepare(parts)
        checker.remember(parts)
        layout.solve(parts, checker.pack)
        return checker.repair(parts)

    def test_overlapping_parts_are_separated_and_stay_attached(self):
        parts = [part("Body", size=(200, 200, 200), place="base"), part("Arm", size=(80, 60, 60), place="right", target="Body"), part("Lamp", size=(90, 60, 60), place="right", target="Body")]
        layout.solve(parts)
        parts[2]["positions"] = [list(parts[1]["positions"][0])]
        self.assertEqual(checker.check(parts)[0]["kind"], "overlap")
        report = checker.repair(parts)
        self.assertEqual((report["left"], checker.check(parts)), ([], []))

    def test_a_floating_part_is_brought_back(self):
        parts = [part("Body", place="base"), part("Knob", size=(20, 20, 20), place="above", target="Body")]
        layout.solve(parts)
        parts[1]["positions"][0][1] += 300
        self.assertEqual({issue["kind"] for issue in checker.check(parts)}, {"floating"})
        self.assertEqual(checker.repair(parts)["left"], [])

    def test_crowded_housings_stack_parts_instead_of_crushing_them(self):
        crowd = [part(f"Unit {index}", size=(150, 60, 150), place="inside", target="Case") for index in range(8)]
        old = [part("Case", size=(340, 300, 340), place="base"), *[dict(item, size=list(item["size"])) for item in crowd]]
        new = [part("Case", size=(340, 300, 340), place="base"), *crowd]
        layout.solve(old)
        self.assertEqual(self.solve(new)["left"], [])
        self.assertGreater(min(min(item["size"]) for item in new[1:]), 1.4 * min(min(item["size"]) for item in old[1:]))
        for item in new[1:]:
            for axis in range(3):
                self.assertLessEqual(abs(item["positions"][0][axis] - new[0]["positions"][0][axis]) + item["size"][axis] / 2, new[0]["size"][axis] / 2)

    def test_slots_doors_and_turntables_make_sense(self):
        parts = [
            part("Main body", size=(400, 300, 300), place="base"), part("Top cover", size=(400, 10, 300), place="above", target="Main body"), part("Door", size=(380, 260, 300), place="above", target="Main body"),
            part("Control panel", size=(380, 100, 300), place="above", target="Main body"), part("Bread slot", size=(30, 100, 20), place="front", target="Main body"), part("Turntable", "cylinder", (240, 20, 240), "inside", "Main body", axis="z"),
        ]
        self.assertEqual(self.solve(parts)["left"], [])
        by_name = {item["name"]: item for item in parts}
        self.assertEqual((by_name["Bread slot"]["target"], by_name["Bread slot"]["shape"]), ("Top cover", "frame"))
        self.assertTrue(by_name["Top cover"]["cuts"] and by_name["Main body"]["cuts"])
        self.assertEqual((by_name["Door"]["place"], by_name["Turntable"]["axis"]), ("front", "y"))
        self.assertLess(by_name["Door"]["size"][2], 30)

    def test_a_sourced_opening_is_left_alone(self):
        vent = part("Air vent", size=(50, 50, 50), place="above", target="Body", sourced_dimensions=[{"indices": [0]}])
        checker.prepare([part("Body", place="base"), vent])
        self.assertEqual(vent["shape"], "box")


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "run npm run setup for the CAD tools")
class StepFiles(unittest.TestCase):
    MAKE = """
import sys
from build123d import *
plate = Box(80, 30, 10); plate.label = "Base plate"; plate.color = Color(.8, .1, .1)
bolts = [Pos(20 * i - 30, 0, 12) * Cylinder(2, 14) for i in range(4)]
for bolt in bolts: bolt.label = "M4 bolt"
arm = Pos(0, 0, 30) * Box(10, 12, 30); arm.label = "Arm"
lever = Compound(label="Lever", children=[arm]); lever.move(Location((25, 0, 0)))
export_step(Compound(label="Bracket", children=[plate, *bolts, lever]), sys.argv[1])
"""

    def test_a_nested_assembly_keeps_names_sizes_and_places(self):
        with tempfile.TemporaryDirectory() as folder:
            source, recipe = Path(folder, "in.step"), Path(folder, "recipe.json")
            subprocess.run([jobs.CAD_PYTHON, "-c", self.MAKE, source], check=True, capture_output=True)
            recipe.write_text(json.dumps({"file": str(source)}))
            subprocess.run([jobs.CAD_PYTHON, jobs.ROOT / "tools" / "step_importer.py", recipe, folder], check=True, capture_output=True)
            built = {item["name"]: item for item in json.loads(Path(folder, "report.json").read_text())["parts"]}
            self.assertEqual({name: item["copies"] for name, item in built.items()}, {"Base plate": 1, "M4 bolt": 4, "Arm": 1})
            for value, exact in zip(built["Arm"]["size_mm"] + built["Arm"]["center_mm"], (10, 12, 30, 25, 0, 30)):
                self.assertAlmostEqual(value, exact, places=3)

    def test_other_programs_open_upright_and_different_sizes_stay_apart(self):
        make = """
import sys
from build123d import *
pins = [Pos(20 * i, 0, 0) * Cylinder(2, 14 if i < 4 else 30) for i in range(8)]
pins[1] = Pos(20, 0, 0) * Rot(0, 90, 0) * Cylinder(2, 14)
for pin in pins: pin.label = "Pin"
export_step(Compound(label="Pins", children=pins), sys.argv[1])
"""
        with tempfile.TemporaryDirectory() as folder:
            source, recipe = Path(folder, "in.step"), Path(folder, "recipe.json")
            subprocess.run([jobs.CAD_PYTHON, "-c", make, source], check=True, capture_output=True)
            # Another program's file, with a common STEP word that contains the letters FORM.
            text = source.read_text().replace("'build123d'", "'Other CAD'", 1).replace("DATA;", "DATA;\n/* ITEM_DEFINED_TRANSFORMATION */", 1)
            source.write_text(text)
            recipe.write_text(json.dumps({"file": str(source)}))
            subprocess.run([jobs.CAD_PYTHON, jobs.ROOT / "tools" / "step_importer.py", recipe, folder], check=True, capture_output=True)
            report = json.loads(Path(folder, "report.json").read_text())
        self.assertEqual(report["written_by"], "Other CAD")
        self.assertEqual(sorted(item["copies"] for item in report["parts"]), [4, 4])
        self.assertEqual(sorted(round(item["size_mm"][1]) for item in report["parts"]), [14, 30], "z-up files are turned so height is y")

    def test_other_files_are_refused_in_plain_words(self):
        with tempfile.TemporaryDirectory() as folder:
            source, recipe = Path(folder, "in.step"), Path(folder, "recipe.json")
            source.write_text("not cad")
            recipe.write_text(json.dumps({"file": str(source)}))
            subprocess.run([jobs.CAD_PYTHON, jobs.ROOT / "tools" / "step_importer.py", recipe, folder], check=True, capture_output=True)
            self.assertEqual(Path(folder, "problem.txt").read_text(), "This is not a STEP file.")


class Anatomy(unittest.TestCase):
    def test_machines_are_not_mistaken_for_anatomy(self):
        for name in ("Desk fan", "Robot arm", "Model aircraft", "Eye of a needle machine"):
            self.assertIsNone(anatomy.select(name), name)

    @unittest.skipUnless(anatomy.load_atlas(), "run npm run setup for the anatomy library")
    def test_heart_and_body_have_unique_named_parts(self):
        for name, least in (("Human heart", 30), ("Human body", 200), ("Skeleton", 150)):
            names = [item["name"] for item in anatomy.select(name)["parts"]]
            self.assertGreaterEqual(len(names), least)
            self.assertEqual(len(names), len(set(names)))
            self.assertLessEqual(len(names), 500)


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "needs the separate-part builder")
class PrintMesh(unittest.TestCase):
    def test_solids_of_one_part_come_back_together_and_smoother(self):
        script = (
            "import sys; from build123d import *\n"
            "parts = [Pos(0, 0, 0) * Cylinder(20, 10), Pos(100, 0, 0) * Cylinder(20, 10), Box(200, 60, 4)]\n"
            "for part, name in zip(parts, ['Front wheels-0', 'Front wheels-1', 'Base']): part.label = name\n"
            "export_step(Compound(label='Cart', children=parts), sys.argv[1])\n"
        )
        with tempfile.TemporaryDirectory() as folder:
            job = jobs.Job("print-test", "Cart", "", [], "")
            job.folder = Path(folder)
            with self.assertRaises(FileNotFoundError):
                jobs.print_mesh(job, 180)
            subprocess.run([str(jobs.CAD_PYTHON), "-c", script, str(job.folder / "model.step")], check=True, capture_output=True)
            data = jobs.print_mesh(job, 180)
        header = json.loads(data[20:20 + int.from_bytes(data[12:16], "little")])
        self.assertEqual(sorted(mesh["name"] for mesh in header["meshes"]), ["Base", "Front wheels"])
        wheels = next(mesh for mesh in header["meshes"] if mesh["name"] == "Front wheels")
        self.assertGreater(header["accessors"][wheels["primitives"][0]["indices"]]["count"] / 3, 300)


class Teacher(unittest.TestCase):
    ARTICLE = Document("w1", "Toaster", "https://example.org/toaster", "", "wikipedia")
    SENTENCES = [("The nichrome heating wires glow red and radiate infrared heat that browns the bread.", ARTICLE)]

    def step(self, **changes):
        return {"title": "Step 2: Heating", "parts": ["Heating element"], "simple": "It gets hot.", "school": "The nichrome wires glow and radiate infrared heat onto the bread.", "expert": "Joule heating.", **changes}

    def test_steps_about_missing_parts_and_repeats_are_dropped(self):
        lesson = teacher.check({"steps": [self.step(), self.step(), self.step(parts=["Warp drive"], school="It flies.")], "faults": [{"name": "x", "part": "Warp drive", "what_happens": "y"}]}, ["Heating element", "Lever", "Spring", "Case"], self.SENTENCES, "Toaster")
        self.assertEqual([step["title"] for step in lesson["steps"]], ["Heating"])
        self.assertEqual(lesson["faults"], [])

    def test_with_few_certain_names_a_step_says_which_part_cannot_be_shown(self):
        many = teacher.check({"steps": [self.step(parts=["Engine", "Front wheels", "Pole"], school="The engine turns the wheels.")]}, ["Pole", "Triangle", "Alloys front", "Front wheel 2"], self.SENTENCES, "Car", complete=False)
        self.assertEqual((many["steps"][0]["parts"], many["steps"][0]["missing"]), (["Front wheel 2"], ["Engine"]))
        lesson = teacher.check({"steps": [self.step(parts=["Heating wire", "Lever"], simple="The lever turns the wire on.")]}, ["Lever"], self.SENTENCES, "Toaster")
        self.assertEqual((lesson["steps"][0]["parts"], lesson["steps"][0]["missing"]), (["Lever"], ["Heating wire"]))

    def test_a_step_without_a_matching_sentence_is_marked(self):
        lesson = teacher.check({"steps": [self.step(), self.step(school="A lever lowers the carriage against a spring.", expert="It latches.")]}, ["Heating element"], self.SENTENCES, "Toaster")
        self.assertEqual(lesson["steps"][0]["source"]["title"], "Toaster")
        self.assertIsNone(lesson["steps"][1]["source"])

    def test_the_heart_has_its_great_vessels_in_blood_colours(self):
        chosen = anatomy.select("Human heart")
        if chosen is None or chosen.get("missing"):
            self.skipTest("the anatomy library is not installed")
        colours = {part["name"]: part["material"] for part in chosen["parts"]}
        self.assertEqual((colours["Pulmonary trunk"], colours["Superior vena cava"], colours["Arch of aorta"], colours["Left superior pulmonary vein"]), ("venous", "venous", "arterial", "arterial"))


if __name__ == "__main__":
    unittest.main()
