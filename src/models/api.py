"""FastAPI request/response schemas for StockGuard PHC.

These wrap the domain models in :mod:`src.models.schemas` with HTTP-level
validation bounds (query length caps, numeric ranges, enum patterns).
"""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field

from src.models.schemas import (
    ProcurementRecommendation,
    SimulationDefaults,
    SimulationParams,
    SimulationResult,
    TransferRecommendation,
)


class SimulateRequest(BaseModel):
    """POST /api/v1/simulate body — bounded what-if scenario parameters."""

    surge_multiplier: float = Field(default=1.0, ge=0.0, le=20.0)
    route_delay_days: int = Field(default=0, ge=0, le=60)
    affected_category: str | None = Field(default=None, max_length=64)
    cold_chain_outage: bool = False
    phc_id: str | None = Field(default=None, max_length=64)
    as_of: date | None = None


class NetworkNode(BaseModel):
    """PHC node for frontend network visualizations."""

    phc_id: str
    name: str
    latitude: float
    longitude: float
    elevation_m: float
    cold_chain_capacity: bool
    risk_counts: dict[str, int] = Field(default_factory=dict)


class NetworkEdge(BaseModel):
    """Directed transit link between two PHCs."""

    from_phc: str
    to_phc: str
    distance_km: float
    transit_hours: float
    route_condition: str


class NetworkMedicineSummary(BaseModel):
    """Catalog entry exposed to the frontend medicine picker."""

    medicine_id: str
    name: str
    category: str
    cold_chain_required: bool
    unit: str


class NetworkResponse(BaseModel):
    """GET /api/v1/network payload — nodes, edges, catalog, defaults."""

    nodes: list[NetworkNode]
    edges: list[NetworkEdge]
    medicines: list[NetworkMedicineSummary]
    categories: list[str]
    simulation_defaults: SimulationDefaults


class HealthResponse(BaseModel):
    """GET /health payload — liveness, version, mode, dataset stats."""

    status: str
    service: str
    version: str
    llm_mode: str
    dataset: dict


class CopilotQueryRequest(BaseModel):
    """POST /api/v1/copilot/query body — bounded natural-language input."""

    query: str = Field(min_length=1, max_length=500)


class CopilotQueryResponse(BaseModel):
    """Copilot response: parsed params, summary, actions, full simulation."""

    mode: str
    query_sanitized: str
    injection_flagged: bool
    parsed_params: SimulationParams
    summary_text: str
    actions: list[str]
    transfers: list[TransferRecommendation]
    procurements: list[ProcurementRecommendation]
    critical_count: int
    warning_count: int
    simulation: SimulationResult | None = None
