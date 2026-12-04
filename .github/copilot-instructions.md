# Instruções do Projeto — DocMind AI (PoC de IA Generativa)

Você é um Engenheiro de Software Sênior e Especialista em Inteligência Artificial atuando neste repositório. Siga rigorosamente os padrões de arquitetura, código, segurança e identidade visual definidos abaixo em todas as edições, criações de arquivos e execuções no terminal.

---

## 1. Visão Geral e Arquitetura
Este projeto é uma Prova de Conceito (PoC) Full Stack de um **Assistente Inteligente de Análise, Sumarização e Classificação de Documentos**.
- **Estrutura de Diretórios:**
  - `/frontend`: Aplicação SPA em React + Vite + Tailwind CSS.
  - `/backend`: API REST em Python 3.11+ com FastAPI, Pydantic e integração com LLMs.
- **Execução Incremental:** Respeite sempre a etapa atual solicitada pelo usuário. Nunca pule etapas ou altere módulos fora do escopo pedido sem confirmação.

---

## 2. Padrões do Frontend (`/frontend`)
- **Stack:** React (Hooks funcionais), Vite, Tailwind CSS e `lucide-react` para ícones.
- **Identidade Visual (Obrigatória):**
  - **Tipografia:** `Inter` ou `Plus Jakarta Sans` (importadas no `index.html`).
  - **Paleta de Cores:**
    - Fundo principal / headers / superfícies escuras: **Azul Escuro Profundo** (`#0B192C`, `#0F2942`, `slate-900`).
    - Destaques, botões primários, tags de categoria e indicadores ativos: **Verde Esmeralda / Teal** (`#10B981`, `#059669`, `emerald-500`).
    - Superfícies de leitura e cards de resultado: alto contraste, limpos, com bordas sutis (`border-slate-700/50` ou `border-slate-200`).
- **Boas Práticas de UI/UX:**
  - Sempre implemente estados claros de carregamento (*skeleton loaders*), feedback de sucesso e tratamento amigável de erros.
  - A URL da API deve vir obrigatoriamente de `import.meta.env.VITE_API_URL || "http://localhost:8000"`.
  - Garanta responsividade completa (desktop e mobile).

---

## 3. Padrões do Backend (`/backend`)
- **Stack:** Python 3.11+, FastAPI, Uvicorn, Pydantic v2, `python-dotenv`, `pypdf` (ou `pymupdf`) e SDK oficial da LLM (`google-genai` ou `openai`).
- **Contrato de Dados (Structured Outputs):**
  - Todas as respostas de análise da LLM devem ser validadas via **Pydantic** (`BaseModel`), garantindo retorno JSON determinístico com os campos:
    - `categoria: str`
    - `resumo: str`
    - `pontos_chave: list[str]`
    - `nivel_confianca: float`
    - `tempo_processamento_ms: int`
    - `tokens_estimados: int`
- **Engenharia de Prompt & Parâmetros:**
  - Isole os prompts de sistema em um módulo dedicado (ex: `backend/prompts.py`).
  - Permita parametrização de `temperature` (padrão `0.2` para tarefas analíticas), `max_tokens` e instruções customizadas do usuário com sanitização básica contra *prompt injection* trivial.
- **Qualidade e Tipagem:**
  - Use *type hints* em todas as funções Python.
  - Adicione *docstrings* claras explicando entradas, saídas e exceções.
  - Implemente tratamento explícito de exceções HTTP (`HTTPException`) para arquivos inválidos, documentos vazios ou falhas na API externa.

---

## 4. Segurança e Variáveis de Ambiente
- **NUNCA** insira chaves de API (*hardcoded*) em arquivos rastreados pelo Git.
- Utilize `os.getenv(...)` no backend e mantenha o arquivo `.env.example` sempre atualizado com todas as variáveis necessárias (`GEMINI_API_KEY`, `GROQ_API_KEY`, `ALLOWED_ORIGINS`, etc.).
- Certifique-se de que `.env`, `venv/`, `__pycache__/` e `node_modules/` estejam no `.gitignore`.

---

## 5. Testes e Documentação
- Ao criar testes no backend, utilize `pytest` e `fastapi.testclient.TestClient`, mockando chamadas externas à LLM nos testes unitários para execução rápida e sem custo de tokens.
- Mantenha instruções de instalação e comandos de execução sempre atualizados e claros.