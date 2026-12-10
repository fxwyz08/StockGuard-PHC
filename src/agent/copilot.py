"""AI copilot: natural-language situational updates -> deterministic simulation.

Live mode uses Google Gemini structured tool-calling (see
:mod:`src.agent.live`) to extract simulation parameters; arithmetic
always runs in the deterministic engine. When no API key is configured
(or the LLM call fails), the rule-based parser in
:mod:`src.agent.fallback` produces identical structured parameters so
functionality is never lost.
"""

from __future__ import annotations

import logging

from src.agent.fallback import fallback_parse
from src.agent.live import GeminiExtractor
from src.agent.sanitizer import detect_injection, sanitize_query
from src.config import Settings, get_settings
from src.engine.forecaster import simulate
from src.models.api import CopilotQueryResponse
from src.models.schemas import RiskLevel, SimulationParams, SimulationResult

logger = logging.getLogger(__name__)


class CopilotEngine:
    """Routes copilot queries to live Gemini extraction or deterministic fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        """Initialize the copilot engine.

        Args:
            settings: Optional settings override (tests); defaults to
                :func:`get_settings`.
        """
        self.settings = settings or get_settings()
        self._extractor = GeminiExtractor(self.settings)

    @property
    def mode(self) -> str:
        """Return 'live' when Gemini is configured, else 'fallback'."""
        return self.settings.llm_mode

    def parse_params(self, sanitized: str) -> tuple[SimulationParams, str]:
        """Parse a sanitized query into simulation parameters.

        Args:
            sanitized: Sanitized user query text.

        Returns:
            ``(params, mode)`` where mode is ``'live'`` when Gemini
            extraction succeeded, else ``'fallback'``.
        """
        if self.mode == "live":
            params = self._extractor.extract(sanitized)
            if params is not None:
                return params, "live"
        return fallback_parse(sanitized), "fallback"

    # ------------------------------------------------------------------
    # Response composition
    # ------------------------------------------------------------------

    @staticmethod
    def _describe_params(params: SimulationParams) -> str:
        """Human-readable summary of the parsed scenario parameters."""
        bits = []
        if params.surge_multiplier != 1.0:
            scope = params.affected_category or "all medicines"
            bits.append(f"{params.surge_multiplier:g}x demand surge on {scope}")
        if params.route_delay_days:
            bits.append(f"+{params.route_delay_days} day supply delay")
        if params.cold_chain_outage:
            bits.append("cold-chain outage")
        if params.phc_id:
            bits.append(f"scoped to {params.phc_id}")
        return ", ".join(bits) if bits else "baseline conditions (no changes detected)"

    @staticmethod
    def _top_risks(result: SimulationResult, limit: int = 5) -> list[str]:
        """Recommended actions for the most urgent at-risk forecasts."""
        at_risk = [
            f for f in result.forecasts if f.risk_level in (RiskLevel.CRITICAL, RiskLevel.WARNING)
        ]
        at_risk.sort(
            key=lambda f: (f.risk_level is not RiskLevel.CRITICAL, f.days_of_stock_remaining)
        )
        return [f.recommended_action for f in at_risk[:limit]]

    @staticmethod
    def _action_lines(result: SimulationResult) -> list[str]:
        """Prioritized action lines: risk actions, transfers, procurements."""
        actions = CopilotEngine._top_risks(result)
        for t in result.transfers[:5]:
            actions.append(
                f"TRANSFER {t.transfer_quantity} {t.unit} of {t.medicine_name}: "
                f"{t.source_phc} -> {t.target_phc} (~{t.estimated_transit_hours:g}h)"
                + (" [COLD CHAIN]" if t.cold_chain_alert else "")
            )
        for p in result.procurements[:5]:
            actions.append(
                f"PROCURE {p.quantity_units} {p.unit} of {p.medicine_name} for {p.phc_id}"
            )
            for alt in p.clinical_alternatives[:2]:
                actions.append(f"  CLINICAL: {alt}")
        return actions

    def handle_query(self, raw_query: str) -> CopilotQueryResponse:
        """Process a natural-language field report end to end.

        Sanitizes input, extracts scenario params (live Gemini or
        deterministic fallback), runs the simulation, and composes an
        actionable response with transfers, procurements, and clinical
        continuity guidance.

        Args:
            raw_query: Raw user-supplied field report text.

        Returns:
            A :class:`CopilotQueryResponse` with parsed params, summary,
            prioritized actions, and the full simulation result.
        """
        settings = self.settings
        sanitized = sanitize_query(raw_query, settings.max_query_length)
        flagged = detect_injection(raw_query)

        params, used_mode = self.parse_params(sanitized)
        result = simulate(params)

        actions = self._action_lines(result)

        scenario = self._describe_params(params)
        c, w = result.summary["risk_counts"]["CRITICAL"], result.summary["risk_counts"]["WARNING"]
        summary_text = (
            f"Interpreted update as: {scenario}. "
            f"Forecast result: {c} critical, {w} warning, "
            f"{result.summary['risk_counts']['HEALTHY']} healthy item(s) across the network. "
            f"{len(result.transfers)} transfer(s) and {len(result.procurements)} "
            "procurement(s) recommended."
        )
        if flagged:
            summary_text += (
                " (Input flagged as a possible prompt-injection attempt "
                "and was sanitized before processing.)"
            )

        return CopilotQueryResponse(
            mode=used_mode,
            query_sanitized=sanitized,
            injection_flagged=flagged,
            parsed_params=params,
            summary_text=summary_text,
            actions=actions[:12],
            transfers=result.transfers,
            procurements=result.procurements,
            critical_count=result.summary["risk_counts"]["CRITICAL"],
            warning_count=result.summary["risk_counts"]["WARNING"],
        )
