import json
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.assembly import jobs, realmodels
from backend.assembly.part_names import readable


class RealModelTests(unittest.TestCase):
    def score(self, query, title, category=""):
        return realmodels.relevance(realmodels.words(query), title, "", category)

    def test_exact_object_beats_other_things_with_the_same_word(self):
        self.assertGreater(self.score("motorcycle", "Motorcycle"), self.score("motorcycle", "Motorcycle Helmet"))
        self.assertGreater(self.score("car", "Car"), self.score("car", "Railroad Car", "freight_car"))
        self.assertGreater(self.score("smartphone", "Modern Smartphone"), self.score("smartphone", "Tree scanned with a smartphone"))
        self.assertGreater(self.score("toaster", "Toaster"), self.score("toaster", "Cartoon Toaster"))

    def test_general_category_does_not_match_a_specific_name(self):
        self.assertLess(self.score("pressure cooker", "Grill", "cooker"), 0.8)

    def test_part_names(self):
        self.assertEqual(readable("Fuel_Tank_low"), "Fuel tank")
        for junk in ("Object_12", "pCylinder34", "Cube.001", "defaultMaterial", "polySurface88"):
            self.assertEqual(readable(junk), "", junk)

    def test_ranking_uses_the_picture_and_drops_other_objects(self):
        found = [{"name": "looks wrong", "score": 9, "preview": "a"}, {"name": "real", "score": 7, "preview": "b"}, {"name": "no picture", "score": 5, "preview": ""}]
        ranked = realmodels.rank(found, [{"realism": 1, "match": -5}, {"realism": 1, "match": 8}])
        self.assertEqual([item["name"] for item in ranked], ["real", "no picture"])

    def test_vague_kinds_never_stand_in_for_a_named_object(self):
        reply = {"same_thing": ["cardiac pacemaker"], "kind": "medical device", "wider_kind": "device"}
        with patch.object(realmodels, "ask_vision", return_value=reply), patch.object(realmodels, "is_kind", return_value=False):
            self.assertEqual(realmodels.other_names("m", "Pacemaker", "", lambda: False), ["cardiac pacemaker"])

    def test_names_survive_a_missing_local_model(self):
        with patch.object(realmodels, "ask_vision", side_effect=OSError), patch.object(realmodels, "is_kind", side_effect=lambda word: word == "car"):
            self.assertEqual(realmodels.other_names("m", "Honda City car", "", lambda: False), ["car"])

    def test_only_foreign_part_names_are_translated(self):
        for reply, expected in (
            ({"language": "English", "english": ["Nose"]}, {}),
            ({"language": "Portuguese", "english": ["front wheel"]}, {"Roda dianteira": "Front wheel"}),
            ({"language": "Portuguese", "english": ["front wheel", "extra"]}, {}),
        ):
            with patch.object(realmodels, "ask_vision", return_value=reply):
                self.assertEqual(realmodels.in_english("m", "Car", ["Roda dianteira"], lambda: False), expected)

    def test_a_repeated_name_on_a_very_different_size_is_dropped(self):
        minaret, dome = [2, 20, 2], [18, 22, 18]
        self.assertEqual(realmodels.odd_ones_out(["Minaret", "Minaret", "Minaret", "Minaret", "Plinth"], [dome, minaret, minaret, minaret, dome]), [0])
        self.assertEqual(realmodels.odd_ones_out(["Wheel", "Wheel"], [minaret, dome]), [])

    @unittest.skipUnless(realmodels.ready(), "the model index is not installed")
    def test_the_article_gives_the_kind_without_asking_the_model(self):
        kinds = realmodels.stated_kinds
        self.assertIn("motorcycle", kinds("Royal enfield classic 350", "Royal Enfield Classic", "The Royal Enfield Classic models are Royal Enfield motorcycles that have been in production."))
        self.assertEqual(kinds("Hero Splendor", "Splendor (motorcycle)", "The Hero Splendor is an entry-level motorcycle manufactured in India."), ["motorcycle"])
        self.assertEqual(kinds("Qutub Minar", "Qutb Minar", "The Qutb Minar is a minaret and victory tower, built in Delhi.")[0], "Qutb Minar")
        self.assertEqual(kinds("Pacemaker", "Pacemaker", "A pacemaker is an implanted medical device that generates pulses."), [])
        self.assertEqual(kinds("Pacemaker", "Football", "Football is a ball game."), [])

    @unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the separate-part builder is not installed")
    def test_the_model_tool_counts_objects_side_by_side(self):
        """Runs the real tool, because build_real skips a model the tool cannot read and falls back without a word."""
        make = """
import json, struct, sys
import numpy as np
cube = np.array([[x, y, z] for x in (0, 1) for y in (0, 1) for z in (0, 1)], "<f4")
faces = np.array([[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]], "<u2").reshape(-1)
data = cube.tobytes() + faces.tobytes()
scene = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(int(sys.argv[2])))}],
  "nodes": [{"mesh": 0, "name": f"Tower {i}", "translation": [i * 5, 0, 0]} for i in range(int(sys.argv[2]))],
  "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}], "buffers": [{"byteLength": len(data)}],
  "bufferViews": [{"buffer": 0, "byteLength": 96}, {"buffer": 0, "byteOffset": 96, "byteLength": 72}],
  "accessors": [{"bufferView": 0, "componentType": 5126, "count": 8, "type": "VEC3", "min": [0, 0, 0], "max": [1, 1, 1]}, {"bufferView": 1, "componentType": 5123, "count": 36, "type": "SCALAR"}]}
text = json.dumps(scene).encode(); text += b" " * (-len(text) % 4)
open(sys.argv[1], "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(data)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(data), b"BIN\\0") + data)
"""
        for count in (1, 3):
            with tempfile.TemporaryDirectory() as folder:
                model, recipe = Path(folder) / "m.glb", Path(folder) / "r.json"
                subprocess.run([str(jobs.CAD_PYTHON), "-c", make, str(model), str(count)], check=True, capture_output=True)
                recipe.write_text(json.dumps({"model": str(model)}))
                done = subprocess.run([str(jobs.CAD_PYTHON), str(jobs.ROOT / "tools" / "model_builder.py"), "inspect", str(recipe), folder], capture_output=True, text=True)
                self.assertEqual(done.returncode, 0, done.stderr[-400:])
                self.assertEqual(json.loads((Path(folder) / "parts.json").read_text())["objects"], count)

    def test_groups_and_fans_without_blades_do_not_fit(self):
        from backend.assembly import jobs
        single = {"objects": 1, "labels": ["Tower", ""], "materials": ["", "Blades"]}
        self.assertTrue(jobs.fits(single, True))
        self.assertFalse(jobs.fits({**single, "objects": 3}, True))
        self.assertFalse(jobs.fits({**single, "materials": ["", ""]}, True))
        self.assertTrue(jobs.fits({**single, "materials": ["", ""]}, False))

    def test_interior_is_only_claimed_when_the_creator_says_so(self):
        self.assertTrue(realmodels.has_interior({"name": "Church with interior", "tags": ""}))
        self.assertIsNone(realmodels.has_interior({"name": "Church", "tags": "stone tower"}))

    @unittest.skipUnless(realmodels.ready(), "the model index is not installed")
    def test_joined_names_find_the_usual_spelling(self):
        self.assertEqual(realmodels.spelling("tajmahal"), "taj mahal")
        self.assertEqual(realmodels.spelling("Violin"), "violin")
        self.assertEqual(realmodels.spelling("xyzzyqq"), "xyzzyqq")

    def test_repeated_names_are_numbered(self):
        self.assertEqual(len(set(jobs._unique_names(["Seat", "Seat", "Unidentified part"]))), 3)



