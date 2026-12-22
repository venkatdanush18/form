import json
import unittest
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

    def test_repeated_names_are_numbered(self):
        self.assertEqual(len(set(jobs._unique_names(["Seat", "Seat", "Unidentified part"]))), 3)


if __name__ == "__main__":
    unittest.main()
