import { useMemo } from "react";
import MultiSelect from "../MultiSelect";
import { shortClinic } from "../../lib/series";
import type { DashboardCtx } from "../../pages/Dashboard";

/** Shared Branch + Medicine multi-select controls for both bento charts. */
export default function ChartFilters({ ctx }: { ctx: DashboardCtx }) {
  const forecasts = ctx.result?.forecasts ?? [];
  const nodes = ctx.network?.nodes ?? [];

  const medicines = useMemo(() => {
    const seen = new Map<string, string>();
    for (const f of forecasts) if (!seen.has(f.medicine_id)) seen.set(f.medicine_id, f.medicine_name);
    return [...seen.entries()].map(([id, name]) => ({ id, label: name }));
  }, [forecasts]);

  const branchOptions = useMemo(
    () => nodes.map((n) => ({ id: n.phc_id, label: shortClinic(n.name) })),
    [nodes]
  );

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <MultiSelect
        label="Branch"
        options={branchOptions}
        selected={ctx.selBranches}
        onToggle={ctx.toggleBranch}
        onClear={ctx.clearBranches}
        allLabel="All PHCs"
      />
      <MultiSelect
        label="Medicine"
        options={medicines}
        selected={ctx.selMeds}
        onToggle={ctx.toggleMed}
        onClear={ctx.clearMeds}
        allLabel="Top Risk"
      />
    </div>
  );
}
