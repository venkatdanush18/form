import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from backend.assembly import jobs, realmodels, starters


class StarterTests(unittest.TestCase):
    def test_no_name_is_listed_twice(self):
        names = [starters.key(name) for item in starters._all() for name in [item["name"], *item.get("also", [])]]
        self.assertGreaterEqual(len(starters._all()), 140)
        self.assertEqual(len(names), len(set(names)))
        self.assertTrue(all(len(item["uid"]) == 32 for item in starters._all()))

    def test_only_the_same_name_gets_the_approved_model(self):
        item = starters._all()[0]
        self.assertEqual(starters.approved(f"The {item['name'].upper()} "), item["uid"])
        self.assertEqual(starters.approved("motorbike"), starters.approved("Motorcycle"))
        self.assertEqual(starters.approved(item["name"] + " made of cheese"), "")

    def test_the_students_own_choice_wins(self):
        item = starters._all()[0]
        with patch.object(realmodels, "ready", return_value=True), patch.object(jobs, "remembered", return_value={}):
            self.assertEqual(jobs._offer(SimpleNamespace(name=item["name"]), Path("."))["pick"], item["uid"])
        for memory in ({"wrong": [item["uid"]]}, {"picked": "another"}):
            with patch.object(jobs, "remembered", return_value=memory):
                self.assertEqual(jobs.approved(item["name"]), "")


class RealThingTests(unittest.TestCase):
    def test_a_statue_or_a_head_is_not_the_animal(self):
        self.assertLess(realmodels.relevance(["lion"], "Lion statue", "", ""), realmodels.relevance(["lion"], "Lion", "", ""))
        self.assertLess(realmodels.relevance(["horse"], "Horse head", "", ""), realmodels.relevance(["horse"], "Horse", "", ""))
        self.assertGreater(realmodels.relevance(["statue", "liberty"], "Statue of Liberty", "", ""), 2)


if __name__ == "__main__":
    unittest.main()
