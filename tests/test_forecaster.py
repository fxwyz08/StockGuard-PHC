"""Unit tests for the deterministic forecasting & optimization engine."""

from __future__ import annotations

from datetime import date

import pytest

from src.engine.forecaster import (
    classify_risk,
    compute_forecasts,
    forecast_item,
    load_dataset,
    simulate,
)
from src.engine.optimizer import _deficit_units, _donor_surplus_units
from src.models.schemas import (
    Batch,
    InventoryItem,
    Medicine,
    MedicineForecast,
    PHC,
    RiskLevel,
    SimulationParams,
)

AS_OF = date(2026, 12, 9)


@pytest.fixture(scope="module")
def dataset():
    return load_dataset()


def _fc(phc_id, med_id, risk, dosr, valid, burn, lead, buffer=3):
    return MedicineForecast(
        phc_id=phc_id,
        phc_name=phc_id,
        medicine_id=med_id,
        medicine_name=med_id,
        category="test",
        unit="unit",
        cold_chain_required=False,
        risk_level=risk,
        status_label="",
        days_of_stock_remaining=dosr,
        valid_units=valid,
        quarantined_units=0,
        burn_rate_base=burn,
        surge_multiplier=1.0,
        burn_rate_effective=burn,
        supplier_lead_time_days=lead,
        route_delay_days=0,
        lead_time_effective_days=lead,
        safety_buffer_days=buffer,
    )


# ---------------------------------------------------------------------------
# Dataset integrity
# ---------------------------------------------------------------------------


def test_dataset_shape(dataset):
    assert len(dataset.phcs) == 3
    assert len(dataset.medicines) == 18
    assert len(dataset.inventory) == 54
    assert len(dataset.transit_links) == 6


def test_dataset_all_medicines_stocked_everywhere(dataset):
    keys = {(i.phc_id, i.medicine_id) for i in dataset.inventory}
    expected = {(p.phc_id, m.medicine_id) for p in dataset.phcs for m in dataset.medicines}
    assert keys == expected


# ---------------------------------------------------------------------------
# Baseline forecast behavior
# ---------------------------------------------------------------------------


