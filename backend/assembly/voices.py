"""Reads text aloud with Kokoro, on this computer and without an account.

The model is loaded for the first sentence and dropped again when nobody has listened for a while,
because it holds a few hundred megabytes of memory.
"""
from __future__ import annotations

import hashlib
import io
import re
import threading
import wave
from collections import OrderedDict
from pathlib import Path

FOLDER = Path(__file__).resolve().parents[2] / ".third_party" / "voices"
MODEL, STYLES = FOLDER / "kokoro-v1.0.fp16.onnx", FOLDER / "voices-v1.0.bin"
VOICES = {
    "heart": {"name": "Heart", "about": "American woman", "style": "af_heart", "language": "en-us"},
    "michael": {"name": "Michael", "about": "American man", "style": "am_michael", "language": "en-us"},
    "george": {"name": "George", "about": "British man", "style": "bm_george", "language": "en-gb"},
}
DEFAULT = "heart"
SPEED = 0.94
IDLE_SECONDS = 180
KEEP = 64

_lock = threading.Lock()
_model = None
_timer: threading.Timer | None = None
_cache: OrderedDict[str, bytes] = OrderedDict()


def ready() -> bool:
    return MODEL.exists() and STYLES.exists()


def listing() -> dict:
    return {"ready": ready(), "voices": [{"id": key, "name": voice["name"], "about": voice["about"]} for key, voice in VOICES.items()]}


def spoken(text: str) -> str:
    """Text as it should be said: no web addresses, brackets or markup."""
    text = re.sub(r"https?://\S+|\[\d+\]", " ", text)
    text = re.sub(r"\s*\(([^()]*)\)", r", \1,", text)
    text = re.sub(r"[*_`#<>|{}\[\]\\]+", " ", text)
    text = re.sub(r"\s*[–—]\s*", ", ", text)
    text = re.sub(r"[,\s]+([,.!?;:])", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def _drop() -> None:
    global _model
    with _lock:
        _model = None


def _load():
    global _model
    if _model is None:
        import onnxruntime
        from kokoro_onnx import Kokoro

        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 4  # leaves the other cores free, so the model keeps moving smoothly
        session = onnxruntime.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])
        _model = Kokoro.from_session(session, str(STYLES))
    return _model


def speak(text: str, voice: str = DEFAULT) -> bytes:
    """The text as a WAV file."""
    global _timer
    if voice not in VOICES:
        voice = DEFAULT
    words = spoken(text)
    if not re.search(r"\w", words):
        raise ValueError("There is nothing to read aloud.")
    key = hashlib.sha256(f"{voice}\n{words}".encode()).hexdigest()
    with _lock:  # one sentence at a time
        if key in _cache:
            _cache.move_to_end(key)
            return _cache[key]
        if _timer:
            _timer.cancel()
        try:
            chosen = VOICES[voice]
            samples, rate = _load().create(words, voice=chosen["style"], speed=SPEED, lang=chosen["language"])
        finally:
            _timer = threading.Timer(IDLE_SECONDS, _drop)
            _timer.daemon = True
            _timer.start()
        file = io.BytesIO()
        with wave.open(file, "wb") as sound:
            sound.setnchannels(1)
            sound.setsampwidth(2)
            sound.setframerate(rate)
            sound.writeframes((samples.clip(-1, 1) * 32767).astype("<i2").tobytes())
        _cache[key] = file.getvalue()
        while len(_cache) > KEEP:
            _cache.popitem(last=False)
        return _cache[key]
