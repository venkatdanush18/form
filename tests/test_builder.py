"""The solids FORM draws: round parts stay on their centre line, and tapered walls stay closed."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from backend.assembly import jobs

SCRIPT = """
import json, sys
sys.path.insert(0, sys.argv[1])
import cad_builder as cad, numpy as np
def part(name, shape, size, axis, **extra):
    return {"name": name, "shape": shape, "size": size, "axis": axis, "detail": extra.pop("detail", 0), "cuts": [], "material": "steel", "positions": [[0, 0, 0]], **extra}
def points(solid):
    return np.array([[p.X, p.Y, p.Z] for p in solid.tessellate(0.5, 0.2)[0]])
out = {}
tower = part("Tower", "cone", [46, 800, 46], "y", cuts=[{"center": [0, 0, 0], "size": [27.6, 780, 27.6], "axis": "y", "round": True}])
solid = cad.build_part(tower)[0]
found = points(solid)
out["tower_walls"] = [bool(solid.intersect(cad.Pos(0, y, 0) * cad.Box(60, 1, 60))) for y in (-350, 0, 300, 370)]
out["tower_box"] = (found.max(axis=0) - found.min(axis=0)).tolist()
for count in (2, 3, 5):
    blades = points(cad.fit_to_size(cad.world_shape(part("Blades", "blades", [800, 800, 26], "z", detail=count)), part("Blades", "blades", [800, 800, 26], "z")))
    out[f"blades_{count}"] = {"reach": float(np.hypot(blades[:, 0], blades[:, 1]).max()), "top": float(blades[:, 1].max()), "deep": float(np.ptp(blades[:, 2]))}
dome = points(cad.fit_to_size(cad.world_shape(part("Hub", "dome", [37, 37, 20], "z")), part("Hub", "dome", [37, 37, 20], "z")))
out["dome"] = [dome.min(axis=0).tolist(), dome.max(axis=0).tolist()]
print("RESULT" + json.dumps(out))
"""


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the separate-part builder is not installed")
class Solids(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tools = Path(jobs.__file__).resolve().parents[2] / "tools"
        with tempfile.TemporaryDirectory() as folder:
            done = subprocess.run([str(jobs.CAD_PYTHON), "-c", SCRIPT, str(tools)], capture_output=True, text=True, cwd=folder, timeout=170)
        lines = [line for line in done.stdout.splitlines() if line.startswith("RESULT")]
        if not lines:
            raise AssertionError(done.stderr[-2000:])
        cls.found = json.loads(lines[0][6:])

    def test_a_tapered_tower_keeps_its_wall_to_the_top(self):
        self.assertEqual(self.found["tower_walls"], [True] * 4)
        for found, planned in zip(self.found["tower_box"], (46, 800, 46)):
            self.assertAlmostEqual(found, planned, delta=planned * 0.01)

    def test_blades_turn_about_their_own_centre(self):
        for count in (2, 3, 5):
            blades = self.found[f"blades_{count}"]
            self.assertAlmostEqual(blades["reach"], 400, delta=8, msg=f"{count} blades")
            self.assertAlmostEqual(blades["top"], 400, delta=8, msg=f"{count} blades")
            self.assertAlmostEqual(blades["deep"], 26, delta=0.5)

    def test_a_dome_fills_its_place_exactly(self):
        for low, high, size in zip(*self.found["dome"], (37, 37, 20)):
            self.assertAlmostEqual(low, -size / 2, delta=0.3)
            self.assertAlmostEqual(high, size / 2, delta=0.3)


if __name__ == "__main__":
    unittest.main()
