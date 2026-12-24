"""Turns a long description into a design: the body, the parts, how many, which materials, what size.

The words of the description decide. The local AI is asked only about words that are not in the lists here, and it may only
choose from the same lists, so the design never holds code or coordinates from a model. tools/forge.py draws the design.
What the lists cannot express is kept in `cannot` and shown, never hidden.
"""

from __future__ import annotations

import json
import math
import re

from . import thinkers

NUMBERS = {word: number for number, word in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())}
NUMBERS.update({"a": 1, "an": 1, "single": 1, "pair of": 2, "pair": 2, "couple of": 2, "twin": 2, "double": 2, "both": 2, "dual": 2, "triple": 3, "quad": 4, "dozen": 12, "sixteen": 16, "twenty": 20, "second": 2, "third": 3, "fourth": 4})
COUNT = r"(?:\d{1,3}|" + "|".join(sorted(NUMBERS, key=len, reverse=True)) + ")"
MOST = {"rings": 12, "wheels": 24, "legs": 12, "arms": 8, "wings": 8, "rotors": 12, "thrusters": 12, "jets": 6, "windows": 60, "doors": 6, "lights": 12, "antenna": 4, "solar": 8, "pipes": 8, "tanks": 8, "chimney": 4, "gears": 6, "columns": 16,
        "masts": 4, "speaker": 6, "fan": 6, "propeller": 6, "hydraulics": 8, "tail": 6, "balcony": 5, "stairs": 20, "controls": 18, "camera": 4, "handle": 2}

# What a word asks for. The first list that fits wins, so the exact words come first.
FEATURES: list[tuple[str, str, dict]] = [
    ("solar", r"solar (?:panel|wing|array|cell|sail)s?|photovoltaic panels?", {}),
    ("panels", r"(?:glass|transparent|crystal|clear)\s+(?:\w+\s+)?(?:panel|pane|plate|shell|cover|casing|shield)s?", {}),
    ("controls", r"control (?:panel|desk|board)s?|buttons?|dials?|knobs?|switch(?:es)?|keypad|keyboard|levers?", {}),
    ("jets", r"jet engines?|turbofans?|jets?\b", {}),
    ("thrusters", r"thrusters?|(?:rocket|ion|plasma|fusion|warp)?\s*(?:boosters?|nozzles?|exhaust nozzles?|afterburners?)|(?:rocket|ion|plasma|fusion|warp) (?:engine|drive)s?", {}),
    ("cockpit", r"cockpits?|canop(?:y|ies)|cabins?|windshields?|windscreens?|driver'?s cab|\bcab\b", {}),
    ("rotors", r"(?:rotor|propeller|helicopter) blades?|rotors?|quad ?rotors?|ducted fans?", {}),
    ("propeller", r"propell[eo]rs?|screws? at the back", {}),
    ("fan", r"(?:cooling )?fans?\b", {}),
    ("hydraulics", r"hydraulics?(?: \w+){0,2}?(?: (?:cylinder|piston|component|system|ram|line|joint)s?)|hydraulics?|pistons?|shock absorbers?|actuators?", {}),
    ("gears", r"(?:\w+-)?gears?(?: (?:train|system|wheel|mechanism)s?)?|cog ?wheels?|cogs?|clockwork|gearbox(?:es)?", {}),
    ("core", r"(?:(?:glowing|crystal|energy|power|central|plasma|reactor|fusion|arc|magic|luminous|pulsing)\s+)+(?:core|heart|reactor|crystal|orb|sphere|gem)s?|\bcores?\b|arc reactor|power source|crystals?\b", {}),
    ("rings", r"rings?\b|hoops?|gimbals?|halos?|orbital bands?", {}),
    ("boom", r"(?:excavator|digging|crane|lifting|drilling|digger|bucket|loader|telescopic|harvesting|picker) (?:arm|boom)s?|\bcranes?\b|buckets?\b|\bdrills?\b|\bbooms?\b|\bscoops?\b|\bshovels?\b|laser cutter", {}),
    ("arms", r"arms?\b|claws?|manipulators?|tentacles?|grippers?|pincers?|hands?\b", {}),
    ("legs", r"legs?\b|landing (?:gear|legs?|struts?|skids?)|stilts?|feet\b|\bfoot\b|tripods?", {}),
    ("head", r"(?:robot(?:ic)? )?heads?\b|helmet|\bfaces?\b|\bvisors?|\beyes?\b", {}),
    ("wings", r"wings?\b", {}),
    ("tail", r"tail ?(?:fin|plane|wing)?s?\b|stabili[sz]ers?|rudders?|\bfins?\b", {}),
    ("tracks", r"(?:caterpillar|tank|crawler|rubber|steel|continuous) (?:track|tread|belt)s?|\btracks?\b|\btreads?\b", {}),
    ("wheels", r"wheels?\b|wheeled\b|t[yi]res?\b", {}),
    ("dish", r"(?:satellite|radar|radio|communication|parabolic) dish(?:es)?|\bdish(?:es)?\b|\bradars?\b", {}),
    ("antenna", r"antennas?|antennae|aerials?|radio masts?", {}),
    ("masts", r"\bmasts?\b|\bsails?\b", {}),
    ("camera", r"cameras?|\blens(?:es)?\b|optical sensors?|\bscanners?\b|\bsensors?\b|telescopes?", {}),
    ("screen", r"(?:holographic|touch|digital|led|lcd)?\s*(?:screen|display|monitor|touchscreen)s?\b", {}),
    ("lights", r"head ?lights?|head ?lamps?|search ?lights?|spot ?lights?|flood ?lights?|(?:warning|navigation|front|bright) lights?|\blamps?\b|\blights\b", {}),
    ("speaker", r"speakers?|loudspeakers?|woofers?", {}),
    ("windows", r"windows?\b|portholes?|glazing", {}),
    ("doors", r"doors?\b|hatch(?:es)?\b|airlocks?|gates?\b|entrance\b", {}),
    ("chimney", r"chimneys?|smoke ?stacks?|exhaust (?:pipe|stack)s?|\bfunnels?\b", {}),
    ("tanks", r"(?:fuel|water|gas|oxygen|oil|storage|coolant|hydrogen|propellant|air) (?:tank|cylinder|canister)s?|canisters?|\btanks\b", {}),
    ("pipes", r"(?:\w+ )?(?:pipe|tube|hose|conduit|cable|duct)s?\b|piping|plumbing", {}),
    ("vents", r"(?:air |cooling )?vents?\b|grill(?:e)?s?\b|air intakes?|heat ?sinks?|radiators?|louvers?", {}),
    ("columns", r"columns?\b|pillars?\b|colonnade|portico|\bporch\b", {}),
    ("dome", r"\bdomes?\b|cupola", {}),
    ("spire", r"\bspires?\b|pinnacle|lightning rod|steeple", {}),
    ("roof", r"\broofs?\b|roof ?tiles?", {}),
    ("balcony", r"balcon(?:y|ies)|terraces?", {}),
    ("stairs", r"stairs?\b|staircases?|\bsteps\b", {}),
    ("deckhouse", r"(?:ship'?s )?bridge\b|wheelhouse|superstructure|control tower", {}),
    ("railing", r"railings?|guard ?rails?|handrails?", {}),
    ("handle", r"handles?\b|\bgrips?\b", {}),
    ("backrest", r"back ?rests?|seat back", {}),
    ("crate", r"(?:cargo|storage|delivery|tool|supply|luggage|loading|parcel) ?(?:box|bay|container|crate|bin|compartment|hold|bed|pod|basket)(?:e?s)?\b|(?:cargo|load)\b(?= under| on its)|\bcrates?\b|\bbaskets?\b|\bluggage\b|\bparcels?\b|\btrunk\b", {}),
    ("winch", r"\bwinch(?:es)?(?: with an? (?:\w+ )?hook)?\b|(?:\w+ )?hooks?\b", {}),
    ("cushion", r"cushions?|padding|upholstery|mattress", {}),
    ("base", r"\bbase\b|pedestal|\bstand\b|plinth", {}),
]
READY = [(what, re.compile(rf"(?<![A-Za-z])(?:{words})", re.I), more) for what, words, more in FEATURES]
KINDS = [what for what, _, _ in FEATURES]

