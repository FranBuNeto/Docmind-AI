import json
from time import perf_counter
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile as StarletteUploadFile

from .config import MAX_FILE_BYTES, settings
from .documents import DocumentError, clean_text, extract_document_text
from .llm import LLMConfigurationError, LLMProviderError, analyze_with_llm
from .schemas import AnalysisMode, AnalysisRequest, AnalysisResponse

app = FastAPI(
    title="DocMind AI API",
    description="Análise estruturada de documentos corporativos e técnicos.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.allowed_origins),
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=["X-LLM-Provider", "X-LLM-Model"],
)


@app.get("/api/health")
async def health_check() -> dict[str, Any]:
    """Report API availability and non-sensitive LLM configuration status."""
    return {
        "status": "ok",
        "llm_provider": settings.llm_provider,
        "llm_model": settings.active_model,
        "llm_configured": settings.llm_configured,
    }


@app.post("/api/analyze", response_model=AnalysisResponse)
async def analyze_document(request: Request, response: Response) -> AnalysisResponse:
    """Analyze a text payload or uploaded PDF/TXT document."""
    started_at = perf_counter()
    content_type = request.headers.get("content-type", "").lower()
    if "application/json" in content_type or content_type.endswith("+json"):
        payload = await _parse_json_request(request)
        if not payload.text:
            raise HTTPException(
                status_code=422,
                detail="Informe o texto do documento ou envie um arquivo.",
            )
        document_text = clean_text(payload.text)
        if not document_text:
            raise HTTPException(status_code=422, detail="O documento está vazio.")
        mode = payload.mode
        instruction = payload.instruction
    elif "multipart/form-data" in content_type:
        document_text, mode, instruction = await _parse_multipart_request(request)
    else:
        raise HTTPException(
            status_code=415,
            detail="Use application/json ou multipart/form-data.",
        )

    try:
        analysis, tokens, provider, model = await analyze_with_llm(
            document_text, mode, instruction
        )
    except LLMConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except LLMProviderError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    elapsed_ms = max(0, round((perf_counter() - started_at) * 1000))
    response.headers["X-LLM-Provider"] = provider
    response.headers["X-LLM-Model"] = model
    return AnalysisResponse(
        **analysis.model_dump(),
        tempo_processamento_ms=elapsed_ms,
        tokens_estimados=tokens,
    )


async def _parse_json_request(request: Request) -> AnalysisRequest:
    try:
        raw_body = await request.json()
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise HTTPException(status_code=400, detail="O corpo JSON é inválido.") from error
    try:
        return AnalysisRequest.model_validate(raw_body)
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=error.errors()) from error


async def _parse_multipart_request(
    request: Request,
) -> tuple[str, AnalysisMode, str | None]:
    async with request.form(max_files=1, max_fields=10) as form:
        upload = form.get("file")
        raw_text = form.get("text")
        raw_payload = {
            "mode": form.get("mode", "executive"),
            "instruction": form.get("instruction"),
        }
        try:
            payload = AnalysisRequest.model_validate(raw_payload)
        except ValidationError as error:
            raise HTTPException(status_code=422, detail=error.errors()) from error

        if upload is not None:
            if not isinstance(upload, StarletteUploadFile):
                raise HTTPException(status_code=422, detail="O arquivo enviado é inválido.")
            if isinstance(raw_text, str) and raw_text.strip():
                raise HTTPException(
                    status_code=422,
                    detail="Envie um arquivo ou texto, não os dois ao mesmo tempo.",
                )
            if not upload.filename:
                raise HTTPException(status_code=422, detail="O arquivo precisa ter um nome.")
            if len(upload.filename) > 255:
                raise HTTPException(status_code=422, detail="O nome do arquivo é muito longo.")
            contents = await upload.read(MAX_FILE_BYTES + 1)
            if len(contents) > MAX_FILE_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail="O arquivo excede o limite de 20 MB.",
                )
            try:
                document_text = await run_in_threadpool(
                    extract_document_text,
                    upload.filename,
                    contents,
                )
            except DocumentError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
        else:
            if not isinstance(raw_text, str) or not raw_text:
                raise HTTPException(
                    status_code=422,
                    detail="Informe o texto do documento ou envie um arquivo.",
                )
            document_text = clean_text(raw_text)
            if not document_text:
                raise HTTPException(status_code=422, detail="O documento está vazio.")

        return document_text, payload.mode, payload.instruction
