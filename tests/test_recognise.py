import unittest

from backend.assembly import recognise


class TidyTests(unittest.TestCase):
    def test_names_are_cleaned_and_not_repeated(self):
        found = recognise.tidy({"name": "a claw hammer.", "maybe": ["Claw Hammer", "the mallet", ""], "certain": "yes", "seen": "A  hammer"})
        self.assertEqual(found, {"kind": "thing", "names": ["Claw hammer", "Mallet"], "sure": True, "seen": "A hammer"})

    def test_a_person_or_nothing_gives_no_names(self):
        self.assertEqual(recognise.tidy({"name": "a young man"})["kind"], "person")
        for raw in ({"name": "Nothing clear"}, {"name": "unknown"}, {}):
            self.assertEqual((recognise.tidy(raw)["kind"], recognise.tidy(raw)["names"]), ("unclear", []))

    def test_no_markup_gets_through(self):
        self.assertNotIn("<", recognise.tidy({"name": "<b>lamp</b>", "certain": "no"})["names"][0])

    def test_a_repeated_question_is_not_shown(self):
        repeated = "one sentence on the shape, parts, material and any words or logo on the main thing"
        self.assertEqual(recognise.tidy({"name": "anchor", "seen": repeated})["seen"], "")


if __name__ == "__main__":
    unittest.main()
