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
    ("living", r"species|genus|subspecies|breed|animal|mammal|bird|fish|insect|reptile|amphibian|plant|tree|flower|fung(?:us|i)|bacteri\w+|virus|organ|organism|muscle|bone|tissue|gland|cell|organelle|body part|dinosaur|clade|human|fruit|vegetable|dna|genetic|enzyme|protein"),
    ("place", r"building|mausoleum|monument|temple|church|cathedral|mosque|palace|castle|fort|fortress|tower in|skyscraper|bridge in|stadium|museum|city|town|village|country|capital|island|mountain|volcano in|river|lake|ruins?|archaeological site|amphitheat\w+|statue|square|park|dam in|landmark|heritage site"),
    ("machine", r"machine|device|vehicle|engine|motor|tool|instrument|appliance|apparatus|aircraft|spacecraft|rocket|ship|boat|computer|mechanism|equipment|reactor|turbine|generator|pump|robot|weapon|firearm|rotorcraft|telescope|camera|clock|watch|system|locomotive|train|car|automobile|bicycle|motorcycle"),
)


# Names people use for one thing although the article with that title is about another.
MEANT = {"microwave": "Microwave oven", "drill": "Drill", "fan": "Fan (machine)", "table": "Table (furniture)", "mixer": "Mixer (appliance)", "iron": "Clothes iron", "crane": "Crane (machine)", "mouse": "Computer mouse", "seal": "Seal (mechanical)"}


def squash(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.casefold())


def close(typed: str, title: str) -> bool:
    """A spelling of the same name: "tajmahal" and "Taj Mahal", or one slip in a longer word."""
    a, b = squash(typed), squash(re.sub(r"\([^)]*\)", "", title))
    return bool(a and b) and (a == b or (len(a) > 4 and a[0] == b[0] and difflib.SequenceMatcher(None, a, b).ratio() >= 0.86))


def _pages(title: str) -> list[dict]:
    found = research._get_json(research.WIKIPEDIA, {"action": "query", "prop": "description|coordinates|pageprops|info|extracts", "exintro": 1, "explaintext": 1, "inprop": "url", "titles": title, "redirects": 1})
    return [page for page in found.get("query", {}).get("pages", []) if not page.get("missing") and "disambiguation" not in (page.get("pageprops") or {})]


def find_article(name: str) -> tuple[dict | None, bool]:
    """The article about this name, and whether the spelling had to be put right."""
    pages = _pages(MEANT.get(name.casefold(), name))
    if pages:
        return pages[0], False
    # Wikipedia's own search forgives spelling. Its answer counts only when it is nearly the same name.
    search = research._get_json(research.WIKIPEDIA, {"action": "query", "list": "search", "srsearch": name, "srlimit": 6, "srinfo": "suggestion"}).get("query", {})
    titles = [item["title"] for item in search.get("search", [])]
    if suggestion := (search.get("searchinfo") or {}).get("suggestion"):
        titles.insert(0, suggestion)
    titles += [item["title"] for item in research._get_json(research.WIKIPEDIA, {"action": "query", "list": "prefixsearch", "pssearch": name, "pslimit": 5, "profile": "fuzzy"}).get("query", {}).get("prefixsearch", [])]
    for title in titles:
        if close(name, title) and (pages := _pages(title)):
            return pages[0], True
    # "Desk fan" has no article of its own, but the kind of thing it is may have one.
    for title in research._candidate_titles(name)[:1]:
        if research.title_terms(title) <= set(research.terms(name)) and (pages := _pages(title)):
            return pages[0], False
    return None, False


def kind_of(description: str, intro: str, placed: bool) -> str:
    first = re.split(r"(?<=[.])\s", intro, maxsplit=1)[0]
    after = re.split(r"\b(?:is|are|was|were|refers to)\b", first, maxsplit=1)[-1][:120]
    if placed:
        return "place"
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
    if body:
        result["kind"] = "living"
    elif layout and result["kind"] != "place":
        result["kind"] = "machine" if result["kind"] in {"unknown", "process", "living"} else result["kind"]
    # A dam or an observatory is a place that also works like a machine.
    result["works"] = result["kind"] in {"machine", "living"} or bool(layout and result["kind"] == "place")
    return result