# What the object is: words, body, look, category, what it has even when nobody says so, and the usual size in millimetres.
OBJECTS: list[tuple[str, dict]] = [
    (r"gyroscop\w*|orrer(?:y|ies)|armillary|astrolabe|planetarium|celestial (?:core|machine|sphere|engine)", dict(scheme="centred", category="scientific instrument", has={"rings": 4, "core": 1}, size=600)),
    (r"submarines?|submersibles?|bathyscaphe", dict(body="fuselage", look="industrial", category="vehicle", has={"propeller": 1, "tail": 0, "windows": 6}, size=9000, back=True)),
    (r"helicopters?|choppers?|gyrocopter", dict(body="pod", look="smooth", category="aircraft", has={"rotors": 1, "cockpit": 1, "legs": 4}, size=9000)),
    (r"(?:quad|hexa|octo)copters?|drones?|quadrotors?|uavs?|multicopter", dict(body="pod", look="smooth", category="aircraft", has={"rotors": 4, "camera": 1, "legs": 4}, size=700, skin="carbon", stretch=0.8)),
    (r"(?:flying|sky) (?:cars?|taxis?|bus(?:es)?)|air taxis?|evtol|hover ?(?:car|craft|bike)s?", dict(body="car", look="smooth", category="vehicle", has={"cockpit": 1, "lights": 2, "vents": 1}, size=4800, skin="painted-metal#blue")),
    (r"flying saucers?|saucers?|ufos?", dict(body="saucer", look="glowing", category="spacecraft", has={"cockpit": 1, "lights": 0, "legs": 4}, size=12000)),
    (r"space ?stations?|satellites?|space ?telescopes?|(?:space|orbital) probes?|space habitat", dict(body="drum", look="industrial", category="spacecraft", has={"solar": 2, "dish": 1, "antenna": 1}, size=12000, skin="white-paint")),
    (r"rockets?|launch vehicles?|missiles?", dict(body="rocket", look="industrial", category="spacecraft", has={"tail": 4, "thrusters": 5}, size=50000, skin="white-paint")),
    (r"(?:space|star) ?(?:ship|craft|fighter|cruiser|shuttle)s?|shuttles?", dict(body="fuselage", look="glowing", category="spacecraft", has={"wings": 2, "thrusters": 2, "cockpit": 1}, size=18000)),
    (r"air ?planes?|aeroplanes?|aircrafts?|(?:fighter )?jets?(?! engine)|air ?liners?|gliders?|biplanes?|seaplanes?", dict(body="fuselage", look="smooth", category="aircraft", has={"wings": 2, "tail": 0, "cockpit": 1, "windows": 12}, size=18000, skin="white-paint")),
    (r"(?:lunar|moon|mars|space|planetary|exploration|six-wheeled) (?:rover|buggy|vehicle)s?|rovers?|buggy", dict(body="chassis", look="industrial", category="vehicle", has={"wheels": 6, "camera": 1, "antenna": 1}, size=2800, skin="white-paint")),
    (r"excavators?|diggers?|bulldozers?|backhoes?|(?:mining|construction|drilling|demolition|crane) (?:machine|vehicle|truck|robot)s?|harvesters?|tractors?", dict(body="truck", look="industrial", category="industrial machine", has={"tracks": 0, "cockpit": 1, "boom": 1, "lights": 2}, size=7000, skin="painted-metal#yellow", stretch=0.8)),
    (r"trucks?|lorr(?:y|ies)|\bbus(?:es)?\b|\bvans?\b|ambulances?|fire engines?|trams?|trolley(?:s|bus)|campers?|motorhomes?|armou?red (?:car|vehicle)s?", dict(body="truck", look="industrial", category="vehicle", has={"wheels": 6, "cockpit": 1, "lights": 2, "windows": 8, "doors": 1}, size=9000, skin="painted-metal#blue")),
    (r"trains?|locomotives?|metro|monorails?|hyperloop", dict(body="truck", look="smooth", category="vehicle", has={"wheels": 12, "cockpit": 1, "lights": 2, "windows": 16, "doors": 2}, size=20000, skin="painted-metal#red", stretch=1.5)),
    (r"\bcars?\b|automobiles?|race ?cars?|supercars?|sports cars?|sedans?|coupes?|\btaxis?\b|jeeps?|suvs?|vehicles?", dict(body="car", look="smooth", category="vehicle", has={"wheels": 4, "cockpit": 1, "lights": 2, "vents": 1}, size=4400, skin="painted-metal#red")),
    (r"sail(?:ing)? ?(?:boat|ship)s?|galleons?|pirate ships?|schooners?|caravels?", dict(body="ship", look="smooth", category="ship", has={"masts": 3, "railing": 1}, size=30000, skin="wood")),
    (r"(?:cargo |cruise |steam |battle |air ?craft )?(?:ship|boat|yacht|ferr(?:y|ies)|tug ?boat|vessel|trawler|destroyer)s?\b", dict(body="ship", look="industrial", category="ship", has={"deckhouse": 1, "chimney": 1, "railing": 1, "propeller": 1}, size=60000, skin="painted-metal#blue")),
    (r"(?:robot(?:ic)?|mechanical|cyber|steampunk|clockwork|metal) (?:spider|crab|insect|ant|beetle|scorpion|octopus|dog|cat|horse|dragon|lion|bull|wolf|elephant|animal|beast|creature|bird|dinosaur|fish|shark|whale|turtle)s?|spider (?:robot|bot|tank)s?|quadrupeds?|hexapods?|walkers?|mech walkers?", dict(body="pod", look="industrial", category="robot", has={"legs": 4, "camera": 1}, size=1600, skin="gunmetal", stretch=0.75, still=False)),
    (r"(?:humanoid|android|battle|service|giant|fighting) ?(?:robot|mech|bot)?s?|robots?|\bmechs?\b|\bmecha\b|androids?|exo ?(?:suit|skeleton)s?|cyborgs?|automatons?|armou?red suits?|power armou?r", dict(body="torso", look="glowing", category="robot", has={"head": 1, "arms": 2, "legs": 2, "core": 1}, size=1850, skin="white-paint", still=False)),
    (r"sky ?scrapers?|office (?:tower|building)s?|apartment (?:tower|building|block)s?|\btowers?\b|high-?rises?", dict(body="tower", look="building", category="architecture", has={"windows": 0, "doors": 1}, size=180000, skin="concrete", accent="aluminium")),
    (r"lighthouses?|watch ?towers?|minarets?|castle towers?|water towers?|observator(?:y|ies)", dict(body="round tower", look="building", category="architecture", has={"windows": 0, "doors": 1, "dome": 1, "balcony": 0}, size=35000, skin="white-paint", accent="painted-metal#red")),
    (r"houses?\b|cottages?|\bhuts?\b|cabin in|villas?|barns?|mansions?|garages?|schools?|shops?\b|bungalows?|museums?|librar(?:y|ies)|buildings?|stations?|temples?|church(?:es)?|palaces?|halls?\b", dict(body="house", look="building", category="architecture", has={"windows": 0, "doors": 1, "roof": 1}, size=11000, skin="white-paint", accent="painted-metal#red")),
    (r"pyramids?", dict(body="pyramid", look="building", category="architecture", has={"doors": 1}, size=140000, skin="stone")),
    (r"tables?\b|desks?\b|work ?bench(?:es)?|\bbench(?:es)?\b|platforms?", dict(body="slab", look="smooth", category="furniture", has={"legs": 4}, size=1400, skin="wood")),
    (r"chairs?\b|\bstools?\b|thrones?|arm ?chairs?|sofas?|couch(?:es)?", dict(body="slab", look="smooth", category="furniture", has={"legs": 4, "backrest": 1, "cushion": 1}, size=950, skin="wood", stretch=1.4, squeeze=0.5)),
    (r"(?:hot[- ]?air )?balloons?|airships?|zeppelins?|blimps?", dict(body="fuselage", look="smooth", category="aircraft", has={"tail": 0, "propeller": 1, "windows": 6}, size=40000, back=True, skin="white-paint")),
    (r"engines?\b|generators?|turbines?|compressors?|\bpumps?\b|motors?\b", dict(body="drum", look="industrial", category="industrial machine", has={"pipes": 4, "gears": 3, "base": 1, "fan": 0}, size=1600)),
    (r"reactors?|boilers?|\bvats?\b|silos?|stills?\b|containment", dict(body="tank", look="industrial", category="industrial machine", has={"pipes": 4, "legs": 4, "controls": 1}, size=5000)),
    (r"radios?\b|speakers?\b|amplifiers?|consoles?|computers?|servers?|machines?\b|devices?|appliances?|vending|arcade|printers?|cabinets?|clocks?\b|gadgets?|instruments?|scanners?|dispensers?|terminals?|kiosks?|jukebox", dict(body="box", look="industrial", category="device", has={"controls": 1}, size=900)),
    (r"spher(?:e|es|ical)|\borbs?\b|globes?|\bballs?\b|round (?:machine|object|structure)", dict(body="ball", look="glowing", category="abstract machine", has={"base": 1}, size=1000)),
    (r"cylind(?:er|rical)|capsules?|barrels?|canisters?|flasks?|thermos", dict(body="cylinder", look="industrial", category="object", has={}, size=600)),
    (r"cub(?:e|es|ic)|\bbox(?:es)?\b|crates?|containers?|chests?\b", dict(body="box", look="industrial", category="object", has={}, size=600)),
    (r"cones?\b|conical", dict(body="cone", look="industrial", category="object", has={}, size=800)),
]
THINGS = [(re.compile(rf"\b(?:{words})", re.I), about) for words, about in OBJECTS]
BODY_NAMES = {  # what the AI may choose when no word fits
    "round machine with rings": dict(scheme="centred"), "car": dict(body="car"), "truck or bus": dict(body="truck"), "low wheeled frame": dict(body="chassis"), "aeroplane or submarine": dict(body="fuselage"), "ship": dict(body="ship"),
    "egg-shaped pod": dict(body="pod"), "lying cylinder": dict(body="drum"), "flying saucer": dict(body="saucer"), "ball": dict(body="ball"), "box": dict(body="box"), "standing cylinder": dict(body="cylinder"), "pressure tank": dict(body="tank"),
    "square tower": dict(body="tower"), "round tower": dict(body="round tower"), "house": dict(body="house"), "rocket": dict(body="rocket"), "humanoid robot": dict(body="torso"), "flat top like a table": dict(body="slab"), "cone": dict(body="cone"), "pyramid": dict(body="pyramid"),
}
ALIVE = re.compile(r"\b(?:dragons?|lions?|tigers?|dogs?|cats?|horses?|birds?|eagles?|elephants?|wol(?:f|ves)|monkeys?|dinosaurs?|snakes?|fish(?:es)?|sharks?|whales?|unicorns?|phoenix|creatures?|monsters?|animals?|beasts?|humans?|person|people|m[ae]n|wom[ae]n|girls?|boys?|bab(?:y|ies)|fair(?:y|ies)|angels?|trees?|flowers?|plants?|organs?|muscles?|skeletons?|skulls?|bod(?:y|ies) of a)\b", re.I)
MECHANICAL = re.compile(r"\b(?:robot\w*|mechanical|machine|cyber\w*|steampunk|clockwork|metal\w*|mech|android|drone|bionic)\b", re.I)
SCENE = re.compile(r"\b(?:landscapes?|forests?|cit(?:y|ies)|mountains?|oceans?|rivers?|waterfalls?|gardens?|clouds?|smoke|fire|flames?|explosions?|fur|feathers?|hair|written|text|logo|engraved words)\b", re.I)

