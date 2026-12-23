"""What a typed name means, and the tour of a place: only sentences from the source, never invented ones."""
import unittest
from unittest import mock

from backend.assembly import kinds, places, research

ARTICLE = """The Old Mill Tower is a stone tower in Exampleton, built for a merchant called R. K. Stone. It stands on a low hill above the river and can be seen from the town.

== History ==
Construction of the tower was completed in 1702 by 200 workers using local stone and brick. In 1810 the roof was destroyed by a fire and later rebuilt. In 1954 the tower was restored and opened to visitors.

== Architecture ==
The dome is 12 metres high and covered with copper plates. The thick walls and the stone foundations support the weight of the dome through four pillars.

== In popular culture ==
A film from 1999 shows a secret chamber full of gold beneath the tower.
"""
SUBJECT = {"title": "Old Mill Tower", "name": "Old Mill Tower", "url": "https://example.org/mill", "summary": "", "entity": ""}


class BuildingTests(unittest.TestCase):
    def test_how_it_was_built_is_about_the_building(self):
        rows = [("History", "Later, the government gave the group permission for the foundation stone ceremony with bricks, stone and workers."),
                ("History", "The court verdict on the construction was read before the foundation was completed."),
                ("Construction", "The foundation was made with concrete and local stone.")]
        self.assertEqual(places._best(rows, places.BUILT, 4, set(), 2), [rows[2][1]])


class KindTests(unittest.TestCase):
    def test_kind_comes_from_the_description(self):
        for text, kind in (("Type of electric tool", "machine"), ("Muscular organ in most animals", "living"), ("Mausoleum in Agra, India", "place"),
                           ("Biological process to convert light into chemical energy", "process"), ("Piece of furniture with a flat top", "object")):
            self.assertEqual(kinds.kind_of(text, "", False), kind, text)
        self.assertEqual(kinds.kind_of("Type of electric tool", "", True), "place")  # it has coordinates
        self.assertEqual(kinds.kind_of("", "", False), "unknown")

    def test_only_a_near_spelling_is_put_right(self):
        self.assertTrue(kinds.close("tajmahal", "Taj Mahal"))
        self.assertTrue(kinds.close("Eifel tower", "Eiffel Tower"))
        self.assertFalse(kinds.close("car", "Cat"))
        self.assertFalse(kinds.close("Desk fan", "Fandom"))

    def test_without_the_internet_the_kind_is_not_guessed(self):
        with mock.patch.object(research, "_get_json", side_effect=OSError("offline")):
            found = kinds.understand("Old Mill Tower")
        self.assertEqual((found["kind"], found["error"], found["works"]), ("unknown", "OSError", False))


class TourTests(unittest.TestCase):
    def tour(self, text=ARTICLE, names=("Dome", "Drawbridge")):
        with mock.patch.object(research, "_wikipedia_pages", return_value=[{"extract": text, "title": "Old Mill Tower"}]):
            return places.tour(SUBJECT, list(names))

    def test_every_sentence_is_in_the_source(self):
        found, flat = self.tour(), " ".join(ARTICLE.split())
        for step in found["steps"]:
            if step.get("inside"):
                continue
            for text in (step.get("text", "").split("\n") if step.get("timeline") else [step["simple"]]):
                self.assertIn(text.split(": ", 1)[-1] if step.get("timeline") else text, flat)

    def test_the_inside_is_never_invented(self):
        inside = next(step for step in self.tour()["steps"] if step.get("inside"))
        self.assertIn("does not guess", inside["text"])
        self.assertNotIn("gold", str(self.tour()))
        told = self.tour(ARTICLE + "\n== Interior ==\nThe ground floor holds a large wooden wheel and two grinding stones.\n")
        self.assertIn("wooden wheel", next(step for step in told["steps"] if step.get("inside"))["simple"])

    def test_parts_dates_and_gaps(self):
        found = self.tour()
        self.assertIn("Dome", [step["title"] for step in found["steps"]])
        self.assertEqual(found["unmatched"], ["Drawbridge"])
        self.assertEqual([item["year"] for item in found["timeline"]], [1702, 1810, 1954])

    def test_initials_do_not_end_a_sentence(self):
        self.assertIn("R. K. Stone.", research.split_sentences(ARTICLE)[0])


if __name__ == "__main__":
    unittest.main()
