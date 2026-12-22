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
SPEECH = re.compile(r"LL-Q|pronunc|\bspoken\b|\bsong\b|\banthem\b|interview|podcast|speech|\blecture\b|^(?:File:)?(?:[A-Z][a-z]{1,2}-|En-)[a-z]{2}?-?", re.I)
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


def recording(name: str) -> dict | None:
    """The best recording, or None. Raises OSError when Wikimedia cannot be reached."""
    article, _ = kinds.find_article(name)
    titles = []
    if article:
        shown = research._get_json(research.WIKIPEDIA, {**DETAILS, "generator": "images", "titles": article["title"], "gimlimit": "max"})
        for page in shown.get("query", {}).get("pages", []):
            if re.search(r"\.(?:og[ga]|wav|mp3|flac|opus)$", page.get("title", ""), re.I) and (found := usable(page)):
                titles.append(found)
    if titles:
        return titles[0]
    subject = re.sub(r"\s*\(.*?\)", "", article["title"]) if article else name
    wanted = set(research.terms(subject))
    try:
        reply = research._get_json(COMMONS, {**DETAILS, "generator": "search", "gsrnamespace": 6, "gsrsearch": f"filetype:audio {subject}", "gsrlimit": 12})
    except OSError:
        return None  # Wikimedia often turns searches away when it is busy
    pages = sorted(reply.get("query", {}).get("pages", []), key=lambda page: page.get("index", 99))
    return next((found for page in pages if wanted and wanted <= set(research.terms(page.get("title", "").replace("_", " "))) and (found := usable(page))), None)