class SeveralTests(unittest.TestCase):
    def test_a_title_about_several_things_is_not_one_of_them(self):
        rate = lambda name, title: realmodels.relevance(realmodels.words(name), title, "", "")
        self.assertLess(rate("tractor", "Two tractors with a splitting machine"), 1)
        self.assertGreater(rate("tractor", "Final Tractor"), 2.5)
        self.assertGreater(rate("two stroke engine", "Two Stroke Engine"), 2.5)
        self.assertGreater(rate("tractor", "Tractor with interior"), 2)


class LikenessTests(unittest.TestCase):
    def test_a_statue_is_looked_for_by_who_it_shows(self):
        from backend.assembly import kinds, sounds
        self.assertEqual(kinds.likeness_of("hanuman statue"), "hanuman")
        self.assertEqual([kinds.likeness_of(name) for name in ("statue", "statue of liberty", "robust")], ["", "", ""])
        self.assertIn(("hanuman", True), realmodels.shorter("hanuman statue"))
        self.assertEqual(sounds.recordings("hanuman statue"), [])
        self.assertTrue(sounds.SPEECH.search("Space Shuttle Discovery Landing Postponed"))

    def test_one_piece_of_a_thing_is_not_the_thing(self):
        rate = lambda name, title: realmodels.relevance(realmodels.words(name), title, "", "")
        self.assertLess(rate("t rex dinosaur", "T-Rex Dinosaur Skull Relief"), rate("t rex dinosaur", "Dinosaurs T-rex") - 2)
        self.assertGreater(rate("human skull", "Human Skull"), 2.5)


