import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface MultiSelectOption {
  id: string;
  label: string;
}

interface Props {
  label: string;
  options: MultiSelectOption[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onClear: () => void;
  allLabel?: string;
}

export default function MultiSelect({ label, options, selected, onToggle, onClear, allLabel = "All" }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const summary =
    selected.size === 0
      ? allLabel
      : selected.size === 1
        ? (options.find((o) => o.id === [...selected][0])?.label ?? `${selected.size} selected`)
        : `${selected.size} selected`;

  return (
    <div
      ref={ref}
      className="relative"
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 items-center gap-1.5 rounded-md border border-[#27272A] bg-[#18181B] px-2 text-[11px] font-semibold text-zinc-200 outline-none transition hover:border-[#3F3F46] focus:border-[#EF233C]"
      >
        <span className="text-zinc-500">{label}</span>
        <span className="max-w-[110px] truncate text-zinc-200">{summary}</span>
        {selected.size > 0 && (
          <span className="rounded-full bg-crimson/20 px-1.5 text-[9px] font-bold text-crimson">{selected.size}</span>
        )}
        <ChevronDown className={`h-3 w-3 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 w-56 pt-1">
          <div className="overflow-hidden rounded-lg border border-[#27272A] bg-[#18181B] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#27272A] px-2.5 py-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
            {selected.size > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="text-[10px] font-bold uppercase text-crimson hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <ul className="max-h-36 overflow-y-auto py-1">
            {options.map((o) => {
              const checked = selected.has(o.id);
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => onToggle(o.id)}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[11px] text-zinc-300 transition hover:bg-[#27272A]/60"
                  >
                    <span
                      className={`grid h-3.5 w-3.5 place-items-center rounded border ${
                        checked ? "border-crimson bg-crimson text-white" : "border-[#3F3F46] bg-transparent"
                      }`}
                    >
                      {checked && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </span>
                    <span className="truncate">{o.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          </div>
        </div>
      )}
    </div>
  );
}
