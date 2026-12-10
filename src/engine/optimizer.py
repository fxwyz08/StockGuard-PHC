"""Inter-PHC redistribution optimizer.

Matches CRITICAL/WARNING clinics against neighboring PHCs holding surplus
stock (DoSR beyond lead time + surplus horizon), respecting cold-chain
constraints and ranking donors by terrain-adjusted last-mile transit time.
Uncovered deficits become procurement orders with therapeutic-continuity
guidance for clinical coverage until stock arrives.
"""

from __future__ import annotations

import logging
import math

from src.constants import (
    CLINICAL_ALTERNATIVES,
    DEFAULT_CLINICAL_ALTERNATIVES,
    DEFAULT_TERRAIN_FACTOR,
    TERRAIN_FACTORS,
)
from src.models.schemas import (
    Medicine,
    MedicineForecast,
    NetworkDataset,
    ProcurementRecommendation,
    RiskLevel,
    SimulationParams,
    TransferRecommendation,
    TransitLink,
)

logger = logging.getLogger(__name__)

_NEEDS_ACTION = {RiskLevel.CRITICAL, RiskLevel.WARNING}


def link_between(dataset: NetworkDataset, source: str, target: str) -> TransitLink | None:
    """Return the directed transit link between two PHCs, if one exists.

    Args:
        dataset: The loaded network dataset.
        source: Origin ``phc_id``.
        target: Destination ``phc_id``.

    Returns:
        The matching :class:`TransitLink`, or ``None`` when no direct
        route is defined.
    """
    for link in dataset.transit_links:
        if link.from_phc == source and link.to_phc == target:
            return link
    return None


def transit_hours_between(dataset: NetworkDataset, source: str, target: str) -> float | None:
    """Raw transit hours from source PHC to target PHC (directed lookup)."""
    link = link_between(dataset, source, target)
    return link.transit_hours if link else None


def terrain_factor(route_condition: str) -> float:
    """Return the terrain multiplier for a route condition.

    Mountain/ghat and flood-prone roads are slower than their nominal
    transit hours suggest; unknown conditions get a conservative default.
    """
    return TERRAIN_FACTORS.get(route_condition, DEFAULT_TERRAIN_FACTOR)


def effective_transit_hours(link: TransitLink) -> float:
    """Terrain-adjusted transit hours used to rank donor reachability."""
    return link.transit_hours * terrain_factor(link.route_condition)


def _deficit_units(forecast: MedicineForecast) -> int:
    """Units needed to lift DoSR back to lead_time + safety_buffer."""
    target_units = forecast.burn_rate_effective * (
        forecast.lead_time_effective_days + forecast.safety_buffer_days
    )
    return max(0, math.ceil(target_units - forecast.valid_units))


def _donor_surplus_units(forecast: MedicineForecast, surplus_horizon: int) -> int:
    """Units a HEALTHY donor can release while keeping DoSR > lead + horizon.

    Per PRD FR-3 a neighbor counts as having excess stock only when
    ``DoSR > lead_time + surplus_horizon_days``.
    """
    floor_units = forecast.burn_rate_effective * (
        forecast.lead_time_effective_days + surplus_horizon
    )
    return max(0, int(forecast.valid_units - floor_units))


def _clinical_alternatives(medicine: Medicine) -> list[str]:
    """WHO-aligned therapeutic continuity options for a medicine category."""
    return CLINICAL_ALTERNATIVES.get(medicine.category, DEFAULT_CLINICAL_ALTERNATIVES)


