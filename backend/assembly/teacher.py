"""Write a lesson for any object with the local model, and check it against what was read.

The model may only talk about parts that are in the 3D model. Every step is compared with the
articles FORM read. A step without a matching sentence is kept, but marked as unchecked, so the
app can say so to a student.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import re
import threading
import time
import urllib.request
from pathlib import Path

from . import gentle, kinds, research

ROOT = Path(__file__).resolve().parents[2]
STORE = ROOT / ".cache" / "lessons"
REVISION = "lesson-v5"
MAX_PARTS = 18
LEVELS = ("simple", "school", "expert")
SYSTEM = (
    "You are a careful science and engineering teacher. You explain how an object works to students, in clear English. "
    "Use only facts that are in the notes or that are basic, well-established science. Never invent numbers, names or history. "
    "If you are not sure of something, leave it out."
)
_jobs: dict[str, dict] = {}
_lock = threading.Lock()
_one_at_a_time = threading.Lock()  # one local model run at a time keeps the computer usable


ENOUGH = 4  # certain part names a lesson can be built on


def _same(name: str) -> str:
    """ "Front wheels" and "Front Wheel 2" are one kind of part, and so are "Left lens" and "Right lens"."""
    words = re.sub(r"[^a-z ]+", " ", name.casefold()).split()
    return " ".join(research.stem(word) for word in words if word not in {"left", "right"}) or name.casefold()


def _kinds_of(parts: list[dict], text: str) -> tuple[list[dict], dict[str, list[str]]]:
    """One entry for each kind of part, those the articles talk about first, and the real names behind each kind."""
    groups: dict[str, list[dict]] = {}
    for part in parts:
        groups.setdefault(_same(part["name"]), []).append(part)
    said = " " + " ".join(research.stem(word) for word in re.sub(r"[^a-z ]+", " ", text.casefold()).split()) + " "
    order = sorted(groups, key=lambda kind: (-min(said.count(f" {kind} "), 6), list(groups).index(kind)))
    shown, names = [], {}
    for kind in order[:MAX_PARTS]:
        first = groups[kind][0]
        label = re.sub(r"\s+", " ", re.sub(r"\b(?:left|right)\b|\s\d+$", " ", first["name"], flags=re.I)).strip() or first["name"]
        shown.append({**first, "name": label[:1].upper() + label[1:]})
        names[shown[-1]["name"]] = [part["name"] for part in groups[kind]][:6]
    return shown, names


def _told(part: str, text: str) -> bool:
    """Whether a step really talks about a part. A part the text never mentions is not lit up."""
    words = [research.stem(word) for word in re.findall(r"[a-z]{3,}", part.casefold())]
    said = {research.stem(word) for word in re.findall(r"[a-z]{3,}", text.casefold())}
    return any(word in said for word in words)


def _schema(names: list[str], complete: bool = True) -> dict:
    text = {"type": "string"}
    # An artist's model often lacks the parts that matter. Made to choose only from its names, the local model says that a
    # car's alloys hold up its engine. So the lesson is about the real object, and the app points at the parts it is sure of.
    one = {"type": "string", "enum": names} if complete and len(names) >= ENOUGH else {"type": "string", "maxLength": 40}
    part_list = {"type": "array", "items": one, "minItems": 1, "maxItems": 3}
    step = {"type": "object", "properties": {"title": text, "parts": part_list, "simple": text, "school": text, "expert": text}, "required": ["title", "parts", "simple", "school", "expert"]}
    fault = {"type": "object", "properties": {"name": text, "part": one, "what_happens": text, "signs": text}, "required": ["name", "part", "what_happens", "signs"]}
    return {"type": "object", "properties": {
        "steps": {"type": "array", "items": step, "minItems": 4, "maxItems": 7},
        "faults": {"type": "array", "items": fault, "minItems": 1, "maxItems": 2},
    }, "required": ["steps", "faults"]}


# Things that do not run are taught by how they are made and how they carry load, not by an invented motion.
AIMS = {
    "living": ("the {name}, a living thing: what it is, how its body is built and how it lives", "in this order: what it is, the outside of its body and what each part is for, how it moves or grows, how it senses or reacts, what it lives on, and where it lives. Each step is about one to three of its body parts"),
    "works": ("how a {name} works, from what goes in to what comes out", "in the order things happen when it is used. Each step is about one to three of the parts, and says what they do and what they pass on to the next step"),
    "object": ("how a {name} is made and why it is shaped that way", "in this order: what it is for, the parts that touch the person, the parts that carry the weight or force down to the ground, how the parts are joined, and why these materials suit it. Do not describe any part as moving by itself. Each step is about one to three of the parts"),
}


def build_prompt(name: str, parts: list[dict], context: str, aim: str = "works", complete: bool = True) -> str:
    listing = "\n".join(f"- {part['name']}" + (f": {part['role'][:110]}" if part.get("role") else "") for part in parts)
    if complete and len(parts) >= ENOUGH:
        listed = f"Parts of the 3D model (use these exact names):\n{listing}\n\n"
    else:
        listed = f"Use the usual names of the main parts of a real {name}, one to three words each." + (f" Use these exact names where they fit:\n{listing}" if listing else "") + "\n\n"
    return (
        f"Explain {AIMS[aim][0].format(name=name)}.\n\n{listed}"
        f"Notes from public articles:\n{context or '(none found)'}\n\n"
        f"Write 5 or 6 steps {AIMS[aim][1]}. "
        "Write every step three times:\n"
        "- simple: for a ten-year-old, one or two short sentences, everyday words, a comparison if it helps.\n"
        "- school: for a high-school student, two or three sentences that explain the cause and the effect.\n"
        "- expert: for an engineering or medical student, two or three sentences with the correct technical terms and the principle behind it.\n"
        "Then give 1 or 2 common faults: which part fails, what happens inside, and what a person would notice.\n"
        "Titles are short, at most six words. Do not mention the 3D model, these instructions or the notes."
    )


def ask(model: str, system: str, prompt: str, schema: dict, length: int = 2600) -> dict:
    """One question to the local model, answered in the given form."""
    for heat in (0.2, 0.5):
        try:
            return json.loads(_written(model, system, prompt, schema, length, heat))
        except ValueError:  # it ran on without end, or broke off, so it starts afresh with other words
            continue
    raise ValueError("The local AI gave no usable answer. Try again in a minute.")


def _written(model: str, system: str, prompt: str, schema: dict, length: int, heat: float) -> str:
    payload = {
        "model": model, "think": False, "format": schema,
        "options": {"temperature": heat, "num_predict": length, "num_ctx": 8192, "repeat_penalty": 1.05},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}],
    }
    text, began = "", 0.0
    with contextlib.closing(gentle.chat(payload, 420)) as reply:
        for event in reply:
            began = began or time.monotonic()
            text += gentle.said(event)
            if (len(text) > 80 and not text[-60:].strip()) or time.monotonic() - began > 60 + length / 12:
                raise ValueError("The local model ran on.")
    return text


def _clean(text: object, limit: int = 420) -> str:
    value = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(value) > limit:
        value = value[:limit].rsplit(". ", 1)[0].rstrip(".") + "."
    return value


def support(text: str, sentences: list[tuple[str, object]], name: str) -> dict | None:
    """The sentence that best backs a statement: it has to share at least three telling words."""
    ignore = research.title_terms(name) | {research.stem(word) for word in ("work", "make", "use", "used", "using", "part", "called", "when", "which", "into", "also", "other")}
    words = {word for word in research.terms(text)} - ignore
    best, score = None, 0.0
    for sentence, document in sentences:
        shared = words & (set(research.terms(sentence)) - ignore)
        if len(shared) >= 3 and (value := len(shared) / (6 + len(research.terms(sentence)) ** 0.5)) > score:
            best, score = {"quote": sentence[:320], "title": document.title, "url": document.url}, value
    return best


# Words that say what a part does or is for. A sentence without one ("The hub is black") fits too many parts to be asked about.
_VERBS = (
    r"absorb|allow|attach|beat|burn|carr|catch|chang|circulat|collect|compress|connect|contain|control|conver|cool|cover|creat|cut|deliver|digest|direct|driv(?!e\b)|exchang|feed|fill|filter|generat|grip|guid|heat|hold|"
    r"insulat|join|keep|lift|link|lower|lubricat|measur|mix|open|pass|prevent|produc|protect|provid|pull|pump|push|rais|receiv|reduc|regulat|releas|remov|resist|rotat|seal|send|separat|show|slow|spin|squeez|start|steer|stop|stor|"
    r"support|suspend|swing|transfer|transform|transmit|transport|turn"
)
# "The kidneys filter…", "A chain is used to transmit…", "The heart works by pumping…". "The door is opened" says nothing about the door.
DOES = re.compile(rf"^(?:'s? \w+)?\s*(?:(?:also|then|usually|often|normally|mainly|both|can|may|will|works? by|is used|are used|used)\s+){{0,2}}(?:to\s+)?(?:{_VERBS})(?:e|es|s|ies|y|ts?|ing)?\b(?!\s+(?:is|are|was|were)\b)", re.I)
VAGUE = re.compile(r"^(?:it|its|this|these|those|they|their|he|she|his|her|such|however|also|but|and|or|then|for example|in this|another|other|some|both|as such|here|there)\b", re.I)


def _whole(name: str) -> re.Pattern:
    """Finds a part by its whole name, in the singular or the plural. A left lung is found as a lung."""
    plain = re.sub(r"^(?:left|right|front|rear|upper|lower)\s+|\s+\d+$", "", name.strip(), flags=re.I)
    words = [re.escape(word) for word in re.split(r"[\s\-]+", re.sub(r"(?<=[^s])s$", "", plain)) if word]
    return re.compile(r"\b" + r"[\s\-]+".join(words) + r"(?:e?s)?\b", re.I)


def facts(sentences: list[tuple[str, object]], names: list[str], each: int = 2) -> dict[str, list[dict]]:
    """Whole sentences from the articles that say what a part does. A student is only tested on these, never on the model's own words."""
    tidy = [(re.sub(r"\s+", " ", re.sub(r"\s*\([^()]*\)", "", sentence)).strip(), document) for sentence, document in sentences]
    tidy = [(text, document) for text, document in tidy if 8 <= len(text.split()) <= 38 and text[:1].isupper() and text[-1:] in ".!" and not VAGUE.match(text) and not re.search(r"\b(?:was|were|had)\b", text)]
    found: dict[str, list[dict]] = {}
    for name in dict.fromkeys(names):
        whole, rated = _whole(name), []
        for order, (text, document) in enumerate(tidy):
            at = whole.search(text)
            # The part has to be what the sentence is about, so it is near the beginning and what it does comes straight after.
            if at and at.start() <= 60 and DOES.match(text[at.end():]):
                rated.append((at.start() > 25, order, {"text": text, "title": document.title, "url": document.url}))
        if rated:
            found[name] = [item[2] for item in sorted(rated, key=lambda item: item[:2])][:each]
    return found


