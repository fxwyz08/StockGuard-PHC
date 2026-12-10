import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Boxes, Minus, PackageX, Repeat2, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import { cn } from "../../lib/utils";

function useCountUp(target: number, duration = 600): number {
  const [val, setVal] = useState(target);
  const prev = useRef(target);
  useEffect(() => {
    const from = prev.current;
    prev.current = target;
    if (from === target) return;
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      setVal(from + (target - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

function avgDosr(result: DashboardCtx["result"]): number {
  const vals = (result?.forecasts ?? [])
    .map((f) => f.days_of_stock_remaining)
    .filter((d) => d < 9000);
  if (!vals.length) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

type Dir = "up" | "down" | "flat";

interface Kpi {
  label: string;
  value: string;
  delta?: string;
  dir?: Dir;
  bad?: boolean;
  icon: LucideIcon;
  accent?: "crimson" | "healthy" | "warn";
}

export default function KpiRow({ ctx }: { ctx: DashboardCtx }) {
  const { network, baseline, result } = ctx;
  const critical = result?.summary.risk_counts.CRITICAL ?? 0;
  const baseCritical = baseline?.summary.risk_counts.CRITICAL ?? 0;
  const delta = critical - baseCritical;
  const avg = avgDosr(result);
  const avgBase = avgDosr(baseline);
  const transfers = result?.transfers.length ?? 0;

  const animatedCritical = useCountUp(critical);
  const animatedAvg = useCountUp(Math.round(avg * 10) / 10);
  const animatedTransfers = useCountUp(transfers);

  const kpis: Kpi[] = [
    {
      label: "Total Essential SKUs",
      value: String(network?.medicines.length ?? "—"),
      icon: Boxes,
      accent: "healthy",
    },
    {
      label: "Critical Stockouts",
      value: String(Math.round(animatedCritical)),
      delta: delta === 0 ? "at baseline" : `${delta > 0 ? "+" : ""}${delta} vs baseline`,
      dir: delta === 0 ? "flat" : delta > 0 ? "up" : "down",
      bad: delta > 0,
      icon: PackageX,
      accent: critical > 0 ? "crimson" : "healthy",
    },
    {
      label: "Avg. Days of Stock",
      value: `${animatedAvg.toFixed(1)}d`,
      delta:
        baseline && Math.abs(avg - avgBase) > 0.05
          ? `${avg > avgBase ? "+" : ""}${(avg - avgBase).toFixed(1)}d vs baseline`
          : "at baseline",
      dir: !baseline || Math.abs(avg - avgBase) <= 0.05 ? "flat" : avg > avgBase ? "up" : "down",
      bad: baseline != null && avg < avgBase,
      icon: TrendingDown,
      accent: avg < 14 ? "warn" : "healthy",
    },
    {
      label: "Active Redist. Orders",
      value: String(Math.round(animatedTransfers)),
      delta: `${result?.procurements.length ?? 0} procurements queued`,
      dir: "flat",
      icon: Repeat2,
      accent: transfers > 0 ? "crimson" : "healthy",
    },
  ];

  const DirIcon = ({ dir }: { dir?: Dir }) =>
    dir === "up" ? (
      <TrendingUp className="h-3.5 w-3.5" />
    ) : dir === "down" ? (
      <TrendingDown className="h-3.5 w-3.5" />
    ) : (
      <Minus className="h-3.5 w-3.5" />
    );

  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-live="polite">
      {kpis.map((k, i) => (
        <motion.div
          key={k.label}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.06, duration: 0.4 }}
          className="card relative overflow-hidden p-5"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted">
                {k.label}
              </p>
              <p className="tnum mt-2 text-3xl font-extrabold text-ink">{k.value}</p>
            </div>
            <span
              className={cn(
                "grid h-10 w-10 place-items-center rounded-xl border",
                k.accent === "crimson" && "border-crimson/40 bg-crimson/15 text-crimson",
                k.accent === "warn" && "border-warn/40 bg-warn/15 text-warn",
                (!k.accent || k.accent === "healthy") && "border-healthy/40 bg-healthy/15 text-healthy"
              )}
            >
              <k.icon className="h-5 w-5" />
            </span>
          </div>
          {k.delta && (
            <p
              className={cn(
                "mt-3 inline-flex items-center gap-1 text-xs font-semibold",
                k.bad ? "text-crimson" : "text-healthy"
              )}
            >
              <DirIcon dir={k.dir} />
              {k.delta}
            </p>
          )}
          {/* watermark */}
          <k.icon className="pointer-events-none absolute -bottom-4 -right-4 h-20 w-20 text-ink opacity-[0.06]" />
        </motion.div>
      ))}
    </div>
  );
}
