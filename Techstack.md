# Technology Stack & Architecture Specification: StockGuard PHC

## 1. Guiding Technical Principles
* **Backend-First Decoupled Design:** Pure RESTful JSON API via FastAPI so the backend can be built, tested, and verified independently before attaching a Three.js / React frontend.
* **Lightweight Footprint (< 2 MB Repo):** Zero heavy ML binaries, local weights, or bloated dependencies. All dependencies install cleanly from a minimal `requirements.txt`.
* **Deterministic Math + Agentic Reasoning:** Financial/inventory arithmetic runs in pure typed Python; the LLM handles natural-language situational parsing, tool orchestration, and decision explanation.

---

## 2. Backend Stack

| Layer | Technology | Version | Rationale |
| :--- | :--- | :--- | :--- |
| **Language** | Python | `3.11+` | Native type hints, fast execution, clean ecosystem for data & AI tooling. |
| **API Framework** | **FastAPI** + **Uvicorn** | `0.115+` | Auto-generates OpenAPI/Swagger docs (`/docs`) for instant judge & frontend testing; async support; native Pydantic integration. |
| **Data Validation** | **Pydantic v2** (`pydantic`, `pydantic-settings`) | `2.9+` | Enforces strict schema validation on all API inputs/outputs and environment config (Security + Code Quality). |
| **Forecasting Engine** | **Python Standard Library + NumPy** | `2.1+` | Vectorized, sub-millisecond stockout and FEFO expiry calculations with zero heavy overhead. |
| **LLM / AI Copilot** | **Google GenAI SDK (`google-genai`)** (`gemini-2.5-flash`) + **Rule-Based Fallback** | `1.0+` | Fast structured tool-calling for situational queries, paired with an automatic deterministic fallback when no API key is configured. |
| **Caching** | `cachetools` / `functools.lru_cache` | `5.5+` | Memoizes simulation states and repeated queries for optimal time/memory efficiency. |
| **Testing & Linting** | **Pytest**, **HTTPX**, **Ruff** | `8.3+` / `0.7+` | Fast unit + FastAPI endpoint integration testing; strict PEP8 formatting and linting. |

---

## 3. Planned Frontend Integration (Phase 2)
* **Target Stack:** React / Vite + **Three.js** (or React Three Fiber) animated 3D supply-network landing & command interface.
* **Integration Contract:** Frontend communicates exclusively over HTTP JSON (`http://localhost:8000/api/v1/*`) with CORS enabled, consuming `GET /api/v1/network` for 3D node/edge rendering and `POST /api/v1/simulate` + `POST /api/v1/copilot/query` for interactive controls.

---

## 4. Repository Structure (Single `main` Branch)

```text
stockguard-phc/
├── .env.example                 # Template environment variables (GEMINI_API_KEY, DEMO_MODE)
├── .gitignore                   # Excludes .env, __pycache__, .venv, node_modules, dist
├── README.md                    # Complete documentation: vertical, logic, formulas, setup, assumptions
├── requirements.txt             # Minimal pinned Python dependencies (< 15 packages)
├── data/
│   └── phc_network.json         # Compact synthetic dataset (~15 KB): 3 PHCs, 18 essential drugs, batches
├── src/
│   ├── __init__.py
│   ├── main.py                  # FastAPI app entrypoint, CORS middleware, exception handlers
│   ├── config.py                # Pydantic BaseSettings for safe env loading
│   ├── models/
│   │   ├── __init__.py
│   │   └── schemas.py           # Pydantic request/response & domain models
│   ├── engine/
│   │   ├── __init__.py
│   │   ├── forecaster.py        # Deterministic DoSR, surge multiplier, and FEFO expiry math
│   │   └── optimizer.py         # Inter-PHC surplus-to-deficit redistribution solver
│   ├── agent/
│   │   ├── __init__.py
│   │   ├── sanitizer.py         # Input length caps & prompt-injection character sanitization
│   │   └── copilot.py           # Gemini tool-calling agent + keyless deterministic fallback
│   └── api/
│       ├── __init__.py
│       └── routes.py            # /health, /network, /simulate, /copilot/query, /orders/export
└── tests/
    ├── __init__.py
    ├── test_forecaster.py       # Unit tests for stockout math, surges, expiry & redistribution
    └── test_api.py              # FastAPI TestClient tests for endpoints, validation & security