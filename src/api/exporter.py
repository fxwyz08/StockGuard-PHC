"""Order-manifest export: JSON download or CSV order sheet."""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime

from fastapi.responses import JSONResponse, PlainTextResponse

from src.engine.forecaster import simulate
from src.models.schemas import (
    MedicineForecast,
    RiskLevel,
    SimulationParams,
    SimulationResult,
)


def _critical_forecasts(result: SimulationResult) -> list[MedicineForecast]:
    """Forecasts at WARNING or CRITICAL risk, for manifest export."""
    return [f for f in result.forecasts if f.risk_level in (RiskLevel.CRITICAL, RiskLevel.WARNING)]


def build_manifest(result: SimulationResult) -> dict:
    """Assemble the JSON-serializable order manifest for a simulation."""
    return {
        "generated_at": datetime.now(UTC).isoformat(),
        "scenario": result.params.model_dump(mode="json"),
        "summary": result.summary,
        "transfers": [t.model_dump(mode="json") for t in result.transfers],
        "procurements": [p.model_dump(mode="json") for p in result.procurements],
        "at_risk_items": [
            {
                "phc_id": f.phc_id,
                "medicine_id": f.medicine_id,
                "medicine_name": f.medicine_name,
                "risk_level": f.risk_level.value,
                "days_of_stock_remaining": f.days_of_stock_remaining,
                "predicted_stockout_date": (
                    f.predicted_stockout_date.isoformat() if f.predicted_stockout_date else None
                ),
                "order_by_date": f.order_by_date.isoformat() if f.order_by_date else None,
                "root_cause": f.root_cause,
                "recommended_action": f.recommended_action,
            }
            for f in _critical_forecasts(result)
        ],
    }


def manifest_csv(result: SimulationResult) -> str:
    """Render transfers + procurements as a CSV order sheet."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "doc_type",
            "source_phc",
            "target_phc",
            "medicine_id",
            "medicine_name",
            "quantity_units",
            "unit",
            "estimated_transit_hours",
            "distance_km",
            "route_condition",
            "cold_chain_alert",
            "reason",
        ]
    )
    for t in result.transfers:
        writer.writerow(
            [
                "transfer",
                t.source_phc,
                t.target_phc,
                t.medicine_id,
                t.medicine_name,
                t.transfer_quantity,
                t.unit,
                t.estimated_transit_hours,
                t.distance_km,
                t.route_condition,
                t.cold_chain_alert,
                t.reason,
            ]
        )
    for p in result.procurements:
        writer.writerow(
            [
                "procurement",
                "",
                p.phc_id,
                p.medicine_id,
                p.medicine_name,
                p.quantity_units,
                p.unit,
                "",
                "",
                "",
                "",
                p.reason,
            ]
        )
    return buf.getvalue()


def export_orders(params: SimulationParams, format: str) -> JSONResponse | PlainTextResponse:
    """Run the simulation and return the requested manifest format.

    Args:
        params: Scenario parameters for the simulation.
        format: ``"json"`` or ``"csv"``.

    Returns:
        A downloadable ``JSONResponse`` or CSV ``PlainTextResponse``.
    """
    result = simulate(params)

    if format == "csv":
        return PlainTextResponse(
            content=manifest_csv(result),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=stockguard_orders.csv"},
        )

    return JSONResponse(
        content=build_manifest(result),
        headers={"Content-Disposition": "attachment; filename=stockguard_orders.json"},
    )
