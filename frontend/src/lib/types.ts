// TypeScript mirrors of the FastAPI contract (src/models/schemas.py).

export type RiskLevel = "HEALTHY" | "WARNING" | "CRITICAL";

export interface SimulationDefaults {
  safety_buffer_days: number;
  surplus_horizon_days: number;
  cold_chain_transfer_window_hours: number;
}

export interface PHCNode {
  phc_id: string;
  name: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  cold_chain_capacity: boolean;
  risk_counts: Record<string, number>;
}

export interface NetworkEdge {
  from_phc: string;
  to_phc: string;
  distance_km: number;
  transit_hours: number;
  route_condition: string;
}

export interface MedicineSummary {
  medicine_id: string;
  name: string;
  category: string;
  cold_chain_required: boolean;
  unit: string;
}

export interface NetworkResponse {
  nodes: PHCNode[];
  edges: NetworkEdge[];
  medicines: MedicineSummary[];
  categories: string[];
  simulation_defaults: SimulationDefaults;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  llm_mode: "live" | "fallback";
  dataset: Record<string, number>;
}

export interface BatchForecast {
  batch_id: string;
  quantity_units: number;
  expiry_date: string;
  days_to_expiry: number;
  usable: boolean;
  unusable_reason: string | null;
  fefo_wastage_risk: boolean;
  days_of_supply: number | null;
}

export interface MedicineForecast {
  phc_id: string;
  phc_name: string;
  medicine_id: string;
  medicine_name: string;
  category: string;
  unit: string;
  cold_chain_required: boolean;
  risk_level: RiskLevel;
  status_label: string;
  days_of_stock_remaining: number;
  valid_units: number;
  quarantined_units: number;
  burn_rate_base: number;
  surge_multiplier: number;
  burn_rate_effective: number;
  supplier_lead_time_days: number;
  route_delay_days: number;
  lead_time_effective_days: number;
  safety_buffer_days: number;
  cold_chain_outage: boolean;
  batches: BatchForecast[];
  recommended_action: string;
  predicted_stockout_date: string | null;
  order_by_date: string | null;
  root_cause: string | null;
}

export interface TransferRecommendation {
  source_phc: string;
  target_phc: string;
  medicine_id: string;
  medicine_name: string;
  transfer_quantity: number;
  unit: string;
  estimated_transit_hours: number;
  cold_chain_alert: boolean;
  reason: string;
  distance_km: number;
  route_condition: string;
  effective_transit_hours: number;
}

export interface ProcurementRecommendation {
  phc_id: string;
  medicine_id: string;
  medicine_name: string;
  quantity_units: number;
  unit: string;
  reason: string;
  clinical_alternatives: string[];
}

export interface SimulationParams {
  surge_multiplier?: number;
  route_delay_days?: number;
  affected_category?: string | null;
  cold_chain_outage?: boolean;
  phc_id?: string | null;
  as_of?: string | null;
}

export interface SimulationResult {
  as_of: string;
  params: SimulationParams;
  forecasts: MedicineForecast[];
  transfers: TransferRecommendation[];
  procurements: ProcurementRecommendation[];
  summary: {
    total_items: number;
    risk_counts: Record<RiskLevel, number>;
    fefo_wastage_flags: number;
    transfer_recommendations: number;
    procurement_recommendations: number;
  };
}

export interface CopilotResponse {
  mode: "live" | "fallback";
  query_sanitized: string;
  injection_flagged: boolean;
  parsed_params: Required<SimulationParams>;
  summary_text: string;
  actions: string[];
  transfers: TransferRecommendation[];
  procurements: ProcurementRecommendation[];
  critical_count: number;
  warning_count: number;
}
