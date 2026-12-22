#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HUNYUAN_ROOT="$PROJECT_ROOT/.third_party/Hunyuan3D-2"
HUNYUAN_ENV="$HUNYUAN_ROOT/.venv"

if ! command -v python3.11 >/dev/null 2>&1; then
  echo "Python 3.11 is required for Hunyuan3D. Install it, then run this setup again." >&2
  exit 1
fi

if [[ ! -f "$HUNYUAN_ROOT/hy3dgen/shapegen/pipelines.py" ]]; then
  mkdir -p "$(dirname "$HUNYUAN_ROOT")"
  git clone --depth 1 https://github.com/Tencent-Hunyuan/Hunyuan3D-2.git "$HUNYUAN_ROOT"
fi

if [[ ! -x "$HUNYUAN_ENV/bin/python" ]]; then
  python3.11 -m venv "$HUNYUAN_ENV"
fi

"$HUNYUAN_ENV/bin/python" -m pip install --upgrade pip setuptools wheel
"$HUNYUAN_ENV/bin/python" -m pip install 'torch==2.6.0' 'torchvision==0.21.0'
"$HUNYUAN_ENV/bin/python" -m pip install \
  accelerate diffusers einops huggingface_hub ninja 'numpy<2' omegaconf \
  'opencv-python-headless>=4.10,<5' pillow pymeshlab pygltflib pybind11 \
  pyyaml safetensors scikit-image tqdm 'transformers>=4.48,<5' trimesh xatlas
"$HUNYUAN_ENV/bin/python" -m pip install --no-deps -e "$HUNYUAN_ROOT"

ENV_FILE="$PROJECT_ROOT/.env"
touch "$ENV_FILE"
if ! grep -q '^HUNYUAN3D_REPO=' "$ENV_FILE"; then echo 'HUNYUAN3D_REPO=.third_party/Hunyuan3D-2' >> "$ENV_FILE"; fi
if ! grep -q '^HUNYUAN3D_PYTHON=' "$ENV_FILE"; then echo 'HUNYUAN3D_PYTHON=.third_party/Hunyuan3D-2/.venv/bin/python' >> "$ENV_FILE"; fi
if ! grep -q '^HUNYUAN3D_MODEL=' "$ENV_FILE"; then echo 'HUNYUAN3D_MODEL=tencent/Hunyuan3D-2mini' >> "$ENV_FILE"; fi
if ! grep -q '^HUNYUAN3D_SUBFOLDER=' "$ENV_FILE"; then echo 'HUNYUAN3D_SUBFOLDER=hunyuan3d-dit-v2-mini-turbo' >> "$ENV_FILE"; fi
if ! grep -q '^HUNYUAN3D_DEVICE=' "$ENV_FILE"; then echo 'HUNYUAN3D_DEVICE=mps' >> "$ENV_FILE"; fi
if ! grep -q '^HUNYUAN3D_PORT=' "$ENV_FILE"; then echo 'HUNYUAN3D_PORT=8188' >> "$ENV_FILE"; fi

echo
echo "Hunyuan3D shape-only dependencies are installed. Restart FORM with npm run dev."
echo "The public Hunyuan3D-2 Mini weights download on the first generation."
echo "The generated object is one mesh; Hunyuan3D does not create verified internals or separate parts."
echo "Review Tencent's license in the Hunyuan3D repository before using the model. It does not cover the EU, UK, or South Korea." 
