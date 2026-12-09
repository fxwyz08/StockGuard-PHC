import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Sidebar from "../components/dashboard/Sidebar";
import TopBar from "../components/dashboard/TopBar";
import KpiRow from "../components/dashboard/KpiRow";
import ConsumptionChart from "../components/dashboard/ConsumptionChart";
import TransferQueue from "../components/dashboard/TransferQueue";
import DepletionChart from "../components/dashboard/DepletionChart";
import InventoryTable from "../components/dashboard/InventoryTable";
import ExpiryWatch from "../components/dashboard/ExpiryWatch";
import ClinicCards from "../components/dashboard/ClinicCards";
import CopilotDrawer from "../components/dashboard/CopilotDrawer";
import { copilotQuery, getHealth, getNetwork, simulate } from "../lib/api";
import type {
  CopilotResponse,
  NetworkResponse,
  SimulationParams,
  SimulationResult,
} from "../lib/types";

export interface DashboardCtx {
  network: NetworkResponse | null;
  baseline: SimulationResult | null;
  result: SimulationResult | null;
  params: SimulationParams;
  connected: boolean;
  llmMode: string;
  applyParams: (p: SimulationParams) => void;
  runCopilot: (q: string) => Promise<CopilotResponse>;
  selBranches: Set<string>;
  selMeds: Set<string>;
  toggleBranch: (id: string) => void;
  toggleMed: (id: string) => void;
  clearBranches: () => void;
  clearMeds: () => void;
  tableFocus: { category?: string; medicine_id?: string; phc_id?: string } | null;
  setTableFocus: (v: { category?: string; medicine_id?: string; phc_id?: string } | null) => void;
}

export default function Dashboard() {
  const [network, setNetwork] = useState<NetworkResponse | null>(null);
  const [baseline, setBaseline] = useState<SimulationResult | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [params, setParams] = useState<SimulationParams>({});
  const [connected, setConnected] = useState(true);
  const [llmMode, setLlmMode] = useState("fallback");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"copilot" | "simulator">("copilot");
  const [searchParams] = useSearchParams();
  const [selBranches, setSelBranches] = useState<Set<string>>(() => new Set());
  const [selMeds, setSelMeds] = useState<Set<string>>(() => new Set());
  const [tableFocus, setTableFocus] = useState<{ category?: string; medicine_id?: string; phc_id?: string } | null>(null);

  const toggleBranch = useCallback((id: string) => {
    setSelBranches((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const toggleMed = useCallback((id: string) => {
    setSelMeds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const clearBranches = useCallback(() => setSelBranches(new Set()), []);
  const clearMeds = useCallback(() => setSelMeds(new Set()), []);
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [lastCopilot, setLastCopilot] = useState<CopilotResponse | null>(null);

  useEffect(() => {
    let alive = true;
    getHealth()
      .then((h) => alive && setLlmMode(h.llm_mode))
      .catch(() => {});
    getNetwork()
      .then((n) => alive && setNetwork(n))
      .catch(() => alive && setConnected(false));
    simulate({})
      .then((r) => {
        if (!alive) return;
        setBaseline(r);
        setResult(r);
      })
      .catch(() => alive && setConnected(false));
    return () => {
      alive = false;
    };
  }, []);

  const applyParams = useCallback((p: SimulationParams) => {
    setParams(p);
    simulate(p)
      .then(setResult)
      .catch(() => setConnected(false));
  }, []);

  const runCopilot = useCallback(async (q: string) => {
    setCopilotBusy(true);
    try {
      const resp = await copilotQuery(q);
      setLastCopilot(resp);
      // Auto-apply the parsed scenario so every visual updates instantly.
      const { as_of, ...scenario } = resp.parsed_params;
      void as_of;
      applyParams(scenario);
      return resp;
    } finally {
      setCopilotBusy(false);
    }
  }, [applyParams]);

  const ctx: DashboardCtx = useMemo(
    () => ({ network, baseline, result, params, connected, llmMode, applyParams, runCopilot, selBranches, selMeds, toggleBranch, toggleMed, clearBranches, clearMeds, tableFocus, setTableFocus }),
    [network, baseline, result, params, connected, llmMode, applyParams, runCopilot, selBranches, selMeds, toggleBranch, toggleMed, clearBranches, clearMeds, tableFocus]
  );

  const openDrawer = (tab: "copilot" | "simulator") => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  // Deep-link support: /dashboard?drawer=copilot|simulator opens the drawer.
  useEffect(() => {
    const tab = searchParams.get("drawer");
    if (tab === "copilot" || tab === "simulator") openDrawer(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  return (
    <div className="flex min-h-screen bg-obsidian">
      <Sidebar active="overview" onNavigate={(id) => {
        if (id === "copilot" || id === "simulator") openDrawer(id);
        else document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
      }} />

      <main className="flex-1 overflow-x-hidden">
        <TopBar
          result={result}
          connected={connected}
          onOpenSimulator={() => openDrawer("simulator")}
        />

        <div className="mx-auto max-w-[1440px] space-y-5 px-6 py-6">
          <KpiRow ctx={ctx} />

          <div className="grid gap-5 lg:grid-cols-2">
            <ConsumptionChart ctx={ctx} />
            <DepletionChart ctx={ctx} />
          </div>

          <div id="transfers" className="scroll-mt-24">
            <TransferQueue ctx={ctx} />
          </div>

          <div id="medicines" className="scroll-mt-24">
            <InventoryTable ctx={ctx} />
          </div>

          <div id="expiry" className="scroll-mt-24">
            <ExpiryWatch ctx={ctx} />
          </div>

          <div id="clinics" className="scroll-mt-24">
            <ClinicCards ctx={ctx} />
          </div>
        </div>
      </main>

      <CopilotDrawer
        open={drawerOpen}
        tab={drawerTab}
        onTab={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        ctx={ctx}
        busy={copilotBusy}
        lastResponse={lastCopilot}
      />
    </div>
  );
}
