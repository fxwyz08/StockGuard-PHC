import type {
  CopilotResponse,
  HealthResponse,
  NetworkResponse,
  SimulationParams,
  SimulationResult,
} from "./types";

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!resp.ok) {
    throw new Error(`API ${resp.status}: ${resp.statusText}`);
  }
  return resp.json() as Promise<T>;
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

export function getNetwork(): Promise<NetworkResponse> {
  return request<NetworkResponse>("/api/v1/network");
}

export function simulate(params: SimulationParams): Promise<SimulationResult> {
  return request<SimulationResult>("/api/v1/simulate", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export function copilotQuery(query: string): Promise<CopilotResponse> {
  return request<CopilotResponse>("/api/v1/copilot/query", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}

export function exportUrl(params: SimulationParams, format: "json" | "csv"): string {
  const qs = new URLSearchParams();
  if (params.surge_multiplier != null) qs.set("surge_multiplier", String(params.surge_multiplier));
  if (params.route_delay_days != null) qs.set("route_delay_days", String(params.route_delay_days));
  if (params.affected_category) qs.set("affected_category", params.affected_category);
  if (params.cold_chain_outage) qs.set("cold_chain_outage", "true");
  if (params.phc_id) qs.set("phc_id", params.phc_id);
  qs.set("format", format);
  return `${API}/api/v1/orders/export?${qs.toString()}`;
}

export async function downloadExport(
  params: SimulationParams,
  format: "json" | "csv"
): Promise<void> {
  const resp = await fetch(exportUrl(params, format));
  if (!resp.ok) throw new Error(`Export failed: ${resp.status}`);
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `stockguard_orders.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