def facts_about(name: str, parts: list[str]) -> dict[str, dict]:
    """The facts for each part, and how often the articles talk about it: that shows which parts matter most."""
    documents = research.collect(name, "").documents
    text = " ".join(document.text for document in documents)
    told = {part: len(_whole(part).findall(text)) for part in dict.fromkeys(parts)}
    return {"facts": facts([(sentence, document) for document in documents for sentence in research.split_sentences(document.text)], [part for part in told if told[part]]), "told": {part: times for part, times in told.items() if times}}


def check(raw: dict, names: list[str], sentences: list[tuple[str, object]], name: str, complete: bool = True) -> dict:
    """Drop anything about parts that do not exist, repeats and empty text. Attach sources."""
    known, steps, seen, free = {_same(item): item for item in reversed(names)}, [], set(), not complete or len(names) < ENOUGH
    for step in raw.get("steps") or []:
        said = [_clean(item, 40) for item in step.get("parts") or []]
        parts = [known[_same(item)] for item in said if _same(item) in known]
        missing = [item for item in said if item and _same(item) not in known] if free else []
        texts = {level: _clean(step.get(level)) for level in LEVELS}
        title = re.sub(r"^step\s*\d+\s*[:.\-]\s*", "", _clean(step.get("title"), 60), flags=re.I).rstrip(".")
        about = " ".join([title, *texts.values()])
        parts, missing = [item for item in parts if _told(item, about)], [item for item in missing if _told(item, about)]
        if not (parts or missing or free) or not title or not texts["school"] or texts["school"].casefold() in seen:
            continue
        seen.add(texts["school"].casefold())
        texts["simple"], texts["expert"] = texts["simple"] or texts["school"], texts["expert"] or texts["school"]
        steps.append({"title": title, "parts": list(dict.fromkeys(parts)), "missing": list(dict.fromkeys(missing)), **texts, "source": support(f"{texts['school']} {texts['expert']}", sentences, name)})
    faults = []
    for fault in raw.get("faults") or []:
        said = _clean(fault.get("part"), 40)
        part, text = known.get(_same(said)) or (said if free else ""), _clean(fault.get("what_happens"))
        if part and text:
            faults.append({"name": _clean(fault.get("name"), 60).rstrip("."), "part": part, "text": text, "signs": _clean(fault.get("signs"), 260), "source": support(text, sentences, name)})
    return {"steps": steps, "faults": faults[:2]}


