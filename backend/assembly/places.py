"""A guided tour of a place: what it is, who built it, how, what is in it, and what happened to it.

Every sentence is copied from the article FORM read, or is a value from Wikidata. Nothing is written
by a language model, so nothing about a place is made up. What the sources do not say is said to be unknown.
"""

from __future__ import annotations

import re

from . import research

FACTS = (("P571", "Begun or founded"), ("P1619", "Opened"), ("P112", "Founded by"), ("P88", "Ordered by"), ("P84", "Architect"), ("P287", "Designer"), ("P631", "Structural engineer"),
         ("P149", "Style"), ("P186", "Made of"), ("P138", "Named after"), ("P1435", "Protected as"), ("P131", "Where"), ("P17", "Country"))
SKIP = re.compile(r"see also|notes|references|citations|sources|external links|further reading|bibliography|popular culture|gallery|myths|symbolism|etymology|naming|works", re.I)
BUILT = re.compile(r"\b(?:built|constructed|construction|erected|commissioned|foundations?|workers|labou?rers|scaffold\w*|bricks?|stone|marble|concrete|completed|engineers?|materials?|transported)\b", re.I)
STANDS = re.compile(r"\b(?:foundations?|load|weight|support\w*|pillars?|columns?|arch(?:es)?|vault\w*|domes?|buttress\w*|walls?|girders?|piers?|gravity|earthquakes?|reinforc\w*|pressure|thrust)\b", re.I)
# The "foundation stone" of a ceremony and the "support" of a party say nothing about how a building is made.
QUARREL = re.compile(r"\b(?:permission|ministers?|party|parties|politic\w*|courts?|verdict|petition\w*|leaders?|ceremony|disput\w*|riots?|elections?|lawsuits?|protest\w*|foundation stone|donat\w*|fund(?:s|ing|rais\w*))\b", re.I)
HAPPENED = re.compile(r"\b(?:began|begun|built|completed|opened|finished|damaged|destroyed|restored|repaired|collapsed|converted|declared|designated|added|renovated|fire|earthquake|captured|looted|rebuilt|inaugurated|closed|moved|listed|commissioned|dedicated|started)\b", re.I)
YEAR = re.compile(r"\b(1[0-9]{3}|20[0-2][0-9])\b(?!\s*(?:m|ft|feet|metres|meters|km|tons?|tonnes|people|workers|men|%|,\d))")


def sections(text: str) -> list[tuple[str, list[str]]]:
    """(heading path, sentences) in the order of the article. The introduction has an empty heading."""
    found, path, last = [], {}, 0
    for match in [*re.finditer(r"^(=+)([^=\n]+)=+\s*$", text, re.M), None]:
        body = text[last:match.start() if match else len(text)]
        found.append((" / ".join(path[level] for level in sorted(path)), research.split_sentences(body)))
        if match:
            level, last = len(match.group(1)), match.end()
            path = {**{key: value for key, value in path.items() if key < level}, level: match.group(2).strip()}
    return [(title, sentences) for title, sentences in found if sentences and not SKIP.search(title)]


def _best(rows: list[tuple[str, str]], pattern: re.Pattern, limit: int, used: set[str], least: int = 1) -> list[str]:
    """The sentences with most to say on a subject, kept in the order of the article."""
    scored = []
    for order, (_, sentence) in enumerate(rows):
        words = len({word.casefold() for word in pattern.findall(sentence)})
        if sentence not in used and words >= least and len(sentence) < 420 and not QUARREL.search(sentence) and not re.match(r"(?:He|She|They|It|This|These|However|But|His|Her|Their|Later|Then|Meanwhile|Afterwards?|Since then)\b", sentence):
            scored.append((words - max(0, len(sentence) - 220) / 120, order, sentence))
    chosen = sorted(sorted(scored, key=lambda row: -row[0])[:limit], key=lambda row: row[1])
    used.update(sentence for *_, sentence in chosen)
    return [sentence for *_, sentence in chosen]


def _step(title: str, sentences: list[str], source: dict, parts: list[str] | None = None, **more) -> dict:
    """Three depths of the same true sentences: fewer for a beginner, more for an expert."""
    short = min(sentences[:2], key=len)
    return {"title": title, "parts": parts or [], "simple": short, "school": " ".join(sentences[:2]), "expert": " ".join(sentences[:4]), "source": source, **more}


