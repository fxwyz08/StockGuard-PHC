import type { MedicineForecast } from "./types";
import { MAX_CHART_SERIES } from "../constants/thresholds";

export interface SeriesItem {
  key: string;
  label: string;
  branch: string;
  med: string;
  forecast: MedicineForecast;
  color: string;
}

export const SERIES_CAP = MAX_CHART_SERIES;

/** Golden-angle hue rotation — keeps adjacent series visually distinct at any count. */
export function seriesColor(i: number): string {
  return `hsl(${Math.round((i * 137.508) % 360)} 75% 60%)`;
}

export function shortClinic(name: string): string {
  return name.replace(/\s*PHC\s*$/i, "").replace(/\s*District\s*Hub\s*$/i, " Hub");
}

function toItem(f: MedicineForecast, i: number): SeriesItem {
  return {
    key: `${f.phc_id}|${f.medicine_id}`,
    label: `${f.medicine_name} · ${shortClinic(f.phc_name)}`,
    branch: shortClinic(f.phc_name),
    med: f.medicine_name,
    forecast: f,
    color: seriesColor(i),
  };
}

/**
 * Resolve overlay series from the shared chart filters.
 * - No medicines selected: top at-risk forecasts (lowest DoSR), branch-filtered.
 * - Medicines selected: every selected medicine × every selected branch
 *   (empty branch set = all PHCs), capped at SERIES_CAP.
 */
export function resolveSeries(
  forecasts: MedicineForecast[],
  selBranches: Set<string>,
  selMeds: Set<string>
): SeriesItem[] {
  const inBranch = (f: MedicineForecast) => selBranches.size === 0 || selBranches.has(f.phc_id);

  if (selMeds.size === 0) {
    return forecasts
      .filter((f) => f.days_of_stock_remaining < 9000 && f.valid_units > 0 && inBranch(f))
      .sort((a, b) => a.days_of_stock_remaining - b.days_of_stock_remaining)
      .slice(0, SERIES_CAP)
      .map(toItem);
  }

  const picked: MedicineForecast[] = [];
  for (const med of selMeds) {
    for (const f of forecasts) {
      if (f.medicine_id === med && inBranch(f)) picked.push(f);
    }
  }
  return picked.slice(0, SERIES_CAP).map(toItem);
}
