import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import ChartFilters from "./ChartFilters";
import { resolveSeries } from "../../lib/series";

const CATEGORY_LABEL: Record<string, string> = {
  rehydration: "ORS/Hydration",
  antibiotic: "Antibiotics",
  maternal_emergency: "Maternal",
  endocrine: "Endocrine",
  antimalarial: "Antimalarial",
  analgesic_antipyretic: "Analgesics",
  cardiovascular: "Cardio",
  respiratory: "Respiratory",
  anthelmintic: "Anthelmintic",
  tb: "TB",
  antiviral: "Antiviral",
  emergency: "Emergency",
};

const TIP_STYLE = {
  wrapperStyle: { zIndex: 50 },
  contentStyle: { background: "#18181B", border: "1px solid #27272A", borderRadius: 10, fontSize: 12, color: "#F4F4F5" },
};

export default function DepletionChart({ ctx }: { ctx: DashboardCtx }) {
  const forecasts = ctx.result?.forecasts ?? [];

  const series = useMemo(
    () => resolveSeries(forecasts, ctx.selBranches, ctx.selMeds),
    [forecasts, ctx.selBranches, ctx.selMeds]
  );
  const isAuto = ctx.selMeds.size === 0;

  // Auto mode: aggregate effective burn per category (branch-filtered).
  const autoData = useMemo(() => {
    const agg = new Map<string, { burn: number; atRisk: number; critical: number }>();
    for (const f of forecasts) {
      if (ctx.selBranches.size > 0 && !ctx.selBranches.has(f.phc_id)) continue;
      const cur = agg.get(f.category) ?? { burn: 0, atRisk: 0, critical: 0 };
      cur.burn += f.burn_rate_effective;
      if (f.risk_level !== "HEALTHY") cur.atRisk += 1;
      if (f.risk_level === "CRITICAL") cur.critical += 1;
      agg.set(f.category, cur);
    }
    return [...agg.entries()]
      .map(([cat, v]) => ({
        key: cat,
        category: CATEGORY_LABEL[cat] ?? cat,
        burn: Math.round(v.burn * 10) / 10,
        atRisk: v.atRisk,
        critical: v.critical,
      }))
      .sort((a, b) => b.burn - a.burn)
      .slice(0, 8);
  }, [forecasts, ctx.selBranches]);

  // Filtered mode: one bar per resolved series.
  const manualData = useMemo(
    () =>
      series.map((s) => ({
        key: s.key,
        tick: s.label.length > 13 ? `${s.label.slice(0, 12)}…` : s.label,
        label: s.label,
        burn: Math.round(s.forecast.burn_rate_effective * 10) / 10,
        unit: s.forecast.unit,
        risk: s.forecast.risk_level,
        dosr: Math.round(s.forecast.days_of_stock_remaining * 10) / 10,
        color: s.color,
        medicine_id: s.forecast.medicine_id,
        phc_id: s.forecast.phc_id,
        category: s.forecast.category,
      })),
    [series]
  );

  const data = isAuto ? autoData : manualData;
  const maxBurn = data[0]?.burn ?? 0;

  const onBarClick = (d: unknown) => {
    const row = ((d as { payload?: Record<string, unknown> })?.payload ?? d) as Record<string, unknown>;
    if (isAuto && typeof row.key === "string") {
      ctx.setTableFocus({ category: row.key });
    } else if (!isAuto && typeof row.medicine_id === "string") {
      ctx.setTableFocus({
        medicine_id: row.medicine_id,
        phc_id: typeof row.phc_id === "string" ? row.phc_id : undefined,
      });
    }
  };

  const subtitle = isAuto
    ? "Aggregate effective burn rate (units/day) per category — click a bar to filter the inventory table"
    : `Effective burn rate per selected item — click a bar to filter the inventory table`;

  return (
    <section className="card flex h-[410px] flex-col gap-3 overflow-hidden p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-zinc-200">
            <BarChart3 className="h-4 w-4 shrink-0 text-crimson" /> Depletion Velocity
          </h2>
          <p className="mt-0.5 truncate text-[11px] text-zinc-400">{subtitle}</p>
        </div>
        <ChartFilters ctx={ctx} />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        {!isAuto && series.length > 0 ? (
          series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 font-semibold text-zinc-300" title={s.label}>
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="max-w-[140px] truncate">{s.med} · {s.branch}</span>
            </span>
          ))
        ) : (
          <span className="text-zinc-400">
            {isAuto ? "Bars show daily burn per category for the selected branch scope." : "No forecast matches this selection."}
          </span>
        )}
      </div>

      <div className="h-[280px] shrink-0">
        {data.length > 0 ? (
          <ResponsiveContainer width="100%" height={274}>
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
              <CartesianGrid stroke="#222227" strokeDasharray="3 6" vertical={false} />
              <XAxis
                dataKey={isAuto ? "category" : "tick"}
                tick={{ fill: "#A1A1AA", fontSize: isAuto ? 10 : 9 }}
                tickLine={false}
                axisLine={{ stroke: "#222227" }}
                interval={0}
                angle={isAuto ? -18 : -38}
                textAnchor="end"
                height={isAuto ? 44 : 58}
                padding={{ left: 14, right: 4 }}
              />
              <YAxis tick={{ fill: "#A1A1AA", fontSize: 10 }} tickLine={false} axisLine={false} />
              <Tooltip
                {...TIP_STYLE}
                cursor={{ fill: "rgba(239,35,60,0.06)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as Record<string, unknown>;
                  if (isAuto) {
                    return (
                      <div className="rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-xs shadow-xl">
                        <p className="mb-1 font-bold text-zinc-200">{String(d.category)}</p>
                        <p className="text-zinc-400">
                          Daily burn <span className="font-bold text-crimson">{String(d.burn)} units/day</span> ·{" "}
                          <span className="font-bold text-crimson">{String(d.critical)} critical</span> / {String(d.atRisk)} at-risk SKU
                        </p>
                        <p className="mt-0.5 text-[10px] text-zinc-500">Click to filter the inventory table</p>
                      </div>
                    );
                  }
                  return (
                    <div className="rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-xs shadow-xl">
                      <p className="mb-1 font-bold text-zinc-200">{String(d.label)}</p>
                      <p className="text-zinc-400">
                        Burn <span className="font-bold text-crimson">{String(d.burn)} {String(d.unit)}/day</span> · DoSR {String(d.dosr)}d ·{" "}
                        <span className={d.risk === "CRITICAL" ? "font-bold text-crimson" : d.risk === "WARNING" ? "font-bold text-warn" : "text-healthy"}>{String(d.risk)}</span>
                      </p>
                      <p className="mt-0.5 text-[10px] text-zinc-500">Click to filter the inventory table</p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="burn" radius={[6, 6, 0, 0]} onClick={onBarClick} className="cursor-pointer">
                {data.map((d) => (
                  <Cell
                    key={String((d as { key?: string }).key ?? (d as { category?: string }).category)}
                    fill={isAuto ? ((d as { burn: number }).burn === maxBurn ? "#EF233C" : "#59141E") : String((d as { color?: string }).color)}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center text-xs text-zinc-400">No data.</div>
        )}
      </div>
      {isAuto && autoData.length > 0 && (
        <p className="text-[11px] text-zinc-400">
          Fastest-depleting: <span className="font-bold text-crimson">{autoData[0].category}</span>
          {" · "}{autoData[0].burn} units/day{ctx.selBranches.size > 0 ? " in selection" : " network-wide"}
        </p>
      )}
    </section>
  );
}
