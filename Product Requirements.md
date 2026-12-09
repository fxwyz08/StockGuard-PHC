# Product Requirements Document (PRD): StockGuard PHC

## 1. Overview & Chosen Vertical
* **Project Name:** StockGuard PHC (Last-Mile Essential Medicine Stockout Prevention Copilot)
* **Chosen Vertical:** Rural Primary Health Centre (PHC) Supply Chain & Last-Mile Clinic Operations
* **Target Persona:** Rural PHC Pharmacist & ASHA Supply Coordinator managing essential medicines across remote clinics with irregular district supply trucks, seasonal disease surges, and cold-chain constraints.
* **Core Problem:** Traditional inventory systems rely on static reorder thresholds that fail in last-mile healthcare, where stockouts are triggered by sudden seasonal outbreaks (e.g., monsoon diarrhea/dengue), road/weather delivery delays, and batch expiries.

---

## 2. Core Objectives & Rubric Alignment
1. **Predictive Stockout Prevention (Problem Statement Alignment - High Impact):** Forecast *Days of Stock Remaining (DoSR)* dynamically using baseline dispensing rates adjusted by real-time environmental/epidemiological context (outbreak surge multipliers, route delays, cold-chain status).
2. **Context-Aware AI Decision Engine (Problem Statement Alignment - High Impact):** Translate natural-language field updates (e.g., *"Flooding delayed the district supply truck by 5 days and ORS demand doubled"*) into deterministic inventory recalculations and actionable mitigation plans.
3. **Inter-Clinic Redistribution & Expiry Prevention:** Identify **FEFO (First-Expired, First-Out)** wastage risks and automatically match deficit clinics with neighboring PHCs holding surplus stock.
4. **API-First Modular Architecture (Code Quality - High Impact):** Expose all intelligence via clean, typed FastAPI endpoints so any frontend (Three.js 3D supply network, React dashboard, or CLI) can consume it cleanly.

---

## 3. Functional Requirements

### FR-1: Multi-PHC Inventory & Batch Data Layer
* Maintain structured records for **3 interconnected rural PHCs** (e.g., `PHC-North-Hill`, `PHC-River-Valley`, `PHC-Central-Hub`) with geographic coordinates (enabling 3D/map visualization later) and inter-clinic transit times.
* Track **18 essential medicines** aligned with the WHO Essential Medicines List (e.g., ORS, Zinc Sulfate, Paracetamol, Amoxicillin, Oxytocin, Insulin, Ceftriaxone, Epinephrine, Artemether-Lumefantrine).
* Store batch-level granularity: `batch_id`, `quantity_units`, `expiry_date`, `cold_chain_required`, and `daily_dispensing_rate`.

### FR-2: Deterministic Forecasting & Risk Engine
* **Effective Burn Rate:** $\text{BurnRate}_{\text{eff}} = \text{BurnRate}_{\text{base}} \times \text{SurgeMultiplier}$
* **Days of Stock Remaining (DoSR):** $\text{DoSR} = \frac{\sum \text{ValidUnexpiredUnits}}{\text{BurnRate}_{\text{eff}}}$
* **Effective Lead Time:** $\text{LeadTime}_{\text{eff}} = \text{SupplierLeadTimeDays} + \text{RouteDelayDays}$
* **Risk Classification:**
  * `CRITICAL`: $\text{DoSR} \le \text{LeadTime}_{\text{eff}}$ (Guaranteed stockout before replenishment arrives)
  * `WARNING`: $\text{LeadTime}_{\text{eff}} < \text{DoSR} \le (\text{LeadTime}_{\text{eff}} + \text{SafetyBufferDays})$
  * `HEALTHY`: $\text{DoSR} > (\text{LeadTime}_{\text{eff}} + \text{SafetyBufferDays})$
* **Expiry Wastage Flag:** Flag any batch where $\text{DaysToExpiry} < \frac{\text{BatchQuantity}}{\text{BurnRate}_{\text{eff}}}$.

### FR-3: Inter-PHC Redistribution Optimizer
* When a clinic enters `CRITICAL` or `WARNING` status for a drug, automatically scan neighboring PHCs for excess stock ($\text{DoSR}_{\text{neighbor}} > \text{LeadTime}_{\text{neighbor}} + 14\text{ days}$).
* Generate structured transfer recommendations specifying `source_phc`, `target_phc`, `medicine_id`, `transfer_quantity`, `estimated_transit_hours`, and `cold_chain_alert`.

### FR-4: Dynamic AI Copilot (LLM + Deterministic Tool-Calling)
* Accept natural-language context prompts from clinic staff (e.g., *"Monsoon diarrhea spike 2.5x in River Valley clinic"*).
* Use structured LLM tool-calling to extract simulation parameters and invoke deterministic Python engine functions (never allowing the LLM to hallucinate arithmetic).
* **Zero-Friction Fallback Mode:** Automatically fall back to a deterministic keyword/intent parser + structured explainer if `GEMINI_API_KEY` or `OPENAI_API_KEY` is omitted, ensuring 100% functionality during judge evaluation.

### FR-5: REST API Contract (Frontend-Agnostic)
* `GET /health` — Service health, active LLM mode (`live` vs `fallback`), and dataset status.
* `GET /api/v1/network` — Returns PHC nodes, coordinates, inter-clinic edges, and current risk summaries (ready for Three.js / React consumption).
* `POST /api/v1/simulate` — Accepts `surge_multiplier`, `route_delay_days`, `affected_category`, and `cold_chain_outage` to return real-time recalculated forecasts and transfer recommendations.
* `POST /api/v1/copilot/query` — Accepts free-text situational updates/questions and returns structured actions + natural-language guidance.
* `GET /api/v1/orders/export` — Generates downloadable JSON/CSV emergency procurement and inter-clinic transfer manifests.

---

## 4. Non-Functional Requirements (Rubric Compliance)
* **Security (Medium Impact):** Strict Pydantic v2 input validation; prompt-injection sanitization (max length 500 chars, control character stripping, delimited user context); environment-based secrets (`.env` gitignored, `.env.example` committed); CORS restricted cleanly.
* **Efficiency (Medium Impact):** In-memory caching (`functools.lru_cache` / TTL cache) for repeated simulation queries; sub-50ms deterministic forecast execution; total repository size strictly **< 2 MB** (well below the 10 MB limit).
* **Testing (Low Impact):** Automated `pytest` suite covering normal baselines, 3x outbreak surges, zero-stock edge cases, expired batch exclusion, redistribution matching, and malformed API payloads.
* **Accessibility & Usability (Low Impact):** API responses include human-readable status labels, severity codes, plain-language action summaries, and structured metadata so any frontend can render screen-reader and color-blind-safe interfaces.

---

## 5. Explicit Assumptions
1. Batch dispensing strictly follows **FEFO (First-Expired, First-Out)** protocol at each PHC.
2. Expired batches ($\text{expiry\_date} \le \text{current\_date}$) are immediately quarantined and excluded from usable stock calculations.
3. Cold-chain medicines (e.g., Oxytocin, Insulin) lose viability if `cold_chain_outage=true` unless transferred within 6 hours to a powered neighboring facility.