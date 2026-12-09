import {
  Bandage,
  Droplets,
  HeartPulse,
  LayoutGrid,
  Pill,
  Siren,
  Snowflake,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../lib/utils";

export interface DockCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  /** backend categories this dock tab aggregates; "cold-chain" is special-cased */
  match: (medicine: { category: string; cold_chain_required: boolean }) => boolean;
}

export const DOCK_CATEGORIES: DockCategory[] = [
  { id: "all", label: "All", icon: LayoutGrid, match: () => true },
  {
    id: "antibiotic",
    label: "Antibiotics",
    icon: Pill,
    match: (m) => m.category === "antibiotic",
  },
  {
    id: "rehydration",
    label: "ORS & Hydration",
    icon: Droplets,
    match: (m) => m.category === "rehydration",
  },
  {
    id: "maternal_emergency",
    label: "Maternal Care",
    icon: HeartPulse,
    match: (m) => m.category === "maternal_emergency",
  },
  {
    id: "cold-chain",
    label: "Cold-Chain",
    icon: Snowflake,
    match: (m) => m.cold_chain_required,
  },
  {
    id: "emergency",
    label: "Emergency",
    icon: Siren,
    match: (m) => m.category === "emergency",
  },
  {
    id: "analgesic_antipyretic",
    label: "Analgesics",
    icon: Bandage,
    match: (m) => m.category === "analgesic_antipyretic",
  },
];

interface Props {
  active: string;
  onChange: (id: string) => void;
}

export default function CategoryDock({ active, onChange }: Props) {
  return (
    <div className="w-full rounded-2xl border border-edge bg-surface/80 p-2 backdrop-blur">
      <div className="flex gap-1.5 overflow-x-auto">
        {DOCK_CATEGORIES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition",
              active === id
                ? "bg-crimson text-white glow-crimson"
                : "text-muted hover:bg-surface hover:text-ink"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
