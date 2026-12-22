"""Finding the right model for any name: spelling, kinds, real photos and what the person said before."""

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    import numpy as np

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
    import model_builder as builder
except ImportError:  # the model tools run in their own Python
    builder = None

from backend.assembly import doubts, jobs, kinds, planner, realmodels, sounds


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


class Plans(unittest.TestCase):
    def test_a_plan_with_one_size_for_everything_is_not_drawn(self):
        self.assertTrue(planner.careless([{"size": [50, 50, 50]}] * 5 + [{"size": [30, 30, 5]}] * 3))
        self.assertFalse(planner.careless([{"size": [40 + 13 * n, 90 - 7 * n, 20 + 3 * n]} for n in range(9)]))


def box(low, high, faces, material=""):
    """A closed box as many triangles, the way tools/model_builder.py holds a piece."""
    low, high = np.array(low, float), np.array(high, float)
    points = np.array([[(low, high)[(n >> axis) & 1][axis] for axis in range(3)] for n in range(8)])
    corners = np.array([[0, 1, 3], [0, 3, 2], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 3, 7], [1, 7, 5]])
    return {"points": points, "faces": np.tile(corners, (max(1, faces // 12), 1)), "material": material, "label": ""}


@unittest.skipUnless(builder, "needs numpy")
class Studio(unittest.TestCase):
    def test_the_room_and_lamps_go_and_the_car_stays(self):
        car, wheel = builder.Unit([box([-1, 0, -2], [1, 1, 2], 6000)]), builder.Unit([box([-1, 0, 1], [-0.8, 0.4, 1.4], 1200)])
        room, lamp = builder.Unit([box([-8, 0, -8], [8, 7, 8], 12)]), builder.Unit([box([-1, 4, -1], [1, 4.1, 1], 12)])
        kept, dropped = builder.remove_studio([car, wheel, room, lamp])
        self.assertEqual((kept, dropped), ([car, wheel], 2))

    def test_a_small_plain_part_is_kept_when_there_is_no_room(self):
        car, flag = builder.Unit([box([-1, 0, -2], [1, 1, 2], 6000)]), builder.Unit([box([0, 2, 0], [0.4, 2.2, 0.01], 12)])
        self.assertEqual(builder.remove_studio([car, flag])[1], 0)

    def test_a_detailed_body_is_not_the_backdrop_of_its_teeth(self):
        body = builder.Unit([box([-26, 4, -54], [26, 50, 104], 20160)])
        teeth = [builder.Unit([box([-7, 20 + n, 60], [7, 23 + n, 68], 21000)]) for n in range(4)]
        self.assertEqual(builder.remove_backdrop([body, *teeth])[1], 0)

    def test_a_surface_on_top_of_itself_is_counted_once(self):
        one = box([0, 0, 0], [1, 1, 1], 12, "paint")
        kept, copies = builder.remove_copies([("1", one), ("2", {**one}), ("3", box([0, 0, 0], [1, 1, 1], 12, "glass"))])
        self.assertEqual((len(kept), copies), (2, 1))


class Doubts(unittest.TestCase):
    SENTENCES = [("A bicycle chain carries the force of the pedals to the rear wheel.", mock.Mock(title="Bicycle", url="https://en.wikipedia.org/wiki/Bicycle"))]

    def answered(self, **raw):
        found = mock.Mock(documents=[mock.Mock(text=self.SENTENCES[0][0], title="Bicycle", url="u")])
        with mock.patch.object(doubts.research, "collect", return_value=found), mock.patch.object(doubts.research, "split_sentences", side_effect=lambda text: [text]), mock.patch.object(doubts.teacher, "ask", return_value=raw):
            return doubts.answer("bicycle", "why does the chain connect the pedals and wheel?", "m", parts=["Chain", "Saddle"])

    def test_an_answer_lights_only_the_parts_it_talks_about(self):
        reply = self.answered(answer="The chain carries the force from the pedals to the rear wheel.", sure=True, parts=["Chain", "Saddle"], check={"question": "What moves the rear wheel?", "right": "The chain", "wrong": ["The saddle", "The bell"]})
        self.assertEqual((reply["parts"], reply["sure"]), (["Chain"], True))
        self.assertEqual(reply["check"]["right"], "The chain")

    def test_an_answer_nothing_backs_up_is_not_called_sure(self):
        self.assertFalse(self.answered(answer="It is painted red for luck.", sure=True, parts=[], check={})["sure"])

    def test_a_question_that_gives_itself_away_is_not_asked(self):
        self.assertIsNone(doubts.fair({"question": "Does the rear wheel turn?", "right": "The rear wheel", "wrong": ["A", "B"]}))
        self.assertIsNone(doubts.fair({"question": "What turns?", "right": "Wheel", "wrong": ["wheel", "Bell"]}))


class Names(unittest.TestCase):
    def test_a_code_before_every_part_name_is_dropped(self):
        tidy = jobs.realmodels.without_shared_prefix
        self.assertEqual(tidy(["Bs neck", "Bs body", "Bs strings 1", "Bs strings 2"]), ["Neck", "Body", "Strings 1", "Strings 2"])
        same = ["Front wheel", "Front door", "Front light", "Front bumper"]
        self.assertEqual(tidy(same), same)


class Recordings(unittest.TestCase):
    def page(self, title, licence="CC BY-SA 3.0", seconds=14):
        return {"title": title, "imageinfo": [{"mime": "application/ogg", "size": 9000, "duration": seconds, "url": "https://upload.wikimedia.org/a.ogg", "extmetadata": {"LicenseShortName": {"value": licence}, "Artist": {"value": "<a href='x'>Amada44</a>"}}}]}

    def test_spoken_words_and_closed_licences_are_left_out(self):
        self.assertIsNone(sounds.usable(self.page("File:LL-Q1860 (eng)-Persent101-Ferris wheel.wav")))
        self.assertIsNone(sounds.usable(self.page("File:En-us-dog.ogg")))
        self.assertIsNone(sounds.usable(self.page("File:Dog.ogg", "Fair use")))
        self.assertEqual(sounds.usable(self.page("File:A dog barking.ogg"))["artist"], "Amada44")

    def test_one_object_can_have_several_different_sounds(self):
        shelf = [self.page("File:Starting a car and driving.ogg"), self.page("File:Unlocking a car.ogg"), self.page("File:Unlocking a car 2.ogg"), self.page("File:De-Auto.ogg")]
        for number, page in enumerate(shelf):
            page["imageinfo"][0]["url"] = f"https://upload.wikimedia.org/{number}.ogg"

        def answer(base, params, timeout=12):
            if params.get("action") == "wbgetclaims":
                return {"claims": {"P373": [{"mainsnak": {"datavalue": {"value": "Automobiles"}}}]}}
            if params.get("list") == "categorymembers":
                return {"query": {"categorymembers": [{"title": "Category:Audio files about automobiles"}, {"title": "Category:Car doors"}]}}
            if params.get("generator") == "categorymembers":
                return {"query": {"pages": shelf}}
            return {}

        article = {"title": "Car", "pageprops": {"wikibase_item": "Q1420"}}
        with mock.patch.object(sounds.kinds, "find_article", return_value=(article, False)), mock.patch.object(sounds.research, "_get_json", side_effect=answer):
            self.assertEqual([found["label"] for found in sounds.recordings("car")], ["Starting a car and driving", "Unlocking a car"])


if __name__ == "__main__":
    unittest.main()
