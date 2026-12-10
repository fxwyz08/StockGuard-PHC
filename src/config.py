"""Pydantic-settings based configuration for StockGuard PHC."""

from __future__ import annotations

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "StockGuard PHC"
    version: str = "1.0.0"
    environment: str = "development"

    # LLM copilot
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: str = ""
    force_fallback: bool = False

    # HTTP
    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    host: str = "0.0.0.0"
    port: int = 8000

    # Engine tuning
    safety_buffer_days: int = Field(default=3, ge=0)
    surplus_horizon_days: int = Field(default=14, ge=1)
    cold_chain_transfer_window_hours: float = Field(default=6.0, gt=0)
    max_query_length: int = Field(default=500, ge=50, le=2000)

    # Dataset
    dataset_path: str = "data/phc_network.json"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def llm_mode(self) -> str:
        """'live' only when a Gemini key is configured and fallback not forced."""
        if self.force_fallback:
            return "fallback"
        return "live" if self.gemini_api_key else "fallback"


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide cached settings instance."""
    return Settings()