def facts(entity: str) -> list[dict]:
    claims = research._get_json(research.WIKIDATA, {"action": "wbgetentities", "ids": entity, "props": "claims"}).get("entities", {}).get(entity, {}).get("claims", {})
    rows, wanted = [], []
    for prop, label in FACTS:
        values = [item["mainsnak"].get("datavalue", {}).get("value") for item in claims.get(prop, []) if item.get("rank") != "deprecated"]
        values = [value for value in values if isinstance(value, dict)][:3]
        if values and "time" in values[0]:
            year = int(values[0]["time"][:5])
            if values[0].get("precision", 0) >= 9 and year:
                rows.append((label, [f"{abs(year)}{' BC' if year < 0 else ''}"]))
        elif values and "id" in values[0]:
            rows.append((label, [value["id"] for value in values]))
            wanted += [value["id"] for value in values]
    names = {}
    if wanted:
        found = research._get_json(research.WIKIDATA, {"action": "wbgetentities", "ids": "|".join(sorted(set(wanted))[:50]), "props": "labels", "languages": "en|mul"}).get("entities", {})
        names = {key: (item.get("labels", {}).get("en") or item.get("labels", {}).get("mul") or {}).get("value") for key, item in found.items()}
    result = []
    for label, values in rows:
        text = ", ".join(value for value in (names.get(value, value) if value.startswith("Q") else value for value in values) if value)
        if text:
            result.append({"label": label, "value": text})
    return result


def timeline(parts: list[tuple[str, list[str]]], limit: int = 9) -> list[dict]:
    """Dated events in order, one a year, each in the article's own words."""
    events = {}
    for title, sentences in parts:
        for sentence in sentences:
            years = [int(value) for value in YEAR.findall(sentence)]
            if not years or len(sentence) > 330 or not HAPPENED.search(sentence):
                continue
            score = len(HAPPENED.findall(sentence)) + (1 if re.match(r"(?:In|By|On|From|Between)\b", sentence) else 0) + (1 if re.search(r"histor|construct|year|restor|later", title, re.I) else 0) - len(sentence) / 250 - 0.4 * len(set(years))
            if years[0] not in events or score > events[years[0]][0]:
                events[years[0]] = (score, sentence)
    if not events:
        return []
    best = sorted(events, key=lambda year: -events[year][0])[:limit]
    return [{"year": year, "text": events[year][1]} for year in sorted(best)]


def tour(subject: dict, names: list[str]) -> dict | None:
    pages = research._wikipedia_pages([subject["title"]])
    if not pages:
        return None
    # How a name is said, in brackets after it, cannot be read aloud well.
    text = re.sub(r"\s*\((?=[^()]*(?:[ˈˌ\[;⁠]|lit\.))[^()]*(?:\([^()]*\)[^()]*)*\)", "", pages[0]["extract"], count=2)
    source = {"title": f"{subject['title']} (Wikipedia, CC BY-SA 4.0)", "url": subject["url"]}
    known = sections(text)
    rows = [(title, sentence) for title, sentences in known for sentence in sentences]
    intro = [sentence for title, sentence in rows if not title]
    used = set(intro[:2])
    steps = [_step(f"What is {'the ' if intro and intro[0].startswith('The ') and not subject['name'].startswith('The ') else ''}{subject['name']}?", intro[:3] or [subject["summary"]], source)]
    facts_found = facts(subject["entity"]) if subject.get("entity") else []
    document = research.Document("D1", source["title"], source["url"], text, sentences=[sentence for _, sentence in rows])
    seen = research.Research([document], [], [])
    ordered = []
    for name in names:
        hits = [hit["quote"] for hit in research.find_evidence(seen, name, 4) if hit["quote"] not in used and len(hit["quote"]) < 420]
        if hits:
            used.update(hits[:3])
            ordered.append(_step(name, hits[:3], source, [name]))
    built = _best([row for row in rows if re.search(r"construct|building|history", row[0], re.I)] or rows, BUILT, 4, used, 2)
    if built:
        steps.append(_step("How it was built", built, source))
    steps += ordered[:9]
    stands = _best([row for row in rows if not re.search(r"touris|histor|year", row[0], re.I)], STANDS, 3, used, 3)
    if stands:
        steps.append(_step("What holds it up", stands, source))
    inside = [sentence for title, sentence in rows if re.search(r"interior|inside|chamber|contents|collection|hall", title, re.I)][:4]
    if inside:
        steps.append(_step("What is inside", inside, source, inside=True))
    else:
        steps.append({"title": "What is inside", "parts": [], "text": "The article FORM read has no section about the inside, so FORM does not guess what is there.", "source": source, "inside": True})
    dated = timeline(known)
    if len(dated) > 1:
        steps.append({"title": "Through the years", "parts": [], "text": "\n".join(f"{item['year']}: {item['text']}" for item in dated), "source": source, "timeline": True})
    return {"steps": steps, "facts": facts_found, "timeline": dated, "source": source, "unmatched": [name for name in names if name not in {step["title"] for step in ordered}]}
