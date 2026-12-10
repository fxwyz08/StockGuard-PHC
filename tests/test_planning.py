"""Tests for preventive planning, terrain routing, and dataset integrity."""

from __future__ import annotations

from datetime import date

import pytest
from src.engine.forecaster import (
    compute_forecasts,
    forecast_item,
    load_dataset,
    simulate,
)
from src.models.schemas import (
    PHC,
    Batch,
    InventoryItem,
    Medicine,
    RiskLevel,
    SimulationParams,
)

AS_OF = date(2026, 12, 9)


@pytest.fixture(scope="module")
def dataset():
    return load_dataset()


# ---------------------------------------------------------------------------
# Preventive planning: stockout date, order-by deadline, root cause
# ---------------------------------------------------------------------------


def test_stockout_and_order_by_dates(dataset):
    params = SimulationParams(as_of=AS_OF)
    forecasts = compute_forecasts(dataset, params, safety_buffer=3)
    ors_rv = next(f for f in forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors")
    # DoSR 12.73 -> stockout ~13 days out; order-by = stockout - lead(10d)
    assert ors_rv.predicted_stockout_date == date(2026, 12, 22)
    assert ors_rv.order_by_date == date(2026, 12, 12)
    assert ors_rv.order_by_date < ors_rv.predicted_stockout_date


def test_zero_burn_has_no_planning_dates(dataset):
    med = Medicine(
        medicine_id="test_med",
        name="Test",
        category="test",
        form="tab",
        unit="tab",
        cold_chain_required=False,
        supplier_lead_time_days=7,
    )
    phc = PHC(phc_id="PHC-Test", name="Test PHC", latitude=0.0, longitude=0.0)
    item = InventoryItem(
        phc_id="PHC-Test",
        medicine_id="test_med",
        daily_dispensing_rate=0.0,
        batches=(Batch(batch_id="B1", quantity_units=100, expiry_date=date(2027, 1, 1)),),
    )
    f = forecast_item(dataset, item, med, phc, SimulationParams(as_of=AS_OF), AS_OF, 3)
    assert f.predicted_stockout_date is None
    assert f.order_by_date is None
    assert f.root_cause is None


def test_root_cause_attribution(dataset):
    base = compute_forecasts(dataset, SimulationParams(as_of=AS_OF), safety_buffer=3)
    ors_rv = next(f for f in base if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors")
    # WARNING with no surge/delay/outage driver -> baseline deficit
    assert ors_rv.root_cause == "BASELINE_DEFICIT"

    surged = simulate(
        SimulationParams(as_of=AS_OF, surge_multiplier=2.0, affected_category="rehydration")
    )
    ors_s = next(
        f for f in surged.forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_s.root_cause == "OUTBREAK_SURGE"

    delayed = simulate(SimulationParams(as_of=AS_OF, route_delay_days=10))
    ors_d = next(
        f for f in delayed.forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_d.root_cause == "SUPPLIER_DELAY"

    outage = simulate(
        SimulationParams(as_of=AS_OF, cold_chain_outage=True, phc_id="PHC-River-Valley")
    )
    insulin = next(
        f for f in outage.forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "insulin"
    )
    assert insulin.root_cause == "COLD_CHAIN_RISK"

    healthy = next(f for f in base if f.risk_level is RiskLevel.HEALTHY)
    assert healthy.root_cause is None


# ---------------------------------------------------------------------------
# Terrain-weighted routing & clinical continuity
# ---------------------------------------------------------------------------


def test_transfers_carry_terrain_detail(dataset):
    result = simulate(
        SimulationParams(as_of=AS_OF, surge_multiplier=2.0, affected_category="rehydration")
    )
    assert result.transfers
    for t in result.transfers:
        assert t.distance_km > 0
        assert t.route_condition
        assert t.effective_transit_hours >= t.estimated_transit_hours


def test_terrain_factor_values():
    from src.engine.optimizer import effective_transit_hours, terrain_factor
    from src.models.schemas import TransitLink

    assert terrain_factor("all_weather_road") == pytest.approx(1.0)
    assert terrain_factor("mountain_road") == pytest.approx(1.35)
    assert terrain_factor("river_road_flood_prone") == pytest.approx(1.5)
    assert terrain_factor("unknown_track") > 1.0  # conservative default

    link = TransitLink(
        from_phc="A",
        to_phc="B",
        distance_km=40.0,
        transit_hours=3.0,
        route_condition="river_road_flood_prone",
    )
    assert effective_transit_hours(link) == pytest.approx(4.5)


def test_procurements_include_clinical_alternatives(dataset):
    result = simulate(
        SimulationParams(as_of=AS_OF, surge_multiplier=2.5, affected_category="rehydration")
    )
    assert result.procurements
    for p in result.procurements:
        assert p.clinical_alternatives
        assert all(isinstance(a, str) and a for a in p.clinical_alternatives)


# ---------------------------------------------------------------------------
# Dataset corruption handling
# ---------------------------------------------------------------------------


def test_load_dataset_missing_file(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_dataset(str(tmp_path / "nonexistent.json"))


def test_load_dataset_corrupt_json(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text("{not json", encoding="utf-8")
    load_dataset.cache_clear()
    try:
        with pytest.raises(ValueError):
            load_dataset(str(bad))
    finally:
        load_dataset.cache_clear()


# ---------------------------------------------------------------------------
# Surge scenarios
# ---------------------------------------------------------------------------


def test_rehydration_surge_triggers_critical_and_actions(dataset):
    params = SimulationParams(as_of=AS_OF, surge_multiplier=3.0, affected_category="rehydration")
    result = simulate(params)
    ors_rv = next(
        f for f in result.forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_rv.risk_level is RiskLevel.CRITICAL
    assert ors_rv.burn_rate_effective == pytest.approx(165.0)
    # Unaffected category stays at baseline burn
    pcm = next(
        f
        for f in result.forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "paracetamol"
    )
    assert pcm.burn_rate_effective == pytest.approx(30.0)
    assert result.summary["risk_counts"]["CRITICAL"] >= 1
    assert len(result.transfers) + len(result.procurements) >= 1


def test_phc_scoped_surge_only_affects_that_clinic(dataset):
    params = SimulationParams(as_of=AS_OF, surge_multiplier=4.0, phc_id="PHC-North-Hill")
    result = simulate(params)
    ors_nh = next(
        f for f in result.forecasts if f.phc_id == "PHC-North-Hill" and f.medicine_id == "ors"
    )
    ors_rv = next(
        f for f in result.forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_nh.burn_rate_effective == pytest.approx(160.0)
    assert ors_rv.burn_rate_effective == pytest.approx(55.0)


def test_route_delay_worsens_risk_classification(dataset):
    params = SimulationParams(as_of=AS_OF, route_delay_days=10)
    result = simulate(params)
    # RV ORS: DoSR ~12.7 vs lead 10+10=20 -> now CRITICAL
    ors_rv = next(
        f for f in result.forecasts if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_rv.risk_level is RiskLevel.CRITICAL
    assert ors_rv.lead_time_effective_days == 20
