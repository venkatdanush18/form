"""Finding the right model for any name: spelling, kinds, real photos and what the person said before."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from backend.assembly import jobs, kinds, realmodels, sounds


def looks(alike=None, typed=0.0, match=8.0, realism=0.0):
    return {"alike": alike, "typed": typed, "match": match, "realism": realism}


class Choosing(unittest.TestCase):
    def test_a_photo_of_the_real_thing_beats_a_cartoon_with_a_better_title(self):
        found = [{"name": "King Shark", "score": 6.0, "preview": "a"}, {"name": "Tiger Shark", "score": 5.0, "preview": "b"}]
        ranked = realmodels.rank(found, [looks(71.5), looks(88.2)])
        self.assertEqual(ranked[0]["name"], "Tiger Shark")

    def test_another_fort_does_not_stand_in_for_a_famous_one(self):
        self.assertFalse(realmodels.resembles({"looks": looks(36.5, -6.2)}, place=True))
        self.assertFalse(realmodels.resembles({"looks": looks(48.8, 2.1)}, place=True))
        self.assertTrue(realmodels.resembles({"looks": looks(66.5, -5.0)}, place=False))

    def test_an_article_must_be_about_the_typed_name(self):
        self.assertFalse(realmodels.names_the_same("Ayodhya Ram Mandir Grand Temple Architecture", "Architecture"))
        self.assertTrue(realmodels.names_the_same("qutub minar", "Qutb Minar"))

    def test_the_choice_is_remembered_and_wrong_ones_go_last(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(jobs, "CHOICES", Path(folder) / "choices.json"):
            jobs.remember("Shark", wrong="a1")
            jobs.remember("shark ", picked="c3")
            memory = jobs.remembered("SHARK")
            order = [item["uid"] for item in jobs._with_memory([{"uid": "a1"}, {"uid": "b2"}, {"uid": "c3"}], memory)]
            self.assertEqual(order, ["c3", "b2", "a1"])
            self.assertNotIn("c3", jobs.remember("shark", picked="c3")["wrong"])


class Meaning(unittest.TestCase):
    def test_companies_songs_and_albums_are_not_things_to_model(self):
        self.assertFalse(kinds.thing({"description": "American electric vehicle and clean energy company", "coordinates": [1]}))
        self.assertFalse(kinds.thing({"description": "Minimalist musical genre"}))
        self.assertTrue(kinds.thing({"description": "Motorised passenger road vehicle"}))
        self.assertTrue(kinds.thing({"description": "Historical Mughal fort in Delhi, India", "coordinates": [1]}))

    def test_a_wreck_has_a_position_but_is_a_ship(self):
        self.assertEqual(kinds.kind_of("British passenger liner that sank in 1912", "", True), "machine")
        self.assertEqual(kinds.kind_of("Predatory cartilaginous fishes", "", False), "living")


class Recordings(unittest.TestCase):
    def page(self, title, licence="CC BY-SA 3.0", seconds=14):
        return {"title": title, "imageinfo": [{"mime": "application/ogg", "size": 9000, "duration": seconds, "url": "https://upload.wikimedia.org/a.ogg", "extmetadata": {"LicenseShortName": {"value": licence}, "Artist": {"value": "<a href='x'>Amada44</a>"}}}]}

    def test_spoken_words_and_closed_licences_are_left_out(self):
        self.assertIsNone(sounds.usable(self.page("File:LL-Q1860 (eng)-Persent101-Ferris wheel.wav")))
        self.assertIsNone(sounds.usable(self.page("File:En-us-dog.ogg")))
        self.assertIsNone(sounds.usable(self.page("File:Dog.ogg", "Fair use")))
        self.assertEqual(sounds.usable(self.page("File:A dog barking.ogg"))["artist"], "Amada44")


if __name__ == "__main__":
    unittest.main()
