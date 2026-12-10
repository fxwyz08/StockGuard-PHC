import { useState } from "react";
import { motion } from "framer-motion";
import { Loader2, Send, TriangleAlert } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import type { CopilotResponse } from "../../lib/types";
import { cn } from "../../lib/utils";

/** AI copilot tab: field-report input + parsed-scenario response card. */
export default function CopilotPanel({
  ctx,
  busy,
  lastResponse,
}: {
  ctx: DashboardCtx;
  busy: boolean;
  lastResponse: CopilotResponse | null;
}) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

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
    <div className="flex h-full flex-col space-y-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 font-bold uppercase",
            ctx.llmMode === "live" ? "border-healthy/40 text-healthy" : "border-warn/40 text-warn"
          )}
        >
          {ctx.llmMode === "live" ? "live" : "fallback"} engine
        </span>
        Field reports are sanitized, parsed, and simulated — the LLM never does math.
      </div>

      <label htmlFor="copilot-query" className="sr-only">
        Field report for the AI copilot
      </label>
      <textarea
        id="copilot-query"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submitQuery();
        }}
        rows={4}
        maxLength={500}
        placeholder='e.g. "Monsoon diarrhea spike 2.5x in River Valley clinic, supply truck delayed 5 days"'
        className="w-full resize-none rounded-xl border border-edge bg-obsidian p-3.5 text-sm text-ink placeholder:text-muted/50 outline-none transition focus:border-crimson/50"
      />

      <button
        type="button"
        onClick={() => void submitQuery()}
        disabled={busy || !query.trim()}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-crimson py-3 text-sm font-bold uppercase tracking-wide text-white transition hover:brightness-110 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        {busy ? "Simulating…" : "Send to Copilot"}
      </button>

      {error && (
        <p role="alert" className="rounded-lg border border-crimson/40 bg-crimson/10 px-3 py-2 text-xs text-crimson">
          {error}
        </p>
      )}

      {lastResponse && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          aria-live="polite"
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
  );
}
