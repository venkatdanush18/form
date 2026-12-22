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
        self.assertEqual(kinds("Qutub Minar", "Qutb Minar", "The Qutb Minar is a minaret and victory tower, built in Delhi.")[:2], ["Qutb Minar", "minaret"])
        self.assertEqual(kinds("Pacemaker", "Pacemaker", "A pacemaker is an implanted medical device that generates pulses."), [])
        self.assertEqual(kinds("Pacemaker", "Football", "Football is a ball game."), [])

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


if __name__ == "__main__":
    unittest.main()
