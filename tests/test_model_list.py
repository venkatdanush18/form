import contextlib
import hashlib
import importlib.util
import io
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("build_model_index", Path(__file__).parents[1] / "tools" / "build_model_index.py")
index = importlib.util.module_from_spec(spec)
spec.loader.exec_module(index)

ROWS = [
    ("a1", "Desk fan", "fan blades", "furniture", "fan", "CC BY 4.0", "Ana", "https://sketchfab.com/3d-models/a1", 10, 2, 3, 0, 1, "000-000", "https://media.sketchfab.com/models/a1/thumbnails/t/x.jpeg", "Zwei\nZeilen é"),
    ("b2", "Lamp", "", "", "", "CC0 1.0", "Unknown", "", 5, 0, 0, 0, 0, "000-001", "", ""),
]


class ModelList(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.quiet = contextlib.redirect_stdout(io.StringIO())
        self.quiet.__enter__()
        self.addCleanup(self.quiet.__exit__, None, None, None)
        index.fill(self.folder / "first.sqlite", [ROWS])
        self.list = self.folder / "list.xz"
        index.pack(self.folder / "first.sqlite", self.list)

    def build(self, sha):
        target = self.folder / "index.sqlite"
        with patch.object(index, "PACKED", self.list.as_uri()), patch.object(index, "PACKED_SHA256", sha), patch.object(index, "library_rows", return_value=[ROWS[:1]]), patch("sys.argv", ["x", str(target)]):
            self.assertEqual(index.main(), 0)
        database = sqlite3.connect(target)
        self.addCleanup(database.close)
        return database

    def test_packed_list_gives_the_same_index(self):
        database = self.build(hashlib.sha256(self.list.read_bytes()).hexdigest())
        saved = database.execute(f"SELECT {index.COLUMNS} FROM models ORDER BY id").fetchall()
        self.assertEqual(saved[0], ROWS[0])
        self.assertEqual(saved[1][7], index.PAGE + "b2")  # an empty address becomes the usual one
        self.assertEqual(database.execute("SELECT rowid FROM search WHERE search MATCH 'fan'").fetchall(), [(1,)])

    def test_damaged_list_is_not_used(self):
        self.assertEqual(self.build("0" * 64).execute("SELECT count(*) FROM models").fetchone(), (1,))


if __name__ == "__main__":
    unittest.main()
