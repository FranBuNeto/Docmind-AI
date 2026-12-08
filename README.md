# DocMind AI

Assistente inteligente para análise, sumarização e classificação de documentos corporativos e técnicos. Esta PoC combina uma interface React responsiva com uma API FastAPI que extrai conteúdo de arquivos PDF/TXT e solicita análises estruturadas a provedores de modelos de linguagem.

**Demonstração pública:** [docmind-ai-chi.vercel.app](https://docmind-ai-chi.vercel.app/)

> **Status:** prova de conceito. A aplicação não oferece autenticação, autorização por usuário, armazenamento persistente de documentos nem garantias de disponibilidade para uso corporativo em produção.

## Funcionalidades

- Entrada por texto ou upload de PDF/TXT.
- Três modos de análise:
  - **Resumo executivo:** síntese, impactos, riscos e recomendações.
  - **Extração técnica:** requisitos, especificações, métricas, dependências e lacunas.
  - **Análise ESG:** evidências Ambientais, Sociais e de Governança, indicadores, metas e lacunas.
- Integração configurável com Gemini, Groq ou endpoint compatível com a API da OpenAI.
- Cadeia ordenada de fallback entre modelos/provedores configurados.
- Resposta validada com Pydantic, incluindo categoria, resumo, pontos-chave, confiança, tempo e tokens estimados.
- Status de saúde da API e identificação do provedor/modelo utilizado.
- Copiar resultado e exportar análise em Markdown.
- Interface em português, responsiva, com React, Vite, Tailwind CSS e Lucide React.

## Arquitetura

```mermaid
flowchart LR
    U[Usuário] --> FE[Frontend React + Vite]
    FE -->|JSON ou PDF/TXT| API[FastAPI]
    API --> DOC[Extração e limpeza]
    DOC --> PROMPT[Prompt por modo de análise]
    PROMPT --> LLM[Provedor LLM configurado]
    LLM -->|Gemini / Groq / OpenAI-compatible| OUT[Resposta estruturada]
    OUT --> VALID[Pydantic]
    VALID --> FE
```

O frontend consome a API, que não armazena documentos: o conteúdo enviado é processado em memória e encaminhado ao provedor LLM selecionado, podendo também ser enviado aos provedores da cadeia de fallback. Configure somente provedores autorizados a receber esses dados.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Lucide React |
| API | Python 3.11+, FastAPI, Pydantic v2 |
| Documentos | pypdf, python-multipart |
| Modelos | Google Gemini, Groq ou API compatível com OpenAI |

## Executar localmente no Windows

### 1. Preparar o backend

Na raiz do repositório, abra o PowerShell:

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
Copy-Item backend\.env.example backend\.env
```

Edite `backend\.env` e informe a chave do provedor escolhido. As chaves são segredos: não as inclua no Git nem as exponha no frontend.

Inicie a API:

```powershell
python -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

Verifique `http://localhost:8000/api/health`. A documentação interativa do FastAPI fica em `http://localhost:8000/docs`.

### 2. Preparar o frontend

Em outro terminal PowerShell, na raiz do repositório:

```powershell
Copy-Item frontend\.env.example frontend\.env.local
Set-Location frontend
npm ci
npm run dev
```

Abra o endereço local impresso pelo Vite (normalmente `http://localhost:5173`). Para apontar o frontend a outra API local/remota, altere `VITE_API_URL` em `frontend\.env.local` para a URL base, sem acrescentar `/api`.

Comandos de qualidade e build:

```powershell
npm run lint
npm run build
```

## Configuração do backend

Use `backend/.env.example` como referência. Variáveis disponíveis:

| Variável | Finalidade |
| --- | --- |
| `LLM_PROVIDER` | Provedor principal: `gemini`, `groq` ou `openai`. |
| `LLM_FALLBACKS` | Lista ordenada de destinos adicionais no formato `provedor:modelo`, separados por vírgula. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Credencial e modelo Gemini. |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_BASE_URL` | Credencial, modelo e endpoint Groq. |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | Credencial, modelo e endpoint OpenAI-compatible. |
| `ALLOWED_ORIGINS` | Origens exatas do frontend permitidas pelo CORS, separadas por vírgula. |

O backend considera apenas os provedores da cadeia que tenham uma chave configurada. A chave do provedor escolhido como principal e as chaves dos fallbacks são configuradas independentemente. Para evitar encaminhamento não autorizado de documentos, remova da cadeia qualquer provedor que não possa processar o conteúdo.

## API

| Método | Endpoint | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Estado da API e configuração não secreta do modelo principal. |
| `POST` | `/api/analyze` | Analisa texto JSON ou arquivo PDF/TXT via multipart. |

A resposta da análise inclui `categoria`, `resumo`, `pontos_chave`, `nivel_confianca`, `tempo_processamento_ms` e `tokens_estimados`. Em respostas bem-sucedidas, os headers `X-LLM-Provider` e `X-LLM-Model` informam qual destino atendeu à chamada, inclusive após fallback.

## Segurança e limitações da PoC

- Nunca versione `.env` nem configure chaves de provedores no frontend.
- Os documentos são enviados ao provedor LLM que responde; em caso de falha transitória, podem ser enviados aos provedores subsequentes configurados.
- O processamento atual não persiste documentos ou resultados na aplicação.
- Não há autenticação, controle de acesso, quotas por usuário ou proteção contra abuso; não exponha a API publicamente para uso sensível sem implementar essas proteções.
- A extração de PDF depende de texto selecionável; PDFs digitalizados podem exigir OCR, que não está incluído.
- Respostas estruturadas são validadas pelo schema Pydantic, mas a análise gerada por IA deve ser revisada por uma pessoa antes de embasar decisões.

