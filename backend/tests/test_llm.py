import asyncio
import json

from app import llm
from app.config import ModelTarget
from app.schemas import AnalysisMode


class ProviderHTTPError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code


def test_tpm_rate_limit_413_falls_back_to_next_model(monkeypatch) -> None:
    class FakeSettings:
        llm_provider = "groq"
        active_model = "limited-model"
        llm_fallbacks = (ModelTarget(provider="openai", model="backup-model"),)

        @staticmethod
        def api_key_for(provider: str) -> str:
            return f"{provider}-test-key"

    calls: list[tuple[str, str]] = []

    async def generate(
        system_prompt: str,
        user_prompt: str,
        config: FakeSettings,
        target: ModelTarget,
    ) -> tuple[str, int]:
        calls.append((target.provider, target.model))
        if target.model == "limited-model":
            error = ProviderHTTPError(
                413,
                "rate_limit_exceeded: tokens per minute (TPM), "
                "limit 8000, requested 9196",
            )
            raise llm.LLMProviderError(
                str(error),
                retryable=llm._is_retryable_provider_error(error),
            )
        return (
            json.dumps(
                {
                    "categoria": "Relatório",
                    "resumo": "Resumo do documento.",
                    "pontos_chave": ["Ponto relevante"],
                    "nivel_confianca": 0.9,
                }
            ),
            10,
        )

    monkeypatch.setattr(llm, "settings", FakeSettings())
    monkeypatch.setattr(llm, "_generate_with_openai_compatible", generate)

    result, _, provider, model = asyncio.run(
        llm.analyze_with_llm("Conteúdo do documento", AnalysisMode.EXECUTIVE, None)
    )

    assert calls == [("groq", "limited-model"), ("openai", "backup-model")]
    assert result.categoria == "Relatório"
    assert (provider, model) == ("openai", "backup-model")


def test_unrelated_413_does_not_trigger_fallback() -> None:
    error = ProviderHTTPError(413, "Request body exceeds maximum size")

    assert not llm._is_retryable_provider_error(error)
