"""Offline checks for the separate-part pipeline. Run: .venv/bin/python -m unittest discover tests"""

import json
import unittest

from backend.assembly import anatomy, blueprints, layout, planner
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


class Anatomy(unittest.TestCase):
    def test_machines_are_not_mistaken_for_anatomy(self):
        for name in ("Desk fan", "Robot arm", "Model aircraft", "Eye of a needle machine"):
            self.assertIsNone(anatomy.select(name), name)

    @unittest.skipUnless(anatomy.load_atlas(), "run tools/setup_assembly.sh for the anatomy library")
    def test_heart_and_body_have_unique_named_parts(self):
        for name, least in (("Human heart", 30), ("Human body", 200), ("Skeleton", 150)):
            names = [item["name"] for item in anatomy.select(name)["parts"]]
            self.assertGreaterEqual(len(names), least)
            self.assertEqual(len(names), len(set(names)))
            self.assertLessEqual(len(names), 500)


if __name__ == "__main__":
    unittest.main()
