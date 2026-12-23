"""Every part gets the colour and light it has on the real thing."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from backend.assembly import jobs, looks, machine_kit, planner, temple_kit


def part(name, material="glass", **more):
    return {"name": name, "material": material, "evidence": [], **more}


def dressed(name, material="glass", **more):
    return looks.dress([part(name, material, **more)])[0]


class Colours(unittest.TestCase):
    def test_a_colour_in_the_name_wins_over_the_plan(self):
        self.assertEqual(dressed("Red lamp", colour="blue")["tint"], list(looks.COLOURS["red"]))
        self.assertEqual(dressed("Amber lens")["tint"], list(looks.COLOURS["orange"]))

    def test_road_lights_have_their_fixed_colours(self):
        self.assertEqual(dressed("Tail lights")["tint"], list(looks.COLOURS["red"]))
        self.assertEqual(dressed("Turn signal")["tint"], list(looks.COLOURS["orange"]))

    def test_a_source_that_names_the_part_gives_its_colour(self):
        self.assertEqual(dressed("Cylinder", "painted-metal", evidence=[{"quote": "The cylinder is usually painted red."}])["tint"], list(looks.COLOURS["red"]))
        self.assertNotIn("tint", dressed("Cylinder", "painted-metal", evidence=[{"quote": "A red label is glued to the bottom."}]))

    def test_bare_materials_keep_their_own_colour(self):
        self.assertNotIn("tint", dressed("Crankshaft", "steel", colour="grey"))
        self.assertNotIn("tint", dressed("Handle", "wood", colour="blue"))
        self.assertEqual(dressed("Door", "steel", colour="white")["tint"], list(looks.COLOURS["white"]))

    def test_doing_it_again_changes_nothing(self):
        once = dressed("Red lamp")
        self.assertEqual(looks.dress([dict(once)])[0], once)

    def test_a_plan_keeps_only_known_colours(self):
        item = {"system": "", "role": "", "shape": "box", "axis": "y", "w": 1, "h": 1, "d": 1, "material": "plastic", "place": "above", "target": "", "count": 1, "pattern": "single", "detail": 0}
        plan = planner.clean_plan({"unit": "m", "parts": [{**item, "name": "Handle", "colour": "red"}, {**item, "name": "Lever", "w": 2, "colour": "<b>"}, {**item, "name": "Knob", "w": 3}]}, "Thing")
        self.assertEqual([entry["colour"] for entry in plan], ["red", "natural", "natural"])


class Light(unittest.TestCase):
    def test_lamps_screens_and_fire_glow(self):
        for name, material in (("Headlight", "glass"), ("LED", "plastic"), ("Filament", "steel"), ("Display", "glass"), ("Heating element", "steel"), ("Flame", "organic")):
            self.assertIn("glow", dressed(name, material), name)

    def test_things_that_only_carry_a_lamp_stay_dark(self):
        for name, material in (("Lamp holder", "plastic"), ("Light switch", "plastic"), ("Lamp shade", "fabric"), ("Lamp post", "steel"), ("Windscreen", "glass"), ("Lens", "glass"), ("Screen door", "glass"), ("Body", "plastic")):
            self.assertNotIn("glow", dressed(name, material), name)

    def test_a_car_body_gets_windows_and_lights_once(self):
        body = {**part("Body", "painted-metal"), "shape": "carbody", "size": [1800, 1150, 4400], "axis": "z", "positions": [[0, 900, 0]], "detail": 0, "cuts": [], "target": "", "count": 1, "sourced_dimensions": []}
        made = machine_kit.detailed([body])
        self.assertEqual([entry["name"] for entry in made], ["Body", "Windows", "Headlights", "Tail lights"])
        self.assertTrue(all(z > 0 for _, _, z in made[2]["positions"]) and all(z < 0 for _, _, z in made[3]["positions"]))
        lamp = {**body, "name": "Head lamp", "shape": "box", "material": "glass"}
        self.assertNotIn("Headlights", [entry["name"] for entry in machine_kit.detailed([body, lamp])])


class Stone(unittest.TestCase):
    def test_the_quarry_tells_the_colour(self):
        self.assertEqual(temple_kit.stone_of("It was built with sandstone from Baansi in Rajasthan."), "pink")
        self.assertEqual(temple_kit.stone_of("The hall is lined with marble from Makrana."), "white")
        self.assertEqual(temple_kit.stone_of("It is made of sandstone."), "")
        self.assertEqual(temple_kit.stone_of("The temple is near Jaisalmer."), "")

    def test_a_photo_is_used_only_for_a_clear_answer(self):
        self.assertEqual(temple_kit.seen_stone("m", "x", lambda *_: {"stone": "red"}), "red")
        self.assertEqual(temple_kit.seen_stone("m", "x", lambda *_: {"stone": "unclear"}), "")

        def silent(*_):
            raise OSError("busy")
        self.assertEqual(temple_kit.seen_stone("m", "x", silent), "")


SCRIPT = """
import json, struct, sys
sys.path.insert(0, sys.argv[1])
from pathlib import Path
import io, numpy as np, trimesh
from PIL import Image
import cad_builder as cad, model_builder as model, temple_builder as temple
none, out = Path("none"), {}
def look(**part): return cad.material_for({"material": "painted-metal", **part}, none, {})[0]
paint = look(tint=[178, 28, 30])
out["paint"] = [int(v) for v in paint.baseColorFactor]
box = trimesh.creation.box(); box.visual = trimesh.visual.TextureVisuals(uv=box.vertices[:, :2], material=paint)
glb = cad.lacquered(trimesh.Scene(box).export(file_type="glb"))
size = struct.unpack_from("<I", glb, 12)[0]
out["coat"] = "KHR_materials_clearcoat" in json.loads(glb[20:20 + size])["materials"][0]["extensions"] and struct.unpack_from("<I", glb, 8)[0] == len(glb) and trimesh.load(io.BytesIO(glb), file_type="glb") is not None
out["clear"] = int(look(material="glass").baseColorFactor[3])
out["lamp"] = [float(v) for v in look(material="glass", tint=[178, 28, 30], glow=[178, 28, 30]).emissiveFactor]
for kind in ("carved", "tower"):
    height = temple.ornament(kind, 256)
    out[kind] = [float(height.min()), float(height.max()), float(height.std())]
