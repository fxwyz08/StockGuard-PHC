import { useEffect, useState } from "react";
import { Snowflake } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import type { SimulationParams } from "../../lib/types";
import { cn } from "../../lib/utils";

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
        <span className="text-muted">{label}</span>
        <span className="tnum font-bold text-crimson">{format(value)}</span>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-edge accent-crimson"
      />
    </label>
  );
}

const SELECT_CLS =
  "h-10 w-full rounded-lg border border-edge bg-obsidian px-3 text-sm text-ink outline-none focus:border-crimson/50";

/** What-if scenario controls: surge, delay, scope, cold-chain outage. */
export default function SimulatorPanel({ ctx }: { ctx: DashboardCtx }) {
  const [surge, setSurge] = useState(1.0);
  const [delay, setDelay] = useState(0);
  const [category, setCategory] = useState("");
  const [phcId, setPhcId] = useState("");
  const [outage, setOutage] = useState(false);

  // Sync controls when an external scenario is applied (e.g. via copilot parse).
  useEffect(() => {
    if (ctx.params.surge_multiplier != null) setSurge(ctx.params.surge_multiplier);
    if (ctx.params.route_delay_days != null) setDelay(ctx.params.route_delay_days);
    setCategory(ctx.params.affected_category ?? "");
    setPhcId(ctx.params.phc_id ?? "");
    setOutage(!!ctx.params.cold_chain_outage);
  }, [ctx.params]);

  const applySimulation = () => {
    const p: SimulationParams = {
      surge_multiplier: surge,
      route_delay_days: delay,
      affected_category: category || null,
      phc_id: phcId || null,
      cold_chain_outage: outage,
    };
    ctx.applyParams(p);
  };

  return (
    <div className="space-y-5">
      <Slider
        label="Outbreak Surge Multiplier"
        value={surge}
        min={1.0}
        max={3.0}
        step={0.05}
        format={(v) => `${v.toFixed(2)}x`}
        onChange={setSurge}
      />
      <Slider
        label="Route Delay"
        value={delay}
        min={0}
        max={10}
        step={1}
        format={(v) => `+${v} day${v === 1 ? "" : "s"}`}
        onChange={setDelay}
      />

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">Category</span>
          <select
            aria-label="Affected medicine category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={SELECT_CLS}
          >
            <option value="">All categories</option>
            {(ctx.network?.categories ?? []).map((c) => (
              <option key={c} value={c}>{c.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">Clinic</span>
          <select
            aria-label="Affected clinic"
            value={phcId}
            onChange={(e) => setPhcId(e.target.value)}
            className={SELECT_CLS}
          >
            <option value="">Network-wide</option>
            {(ctx.network?.nodes ?? []).map((n) => (
              <option key={n.phc_id} value={n.phc_id}>{n.name}</option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={outage}
        onClick={() => setOutage(!outage)}
        className={cn(
          "flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition",
          outage
            ? "border-crimson/50 bg-crimson/10 text-crimson"
            : "border-edge bg-obsidian text-muted hover:text-ink"
        )}
      >
        <span className="flex items-center gap-2">
          <Snowflake className="h-4 w-4" /> Cold-chain outage
        </span>
        <span
          className={cn(
            "relative h-5 w-9 rounded-full transition",
            outage ? "bg-crimson" : "bg-edge"
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all",
              outage ? "left-[18px]" : "left-0.5"
            )}
          />
        </span>
      </button>

      <button
        type="button"
        onClick={applySimulation}
        className="glow-crimson w-full rounded-xl bg-crimson py-3 text-sm font-bold uppercase tracking-wide text-white transition hover:brightness-110"
      >
        Apply Simulation
      </button>
      <p className="text-center text-[11px] text-muted">
        Recomputes DoSR, risk classes, transfers &amp; procurements deterministically.
      </p>
    </div>
  );
}
