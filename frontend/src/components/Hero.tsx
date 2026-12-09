import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, FlaskConical, ShieldCheck, Snowflake, Truck, Zap } from "lucide-react";
import NetworkScene from "./NetworkScene";
import type { NetworkEdge, NetworkResponse, PHCNode } from "../lib/types";

interface Props {
  network: NetworkResponse | null;
  hotEdges: Set<string>;
}

const BADGES = [
  { icon: Zap, label: "Predictive Burn Rate" },
  { icon: ShieldCheck, label: "FEFO Expiry Guard" },
  { icon: Truck, label: "Inter-PHC Transfers" },
];

export default function Hero({ network, hotEdges }: Props) {
  const nodes: PHCNode[] = network?.nodes ?? [];
  const edges: NetworkEdge[] = network?.edges ?? [];

  return (
    <section id="overview" className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_20%,rgba(239,35,60,0.08),transparent)]" />
      <div className="mx-auto grid max-w-[1440px] gap-10 px-6 pb-16 pt-14 lg:grid-cols-2 lg:items-center lg:pb-24 lg:pt-20">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        >
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-edge bg-surface px-3 py-1 text-xs font-semibold uppercase tracking-widest text-muted">
            <Snowflake className="h-3.5 w-3.5 text-crimson" />
            Rural PHC Supply Chain Copilot
          </p>
          <h1 className="text-5xl font-extrabold uppercase leading-[0.95] tracking-tight text-ink sm:text-6xl xl:text-7xl">
            Essential care.
            <br />
            Stocked{" "}
            <span className="text-crimson" style={{ textShadow: "0 0 32px rgba(239,35,60,0.45)" }}>
              before crisis.
            </span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-muted">
            StockGuard PHC forecasts days-of-stock across remote clinics, catches
            FEFO expiry waste before it happens, and reroutes surplus medicine
            between neighboring PHCs — before the monsoon does.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              to="/dashboard"
              className="glow-crimson inline-flex h-12 items-center gap-2 rounded-xl bg-crimson px-6 text-sm font-bold uppercase tracking-wide text-white transition hover:brightness-110"
            >
              Launch Command Center <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-edgehover bg-surface px-6 text-sm font-bold uppercase tracking-wide text-ink transition hover:border-crimson/60 hover:text-crimson"
            >
              <FlaskConical className="h-4 w-4" /> Run Surge Simulation
            </Link>
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            {BADGES.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-2 rounded-full border border-edge bg-surface/70 px-3.5 py-1.5 text-xs font-semibold text-muted"
              >
                <Icon className="h-3.5 w-3.5 text-crimson" />
                {label}
              </span>
            ))}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.15, ease: "easeOut" }}
          className="relative h-[420px] lg:h-[560px]"
        >
          <div className="absolute inset-0 rounded-3xl border border-edge bg-surface/40" />
          {nodes.length > 0 ? (
            <NetworkScene
              nodes={nodes}
              edges={edges}
              hotEdges={hotEdges}
              className="absolute inset-0 rounded-3xl"
            />
          ) : (
            <div className="grid h-full place-items-center text-sm text-muted">
              Connecting to supply network…
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}
