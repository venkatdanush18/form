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
        with patch.object(index, "PACKED", self.list.as_uri()), patch.object(index, "PACKED_SHA256", sha), patch.object(index, "RETRY_WAIT", 0), patch.object(index, "library_rows", return_value=[ROWS[:1]]), patch("sys.argv", ["x", str(target)]):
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

    def test_a_download_that_was_cut_short_is_tried_once_more(self):
        whole, calls = self.list.read_bytes(), []

        def opened(*_, **__):
            calls.append(1)
            return io.BytesIO(whole[:50] if len(calls) == 1 else whole)

        with patch.object(index.urllib.request, "urlopen", opened):
            database = self.build(hashlib.sha256(whole).hexdigest())
        self.assertEqual(database.execute("SELECT count(*) FROM models").fetchone(), (2,))
        self.assertEqual(len(calls), 2)

    def test_contacts_are_left_out_and_credit_stays(self):
        def cleaned(name="", author="", description=""):
            row = index.without_contacts(("u", name, "", "", "", "by", author, "", 0, 0, 0, 0, 0, "", "", description))
            return row[1], row[6], row[15]

        for address in ("ana.b+3d@mail.example.com", "ana (at) example . com", "ana[AT]example[DOT]dk", "ana@gmail", "+86 185 1878 1107", "+7(495)150-21-95"):
            self.assertEqual(cleaned(description=f"Write to {address} now"), ("", "", "Write to  now"), address)
        self.assertEqual(cleaned("Fan", "ana@example.com"), ("Fan", "ana", ""))
        for text in ("Scan by @polycam.ai", "Lumix@5MP", "THE iDOLM@STER", "Canelli (AT) - Italia", "10 + 20 parts"):
            self.assertEqual(cleaned(text, text, text), (text, text, text))
        self.assertEqual(len(cleaned(description="x" * 500)[2]), 200)

    def test_damaged_list_is_not_used(self):
        self.assertEqual(self.build("0" * 64).execute("SELECT count(*) FROM models").fetchone(), (1,))


if __name__ == "__main__":
    unittest.main()
