"""Keeps the computer usable while FORM works.

The local model and the model builders are the heavy jobs. Only one question goes to the local model at a
time, a stopped build also stops the model, and the model leaves memory soon after its last question.
Builders run behind the person's own programs, on fewer cores.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
from typing import Callable, Iterator

OLLAMA = "http://127.0.0.1:11434"
KEEP = "60s"  # the model takes about 7 GB, so it only stays while questions follow each other
THREADS = str(max(2, min(4, (os.cpu_count() or 4) // 3)))
_turn = threading.Lock()
_here = threading.local()
_used: set[str] = set()
TASKPOLICY = "/usr/sbin/taskpolicy"


def stop_when(stopped: Callable[[], bool] | None) -> None:
    """Everything this thread asks the local model ends as soon as `stopped` says so."""
    _here.stopped = stopped


def _ended() -> bool:
    return bool(getattr(_here, "stopped", None) and _here.stopped())


def chat(payload: dict, silence: float = 150, stopped: Callable[[], bool] = lambda: False) -> Iterator[dict]:
    """The reply of the local model, piece by piece. Closing or stopping it stops the model as well."""
    ended = lambda: stopped() or _ended()
    while not _turn.acquire(timeout=0.5):
        if ended():
            return
    try:
        if ended():
            return
        _used.add(payload["model"])
        request = urllib.request.Request(f"{OLLAMA}/api/chat", json.dumps({**payload, "stream": True, "keep_alive": KEEP}).encode(), {"content-type": "application/json"})
        with urllib.request.urlopen(request, timeout=silence) as response:
            for line in response:
                if ended():
                    return
                if line.strip():
                    event = json.loads(line)
                    if event.get("error"):
                        raise RuntimeError(str(event["error"])[:200])
                    yield event
    finally:
        _turn.release()


def said(event: dict) -> str:
    """The text of one piece. qwen3-vl writes answers in a fixed form in its thinking field."""
    message = event.get("message", {})
    return message.get("content") or message.get("thinking") or ""


def reply(payload: dict, seconds: float = 170, stopped: Callable[[], bool] = lambda: False) -> str:
    """The whole reply. It gives up after `seconds`, counted from the moment the model starts on it."""
    text, began, pieces = "", 0.0, chat(payload, seconds, stopped)
    for event in pieces:
        began = began or time.monotonic()
        text += said(event)
        if time.monotonic() - began > seconds:
            pieces.close()
            break
    return text


def free() -> None:
    """Take the models that FORM used out of memory now."""
    for model in list(_used):
        try:
            request = urllib.request.Request(f"{OLLAMA}/api/generate", json.dumps({"model": model, "keep_alive": 0}).encode(), {"content-type": "application/json"})
            urllib.request.urlopen(request, timeout=3).close()
        except OSError:
            pass
    _used.clear()


def background(command: list[str], env: dict | None = None) -> tuple[list[str], dict]:
    """The command and options that start a builder behind the programs a person is using."""
    options: dict = {"env": {**os.environ, "OMP_NUM_THREADS": THREADS, "VECLIB_MAXIMUM_THREADS": THREADS, "OPENBLAS_NUM_THREADS": THREADS, **(env or {})}}
    if sys.platform == "darwin" and os.path.exists(TASKPOLICY):
        command = [TASKPOLICY, "-c", "utility", *command]
    elif sys.platform == "win32":
        options["creationflags"] = subprocess.BELOW_NORMAL_PRIORITY_CLASS
    else:
        command = ["nice", "-n", "10", *command]
    return command, options
