import asyncio
import json
import logging
import math
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from openai import APIError, AsyncOpenAI
from pydantic import ValidationError

from .config import ModelTarget, ProviderName, Settings, settings
from .prompts import build_system_prompt, build_user_prompt
from .schemas import AnalysisMode, LLMAnalysisOutput

logger = logging.getLogger(__name__)


class LLMConfigurationError(RuntimeError):
    """Raised when the selected LLM provider has no API key configured."""


class LLMProviderError(RuntimeError):
    """Raised when an LLM request fails or returns an invalid structured result."""

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


def _safe_provider_error(error: Exception, api_key: str) -> str:
    """Return a short provider error detail with configured credentials redacted."""
    detail = str(error).replace(api_key, "[REDACTED]") if api_key else str(error)
    return " ".join(detail.split())[:500] or "Detalhes não fornecidos pelo provedor."


def _is_retryable_provider_error(error: Exception) -> bool:
    """Identify temporary outages, throttling, and unavailable model errors."""
    status_code = getattr(error, "status_code", None)
    if not isinstance(status_code, int):
        error_code = getattr(error, "code", None)
        status_code = error_code if isinstance(error_code, int) else None
    status = str(getattr(error, "status", "")).upper()
    retryable_statuses = {
        "NOT_FOUND",
        "UNAVAILABLE",
        "RESOURCE_EXHAUSTED",
        "INTERNAL",
        "DEADLINE_EXCEEDED",
    }
    if status_code in {404, 408, 409, 425, 429, 500, 502, 503, 504}:
        return True
    if status in retryable_statuses:
        return True

    message = str(error).lower()
    if status_code == 413 and (
        "rate_limit_exceeded" in message or "tokens per minute" in message
    ):
        return True

    model_unavailable = (
        "model not found",
        "model is not found",
        "model unavailable",
        "model is currently unavailable",
        "model is not available",
        "model is not supported",
        "unsupported model",
    )
    if any(fragment in message for fragment in model_unavailable):
        return True
    return type(error).__name__ in {
        "APIConnectionError",
        "APITimeoutError",
        "ConnectError",
        "ReadTimeout",
        "TimeoutError",
    }


def _gemini_compatible_schema(schema: Any) -> Any:
    """Remove JSON Schema keywords unsupported by Gemini's response schema."""
    if isinstance(schema, dict):
        return {
            key: _gemini_compatible_schema(value)
            for key, value in schema.items()
            if key != "additionalProperties"
        }
    if isinstance(schema, list):
        return [_gemini_compatible_schema(value) for value in schema]
    return schema


async def analyze_with_llm(
    document_text: str,
    mode: AnalysisMode,
    instruction: str | None,
) -> tuple[LLMAnalysisOutput, int, ProviderName, str]:
    """Generate and validate structured analysis using the configured provider."""
    targets = [ModelTarget(settings.llm_provider, settings.active_model)]
    seen_targets = {(settings.llm_provider, settings.active_model)}
    for fallback in settings.llm_fallbacks:
        key = (fallback.provider, fallback.model)
        if key not in seen_targets:
            targets.append(fallback)
            seen_targets.add(key)

    configured_targets = [
        target for target in targets if settings.api_key_for(target.provider)
    ]
    if not configured_targets:
        provider_names = ", ".join(sorted({target.provider for target in targets}))
        raise LLMConfigurationError(
            f"Configure uma chave de API em backend/.env para ao menos um provedor "
            f"da cadeia configurada: {provider_names}."
        )

    system_prompt = build_system_prompt(mode)
    user_prompt = build_user_prompt(document_text, instruction)
    last_error: LLMProviderError | None = None
    for index, target in enumerate(configured_targets):
        try:
            if target.provider == "gemini":
                raw_output, tokens = await _generate_with_gemini(
                    system_prompt,
                    user_prompt,
                    target.model,
                    settings.api_key_for(target.provider),
                )
            else:
                raw_output, tokens = await _generate_with_openai_compatible(
                    system_prompt,
                    user_prompt,
                    settings,
                    target,
                )
        except LLMProviderError as error:
            last_error = error
            if not error.retryable or index == len(configured_targets) - 1:
                raise
            next_target = configured_targets[index + 1]
            logger.warning(
                "Falling back from provider=%s model=%s to provider=%s model=%s",
                target.provider,
                target.model,
                next_target.provider,
                next_target.model,
            )
            continue

        try:
            result = LLMAnalysisOutput.model_validate_json(raw_output)
        except (ValidationError, ValueError) as error:
            raise LLMProviderError(
                f"O provedor {target.provider} retornou uma resposta fora do formato esperado."
            ) from error

        if tokens <= 0:
            tokens = max(1, math.ceil((len(document_text) + len(raw_output)) / 4))
        return result, tokens, target.provider, target.model

    if last_error:
        raise last_error
    raise LLMConfigurationError("Nenhum provedor configurado está disponível.")


