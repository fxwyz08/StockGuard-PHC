import { AnimatePresence, motion } from "framer-motion";
import { FlaskConical, Sparkles, X } from "lucide-react";
import type { DashboardCtx } from "../../pages/Dashboard";
import type { CopilotResponse } from "../../lib/types";
import { cn } from "../../lib/utils";
import CopilotPanel from "./CopilotPanel";
import SimulatorPanel from "./SimulatorPanel";

interface Props {
  open: boolean;
  tab: "copilot" | "simulator";
  onTab: (t: "copilot" | "simulator") => void;
  onClose: () => void;
  ctx: DashboardCtx;
  busy: boolean;
  lastResponse: CopilotResponse | null;
}

/** Slide-over drawer hosting the AI Copilot and Surge Simulator tabs. */
export default function CopilotDrawer({ open, tab, onTab, onClose, ctx, busy, lastResponse }: Props) {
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
            role="dialog"
            aria-modal="true"
            aria-label="AI Copilot and Surge Simulator"
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-edge bg-surface"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-edge px-5 py-4">
              <div className="flex gap-1 rounded-lg border border-edge bg-obsidian p-1" role="tablist">
                {(
                  [
                    { id: "copilot", label: "AI Copilot", icon: Sparkles },
                    { id: "simulator", label: "Simulator", icon: FlaskConical },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={tab === id}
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
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-obsidian hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {tab === "simulator" ? (
                <SimulatorPanel ctx={ctx} />
              ) : (
                <CopilotPanel ctx={ctx} busy={busy} lastResponse={lastResponse} />
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
