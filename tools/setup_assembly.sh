#!/usr/bin/env bash
# Install the open-source tools behind "Build separate parts":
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
echo "Separate-part builder is ready. Restart FORM with npm run dev."
