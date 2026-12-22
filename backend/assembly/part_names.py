"""Tell a creator's real part names from the default names modelling programs give."""

from __future__ import annotations

import re

# Default names that modelling programs give to objects. They say nothing about the part.
JUNK = re.compile(
    r"^(?:(?:object|mesh|node|cube|box|cylinder|sphere|plane|circle|torus|cone|curve|bezier ?curve|nurbs ?(?:path|curve)|text|group|line|shape|loft|polysurface|p ?sphere|p ?cube|p ?cylinder|p ?torus|p ?plane|p ?pipe|p ?cone|p ?disc|p|"
    r"default|defaultmaterial|material|mat|lambert|blinn|phong|initialshadinggroup|scene root|root ?node|root|geometry|geo|part|obj|untitled|low|high|lowpoly|highpoly|poly|component|body|solid|instance|g|model|empty|null|none|"
    r"chamferbox|chamfercyl|rectangle|extrude|sweep|spline|tube|icosphere|roundcube|grid|surface|combined|merged|merge|export|main|"
    r"baked|bake|smooth|sharp|cover|part|parts|material|texture|untextured|sg|lp|hp|uv|copy|duplicate|gltf|fbx|cleaner|materialmerger|sketchfab|dae|stl|standardsurface|aistandardsurface|wire|lod)\s*\d*\s*)+$", re.I)


def readable(name: str, material: str = "") -> str:
    """The creator's own part name when it means something, otherwise an empty string."""
    text = re.sub(r"\.(?:fbx|obj|stl|dae|glb)\b", " ", name, flags=re.I)
    if material:  # Sketchfab appends "_<material>_0" to every mesh name
        text = re.sub(re.escape(re.sub(r"[\s.]+", " ", material)).replace(r"\ ", r"[\s._]+") + r"[\s._]*\d*$", "", re.sub(r"\.", " ", text), flags=re.I)
    text = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", text)
    text = re.sub(r"[_\-.:|#/\\]+", " ", text)
    text = re.sub(r"\b(?:low|high|lp|hp|geo|mesh|obj|grp|group|jnt|mat|sg|lambert\w*|blinn\w*|phong\w*|u\d+ v\d+|\w*\d{3,}\w*|[a-z]+\d+[a-z]+\d*\w*)\b", " ", text, flags=re.I)
    text = re.sub(r"(?<=[A-Za-z])\d+\b|\b\d+\b", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) < 3 or len(text) > 42 or not text.isascii() or JUNK.match(text) or not re.search(r"[aeiouy]", text, re.I):
        return ""
    return text[0].upper() + text[1:].lower()