MATERIALS = {
    "titanium": r"titanium", "chrome": r"chrom(?:e|ed)|polished (?:steel|metal)|mirror(?:ed)?", "black-chrome": r"black chrome", "gunmetal": r"gun ?metal|dark metal|iron", "steel": r"steel|stainless", "aluminium": r"alumini?um", "brass": r"brass|bronze",
    "copper": r"copper", "gold": r"gold(?:en)?|gilded", "carbon": r"carbon(?: |-)?fib(?:re|er)|carbon", "ceramic": r"ceramic|porcelain", "wood": r"wood(?:en)?|oak|walnut|teak|bamboo|timber", "stone": r"stone|marble|granite|brick", "concrete": r"concrete|cement",
    "plastic": r"plastic|acrylic", "rubber": r"rubber", "leather": r"leather", "fabric": r"fabric|cloth|textile", "glass": r"glass|transparent",
}
COLOURS = {"white": r"white|ivory", "black": r"black|dark|obsidian", "grey": r"gr[ae]y", "silver": r"silver", "red": r"red|crimson|scarlet|maroon", "orange": r"orange|amber", "yellow": r"yellow", "green": r"green|emerald|olive", "blue": r"blue|azure|navy|sapphire", "cyan": r"cyan|turquoise|teal|aqua",
           "purple": r"purple|violet|magenta", "pink": r"pink", "brown": r"brown|tan", "gold": r"gold(?:en)?", "cream": r"cream|beige"}
