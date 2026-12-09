import { FlaskConical, Sparkles } from "lucide-react";
import type { SimulationResult } from "../../lib/types";
import { cn } from "../../lib/utils";

interface Props {
  result: SimulationResult | null;
  connected: boolean;
  onOpenSimulator: () => void;
}

function scenarioLabel(result: SimulationResult | null): string {
  const p = result?.params;
  if (!p) return "Baseline";
  const bits: string[] = [];
  if (p.surge_multiplier && p.surge_multiplier !== 1) bits.push(`${p.surge_multiplier}x surge`);
  if (p.route_delay_days) bits.push(`+${p.route_delay_days}d delay`);
  if (p.affected_category) bits.push(p.affected_category.replace(/_/g, " "));
  if (p.cold_chain_outage) bits.push("cold-chain outage");
  if (p.phc_id) bits.push(p.phc_id.replace("PHC-", ""));
  return bits.length ? bits.join(" · ") : "Baseline";
}

export default function TopBar({ result, connected, onOpenSimulator }: Props) {
  const critical = result?.summary.risk_counts.CRITICAL ?? 0;
  const isBaseline = scenarioLabel(result) === "Baseline";

  return (
    <header className="sticky top-0 z-30 border-b border-edge bg-obsidian/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-6">
        <div>
          <h1 className="text-lg font-extrabold uppercase tracking-tight text-ink">
            Overview
          </h1>
          <p className="text-xs text-muted">
            Cluster command · {result?.as_of ?? "—"}
          </p>
        </div>

        <span
          className={cn(
            "ml-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wide",
            isBaseline
              ? "border-edge bg-surface text-muted"
              : "border-crimson/50 bg-crimson/15 text-crimson"
          )}
        >
          {scenarioLabel(result)}
        </span>
        {critical > 0 && (
          <span className="rounded-full border border-crimson/50 bg-crimson/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-crimson glow-crimson">
            {critical} critical
          </span>
        )}

        <div className="ml-auto flex items-center gap-3">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold",
              connected
                ? "border-healthy/40 bg-healthy/10 text-healthy"
                : "border-warn/40 bg-warn/10 text-warn"
            )}
            title={connected ? "Serving live data from the FastAPI engine" : "Backend unreachable — offline fallback data"}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "bg-healthy" : "bg-warn")} />
            {connected ? "Live FastAPI Engine" : "Offline Fallback"}
          </span>
          <button
            onClick={onOpenSimulator}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-edge bg-surface px-3.5 text-xs font-bold uppercase tracking-wide text-ink transition hover:border-crimson/50 hover:text-crimson"
          >
            <FlaskConical className="h-4 w-4" /> Simulate Outbreak
          </button>
          <button
            onClick={onOpenSimulator}
            className="hidden h-9 items-center gap-2 rounded-lg bg-crimson px-3.5 text-xs font-bold uppercase tracking-wide text-white transition hover:brightness-110 sm:inline-flex"
          >
            <Sparkles className="h-4 w-4" /> AI Copilot
          </button>
        </div>
      </div>
    </header>
  );
}
