"""Deterministic stockout forecasting for the StockGuard PHC network.

Public surface: dataset loading, the cached :func:`simulate` entrypoint,
and baseline risk summaries. Forecast math lives in
:mod:`src.engine.items` (per-item orchestration) and
:mod:`src.engine.risk` (scalar helpers); redistribution lives in
:mod:`src.engine.optimizer`. Re-exports keep ``src.engine.forecaster``
the stable import path used across the codebase.
"""

from __future__ import annotations

import json
from datetime import date
from functools import lru_cache
from pathlib import Path

from src.config import get_settings
from src.engine.items import compute_forecasts, forecast_item  # noqa: F401  (re-export)
from src.engine.optimizer import optimize_network
from src.engine.risk import classify_risk  # noqa: F401  (re-export)
from src.models.schemas import (
    NetworkDataset,
    RiskLevel,
    SimulationParams,
    SimulationResult,
)

_REPO_ROOT = Path(__file__).resolve().parents[2]


# ---------------------------------------------------------------------------
# Dataset loading (cached for process lifetime)
# ---------------------------------------------------------------------------


@lru_cache(maxsize=1)
def load_dataset(dataset_path: str | None = None) -> NetworkDataset:
    """Load and validate the PHC network dataset exactly once.

    Args:
        dataset_path: Optional override path; defaults to ``settings.dataset_path``
            resolved against the repository root.

    Returns:
        The validated :class:`NetworkDataset`.

    Raises:
        FileNotFoundError: If the dataset JSON file does not exist.
        ValueError: If the JSON is malformed.
        pydantic.ValidationError: If the JSON fails schema validation.
    """
    settings = get_settings()
    path = Path(dataset_path) if dataset_path else _REPO_ROOT / settings.dataset_path
    if not path.is_absolute():
        path = _REPO_ROOT / path
    if not path.is_file():
        raise FileNotFoundError(f"Dataset not found: {path}")
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"Dataset is not valid JSON: {path}") from exc
    return NetworkDataset.model_validate(raw)


# ---------------------------------------------------------------------------
# Cached simulation entrypoint
# ---------------------------------------------------------------------------


@lru_cache(maxsize=256)
def _simulate_cached(
    as_of_iso: str,
    surge: float,
    category: str,
    route_delay: int,
    outage: bool,
    phc_id: str,
) -> SimulationResult:
    """Cached simulation core keyed on primitive parameter values."""
    dataset = load_dataset()
    settings = get_settings()
    params = SimulationParams(
        surge_multiplier=surge,
        route_delay_days=route_delay,
        affected_category=category or None,
        cold_chain_outage=outage,
        phc_id=phc_id or None,
        as_of=date.fromisoformat(as_of_iso),
    )

    forecasts = compute_forecasts(dataset, params, settings.safety_buffer_days)
    transfers, procurements = optimize_network(
        dataset,
        forecasts,
        params,
        safety_buffer=settings.safety_buffer_days,
        surplus_horizon=settings.surplus_horizon_days,
        cold_chain_window_hours=settings.cold_chain_transfer_window_hours,
    )

    counts = {level.value: 0 for level in RiskLevel}
    for f in forecasts:
        counts[f.risk_level.value] += 1
    wastage = sum(1 for f in forecasts for b in f.batches if b.fefo_wastage_risk)

    return SimulationResult(
        as_of=params.as_of or date.today(),
        params=params,
        forecasts=forecasts,
        transfers=transfers,
        procurements=procurements,
        summary={
            "total_items": len(forecasts),
            "risk_counts": counts,
            "fefo_wastage_flags": wastage,
            "transfer_recommendations": len(transfers),
            "procurement_recommendations": len(procurements),
        },
    )


def simulate(params: SimulationParams) -> SimulationResult:
    """Run a cached deterministic simulation for the given parameters.

    Results are memoized via :func:`functools.lru_cache` on the primitive
    parameter values, so repeated identical scenarios are free.

    Args:
        params: Simulation parameters (surge, delay, scope, outage, date).

    Returns:
        The full :class:`SimulationResult` with forecasts, transfers,
        procurements, and summary counts.
    """
    as_of = params.as_of or date.today()
    result = _simulate_cached(
        as_of_iso=as_of.isoformat(),
        surge=params.surge_multiplier,
        category=params.affected_category or "",
        route_delay=params.route_delay_days,
        outage=params.cold_chain_outage,
        phc_id=params.phc_id or "",
    )
    # Return a copy with the resolved params so callers see the effective as_of.
    return result.model_copy(update={"params": params.model_copy(update={"as_of": as_of})})


def network_risk_summary(dataset: NetworkDataset) -> dict[str, dict[str, int]]:
    """Baseline (no surge) risk counts per PHC for the /network endpoint.

    Args:
        dataset: The loaded network dataset.

    Returns:
        Mapping of ``phc_id`` to ``{"HEALTHY": n, "WARNING": n, "CRITICAL": n}``.
    """
    params = SimulationParams()
    forecasts = compute_forecasts(dataset, params, get_settings().safety_buffer_days)
    summary: dict[str, dict[str, int]] = {
        p.phc_id: {"HEALTHY": 0, "WARNING": 0, "CRITICAL": 0} for p in dataset.phcs
    }
    for f in forecasts:
        summary[f.phc_id][f.risk_level.value] += 1
    return summary


__all__ = [
    "classify_risk",
    "compute_forecasts",
    "forecast_item",
    "load_dataset",
    "network_risk_summary",
    "simulate",
]
