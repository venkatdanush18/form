#!/usr/bin/env bash
# Install the open-source tools behind "Build realistic model" and "Parts diagram with internals":
#   Objaverse 1.0 (ODC-By list)     search list of openly licensed 3D models, about 345 MB
#   CLIP ViT-B/16 (MIT, OpenAI)     checks which preview looks most like the real object, about 150 MB
#   build123d (Apache-2.0)          real-dimension CAD solids, STEP and GLB
#   BodyParts3D 4.0 (CC BY 4.0)     segmented human anatomy, via ashemag/human-atlas (MIT code)
#   ambientCG (CC0)                 PBR surface textures
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
THIRD_PARTY="$PROJECT_ROOT/.third_party"
CAD_ENV="$THIRD_PARTY/cad/.venv"
ATLAS_COMMIT="1c38bf35c254a891200d3cedecfd57abebe83d8d"
mkdir -p "$THIRD_PARTY/cad"

PYTHON="${FORM_PYTHON:-python3.11}"
command -v "$PYTHON" >/dev/null 2>&1 || { echo "Python 3.11 is required (brew install python@3.11)." >&2; exit 1; }
[[ -x "$CAD_ENV/bin/python" ]] || "$PYTHON" -m venv "$CAD_ENV"
if ! "$CAD_ENV/bin/python" -c "import build123d, trimesh, PIL, numpy, scipy" >/dev/null 2>&1; then
  if command -v uv >/dev/null 2>&1; then
    uv pip install -p "$CAD_ENV/bin/python" 'build123d==0.14.0' 'trimesh==5.2.6' pillow numpy scipy
  else
    "$CAD_ENV/bin/python" -m ensurepip --upgrade >/dev/null
    "$CAD_ENV/bin/python" -m pip install 'build123d==0.14.0' 'trimesh==5.2.6' pillow numpy scipy
  fi
fi

if [[ ! -f "$THIRD_PARTY/human-atlas/public/models/atlas.json" ]]; then
  git init -q "$THIRD_PARTY/human-atlas"
  git -C "$THIRD_PARTY/human-atlas" fetch -q --depth 1 https://github.com/ashemag/human-atlas.git "$ATLAS_COMMIT"
  git -C "$THIRD_PARTY/human-atlas" checkout -q FETCH_HEAD
fi

"$CAD_ENV/bin/python" "$PROJECT_ROOT/tools/fetch_textures.py" "$THIRD_PARTY/textures"
if ! "$CAD_ENV/bin/python" -c "import onnxruntime, tokenizers; assert tokenizers.__version__.startswith('0.')" >/dev/null 2>&1; then
  if command -v uv >/dev/null 2>&1; then
    uv pip install -p "$CAD_ENV/bin/python" 'onnxruntime==1.32.0' 'tokenizers<1'
  else
    "$CAD_ENV/bin/python" -m ensurepip --upgrade >/dev/null
    "$CAD_ENV/bin/python" -m pip install 'onnxruntime==1.32.0' 'tokenizers<1'
  fi
fi

# CLIP files are pinned to one revision and checked before use.
CLIP_URL="https://huggingface.co/Xenova/clip-vit-base-patch16/resolve/342fdf2f67aded64d138ff074745fb4a5d2bba5f"
mkdir -p "$THIRD_PARTY/clip"
while read -r SUM FILE; do
  TARGET="$THIRD_PARTY/clip/$(basename "$FILE")"
  if [[ ! -f "$TARGET" ]]; then
    curl -fL --retry 3 -o "$TARGET.part" "$CLIP_URL/$FILE"
    echo "$SUM  $TARGET.part" | shasum -a 256 -c - >/dev/null || { rm -f "$TARGET.part"; echo "$FILE did not match its checksum." >&2; exit 1; }
    mv "$TARGET.part" "$TARGET"
  fi
done <<'FILES'
44eece4fe5fe4e0359a88268a327adf758633a1aade3917690b952bef1501f96 onnx/vision_model_quantized.onnx
9106b51e6c663a56b99182ec617c2b3d53577b037e7e24a7717eb78048a0c97a onnx/text_model_quantized.onnx
72ed5c96db5729294468543e4bc75fce14ca63f58e37300290189ba1c1e52b85 tokenizer.json
FILES

if [[ ! -f "$THIRD_PARTY/objaverse/index.sqlite" ]]; then
  echo "Building the 3D model search list. This takes a few minutes."
  mkdir -p "$THIRD_PARTY/objaverse"
  "$CAD_ENV/bin/python" "$PROJECT_ROOT/tools/build_model_index.py" "$THIRD_PARTY/objaverse/index.sqlite"
fi
echo "Separate-part builder is ready. Restart FORM with npm run dev."
