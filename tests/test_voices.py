import unittest
from unittest import mock

from backend.assembly import voices


class Voices(unittest.TestCase):
    def test_reads_words_and_not_markup(self):
        said = voices.spoken("The hub (made of steel) — spins **fast** [2]. See https://example.com/a now.")
        self.assertEqual(said, "The hub, made of steel, spins fast. See now.")

    def test_offers_the_three_chosen_voices(self):
        self.assertEqual([item["name"] for item in voices.listing()["voices"]], ["Heart", "Michael", "George"])

    def test_text_without_words_is_refused_before_the_model_loads(self):
        with mock.patch.object(voices, "_load", side_effect=AssertionError("loaded")):
            with self.assertRaises(ValueError):
                voices.speak("...")


if __name__ == "__main__":
    unittest.main()
