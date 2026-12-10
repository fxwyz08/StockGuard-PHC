"""Shared engine constants for StockGuard PHC.

Centralizes every tunable threshold, terrain factor, and clinical-guidance
map so magic numbers never leak into engine or API code.
"""

from __future__ import annotations

# DoSR is capped so zero-burn medicines serialize as finite JSON.
DOSR_CAP = 99999.0

# Terrain-weighted routing: last-mile road conditions multiply raw transit
# hours when ranking candidate donor clinics (Paved=1.0 baseline).
TERRAIN_FACTORS: dict[str, float] = {
    "all_weather_road": 1.00,  # paved / all-weather
    "mountain_road": 1.35,  # hill / ghat terrain
    "hill_road": 1.35,
    "river_road_flood_prone": 1.50,  # monsoon-flood-prone lowland route
}
DEFAULT_TERRAIN_FACTOR = 1.20

# Root-cause attribution tags surfaced per at-risk SKU.
ROOT_OUTBREAK_SURGE = "OUTBREAK_SURGE"
ROOT_SUPPLIER_DELAY = "SUPPLIER_DELAY"
ROOT_EXPIRY_LOSS = "EXPIRY_LOSS"
ROOT_COLD_CHAIN_RISK = "COLD_CHAIN_RISK"
ROOT_BASELINE_DEFICIT = "BASELINE_DEFICIT"

# WHO-aligned therapeutic continuity guidance shown when inter-PHC
# redistribution cannot cover a deficit (keyed by medicine category).
CLINICAL_ALTERNATIVES: dict[str, list[str]] = {
    "rehydration": [
        "ORS + Zinc co-pack per WHO Plan C",
        "Severe dehydration: escalate to IV Ringer's Lactate",
    ],
    "antibiotic": [
        "Switch to therapeutic alternative per local antibiotic stewardship protocol",
        "Consider narrower-spectrum substitute if culture/sensitivity unavailable",
    ],
    "antimalarial": [
        "ACT alternative (e.g. artemether-lumefantrine) per national malaria program",
    ],
    "maternal_emergency": [
        "Magnesium sulfate alternative: IV phenytoin per obstetric emergency protocol",
        "Oxytocin substitute: ergometrine/misoprostol per facility protocol",
    ],
    "endocrine": [
        "Human insulin alternative: isophane/NPH per cold-chain capacity",
    ],
    "respiratory": [
        "Salbutamol alternative: ipratropium bromide or steroid inhaler per protocol",
    ],
    "cardiovascular": [
        "Amlodipine alternative: nitrendipine or ACE-inhibitor per BP protocol",
    ],
    "tb": [
        "Isoniazid substitute: fixed-dose RHZ combination per NTEP guidelines",
    ],
    "antiviral": [
        "Tenofovir alternative: zidovudine/lamivudine backbone per ART guidelines",
    ],
    "analgesic_antipyretic": [
        "Paracetamol alternative: ibuprofen (weight-banded) per pediatric protocol",
    ],
    "anthelmintic": [
        "Albendazole alternative: mebendazole per deworming protocol",
    ],
    "emergency": [
        "Epinephrine alternative: IV adrenaline per anaphylaxis protocol",
    ],
}
DEFAULT_CLINICAL_ALTERNATIVES = [
    "Escalate to district warehouse for same-molecule substitute",
    "Request emergency inter-district transfer via state medical supply corp",
]
