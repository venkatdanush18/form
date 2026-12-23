import unittest

from backend.assembly import anatomy


@unittest.skipUnless(anatomy.load_atlas(), "the human anatomy is not installed")
class FigureTests(unittest.TestCase):
    def test_the_heart_sits_in_the_chest_of_the_same_person(self):
        found = anatomy.figure("Heart")
        low, high = found["place"]
        self.assertGreater(low[1], found["height"] * 0.6)
        self.assertLess(high[1], found["height"] * 0.85)

    def test_a_machine_gets_a_person_without_a_place(self):
        self.assertIsNone(anatomy.figure("")["place"])
        self.assertIsNone(anatomy.figure("Desk fan")["place"])


if __name__ == "__main__":
    unittest.main()
