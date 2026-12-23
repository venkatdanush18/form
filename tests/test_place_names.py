import unittest
from unittest.mock import patch

from backend.assembly import research

PAGES = {
    "Eiffel Tower": {"title": "Eiffel Tower", "extract": "The Eiffel Tower is a lattice tower on the Champ de Mars in Paris, France.", "coordinates": [{}]},
    "Paris": {"title": "Paris", "extract": "Paris is the capital of France.", "coordinates": [{}]},
    "Desk": {"title": "Desk", "extract": "A desk is a piece of furniture with a flat surface. A desk can hold a fan."},
    "Fan": {"title": "Fan", "extract": "Fan may refer to a machine."},
    "Ram Temple": {"title": "Rama", "extract": "Rama is a major deity in Hinduism, born in Ayodhya."},
    "Ram Mandir": {"title": "Ram Mandir", "extract": "The Ram Mandir (Rama Temple), or Ram temple, is a Hindu temple complex in Ayodhya.", "coordinates": [{}]},
    "Ayodhya": {"title": "Ayodhya", "extract": "Ayodhya is a city. The Ram temple is there.", "coordinates": [{}]},
}


def pages(titles):
    return [PAGES[title] for title in titles if title in PAGES]


def search(base, params, timeout=12):
    return {"query": {"search": [{"title": "Ayodhya"}, {"title": "Ram Mandir"}] if "ayodhya" in params["srsearch"].casefold() else []}}


class PlaceNames(unittest.TestCase):
    def ask(self, name):
        with patch.object(research, "_wikipedia_pages", pages), patch.object(research, "_get_json", search):
            return research.without_place(name)

    def test_a_place_at_the_end_is_not_the_object(self):
        self.assertEqual(self.ask("eiffel tower paris"), "Eiffel Tower")
        self.assertEqual(self.ask("Eiffel Tower, Paris"), "Eiffel Tower")

    def test_another_name_of_the_building_is_found_and_never_the_town(self):
        self.assertEqual(self.ask("ram temple ayodhya"), "Ram Mandir")

    def test_two_things_stay_together(self):
        self.assertEqual(self.ask("desk fan"), "")
        self.assertEqual(self.ask("paris"), "")


if __name__ == "__main__":
    unittest.main()