def write_lesson(name: str, parts: list[dict], model: str, complete: bool = True) -> dict:
    found = research.collect(name, "")
    sentences = [(sentence, document) for document in found.documents for sentence in research.split_sentences(document.text)]
    parts, real = _kinds_of(parts, " ".join(document.text for document in found.documents))
    names = [part["name"] for part in parts]
    kind = kinds.understand(name)["kind"]
    aim = kind if kind in {"object", "living"} and not (kind == "living" and len(names) >= ENOUGH) else "works"
    lesson = check(ask(model, SYSTEM, build_prompt(name, parts, research.context_for_planner(found, 5200), aim, complete), _schema(names, complete)), names, sentences, name, complete)
    for step in lesson["steps"]:
        step["parts"] = [part for kind in step["parts"] for part in real[kind]]
    for fault in lesson["faults"]:
        fault["part"] = real.get(fault["part"], [fault["part"]])[0]
    # Steps an article backs up are worth more than a longer lesson with doubtful ones in it.
    backed = [step for step in lesson["steps"] if step["source"]]
    if len(backed) >= 4 or ((not complete or len(names) < ENOUGH) and len(backed) >= 3):
        lesson["steps"] = backed
    if len(lesson["steps"]) < 3:
        raise ValueError("The local model did not give a usable lesson.")
    return {**lesson, "model": model, "sources": [{"title": document.title, "url": document.url} for document in found.documents][:4]}


