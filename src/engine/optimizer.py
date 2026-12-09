"""Inter-PHC redistribution optimizer.

Matches CRITICAL/WARNING clinics against neighboring PHCs holding surplus
stock (DoSR beyond lead time + surplus horizon), respecting cold-chain
constraints, and emits procurement recommendations for uncovered deficits.
"""

from __future__ import annotations

import math

from src.models.schemas import (
    Medicine,
    MedicineForecast,
    NetworkDataset,
    ProcurementRecommendation,
    RiskLevel,
    SimulationParams,
    TransferRecommendation,
)

_NEEDS_ACTION = {RiskLevel.CRITICAL, RiskLevel.WARNING}


def transit_hours_between(dataset: NetworkDataset, source: str, target: str) -> float | None:
    """Transit hours from source PHC to target PHC (directed link lookup)."""
    for link in dataset.transit_links:
        if link.from_phc == source and link.to_phc == target:
            return link.transit_hours
    return None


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


def optimize_network(
    dataset: NetworkDataset,
    forecasts: list[MedicineForecast],
    params: SimulationParams,
    safety_buffer: int,
    surplus_horizon: int,
    cold_chain_window_hours: float,
) -> tuple[list[TransferRecommendation], list[ProcurementRecommendation]]:
    """Compute inter-PHC transfers and procurement orders for at-risk items."""
    meds = dataset.medicine_map()
    phcs = dataset.phc_map()

    by_key = {(f.phc_id, f.medicine_id): f for f in forecasts}
    # Remaining releasable surplus per donor (consumed greedily across targets).
    donor_remaining: dict[tuple[str, str], int] = {}
    for f in forecasts:
        if f.risk_level is RiskLevel.HEALTHY and f.burn_rate_effective > 0:
            donor_remaining[(f.phc_id, f.medicine_id)] = _donor_surplus_units(
                f, surplus_horizon
            )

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
            transit = transit_hours_between(dataset, phc_id, target.phc_id)
            if transit is None:
                continue
            donor_phc = phcs[phc_id]
            if medicine.cold_chain_required:
                if not donor_phc.cold_chain_capacity:
                    continue
                if transit > cold_chain_window_hours:
                    continue
            donors.append((transit, phc_id, surplus))

        donors.sort(key=lambda d: (d[0], -d[2]))

        covered = 0
        for transit, donor_id, _surplus in donors:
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
                    estimated_transit_hours=transit,
                    cold_chain_alert=medicine.cold_chain_required,
                    reason=(
                        f"{target.phc_name} {target.risk_level.value} on {medicine.name}: "
                        f"{target.status_label.lower()}."
                    ),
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
                )
            )

    return transfers, procurements
