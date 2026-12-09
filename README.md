# StockGuard PHC

**Last-Mile Essential Medicine Stockout Prevention Copilot** for rural Primary Health Centres.

StockGuard PHC forecasts *Days of Stock Remaining (DoSR)* across a network of 3
interconnected rural clinics, flags FEFO expiry wastage, generates inter-clinic
redistribution and emergency procurement manifests, and exposes everything
through a clean, typed FastAPI so any frontend (Three.js supply-network view,
React dashboard, CLI) can consume it.

## Vertical & Persona

- **Vertical:** Rural PHC supply chain & last-mile clinic operations
- **Persona:** Rural PHC pharmacist / ASHA supply coordinator dealing with
  irregular district supply trucks, seasonal disease surges (monsoon
  diarrhea/dengue), and cold-chain constraints.
- **Core problem:** Static reorder thresholds fail when stockouts are triggered
  by outbreaks, road delays, and batch expiries — not just low counts.

## Architecture

```
┌────────────┐   HTTP/JSON    ┌──────────────────────────────────────────┐
│  Any UI    │ ─────────────► │  FastAPI (src/main.py, src/api/routes)  │
│ (React /   │                │                                          │
│  Three.js) │ ◄───────────── │  ┌────────────┐   ┌───────────────────┐ │
└────────────┘                │  │  Copilot   │──►│ Deterministic     │ │
                              │  │ (Gemini /  │   │ Forecast Engine   │ │
                              │  │  fallback) │   │ (DoSR, FEFO, risk)│ │
                              │  └────────────┘   └─────────┬─────────┘ │
                              │                             ▼           │
                              │                   ┌───────────────────┐ │
                              │                   │ Redistribution    │ │
                              │                   │ Optimizer         │ │
                              │                   └───────────────────┘ │
                              └──────────────────────────────────────────┘
                                            │
                                     data/phc_network.json
                                  (3 PHCs · 18 medicines · 58 batches)
```

The LLM **never performs arithmetic**. It only extracts structured simulation
parameters via tool-calling; all math runs in pure typed Python + NumPy. If
`GEMINI_API_KEY` is absent (or the call fails), a deterministic keyword/intent
parser produces identical parameters — 100% functionality is preserved.

## Forecasting Model (deterministic)

| Quantity | Formula |
| :--- | :--- |
| Effective burn rate | `BurnRate_eff = BurnRate_base × SurgeMultiplier` |
| Days of stock remaining | `DoSR = Σ ValidUnexpiredUnits / BurnRate_eff` |
| Effective lead time | `LeadTime_eff = SupplierLeadTimeDays + RouteDelayDays` |

**Risk classification** (per medicine × PHC):

- `CRITICAL` — `DoSR ≤ LeadTime_eff` (stockout before replenishment arrives)
- `WARNING` — `LeadTime_eff < DoSR ≤ LeadTime_eff + SafetyBufferDays` (default buffer: 3 days)
- `HEALTHY` — `DoSR > LeadTime_eff + SafetyBufferDays`

**FEFO expiry wastage:** a batch is flagged when
`DaysToExpiry < BatchQuantity / BurnRate_eff` — i.e. it will expire before it
can be consumed. Batches are always reported in FEFO (earliest-expiry-first)
order. Expired batches (`expiry_date ≤ as_of`) are quarantined and excluded
from usable stock.

**Cold-chain rule:** when `cold_chain_outage=true`, cold-chain medicines
(Oxytocin, Insulin, Epinephrine) at the affected PHC(s) become non-viable and
are excluded from usable stock. Inter-PHC cold-chain transfers are only
recommended to powered facilities reachable within the 6-hour viability window.

## Inter-PHC Redistribution (FR-3)

For every `CRITICAL`/`WARNING` item, the optimizer scans other PHCs holding the
same medicine where `DoSR > LeadTime + 14 days` (surplus horizon). It emits
structured transfer recommendations:

```json
{
  "source_phc": "PHC-Central-Hub",
  "target_phc": "PHC-River-Valley",
  "medicine_id": "ors",
  "transfer_quantity": 240,
  "estimated_transit_hours": 2.75,
  "cold_chain_alert": false,
  "reason": "River Valley PHC CRITICAL on Oral Rehydration Salts: ..."
}
```

Deficits not covered by neighbor surplus become **emergency procurement**
recommendations. Donor surplus is consumed greedily, so one donor can't be
double-allocated across multiple targets.

## API Contract

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Status, `llm_mode` (`live`/`fallback`), dataset stats |
| `GET` | `/api/v1/network` | PHC nodes + coordinates, transit edges, medicine catalog, baseline risk counts — ready for Three.js/React |
| `POST` | `/api/v1/simulate` | Body: `surge_multiplier`, `route_delay_days`, `affected_category`, `cold_chain_outage`, `phc_id`, `as_of` → full forecasts + transfers + procurements |
| `POST` | `/api/v1/copilot/query` | Free-text field update → sanitized, parsed, simulated, explained |
| `GET` | `/api/v1/orders/export` | `?format=json\|csv` (+ scenario params) → procurement & transfer manifest download |

Interactive docs: `http://localhost:8000/docs`

### Example: monsoon diarrhea surge

```bash
curl -X POST http://localhost:8000/api/v1/copilot/query \
  -H "Content-Type: application/json" \
  -d '{"query": "Monsoon diarrhea spike 2.5x in River Valley clinic, supply truck delayed 5 days"}'
```

Fallback parser resolves this to `surge=2.5, category=rehydration,
phc=PHC-River-Valley, route_delay=5` → 3 critical items, 7 transfers,
2 procurements.

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows
# source .venv/bin/activate     # macOS/Linux
pip install -r requirements.txt
uvicorn src.main:app --reload   # serves on :8000, docs at /docs
```

Optional live LLM mode: copy `.env.example` → `.env` and set `GEMINI_API_KEY`.
Without it the copilot runs in deterministic fallback mode (the default,
recommended for offline/judge evaluation).

## Testing & Linting

```bash
pytest          # 29 tests: baseline, 3x surges, zero-stock, expired batches,
                # FEFO wastage, cold-chain outage, redistribution, API validation
ruff check .    # lint
```

## Security & NFR notes

- **Pydantic v2** validates every request/response; malformed payloads → clean 422.
- Copilot input: 500-char cap, control-character stripping, heuristic
  prompt-injection detection, and `<user_context>` delimiters around user text.
- Secrets via `.env` (gitignored); `.env.example` committed.
- CORS restricted to configured origins.
- Simulation results are `functools.lru_cache`d; dataset loads once.
- Repository size kept minimal (< 2 MB target; no heavy ML binaries).

## Assumptions

1. Dispensing follows **FEFO** — earliest-expiry batch depletes first.
2. Expired batches are quarantined and excluded from usable stock.
3. Cold-chain medicines lose viability during an outage unless moved to a
   powered facility within 6 hours.
4. `daily_dispensing_rate` is tracked per medicine×PHC (batches carry
   quantity/expiry/cold-chain flags); burn rate is applied network-wide unless
   scoped by `phc_id`/`affected_category`.
