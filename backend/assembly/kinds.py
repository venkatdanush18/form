"""Work out what a typed name means, and what kind of thing it is, before teaching it.

Nothing here asks a language model. The name is matched to a Wikipedia article, and the kind comes
from that article's coordinates and short description. When nothing matches, the kind is "unknown".
"""

from __future__ import annotations

import difflib
import re
import urllib.parse

from . import anatomy, blueprints, research

KINDS = ("machine", "living", "object", "place", "process", "unknown")
# Checked in this order against the first noun phrase of the description, such as "Type of electric tool".
WORDS = (
    ("process", r"process|phenomenon|reaction|cycle|digestion|respiration|precipitation|formation|movement of|conversion of|division|photosynthesis|state change|physical change|disaster|eruption|rupture in"),
    ("living", r"species|genus|subspecies|breed|animal|mammal|bird|fish(?:es)?|cat native|insect|reptile|amphibian|plant|tree|flower|fung(?:us|i)|bacteri\w+|virus|organ|organism|muscle|bone|tissue|gland|cell|organelle|body part|dinosaur|clade|human|fruit|vegetable|dna|genetic|enzyme|protein"),
    ("place", r"building|mausoleum|monument|temple|church|cathedral|mosque|palace|castle|fort|fortress|tower in|skyscraper|bridge in|stadium|museum|city|town|village|country|capital|island|mountain|volcano in|river|lake|ruins?|archaeological site|amphitheat\w+|statue|square|park|dam in|landmark|heritage site"),
    ("machine", r"machine|motori[sz]ed|rickshaw|device|vehicle|engine|motor|tool|instrument|appliance|apparatus|aircraft|spacecraft|rocket|liner|submarine|phone|smartphone|laptop|tank|tank destroyer|ride|ship|boat|computer|mechanism|equipment|reactor|turbine|generator|pump|robot|weapon|firearm|rotorcraft|telescope|camera|clock|watch|system|locomotive|train|car|automobile|bicycle|motorcycle"),
)


# Names people use for one thing although the article with that title is about another.
MEANT = {"microwave": "Microwave oven", "drill": "Drill", "fan": "Fan (machine)", "table": "Table (furniture)", "mixer": "Mixer (appliance)", "iron": "Clothes iron", "crane": "Crane (machine)", "mouse": "Computer mouse", "jcb": "Backhoe loader", "seal": "Seal (mechanical)"}


# What an article can be about that nobody asks a 3D model of.
NOT_A_THING = re.compile(r"\b(?:album|song|(?:music|musical|film|literary) genre|single by|film|movie|band|musician|singer|rapper|novel|short story|television|tv series|episode|video game|company|corporation|manufacturer|automaker|brand|surname|given name|disambiguation|topics referred to)\b", re.I)


# A likeness of someone or something. Another statue is never a stand-in for the one that was asked for.
LIKENESS = re.compile(r"\b(?:statue|idol|sculpture|murti|figurine|bust|painting|portrait)s?$", re.I)


def likeness_of(name: str) -> str:
    """"hanuman" for "hanuman statue". Empty when the name is not a likeness of anything named."""
    rest = LIKENESS.sub("", name.strip()).strip()
    return rest if rest != name.strip() else ""


def thing(page: dict) -> bool:
    """Whether an article is about something that can be looked at, not a company, a film or a song with its name."""
    after = re.split(r"\b(?:is|are|was|were)\b", re.split(r"(?<=[.])\s", page.get("extract") or "", maxsplit=1)[0], maxsplit=1)[-1]
    said = page.get("description") or after[:80]
    return not NOT_A_THING.search(said) or bool(page.get("coordinates") and re.search(rf"\b(?:{dict(WORDS)['place']})\b", said, re.I))


def squash(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.casefold())


def close(typed: str, title: str) -> bool:
    """A spelling of the same name: "tajmahal" and "Taj Mahal", or one slip in a longer word."""
    a, b = squash(typed), squash(re.sub(r"\([^)]*\)", "", title))
    return bool(a and b) and (a == b or (len(a) > 4 and a[0] == b[0] and difflib.SequenceMatcher(None, a, b).ratio() >= 0.86))


def _pages(*titles: str) -> list[dict]:
    """The articles with these titles, in the same order, in one request."""
    reply = research._get_json(research.WIKIPEDIA, {"action": "query", "prop": "description|coordinates|pageprops|info|extracts|pageimages", "piprop": "thumbnail", "pithumbsize": 500, "exintro": 1, "explaintext": 1, "exlimit": "max", "inprop": "url", "titles": "|".join(titles), "redirects": 1}).get("query", {})
    moved = {item["from"]: item["to"] for item in [*reply.get("normalized", []), *reply.get("redirects", [])]}
    by_title = {page["title"]: page for page in reply.get("pages", []) if not page.get("missing") and "disambiguation" not in (page.get("pageprops") or {})}
    found = []
    for title in titles:
        for _ in range(3):
            title = moved.get(title, title)
        if title in by_title and by_title[title] not in found:
            found.append(by_title[title])
    return found


