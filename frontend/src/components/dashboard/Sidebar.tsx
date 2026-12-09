import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Boxes,
  Building2,
  Cross,
  LayoutDashboard,
  Pill,
  Shuffle,
  Sparkles,
  Timer,
} from "lucide-react";
import { cn } from "../../lib/utils";

interface Props {
  active: string;
  onNavigate: (id: string) => void;
}

const ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "transfers", label: "Transfer Queue", icon: Shuffle },
  { id: "medicines", label: "Medicines", icon: Pill },
  { id: "clinics", label: "PHC Clinics", icon: Building2 },
  { id: "expiry", label: "Expiry Watch", icon: Timer },
  { id: "simulator", label: "Surge Simulator", icon: Boxes },
  { id: "copilot", label: "AI Copilot", icon: Sparkles },
];

export default function Sidebar({ active, onNavigate }: Props) {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-edge bg-surface/60 md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-edge px-5">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-crimson/15 border border-crimson/40">
          <Cross className="h-4 w-4 text-crimson" strokeWidth={2.5} />
        </span>
        <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-ink">
          StockGuard<span className="text-crimson"> PHC</span>
        </span>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onNavigate(id)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition",
              active === id
                ? "bg-crimson/15 text-crimson border border-crimson/30"
                : "text-muted hover:bg-surface hover:text-ink border border-transparent"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>

      <div className="border-t border-edge p-3">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-muted transition hover:bg-surface hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Back to site
        </Link>
      </div>
    </aside>
  );
}
