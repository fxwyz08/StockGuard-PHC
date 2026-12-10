import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import ChartFilters from "./ChartFilters";
import { CHART_HORIZON_DAYS, TOOLTIP_COLLAPSED_ROWS } from "../../constants/thresholds";
import { resolveSeries, type SeriesItem } from "../../lib/series";

const HORIZON = CHART_HORIZON_DAYS;
const TIP_COLLAPSED = TOOLTIP_COLLAPSED_ROWS;

interface Row {
  day: string;
  [k: string]: number | string;
}

// Compact-by-default tooltip: first rows, "See more" expands to a
// scrollable full list so dense overlays never swallow the chart.
function ConsumptionTip({
  active,
  payload,
  label,
  series,
  units,
  stockoutDay,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number | string; color?: string; payload?: Row }[];
  label?: string | number;
  series: SeriesItem[];
  units: number[][];
  stockoutDay: (number | null)[];
}) {
  const [expanded, setExpanded] = useState(false);
  if (!active || !payload?.length) return null;

  const row = (payload[0]?.payload ?? {}) as Row;
  const d = Number(String(row.day ?? label ?? "D+0").slice(2));
  const hidden = Math.max(0, payload.length - TIP_COLLAPSED);
  const shown = expanded ? payload : payload.slice(0, TIP_COLLAPSED);

  return (
    <div className="rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-bold text-zinc-400">{label}</p>
      <div className={expanded ? "max-h-52 overflow-y-auto pr-1" : undefined}>
        {shown.map((p) => {
          const i = Number(String(p.dataKey).slice(1));
          const s = series[i];
          const left = units[i]?.[d] ?? 0;
          const out = stockoutDay[i] !== null && d >= (stockoutDay[i] ?? Infinity);
          return (
            <p key={String(p.dataKey)} className="flex items-center gap-1.5 py-0.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s?.color ?? p.color }} />
              <span className="font-semibold text-zinc-200">{s?.med}</span>
              <span className="truncate text-zinc-400">
                {s?.branch} · {p.value}% · {left} {s?.forecast.unit} left{out ? " · STOCKOUT" : ""}
              </span>
            </p>
          );
        })}
      </div>
      {payload.length > TIP_COLLAPSED && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 w-full rounded border border-[#27272A] py-0.5 text-[10px] font-bold uppercase tracking-wide text-crimson transition hover:bg-crimson/10"
        >
          {expanded ? "See less" : `See more (${hidden})`}
        </button>
      )}
    </div>
  );
}

export default function ConsumptionChart({ ctx }: { ctx: DashboardCtx }) {
  const forecasts = ctx.result?.forecasts ?? [];

  const series = useMemo(
    () => resolveSeries(forecasts, ctx.selBranches, ctx.selMeds),
    [forecasts, ctx.selBranches, ctx.selMeds]
  );

  const { data, units, stockoutDay } = useMemo(() => {
    const rows: Row[] = [];
    const unitMap: number[][] = series.map(() => []);
    const outDay: (number | null)[] = series.map(() => null);
    for (let d = 0; d <= HORIZON; d++) {
      const row: Row = { day: `D+${d}` };
      series.forEach((s, i) => {
        const f = s.forecast;
        const left = Math.max(0, f.valid_units - f.burn_rate_effective * d);
        unitMap[i][d] = Math.round(left);
        row[`s${i}`] = f.valid_units > 0 ? Math.round((left / f.valid_units) * 1000) / 10 : 0;
        if (outDay[i] === null && left <= 0 && d > 0) outDay[i] = d;
      });
      rows.push(row);
    }
    return { data: rows, units: unitMap, stockoutDay: outDay };
  }, [series]);

  const subtitle =
    ctx.selMeds.size === 0
      ? "Stock remaining (% of valid units) over 14 days at surge-adjusted burn"
      : `Depletion projection for ${ctx.selMeds.size} selected medicine${ctx.selMeds.size > 1 ? "s" : ""}`;

  return (
    <section className="card flex h-[410px] flex-col gap-3 overflow-hidden p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-zinc-200">
            <Activity className="h-4 w-4 shrink-0 text-crimson" /> Consumption &amp; Surge Forecast
          </h2>
          <p className="mt-0.5 truncate text-[11px] text-zinc-400">{subtitle}</p>
        </div>
        <ChartFilters ctx={ctx} />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        {series.length > 0 ? (
          series.map((s: SeriesItem) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 font-semibold text-zinc-300" title={s.label}>
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="max-w-[140px] truncate">{s.med} · {s.branch}</span>
            </span>
          ))
        ) : (
          <span className="text-zinc-400">
            {ctx.selMeds.size === 0 ? "All stock levels healthy — no depletion risk projected." : "No forecast matches this selection."}
          </span>
        )}
      </div>

      <div className="h-[270px] shrink-0">
        {series.length > 0 ? (
          <ResponsiveContainer width="100%" height={264}>
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
              <defs>
                {series.map((s, i) => (
                  <linearGradient key={s.key} id={`cfill${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid stroke="#222227" strokeDasharray="3 6" vertical={false} />
              <XAxis dataKey="day" tick={{ fill: "#A1A1AA", fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#222227" }} />
              <YAxis domain={[0, 100]} tick={{ fill: "#A1A1AA", fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
              <Tooltip
                wrapperStyle={{ zIndex: 50 }}
                content={
                  <ConsumptionTip series={series} units={units} stockoutDay={stockoutDay} />
                }
              />
              {series.map((s, i) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={`s${i}`}
                  stroke={s.color}
                  strokeWidth={2}
                  fill={`url(#cfill${i})`}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center text-xs text-zinc-400">
            No at-risk items under current scenario.
          </div>
        )}
      </div>
    </section>
  );
}
