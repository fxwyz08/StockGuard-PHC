"""FastAPI routes: health, network, simulate, copilot, and order export."""

from __future__ import annotations

from functools import lru_cache

from fastapi import APIRouter, Query, Response

from src.agent.copilot import CopilotEngine
from src.api.exporter import export_orders
from src.config import get_settings
from src.engine.forecaster import (
    load_dataset,
    network_risk_summary,
    simulate,
)
from src.models.api import (
    CopilotQueryRequest,
    CopilotQueryResponse,
    HealthResponse,
    NetworkEdge,
    NetworkMedicineSummary,
    NetworkNode,
    NetworkResponse,
    SimulateRequest,
)
from src.models.schemas import SimulationParams, SimulationResult

router = APIRouter()


@lru_cache(maxsize=1)
def get_copilot() -> CopilotEngine:
    return CopilotEngine(get_settings())


# ---------------------------------------------------------------------------
# Health & network
# ---------------------------------------------------------------------------


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Liveness probe with dataset stats and copilot mode."""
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
    """PHC nodes, transit edges, medicine catalog, and baseline risk counts."""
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
def simulate_endpoint(request: SimulateRequest) -> SimulationResult:
    """Run a deterministic what-if simulation for the given scenario."""
    params = SimulationParams.model_validate(request.model_dump())
    return simulate(params)


@router.post("/api/v1/copilot/query", response_model=CopilotQueryResponse)
def copilot_query(request: CopilotQueryRequest) -> CopilotQueryResponse:
    """Natural-language field report -> parsed scenario -> simulation."""
    return get_copilot().handle_query(request.query)


# ---------------------------------------------------------------------------
# Orders export
# ---------------------------------------------------------------------------


@router.get("/api/v1/orders/export")
def export_orders_endpoint(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    surge_multiplier: float = Query(default=1.0, ge=0.0, le=20.0),
    route_delay_days: int = Query(default=0, ge=0, le=60),
    affected_category: str | None = Query(default=None, max_length=64),
    cold_chain_outage: bool = Query(default=False),
    phc_id: str | None = Query(default=None, max_length=64),
) -> Response:
    """Export emergency procurement + inter-clinic transfer manifests.

    Runs the simulation for the requested scenario, then serializes
    transfers, procurement orders, and at-risk items as a downloadable
    JSON manifest or CSV order sheet.

    Returns:
        ``JSONResponse`` for ``format=json``, ``PlainTextResponse`` CSV
        attachment for ``format=csv``.
    """
    params = SimulationParams(
        surge_multiplier=surge_multiplier,
        route_delay_days=route_delay_days,
        affected_category=affected_category,
        cold_chain_outage=cold_chain_outage,
        phc_id=phc_id,
    )
    return export_orders(params, format)
