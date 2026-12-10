"""Deterministic keyword/intent parser for copilot field reports.

Used whenever live Gemini extraction is unavailable (no API key, forced
fallback, or provider failure) so functionality is never lost. Produces
identical :class:`SimulationParams` structure to the live path.
"""

from __future__ import annotations

import re

from src.models.schemas import SimulationParams

_PHC_PATTERNS = [
    (re.compile(r"north[\s\-]?hill|\bnorth\b", re.I), "PHC-North-Hill"),
    (re.compile(r"river[\s\-]?valley|\bvalley\b", re.I), "PHC-River-Valley"),
    (re.compile(r"central[\s\-]?(hub)?|\bhub\b", re.I), "PHC-Central-Hub"),
]

# (category, regex) — first matching category wins.
_CATEGORY_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "rehydration",
        re.compile(r"diarrh\w*|\bors\b|oral rehydration|dehydrat\w*|zinc|stool|watery", re.I),
    ),
    ("antimalarial", re.compile(r"malaria|plasmodium|antimalarial", re.I)),
    (
        "analgesic_antipyretic",
        re.compile(r"dengue|paracetamol|\bfever\b|pyrexia|\bpain\b", re.I),
    ),
    (
        "respiratory",
        re.compile(r"respiratory|asthma|\bcopd\b|breath\w*|salbutamol|inhaler|influenza", re.I),
    ),
    (
        "maternal_emergency",
        re.compile(
            r"maternal|obstetric|\blabou?r\b|delivery|antenatal|postpartum|oxytocin|magnesium",
            re.I,
        ),
    ),
    ("endocrine", re.compile(r"diabet\w*|insulin|endocrine|metformin", re.I)),
    ("cardiovascular", re.compile(r"hypertension|cardiac|heart|amlodipine|\bbp\b", re.I)),
    ("tb", re.compile(r"\btb\b|tuberculosis|isoniazid", re.I)),
    ("antiviral", re.compile(r"\bhiv\b|antiretroviral|\bart\b|tenofovir", re.I)),
    ("anthelmintic", re.compile(r"worm|deworm|albendazole|helminth", re.I)),
    (
        "antibiotic",
        re.compile(
            r"antibiotic|infection|sepsis|pneumonia|typhoid|amoxicillin|ceftriaxone|doxycycline",
            re.I,
        ),
    ),
    ("emergency", re.compile(r"anaphylaxis|epinephrine|adrenaline", re.I)),
]

_WORD_MULTIPLIERS = {
    "double": 2.0,
    "doubled": 2.0,
    "twice": 2.0,
    "triple": 3.0,
    "tripled": 3.0,
    "thrice": 3.0,
    "quadruple": 4.0,
    "quadrupled": 4.0,
    "half": 0.5,
    "halved": 0.5,
}

_NUMERIC_MULT_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:x\b|×|times\b|fold\b)", re.I)
_OUTBREAK_RE = re.compile(
    r"spike|surge|outbreak|epidemic|soar\w*|jumps?|rises?|soared|surged|peaked|climb\w*",
    re.I,
)
_DELAY_CONTEXT_RE = re.compile(
    r"(?:delay\w*|late|held|postpone\w*|flood\w*|blocked|disrupt\w*|stranded)[^.]{0,40}?(\d+)[\s\-]*days?",
    re.I,
)
_DELAY_AFTER_RE = re.compile(r"(\d+)[\s\-]*days?[^.]{0,25}?(?:delay|late|hold)", re.I)
_COLD_CHAIN_RE = re.compile(
    r"cold[\s\-]?chain|fridge|refrigerat\w*|power\s*(?:cut|outage|fail\w*)|generator|cooler|spoiled",
    re.I,
)


def fallback_parse(text: str) -> SimulationParams:
    """Extract SimulationParams from free text using deterministic rules.

    Recognizes PHC names, medicine categories, numeric/word multipliers,
    supply-truck delays (``5 days``, ``5-day``), and cold-chain outage
    language. Always returns a valid params object — never raises.

    Args:
        text: Sanitized user query (already length-capped).

    Returns:
        Best-effort :class:`SimulationParams`; defaults when nothing matches.
    """
    phc_id: str | None = None
    for pattern, pid in _PHC_PATTERNS:
        if pattern.search(text):
            phc_id = pid
            break

    category: str | None = None
    for cat, pattern in _CATEGORY_PATTERNS:
        if pattern.search(text):
            category = cat
            break

    surge = 1.0
    m = _NUMERIC_MULT_RE.search(text)
    if m:
        surge = float(m.group(1))
    else:
        lowered = text.lower()
        for word, mult in _WORD_MULTIPLIERS.items():
            if re.search(rf"\b{word}\b", lowered):
                surge = mult
                break
        else:
            if _OUTBREAK_RE.search(text) and category:
                surge = 2.0

    route_delay = 0
    m = _DELAY_CONTEXT_RE.search(text) or _DELAY_AFTER_RE.search(text)
    if m:
        route_delay = int(m.group(1))

    outage = bool(_COLD_CHAIN_RE.search(text))

    return SimulationParams(
        surge_multiplier=surge,
        route_delay_days=route_delay,
        affected_category=category,
        cold_chain_outage=outage,
        phc_id=phc_id,
    )