def find_article(name: str) -> tuple[dict | None, bool]:
    """The article about this name, and whether the spelling had to be put right."""
    plain = lambda title: re.sub(r"\([^)]*\)", "", title)
    pages = _pages(MEANT.get(name.casefold(), name))
    if pages and thing(pages[0]):
        return pages[0], False
    if shown := likeness_of(name):  # who it shows says more than the article about statues in general
        pages = _pages(shown)
        if pages and thing(pages[0]):
            return pages[0], False
    # Wikipedia's own search forgives spelling. Its answer counts only when it is nearly the same name.
    search = research._get_json(research.WIKIPEDIA, {"action": "query", "list": "search", "srsearch": name, "srlimit": 6, "srinfo": "suggestion"}).get("query", {})
    titles = [item["title"] for item in search.get("search", [])]
    if suggestion := (search.get("searchinfo") or {}).get("suggestion"):
        titles.insert(0, suggestion)
    if not any(close(name, title) for title in titles):
        titles += [item["title"] for item in research._get_json(research.WIKIPEDIA, {"action": "query", "list": "prefixsearch", "pssearch": name, "pslimit": 5, "profile": "fuzzy"}).get("query", {}).get("prefixsearch", [])]
    # "Desk fan" has no article of its own, but the kind of thing it is may have one. "Tesla car" is about the car, not the company.
    kinds = [title for title in research._candidate_titles(name)[:1] if research.title_terms(title) <= set(research.terms(name))]
    last = [" ".join(name.split()[-count:]) for count in (2, 1) if len(name.split()) > count]
    ends = [MEANT.get(word.casefold(), word) for word in last]
    found = [page for page in _pages(*dict.fromkeys([*titles, *kinds, *ends])) if thing(page)] if titles or kinds or ends else []
    for page in found:
        if close(name, page["title"]):
            return page, squash(name) != squash(plain(page["title"]))
    # "Drone" leads to a list of meanings. The article that says it is "commonly known as a drone" is the one meant.
    for page in found:
        if re.search(rf"(?:known|referred to) as (?:an? |the )?{re.escape(name)}\b", page.get("extract", "")[:400], re.I):
            return page, False
    for page in found:
        terms = research.title_terms(page["title"])
        if terms and terms <= set(research.terms(name)) and ({*map(squash, ends)} & {squash(plain(page["title"]))} or page["title"] in kinds):
            return page, False
    return None, False


def kind_of(description: str, intro: str, placed: bool) -> str:
    first = re.split(r"(?<=[.])\s", intro, maxsplit=1)[0]
    after = re.split(r"\b(?:is|are|was|were|refers to)\b", first, maxsplit=1)[-1][:120]
    if placed and not re.search(r"\b(?:ship|liner|vessel|boat|submarine|aircraft|spacecraft|rocket|locomotive)\b", description or after, re.I):
        return "place"  # a wreck has a position too, but the Titanic is a ship
    for text in (description, after):
        # The earliest matching word names the thing: "electric tool for cutting trees" is a tool.
        hits = [(match.start(), order, kind) for order, (kind, words) in enumerate(WORDS) if (match := re.search(rf"\b(?:{words})s?\b", text or "", re.I))]
        if hits:
            return min(hits)[2]
    return "object" if description or intro else "unknown"


def understand(name: str) -> dict:
    name = re.sub(r"\s+", " ", name).strip()
    result = {"typed": name, "name": name, "kind": "unknown", "corrected": False, "title": "", "url": "", "description": "", "summary": "", "entity": "", "works": False}
    body, layout = anatomy.select(name), blueprints.find_blueprint(name)
    try:
        page, corrected = find_article(name)
    except Exception as error:  # without the internet, say so and carry on
        page, corrected, result["error"] = None, False, type(error).__name__
    if page:
        title = page["title"]
        result.update(
            title=title, corrected=corrected, description=page.get("description") or "", entity=(page.get("pageprops") or {}).get("wikibase_item", ""),
            url=page.get("fullurl") or "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")), summary=" ".join(research.split_sentences(page.get("extract", ""))[:2]),
            kind=kind_of(page.get("description") or "", page.get("extract", ""), bool(page.get("coordinates"))),
        )
        if corrected or close(name, title):
            result["name"] = re.sub(r"\s*\([^)]*\)", "", title)
    if likeness_of(name):  # a statue has a history to tell, and nothing about it lives, eats or runs
        result["kind"] = "place"
    if body:
        result["kind"] = "living"
    elif layout and result["kind"] != "place":
        result["kind"] = "machine" if result["kind"] in {"unknown", "process", "living"} else result["kind"]
    # A dam or an observatory is a place that also works like a machine.
    result["works"] = result["kind"] in {"machine", "living"} or bool(layout and result["kind"] == "place")
    return result
