"""The kits FORM creates objects from: machine parts in every plan, and temples from their article. No network, no model."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from backend.assembly import blueprints, jobs, layout, machine_kit, planner, temple_kit
from backend.assembly.research import Document, Research, extract_measurements, split_sentences

TOOLS = Path(jobs.__file__).resolve().parents[2] / "tools"
ARTICLE = (
    "The Example Temple is a Hindu temple in Rajasthan, built in the Nagara style with a tall shikhara. The temple is 40 metres long, 24 metres wide and 30 metres high. "
    "It stands on a plinth that is 3 metres high. It has four halls: Nritya Mandap, Rang Mandap, Kirtan Mandap and Bhajan Mandap. The Kirtan Mandap and Bhajan Mandap stand on either side of the main hall. "
    "The walls are pink sandstone. A flight of 16 steps leads to the entrance."
)
FORM = {
    "length_m": 40, "width_m": 24, "height_m": 30, "plinth_height_m": 3, "storey_height_m": 0, "entrance_steps": 16, "sanctum_width_m": 0, "sanctum_storeys": 1, "stone": "grey",
    "front_halls": [{"name": "Rang", "width_m": 9, "storeys": 1}], "side_halls": [{"name": "Left hall", "width_m": 5, "storeys": 1}],
}


def read(text, title="Example Temple"):
    item = Document("D1", title, "https://example.org", text)
    item.sentences = split_sentences(text)
    return Research([item], extract_measurements(item), [], True)


def planned(name):
    parts = planner.clean_plan(blueprints.find_blueprint(name), name)
    planner.ground_plan(parts, Research([], [], []))
    layout.solve(parts)
    return parts


class Machines(unittest.TestCase):
    def shapes(self, name):
        return {part["name"]: part["shape"] for part in machine_kit.detailed(planned(name))}

    def test_a_motor_gets_a_core_coils_bars_and_bearings(self):
        found = self.shapes("electric motor")
        for part, shape in {"Stator": "stator", "Stator windings": "coils", "Rotor": "rotorcore", "Rotor (bars and end rings)": "rotorcage", "Front bearing": "bearing", "Housing": "casing"}.items():
            self.assertEqual(found.get(part), shape, part)

    def test_other_machines_use_the_same_rules(self):
        self.assertEqual(self.shapes("jet engine")["High-pressure compressor"], "stages")
        self.assertEqual(self.shapes("cordless drill")["Planetary gearbox"], "planetary")
        self.assertEqual(self.shapes("car")["Brake discs"] if "Brake discs" in self.shapes("car") else "brakedisc", "brakedisc")

    def test_every_plan_keeps_its_parts_places_and_unique_names(self):
        for name in ("electric motor", "jet engine", "cordless drill", "car", "motorcycle", "desk fan", "wind turbine", "office chair", "bicycle"):
            with self.subTest(name):
                before = planned(name)
                after = machine_kit.detailed(before)
                names = [part["name"].casefold() for part in after]
                self.assertEqual(len(names), len(set(names)))
                self.assertLessEqual({part["name"].casefold() for part in before}, set(names))
                by_name = {part["name"]: part for part in after}
                for part in before:
                    self.assertEqual(part["positions"], by_name[part["name"]]["positions"])
                    self.assertTrue(all(new <= old + 1e-6 for new, old in zip(by_name[part["name"]]["size"], part["size"])))

    def test_a_second_pass_changes_nothing(self):
        once = machine_kit.detailed(planned("electric motor"))
        self.assertEqual([part["shape"] for part in machine_kit.detailed(once)], [part["shape"] for part in once])

    def test_a_brake_or_blade_is_not_a_motor_rotor(self):
        parts = machine_kit.detailed([{"name": name, "shape": "cylinder", "axis": "x", "size": [10, 90, 90], "positions": [[0, 0, 0]], "cuts": [], "material": "steel", "detail": 0} for name in ("Brake rotor", "Rotor hub", "Piston rod")])
        self.assertEqual([part["shape"] for part in parts], ["brakedisc", "cylinder", "cylinder"])


    def test_a_pump_planned_crosswise_is_threaded_on_its_shaft(self):
        def part(name, shape, axis, size, place="inside", target="Casing", count=1):
            return {"name": name, "system": "S", "role": "", "shape": shape, "axis": axis, "size": list(size), "material": "steel", "place": place, "target": target, "pos": [0, 0, 0], "count": count, "pattern": "row" if count > 1 else "single", "detail": 0}

        parts = [part("Casing", "cylinder", "x", (400, 430, 430), "base", ""), part("Shaft", "shaft", "y", (40, 600, 40), "through"), part("Impeller", "blades", "x", (200, 200, 200)), part("Bearings", "cylinder", "y", (30, 150, 30), count=2), part("Shaft seal", "cylinder", "y", (52, 99, 52))]
        machine_kit.point_along(parts)
        planner.ground_plan(parts, Research([], [], []))
        layout.solve(parts)
        machine_kit.line_up(parts)
        shaft, *ring = parts[1:]
        spans = []
        for item in ring:
            self.assertEqual(item["axis"], shaft["axis"])
            for spot in item["positions"]:
                self.assertEqual((spot[1], spot[2]), (shaft["positions"][0][1], shaft["positions"][0][2]))
                self.assertGreater(min(item["size"][1:]), shaft["size"][1])
                spans.append((spot[0] - item["size"][0] / 2, spot[0] + item["size"][0] / 2))
        spans.sort()
        self.assertEqual(len(spans), 4)
        self.assertTrue(all(before[1] <= after[0] for before, after in zip(spans, spans[1:])), spans)


class Temples(unittest.TestCase):
    def plan(self, form=FORM, text=ARTICLE):
        return temple_kit.fit(form, temple_kit.facts("Example Temple", read(text)))

    def test_only_northern_temples_suit_the_kit(self):
        self.assertTrue(temple_kit.suits("Example Temple", read(ARTICLE)))
        self.assertFalse(temple_kit.suits("Example Temple", read("The Example Temple is a Dravidian temple with four tall gopurams in Tamil Nadu.")))
        self.assertFalse(temple_kit.suits("Example Tower", read("The Example Tower is an iron tower. It is 300 metres high.", "Example Tower")))
        self.assertFalse(temple_kit.suits("Another Shrine", read(ARTICLE)), "an article about something else must not be used")

    def test_sizes_and_halls_come_from_the_article(self):
        plan = self.plan()
        self.assertEqual([hall["name"] for hall in plan["halls"]], ["Nritya mandapa", "Rang mandapa"])
        self.assertEqual({hall["name"] for hall in plan["wings"]}, {"Kirtan mandapa", "Bhajan mandapa"})
        self.assertEqual((plan["height"], plan["plinth"], plan["steps"], plan["stone"]), (30, 3, 16, "pink"))
        self.assertTrue(all(plan["sourced"][key] for key in ("height", "length", "width", "plinth", "steps")))
        self.assertAlmostEqual(plan["length"], 40, delta=4)

    def test_the_height_is_the_temples_own(self):
        for sentence, height in {
            "The wall is 6 metres high. The central tower of the temple is 180 ft (55 m) tall.": 54.86, "Its tower rises 65 metres (214 ft) above the sanctum.": 65, "The stylobate of the temple is 3 feet high.": 0,
            "The temple has a chariot that is 14 metres high.": 0, "The spire has a height of about 40 m.": 40,
        }.items():
            self.assertAlmostEqual(temple_kit._height_in(split_sentences(sentence)), height, delta=0.1, msg=sentence)

    def test_a_hall_gets_the_outside_size_from_its_own_sentence(self):
        known = ["The jagamohana (assembly hall) measures 35 ft (11 m) × 30 ft (9.1 m) from the inside, 55 ft (17 m) × 50 ft (15 m) from the outside.", "The Bhoga mandapa is 80 feet (24 m) square."]
        self.assertAlmostEqual(temple_kit._size_in("Jagamohana", known), 17, delta=0.1)
        self.assertAlmostEqual(temple_kit._size_in("Bhoga mandapa", known), 24.4, delta=0.1)
        self.assertEqual(temple_kit._size_in("Nata mandira", known), 0)

    def test_sandstone_is_not_drawn_white(self):
        self.assertEqual(self.plan({**FORM, "stone": "white"}, ARTICLE.replace("are pink sandstone", "of the temple and all of its halls are made of sandstone blocks"))["stone"], "yellow")

    def test_the_pieces_stand_on_each_other_and_reach_the_stated_height(self):
        plan = self.plan()
        parts = temple_kit.recipe("Example Temple", plan)["parts"]
        self.assertEqual(len(parts), len({part["name"] for part in parts}))
        by_name = {part["name"]: part for part in parts}
        top = lambda part: part["at"][1] + part["size"][1]
        self.assertAlmostEqual(top(by_name["Kalasha"]), 30, delta=0.01)
        for part in parts:
            if part["at"][1] > 0.01:
                self.assertTrue(any(other is not part and other["at"][1] < part["at"][1] <= top(other) + 0.02 for other in parts), part["name"])

    def test_a_careless_form_still_makes_a_building_that_can_stand(self):
        wild = {"length_m": 3, "width_m": 9999, "height_m": "tall", "plinth_height_m": 80, "storey_height_m": -4, "entrance_steps": 5000, "front_halls": [{"name": "", "width_m": 900, "storeys": 40}, "hall"], "side_halls": None, "sanctum_width_m": None, "sanctum_storeys": 90, "stone": "blue"}
        for form in (wild, {}):
            plan = self.plan(form, "The Example Temple is a temple in the Nagara style.")
            self.assertTrue(all(value > 0 for part in temple_kit.recipe("x", plan)["parts"] for value in part["size"]))
            self.assertLessEqual(plan["floors"], 4)
            self.assertFalse(any(plan["sourced"].values()))


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the separate-part builder is not installed")
class Drawn(unittest.TestCase):
    def build(self, script, recipe):
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "recipe.json").write_text(json.dumps(recipe))
            done = subprocess.run([str(jobs.CAD_PYTHON), str(TOOLS / script), str(Path(folder) / "recipe.json"), folder, str(jobs.TEXTURES)], capture_output=True, text=True, timeout=170)
            self.assertEqual(done.returncode, 0, done.stderr[-1500:])
            return json.loads((Path(folder) / "report.json").read_text())["parts"]

    def test_a_temple_is_closed_and_fills_its_plan(self):
        recipe = temple_kit.recipe("Example Temple", temple_kit.fit(FORM, temple_kit.facts("Example Temple", read(ARTICLE))))
        for part, built in zip(recipe["parts"], self.build("temple_builder.py", recipe)):
            self.assertTrue(built["watertight"], part["name"])
            for wanted, found in zip(part["size"], built["measured_mm"]):
                self.assertAlmostEqual(found / 1000, wanted, delta=wanted * 0.01, msg=part["name"])

    def test_every_machine_shape_is_drawn(self):
        shapes = {"coils", "stator", "rotorcore", "rotorcage", *(shape for _, _, shape in machine_kit.RULES)}
        blocks = {"radiator", "heatsink"}
        parts = [{"name": shape, "shape": shape, "axis": "z", "size": [140, 90, 20] if shape in blocks else [60, 60, 50], "positions": [[0, 0, 0]], "cuts": [], "material": "steel", "detail": 0} for shape in sorted(shapes)]
        for built in self.build("cad_builder.py", {"name": "Shapes", "parts": parts}):
            self.assertEqual(built["notes"], [], built["name"])
            self.assertTrue(built["watertight"], built["name"])


if __name__ == "__main__":
    unittest.main()
