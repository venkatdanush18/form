"""What a student is tested on: article sentences that say what a part does, and nothing else."""
import unittest
from types import SimpleNamespace

from backend.assembly import teacher

DOCUMENT = SimpleNamespace(title="Pump", url="https://example.org/pump")


def facts(*sentences, parts=("Impeller", "Valve", "Drive shaft 2")):
    return teacher.facts([(sentence, DOCUMENT) for sentence in sentences], list(parts))


class FactTests(unittest.TestCase):
    def test_a_sentence_about_what_a_part_does_is_kept_with_its_source(self):
        found = facts("The impeller pushes the water outwards and raises its pressure.", "A drive shaft connects the motor to the wheel in the housing.")
        self.assertEqual(found["Impeller"][0]["url"], DOCUMENT.url)
        self.assertIn("Drive shaft 2", found)

    def test_history_vague_and_passing_mentions_are_left_out(self):
        self.assertEqual(facts(
            "The impeller pushed water in a mill that was built in 1820 by two brothers.",
            "It moves the impeller and pushes the water outwards through the housing.",
            "In many of the older machines in this factory there is an impeller that pushes water.",
            "The valve is opened by a person who works in the pump house every day.",
            "The impeller, valve and other pieces come in many sizes and colours for every need.",
        ), {})


if __name__ == "__main__":
    unittest.main()
