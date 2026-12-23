import unittest
from types import SimpleNamespace
from unittest.mock import patch

from backend.assembly import process


class ProcessTests(unittest.TestCase):
    def test_written_processes_need_nothing_from_outside(self):
        with patch.object(process.kinds, "understand", side_effect=AssertionError("asked the internet")):
            for name in ("photosynthesis", "The Water Cycle", "how rain forms", "blood flow"):
                self.assertTrue(process.is_process(name), name)
                self.assertTrue(process.tell(name, "none")["checked"])

    def test_things_with_a_shape_are_not_processes(self):
        for title, kind, wanted in (("Motorcycle", "machine", False), ("Tornado", "object", False), ("Mitsubishi Eclipse", "machine", False), ("Sublimation", "object", True), ("Meiosis", "living", True), ("Distillation", "process", True)):
            with patch.object(process.kinds, "understand", return_value={"title": title, "kind": kind}):
                self.assertEqual(process.is_process(title), wanted, title)

    def test_only_steps_backed_by_the_article_stay(self):
        article = SimpleNamespace(title="Drying", url="https://example.org")
        sentences = [("Warm air carries the moisture away from the wet cloth.", article)]
        good = {"title": "Air takes water", "text": "Warm air carries moisture away from the cloth", "from": "cloth", "to": "Cloths", "moves": "moisture"}
        steps = process.check({"steps": [good, {**good, "text": "Purple dragons blow on the table until it sings loudly"}, {**good, "from": ""}]}, sentences, "Drying")
        self.assertEqual([step["title"] for step in steps], ["Air takes water"])
        self.assertIn("Warm air", steps[0]["source"]["quote"])


if __name__ == "__main__":
    unittest.main()