GLOWS = ("blue", "cyan", "white", "green", "red", "orange", "gold", "purple", "pink")
PAINTS = {"cyan": "blue"}
SHINES = r"glow\w*|illuminat\w*|lit\b|lights?\b|neon|luminous|led\b|energy|plasma|electric|lamps?\b|light ?(?:line|strip)s?"
LIT = [re.compile(pattern, re.I) for pattern in (rf"\b(?:glow\w*|neon|luminous|lit)[ -](?:{'|'.join(COLOURS.values())})\b", rf"\b(?:{'|'.join(COLOURS.values())})[ -](?:{SHINES})", rf"\b(?:{'|'.join(COLOURS.values())})[ -]\w+[ -](?:glow|illumination|lights?|energy)\b")]
WORD_MATERIAL = [(name, re.compile(rf"\b(?:{words})\b", re.I)) for name, words in MATERIALS.items()]
WORD_COLOUR = [(name, re.compile(rf"\b(?:electric[- ]|deep |dark |light |bright |matte |glossy )?(?:{words})\b", re.I)) for name, words in COLOURS.items()]
UNITS = {"mm": 1, "millimet": 1, "cm": 10, "centimet": 10, "m": 1000, "met": 1000, "inch": 25.4, "in": 25.4, "feet": 304.8, "foot": 304.8, "ft": 304.8, "km": 1e6, "kilomet": 1e6}
SIZE = re.compile(r"(\d+(?:[.,]\d+)?)\s*-?\s*(mm|millimet\w*|cm|centimet\w*|km|kilomet\w*|met\w*|m|inch(?:es)?|in|feet|foot|ft)\b(?!\s*per)", re.I)
IGNORED = set("""a an the and or with of in on at to from for by its it is are be as that this which has have having around inside outside between over under above below near into onto through each every all other many several some few very highly
detailed detail design designed style look looks looking realistic futuristic modern ancient old new big large small tiny huge giant tall long short wide heavy light beautiful complex intricate advanced sleek strong symmetrical symmetric interconnected independently
rotate rotates rotating rotation spin spins spinning move moves moving turn turns turning glowing glow transparent mechanical mechanism mechanisms industrial structure system systems component components part parts made make makes build built create created using use used
can will should must also like center centre central middle side sides front back rear top bottom left right end both main body shape form frame surface surfaces finish cinematic high quality ultra 3d model object objects name purpose carry carries people person goods explore
round circular square rectangular curved smooth sharp thin thick powered power energy electric metallic metal illumination fine accurate premium scene render lighting background own one two three four five six seven eight nine ten twelve pair set row series
so who where when while then than them they their you your i me my we our not no without only more most less least but if up down out off about metres meters metre meter armor armour matte steampunk trim edges accents details storey storeys stories floors floor lunar mars moon ocean deep sea city kitchen home work machine colour color coloured colored painted visible separate extending mounted attached placed located covered surrounded supported standing sitting shoulders waist chest flying driving walking hanging sits stands beside behind next""".split())


def number(text: str | None) -> int | None:
    if not text:
        return None
    text = re.sub(r"\s+", " ", text.lower().strip())
    return int(text) if text.isdigit() else NUMBERS.get(text)


def _near_count(text: str, start: int, found: str) -> int | None:
    """The number that belongs to a thing: "six rotating metallic rings", "a pair of arms". A sentence sign ends the search."""
    before = re.split(r"[,.;:()]|\band\b|\bwith\b", text[max(0, start - 70):start])[-1]
    options = list(re.finditer(rf"\b({COUNT})(?![\w.])(?=\b|-)", before, re.I))
    for option in reversed(options):
        between = before[option.end():]
        if len(between.split()) > 4 or SIZE.match(before[option.start():]):
            continue
        value = number(option.group(1))
        plural = found.lower().endswith("s") and not found.lower().endswith("ss")
        if option.group(1).lower() in {"a", "an"} and plural:
            continue
        return value
    joined = re.match(rf"({COUNT})[- ]\w+", found, re.I)
    return number(joined.group(1)) if joined else None


def _described(text: str, start: int, end: int) -> str:
    """The words right around a thing that describe it, and nothing of the next thing."""
    before = re.split(r"[,.;:()]|\band\b|\bwith\b|\bof\b", text[max(0, start - 60):start])[-1]
    after = re.split(r"[,.;:()]|\band\b|\bwith\b", text[end:end + 45])[0]
    after = after if re.match(r"\s*(?:made|in|of|that glow|glowing|painted)\b", after) else ""
    return f"{before} {text[start:end]} {after}"


def _material(text: str) -> str:
    return next((name for name, words in WORD_MATERIAL if name not in {"glass"} and words.search(text)), "")


def _colour(text: str) -> str:
    return next((name for name, words in WORD_COLOUR if words.search(text)), "")


def finish(material: str, colour: str) -> str:
    """The name of a surface that the builder knows."""
    colour = PAINTS.get(colour, colour)
    if colour == "gold" and not material:
        return "gold"
    if colour == "silver" and not material:
        return "aluminium"
    if not material:
        return "white-paint" if colour == "white" else f"painted-metal#{colour}" if colour else ""
    if material in {"titanium", "steel", "aluminium", "carbon", "plastic", "rubber", "leather", "fabric", "ceramic", "wood"} and colour and not (material in {"carbon", "rubber"} and colour == "black"):
        return f"{material}#{colour}"
    return material


def sentence_size(text: str) -> float | None:
    best = None
    for found in SIZE.finditer(text):
        unit = found.group(2).lower()
        scale = next(value for name, value in sorted(UNITS.items(), key=lambda item: -len(item[0])) if unit.startswith(name))
        value = float(found.group(1).replace(",", ".")) * scale
        if 5 <= value <= 2e6:
            best = max(best or 0, value)
    return best


def tool(text: str) -> str:
    for name, words in (("drill", r"drill"), ("laser", r"laser"), ("hook", r"\bcranes?|hook|lift"), ("claw", r"claw|robotic|grip|pick|harvest"), ("bucket", r"bucket|digg|excavat|scoop|shovel|loader")):
        if re.search(words, text, re.I):
            return name
    return "bucket"


