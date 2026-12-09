import { useEffect, useMemo, useState } from "react";
import Navbar from "../components/Navbar";
import Hero from "../components/Hero";
import CategoryDock, { DOCK_CATEGORIES } from "../components/CategoryDock";
import StockPreview from "../components/StockPreview";
import { getNetwork, simulate } from "../lib/api";
import type { MedicineForecast, NetworkResponse, SimulationResult } from "../lib/types";

export default function Landing() {
  const [network, setNetwork] = useState<NetworkResponse | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [activeDock, setActiveDock] = useState("all");
  const [search, setSearch] = useState("");
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    let alive = true;
    getNetwork()
      .then((n) => alive && setNetwork(n))
      .catch(() => alive && setConnected(false));
    simulate({})
      .then((r) => alive && setResult(r))
      .catch(() => alive && setConnected(false));
    return () => {
      alive = false;
    };
  }, []);

  const hotEdges = useMemo(() => {
    const s = new Set<string>();
    for (const t of result?.transfers ?? []) s.add(`${t.source_phc}|${t.target_phc}`);
    return s;
  }, [result]);

  const dock = DOCK_CATEGORIES.find((c) => c.id === activeDock)!;
  const filtered: MedicineForecast[] = useMemo(() => {
    const forecasts = result?.forecasts ?? [];
    if (dock.id === "all") return forecasts;
    return forecasts.filter((f) => dock.match(f));
  }, [result, dock]);

  const alertCount =
    (result?.summary.risk_counts.CRITICAL ?? 0) + (result?.summary.risk_counts.WARNING ?? 0);

  return (
    <div className="min-h-full overflow-x-hidden">
      <Navbar alertCount={alertCount} search={search} onSearch={setSearch} result={result} />
      {!connected && (
        <div className="border-b border-warn/30 bg-warn/10 px-6 py-2 text-center text-xs font-semibold text-warn">
          Backend unreachable — showing demo shell. Start the API on :8000 for live data.
        </div>
      )}
      <Hero network={network} hotEdges={hotEdges} />

      <section className="mx-auto max-w-[1440px] px-6 pb-24">
        <CategoryDock active={activeDock} onChange={setActiveDock} />
        <div className="mt-6">
          <StockPreview forecasts={filtered} search={search} />
        </div>
        {result && result.transfers.length > 0 && (
          <p className="mt-4 text-center text-xs text-muted">
            {result.transfers.length} inter-PHC transfer
            {result.transfers.length === 1 ? "" : "s"} currently recommended — open the
            dashboard to execute.
          </p>
        )}
      </section>
    </div>
  );
}
