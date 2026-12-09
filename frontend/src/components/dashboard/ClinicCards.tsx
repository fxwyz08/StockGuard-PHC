import { useMemo } from "react";
import { motion } from "framer-motion";
import { Building2, MapPin, Snowflake } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import type { RiskLevel } from "../../lib/types";
import { cn, riskBadgeClass } from "../../lib/utils";

const ORDER: Record<RiskLevel, number> = { CRITICAL: 0, WARNING: 1, HEALTHY: 2 };

export default function ClinicCards({ ctx }: { ctx: DashboardCtx }) {
  const cards = useMemo(() => {
    const nodes = ctx.network?.nodes ?? [];
    const forecasts = ctx.result?.forecasts ?? [];
    return nodes.map((n) => {
      const items = forecasts.filter((f) => f.phc_id === n.phc_id);
      const worst = items.length
        ? items.reduce((a, b) => (ORDER[a.risk_level] <= ORDER[b.risk_level] ? a : b))
        : null;
      const critical = items.filter((f) => f.risk_level === "CRITICAL").length;
      const warning = items.filter((f) => f.risk_level === "WARNING").length;
      const minDosr = items.length
        ? Math.min(...items.map((f) => f.days_of_stock_remaining))
        : 0;
      return { node: n, worst, critical, warning, minDosr, total: items.length };
    });
  }, [ctx.network, ctx.result]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="card p-5"
    >
      <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink">
        <Building2 className="h-4 w-4 text-crimson" /> PHC Clinics
      </h2>
      <div className="grid gap-4 md:grid-cols-3">
        {cards.map(({ node, worst, critical, warning, minDosr, total }) => (
          <div key={node.phc_id} className="rounded-xl border border-edge bg-obsidian/60 p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-bold text-ink">{node.name}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                  <MapPin className="h-3 w-3" />
                  {node.latitude.toFixed(3)}°, {node.longitude.toFixed(3)}° · {node.elevation_m}m
                </p>
              </div>
              {node.cold_chain_capacity && (
                <span title="Cold-chain capable">
                  <Snowflake className="h-4 w-4 text-sky-400" />
                </span>
              )}
            </div>
            <div className="mt-3 flex items-center gap-2">
              {worst ? (
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide",
                    riskBadgeClass(worst.risk_level)
                  )}
                >
                  {worst.risk_level}
                </span>
              ) : (
                <span className="text-xs text-muted">no data</span>
              )}
              <span className="tnum text-xs text-muted">
                {critical} critical · {warning} warning · min DoSR {minDosr >= 9000 ? "∞" : `${minDosr.toFixed(1)}d`}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-muted/70">
              {total} tracked items · worst: {worst?.medicine_name ?? "—"}
            </p>
          </div>
        ))}
      </div>
    </motion.section>
  );
}
