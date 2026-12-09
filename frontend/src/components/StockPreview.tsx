import { Link } from "react-router-dom";
import { ArrowUpRight, PackageSearch } from "lucide-react";
import type { MedicineForecast, RiskLevel } from "../lib/types";
import { cn, fmtDosr, riskBadgeClass } from "../lib/utils";

const RISK_ORDER: Record<RiskLevel, number> = { CRITICAL: 0, WARNING: 1, HEALTHY: 2 };

interface Props {
  forecasts: MedicineForecast[];
  search: string;
}

/** Aggregate per-medicine worst-case rows for the landing preview strip. */
export default function StockPreview({ forecasts, search }: Props) {
  const byMed = new Map<string, MedicineForecast[]>();
  for (const f of forecasts) {
    const arr = byMed.get(f.medicine_id) ?? [];
    arr.push(f);
    byMed.set(f.medicine_id, arr);
  }

  const rows = [...byMed.values()]
    .map((items) => {
      const worst = items.reduce((a, b) =>
        RISK_ORDER[a.risk_level] <= RISK_ORDER[b.risk_level] ? a : b
      );
      const minDosr = Math.min(...items.map((i) => i.days_of_stock_remaining));
      return { worst, items, minDosr };
    })
    .filter(({ worst }) =>
      search ? worst.medicine_name.toLowerCase().includes(search.toLowerCase()) : true
    )
    .sort((a, b) => RISK_ORDER[a.worst.risk_level] - RISK_ORDER[b.worst.risk_level] || a.minDosr - b.minDosr)
    .slice(0, 8);

  if (forecasts.length === 0) {
    return (
      <div className="grid place-items-center rounded-2xl border border-edge bg-surface/60 py-16 text-sm text-muted">
        <PackageSearch className="mb-3 h-8 w-8 opacity-40" />
        Waiting for forecast data from the backend…
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-edge bg-surface/80">
      <div className="flex items-center justify-between border-b border-edge px-5 py-3.5">
        <h3 className="text-sm font-bold uppercase tracking-wider text-ink">
          Live Stock Status Preview
        </h3>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1 text-xs font-semibold text-crimson transition hover:brightness-125"
        >
          Full dashboard <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ul className="divide-y divide-edge/70">
        {rows.map(({ worst, items, minDosr }) => (
          <li
            key={worst.medicine_id}
            className="flex items-center gap-4 px-5 py-3 transition hover:bg-surface"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{worst.medicine_name}</p>
              <p className="text-xs text-muted">
                {items.length} PHC{items.length > 1 ? "s" : ""} · worst at {worst.phc_name}
              </p>
            </div>
            <div className="hidden text-right sm:block">
              <p className="tnum text-sm font-bold text-ink">{fmtDosr(minDosr)}</p>
              <p className="text-[10px] uppercase tracking-wide text-muted">min DoSR</p>
            </div>
            <span
              className={cn(
                "rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide",
                riskBadgeClass(worst.risk_level)
              )}
            >
              {worst.risk_level}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
