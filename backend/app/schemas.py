from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class AnalysisMode(StrEnum):
    EXECUTIVE = "executive"
    TECHNICAL = "technical"
    ESG = "esg"


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str | None = Field(default=None, description="Documento em texto puro.")
    mode: AnalysisMode = AnalysisMode.EXECUTIVE
    instruction: str | None = Field(
        default=None, description="Instrução opcional para orientar a análise."
    )


class LLMAnalysisOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    categoria: str = Field(description="Categoria principal identificada.")
    resumo: str = Field(description="Resumo claro do conteúdo do documento.")
    pontos_chave: list[str] = Field(
        min_length=1, max_length=8, description="Principais fatos e insights."
    )
    nivel_confianca: float = Field(
        ge=0,
        le=1,
        description="Confiança estimada entre 0.0 e 1.0.",
    )


class AnalysisResponse(LLMAnalysisOutput):
    tempo_processamento_ms: int = Field(ge=0)
    tokens_estimados: int = Field(ge=0)