stone = np.asarray(temple.weathered((224, 198, 184), none)[0].baseColorTexture, float)
out["stone"] = stone.reshape(-1, 3).mean(axis=0).tolist()
data = io.BytesIO(); pixels = np.zeros((8, 8, 4), np.uint8); pixels[:, :4] = (255, 200, 90, 230); pixels[:, 4:] = (40, 40, 40, 40); Image.fromarray(pixels).save(data, "PNG")
blob = bytearray(data.getvalue())
scene = {"bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(blob)}], "images": [{"bufferView": 0}], "textures": [{"source": 0}], "extensionsUsed": ["KHR_materials_pbrSpecularGlossiness"],
  "materials": [{"name": "x", "extensions": {"KHR_materials_pbrSpecularGlossiness": {"diffuseFactor": [.1, .1, .1, 1], "specularGlossinessTexture": {"index": 0}}}},
    {"name": "Chrome", "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": .5}}, {"name": "HeadLight", "pbrMetallicRoughness": {"baseColorFactor": [1, .5, .5, 1]}},
    {"name": "Headlight_Housing"}, {"name": "Window_Glass", "pbrMetallicRoughness": {"baseColorFactor": [.1, .1, .1, 1]}}, {"name": "Body"}]}
model.modern_materials(scene, blob)
rough = np.asarray(model.picture(scene, blob, scene["materials"][0]["pbrMetallicRoughness"]["metallicRoughnessTexture"]))
out["old"] = [int(rough[4, 1, 2]), int(rough[4, 1, 1]), int(rough[4, 6, 2]), int(rough[4, 6, 1])]
out["new"] = scene["materials"][1:]
print("RESULT" + json.dumps(out))
"""


@unittest.skipUnless(jobs.CAD_PYTHON.is_file(), "the separate-part builder is not installed")
class Surfaces(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tools = Path(jobs.__file__).resolve().parents[2] / "tools"
        with tempfile.TemporaryDirectory() as folder:
            done = subprocess.run([str(jobs.CAD_PYTHON), "-c", SCRIPT, str(tools)], capture_output=True, text=True, cwd=folder, timeout=170)
        lines = [line for line in done.stdout.splitlines() if line.startswith("RESULT")]
        if not lines:
            raise AssertionError(done.stderr[-2000:])
        cls.found = json.loads(lines[0][6:])

    def test_paint_has_the_colour_it_shows_and_a_clear_coat(self):
        for found, shown in zip(self.found["paint"], (178, 28, 30, 255)):
            self.assertAlmostEqual(255 * (found / 255) ** (1 / 2.2) if shown < 255 else found, shown, delta=6)
        self.assertTrue(self.found["coat"])

    def test_glass_is_clear_and_a_red_lamp_gives_red_light(self):
        self.assertLess(self.found["clear"], 90)
        red, green, blue = self.found["lamp"]
        self.assertGreater(red, 10 * max(green, blue))

    def test_carving_stands_out_and_stone_keeps_its_colour(self):
        for kind in ("carved", "tower"):
            low, high, spread = self.found[kind]
            self.assertTrue(low >= 0 and high <= 1 and spread > 0.1, kind)
        for found, wanted in zip(self.found["stone"], (224, 198, 184)):
            self.assertAlmostEqual(found, wanted, delta=8)

    def test_an_old_shiny_file_keeps_its_metal(self):
        metal, metal_rough, dull, dull_rough = self.found["old"]
        self.assertGreater(metal, 240)
        self.assertLess(metal_rough, 40)
        self.assertLess(dull, 10)
        self.assertGreater(dull_rough, 200)

    def test_plain_surfaces_follow_their_name(self):
        chrome, lamp, housing, glass, body = self.found["new"]
        self.assertEqual(chrome["pbrMetallicRoughness"]["metallicFactor"], 1.0)
        self.assertEqual(lamp["emissiveFactor"], [1.0, 0.5, 0.5])
        self.assertNotIn("emissiveFactor", housing)
        self.assertEqual(glass["alphaMode"], "BLEND")
        self.assertEqual(body, {"name": "Body", "pbrMetallicRoughness": {}})


if __name__ == "__main__":
    unittest.main()