def optimize_network(
    dataset: NetworkDataset,
    forecasts: list[MedicineForecast],
    params: SimulationParams,
    safety_buffer: int,
    surplus_horizon: int,
    cold_chain_window_hours: float,
) -> tuple[list[TransferRecommendation], list[ProcurementRecommendation]]:
    """Compute inter-PHC transfers and procurement orders for at-risk items.

    Donors are ranked by terrain-adjusted transit time (fastest reachable
    clinic first, surplus as tiebreak), so monsoon-degraded routes are
    deprioritized even when nominally quicker. Cold-chain viability still
    uses raw hours against the transfer window.

    Args:
        dataset: The loaded network dataset.
        forecasts: Per-item forecasts from the deterministic engine.
        params: Active simulation parameters.
        safety_buffer: Safety buffer days for deficit sizing.
        surplus_horizon: DoSR horizon a donor must keep after donating.
        cold_chain_window_hours: Max raw transit hours for cold-chain moves.

    Returns:
        ``(transfers, procurements)`` recommendation lists.
    """
    meds = dataset.medicine_map()
    phcs = dataset.phc_map()

    by_key = {(f.phc_id, f.medicine_id): f for f in forecasts}
    # Remaining releasable surplus per donor (consumed greedily across targets).
    donor_remaining: dict[tuple[str, str], int] = {}
    for f in forecasts:
        if f.risk_level is RiskLevel.HEALTHY and f.burn_rate_effective > 0:
            donor_remaining[(f.phc_id, f.medicine_id)] = _donor_surplus_units(f, surplus_horizon)

    transfers: list[TransferRecommendation] = []
    procurements: list[ProcurementRecommendation] = []

    targets = sorted(
        (f for f in forecasts if f.risk_level in _NEEDS_ACTION),
        key=lambda f: (f.risk_level is not RiskLevel.CRITICAL, f.days_of_stock_remaining),
    )

    for target in targets:
        medicine: Medicine = meds[target.medicine_id]
        need = _deficit_units(target)
        if need <= 0:
            continue

        # Candidate donors: healthy holders of the same medicine with surplus.
        donors = []
        for (phc_id, med_id), surplus in donor_remaining.items():
            if med_id != target.medicine_id or surplus <= 0 or phc_id == target.phc_id:
                continue
            donor_fc = by_key[(phc_id, med_id)]
            if donor_fc.risk_level is not RiskLevel.HEALTHY:
                continue
            link = link_between(dataset, phc_id, target.phc_id)
            if link is None:
                continue
            donor_phc = phcs[phc_id]
            if medicine.cold_chain_required:
                if not donor_phc.cold_chain_capacity:
                    continue
                # Viability window uses real elapsed hours, not terrain ETA.
                if link.transit_hours > cold_chain_window_hours:
                    continue
            donors.append((effective_transit_hours(link), link, phc_id, surplus))

        donors.sort(key=lambda d: (d[0], -d[3]))

        covered = 0
        for _eff_hours, link, donor_id, _surplus in donors:
            if covered >= need:
                break
            available = donor_remaining[(donor_id, target.medicine_id)]
            qty = min(available, need - covered)
            if qty <= 0:
                continue
            donor_remaining[(donor_id, target.medicine_id)] = available - qty
            covered += qty
            transfers.append(
                TransferRecommendation(
                    source_phc=donor_id,
                    target_phc=target.phc_id,
                    medicine_id=medicine.medicine_id,
                    medicine_name=medicine.name,
                    transfer_quantity=int(qty),
                    unit=medicine.unit,
                    estimated_transit_hours=link.transit_hours,
                    cold_chain_alert=medicine.cold_chain_required,
                    reason=(
                        f"{target.phc_name} {target.risk_level.value} on {medicine.name}: "
                        f"{target.status_label.lower()}."
                    ),
                    distance_km=link.distance_km,
                    route_condition=link.route_condition,
                    effective_transit_hours=effective_transit_hours(link),
                )
            )

        remaining = need - covered
        if remaining > 0:
            procurements.append(
                ProcurementRecommendation(
                    phc_id=target.phc_id,
                    medicine_id=medicine.medicine_id,
                    medicine_name=medicine.name,
                    quantity_units=int(remaining),
                    unit=medicine.unit,
                    reason=(
                        f"Emergency procurement: uncovered deficit after inter-PHC "
                        f"redistribution for {medicine.name} at {target.phc_name}."
                    ),
                    clinical_alternatives=_clinical_alternatives(medicine),
                )
            )
            logger.info(
                "Uncovered deficit: %s x%d at %s -> procurement + clinical alternatives",
                medicine.medicine_id,
                remaining,
                target.phc_id,
            )

    return transfers, procurements
