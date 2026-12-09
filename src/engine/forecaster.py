"""Deterministic stockout forecasting for the StockGuard PHC network.

All inventory arithmetic is pure, typed Python + NumPy. The LLM copilot never
performs math itself — it only extracts parameters that flow through here.
"""

from __future__ import annotations

import json
from datetime import date
from functools import lru_cache
from pathlib import Path

import numpy as np

from src.config import get_settings
from src.engine.optimizer import optimize_network
from src.models.schemas import (
    BatchForecast,
    InventoryItem,
    Medicine,
    MedicineForecast,
    NetworkDataset,
    PHC,
    RiskLevel,
    SimulationParams,
    SimulationResult,
)

# DoSR is capped so zero-burn medicines serialize as finite JSON.
DOSR_CAP = 99999.0

_REPO_ROOT = Path(__file__).resolve().parents[2]


# ---------------------------------------------------------------------------
# Dataset loading (cached for process lifetime)
# ---------------------------------------------------------------------------


@lru_cache(maxsize=1)
def load_dataset(dataset_path: str | None = None) -> NetworkDataset:
    """Load and validate the PHC network dataset exactly once."""
    settings = get_settings()
    path = Path(dataset_path) if dataset_path else _REPO_ROOT / settings.dataset_path
    if not path.is_absolute():
        path = _REPO_ROOT / path
    raw = json.loads(path.read_text(encoding="utf-8"))
    return NetworkDataset.model_validate(raw)


# ---------------------------------------------------------------------------
# Index helpers
# ---------------------------------------------------------------------------


def _medicines_by_id(dataset: NetworkDataset) -> dict[str, Medicine]:
    return dataset.medicine_map()


def _phcs_by_id(dataset: NetworkDataset) -> dict[str, PHC]:
    return dataset.phc_map()


def _inventory_index(dataset: NetworkDataset) -> dict[tuple[str, str], InventoryItem]:
    return dataset.inventory_map()


# ---------------------------------------------------------------------------
# Core forecast math
# ---------------------------------------------------------------------------


def surge_for(medicine: Medicine, item: InventoryItem, params: SimulationParams) -> float:
    """Surge multiplier applying to this item under the simulation params.

    When ``phc_id`` is set, the surge is scoped to that clinic only; when
    ``affected_category`` is set, only medicines in that category surge.
    """
    if params.phc_id is not None and item.phc_id != params.phc_id:
        return 1.0
    if params.affected_category is not None and medicine.category != params.affected_category:
        return 1.0
    return params.surge_multiplier


def outage_active(medicine: Medicine, item: InventoryItem, params: SimulationParams) -> bool:
    """Cold-chain outage applies to cold-chain medicines at the scoped PHC(s)."""
    if not params.cold_chain_outage or not medicine.cold_chain_required:
        return False
    return params.phc_id is None or item.phc_id == params.phc_id


def supplier_lead_days(medicine: Medicine, item: InventoryItem) -> int:
    return item.supplier_lead_time_days or medicine.supplier_lead_time_days


def classify_risk(dosr: float, lead_eff: float, buffer: int) -> RiskLevel:
    """CRITICAL: DoSR <= lead time. WARNING: within lead+buffer. Else HEALTHY."""
    if dosr <= lead_eff:
        return RiskLevel.CRITICAL
    if dosr <= lead_eff + buffer:
        return RiskLevel.WARNING
    return RiskLevel.HEALTHY


_STATUS_LABELS = {
    RiskLevel.CRITICAL: "Stockout expected before next delivery",
    RiskLevel.WARNING: "Thin buffer — stockout risk within safety window",
    RiskLevel.HEALTHY: "Stock levels adequate",
}

_ACTIONS = {
    RiskLevel.CRITICAL: "Escalate immediately: arrange emergency inter-PHC transfer or expedited procurement.",
    RiskLevel.WARNING: "Expedite reordering; consider pre-positioning stock via neighbor PHC.",
    RiskLevel.HEALTHY: "No action required; continue routine FEFO dispensing.",
}


def _forecast_batches(
    item: InventoryItem,
    burn_eff: float,
    as_of: date,
    outage: bool,
) -> tuple[list[BatchForecast], int, int]:
    """Return (batch forecasts FEFO-ordered, valid_units, quarantined_units)."""
    forecasts: list[BatchForecast] = []
    usable_qtys: list[int] = []
    quarantined = 0

    for batch in sorted(item.batches, key=lambda b: b.expiry_date):
        days_to_expiry = (batch.expiry_date - as_of).days
        usable = True
        reason: str | None = None

        if days_to_expiry <= 0:
            usable = False
            reason = "expired_quarantined"
        elif outage and batch.cold_chain_required:
            usable = False
            reason = "cold_chain_outage"

        days_of_supply = batch.quantity_units / burn_eff if burn_eff > 0 else DOSR_CAP
        wastage = usable and days_to_expiry < days_of_supply

        if usable:
            usable_qtys.append(batch.quantity_units)
        else:
            quarantined += batch.quantity_units

        forecasts.append(
            BatchForecast(
                batch_id=batch.batch_id,
                quantity_units=batch.quantity_units,
                expiry_date=batch.expiry_date,
                days_to_expiry=days_to_expiry,
                usable=usable,
                unusable_reason=reason,
                fefo_wastage_risk=wastage,
                days_of_supply=round(days_of_supply, 2) if burn_eff > 0 else None,
            )
        )

    valid_units = int(np.sum(np.asarray(usable_qtys, dtype=np.int64))) if usable_qtys else 0
    return forecasts, valid_units, quarantined


