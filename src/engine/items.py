"""Per-item forecast orchestration: FEFO batches -> DoSR -> risk -> planning.

Builds a :class:`MedicineForecast` for one inventory item by combining
the scalar helpers in :mod:`src.engine.risk` with batch-level FEFO
accounting. Dataset loading and the cached simulation entrypoint live
in :mod:`src.engine.forecaster`.
"""

from __future__ import annotations

from datetime import date

import numpy as np

from src.constants import DOSR_CAP
from src.engine.risk import (
    ACTIONS,
    STATUS_LABELS,
    classify_risk,
    outage_active,
    planning_dates,
    root_cause,
    supplier_lead_days,
    surge_for,
)
from src.models.schemas import (
    PHC,
    BatchForecast,
    InventoryItem,
    Medicine,
    MedicineForecast,
    NetworkDataset,
    SimulationParams,
)


def forecast_batches(
    item: InventoryItem,
    burn_eff: float,
    as_of: date,
    outage: bool,
) -> tuple[list[BatchForecast], int, int]:
    """Return (batch forecasts FEFO-ordered, valid_units, quarantined_units).

    Batches are sorted by earliest expiry (FEFO). A batch is unusable when
    expired (``expiry_date <= as_of``) or when a cold-chain outage hits a
    cold-chain-required batch. ``fefo_wastage_risk`` flags batches whose
    days-to-expiry is shorter than their days-of-supply at effective burn.

    Args:
        item: The inventory item with its batches.
        burn_eff: Effective daily burn rate.
        as_of: Simulation date.
        outage: Whether a cold-chain outage is active for this item.

    Returns:
        ``(forecasts, valid_units, quarantined_units)``.
    """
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
    """Compute the deterministic forecast for one medicine at one PHC.

    Applies surge-adjusted burn, FEFO batch filtering (expiry + cold-chain
    quarantine), DoSR/risk classification, preventive planning dates
    (stockout + order-by), and root-cause attribution.

    Args:
        dataset: The loaded network dataset.
        item: The inventory item being forecast.
        medicine: The medicine catalog entry.
        phc: The PHC the item belongs to.
        params: Active simulation parameters.
        as_of: Simulation date.
        safety_buffer: Days of safety buffer for WARNING classification.

    Returns:
        A fully populated :class:`MedicineForecast`.
    """
    surge = surge_for(medicine, item, params)
    outage = outage_active(medicine, item, params)
    burn_base = item.daily_dispensing_rate
    burn_eff = burn_base * surge

    batches, valid_units, quarantined = forecast_batches(item, burn_eff, as_of, outage)

    dosr = valid_units / burn_eff if burn_eff > 0 else DOSR_CAP
    dosr = min(dosr, DOSR_CAP)

    lead_eff = supplier_lead_days(medicine, item) + params.route_delay_days
    risk = classify_risk(dosr, lead_eff, safety_buffer)

    action = ACTIONS[risk]
    if outage:
        action = (
            "COLD-CHAIN OUTAGE: cold-chain stock is non-viable. "
            + action
            + " Move stock to a powered facility within "
            + f"{dataset.simulation_defaults.cold_chain_transfer_window_hours:g}h "
            + "or expect total loss."
        )

    stockout_date, order_by_date = planning_dates(dosr, burn_eff, lead_eff, as_of)

    return MedicineForecast(
        phc_id=phc.phc_id,
        phc_name=phc.name,
        medicine_id=medicine.medicine_id,
        medicine_name=medicine.name,
        category=medicine.category,
        unit=medicine.unit,
        cold_chain_required=medicine.cold_chain_required,
        risk_level=risk,
        status_label=STATUS_LABELS[risk],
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
        predicted_stockout_date=stockout_date,
        order_by_date=order_by_date,
        root_cause=root_cause(risk, surge, outage, params.route_delay_days, batches),
    )


def compute_forecasts(
    dataset: NetworkDataset,
    params: SimulationParams,
    safety_buffer: int,
) -> list[MedicineForecast]:
    """Forecast every inventory item in the dataset.

    Args:
        dataset: The loaded network dataset.
        params: Active simulation parameters.
        safety_buffer: Safety buffer days for risk classification.

    Returns:
        One :class:`MedicineForecast` per inventory item (PHC × medicine).
    """
    meds = dataset.medicine_map()
    phcs = dataset.phc_map()
    as_of = params.as_of or date.today()

    forecasts: list[MedicineForecast] = []
    for item in dataset.inventory:
        medicine = meds[item.medicine_id]
        phc = phcs[item.phc_id]
        forecasts.append(forecast_item(dataset, item, medicine, phc, params, as_of, safety_buffer))
    return forecasts