def key_for(name: str, parts: list[dict], model: str, complete: bool = True) -> str:
    return hashlib.sha256(json.dumps([REVISION, model, name.strip().casefold(), sorted(part["name"] for part in parts), complete]).encode()).hexdigest()[:20]


def start(name: str, parts: list[dict], model: str, complete: bool = True, saved: bool = False) -> dict:
    """saved: only give a lesson that is already finished, and never start the AI."""
    key = key_for(name, parts, model, complete)
    path = STORE / f"{key}.json"
    with _lock:
        if key in _jobs and _jobs[key]["state"] != "failed":
            return _jobs[key]
        if path.is_file():
            _jobs[key] = {"id": key, "state": "done", "lesson": json.loads(path.read_text(encoding="utf-8"))}
            return _jobs[key]
        if saved:
            return {"id": key, "state": "none", "lesson": None}
        job = _jobs[key] = {"id": key, "state": "running", "lesson": None}

    def run() -> None:
        try:
            with _one_at_a_time:
                lesson = write_lesson(name, parts, model, complete)
            STORE.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(lesson), encoding="utf-8")
            job.update(state="done", lesson=lesson)
        except Exception as error:  # the app keeps its own simpler explanation
            job.update(state="failed", error=f"{type(error).__name__}: {error}"[:200])

    threading.Thread(target=run, daemon=True).start()
    return job


def get(key: str) -> dict | None:
    return _jobs.get(key)