def test_baseline_river_valley_ors_is_warning(dataset):
    params = SimulationParams(as_of=AS_OF)
    forecasts = compute_forecasts(dataset, params, safety_buffer=3)
    ors_rv = next(
        f for f in forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    # 700 units / 55 per day = ~12.7 DoSR; lead 10 + buffer 3 -> WARNING
    assert ors_rv.risk_level is RiskLevel.WARNING
    assert ors_rv.days_of_stock_remaining == pytest.approx(12.73, abs=0.01)


def test_expired_batch_excluded_from_usable_stock(dataset):
    params = SimulationParams(as_of=AS_OF)
    forecasts = compute_forecasts(dataset, params, safety_buffer=3)
    alb_ch = next(
        f for f in forecasts
        if f.phc_id == "PHC-Central-Hub" and f.medicine_id == "albendazole"
    )
    # ALB-CH-2506 expired 2026-08-31 -> only the 120-unit batch counts
    assert alb_ch.valid_units == 120
    assert alb_ch.quarantined_units == 50
    expired = next(b for b in alb_ch.batches if b.batch_id == "ALB-CH-2506")
    assert not expired.usable
    assert expired.unusable_reason == "expired_quarantined"


def test_fefo_wastage_flag_on_expiring_batch(dataset):
    params = SimulationParams(as_of=AS_OF)
    forecasts = compute_forecasts(dataset, params, safety_buffer=3)
    pcm_rv = next(
        f for f in forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "paracetamol"
    )
    expiring = next(b for b in pcm_rv.batches if b.batch_id == "PCM-RV-2509")
    # 5 days to expiry < 300 units / 30 per day = 10 days of supply
    assert expiring.fefo_wastage_risk is True
    # FEFO ordering: earliest expiry first
    assert pcm_rv.batches[0].batch_id == "PCM-RV-2509"


def test_cold_chain_outage_quarantines_cold_chain_stock(dataset):
    params = SimulationParams(as_of=AS_OF, cold_chain_outage=True, phc_id="PHC-River-Valley")
    forecasts = compute_forecasts(dataset, params, safety_buffer=3)
    insulin = next(
        f for f in forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "insulin"
    )
    assert insulin.valid_units == 0
    assert insulin.quarantined_units == 180
    assert insulin.cold_chain_outage is True
    assert insulin.risk_level is RiskLevel.CRITICAL
    # Non-cold-chain items unaffected
    ors = next(
        f for f in forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors.valid_units == 700


# ---------------------------------------------------------------------------
# Surge scenarios
# ---------------------------------------------------------------------------


def test_rehydration_surge_triggers_critical_and_actions(dataset):
    params = SimulationParams(
        as_of=AS_OF, surge_multiplier=3.0, affected_category="rehydration"
    )
    result = simulate(params)
    ors_rv = next(
        f for f in result.forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_rv.risk_level is RiskLevel.CRITICAL
    assert ors_rv.burn_rate_effective == pytest.approx(165.0)
    # Unaffected category stays at baseline burn
    pcm = next(
        f for f in result.forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "paracetamol"
    )
    assert pcm.burn_rate_effective == pytest.approx(30.0)
    assert result.summary["risk_counts"]["CRITICAL"] >= 1
    assert len(result.transfers) + len(result.procurements) >= 1


def test_phc_scoped_surge_only_affects_that_clinic(dataset):
    params = SimulationParams(
        as_of=AS_OF, surge_multiplier=4.0, phc_id="PHC-North-Hill"
    )
    result = simulate(params)
    ors_nh = next(
        f for f in result.forecasts
        if f.phc_id == "PHC-North-Hill" and f.medicine_id == "ors"
    )
    ors_rv = next(
        f for f in result.forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_nh.burn_rate_effective == pytest.approx(160.0)
    assert ors_rv.burn_rate_effective == pytest.approx(55.0)


def test_route_delay_worsens_risk_classification(dataset):
    params = SimulationParams(as_of=AS_OF, route_delay_days=10)
    result = simulate(params)
    # RV ORS: DoSR ~12.7 vs lead 10+10=20 -> now CRITICAL
    ors_rv = next(
        f for f in result.forecasts
        if f.phc_id == "PHC-River-Valley" and f.medicine_id == "ors"
    )
    assert ors_rv.risk_level is RiskLevel.CRITICAL
    assert ors_rv.lead_time_effective_days == 20


# ---------------------------------------------------------------------------
# Edge cases & pure functions
# ---------------------------------------------------------------------------


def test_zero_stock_is_critical():
    med = Medicine(
        medicine_id="test_med", name="Test", category="test", form="tab",
        unit="tab", cold_chain_required=False, supplier_lead_time_days=7,
    )
    phc = PHC(
        phc_id="PHC-Test", name="Test PHC", latitude=0.0, longitude=0.0,
    )
    item = InventoryItem(
        phc_id="PHC-Test", medicine_id="test_med",
        daily_dispensing_rate=10.0, batches=(),
    )
    dataset = load_dataset()
    f = forecast_item(dataset, item, med, phc, SimulationParams(as_of=AS_OF), AS_OF, 3)
    assert f.valid_units == 0
    assert f.risk_level is RiskLevel.CRITICAL
    assert f.days_of_stock_remaining == 0.0


def test_zero_burn_rate_gives_capped_dosr():
    med = Medicine(
        medicine_id="test_med", name="Test", category="test", form="tab",
        unit="tab", cold_chain_required=False, supplier_lead_time_days=7,
    )
    phc = PHC(phc_id="PHC-Test", name="Test PHC", latitude=0.0, longitude=0.0)
    item = InventoryItem(
        phc_id="PHC-Test", medicine_id="test_med", daily_dispensing_rate=0.0,
        batches=(Batch(batch_id="B1", quantity_units=100, expiry_date=date(2027, 1, 1)),),
    )
    dataset = load_dataset()
    f = forecast_item(dataset, item, med, phc, SimulationParams(as_of=AS_OF), AS_OF, 3)
    assert f.risk_level is RiskLevel.HEALTHY
    assert f.days_of_stock_remaining <= 99999.0


def test_classify_risk_boundaries():
    assert classify_risk(10.0, 10.0, 3) is RiskLevel.CRITICAL
    assert classify_risk(12.9, 10.0, 3) is RiskLevel.WARNING
    assert classify_risk(13.0, 10.0, 3) is RiskLevel.WARNING
    assert classify_risk(13.1, 10.0, 3) is RiskLevel.HEALTHY


def test_optimizer_math_helpers():
    donor = _fc("A", "m", RiskLevel.HEALTHY, dosr=30.0, valid=600, burn=10.0, lead=7)
    # surplus = 600 - 10*(7+14) = 390
    assert _donor_surplus_units(donor, surplus_horizon=14) == 390
    target = _fc("B", "m", RiskLevel.CRITICAL, dosr=5.0, valid=100, burn=10.0, lead=10)
    # deficit = ceil(10*(10+3) - 100) = 30
    assert _deficit_units(target) == 30


def test_redistribution_prefers_surplus_donor(dataset):
    # 2x rehydration surge: RV ORS critical; NH & CH both hold surplus ORS.
    params = SimulationParams(
        as_of=AS_OF, surge_multiplier=2.0, affected_category="rehydration"
    )
    result = simulate(params)
    ors_transfers = [t for t in result.transfers if t.medicine_id == "ors"]
    assert len(ors_transfers) >= 1
    for t in ors_transfers:
        assert t.target_phc == "PHC-River-Valley"
        assert t.source_phc in {"PHC-North-Hill", "PHC-Central-Hub"}
        assert t.transfer_quantity > 0
        assert t.estimated_transit_hours > 0


def test_cold_chain_transfer_respects_window(dataset):
    # Outage at River-Valley makes its insulin unusable; donors within 6h only.
    params = SimulationParams(
        as_of=AS_OF, cold_chain_outage=True, phc_id="PHC-River-Valley"
    )
    result = simulate(params)
    insulin_transfers = [t for t in result.transfers if t.medicine_id == "insulin"]
    assert len(insulin_transfers) >= 1
    for t in insulin_transfers:
        assert t.cold_chain_alert is True
        assert t.estimated_transit_hours <= 6.0
