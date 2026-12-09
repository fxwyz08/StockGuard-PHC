"""FastAPI routes: health, network, simulate, copilot, and order export."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from functools import lru_cache

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse, PlainTextResponse

from src.agent.copilot import CopilotEngine
from src.config import get_settings
from src.engine.forecaster import (
    load_dataset,
    network_risk_summary,
    simulate,
)
from src.models.schemas import (
    CopilotQueryRequest,
    CopilotQueryResponse,
    HealthResponse,
    MedicineForecast,
    NetworkEdge,
    NetworkMedicineSummary,
    NetworkNode,
    NetworkResponse,
    RiskLevel,
    SimulateRequest,
    SimulationParams,
)

router = APIRouter()


@lru_cache(maxsize=1)
def get_copilot() -> CopilotEngine:
    return CopilotEngine(get_settings())


# ---------------------------------------------------------------------------
# Health & network
# ---------------------------------------------------------------------------


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    settings = get_settings()
    dataset = load_dataset()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.version,
        llm_mode=settings.llm_mode,
        dataset={
            "phcs": len(dataset.phcs),
            "medicines": len(dataset.medicines),
            "inventory_items": len(dataset.inventory),
            "batches": sum(len(i.batches) for i in dataset.inventory),
            "transit_links": len(dataset.transit_links),
        },
    )


@router.get("/api/v1/network", response_model=NetworkResponse)
def network() -> NetworkResponse:
    dataset = load_dataset()
    risk = network_risk_summary(dataset)

    nodes = [
        NetworkNode(
            phc_id=p.phc_id,
            name=p.name,
            latitude=p.latitude,
            longitude=p.longitude,
            elevation_m=p.elevation_m,
            cold_chain_capacity=p.cold_chain_capacity,
            risk_counts=risk.get(p.phc_id, {}),
        )
        for p in dataset.phcs
    ]
    edges = [
        NetworkEdge(
            from_phc=link.from_phc,
            to_phc=link.to_phc,
            distance_km=link.distance_km,
            transit_hours=link.transit_hours,
            route_condition=link.route_condition,
        )
        for link in dataset.transit_links
    ]
    medicines = [
        NetworkMedicineSummary(
            medicine_id=m.medicine_id,
            name=m.name,
            category=m.category,
            cold_chain_required=m.cold_chain_required,
            unit=m.unit,
        )
        for m in dataset.medicines
    ]
    categories = sorted({m.category for m in dataset.medicines})

    return NetworkResponse(
        nodes=nodes,
        edges=edges,
        medicines=medicines,
        categories=categories,
        simulation_defaults=dataset.simulation_defaults,
    )


# ---------------------------------------------------------------------------
# Simulation & copilot
# ---------------------------------------------------------------------------


@router.post("/api/v1/simulate")
def simulate_endpoint(request: SimulateRequest):
    params = SimulationParams.model_validate(request.model_dump())
    return simulate(params)


@router.post("/api/v1/copilot/query", response_model=CopilotQueryResponse)
def copilot_query(request: CopilotQueryRequest) -> CopilotQueryResponse:
    return get_copilot().handle_query(request.query)


# ---------------------------------------------------------------------------
# Orders export
# ---------------------------------------------------------------------------


def _critical_forecasts(result) -> list[MedicineForecast]:
    return [
        f for f in result.forecasts
        if f.risk_level in (RiskLevel.CRITICAL, RiskLevel.WARNING)
    ]


@router.get("/api/v1/orders/export")
def export_orders(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    surge_multiplier: float = Query(default=1.0, ge=0.0, le=20.0),
    route_delay_days: int = Query(default=0, ge=0, le=60),
    affected_category: str | None = Query(default=None, max_length=64),
    cold_chain_outage: bool = Query(default=False),
    phc_id: str | None = Query(default=None, max_length=64),
):
    """Export emergency procurement + inter-clinic transfer manifests."""
    params = SimulationParams(
        surge_multiplier=surge_multiplier,
        route_delay_days=route_delay_days,
        affected_category=affected_category,
        cold_chain_outage=cold_chain_outage,
        phc_id=phc_id,
    )
    result = simulate(params)

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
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
                "recommended_action": f.recommended_action,
            }
            for f in _critical_forecasts(result)
        ],
    }

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "doc_type", "source_phc", "target_phc", "medicine_id", "medicine_name",
            "quantity_units", "unit", "estimated_transit_hours", "cold_chain_alert", "reason",
        ])
        for t in result.transfers:
            writer.writerow([
                "transfer", t.source_phc, t.target_phc, t.medicine_id, t.medicine_name,
                t.transfer_quantity, t.unit, t.estimated_transit_hours,
                t.cold_chain_alert, t.reason,
            ])
        for p in result.procurements:
            writer.writerow([
                "procurement", "", p.phc_id, p.medicine_id, p.medicine_name,
                p.quantity_units, p.unit, "", "", p.reason,
            ])
        return PlainTextResponse(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=stockguard_orders.csv"},
        )

    return JSONResponse(
        content=manifest,
        headers={"Content-Disposition": "attachment; filename=stockguard_orders.json"},
    )
