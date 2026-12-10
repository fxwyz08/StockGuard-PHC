import { useMemo, useState } from "react";
import { ChevronDown, Snowflake, Truck } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import type { ProcurementRecommendation, TransferRecommendation } from "../../lib/types";
import { cn, riskBadgeClass } from "../../lib/utils";

/** Deterministic transfer IDs for display, e.g. SG-1042. */
function orderId(index: number): string {
  return `SG-${1040 + index}`;
}

const VISIBLE = 4;

const ROUTE_LABEL: Record<string, string> = {
  all_weather_road: "All-weather",
  mountain_road: "Hill road",
  hill_road: "Hill road",
  river_road_flood_prone: "Flood-prone",
};

export default function TransferQueue({ ctx }: { ctx: DashboardCtx }) {
  const [showAll, setShowAll] = useState(false);

  // Replace-not-append semantics: dedupe by medicine + route so re-simulations
  // can never stack duplicate rows in the queue.
  const { transfers, procurements } = useMemo(() => {
    const seen = new Set<string>();
    const t = (ctx.result?.transfers ?? []).filter((tr) => {
      const k = `${tr.medicine_id}|${tr.source_phc}|${tr.target_phc}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const pseen = new Set<string>();
    const p = (ctx.result?.procurements ?? []).filter((pr) => {
      const k = `${pr.medicine_id}|${pr.phc_id}`;
      if (pseen.has(k)) return false;
      pseen.add(k);
      return true;
    });
    return { transfers: t, procurements: p };
  }, [ctx.result]);

  const total = transfers.length + procurements.length;
  const items = useMemo(() => {
    const rows = [
      ...transfers.map((t, i) => ({ kind: "transfer" as const, t, i })),
      ...procurements.map((p, i) => ({ kind: "po" as const, p, i })),
    ];
    return showAll ? rows : rows.slice(0, VISIBLE);
  }, [transfers, procurements, showAll]);

  return (
    <section className="card flex h-[410px] flex-col overflow-hidden p-5">
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink">
          <Truck className="h-4 w-4 text-crimson" /> Inter-PHC Redistribution Queue
        </h2>
        <span className="tnum rounded-md border border-edge bg-obsidian px-2 py-1 text-[10px] font-bold text-muted">
          {transfers.length} transfers · {procurements.length} PO
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {total === 0 && (
          <div className="grid h-full place-items-center rounded-xl border border-dashed border-edge text-xs text-muted">
            No redistribution needed — all clinics within safe stock thresholds.
          </div>
        )}

        {items.map((row) =>
          row.kind === "transfer" ? (
            <TransferRow key={`t-${row.i}-${row.t.medicine_id}-${row.t.source_phc}`} t={row.t} i={row.i} result={ctx.result} />
          ) : (
            <PoRow key={`p-${row.i}-${row.p.medicine_id}-${row.p.phc_id}`} p={row.p} i={row.i} />
          )
        )}
      </div>

      {total > VISIBLE && (
        <button
          onClick={() => setShowAll((s) => !s)}
          className="mt-2 flex shrink-0 items-center justify-center gap-1 rounded-lg border border-edge bg-obsidian py-2 text-[11px] font-bold uppercase tracking-wide text-muted transition hover:border-crimson/50 hover:text-crimson"
        >
          {showAll ? "Show less" : `View all (${total})`}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showAll && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

function TransferRow({
  t,
  i,
  result,
}: {
  t: TransferRecommendation;
  i: number;
  result: DashboardCtx["result"];
}) {
  const target = result?.forecasts.find(
    (f) => f.phc_id === t.target_phc && f.medicine_id === t.medicine_id
  );
  const risk = target?.risk_level ?? "WARNING";
  return (
    <div className="flex items-center gap-3 rounded-xl border border-edge bg-obsidian/60 px-3.5 py-3 transition hover:border-edgehover">
      <span className="tnum shrink-0 rounded-md bg-surface px-2 py-1 text-[10px] font-bold text-muted">
        {orderId(i)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">
          {t.medicine_name}
          {t.cold_chain_alert && <Snowflake className="ml-1.5 inline h-3.5 w-3.5 text-sky-400" />}
        </p>
        <p className="tnum truncate text-xs text-muted">
          {t.source_phc.replace("PHC-", "")} → {t.target_phc.replace("PHC-", "")}
          {" · "}
          {t.transfer_quantity} {t.unit} · {t.distance_km}km{" "}
          {ROUTE_LABEL[t.route_condition] ?? t.route_condition} · ~{t.effective_transit_hours}h ETA
        </p>
      </div>
      <span
        className={cn(
          "shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide",
          riskBadgeClass(risk)
        )}
      >
        {risk}
      </span>
    </div>
  );
}

function PoRow({ p, i }: { p: ProcurementRecommendation; i: number }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-warn/30 bg-warn/5 px-3.5 py-3">
      <span className="shrink-0 rounded-md bg-surface px-2 py-1 text-[10px] font-bold text-warn">
        PO-{2000 + i}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{p.medicine_name}</p>
        <p className="tnum truncate text-xs text-muted">
          {p.quantity_units} {p.unit} → {p.phc_id.replace("PHC-", "")}
        </p>
        {p.clinical_alternatives[0] && (
          <p className="truncate text-[10px] text-sky-300/80" title={p.clinical_alternatives.join("\n")}>
            Alt: {p.clinical_alternatives[0]}
          </p>
        )}
      </div>
      <span className="shrink-0 rounded-full border border-warn/40 bg-warn/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-warn">
        Procure
      </span>
    </div>
  );
}
