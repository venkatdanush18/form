"""A real recording for an object FORM has no sound of its own for.

Recordings come from the object's Wikipedia article, or from Wikimedia Commons. Both are free and
need no key. The licence and the person who made the recording are always returned with it.
"""

from __future__ import annotations

import html
import re

from . import kinds, research

COMMONS = "https://commons.wikimedia.org/w/api.php"
DETAILS = {"action": "query", "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist"}
# Spoken words, songs and whole articles read aloud are not the sound an object makes.
SPEECH = re.compile(r"LL-Q|pronunc|\bspoken\b|\bsong\b|\banthem\b|interview|podcast|speech|\blecture\b|\bis for\b|\balphabet\b|audio ?book|librivox|\bpoem\b|ISRC|postponed|briefing|commentary|announce|conference|\bremarks\b|\bnews\b|\bmusic\b|\bmarch\b|\bread by\b|\barticle\b|\((?:AmE|BrE|US|UK|AU)\)|^(?:File:)?(?:[A-Z][a-z]{1,2}-|En-)[a-z]{2}?-?", re.I)
OPEN = re.compile(r"^(?:public domain|cc0|cc by(?:-sa)?\b|pd\b)", re.I)
plain = lambda text: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(text or "")))).strip()


def usable(page: dict) -> dict | None:
    info = (page.get("imageinfo") or [{}])[0]
    title, extra = page.get("title", ""), info.get("extmetadata") or {}
    licence = plain((extra.get("LicenseShortName") or {}).get("value"))
    length = float(info.get("duration") or 0)
    if SPEECH.search(title) or not OPEN.match(licence) or not 1.2 <= length <= 240 or info.get("size", 0) > 12_000_000:
        return None
    if not re.search(r"audio|ogg", info.get("mime", "")) or not info.get("url", "").startswith("https://upload.wikimedia.org/"):
        return None
    return {
        "title": re.sub(r"^File:|\.\w{2,4}$", "", title), "url": info["url"].split("?")[0], "source": info.get("descriptionurl", ""), "seconds": round(length, 1),
        "licence": licence, "licence_url": plain((extra.get("LicenseUrl") or {}).get("value")), "artist": plain((extra.get("Artist") or {}).get("value"))[:100],
    }


def shown_as(title: str, subject: str) -> str:
    """A file name as a person would say it: no numbers, dates, recorder names or underscores."""
    text = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", title.replace("_", " "))
    text = re.sub(r"\b\w*\d\w*\b|\b(?:wav|ogg|mp3|flac|freesound|audio|recording|sound effect)\b", " ", text, flags=re.I)
    text = re.sub(r"\s+", " ", re.sub(r"\s[-–.,;:]+(?=\s|$)|^[-–.,;:\s]+", " ", text)).strip(" -–.,;:")
    return (text[0].upper() + text[1:])[:60].strip() if len(text) > 2 else subject[:1].upper() + subject[1:]


def _files(**where) -> list[dict]:
    reply = research._get_json(where.pop("site", COMMONS), {**DETAILS, **where})
    pages = sorted(reply.get("query", {}).get("pages", []), key=lambda page: page.get("index", 99))
    return [found for page in pages if re.search(r"\.(?:og[ga]|wav|mp3|flac|opus)$", page.get("title", ""), re.I) and (found := usable(page))]


def _shelf(entity: str) -> list[dict]:
    """Recordings Commons keeps for this thing, from the category Wikidata names for it."""
    claims = research._get_json(research.WIKIDATA, {"action": "wbgetclaims", "entity": entity, "property": "P373"}).get("claims", {})
    category = next((claim["mainsnak"]["datavalue"]["value"] for claim in claims.get("P373", []) if claim.get("mainsnak", {}).get("datavalue")), "")
    if not category:
        return []
    inside = research._get_json(COMMONS, {"action": "query", "list": "categorymembers", "cmtitle": f"Category:{category}", "cmtype": "subcat", "cmlimit": 500})
    shelves = [item["title"] for item in inside.get("query", {}).get("categorymembers", []) if re.search(r"\b(?:audio|sounds?)\b", item["title"], re.I)]
    found = []
    for shelf in shelves[:2]:
        found += _files(generator="categorymembers", gcmtitle=shelf, gcmtype="file", gcmlimit=60)
    return found


def recordings(name: str, most: int = 5) -> list[dict]:
    """Different real sounds of one object, best first. Raises OSError when Wikimedia cannot be reached."""
    if kinds.likeness_of(name):  # a statue makes no sound
        return []
    article, _ = kinds.find_article(name)
    subject = re.sub(r"\s*\(.*?\)", "", article["title"]) if article else name
    found = _files(site=research.WIKIPEDIA, generator="images", titles=article["title"], gimlimit="max") if article else []
    entity = (article or {}).get("pageprops", {}).get("wikibase_item", "")
    if entity:
        try:
            found += _shelf(entity)
        except OSError:
            if not found:
                raise
    wanted = set(research.terms(subject))
    if len(found) < 2 and wanted:
        try:
            searched = _files(generator="search", gsrnamespace=6, gsrsearch=f"filetype:audio {subject}", gsrlimit=30)
            found += [item for item in searched if wanted <= set(research.terms(item["title"].replace("_", " ")))]
        except OSError:
            pass  # Wikimedia often turns searches away when it is busy
    different, labels = [], set()
    for item in found:
        label = shown_as(item["title"], subject)
        if label.casefold() in labels or any(item["url"] == other["url"] for other in different):
            continue
        labels.add(label.casefold())
        different.append({**item, "label": label})
    return different[:most]


def recording(name: str) -> dict | None:
    """The best recording, or None. Raises OSError when Wikimedia cannot be reached."""
    return next(iter(recordings(name)), None)