def read(name: str, description: str) -> dict:
    """The design that the words alone give, with what they leave open."""
    text = re.sub(r"\s+", " ", f"{description}".replace("–", "-").replace("—", "-")).strip()
    everything = f"{name}. {text}"
    # The name and the first words say what the object is, and the most exact word wins. A part ("... with a tower") does not count.
    head = re.split(r"\b(?:with|that has|has|having|carrying|featuring|and)\b", text, maxsplit=1)[0]
    thing = place = None
    for words in (f"{head} . {name}", text):
        hits = [(match.start(), -len(match.group()), index, about, match) for index, (pattern, about) in enumerate(THINGS) if (match := pattern.search(words))]
        if hits:
            _, _, _, thing, place = min(hits, key=lambda hit: (hit[2], hit[0]) if words is not text else hit[:3])
            place = next((match for pattern, about in THINGS if about is thing and (match := pattern.search(text))), place)
            break
    about = dict(thing or {})
    features: dict[str, dict] = {}
    covered = [False] * len(text)
    gone = set()
    for what, words, more in READY:
        for match in words.finditer(text):
            if any(covered[match.start():match.end()]) or not match.group().strip():
                continue
            if place is not None and what in {"camera", "speaker", "core", "gears", "fan", "jets"} and place.group().lower().rstrip("s") == match.group().strip().lower().rstrip("s"):
                continue
            covered[match.start():match.end()] = [True] * (match.end() - match.start())
            if re.search(r"\b(?:no|without(?: any)?|not have(?: any)?|zero)\s+(?:\w+\s+){0,2}$", text[max(0, match.start() - 30):match.start()], re.I):
                gone.add(what)
                continue
            around = _described(text, match.start(), match.end())
            wish = features.setdefault(what, {"what": what, "asked": [], **more})
            said = re.sub(r"\s+", " ", match.group().strip())
            if said.lower() not in [item.lower() for item in wish["asked"]]:
                wish["asked"].append(said)
            count = _near_count(text, match.start(), match.group())
            if count and not wish.get("count"):
                wish["count"] = count
            if not wish.get("material") and what not in {"core", "windows", "lights"} and (surface := _material(around)):
                wish["material"] = surface
            if not wish.get("colour") and not re.match(r"eye", match.group(), re.I) and (colour := _colour(around)):
                wish["colour"] = colour
            if what == "core":
                wish["shape"] = "crystal" if re.search(r"crystal|gem", around + wish.get("shape", ""), re.I) else wish.get("shape", "orb")
            if what == "boom":
                wish["tool"] = tool(" ".join(wish["asked"]) + " " + everything)
            if what == "legs" and re.search(r"landing|stilt|strut|skid|tripod", match.group(), re.I):
                wish["still"] = True
    if {"boom", "winch"} <= features.keys() and not re.search(r"winch", text, re.I):
        features["boom"]["asked"] += features.pop("winch")["asked"]  # the hook of a crane arm
    # A flying thing named after its rotors ("quadcopter") says how many there are.
    if place is not None and (many := re.match(r"(quad|hexa|octo)", place.group(), re.I)):
        about["has"] = {**about["has"], "rotors": {"quad": 4, "hexa": 6, "octo": 8}[many.group(1).lower()]}
    design = {"name": name.strip()[:90], "description": text[:4000], **{key: about[key] for key in ("scheme", "body", "look", "category", "stretch", "skin", "accent", "squeeze") if key in about}}
    # Rings that turn round a core make their own kind of object, whatever holds them.
    ring, solid = features.get("rings"), about.get("body")
    if ring and (ring.get("count") or 3) >= 2 and solid in (None, "ball", "box", "drum", "tank", "cylinder") and ("core" in features or solid in (None, "ball")):
        design.update(scheme="centred", category="mechanical structure" if solid in (None, "ball") else about["category"])
        about.update(size=2400 if solid in (None, "ball") else about["size"], has={})
        for key in ("body", "look", "stretch"):
            design.pop(key, None)
    design.setdefault("scheme", "body")
    if design["scheme"] == "body" and "panels" in features:
        features.setdefault("windows", {**features.pop("panels"), "what": "windows"})
    for what, count in about.get("has", {}).items():
        if what not in features and what not in gone and not (what == "legs" and "wheels" in features or what in {"wheels", "legs"} and "tracks" in features or what == "tracks" and "wheels" in features or what == "roof" and "dome" in features or what == "propeller" and "thrusters" in features):
            features[what] = {"what": what, "asked": [], **({"count": count} if count else {}), **({"tool": tool(everything)} if what == "boom" else {})}
    if "rotors" in features and "propeller" in features and design.get("body") != "ship":
        features["rotors"]["asked"] += features.pop("propeller")["asked"]
    if design.get("body") == "car" and re.search(r"flying|hover|sky|air taxi|evtol", everything, re.I):
        features.setdefault("rotors", {"what": "rotors", "asked": [], "count": 4})
    if "legs" in features and about.get("still", True) and not re.search(r"\bwalk(?:s|ing|er)?\b|jointed legs|spider", everything, re.I):
        features["legs"]["still"] = True
    if "propeller" in features and about.get("back"):
        features["propeller"]["back"] = True
    if about.get("body") == "torso" and features.get("legs", {}).get("count", 2) > 2:
        design.update(body="pod", stretch=0.75)
    # Rings that hover about the head, lights that only colour the object, and doubled words do not become parts twice.
    lit = next((found for pattern in LIT if (found := pattern.search(everything))), None)
    glow = _colour(lit.group()) if lit else "orange" if re.search(r"steam ?punk|lava|molten", everything, re.I) else ""
    design["glow"] = glow if glow in GLOWS else "gold" if glow == "yellow" else "blue"
    # Colours and materials of the whole: the ones that no part took.
    free = "".join(" " if taken else letter for letter, taken in zip(text, covered))
    if lit:
        free = free.replace(lit.group(), " ")
    edge = re.search(rf"\b({'|'.join([*MATERIALS.values(), *COLOURS.values()])})\s+(?:trims?|edges?|accents?|details?|highlights?|stripes?|decorations?)\b", free, re.I)
    if edge:
        free = free.replace(edge.group(), " ")
        surface = finish(_material(edge.group()), _colour(edge.group()))
        design.update({"trim": surface} if surface in {"gold", "brass", "copper", "chrome"} else {"accent": surface or "chrome"})
    whole = re.search(r"((?:[\w-]+ ){1,3})(?:body|hull|armou?r|shell|exterior|paint|frame|housing|casing|finish|skin)\b|(?:body|hull|armou?r|shell|exterior|frame|housing|casing|skin) (?:is |made |painted |of |in )+((?:[\w-]+ ?){1,3})", free, re.I)
    if whole and (_material(whole.group()) or _colour(whole.group())):
        free = f"{whole.group()} . {free}"
    owned = {wish.get("material") for wish in features.values()} | {wish.get("colour") for wish in features.values()}
    first = lambda words: words.search(free).start()
    metals = [name for name, words in sorted(((name, words) for name, words in WORD_MATERIAL if name != "glass" and words.search(free)), key=lambda item: first(item[1]))]
    colours = [name for name, words in sorted(((name, words) for name, words in WORD_COLOUR if words.search(free) and (name not in owned or whole)), key=lambda item: first(item[1]))]
    if not whole:
        metals.sort(key=lambda item: item in {"chrome", "brass", "gold", "copper"})  # these are for edges when there is another one
    main = metals[0] if metals else ""
    if main or colours:
        design["skin"] = finish(main, colours[0] if colours and colours[0] != main else "")
    if design["scheme"] == "centred" or not design.get("skin"):
        design.setdefault("skin", "titanium")
    base = design["skin"].partition("#")[0]
    design["metal"] = base if base in {"titanium", "steel", "aluminium", "brass", "copper", "gold", "gunmetal", "chrome"} else "titanium"
    others = [item for item in metals if item != main]
    design.setdefault("trim", next((item for item in others if item in {"chrome", "brass", "gold", "copper"}), "brass" if re.search(r"steam ?punk|victorian|clockwork", everything, re.I) else "chrome"))
    if len(colours) > 1:
        design["accent"] = finish("", colours[1]) or design.get("accent", "painted-metal#orange")
    if design["trim"] in {"brass", "copper"} and "accent" not in design:
        design["accent"] = design["trim"]
    if re.search(r"futuristic|sci-?fi|neon|cyber|alien|glowing", everything, re.I) and design.get("look") in {"industrial", "smooth"}:
        design["look"] = "glowing"
    size = sentence_size(everything)
    design["size_mm"] = size or about.get("size") or 1000
    floors = re.search(rf"\b({COUNT})[- ](?:floors?|stor(?:e?y|e?ys|ies))", everything, re.I)
    if floors:
        design["floors"] = number(floors.group(1))
    design["features"] = list(features.values())
    design["cannot"] = _impossible(everything)
    design["open"] = {"body": thing is None and design["scheme"] != "centred", "size": size is None, "skin": not (main or colours or lit)}
    design["unknown"] = _unknown(free, place)
    return clean(design)


