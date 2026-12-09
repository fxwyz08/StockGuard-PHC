import { useMemo } from "react";
import { motion } from "framer-motion";
import { Timer } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";

interface ExpiryRow {
  key: string;
  batchId: string;
  medicine: string;
  phc: string;
  qty: number;
  expiry: string;
  days: number;
  wasted: boolean;
}

export default function ExpiryWatch({ ctx }: { ctx: DashboardCtx }) {
  const rows = useMemo<ExpiryRow[]>(() => {
    const out: ExpiryRow[] = [];
    for (const f of ctx.result?.forecasts ?? []) {
      for (const b of f.batches) {
        if (!b.usable) continue;
        out.push({
          key: `${f.phc_id}-${b.batch_id}`,
          batchId: b.batch_id,
          medicine: f.medicine_name,
          phc: f.phc_name,
          qty: b.quantity_units,
          expiry: b.expiry_date,
          days: b.days_to_expiry,
          wasted: b.fefo_wastage_risk,
        });
      }
    }
    return out
      .filter((r) => r.days <= 365 || r.wasted)
      .sort((a, b) => (a.wasted === b.wasted ? a.days - b.days : a.wasted ? -1 : 1))
      .slice(0, 12);
  }, [ctx.result]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.1 }}
      className="card p-5"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink">
          <Timer className="h-4 w-4 text-warn" /> FEFO Expiry Watch
        </h2>
        <span className="text-xs text-muted">batches expiring within 12 months or at wastage risk</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <div
            key={r.key}
            className={`rounded-xl border px-4 py-3 ${
              r.wasted ? "border-warn/40 bg-warn/5" : "border-edge bg-obsidian/60"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-ink">{r.medicine}</p>
              {r.wasted ? (
                <span className="shrink-0 rounded-full border border-warn/40 bg-warn/15 px-2 py-0.5 text-[9px] font-bold uppercase text-warn">
                  Wastage risk
                </span>
              ) : (
                <span className="tnum shrink-0 text-xs font-bold text-muted">{r.days}d</span>
              )}
            </div>
            <p className="tnum mt-1 font-mono text-[11px] text-muted">
              {r.batchId} · {r.qty.toLocaleString()} u · {r.phc.replace("PHC-", "")}
            </p>
            <p className="mt-0.5 text-[11px] text-muted/70">expires {r.expiry}</p>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="text-sm text-muted">No batches approaching expiry.</p>
        )}
      </div>
    </motion.section>
  );
}
