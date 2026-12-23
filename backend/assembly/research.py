"""Collect full public articles and measured values, and check claims against them.

Nothing in this module asks a language model whether something is true. A part or a
dimension is only called "sourced" when its text or number is found in a retrieved source.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

USER_AGENT = "FORM-3D-Studio/0.2 (local educational app)"
WIKIPEDIA = "https://en.wikipedia.org/w/api.php"
WIKIDATA = "https://www.wikidata.org/w/api.php"

LENGTH_UNITS = {
    "mm": 1.0, "millimetre": 1.0, "millimeter": 1.0,
    "cm": 10.0, "centimetre": 10.0, "centimeter": 10.0,
    "m": 1000.0, "metre": 1000.0, "meter": 1000.0,
    "km": 1_000_000.0, "kilometre": 1_000_000.0, "kilometer": 1_000_000.0,
    "in": 25.4, "inch": 25.4, "inches": 25.4,
    "ft": 304.8, "foot": 304.8, "feet": 304.8,
}
WIKIDATA_UNITS = {"Q174789": 1.0, "Q174728": 10.0, "Q11573": 1000.0, "Q828224": 1_000_000.0, "Q218593": 25.4, "Q3710": 304.8}
WIKIDATA_DIMENSIONS = {"P2048": "height", "P2049": "width", "P2043": "length", "P2386": "diameter", "P2610": "thickness", "P5524": "depth", "P4511": "vertical depth"}
DIMENSION_WORDS = {
    "height": r"\b(?:height|high|tall)\b",
    "width": r"\b(?:width|wide|breadth|wingspan)\b",
    "length": r"\b(?:length|long)\b",
    "depth": r"\b(?:depth|deep)\b",
    "diameter": r"\b(?:diameter|diameters|across|bore)\b",
    "thickness": r"\b(?:thickness|thick)\b",
}
MEASUREMENT = re.compile(
    r"(?<![\w.,/–-])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)[\s\u00a0-]?"
    r"(mm|cm|km|m|in|ft|millimet(?:re|er)s?|centimet(?:re|er)s?|kilomet(?:re|er)s?|met(?:re|er)s?|inch(?:es)?|foot|feet)\b(?![²³/^])(?!\s*(?:per|/|²|³))",
    re.IGNORECASE,
)
STOP_WORDS = {
    "the", "and", "for", "with", "from", "that", "this", "part", "parts", "unit", "assembly", "main", "system", "of", "a", "an", "in",
    "outer", "inner", "upper", "lower", "front", "rear", "left", "right", "top", "bottom", "side", "set", "component", "section",
}


@dataclass
class Document:
    id: str
    title: str
    url: str
    text: str
    kind: str = "wikipedia"
    sentences: list[str] = field(default_factory=list)


@dataclass
class Measurement:
    id: str
    value_mm: float
    label: str
    dimension: str
    sentence: str
    title: str
    url: str
    about: str = "object"
    position: int = -1


@dataclass
class Research:
    documents: list[Document]
    measurements: list[Measurement]
    warnings: list[str]
    exact_article: bool = False


CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache" / "research"
CACHE_SECONDS = 14 * 24 * 3600
_REQUEST_LOCK = threading.Lock()


def _get_json(base: str, params: dict[str, object], timeout: float = 12) -> dict:
    """Fetch from Wikimedia politely: one request at a time, cached, honouring Retry-After."""
    url = f"{base}?{urllib.parse.urlencode({**params, 'format': 'json', 'formatversion': 2})}"
    cached = CACHE_DIR / f"{hashlib.sha256(url.encode()).hexdigest()}.json"
    try:
        if time.time() - cached.stat().st_mtime < CACHE_SECONDS:
            return json.loads(cached.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    for attempt in range(4):
        wait = 1.5 * (attempt + 1)
        try:
            with _REQUEST_LOCK, urllib.request.urlopen(request, timeout=timeout) as response:
                payload = json.loads(response.read(6_000_000))
            if "error" not in payload:
                try:
                    CACHE_DIR.mkdir(parents=True, exist_ok=True)
                    cached.write_text(json.dumps(payload), encoding="utf-8")
                except OSError:
                    pass
                return payload
        except urllib.error.HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt == 3:
                raise
            retry_after = str(error.headers.get("Retry-After") or "")
            if retry_after.isdigit():
                wait = min(20.0, max(wait, float(retry_after)))
        except (urllib.error.URLError, TimeoutError):
            if attempt == 3:
                raise
        time.sleep(wait)
    raise urllib.error.URLError("Wikimedia is busy")


def stem(word: str) -> str:
    word = word.casefold()
    for suffix, replacement in (("ies", "y"), ("sses", "ss"), ("shes", "sh"), ("ches", "ch"), ("xes", "x")):
        if word.endswith(suffix) and len(word) > len(suffix) + 2:
            return word[: -len(suffix)] + replacement
    if word.endswith("s") and not word.endswith(("ss", "us", "is")) and len(word) > 3:
        return word[:-1]
    return word


def terms(text: str) -> list[str]:
    return [stem(word) for word in re.findall(r"[A-Za-z][A-Za-z-]+", text) if word.casefold() not in STOP_WORDS and len(word) > 2]


ABBREVIATION = re.compile(r"(?:\b[A-Z]|\b(?:r|c|ca|Rs|Dr|St|Mr|Mrs|Ms|No|lit|approx|Lt|Col|Gen|Prof|vs|Jr|Sr))\.$")


def split_sentences(text: str) -> list[str]:
    text = re.sub(r"==+[^=\n]+==+", "\n", text)
    pieces = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"“(])|\n+", text)
    joined: list[str] = []
    for piece in pieces:
        # "Franklin D. Roosevelt" and "Rs. 5000" are not two sentences.
        if joined and ABBREVIATION.search(joined[-1]) and piece.strip():
            joined[-1] += " " + piece
        else:
            joined.append(piece)
    return [re.sub(r"\s+", " ", piece).strip() for piece in joined if 25 <= len(piece.strip()) <= 700]


def _dimension_for(sentence: str, start: int, end: int) -> str:
    """Name the quantity a number describes, from the closest dimension word in its clause."""
    best = ("", 10_000)
    for name, pattern in DIMENSION_WORDS.items():
        for match in re.finditer(pattern, sentence, re.IGNORECASE):
            distance = match.start() - end if match.start() >= end else start - match.end()
            if 0 <= distance < best[1] and distance <= 45:
                between = sentence[min(end, match.end()):max(start, match.start())]
                # Drop a unit conversion such as "(260 ft)"; any other number owns the word instead.
                between = re.sub(r"\([^)]*\)", "", between)
                if not re.search(r"[;\d]|\. ", between):
                    best = (name, distance)
    return best[0]


def extract_measurements(document: Document, first_id: int = 1) -> list[Measurement]:
    found: list[Measurement] = []
    seen: set[tuple[float, str]] = set()
    for sentence in document.sentences:
        for match in MEASUREMENT.finditer(sentence):
            unit = match.group(2).casefold()
            factor = LENGTH_UNITS.get(unit) or LENGTH_UNITS.get(unit.rstrip("s"))
            dimension = _dimension_for(sentence, match.start(), match.end())
            if not factor or not dimension:
                continue
            # "in" is far more often a preposition than an inch mark.
            if unit == "in" and not re.match(r"\s*(?:[).,;]|$|(?:in\s+)?(?:diameter|wide|long|tall|high|thick|deep))", sentence[match.end():]):
                continue
            value = float(match.group(1).replace(",", "")) * factor
            if value <= 0 or (round(value, 2), dimension) in seen:
                continue
            # "660 ft (200 m)" states one size twice. Keep the figure the source gives first.
            if any(item.sentence == sentence and item.dimension == dimension and abs(item.value_mm - value) < 0.08 * value for item in found):
                continue
            seen.add((round(value, 2), dimension))
            found.append(Measurement(f"M{first_id + len(found)}", value, match.group(0).strip(), dimension, sentence, document.title, document.url, "object", match.start()))
    return found


def _wikipedia_pages(titles: list[str]) -> list[dict]:
    """TextExtracts returns one full article per request, so ask for them one at a time."""
    pages = []
    for title in titles:
        payload = _get_json(WIKIPEDIA, {"action": "query", "prop": "extracts|pageprops|info|coordinates", "explaintext": 1, "inprop": "url", "titles": title, "redirects": 1})
        for page in payload.get("query", {}).get("pages", []):
            if page.get("missing") or not page.get("extract") or "disambiguation" in (page.get("pageprops") or {}):
                continue
            pages.append(page)
    return pages


def title_terms(title: str) -> set[str]:
    """Meaningful words of a title, ignoring a disambiguator such as "(machine)"."""
    return set(terms(re.sub(r"\([^)]*\)", " ", title)))


def _candidate_titles(name: str) -> list[str]:
    """Articles about this object, or about the general kind of thing it is.

    "Desk fan" may use "Fan (machine)" but not "Ceiling fan" or "Hoover Dam Police": a title
    that adds a different word describes something else. Such a title is a last resort.
    """
    words = terms(name)
    if not words:
        return []
    wanted, head = set(words), words[-1]
    queries = [name] if len(words) == 1 else [name, name.split()[-1]]
    same_kind, related = [], []
    for query in queries:
        payload = _get_json(WIKIPEDIA, {"action": "query", "list": "search", "srsearch": query, "srlimit": 10})
        for item in payload.get("query", {}).get("search", []):
            title, found = item["title"], title_terms(item["title"])
            if head not in found or title in same_kind or title in related:
                continue
            (same_kind if found <= wanted else related).append(title)
        if same_kind:
            break
    same_kind.sort(key=lambda title: -len(title_terms(title)))
    return same_kind or related[:1]


def without_place(name: str) -> str:
    """"Eiffel Tower Paris" is the Eiffel Tower. Gives the title of what the name means without its place, or nothing.

    The place or the thing has to be on the map, and the article about the thing has to name the place in its opening.
    """
    words = name.replace(",", " ").split()
    for count in (2, 1):
        rest, place = " ".join(words[:-count]), " ".join(words[-count:])
        if not terms(rest) or not terms(place):
            continue
        thing = _wikipedia_pages([rest]) or _wikipedia_pages([rest.title()])
        if not thing or not re.search(rf"\b{re.escape(place)}\b", thing[0]["extract"][:1500], re.I):
            continue
        if not set(terms(rest)) <= set(terms(f"{thing[0]['title']} {thing[0]['extract'][:900]}")):  # "Ram temple" leads to the god, not to the temple
            continue
        if thing[0].get("coordinates") or any(page.get("coordinates") for page in _wikipedia_pages([place.title()])):
            return thing[0]["title"]
    wanted = set(terms(name))
    if len(words) < 3 or len(wanted) < 2:
        return ""
    # A place may be known by another name: "Ram temple Ayodhya" is the Ram Mandir. Its article still says all these words at once.
    hits = _get_json(WIKIPEDIA, {"action": "query", "list": "search", "srsearch": name, "srlimit": 10}).get("query", {}).get("search", [])
    for item in hits[:3]:
        if title_terms(item["title"]) == {terms(name)[-1]}:  # the town itself
            continue
        for page in _wikipedia_pages([item["title"]]):
            if page.get("coordinates") and wanted <= set(terms(page["extract"][:900])):
                return page["title"]
    return ""


def _wikidata_measurements(entity: str, title: str) -> list[Measurement]:
    payload = _get_json(WIKIDATA, {"action": "wbgetentities", "ids": entity, "props": "claims"})
    claims = payload.get("entities", {}).get(entity, {}).get("claims", {})
    rows, labels_needed = [], set()
    for prop, dimension in WIKIDATA_DIMENSIONS.items():
        for statement in claims.get(prop, []):
            if statement.get("rank") == "deprecated":
                continue
            value = statement.get("mainsnak", {}).get("datavalue", {}).get("value")
            factor = WIKIDATA_UNITS.get(str((value or {}).get("unit", "")).rsplit("/", 1)[-1])
            if not factor:
                continue
            qualifiers = [
                q.get("datavalue", {}).get("value", {}).get("id")
                for key in ("P518", "P1013", "P642") for q in statement.get("qualifiers", {}).get(key, [])
            ]
            qualifiers = [item for item in qualifiers if item]
            labels_needed.update(qualifiers)
            rows.append((dimension, float(value["amount"]) * factor, float(value["amount"]), qualifiers, statement.get("rank") == "preferred"))
    names: dict[str, str] = {}
    if labels_needed:
        found = _get_json(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(sorted(labels_needed)[:50]), "props": "labels", "languages": "en|mul"})
        for key, item in found.get("entities", {}).items():
            label = item.get("labels", {})
            names[key] = (label.get("en") or label.get("mul") or {}).get("value", key)
    result = []
    for dimension, value_mm, _, qualifiers, _ in sorted(rows, key=lambda row: not row[4]):
        about = ", ".join(names.get(item, item) for item in qualifiers) or "object"
        label = format_length(value_mm)
        scope = f" ({about})" if about != "object" else ""
        result.append(Measurement("", value_mm, label, dimension, f"Wikidata records {dimension}{scope}: {label}.", f"Wikidata: {title}", f"https://www.wikidata.org/wiki/{entity}", about))
    return result


def format_length(value_mm: float) -> str:
    if value_mm >= 1000:
        return f"{value_mm / 1000:.4g} m" if value_mm < 1e7 else f"{value_mm / 1000:,.0f} m"
    return f"{value_mm:.4g} mm"


def collect(name: str, description: str) -> Research:
    documents: list[Document] = []
    measurements: list[Measurement] = []
    warnings: list[str] = []
    exact_article = False
    if description.strip():
        documents.append(Document("D0", "Your description", "", description, "user"))
    try:
        pages = _wikipedia_pages([name])
        if not pages and (own := without_place(name)):
            name, pages = own, _wikipedia_pages([own])
        known = {page["title"] for page in pages}
        # An article with this exact name is the object itself. Namesakes would only add noise.
        titles = [] if pages else _candidate_titles(name)
        for title in titles[:2]:
            pages.extend(page for page in _wikipedia_pages([title]) if page["title"] not in known)
            known.update(page["title"] for page in pages)
        for index, page in enumerate(pages[:3], start=1):
            text = html.unescape(page["extract"])[:90_000]
            documents.append(Document(f"D{index}", page["title"], page.get("fullurl") or "https://en.wikipedia.org/wiki/" + urllib.parse.quote(page["title"].replace(" ", "_")), text))
        # Only the article that describes this exact object may set its overall size.
        exact_article = bool(pages) and (pages[0]["title"].casefold() == name.strip().casefold() or title_terms(pages[0]["title"]) == set(terms(name)))
        entity = (pages[0].get("pageprops") or {}).get("wikibase_item") if exact_article else None
        if entity:
            measurements.extend(_wikidata_measurements(entity, pages[0]["title"]))
    except Exception as error:  # network trouble must degrade to "estimated", not stop the build
        warnings.append(f"Public sources could not be fully read ({type(error).__name__}). Unsupported details are marked estimated.")
    for document in documents:
        document.sentences = split_sentences(document.text) if document.kind != "user" else [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", document.text) if s.strip()]
        measurements.extend(extract_measurements(document))
    for index, item in enumerate(measurements, start=1):
        item.id = f"M{index}"
    return Research(documents, measurements, warnings, exact_article)


def mentions(sentence: str, part_name: str) -> bool:
    """True when a sentence names the part: every meaningful word, with its last word intact."""
    wanted = terms(part_name)
    if not wanted:
        return False
    present = set(terms(sentence))
    return all(word in present for word in wanted)


def find_evidence(research: Research, part_name: str, limit: int = 2) -> list[dict[str, str]]:
    """Find sentences that name this part. Web articles only: a request is not evidence."""
    hits = []
    keywords = re.compile(r"\b(?:consist|contain|includ|compris|connect|attach|mount|inside|hous|drive|turn|convert|support|hold|protect|rotat|carr)\w*", re.IGNORECASE)
    for rank, document in enumerate(document for document in research.documents if document.kind == "wikipedia"):
        for order, sentence in enumerate(document.sentences):
            if mentions(sentence, part_name):
                score = (2 if keywords.search(sentence) else 0) - rank * 1.5 - order / 400 - max(0, len(sentence) - 260) / 200
                hits.append((score, sentence, document))
    hits.sort(key=lambda item: -item[0])
    return [{"quote": sentence, "title": document.title, "url": document.url} for _, sentence, document in hits[:limit]]


def context_for_planner(research: Research, budget: int = 6500) -> str:
    """Choose the passages that talk about construction, not history or economics."""
    useful = re.compile(r"\b(?:consist|contain|includ|compris|component|part|made of|material|steel|alumin|plastic|copper|concrete|wood|connect|attach|mount|inside|hous|driv|shaft|rotor|blade|motor|gear|valve|frame|base|cover|wire|coil|bearing|layer|diameter|height|width|thick)\w*", re.IGNORECASE)
    scored = []
    for rank, document in enumerate(research.documents):
        for order, sentence in enumerate(document.sentences):
            hits = len({match.casefold() for match in useful.findall(sentence)})
            scored.append(((100 if document.kind == "user" else 0) + hits - rank * 0.8 - (order > 3) * order / 300, rank, order, sentence))
    chosen, used = [], 0
    for item in sorted(scored, key=lambda row: -row[0]):
        if used + len(item[3]) > budget or item[0] <= 0:
            continue
        chosen.append(item)
        used += len(item[3])
    lines, last = [], None
    for _, rank, _, sentence in sorted(chosen, key=lambda row: (row[1], row[2])):
        document = research.documents[rank]
        if document.id != last:
            lines.append(f"[{document.title}]")
            last = document.id
        lines.append(sentence)
    return "\n".join(lines)
