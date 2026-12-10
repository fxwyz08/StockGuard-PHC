"""Scalar risk-assessment helpers for the forecasting engine.

Pure functions covering surge scoping, cold-chain outage detection,
effective lead time, DoSR-based risk classification, root-cause
attribution, and preventive planning dates (stockout / order-by).
"""

from __future__ import annotations

from datetime import date, timedelta

from src.constants import (
    DOSR_CAP,
    ROOT_BASELINE_DEFICIT,
    ROOT_COLD_CHAIN_RISK,
    ROOT_EXPIRY_LOSS,
    ROOT_OUTBREAK_SURGE,
    ROOT_SUPPLIER_DELAY,
)
from src.models.schemas import (
    BatchForecast,
    InventoryItem,
    Medicine,
    RiskLevel,
    SimulationParams,
)


def surge_for(medicine: Medicine, item: InventoryItem, params: SimulationParams) -> float:
    """Return the surge multiplier applying to this item.

    Args:
        medicine: The medicine catalog entry.
        item: The inventory item (PHC × medicine).
        params: Active simulation parameters.

    Returns:
        ``params.surge_multiplier`` when the item is in scope
        (``phc_id`` and ``affected_category`` filters applied), else 1.0.
    """
    if params.phc_id is not None and item.phc_id != params.phc_id:
        return 1.0
    if params.affected_category is not None and medicine.category != params.affected_category:
        return 1.0
    return params.surge_multiplier


def outage_active(medicine: Medicine, item: InventoryItem, params: SimulationParams) -> bool:
    """Return True when a cold-chain outage quarantines this item's stock.

    Applies only to cold-chain-required medicines, scoped to ``phc_id``
    when the simulation targets a single clinic.
    """
    if not params.cold_chain_outage or not medicine.cold_chain_required:
        return False
    return params.phc_id is None or item.phc_id == params.phc_id


def supplier_lead_days(medicine: Medicine, item: InventoryItem) -> int:
    """Effective supplier lead time: item override wins over catalog default."""
    return item.supplier_lead_time_days or medicine.supplier_lead_time_days


def classify_risk(dosr: float, lead_eff: float, buffer: int) -> RiskLevel:
    """Classify stock risk from DoSR vs effective lead time.

    Args:
        dosr: Days of stock remaining at effective burn.
        lead_eff: Supplier lead + simulated route delay, in days.
        buffer: Safety buffer days appended to the lead time.

    Returns:
        ``CRITICAL`` when ``dosr <= lead_eff``, ``WARNING`` within
        ``lead_eff + buffer``, otherwise ``HEALTHY``.
    """
    if dosr <= lead_eff:
        return RiskLevel.CRITICAL
    if dosr <= lead_eff + buffer:
        return RiskLevel.WARNING
    return RiskLevel.HEALTHY


STATUS_LABELS = {
    RiskLevel.CRITICAL: "Stockout expected before next delivery",
    RiskLevel.WARNING: "Thin buffer — stockout risk within safety window",
    RiskLevel.HEALTHY: "Stock levels adequate",
}

ACTIONS = {
    RiskLevel.CRITICAL: (
        "Escalate immediately: arrange emergency inter-PHC transfer " "or expedited procurement."
    ),
    RiskLevel.WARNING: "Expedite reordering; consider pre-positioning stock via neighbor PHC.",
    RiskLevel.HEALTHY: "No action required; continue routine FEFO dispensing.",
}


def root_cause(
    risk: RiskLevel,
    surge: float,
    outage: bool,
    route_delay: int,
    batches: list[BatchForecast],
) -> str | None:
    """Attribute the dominant driver of an at-risk forecast.

    Returns ``None`` for HEALTHY items; otherwise one of the
    ``ROOT_*`` tags from :mod:`src.constants`, prioritized by clinical
    actionability (cold-chain loss > expiry wastage > surge > delay >
    baseline deficit).

    Args:
        risk: Classified risk level for the item.
        surge: Effective surge multiplier applied.
        outage: Whether a cold-chain outage quarantined stock.
        route_delay: Simulated supply-route delay in days.
        batches: FEFO-ordered batch forecasts for wastage signals.

    Returns:
        A ``ROOT_*`` constant string, or ``None`` when healthy.
    """
    if risk is RiskLevel.HEALTHY:
        return None
    if outage:
        return ROOT_COLD_CHAIN_RISK
    expiry_loss = any(
        b.fefo_wastage_risk or (not b.usable and b.unusable_reason == "expired_quarantined")
        for b in batches
    )
    if expiry_loss:
        return ROOT_EXPIRY_LOSS
    if surge > 1.0:
        return ROOT_OUTBREAK_SURGE
    if route_delay > 0:
        return ROOT_SUPPLIER_DELAY
    return ROOT_BASELINE_DEFICIT


def planning_dates(
    dosr: float,
    burn_eff: float,
    lead_eff: int,
    as_of: date,
) -> tuple[date | None, date | None]:
    """Return (predicted_stockout_date, order_by_date).

    Stockout is projected ``dosr`` days after ``as_of`` at the effective
    burn rate; the order-by deadline is that date minus the effective
    lead time — the last day a requisition can be raised and still
    arrive before shelves empty. Both are ``None`` for zero-burn items.

    Args:
        dosr: Days of stock remaining.
        burn_eff: Effective daily burn rate (0 = infinite stock).
        lead_eff: Effective lead time in days.
        as_of: Simulation date.

    Returns:
        ``(stockout_date, order_by_date)`` or ``(None, None)``.
    """
    if burn_eff <= 0 or dosr >= DOSR_CAP:
        return None, None
    stockout = as_of + timedelta(days=max(0, round(dosr)))
    return stockout, stockout - timedelta(days=lead_eff)