def _impossible(text: str) -> list[str]:
    result = []
    alive = ALIVE.search(text)
    if alive and not MECHANICAL.search(text):
        result.append(f"“{alive.group()}”: FORM cannot sculpt living shapes with skin, fur or leaves yet. It can build a mechanical version.")
    for found in dict.fromkeys(match.group().lower() for match in SCENE.finditer(text)):
        result.append(f"“{found}”: FORM builds one solid object, so this is left out.")
    return result[:4]


def _unknown(free: str, place) -> list[str]:
    """Words that say something FORM has no list for."""
    skip = place.group().lower() if place else ""
    objects = [pattern for pattern, _ in THINGS] + [ALIVE, SCENE, SIZE, MECHANICAL]
    known = lambda word: any(pattern.search(word) for pattern in objects) or word in IGNORED or word.rstrip("s") in IGNORED or word in skip or any(words.search(word) for _, words in WORD_MATERIAL + WORD_COLOUR) or re.fullmatch(SHINES, word) or number(word) is not None
    # "a delivery robot": the word in front of the object says what it is for, not what it is made of.
    purpose = {before for before, after in re.findall(r"([a-z-]+) (?=([a-z-]+))", free.lower()) if any(pattern.search(after) for pattern in objects)}
    found = [word for word in re.findall(r"[a-z][a-z-]{2,}[a-z]", free.lower()) if not known(word) and word not in purpose and not re.search(r"(?:ly|ing|ed|ful|ous|ible|able|ic|al|ive|est)$", word)]
    return list(dict.fromkeys(found))[:8]


def clean(raw: dict) -> dict:
    """A design from outside, cut down to what the builder knows. Nothing in it can be code."""
    words = lambda value, most: re.sub(r"[<>{}\\]", "", str(value or ""))[:most].strip()
    bodies = {about.get("body") for about in BODY_NAMES.values()} - {None}
    surface = lambda value, other: value if isinstance(value, str) and re.fullmatch(r"[a-z-]{3,20}(?:#[a-z]{3,8})?", value) and value.partition("#")[0] in {*MATERIALS, "painted-metal", "white-paint"} - {"glass"} else other
    limited = lambda value, low, high, other: min(max(float(value), low), high) if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else other
    design = {
        "name": words(raw.get("name"), 90) or "Object", "description": words(raw.get("description"), 4000), "category": words(raw.get("category"), 40) or "object",
        "scheme": raw.get("scheme") if raw.get("scheme") in {"centred", "body"} else "body", "glow": raw.get("glow") if raw.get("glow") in GLOWS else "blue",
        "metal": surface(raw.get("metal"), "titanium"), "trim": surface(raw.get("trim"), "chrome"), "skin": surface(raw.get("skin"), "titanium"), "accent": surface(raw.get("accent"), "painted-metal#orange"),
        "size_mm": limited(raw.get("size_mm"), 5, 2e6, 1000.0),
    }
    if design["scheme"] == "body":
        design.update(body=raw.get("body") if raw.get("body") in bodies else "box", look=raw.get("look") if raw.get("look") in {"industrial", "smooth", "glowing", "building"} else "industrial", stretch=limited(raw.get("stretch"), 0.4, 3, 1.0), squeeze=limited(raw.get("squeeze"), 0.3, 2.5, 1.0))
        if raw.get("floors"):
            design["floors"] = int(limited(raw["floors"], 1, 40, 5))
    seen, features = set(), []
    for item in (raw.get("features") or [])[:40]:
        if not isinstance(item, dict) or item.get("what") not in KINDS or item["what"] in seen:
            continue
        seen.add(item["what"])
        wish = {"what": item["what"], "asked": [words(text, 60) for text in (item.get("asked") or [])[:6]]}
        if isinstance(item.get("count"), int) and item["count"] > 0:
            wish["count"] = min(item["count"], MOST.get(item["what"], 1))
            if item["count"] > wish["count"] and MOST.get(item["what"], 1) > 1:
                wish["fewer"] = item["count"]
        for key in ("scale", "long"):
            if key in item:
                wish[key] = limited(item[key], 0.35, 3, 1.0)
        for key, allowed in (("material", set(MATERIALS)), ("colour", set(COLOURS)), ("tool", {"bucket", "drill", "hook", "claw", "laser"}), ("shape", {"crystal", "orb"})):
            if item.get(key) in allowed:
                wish[key] = item[key]
        for key in ("still", "back"):
            if item.get(key):
                wish[key] = True
        if item.get("name"):
            wish["name"] = words(item["name"], 40)
        features.append(wish)
    design["features"] = features
    design["cannot"] = [words(text, 200) for text in (raw.get("cannot") or [])[:8]]
    design["unknown"] = [words(text, 30) for text in (raw.get("unknown") or [])[:8]]
    design["open"] = {key: bool((raw.get("open") or {}).get(key)) for key in ("body", "size", "skin")}
    return design


# ---- The AI, for the words that the lists do not know

def _ask(design: dict, stopped=lambda: False) -> dict:
    """Lets the AI place unknown words. It may only choose from FORM's own lists, and a wrong or missing answer changes nothing."""
    unknown, open_body = design["unknown"], design["open"]["body"]
    if not unknown and not open_body:
        return design
    kinds = [*KINDS, "not a part", "a part, but no kind fits"]
    fields = {"body": {"type": "string", "enum": list(BODY_NAMES)}} if open_body else {}
    if unknown:
        fields["words"] = {"type": "array", "maxItems": len(unknown), "items": {"type": "object", "properties": {"word": {"type": "string", "enum": unknown}, "is": {"type": "string", "enum": kinds}}, "required": ["word", "is"]}}
    question = f"Object: {design['name']}\nDescription: {design['description'][:1500]}\n\n"
    if open_body:
        question += "body: which shape is closest to the main body of this object?\n"
    if unknown:
        question += f"words: for each of these words from the description, which kind of part does it mean? Words: {', '.join(unknown)}. Choose \"not a part\" for a word that names no part you could see or touch.\nKinds: {', '.join(kinds)}\n"
    answer = thinkers.choose("You sort words for a 3D builder. Answer only with JSON.", question, {"type": "object", "properties": fields, "required": list(fields)}, 60 + 22 * len(unknown), stopped)
    if not answer:
        return design
    if open_body and answer.get("body") in BODY_NAMES:
        picked = BODY_NAMES[answer["body"]]
        design["scheme"] = picked.get("scheme", "body")
        if "body" in picked:
            same = next((about for _, about in OBJECTS if about.get("body") == picked["body"]), {})
            design.update(body=picked["body"], look=same.get("look", "industrial"))
        design["open"]["body"] = False
        design["guessed"] = answer["body"]
    placed = {item["word"] for item in answer.get("words") or [] if isinstance(item, dict) and item.get("is") == "not a part" and item.get("word")}
    for item in answer.get("words") or []:
        if not isinstance(item, dict) or item.get("word") not in unknown or item.get("is") not in KINDS:
            continue
        placed.add(item["word"])
        wish = next((one for one in design["features"] if one["what"] == item["is"]), None)
        if wish is None:
            wish = {"what": item["is"], "asked": []}
            design["features"].append(wish)
        wish["asked"].append(item["word"])
    guessed = design.get("guessed")
    design = clean({**design, "unknown": [word for word in unknown if word not in placed]})
    return {**design, "guessed": guessed} if guessed else design


