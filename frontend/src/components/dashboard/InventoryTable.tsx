import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Download, Search, Snowflake, Table2, TriangleAlert } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import { downloadExport } from "../../lib/api";
import type { MedicineForecast, RiskLevel } from "../../lib/types";
import { cn, fmtDosr, riskBadgeClass } from "../../lib/utils";

const FILTERS: { id: RiskLevel | "ALL"; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "CRITICAL", label: "Critical" },
  { id: "WARNING", label: "Warning" },
  { id: "HEALTHY", label: "Healthy" },
];

interface Row {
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
}

function flatten(forecasts: MedicineForecast[]): Row[] {
  const rows: Row[] = [];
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
      });
    }
  }
  return rows;
}

function focusLabel(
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

export default function InventoryTable({ ctx }: { ctx: DashboardCtx }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RiskLevel | "ALL">("ALL");
  const [exporting, setExporting] = useState<string | null>(null);

  const rows = useMemo(() => {
    let r = flatten(ctx.result?.forecasts ?? []);
    const focus = ctx.tableFocus;
    if (focus?.category) r = r.filter((x) => x.category === focus.category);
    if (focus?.medicine_id) r = r.filter((x) => x.medicine_id === focus.medicine_id);
    if (focus?.phc_id) r = r.filter((x) => x.phc_id === focus.phc_id);
    if (filter !== "ALL") r = r.filter((x) => x.risk === filter);
    if (query.trim()) {
      const q = query.toLowerCase();
      r = r.filter(
        (x) =>
          x.batchId.toLowerCase().includes(q) ||
          x.medicine.toLowerCase().includes(q) ||
          x.phc.toLowerCase().includes(q)
      );
    }
    const order: Record<RiskLevel, number> = { CRITICAL: 0, WARNING: 1, HEALTHY: 2 };
    return r.sort((a, b) => order[a.risk] - order[b.risk] || a.dosr - b.dosr);
  }, [ctx.result, ctx.tableFocus, query, filter]);

  const doExport = async (format: "json" | "csv") => {
    setExporting(format);
    try {
      await downloadExport(ctx.params, format);
    } finally {
      setExporting(null);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="card overflow-hidden"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-edge px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink">
          <Table2 className="h-4 w-4 text-crimson" /> Critical Inventory — Batch Level
        </h2>
        {ctx.tableFocus && (
          <button
            type="button"
            onClick={() => ctx.setTableFocus(null)}
            className="inline-flex items-center gap-1.5 rounded-full border border-crimson/50 bg-crimson/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-crimson transition hover:bg-crimson/25"
            title="Clear chart-driven filter"
          >
            Filtered: {focusLabel(ctx.tableFocus, ctx.result?.forecasts ?? [])}
            <span aria-hidden>×</span>
          </button>
        )}

        <div className="relative ml-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search batch, medicine, clinic…"
            className="h-9 w-64 rounded-lg border border-edge bg-obsidian pl-9 pr-3 text-sm text-ink placeholder:text-muted/60 outline-none transition focus:border-crimson/50"
          />
        </div>

        <div className="flex gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide transition",
                filter === f.id
                  ? "border-crimson/50 bg-crimson/15 text-crimson"
                  : "border-edge bg-surface text-muted hover:text-ink"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {(["json", "csv"] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => doExport(fmt)}
              disabled={exporting !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 text-xs font-bold uppercase text-muted transition hover:border-healthy/50 hover:text-healthy disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting === fmt ? "…" : fmt.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[480px] overflow-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr className="border-b border-edge text-left text-[10px] font-bold uppercase tracking-widest text-muted">
              <th className="px-5 py-3">Batch ID</th>
              <th className="px-5 py-3">Medicine</th>
              <th className="px-5 py-3">PHC Clinic</th>
              <th className="px-5 py-3 text-right">Stock Units</th>
              <th className="px-5 py-3 text-right">DoSR / Lead</th>
              <th className="px-5 py-3">Risk Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-edge/60">
            {rows.map((r) => (
              <tr key={r.key} className="transition hover:bg-surface/60">
                <td className="tnum px-5 py-2.5 font-mono text-xs text-muted">{r.batchId}</td>
                <td className="px-5 py-2.5 font-semibold text-ink">
                  {r.medicine}
                  {r.cold && <Snowflake className="ml-1.5 inline h-3 w-3 text-sky-400" />}
                  {r.wastage && <TriangleAlert className="ml-1.5 inline h-3 w-3 text-warn" />}
                </td>
                <td className="px-5 py-2.5 text-muted">{r.phc}</td>
                <td className="tnum px-5 py-2.5 text-right font-semibold text-ink">{r.units.toLocaleString()}</td>
                <td className="tnum px-5 py-2.5 text-right text-muted">
                  {fmtDosr(r.dosr)} <span className="text-muted/50">/ {r.lead}d</span>
                </td>
                <td className="px-5 py-2.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide",
                      riskBadgeClass(r.risk)
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        r.risk === "CRITICAL" ? "bg-crimson" : r.risk === "WARNING" ? "bg-warn" : "bg-healthy"
                      )}
                    />
                    {r.risk}
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-sm text-muted">
                  No batches match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </motion.section>
  );
}
