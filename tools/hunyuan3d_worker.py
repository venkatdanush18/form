#!/usr/bin/env python3
"""Small local HTTP worker around Tencent's official Hunyuan3D shape pipeline."""

from __future__ import annotations

import argparse
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO

STATE = "loading"
ERROR = ""
PROGRESS = 0
PIPELINE = None
READY = threading.Event()
GENERATION_LOCK = threading.Lock()
MAX_IMAGE_BYTES = 9 * 1024 * 1024


def load_selected_checkpoint(model_path: str, subfolder: str, use_safetensors: bool, variant: str | None):
    """Fetch only the selected checkpoint; upstream currently downloads both formats."""
    base_dir = os.path.expanduser(os.getenv("HY3DGEN_MODELS", "~/.cache/hy3dgen"))
    local_dir = os.path.join(base_dir, model_path, subfolder)
    extension = "safetensors" if use_safetensors else "ckpt"
    variant_suffix = f".{variant}" if variant else ""
    filename = f"model{variant_suffix}.{extension}"
    config_path = os.path.join(local_dir, "config.yaml")
    checkpoint_path = os.path.join(local_dir, filename)
    if os.path.isfile(config_path) and os.path.isfile(checkpoint_path):
        return config_path, checkpoint_path

    from huggingface_hub import snapshot_download

    snapshot = snapshot_download(
        repo_id=model_path,
        allow_patterns=[f"{subfolder}/config.yaml", f"{subfolder}/{filename}"],
    )
    downloaded_dir = os.path.join(snapshot, subfolder)
    return os.path.join(downloaded_dir, "config.yaml"), os.path.join(downloaded_dir, filename)


def load_pipeline() -> None:
    global STATE, ERROR, PIPELINE
    try:
        import torch
        from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline
        from hy3dgen.shapegen import pipelines as hunyuan_pipelines

        hunyuan_pipelines.smart_load_model = load_selected_checkpoint

        device = os.getenv("HUNYUAN3D_DEVICE", "mps")
        if device == "mps" and not torch.backends.mps.is_available():
            raise RuntimeError("PyTorch cannot access Apple MPS. Re-run tools/setup_hunyuan3d.sh in this environment.")
        if device.startswith("cuda") and not torch.cuda.is_available():
            raise RuntimeError("CUDA was selected but is unavailable. Set HUNYUAN3D_DEVICE=mps on Apple Silicon.")

        model_id = os.getenv("HUNYUAN3D_MODEL", "tencent/Hunyuan3D-2mini")
        subfolder = os.getenv("HUNYUAN3D_SUBFOLDER", "hunyuan3d-dit-v2-mini-turbo")
        dtype = torch.float32 if device == "cpu" else torch.float16
        PIPELINE = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
            model_id,
            subfolder=subfolder,
            device=device,
            dtype=dtype,
            use_safetensors=True,
        )
        STATE = "ready"
        PROGRESS = 100
    except Exception as error:  # surfaced to FORM through /health
        ERROR = f"{type(error).__name__}: {error}"[:700]
        STATE = "error"
    finally:
        READY.set()


class Handler(BaseHTTPRequestHandler):
    server_version = "FORM-HunyuanWorker/1.0"

    def log_message(self, _format: str, *_args: object) -> None:
        return

    def _json(self, status: int, body: dict[str, object]) -> None:
        payload = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:
        if self.path != "/health":
            self._json(404, {"state": STATE, "ready": STATE in {"ready", "generating"}, "progress": PROGRESS})
            return
        self._json(200, {"state": STATE, "ready": STATE in {"ready", "generating"}, "progress": PROGRESS, "error": ERROR})

    def do_POST(self) -> None:
        global STATE, PROGRESS
        if self.path != "/generate":
            self._json(404, {"detail": "Unknown Hunyuan3D worker route."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._json(400, {"detail": "Invalid image size."})
            return
        if length <= 0 or length > MAX_IMAGE_BYTES:
            self._json(413, {"detail": "The reference image must be between 1 byte and 9 MB."})
            return
        if not READY.wait(timeout=1500):
            self._json(504, {"detail": "Hunyuan3D model loading timed out."})
            return
        if STATE != "ready" or PIPELINE is None:
            self._json(503, {"detail": ERROR or "Hunyuan3D is not ready."})
            return

        try:
            from PIL import Image

            raw_image = self.rfile.read(length)
            image = Image.open(BytesIO(raw_image)).convert("RGBA")
            STATE = "generating"
            PROGRESS = 3

            def report_step(step: int, *_args: object) -> None:
                global PROGRESS
                PROGRESS = max(PROGRESS, min(88, 8 + int((step + 1) * 16)))

            with GENERATION_LOCK:
                result = PIPELINE(
                    image=image,
                    num_inference_steps=5,
                    # The upstream API defaults to 128; it keeps MPS surface extraction responsive.
                    octree_resolution=128,
                    num_chunks=8000,
                    mc_algo="mc",
                    output_type="trimesh",
                    enable_pbar=False,
                    callback=report_step,
                    callback_steps=1,
                )
            PROGRESS = 94
            mesh = next((item for item in result if item is not None), None)
            if mesh is None or not len(mesh.vertices) or not len(mesh.faces):
                raise RuntimeError("Hunyuan3D returned an empty mesh. Try a clear, centered object image.")
            output = mesh.export(file_type="glb")
            if not isinstance(output, bytes) or not output.startswith(b"glTF"):
                raise RuntimeError("Hunyuan3D produced an invalid GLB export.")
            STATE = "ready"
            PROGRESS = 100
            self.send_response(200)
            self.send_header("Content-Type", "model/gltf-binary")
            self.send_header("Content-Length", str(len(output)))
            self.end_headers()
            self.wfile.write(output)
        except Exception as error:
            STATE = "ready" if PIPELINE is not None else "error"
            PROGRESS = 100 if PIPELINE is not None else PROGRESS
            self._json(502, {"detail": f"Hunyuan3D generation failed: {type(error).__name__}: {error}"[:900]})


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8188)
    args = parser.parse_args()
    threading.Thread(target=load_pipeline, name="hunyuan-loader", daemon=True).start()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
