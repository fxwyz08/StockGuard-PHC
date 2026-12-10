import type { MedicineForecast, RiskLevel } from "./types";

export interface InventoryRow {
  key: string;
  batchId: string;
  medicine: string;
  medicine_id: string;
  category: string;
  phc: string;
  phc_id: string;
  units: number;
  dosr: number;
  lead: number;
  risk: RiskLevel;
  cold: boolean;
  wastage: boolean;
  stockout: string | null;
  orderBy: string | null;
  rootCause: string | null;
}

export const ROOT_CAUSE_LABEL: Record<string, { label: string; cls: string }> = {
  OUTBREAK_SURGE: { label: "Surge", cls: "border-crimson/40 bg-crimson/10 text-crimson" },
  SUPPLIER_DELAY: { label: "Delay", cls: "border-warn/40 bg-warn/10 text-warn" },
  EXPIRY_LOSS: { label: "Expiry", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  COLD_CHAIN_RISK: { label: "Cold Chain", cls: "border-sky-400/40 bg-sky-400/10 text-sky-300" },
  BASELINE_DEFICIT: { label: "Baseline", cls: "border-edge bg-surface text-muted" },
};

export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export function flattenForecasts(forecasts: MedicineForecast[]): InventoryRow[] {
  const rows: InventoryRow[] = [];
  for (const f of forecasts) {
    const usableBatches = f.batches.filter((b) => b.usable);
    if (usableBatches.length === 0) {
      rows.push({
        key: `${f.phc_id}-${f.medicine_id}-none`,
        batchId: "—",
        medicine: f.medicine_name,
        medicine_id: f.medicine_id,
        category: f.category,
        phc: f.phc_name,
        phc_id: f.phc_id,
        units: 0,
        dosr: f.days_of_stock_remaining,
        lead: f.lead_time_effective_days,
        risk: f.risk_level,
        cold: f.cold_chain_required,
        wastage: false,
        stockout: f.predicted_stockout_date,
        orderBy: f.order_by_date,
        rootCause: f.root_cause,
      });
      continue;
    }
    for (const b of usableBatches) {
      rows.push({
        key: `${f.phc_id}-${f.medicine_id}-${b.batch_id}`,
        batchId: b.batch_id,
        medicine: f.medicine_name,
        medicine_id: f.medicine_id,
        category: f.category,
        phc: f.phc_name,
        phc_id: f.phc_id,
        units: b.quantity_units,
        dosr: f.days_of_stock_remaining,
        lead: f.lead_time_effective_days,
        risk: f.risk_level,
        cold: f.cold_chain_required,
        wastage: b.fefo_wastage_risk,
        stockout: f.predicted_stockout_date,
        orderBy: f.order_by_date,
        rootCause: f.root_cause,
      });
    }
  }
  return rows;
}

export function focusLabel(
  focus: { category?: string; medicine_id?: string; phc_id?: string },
  forecasts: MedicineForecast[]
): string {
  const parts: string[] = [];
  if (focus.category) {
    const sample = forecasts.find((f) => f.category === focus.category);
    parts.push((sample?.category ?? focus.category).replace(/_/g, " "));
  }
  if (focus.medicine_id) {
    const sample = forecasts.find((f) => f.medicine_id === focus.medicine_id);
    parts.push(sample?.medicine_name ?? focus.medicine_id);
  }
  if (focus.phc_id) parts.push(focus.phc_id.replace("PHC-", ""));
  return parts.join(" · ") || "chart selection";
}
