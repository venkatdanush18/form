"""Who answers FORM's questions about words. FORM works with any of them, and also with none.

The first one is the local model in Ollama. A person who runs their own model server (llama.cpp, vLLM, LM Studio or a graphics
computer of their own) can name it with FORM_THINKER_URL and FORM_THINKER_MODEL: any server with the usual /v1/chat/completions.
Nothing is sent anywhere unless that address is set. No keys and no accounts are used.
"""

from __future__ import annotations

import json
import os
import time
import urllib.request
from typing import Callable

from . import gentle

SECONDS = 60
_resting: dict[str, float] = {}  # one that failed gets a break, so a missing model costs its wait only once


def _ollama(system: str, question: str, schema: dict, length: int, stopped: Callable[[], bool]) -> str:
    model = os.environ.get("OLLAMA_PLANNER_MODEL", "qwen3-vl:4b-instruct")
    payload = {"model": model, "think": False, "format": schema, "options": {"temperature": 0.1, "num_predict": length, "num_ctx": 8192}, "messages": [{"role": "system", "content": system}, {"role": "user", "content": question}]}
    return gentle.reply(payload, SECONDS, stopped)


def _own_server(system: str, question: str, schema: dict, length: int, stopped: Callable[[], bool]) -> str:
    body = {"model": os.environ.get("FORM_THINKER_MODEL", "default"), "temperature": 0.1, "max_tokens": length, "messages": [{"role": "system", "content": system}, {"role": "user", "content": question}],
            "response_format": {"type": "json_schema", "json_schema": {"name": "answer", "schema": schema, "strict": True}}}
    request = urllib.request.Request(os.environ["FORM_THINKER_URL"].rstrip("/") + "/v1/chat/completions", json.dumps(body).encode(), {"content-type": "application/json"})
    with urllib.request.urlopen(request, timeout=SECONDS) as response:
        return json.load(response)["choices"][0]["message"]["content"]


def available() -> list[tuple[str, Callable]]:
    own = os.environ.get("FORM_THINKER_URL", "")
    return [*([("own server", _own_server)] if own.startswith(("http://", "https://")) else []), ("local model", _ollama)]


def choose(system: str, question: str, schema: dict, length: int, stopped: Callable[[], bool] = lambda: False) -> dict | None:
    """One answer in the asked form, or None when nobody could answer. A broken answer gets one more try."""
    for name, ask in available():
        if _resting.get(name, 0) > time.monotonic():
            continue
        for _ in range(2):
            if stopped():
                return None
            try:
                answer = json.loads(ask(system, question, schema, length, stopped) or "null")
            except ValueError:
                continue
            except Exception:  # not installed, not running or too slow
                _resting[name] = time.monotonic() + 60
                break
            if isinstance(answer, dict):
                return answer
    return None
