import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from backend.assembly import jobs, realmodels, starters

ROOT = Path(__file__).resolve().parents[1]


class StarterTests(unittest.TestCase):
    def test_every_object_has_a_picture_and_a_credit(self):
        names = [starters.key(name) for item in starters._all() for name in [item["name"], *item.get("also", [])]]
        self.assertGreaterEqual(len(starters._all()), 90)
        self.assertEqual(len(names), len(set(names)))
        for item in starters._all():
            self.assertTrue((ROOT / "brand" / "library" / item["picture"]).is_file(), item["name"])
            self.assertTrue(item["credit"], item["name"])

    def test_only_the_same_name_gets_the_approved_model(self):
        item = next(item for item in starters._all() if item.get("uid"))
        self.assertEqual(starters.approved(f"The {item['name'].upper()} "), item["uid"])
        self.assertEqual(starters.approved(item["name"] + " made of cheese"), "")

    def test_the_students_own_choice_wins(self):
        item = next(item for item in starters._all() if item.get("uid"))
        job = SimpleNamespace(name=item["name"])
        with patch.object(realmodels, "ready", return_value=True), patch.object(jobs, "remembered", return_value={}):
            self.assertEqual(jobs._offer(job, Path("."))["pick"], item["uid"])
        for memory in ({"wrong": [item["uid"]]}, {"picked": "another"}):
            with patch.object(realmodels, "ready", return_value=True), patch.object(jobs, "remembered", return_value=memory), self.assertRaises(AttributeError):
                jobs._offer(job, Path("."))  # goes on to search, which this bare job cannot do


if __name__ == "__main__":
    unittest.main()
