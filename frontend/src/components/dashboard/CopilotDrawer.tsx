import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  FlaskConical,
  Loader2,
  Send,
  Snowflake,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import type { CopilotResponse, SimulationParams } from "../../lib/types";
import { cn } from "../../lib/utils";

interface Props {
  open: boolean;
  tab: "copilot" | "simulator";
  onTab: (t: "copilot" | "simulator") => void;
  onClose: () => void;
  ctx: DashboardCtx;
  busy: boolean;
  lastResponse: CopilotResponse | null;
}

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

export default function CopilotDrawer({ open, tab, onTab, onClose, ctx, busy, lastResponse }: Props) {
  const [surge, setSurge] = useState(1.0);
  const [delay, setDelay] = useState(0);
  const [category, setCategory] = useState("");
  const [phcId, setPhcId] = useState("");
  const [outage, setOutage] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Sync sliders when an external scenario is applied (e.g. via copilot parse).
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

  const submitQuery = async () => {
    if (!query.trim()) return;
    setError(null);
    try {
      await ctx.runCopilot(query.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Copilot request failed");
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-edge bg-surface"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-edge px-5 py-4">
              <div className="flex gap-1 rounded-lg border border-edge bg-obsidian p-1">
                {(
                  [
                    { id: "copilot", label: "AI Copilot", icon: Sparkles },
                    { id: "simulator", label: "Simulator", icon: FlaskConical },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => onTab(id)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition",
                      tab === id ? "bg-crimson text-white" : "text-muted hover:text-ink"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>
              <button
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-obsidian hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* ---------- SIMULATOR TAB ---------- */}
              {tab === "simulator" && (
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
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="h-10 w-full rounded-lg border border-edge bg-obsidian px-3 text-sm text-ink outline-none focus:border-crimson/50"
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
                        value={phcId}
                        onChange={(e) => setPhcId(e.target.value)}
                        className="h-10 w-full rounded-lg border border-edge bg-obsidian px-3 text-sm text-ink outline-none focus:border-crimson/50"
                      >
                        <option value="">Network-wide</option>
                        {(ctx.network?.nodes ?? []).map((n) => (
                          <option key={n.phc_id} value={n.phc_id}>{n.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <button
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
                    onClick={applySimulation}
                    className="glow-crimson w-full rounded-xl bg-crimson py-3 text-sm font-bold uppercase tracking-wide text-white transition hover:brightness-110"
                  >
                    Apply Simulation
                  </button>
                  <p className="text-center text-[11px] text-muted">
                    Recomputes DoSR, risk classes, transfers &amp; procurements deterministically.
                  </p>
                </div>
              )}

              {/* ---------- COPILOT TAB ---------- */}
              {tab === "copilot" && (
                <div className="flex h-full flex-col space-y-4">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 font-bold uppercase",
                        ctx.llmMode === "live"
                          ? "border-healthy/40 text-healthy"
                          : "border-warn/40 text-warn"
                      )}
                    >
                      {ctx.llmMode === "live" ? "live" : "fallback"} engine
                    </span>
                    Field reports are sanitized, parsed, and simulated — the LLM never does math.
                  </div>

                  <textarea
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    rows={4}
                    maxLength={500}
                    placeholder='e.g. "Monsoon diarrhea spike 2.5x in River Valley clinic, supply truck delayed 5 days"'
                    className="w-full resize-none rounded-xl border border-edge bg-obsidian p-3.5 text-sm text-ink placeholder:text-muted/50 outline-none transition focus:border-crimson/50"
                  />

                  <button
                    onClick={submitQuery}
                    disabled={busy || !query.trim()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-crimson py-3 text-sm font-bold uppercase tracking-wide text-white transition hover:brightness-110 disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {busy ? "Simulating…" : "Send to Copilot"}
                  </button>

                  {error && (
                    <p className="rounded-lg border border-crimson/40 bg-crimson/10 px-3 py-2 text-xs text-crimson">
                      {error}
                    </p>
                  )}

                  {lastResponse && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-3 rounded-xl border border-edge bg-obsidian/70 p-4"
                    >
                      {lastResponse.injection_flagged && (
                        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-warn">
                          <TriangleAlert className="h-3.5 w-3.5" /> Prompt-injection pattern detected — input was sanitized.
                        </p>
                      )}
                      <p className="text-sm leading-relaxed text-ink">{lastResponse.summary_text}</p>

                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(lastResponse.parsed_params)
                          .filter(([k]) => k !== "as_of")
                          .map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-md border border-edge bg-surface px-2 py-1 text-[10px] font-semibold text-muted"
                            >
                              {k.replace(/_/g, " ")}: <span className="text-ink">{String(v ?? "—")}</span>
                            </span>
                          ))}
                      </div>

                      {lastResponse.actions.length > 0 && (
                        <ul className="space-y-1.5">
                          {lastResponse.actions.slice(0, 6).map((a, i) => (
                            <li key={i} className="flex gap-2 text-xs leading-relaxed text-muted">
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-crimson" />
                              {a}
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  )}
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
