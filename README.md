# StockGuard PHC — Last-Mile Essential Medicine Stockout Prevention Copilot

> **PromptWars × TCU Submission** | **Problem Statement:** *The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts before they Happen*

**StockGuard PHC** is an AI-powered predictive supply-chain copilot and clinical command center that detects, simulates, and prevents essential medicine stockouts across remote Primary Health Centres (PHCs) **before** shortages impact patient care.

---

## 1. Chosen Vertical & Target Persona

- **Vertical:** Rural Primary Health Centre (PHC) supply-chain & last-mile clinic operations.
- **Persona:** Rural PHC pharmacists and ASHA district supply coordinators managing essential medicines across remote, interconnected health facilities.
- **Core challenge:** Static reorder thresholds break down in last-mile healthcare, where stockouts are driven by seasonal outbreak surges (monsoon diarrhea, malaria, dengue), supplier road/weather delays, cold-chain disruptions, and unmonitored batch expiries.

---

## 2. Approach, Architecture & Mathematical Logic

StockGuard pairs a **deterministic, unit-tested forecasting engine** with a **context-aware AI copilot** and an **interactive 3D + telemetry command interface**. All inventory arithmetic runs in pure typed Python — the LLM never does math — guaranteeing zero hallucinated stock counts.

### System architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│              React + TypeScript + Three.js + Recharts UI            │
│  • Interactive 3D atomic PHC network   • Live telemetry bento grid   │
│  • What-If surge & delay simulator    • Conversational AI copilot    │
│  • Multi-select branch × medicine chart overlays                     │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ REST JSON (/api/v1/*)
┌──────────────────────────────────▼───────────────────────────────────┐
│                        FastAPI Backend Engine                        │
│  ┌────────────────────────────┐  ┌────────────────────────────────┐  │
│  │ Deterministic Math Engine  │  │ Context-Aware AI Copilot       │  │
│  │ • DoSR & surge forecasting │  │ • LLM tool-calling (Gemini)    │  │
│  │ • FEFO expiry detection    │  │ • Keyless deterministic fallback│ │
│  │ • Inter-PHC optimizer      │  │ • Prompt-injection sanitizer   │  │
│  └────────────────────────────┘  └────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### Mathematical logic

**Days of Stock Remaining (DoSR)** — expired batches are excluded before summation:

```text
valid_units  = Σ batch.quantity_units  where expiry_date > as_of
DoSR         = valid_units / (baseline_burn_rate × surge_multiplier)
```

**Risk classification** — against effective replenishment lead time `L = lead_time_days + route_delay_days`:

```text
CRITICAL  if DoSR ≤ L
WARNING   if DoSR ≤ L + safety_buffer_days
HEALTHY   otherwise
```

**Planning fields (new)** — every forecast emits actionable dates and a root-cause tag:

```text
predicted_stockout_date = as_of + DoSR days
order_by_deadline       = predicted_stockout_date − effective_lead_time
                        (order must be placed before this date to avoid stockout)
root_cause              ∈ {OUTBREAK_SURGE, SUPPLIER_DELAY,
                          COLD_CHAIN_RISK, EXPIRY_LOSS, BASELINE_DEFICIT}
```

**Inter-PHC redistribution** — donors must be HEALTHY with surplus above their own lead-time buffer; transfers are terrain-weighted using `distance_km × route_condition_factor` (e.g., `river_road_flood_prone` routes cost more effective transit hours), and cold-chain items enforce a 6-hour powered-transit window. Uncovered deficits become procurement orders with **WHO-aligned clinical alternatives** (e.g., ORS + Zinc co-pack for Plan C dehydration, IV Ringer's Lactate for severe cases).

**AI copilot** — user queries are sanitized for prompt-injection patterns, then either parsed by a deterministic keyword engine (zero-config fallback) or extracted via Gemini tool-calling into `SimulationParams`. The engine then runs the real simulation — the LLM only interprets intent.

---

## 3. How the Solution Works

### Prerequisites

- Python 3.11+ and Node.js 20+
- Optional: `GEMINI_API_KEY` for live copilot mode (works keyless via deterministic fallback)

### Backend

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows (or source .venv/bin/activate)
pip install -r requirements.txt # or: pip install -e .
uvicorn src.main:app --reload --port 8000
```

Dataset: `data/phc_network.json` — 3 PHCs, ~19 essential medicines, batch-level inventory with expiry dates, transit links with `distance_km` and `route_condition`.

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Set `VITE_API_BASE` in `frontend/.env` if the backend isn't on `localhost:8000` (default assumed).

### API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service status + `llm_mode` (live/fallback) |
| GET | `/api/v1/network` | PHC nodes, medicines, categories, transit links |
| POST | `/api/v1/simulate` | Run forecast under `SimulationParams` (surge, delay, category, phc, cold-chain outage) |
| POST | `/api/v1/copilot/query` | Parse a natural-language field report → simulated actions |
| GET | `/api/v1/export?format=json\|csv` | Download manifest of forecasts/transfers/procurements |

### Key UI surfaces

- **Dashboard bento grid** — KPI row, Consumption & Surge Forecast chart, Depletion Velocity, Inter-PHC Redistribution Queue, batch-level inventory table.
- **Chart filters** — multi-select branch × medicine dropdowns overlay normalized curves/bars with per-series distinct colors; bar clicks filter the inventory table.
- **Copilot & Simulator drawer** — what-if surge/delay/cold-chain controls and conversational field reports (`?drawer=copilot|simulator` deep-links).
- **3D network scene** — atomic-orbital Three.js visualization with per-branch colors, electron tails, and hover-highlighted rings.

---

## 4. Explicit Assumptions

- **Dataset is synthetic but realistic** — 3 rural PHCs (Central Hub, North Hill, River Valley), batch-level stock with realistic burn rates and expiry horizons; extend `data/phc_network.json` for real deployments.
- **Baseline burn rates are stationary** unless a `surge_multiplier` is applied via simulator/copilot.
- **Route delay is additive** in days on top of per-link lead times; terrain factors only affect inter-PHC transfer donor ranking, not baseline procurement lead times.
- **Cold-chain constraint** applies to flagged items only: 6-hour powered transit, donor must have powered storage.
- **Clinical alternatives are informational** — WHO-aligned suggestions surfaced to clinicians; substitution decisions remain a human call.
- **LLM optional** — without `GEMINI_API_KEY` the deterministic fallback parser handles common field-report phrasings; all endpoints return 200 in either mode.
- **Single-node demo** — no auth/multi-tenancy; designed for hackathon evaluation and local demonstration.

---

## Development & quality gates

```bash
# Backend
pytest -v                 # 38 tests
ruff check .              # lint (config in pyproject.toml)

# Frontend
cd frontend && npx tsc --noEmit && npm run build
```

File-size convention: source modules stay under ~250 lines via decomposition (`engine/risk.py`, `engine/items.py`, `engine/forecaster.py`, `models/api.py`, `api/exporter.py`, `agent/fallback.py`, `agent/live.py`, `CopilotDrawer` → `SimulatorPanel`/`CopilotPanel`).
