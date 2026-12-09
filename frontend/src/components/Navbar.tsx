import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Cross, Search, ArrowUpRight, AlertTriangle, Snowflake, Truck } from "lucide-react";
import type { SimulationResult } from "../lib/types";
import { fmtDosr } from "../lib/utils";

interface Props {
  alertCount: number;
  search: string;
  onSearch: (v: string) => void;
  result: SimulationResult | null;
}

export default function Navbar({ alertCount, search, onSearch, result }: Props) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const forecasts = result?.forecasts ?? [];
  const critical = forecasts
    .filter((f) => f.risk_level === "CRITICAL")
    .sort((a, b) => a.days_of_stock_remaining - b.days_of_stock_remaining)
    .slice(0, 4);
  const warnings = forecasts.filter((f) => f.risk_level === "WARNING").length;
  const fefoRisk = forecasts.reduce((n, f) => n + f.batches.filter((b) => b.fefo_wastage_risk).length, 0);
  const transfers = result?.transfers.length ?? 0;
  const procurements = result?.procurements.length ?? 0;

  return (
    <header className="sticky top-0 z-40 border-b border-edge bg-obsidian/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-6 px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-crimson/15 border border-crimson/40">
            <Cross className="h-5 w-5 text-crimson" strokeWidth={2.5} />
          </span>
          <span className="text-sm font-extrabold uppercase tracking-[0.18em] text-ink">
            StockGuard<span className="text-crimson"> PHC</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-muted md:flex">
          <a href="#overview" className="transition hover:text-ink">Overview</a>
          <Link to="/dashboard" className="transition hover:text-ink">3D Network</Link>
          <Link to="/dashboard?drawer=simulator" className="transition hover:text-ink">Simulator</Link>
          <Link to="/dashboard?drawer=copilot" className="transition hover:text-ink">AI Copilot</Link>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search essential medicines…"
              className="h-9 w-56 rounded-lg border border-edge bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted/60 outline-none transition focus:border-edgehover focus:ring-1 focus:ring-crimson/40"
            />
          </div>

          <div className="relative" ref={panelRef}>
            <button
              onClick={() => setOpen((o) => !o)}
              className="relative grid h-9 w-9 place-items-center rounded-lg border border-edge bg-surface text-muted transition hover:border-edgehover hover:text-ink"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {alertCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-crimson px-1 text-[10px] font-bold text-white glow-crimson">
                  {alertCount}
                </span>
              )}
            </button>

            {open && (
              <div className="absolute right-0 top-11 z-50 w-80 overflow-hidden rounded-2xl border border-edge bg-surface shadow-2xl shadow-black/60">
                <div className="flex items-center justify-between border-b border-edge px-4 py-3">
                  <span className="text-xs font-bold uppercase tracking-widest text-ink">Alerts</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                    {result ? "Live scenario" : "Waiting for data"}
                  </span>
                </div>
                <ul className="max-h-80 divide-y divide-edge/60 overflow-y-auto">
                  {critical.map((f) => (
                    <li key={`${f.phc_id}-${f.medicine_id}`} className="flex items-start gap-2.5 px-4 py-2.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-crimson" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">
                          {f.medicine_name} · {f.phc_name}
                        </p>
                        <p className="text-[11px] text-muted">
                          CRITICAL · DoSR {fmtDosr(f.days_of_stock_remaining)}d · {f.recommended_action.slice(0, 60)}…
                        </p>
                      </div>
                    </li>
                  ))}
                  {warnings > 0 && (
                    <li className="flex items-start gap-2.5 px-4 py-2.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
                      <p className="text-xs text-ink">
                        <span className="font-bold text-warn">{warnings} WARNING</span>{" "}
                        <span className="text-muted">item(s) inside the safety buffer window</span>
                      </p>
                    </li>
                  )}
                  {fefoRisk > 0 && (
                    <li className="flex items-start gap-2.5 px-4 py-2.5">
                      <Snowflake className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                      <p className="text-xs text-ink">
                        <span className="font-bold text-sky-400">{fefoRisk} batch(es)</span>{" "}
                        <span className="text-muted">at FEFO expiry-wastage risk</span>
                      </p>
                    </li>
                  )}
                  {(transfers > 0 || procurements > 0) && (
                    <li className="flex items-start gap-2.5 px-4 py-2.5">
                      <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-healthy" />
                      <p className="text-xs text-ink">
                        <span className="font-bold text-healthy">{transfers} transfer(s)</span>
                        <span className="text-muted"> · </span>
                        <span className="font-bold text-warn">{procurements} procurement(s)</span>
                        <span className="text-muted"> recommended</span>
                      </p>
                    </li>
                  )}
                  {critical.length === 0 && warnings === 0 && fefoRisk === 0 && transfers === 0 && (
                    <li className="px-4 py-6 text-center text-xs text-muted">
                      All clear — no active alerts under the current scenario.
                    </li>
                  )}
                </ul>
                <Link
                  to="/dashboard"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between border-t border-edge px-4 py-2.5 text-[11px] font-bold uppercase tracking-wide text-crimson transition hover:bg-crimson/10"
                >
                  Open command dashboard <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          <Link
            to="/dashboard"
            className="hidden h-9 items-center rounded-lg bg-crimson px-4 text-sm font-bold text-white transition hover:brightness-110 sm:inline-flex"
          >
            Open Dashboard
          </Link>
        </div>
      </div>
    </header>
  );
}
