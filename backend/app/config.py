import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

ProviderName = Literal["gemini", "openai", "groq"]
SUPPORTED_PROVIDERS = {"gemini", "openai", "groq"}
MAX_FILE_BYTES = 20 * 1024 * 1024
DEFAULT_FALLBACKS = (
    "gemini:gemini-3.5-flash-lite,"
    "groq:llama-3.3-70b-versatile,"
    "openai:gpt-4o-mini"
)


@dataclass(frozen=True)
class ModelTarget:
    """A provider and model to attempt during analysis."""

    provider: ProviderName
    model: str


def _parse_fallbacks(value: str) -> tuple[ModelTarget, ...]:
    targets = []
    for fallback in value.split(","):
        fallback = fallback.strip()
        if not fallback:
            continue
        provider, separator, model = fallback.partition(":")
        provider = provider.strip().lower()
        model = model.strip()
        if not separator or provider not in SUPPORTED_PROVIDERS or not model:
            raise RuntimeError(
                "Each LLM_FALLBACKS entry must have the format provider:model "
                "using gemini, openai, or groq."
            )
        if provider == "gemini":
            selected_provider: ProviderName = "gemini"
        elif provider == "openai":
            selected_provider = "openai"
        else:
            selected_provider = "groq"
        targets.append(ModelTarget(provider=selected_provider, model=model))
    return tuple(targets)


@dataclass(frozen=True)
class Settings:
    """Application settings loaded from environment variables."""

    llm_provider: ProviderName
    gemini_api_key: str
    gemini_model: str
    openai_api_key: str
    openai_base_url: str
    openai_model: str
    groq_api_key: str
    groq_base_url: str
    groq_model: str
    llm_fallbacks: tuple[ModelTarget, ...]
    allowed_origins: tuple[str, ...]

    @classmethod
    def from_environment(cls) -> "Settings":
        provider = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
        if provider not in SUPPORTED_PROVIDERS:
            supported = ", ".join(sorted(SUPPORTED_PROVIDERS))
            raise RuntimeError(f"LLM_PROVIDER must be one of: {supported}")
        if provider == "gemini":
            selected_provider: ProviderName = "gemini"
        elif provider == "openai":
            selected_provider = "openai"
        else:
            selected_provider = "groq"

        origins = tuple(
            origin.strip()
            for origin in os.getenv(
                "ALLOWED_ORIGINS",
                "http://localhost:5173,http://127.0.0.1:5173",
            ).split(",")
            if origin.strip()
        )
        fallback_value = os.getenv("LLM_FALLBACKS", DEFAULT_FALLBACKS)
        return cls(
            llm_provider=selected_provider,
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip(),
            openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
            openai_base_url=os.getenv(
                "OPENAI_BASE_URL", "https://api.openai.com/v1"
            ).strip(),
            openai_model=os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip(),
            groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
            groq_base_url=os.getenv(
                "GROQ_BASE_URL", "https://api.groq.com/openai/v1"
            ).strip(),
            groq_model=os.getenv(
                "GROQ_MODEL", "llama-3.3-70b-versatile"
            ).strip(),
            llm_fallbacks=_parse_fallbacks(fallback_value),
            allowed_origins=origins,
        )

    @property
    def llm_configured(self) -> bool:
        return any(
            self.api_key_for(target.provider)
            for target in (
                ModelTarget(self.llm_provider, self.active_model),
                *self.llm_fallbacks,
            )
        )

    @property
    def active_model(self) -> str:
        if self.llm_provider == "gemini":
            return self.gemini_model
        if self.llm_provider == "groq":
            return self.groq_model
        return self.openai_model

    @property
    def active_api_key(self) -> str:
        return self.api_key_for(self.llm_provider)

    def api_key_for(self, provider: ProviderName) -> str:
        if provider == "gemini":
            return self.gemini_api_key
        if provider == "groq":
            return self.groq_api_key
        return self.openai_api_key

    @property
    def active_base_url(self) -> str | None:
        return self.base_url_for(self.llm_provider)

    def base_url_for(self, provider: ProviderName) -> str | None:
        if provider == "groq":
            return self.groq_base_url
        if provider == "openai":
            return self.openai_base_url
        return None


settings = Settings.from_environment()
