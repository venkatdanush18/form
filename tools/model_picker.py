#!/usr/bin/env python3
"""Score preview pictures with CLIP (MIT licence): is this the object, and does it look real?

CLIP runs on the CPU in about a second, so choosing a model does not wait for the larger local model.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime
from PIL import Image
from tokenizers import Tokenizer


class Clip:
    def __init__(self, folder: Path):
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 4
        self.vision = onnxruntime.InferenceSession(str(folder / "vision_model_quantized.onnx"), options, providers=["CPUExecutionProvider"])
        self.text = onnxruntime.InferenceSession(str(folder / "text_model_quantized.onnx"), options, providers=["CPUExecutionProvider"])
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))

    def words(self, lines: list[str]) -> np.ndarray:
        rows = [self.tokenizer.encode(line).ids[:77] for line in lines]
        ids = np.full((len(rows), max(map(len, rows))), 49407, np.int64)
        for row, values in zip(ids, rows):
            row[:len(values)] = values
        feed = {"input_ids": ids}
        if any(item.name == "attention_mask" for item in self.text.get_inputs()):
            feed["attention_mask"] = np.array([[1] * len(values) + [0] * (ids.shape[1] - len(values)) for values in rows], np.int64)
        result = self.text.run(["text_embeds"], feed)[0]
        return result / np.linalg.norm(result, axis=1, keepdims=True)

    def pictures(self, images: list[Image.Image]) -> np.ndarray:
        batch = []
        for image in images:
            image = image.convert("RGB")
            side = max(image.size)
            square = Image.new("RGB", (side, side), image.getpixel((2, 2)))
            square.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
            pixels = np.asarray(square.resize((224, 224), Image.BICUBIC), np.float32) / 255
            batch.append(((pixels - [0.48145466, 0.4578275, 0.40821073]) / [0.26862954, 0.26130258, 0.27577711]).transpose(2, 0, 1))
        result = self.vision.run(["image_embeds"], {"pixel_values": np.array(batch, np.float32)})[0]
        return result / np.linalg.norm(result, axis=1, keepdims=True)


REAL = ["a photo of a real {}", "a photorealistic highly detailed render of a {}", "a studio product photo of a {}"]
UNREAL = ["a low poly {} for a mobile game", "a cartoon {}", "a plain grey untextured 3D model of a {}", "a toy {}", "a futuristic science fiction {}", "a broken, incomplete {}"]
OTHER = ["a photo of a person", "a room with furniture", "a street with buildings", "a collection of many different objects", "a weapon", "an animal", "a logo with text", "a machine part", "a helmet", "a landscape", "a vehicle", "a household object", "a cartoon character"]


def main() -> int:
    request = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    clip = Clip(Path(sys.argv[2]))
    name = request["name"]
    pictures = clip.pictures([Image.open(path) for path in request["images"]])
    good, bad = clip.words([line.format(name) for line in REAL]), clip.words([line.format(name) for line in UNREAL])
    named, other = clip.words([f"a {name}", f"a photo of a {name}", f"a 3D model of a {name}"]), clip.words(OTHER)
    # How well each picture fits what was really typed, when the search went by another name.
    typed = clip.words([line for text in request.get("typed") or [name] for line in (f"a {text}", f"a photo of a {text}")])
    # A photo of the real thing tells two buildings, or a shark and a cartoon shark, apart better than any word.
    photo = clip.pictures([Image.open(request["photo"])])[0] if request.get("photo") else None
    print(json.dumps([
        {"alike": float(picture @ photo) * 100 if photo is not None else None, "typed": float((picture @ typed.T).max() - np.sort(picture @ other.T)[-1]) * 100, "realism": float((picture @ good.T).max() - (picture @ bad.T).max()) * 100, "match": float((picture @ named.T).max() - np.sort(picture @ other.T)[-1]) * 100}
        for picture in pictures
    ]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