def forecast_item(
    dataset: NetworkDataset,
    item: InventoryItem,
    medicine: Medicine,
    phc: PHC,
    params: SimulationParams,
    as_of: date,
    safety_buffer: int,
) -> MedicineForecast:
    """Deterministic forecast for one medicine at one PHC."""
    surge = surge_for(medicine, item, params)
    outage = outage_active(medicine, item, params)
    burn_base = item.daily_dispensing_rate
    burn_eff = burn_base * surge

    batches, valid_units, quarantined = _forecast_batches(item, burn_eff, as_of, outage)

    dosr = valid_units / burn_eff if burn_eff > 0 else DOSR_CAP
    dosr = min(dosr, DOSR_CAP)

    lead_eff = supplier_lead_days(medicine, item) + params.route_delay_days
    risk = classify_risk(dosr, lead_eff, safety_buffer)

    action = _ACTIONS[risk]
    if outage:
        action = (
            "COLD-CHAIN OUTAGE: cold-chain stock is non-viable. "
            + action
            + " Move stock to a powered facility within "
            + f"{dataset.simulation_defaults.cold_chain_transfer_window_hours:g}h or expect total loss."
        )

    return MedicineForecast(
        phc_id=phc.phc_id,
        phc_name=phc.name,
        medicine_id=medicine.medicine_id,
        medicine_name=medicine.name,
        category=medicine.category,
        unit=medicine.unit,
        cold_chain_required=medicine.cold_chain_required,
        risk_level=risk,
        status_label=_STATUS_LABELS[risk],
        days_of_stock_remaining=round(dosr, 2),
        valid_units=valid_units,
        quarantined_units=quarantined,
        burn_rate_base=burn_base,
        surge_multiplier=surge,
        burn_rate_effective=round(burn_eff, 4),
        supplier_lead_time_days=supplier_lead_days(medicine, item),
        route_delay_days=params.route_delay_days,
        lead_time_effective_days=lead_eff,
        safety_buffer_days=safety_buffer,
        cold_chain_outage=outage,
        batches=batches,
        recommended_action=action,
    )


def compute_forecasts(
    dataset: NetworkDataset,
    params: SimulationParams,
    safety_buffer: int,
) -> list[MedicineForecast]:
    """Forecast every inventory item in the dataset."""
    meds = _medicines_by_id(dataset)
    phcs = _phcs_by_id(dataset)
    as_of = params.as_of or date.today()

    forecasts: list[MedicineForecast] = []
    for item in dataset.inventory:
        medicine = meds[item.medicine_id]
        phc = phcs[item.phc_id]
        forecasts.append(forecast_item(dataset, item, medicine, phc, params, as_of, safety_buffer))
    return forecasts


# ---------------------------------------------------------------------------
# Cached simulation entrypoint
# ---------------------------------------------------------------------------


@lru_cache(maxsize=256)
def _simulate_cached(
    as_of_iso: str,
    surge: float,
    category: str,
    route_delay: int,
    outage: bool,
    phc_id: str,
) -> SimulationResult:
    dataset = load_dataset()
    settings = get_settings()
    params = SimulationParams(
        surge_multiplier=surge,
        route_delay_days=route_delay,
        affected_category=category or None,
        cold_chain_outage=outage,
        phc_id=phc_id or None,
        as_of=date.fromisoformat(as_of_iso),
    )

    forecasts = compute_forecasts(dataset, params, settings.safety_buffer_days)
    transfers, procurements = optimize_network(
        dataset,
        forecasts,
        params,
        safety_buffer=settings.safety_buffer_days,
        surplus_horizon=settings.surplus_horizon_days,
        cold_chain_window_hours=settings.cold_chain_transfer_window_hours,
    )

    counts = {level.value: 0 for level in RiskLevel}
    for f in forecasts:
        counts[f.risk_level.value] += 1
    wastage = sum(1 for f in forecasts for b in f.batches if b.fefo_wastage_risk)

    return SimulationResult(
        as_of=params.as_of or date.today(),
        params=params,
        forecasts=forecasts,
        transfers=transfers,
        procurements=procurements,
        summary={
            "total_items": len(forecasts),
            "risk_counts": counts,
            "fefo_wastage_flags": wastage,
            "transfer_recommendations": len(transfers),
            "procurement_recommendations": len(procurements),
        },
    )


def simulate(params: SimulationParams) -> SimulationResult:
    """Run a cached deterministic simulation for the given parameters."""
    as_of = params.as_of or date.today()
    result = _simulate_cached(
        as_of_iso=as_of.isoformat(),
        surge=params.surge_multiplier,
        category=params.affected_category or "",
        route_delay=params.route_delay_days,
        outage=params.cold_chain_outage,
        phc_id=params.phc_id or "",
    )
    # Return a copy with the resolved params so callers see the effective as_of.
    return result.model_copy(update={"params": params.model_copy(update={"as_of": as_of})})


def network_risk_summary(dataset: NetworkDataset) -> dict[str, dict[str, int]]:
    """Baseline (no surge) risk counts per PHC for the /network endpoint."""
    params = SimulationParams()
    forecasts = compute_forecasts(dataset, params, get_settings().safety_buffer_days)
    summary: dict[str, dict[str, int]] = {p.phc_id: {"HEALTHY": 0, "WARNING": 0, "CRITICAL": 0} for p in dataset.phcs}
    for f in forecasts:
        summary[f.phc_id][f.risk_level.value] += 1
    return summary
