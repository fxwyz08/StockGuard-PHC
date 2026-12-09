"""Pydantic v2 domain and API schemas for StockGuard PHC."""

from __future__ import annotations

import enum
from datetime import date
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


# ---------------------------------------------------------------------------
# Domain models (mirror data/phc_network.json)
# ---------------------------------------------------------------------------


class Batch(BaseModel):
    model_config = ConfigDict(frozen=True)

    batch_id: str
    quantity_units: int = Field(gt=0)
    expiry_date: date
    cold_chain_required: bool = False


class Medicine(BaseModel):
    model_config = ConfigDict(frozen=True)

    medicine_id: str
    name: str
    category: str
    form: str
    unit: str
    cold_chain_required: bool = False
    supplier_lead_time_days: int = Field(gt=0)
    who_eml: bool = True


class PHC(BaseModel):
    model_config = ConfigDict(frozen=True)

    phc_id: str
    name: str
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    elevation_m: float = 0.0
    cold_chain_capacity: bool = True
    notes: str = ""


class TransitLink(BaseModel):
    model_config = ConfigDict(frozen=True)

    from_phc: str
    to_phc: str
    distance_km: float = Field(gt=0)
    transit_hours: float = Field(gt=0)
    route_condition: str = "road"


class InventoryItem(BaseModel):
    model_config = ConfigDict(frozen=True)

    phc_id: str
    medicine_id: str
    daily_dispensing_rate: float = Field(ge=0)
    supplier_lead_time_days: Optional[int] = Field(default=None, gt=0)
    batches: tuple[Batch, ...] = ()


class SimulationDefaults(BaseModel):
    model_config = ConfigDict(frozen=True)

    safety_buffer_days: int = 3
    surplus_horizon_days: int = 14
    cold_chain_transfer_window_hours: float = 6.0


class NetworkDataset(BaseModel):
    model_config = ConfigDict(frozen=True)

    metadata: dict = Field(default_factory=dict)
    simulation_defaults: SimulationDefaults = Field(default_factory=SimulationDefaults)
    phcs: tuple[PHC, ...]
    medicines: tuple[Medicine, ...]
    transit_links: tuple[TransitLink, ...]
    inventory: tuple[InventoryItem, ...]

    def medicine_map(self) -> dict[str, Medicine]:
        return {m.medicine_id: m for m in self.medicines}

    def phc_map(self) -> dict[str, PHC]:
        return {p.phc_id: p for p in self.phcs}

    def inventory_map(self) -> dict[tuple[str, str], InventoryItem]:
        return {(i.phc_id, i.medicine_id): i for i in self.inventory}


# ---------------------------------------------------------------------------
# Forecasting outputs
# ---------------------------------------------------------------------------


class RiskLevel(str, enum.Enum):
    HEALTHY = "HEALTHY"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"


class BatchForecast(BaseModel):
    batch_id: str
    quantity_units: int
    expiry_date: date
    days_to_expiry: int
    usable: bool
    unusable_reason: Optional[str] = None
    fefo_wastage_risk: bool = False
    days_of_supply: Optional[float] = None


class MedicineForecast(BaseModel):
    phc_id: str
    phc_name: str
    medicine_id: str
    medicine_name: str
    category: str
    unit: str
    cold_chain_required: bool
    risk_level: RiskLevel
    status_label: str
    days_of_stock_remaining: float
    valid_units: int
    quarantined_units: int
    burn_rate_base: float
    surge_multiplier: float
    burn_rate_effective: float
    supplier_lead_time_days: int
    route_delay_days: int
    lead_time_effective_days: int
    safety_buffer_days: int
    cold_chain_outage: bool = False
    batches: list[BatchForecast] = Field(default_factory=list)
    recommended_action: str = ""


class TransferRecommendation(BaseModel):
    source_phc: str
    target_phc: str
    medicine_id: str
    medicine_name: str
    transfer_quantity: int
    unit: str
    estimated_transit_hours: float
    cold_chain_alert: bool = False
    reason: str = ""


class ProcurementRecommendation(BaseModel):
    phc_id: str
    medicine_id: str
    medicine_name: str
    quantity_units: int
    unit: str
    reason: str = ""


class SimulationParams(BaseModel):
    surge_multiplier: float = Field(default=1.0, ge=0.0, le=20.0)
    route_delay_days: int = Field(default=0, ge=0, le=60)
    affected_category: Optional[str] = None
    cold_chain_outage: bool = False
    phc_id: Optional[str] = None
    as_of: Optional[date] = None


class SimulationResult(BaseModel):
    as_of: date
    params: SimulationParams
    llm_mode: str = "deterministic"
    forecasts: list[MedicineForecast]
    transfers: list[TransferRecommendation]
    procurements: list[ProcurementRecommendation]
    summary: dict = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# API request/response models
# ---------------------------------------------------------------------------


class SimulateRequest(BaseModel):
    surge_multiplier: float = Field(default=1.0, ge=0.0, le=20.0)
    route_delay_days: int = Field(default=0, ge=0, le=60)
    affected_category: Optional[str] = Field(default=None, max_length=64)
    cold_chain_outage: bool = False
    phc_id: Optional[str] = Field(default=None, max_length=64)
    as_of: Optional[date] = None


class NetworkNode(BaseModel):
    phc_id: str
    name: str
    latitude: float
    longitude: float
    elevation_m: float
    cold_chain_capacity: bool
    risk_counts: dict[str, int] = Field(default_factory=dict)


class NetworkEdge(BaseModel):
    from_phc: str
    to_phc: str
    distance_km: float
    transit_hours: float
    route_condition: str


class NetworkMedicineSummary(BaseModel):
    medicine_id: str
    name: str
    category: str
    cold_chain_required: bool
    unit: str


class NetworkResponse(BaseModel):
    nodes: list[NetworkNode]
    edges: list[NetworkEdge]
    medicines: list[NetworkMedicineSummary]
    categories: list[str]
    simulation_defaults: SimulationDefaults


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    llm_mode: str
    dataset: dict


class CopilotQueryRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)


class CopilotQueryResponse(BaseModel):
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
    simulation: Optional[SimulationResult] = None