SIZES = {"Fits in a hand (15 cm)": 150, "Stands on a table (60 cm)": 600, "As tall as a person (1.8 m)": 1800, "As big as a room (5 m)": 5000, "As big as a house (12 m)": 12000}
COUNTED = {"rings": "rings", "arms": "arms", "legs": "legs", "wheels": "wheels", "wings": "wings", "rotors": "rotors", "thrusters": "engines", "masts": "masts", "windows": "windows"}


def questions(design: dict) -> list[dict]:
    """At most three, about what changes the object most. Each has an answer already, so nobody has to choose."""
    result = []
    if design["open"]["body"]:
        result.append({"id": "body", "question": "Which shape is closest to its main body?", "options": [*([design["guessed"]] if design.get("guessed") else []), *[name for name in ("box", "ball", "car", "humanoid robot", "house", "egg-shaped pod", "standing cylinder") if name != design.get("guessed")]][:6], "value": design.get("guessed") or "box"})
    for wish in design["features"]:
        what = wish["what"]
        if what in COUNTED and wish["asked"] and not wish.get("count") and wish["asked"][0].lower().endswith("s"):
            usual = {"rings": 3, "arms": 4 if design["scheme"] == "centred" else 2, "legs": 4, "wheels": 4, "wings": 2, "rotors": 4, "thrusters": 2, "masts": 2, "windows": 8}[what]
            result.append({"id": f"count:{what}", "question": f"How many {COUNTED[what]}?", "options": [str(value) for value in sorted({2, 4, 6, 8, usual})], "value": str(usual)})
    if design["open"]["size"]:
        usual = f"Usual size (about {design['size_mm'] / 1000:g} m)"
        result.append({"id": "size", "question": "How big is it?", "options": [usual, *SIZES], "value": usual})
    if design["open"]["skin"]:
        result.append({"id": "skin", "question": "Which colour or material is it mostly?", "options": ["As it is", "Titanium", "White", "Black", "Red", "Blue", "Brass"], "value": "As it is"})
    return result[:3]


def answered(design: dict, answers: dict) -> dict:
    """The design with the person's answers in it."""
    for key, value in answers.items():
        value = str(value)
        if key == "body" and value in BODY_NAMES:
            picked = BODY_NAMES[value]
            same = next((about for _, about in OBJECTS if about.get("body") == picked.get("body")), {})
            design.update(scheme=picked.get("scheme", "body"), body=picked.get("body", design.get("body", "box")), look=same.get("look", "industrial"))
        elif key == "size" and not value.startswith("Usual") and (value in SIZES or sentence_size(value)):
            design["size_mm"] = SIZES.get(value) or sentence_size(value)
        elif key == "skin" and value != "As it is" and (surface := finish(_material(value), _colour(value) if not _material(value) else "")):
            design["skin"] = surface
            design["metal"] = surface if surface in MATERIALS else design["metal"]
        elif key.startswith("count:") and number(value):
            for wish in design["features"]:
                if wish["what"] == key[6:]:
                    wish["count"] = number(value)
    return clean({**design, "open": {}, "guessed": None})


def plan(name: str, description: str, stopped=lambda: False) -> dict:
    """The whole first step: read the words, ask the AI about the rest, and say what is still open."""
    design = _ask(read(name, description), stopped)
    asks = questions(design)
    design.pop("guessed", None)
    return {"design": design, "questions": asks, "understood": understood(design), "warning": _warning(design)}


def _warning(design: dict) -> str:
    """Said before the build when the result would only be a plain body."""
    known = [wish for wish in design["features"] if wish["asked"]]
    if design["open"]["body"] and design["cannot"] and "living" in design["cannot"][0]:
        return "This describes a living shape, which FORM cannot sculpt yet. Say “robotic” or “mechanical” to get a machine version."
    if design["open"]["body"] and len(known) < 2:
        return "FORM did not understand enough to build this well. Say what kind of object it is and which parts it has, such as wheels, arms, windows, pipes or a screen."
    return ""


def understood(design: dict) -> list[str]:
    """What will be built, in plain words, so a person can see at once what FORM took from the description."""
    names = {what: COUNTED.get(what, {"core": "glowing core", "panels": "glass panels", "gears": "gears", "hydraulics": "hydraulic cylinders", "cockpit": "cabin", "boom": "working arm", "dish": "radar dish", "solar": "solar panels", "tail": "tail fins", "deckhouse": "ship's bridge", "camera": "camera", "crate": "cargo box", "winch": "winch with a hook"}.get(what, what)) for what in KINDS}
    result = [f"Body: {design.get('body') or 'round frame with turning rings'}, mostly {design['skin'].replace('#', ' ').replace('-', ' ')}, about {design['size_mm'] / 1000:g} m"]
    for wish in design["features"]:
        count = f"{wish['count']} " if wish.get("count", 1) > 1 else ""
        result.append(f"{count}{names[wish['what']]}" + (f" in {wish.get('colour') or ''} {wish.get('material') or ''}".rstrip().replace("  ", " ") if wish.get("colour") or wish.get("material") else "") + ("" if wish["asked"] else " (usual for this object)"))
    return result


# ---- Changes in plain words

BIGGER = {"bigger": 1.3, "larger": 1.3, "smaller": 0.75, "thicker": 1.25, "thinner": 0.8, "huge": 1.7, "tiny": 0.5, "longer": 1.35, "taller": 1.35, "higher": 1.35, "wider": 1.3, "shorter": 0.72, "lower": 0.72, "narrower": 0.75}
LONG = {"longer", "taller", "shorter", "higher", "lower"}


def change(design: dict, request: str, stopped=lambda: False) -> dict:
    """Follow one request, such as "make the handle longer" or "add a second wheel". Says what changed, or that it was not understood."""
    text, done = re.sub(r"\s+", " ", request).strip()[:300], []
    design = clean(design)
    # Each clause is one request: "make the arms longer and paint it red".
    for clause in re.split(r"[,.;]|\band then\b|\band\b(?=\s+(?:make|add|remove|paint|change|give|turn|put|delete|use|set)\b)|\bthen\b", text):
        if clause.strip():
            done += _follow(design, clause.strip())
    if not done and (answer := _meant(design, text, stopped)):
        done += _follow(design, answer)
    return {"design": clean(design), "changed": done, "understood": understood(clean(design))}