async def _generate_with_openai_compatible(
    system_prompt: str,
    user_prompt: str,
    config: Settings,
    target: ModelTarget,
) -> tuple[str, int]:
    """Call OpenAI, Groq, or another OpenAI-compatible JSON-mode endpoint."""
    response_schema = json.dumps(
        LLMAnalysisOutput.model_json_schema(), ensure_ascii=False
    )
    instructions = (
        f"{system_prompt}\n\nRetorne as chaves do schema abaixo, sem campos extras:\n"
        f"{response_schema}"
    )
    client_options: dict[str, Any] = {
        "api_key": config.api_key_for(target.provider),
        "base_url": config.base_url_for(target.provider),
    }

    try:
        async with AsyncOpenAI(**client_options) as client:
            response = await client.chat.completions.create(
                model=target.model,
                temperature=0.2,
                max_tokens=1200,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": instructions},
                    {"role": "user", "content": user_prompt},
                ],
            )
    except APIError as error:
        detail = _safe_provider_error(error, config.api_key_for(target.provider))
        logger.log(
            logging.WARNING if _is_retryable_provider_error(error) else logging.ERROR,
            "LLM provider error: provider=%s model=%s error=%s",
            target.provider,
            target.model,
            detail,
        )
        raise LLMProviderError(
            f"Falha ao consultar o provedor {target.provider}: {detail}",
            retryable=_is_retryable_provider_error(error),
        ) from error

    content = response.choices[0].message.content if response.choices else None
    if not content:
        raise LLMProviderError("O provedor retornou uma resposta vazia.")
    tokens = response.usage.total_tokens if response.usage else 0
    return content, tokens


async def _generate_with_gemini(
    system_prompt: str,
    user_prompt: str,
    model: str,
    api_key: str,
) -> tuple[str, int]:
    """Call Gemini with JSON MIME type and a Pydantic response schema."""
    return await asyncio.to_thread(
        _generate_with_gemini_sync,
        system_prompt,
        user_prompt,
        model,
        api_key,
    )


def _generate_with_gemini_sync(
    system_prompt: str,
    user_prompt: str,
    model: str,
    api_key: str,
) -> tuple[str, int]:
    client = genai.Client(api_key=api_key)
    response_schema = _gemini_compatible_schema(
        LLMAnalysisOutput.model_json_schema()
    )
    try:
        response = client.models.generate_content(
            model=model,
            contents=user_prompt,
            config=genai_types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.2,
                response_mime_type="application/json",
                response_schema=response_schema,
            ),
        )
    except genai_errors.APIError as error:
        detail = _safe_provider_error(error, api_key)
        retryable = _is_retryable_provider_error(error)
        logger.log(
            logging.WARNING if retryable else logging.ERROR,
            "LLM provider error: provider=gemini model=%s error=%s",
            model,
            detail,
        )
        raise LLMProviderError(
            f"Falha ao consultar o provedor Gemini: {detail}",
            retryable=retryable,
        ) from error
    finally:
        client.close()

    if not response.text:
        raise LLMProviderError("O provedor Gemini retornou uma resposta vazia.")
    usage = response.usage_metadata
    tokens = 0
    if usage:
        tokens = (usage.prompt_token_count or 0) + (usage.candidates_token_count or 0)
    return response.text, tokens
