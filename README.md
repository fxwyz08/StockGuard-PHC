# StockGuard PHC — Last-Mile Essential Medicine Stockout Prevention Copilot

> **PromptWars × TCU Submission** | **Problem Statement:** *The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts before they Happen*

**StockGuard PHC** is an AI-powered predictive supply-chain copilot and clinical command center designed to detect, simulate, and prevent essential medicine stockouts across remote Primary Health Centres (PHCs) before shortages impact patient care.

---

## 1. Chosen Vertical & Target Persona

* **Chosen Vertical:** Rural Primary Health Centre (PHC) Supply Chain & Last-Mile Clinic Operations
* **Target Persona:** Rural PHC Pharmacists & ASHA District Supply Coordinators managing essential medicines across remote, interconnected health facilities.
* **Core Challenge Addressed:** Standard inventory software relies on static reorder thresholds that break down in last-mile healthcare—where sudden stockouts are driven by **seasonal outbreak surges** (e.g., monsoon diarrhea, malaria, or dengue), **supplier road/weather delays**, **cold-chain disruptions**, and **unmonitored batch expiries**.

---

## 2. Approach, Architecture & Decision Logic

StockGuard PHC pairs a **deterministic, unit-tested supply forecasting engine** with a **context-aware AI Copilot** and an **interactive 3D & telemetry command interface**. Crucially, all inventory arithmetic runs in pure typed Python rather than relying on LLM estimation, guaranteeing zero hallucinated stock counts.

### A. System Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   React + TypeScript + Three.js UI                   │
│  • Interactive 3D Atomic PHC Network   • Live Telemetry Bento Grid   │
│  • "What-If" Surge & Delay Simulator   • Conversational AI Copilot   │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ REST JSON (/api/v1/*)
┌──────────────────────────────────▼───────────────────────────────────┐
│                        FastAPI Backend Engine                        │
│  ┌────────────────────────────┐  ┌────────────────────────────────┐  │
│  │ Deterministic Math Engine  │  │ Context-Aware AI Copilot       │  │
│  │ • DoSR & Surge Forecaster  │  │ • LLM Tool-Calling (Gemini)    │  │
│  │ • FEFO Expiry Detector     │  │ • Keyless Deterministic Fallback│  │
│  │ • Inter-PHC Optimizer      │  │ • Prompt Injection Sanitizer   │  │
│  └────────────────────────────┘  └────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