class BlindTestFindings(unittest.TestCase):
    def test_a_named_character_is_not_the_animal(self):
        rate = lambda name, title: realmodels.relevance(realmodels.words(name), title, "", "")
        self.assertLess(rate("giraffe", "MLP - Gina the giraffe"), rate("giraffe", "Giraffe") - 2)
        self.assertLess(rate("giraffe", "Knitted Giraffe"), rate("giraffe", "Giraffe") - 1)
        self.assertGreater(rate("giraffe", "The giraffe"), 2)

    def test_words_that_mean_too_many_things_are_no_stand_in(self):
        self.assertTrue({"vessel", "container", "appliance"} <= realmodels.VAGUE)

    def test_a_motorised_rickshaw_is_a_machine(self):
        from backend.assembly import kinds
        self.assertEqual(kinds.kind_of("Motorized version of a rickshaw", "An auto rickshaw is a motorized version of the pulled rickshaw or cycle rickshaw.", False), "machine")
        self.assertEqual(kinds.kind_of("Continuous movement of water", "The water cycle is a cycle.", False), "process")


class TagTests(unittest.TestCase):
    def test_a_note_on_every_name_is_dropped(self):
        from backend.assembly.jobs import _without_tag
        self.assertEqual(_without_tag(["Lid lr", "Valve lr", "Body lr", "Lock lr", "Screw handle lr"]), ["Lid", "Valve", "Body", "Lock", "Screw handle"])
        for names in (["Gear box", "Tool box", "Fuse box", "Seat"], ["Front leg", "Rear leg"], ["Lid", "Valve"], []):
            self.assertEqual(_without_tag(names), names)


class SizeTests(unittest.TestCase):
    def test_a_guess_must_agree_with_itself(self):
        self.assertEqual(realmodels.agreed_size({"fact": "A typical helicopter is about 15 meters long.", "metres": 15}), 1500)
        self.assertEqual(realmodels.agreed_size({"fact": "A honey bee is about 1.2 centimeters long.", "metres": 0.012}), 1.2)
        self.assertEqual(realmodels.agreed_size({"fact": "A submarine is about 120 meters long.", "metres": 1.2}), 0)
        self.assertEqual(realmodels.agreed_size({}), 0)

    def test_sizes_of_the_whole_object_from_its_article(self):
        from backend.assembly import planner
        from backend.assembly.research import Document, Measurement, Research
        def size(dimension, value, sentence, title, about="object"):
            return Measurement("", value, "", dimension, sentence, title, "", about)
        found = [size("height", 46000, "", "Wikidata: Statue of Liberty", "statue"), size("height", 47000, "", "Wikidata: Statue of Liberty", "pedestal")]
        self.assertEqual([item.value_mm for item in planner.overall_measurements(Research([], found, []), "statue of liberty")], [46000])
        article = [size("height", 1090, "Height 1090 mm (without mirrors)", "Classic 350"), size("height", 2000, "It once jumped to a height of 2 m in a show.", "Classic 350")]
        self.assertEqual([item.value_mm for item in planner.overall_measurements(Research([Document("D1", "Classic 350", "", "")], article, [], True), "classic 350")], [1090])


if __name__ == "__main__":
    unittest.main()