def _follow(design: dict, text: str) -> list[str]:
    named = next(((what, match) for what, words, _ in READY if (match := words.search(text)) and match.group().strip()), None)
    what, match = named if named else ("", None)
    if what == "panels" and design["scheme"] == "body":
        what = "windows"
    has = next((wish for wish in design["features"] if wish["what"] == what), None)
    called = re.sub(r"^(?:add|make|paint|remove|put|give|the|more|two|three) ", "", re.sub(r"\s+", " ", match.group().strip()), flags=re.I) if match else ""
    count = _near_count(text, match.start(), match.group()) if match else None
    size = next((word for word in BIGGER if re.search(rf"\b{word}\b", text, re.I)), "")
    colour, material = _colour(text), _material(text)
    size_said = sentence_size(text)
    glows = re.search(rf"\b(?:{SHINES})", text, re.I)
    if what and re.search(r"\b(?:remove|delete|without|no|take (?:away|off)|drop|get rid)\b", text, re.I):
        if not has:
            return [f"There were no {called} to remove"]
        if count and has.get("count", 1) > count and re.search(rf"\b{COUNT}\b", text, re.I) and not re.search(r"\ball\b", text, re.I):
            has["count"] -= count
            return [f"Now {has['count']} {called}"]
        design["features"].remove(has)
        return [f"Removed the {called}"]
    if what and re.search(r"\b(?:add|put|give|attach|include|install|more|another|extra|second|third|fourth|needs?)\b", text, re.I) and not size:
        ordinal = re.search(r"\b(second|third|fourth)\b", text, re.I)
        if has is None:
            design["features"].append({"what": what, "asked": [called], **({"count": count} if count else {}), **({"tool": tool(text)} if what == "boom" else {}), **({"colour": colour} if colour else {}), **({"material": material} if material else {}), **({"shape": "crystal" if "crystal" in text.lower() else "orb"} if what == "core" else {}), **({"still": True} if what == "legs" and design.get("body") != "torso" else {})})
            return [f"Added {called}"]
        now = has.get("count") or USUAL.get(what, 1)
        has["count"] = max(now + 1, number(ordinal.group(1))) if ordinal else now + (count or 1)
        has["count"] = min(has["count"], MOST.get(what, 1))
        return [f"Now {has['count']} {called}"] if has["count"] != now else [f"FORM can draw no more than {now} {called} here"]
    if size:
        factor = BIGGER[size] ** (1.6 if re.search(r"\bmuch\b|\ba lot\b", text, re.I) else 0.5 if re.search(r"\ba (?:bit|little)\b|slightly", text, re.I) else 1)
        if has:
            key = "long" if size in LONG else "scale"
            has[key] = round(has.get(key, 1) * factor, 3)
            return [f"The {called} {'are' if called.endswith('s') else 'is'} {size}"]
        if what:
            return [f"There is no {called} to change"]
        if design["scheme"] == "body" and size in LONG | {"wider", "narrower"}:
            key = "squeeze" if size in {"wider", "narrower"} else "stretch"
            design[key] = round(design.get(key, 1) * factor, 3)
            return [f"The body is {size}"]
        design["size_mm"] *= factor
        return [f"The whole object is {size}: about {design['size_mm'] / 1000:.2f} m"]
    if size_said and not what:
        design["size_mm"] = size_said
        return [f"The size is now {size_said / 1000:g} m"]
    if (colour or material) and glows and not (what and has and what not in {"lights", "core"}) and colour in GLOWS:
        design["glow"] = colour
        return [f"The light is now {colour}"]
    if colour or material:
        if has:
            has.pop("colour", None), has.pop("material", None)
            has.update({**({"colour": colour} if colour else {}), **({"material": material} if material else {})})
            return [f"The {called} {'are' if called.endswith('s') else 'is'} now {' '.join(filter(None, (colour, material)))}"]
        if what:
            return [f"There is no {called} to change"]
        design["skin"] = finish(material, colour if colour != material else "") or design["skin"]
        if design["skin"].partition("#")[0] in {"titanium", "steel", "brass", "copper", "gold", "gunmetal", "chrome", "aluminium"}:
            design["metal"] = design["skin"]
        return [f"The object is now {' '.join(dict.fromkeys(filter(None, (colour, material))))}"]
    if what and count:
        if has is None:
            design["features"].append({"what": what, "asked": [called], "count": count})
        else:
            has["count"] = min(count, MOST.get(what, 1))
        return [f"Now {min(count, MOST.get(what, 1))} {called}"]
    return []


USUAL = {"rings": 3, "arms": 2, "legs": 4, "wheels": 4, "wings": 2, "rotors": 4, "thrusters": 2, "masts": 2, "jets": 2, "tanks": 2, "lights": 2, "solar": 2, "speaker": 2, "gears": 3, "pipes": 3, "columns": 6, "hydraulics": 2}


def _meant(design: dict, text: str, stopped) -> str:
    """The AI puts an unusual request into one of the sentences that FORM follows."""
    schema = {"type": "object", "properties": {"action": {"type": "string", "enum": ["add", "remove", "make bigger", "make smaller", "make longer", "make shorter", "change colour", "none"]}, "part": {"type": "string", "enum": [*COUNTED.values(), *[what for what in KINDS if what not in COUNTED], "whole object"]}, "colour": {"type": "string", "enum": ["", *COLOURS]}}, "required": ["action", "part", "colour"]}
    answer = thinkers.choose("You turn a request about a 3D object into one action. Answer only with JSON.", f"Object: {design['name']}\nIt has: {', '.join(understood(design))}\nRequest: {text}", schema, 60, stopped)
    action, part = (answer or {}).get("action", "none"), (answer or {}).get("part", "")
    if action == "none" or not part:
        return ""
    part = {"thrusters": "thrusters", "engines": "thrusters", "boom": "crane arm", "solar": "solar panels", "deckhouse": "wheelhouse", "camera": "camera", "backrest": "backrest", "dish": "dish", "crate": "cargo box", "winch": "winch"}.get(part, part)
    thing = "it" if part == "whole object" else f"the {part}"
    return {"add": f"add {part}", "remove": f"remove {thing}", "change colour": f"paint {thing} {answer.get('colour')}"}.get(action) or f"make {thing} {action.split()[1]}"


# ---- What was asked, and what is really there

def checked(design: dict, parts: list[dict]) -> dict:
    """Compares the finished parts with the design, so FORM never says that something is there when it is not."""
    asked, made = [], 0
    for wish in design["features"]:
        mine = [part for part in parts if part["wish"] == wish["what"]]
        wanted = wish.get("fewer") or wish.get("count") or 1
        label = ", ".join(wish["asked"]) or wish["what"]
        there = bool(mine) and not wish.get("fewer")
        made += there
        asked.append({"asked": label, "built": there, "parts": len(mine), **({"note": f"{wanted} were asked for, and FORM can draw {wish['count']}"} if wish.get("fewer") else {}), **({"usual": True} if not wish["asked"] else {})})
    left_out = [*design["cannot"], *[f"“{word}”: FORM did not know what to build for this word" for word in design["unknown"]]]
    return {"asked": asked, "built": made, "of": len(asked), "left_out": left_out, "complete": made == len(asked) and not left_out}
