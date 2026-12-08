import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  Clock3,
  Copy,
  Download,
  FileCheck2,
  FileText,
  Gauge,
  Leaf,
  LoaderCircle,
  LockKeyhole,
  ScanText,
  ShieldCheck,
  Sparkles,
  Upload,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react'
import { analyzeDocument as requestAnalysis, checkApiHealth } from './api'
import { API_BASE_URL } from './config'

const SAMPLE_TEXT =
  'A empresa concluiu a modernização de sua unidade industrial em Manaus, substituindo sistemas de refrigeração legados por equipamentos de alta eficiência energética. O projeto reduziu o consumo anual de energia em 28%, equivalente a 1,4 GWh, e evitou a emissão de 620 toneladas de CO₂. A iniciativa recebeu investimento de R$ 4,8 milhões e tem retorno estimado em 3,2 anos. A próxima fase prevê a instalação de painéis solares e um programa de monitoramento contínuo, com meta de ampliar a redução de emissões para 45% até 2028.'

const MODES = [
  { value: 'executive', label: 'Resumo executivo', description: 'Síntese e recomendações', icon: Briefcase },
  { value: 'technical', label: 'Extração técnica', description: 'Dados, requisitos e riscos', icon: ScanText },
  { value: 'esg', label: 'Análise ESG', description: 'Impacto e sustentabilidade', icon: Leaf },
]

const MODE_COPY = {
  executive: {
    title: 'Resumo executivo',
    subtitle: 'Decisões, impactos e recomendações prioritárias',
    summaryHeading: 'Resumo executivo',
    pointsHeading: 'Pontos-chave',
    pointsDescription: 'Achados e recomendações para apoiar decisões',
  },
  technical: {
    title: 'Extração técnica',
    subtitle: 'Escopo, especificações e achados técnicos',
    summaryHeading: 'Síntese técnica',
    pointsHeading: 'Dados e achados técnicos',
    pointsDescription: 'Requisitos, métricas, dependências, riscos e lacunas',
  },
  esg: {
    title: 'Análise ESG',
    subtitle: 'Desempenho, indicadores e evidências por dimensão',
    summaryHeading: 'Panorama ESG',
    pointsHeading: 'Indicadores e evidências ESG',
    pointsDescription: 'Resultados realizados, estimativas, metas e lacunas',
  },
}

function formatMarkdown(result, modeValue) {
  const modeCopy = MODE_COPY[modeValue] ?? MODE_COPY.executive
  return [
    `# Análise DocMind AI — ${modeCopy.title}`,
    '',
    `**Categoria:** ${result.categoria}`,
    '',
    `## ${modeCopy.summaryHeading}`,
    result.resumo,
    '',
    `## ${modeCopy.pointsHeading}`,
    ...result.pontos_chave.map((point) => `- ${point}`),
    '',
    `**Confiança estimada:** ${Math.round(result.nivel_confianca * 100)}%`,
    `**Tempo de processamento:** ${result.tempo_processamento_ms} ms`,
    `**Tokens estimados:** ${result.tokens_estimados}`,
  ].join('\n')
}

function formatModelTarget(target) {
  if (!target?.provider || !target.model) return ''
  const providerLabels = {
    gemini: 'Gemini',
    groq: 'Groq',
    openai: 'OpenAI-compatible',
  }
  return `${providerLabels[target.provider] ?? target.provider} · ${target.model}`
}

function App() {
  const [activeTab, setActiveTab] = useState('text')
  const [text, setText] = useState(SAMPLE_TEXT)
  const [customPrompt, setCustomPrompt] = useState('')
  const [mode, setMode] = useState('executive')
  const [file, setFile] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [result, setResult] = useState(null)
  const [resultMode, setResultMode] = useState(null)
  const [apiStatus, setApiStatus] = useState('checking')
  const [configuredTarget, setConfiguredTarget] = useState(null)
  const [completedTarget, setCompletedTarget] = useState(null)
  const [modelCallStatus, setModelCallStatus] = useState('idle')
  const fileInputRef = useRef(null)
  const selectedMode = MODES.find((item) => item.value === mode) ?? MODES[0]
  const displayedModeCopy = MODE_COPY[resultMode ?? mode] ?? MODE_COPY.executive
  const SelectedModeIcon = selectedMode.icon

  useEffect(() => {
    const controller = new AbortController()
    checkApiHealth(controller.signal)
      .then((health) => {
        setApiStatus(health.llm_configured ? 'online' : 'unconfigured')
        setConfiguredTarget({
          provider: health.llm_provider,
          model: health.llm_model,
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) setApiStatus('offline')
      })
    return () => controller.abort()
  }, [])

  const markdown = useMemo(
    () => result ? formatMarkdown(result, resultMode ?? mode) : '',
    [result, resultMode, mode],
  )
  const apiStatusLabels = {
    checking: 'Verificando API',
    online: 'API conectada',
    unconfigured: 'API online · configure a LLM',
    offline: 'API indisponível',
  }
  const apiStatusClasses = {
    checking: 'border-white/15 bg-white/[0.06] text-slate-300',
    online: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
    unconfigured: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
    offline: 'border-rose-400/20 bg-rose-400/10 text-rose-200',
  }
  const apiStatusDotClasses = {
    checking: 'bg-slate-400',
    online: 'bg-emerald-400 shadow-[0_0_8px_#34d399]',
    unconfigured: 'bg-amber-300',
    offline: 'bg-rose-400',
  }
  const modelCallMessage = isLoading
    ? configuredTarget
      ? `Chamando ${formatModelTarget(configuredTarget)}; tentando fallbacks se necessário.`
      : 'Enviando solicitação ao backend...'
    : modelCallStatus === 'success'
      ? `Concluído · ${formatModelTarget(completedTarget) || 'modelo identificado pelo backend'}`
      : modelCallStatus === 'error'
        ? `Falha na chamada · ${formatModelTarget(configuredTarget) || 'consulte o erro acima'}`
        : apiStatus === 'checking'
          ? 'Consultando o modelo configurado...'
          : apiStatus === 'offline'
            ? 'Backend indisponível.'
            : apiStatus === 'unconfigured'
              ? 'API online, mas nenhum provedor LLM está configurado.'
              : `Pronto · principal ${formatModelTarget(configuredTarget)}`

  function acceptFile(nextFile) {
    if (!nextFile) return
    if (!/\.(pdf|txt)$/i.test(nextFile.name)) {
      setError('Formato não suportado. Envie um arquivo PDF ou TXT.')
      setFile(null)
      return
    }
    if (nextFile.size > 20 * 1024 * 1024) {
      setError('O arquivo excede o limite de 20 MB. Escolha um arquivo menor.')
      setFile(null)
      return
    }

    setFile(nextFile)
    setError('')
    setFeedback('')

  }

  function handleFileChange(event) {
    acceptFile(event.target.files?.[0])
    event.target.value = ''
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    acceptFile(event.dataTransfer.files?.[0])
  }

  async function analyzeDocument(event) {
    event.preventDefault()
    const hasSource = activeTab === 'file' ? Boolean(file) : Boolean(text.trim())

    if (!hasSource) {
      setError(
        activeTab === 'file'
          ? 'Selecione um arquivo PDF ou TXT para continuar.'
          : 'Insira o texto do documento para continuar.',
      )
      return
    }

    setError('')
    setFeedback('')
    setResult(null)
    setCompletedTarget(null)
    setModelCallStatus('loading')
    setIsLoading(true)
    try {
      const response = await requestAnalysis({
        text: activeTab === 'text' ? text.trim() : '',
        file: activeTab === 'file' ? file : null,
        mode,
        instruction: customPrompt.trim(),
      })
      setResult(response.data)
      setResultMode(mode)
      setCompletedTarget({
        provider: response.provider ?? configuredTarget?.provider,
        model: response.model ?? configuredTarget?.model,
      })
      setModelCallStatus('success')
    } catch (requestError) {
      setError(requestError.message || 'Não foi possível analisar o documento.')
      setModelCallStatus('error')
    } finally {
      setIsLoading(false)
    }
  }

  async function copyResult() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(markdown)
      setFeedback('Resultado copiado para a área de transferência.')
    } catch {
      setError('Não foi possível copiar. Verifique as permissões do navegador.')
    }
  }

  function exportMarkdown() {
    if (!result) return
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'analise-docmind.md'
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setFeedback('Arquivo Markdown exportado com sucesso.')
  }

  function clearFile() {
    setFile(null)
    setError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div className="min-h-screen bg-[#f4f7f8] text-slate-800">
      <header className="relative overflow-hidden bg-navy-950 text-white">
        <div className="hero-grid absolute inset-0 opacity-30" aria-hidden="true" />
        <div className="absolute -right-20 -top-40 h-96 w-96 rounded-full bg-emerald-500/10 blur-3xl" aria-hidden="true" />

        <div className="relative mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
          <nav className="flex h-[76px] items-center justify-between border-b border-white/10">
            <a className="flex items-center gap-3" href="#" aria-label="DocMind AI início">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-lg shadow-emerald-950/30">
                <FileCheck2 size={21} strokeWidth={2.2} />
              </span>
              <span className="text-[17px] font-semibold tracking-tight">
                DocMind <span className="text-emerald-400">AI</span>
              </span>
            </a>

            <div className="hidden items-center gap-8 text-sm text-slate-300 md:flex">
              <a className="transition hover:text-white" href="#analisador">Analisador</a>
              <a className="transition hover:text-white" href="#resultados">Recursos</a>
              <span className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${apiStatusClasses[apiStatus]}`} title={`Endpoint: ${API_BASE_URL}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${apiStatusDotClasses[apiStatus]}`} />
                {apiStatusLabels[apiStatus]}
              </span>
            </div>
            <span className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium md:hidden ${apiStatusClasses[apiStatus]}`} title={`Endpoint: ${API_BASE_URL}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${apiStatusDotClasses[apiStatus]}`} />
              {apiStatus === 'online' ? 'API online' : apiStatus === 'unconfigured' ? 'LLM pendente' : apiStatus === 'offline' ? 'API offline' : 'Verificando'}
            </span>
          </nav>

          <div className="grid gap-8 pb-12 pt-10 md:grid-cols-[1fr_auto] md:items-end md:pb-14 md:pt-14">
            <div className="max-w-3xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-300">
                <Sparkles size={14} className="text-emerald-400" />
                Inteligência documental para decisões melhores
              </div>
              <h1 className="max-w-2xl text-3xl font-semibold leading-tight tracking-[-0.04em] text-white sm:text-4xl lg:text-[46px]">
                DocMind AI — Analisador Inteligente de Documentos
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
                Transforme documentos técnicos e corporativos em insights claros, estruturados e prontos para a próxima decisão.
              </p>
            </div>

            <div className="w-full md:w-[270px]">
              <label htmlFor="analysis-mode" className="mb-2 block text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Modo de análise
              </label>
              <div className="relative">
                <SelectedModeIcon size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                <select
                  id="analysis-mode"
                  value={mode}
                  onChange={(event) => setMode(event.target.value)}
                  className="w-full appearance-none rounded-xl border border-white/15 bg-[#122a42] py-3 pl-10 pr-10 text-sm font-medium text-white outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
                >
                  {MODES.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              </div>
              <p className="mt-2 text-xs text-slate-400">{selectedMode.description}</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-8 lg:px-12 lg:pt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">Workspace de análise</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-navy-950 sm:text-2xl">Seu documento, em perspectiva</h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <LockKeyhole size={14} className="text-slate-400" />
            <span>O documento pode ser enviado aos provedores configurados na cadeia de fallback</span>
          </div>
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(350px,0.88fr)_minmax(0,1.12fr)]">
          <section id="analisador" className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
            <div className="flex items-start justify-between border-b border-slate-100 px-5 py-5 sm:px-6">
              <div>
                <h3 className="font-semibold text-navy-950">Adicionar documento</h3>
                <p className="mt-1 text-xs text-slate-500">PDF, TXT ou texto copiado</p>
              </div>
              <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
                <FileText size={18} />
              </span>
            </div>

            <form onSubmit={analyzeDocument} className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
              <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => { setActiveTab('text'); setError('') }}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium transition ${activeTab === 'text' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Colar texto
                </button>
                <button
                  type="button"
                  onClick={() => { setActiveTab('file'); setError('') }}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium transition ${activeTab === 'file' ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Enviar arquivo
                </button>
              </div>

              {activeTab === 'text' ? (
                <div>
                  <label htmlFor="document-text" className="mb-2 block text-sm font-medium text-slate-700">Conteúdo do documento</label>
                  <textarea
                    id="document-text"
                    rows={9}
                    value={text}
                    onChange={(event) => { setText(event.target.value); setError('') }}
                    placeholder="Cole aqui o conteúdo que deseja analisar..."
                    className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-sm leading-6 text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
                  />
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span>Exemplo editável para testar a análise</span>
                    <span>{text.trim().length.toLocaleString('pt-BR')} caracteres</span>
                  </div>
                </div>
              ) : (
                <div>
                  <span className="mb-2 block text-sm font-medium text-slate-700">Arquivo do documento</span>
                  {file ? (
                    <div className="flex min-h-[214px] items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm">
                        <FileText size={22} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{file.name}</p>
                        <p className="mt-1 text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB · pronto para analisar</p>
                      </div>
                      <button type="button" onClick={clearFile} aria-label="Remover arquivo" className="rounded-lg p-2 text-slate-400 transition hover:bg-white hover:text-rose-600">
                        <X size={17} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(event) => { event.preventDefault(); setIsDragging(true) }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDrop}
                      className={`flex min-h-[214px] w-full flex-col items-center justify-center rounded-xl border border-dashed px-5 text-center transition ${isDragging ? 'border-emerald-500 bg-emerald-50' : 'border-slate-300 bg-slate-50/60 hover:border-emerald-400 hover:bg-emerald-50/40'}`}
                    >
                      <span className={`mb-3 flex h-12 w-12 items-center justify-center rounded-xl ${isDragging ? 'bg-emerald-100 text-emerald-700' : 'bg-white text-slate-500 shadow-sm'}`}>
                        <Upload size={21} />
                      </span>
                      <span className="text-sm font-semibold text-slate-700">Arraste seu arquivo para cá</span>
                      <span className="mt-1 text-sm text-slate-500">ou <span className="font-medium text-emerald-700">selecione no computador</span></span>
                      <span className="mt-4 rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 shadow-sm">PDF ou TXT · até 20 MB</span>
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,application/pdf,text/plain"
                    onChange={handleFileChange}
                    className="sr-only"
                    aria-label="Selecionar arquivo PDF ou TXT"
                  />
                </div>
              )}

              <div className="mt-5">
                <label htmlFor="custom-prompt" className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700">
                  Instrução personalizada
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">opcional</span>
                </label>
                <input
                  id="custom-prompt"
                  type="text"
                  value={customPrompt}
                  onChange={(event) => setCustomPrompt(event.target.value)}
                  placeholder="Ex.: destaque riscos e próximos passos"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
                />
              </div>

              {error && (
                <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
                  <X size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/10 transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/25 disabled:cursor-wait disabled:opacity-80"
              >
                {isLoading ? <LoaderCircle size={18} className="animate-spin" /> : <Sparkles size={17} />}
                {isLoading ? 'Analisando documento...' : 'Analisar documento'}
                {!isLoading && <ArrowUpRight size={16} className="ml-auto" />}
              </button>
              <p role="status" aria-live="polite" className={`mt-3 flex min-h-5 items-center justify-center gap-1.5 text-center text-[11px] leading-5 ${modelCallStatus === 'error' || apiStatus === 'offline' ? 'text-rose-600' : modelCallStatus === 'success' ? 'text-emerald-700' : 'text-slate-500'}`}>
                {isLoading ? (
                  <LoaderCircle size={12} className="shrink-0 animate-spin" />
                ) : modelCallStatus === 'success' ? (
                  <CheckCircle2 size={12} className="shrink-0" />
                ) : modelCallStatus === 'error' || apiStatus === 'offline' ? (
                  <X size={12} className="shrink-0" />
                ) : (
                  <Sparkles size={12} className="shrink-0" />
                )}
                {modelCallMessage}
              </p>
            </form>
          </section>

          <section id="resultados" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Sparkles size={17} />
                </span>
                <div>
                  <h3 className="font-semibold text-navy-950">Análise do documento</h3>
                  <p className="text-xs text-slate-500">{displayedModeCopy.subtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyResult}
                  disabled={!result}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-sm transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {feedback.startsWith('Resultado copiado') ? <Check size={14} /> : <Copy size={14} />}
                  <span className="hidden sm:inline">{feedback.startsWith('Resultado copiado') ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  onClick={exportMarkdown}
                  disabled={!result}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-sm transition hover:border-emerald-300 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download size={14} />
                  <span className="hidden sm:inline">Exportar .md</span>
                </button>
              </div>
            </div>

            {feedback && (
              <div role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 size={15} />
                {feedback}
              </div>
            )}

            {isLoading ? (
              <div className="space-y-4" aria-label="Análise em andamento" aria-live="polite">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
                  <div className="skeleton h-4 w-28 rounded" />
                  <div className="skeleton mt-4 h-7 w-64 max-w-full rounded-lg" />
                  <div className="skeleton mt-5 h-3 w-full rounded" />
                  <div className="skeleton mt-2 h-3 w-11/12 rounded" />
                  <div className="skeleton mt-2 h-3 w-3/4 rounded" />
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
                  <div className="skeleton h-4 w-36 rounded" />
                  {[0, 1, 2, 3].map((item) => (
                    <div key={item} className="mt-5 flex gap-3">
                      <div className="skeleton h-6 w-6 shrink-0 rounded-full" />
                      <div className={`skeleton mt-1 h-3 rounded ${item === 2 ? 'w-3/4' : 'w-full'}`} />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[0, 1, 2].map((item) => <div key={item} className="skeleton h-[92px] rounded-2xl" />)}
                </div>
              </div>
            ) : result ? (
              <div className="space-y-4">
                <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Categoria identificada
                      </div>
                      <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                        <Leaf size={13} />
                        {result.categoria}
                      </span>
                    </div>
                    <span className="flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-500">
                      <ShieldCheck size={14} className="text-emerald-600" />
                      Classificação automática
                    </span>
                  </div>

                  <div className="mt-6 border-t border-slate-100 pt-5">
                    <h4 className="text-sm font-semibold text-navy-950">{displayedModeCopy.summaryHeading}</h4>
                    <p className="mt-2.5 text-sm leading-7 text-slate-600">{result.resumo}</p>
                  </div>
                </article>

                <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-navy-950">{displayedModeCopy.pointsHeading}</h4>
                      <p className="mt-1 text-xs text-slate-500">{displayedModeCopy.pointsDescription}</p>
                    </div>
                    <span className="rounded-lg bg-blue-50 p-2 text-blue-700">
                      <Clipboard size={17} />
                    </span>
                  </div>
                  <ul className="mt-4 space-y-3.5">
                    {result.pontos_chave.map((point, index) => (
                      <li key={point} className="flex gap-3 text-sm leading-6 text-slate-600">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[10px] font-semibold text-emerald-700">
                          {index + 1}
                        </span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </article>

                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  <MetricCard icon={Zap} label="Tokens estimados" value={result.tokens_estimados.toLocaleString('pt-BR')} accent="blue" />
                  <MetricCard icon={Clock3} label="Tempo de resposta" value={`${(result.tempo_processamento_ms / 1000).toFixed(1)} s`} accent="violet" />
                  <MetricCard icon={Gauge} label="Confiança" value={`${Math.round(result.nivel_confianca * 100)}%`} accent="green" />
                </div>

                <div className="flex items-center gap-2 px-1 text-[11px] text-slate-400">
                  <CheckCircle2 size={13} className="text-emerald-600" />
                  Análise concluída · modo {(MODES.find((item) => item.value === resultMode)?.label ?? selectedMode.label).toLowerCase()}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 text-center shadow-card">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  {apiStatus === 'offline' ? <WifiOff size={23} /> : <Wifi size={23} />}
                </span>
                <h4 className="mt-4 text-sm font-semibold text-navy-950">
                  {apiStatus === 'offline' ? 'API indisponível' : 'Sua análise aparecerá aqui'}
                </h4>
                <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                  {apiStatus === 'offline'
                    ? `Inicie o backend em ${API_BASE_URL} e tente novamente.`
                    : 'Envie um documento ou cole o texto e selecione “Analisar documento” para gerar os resultados.'}
                </p>
              </div>
            )}
          </section>
        </div>

        <div className="mt-8 grid gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm sm:grid-cols-3 sm:px-6">
          <Feature icon={FileText} title="Vários formatos" description="PDF e TXT, além de texto livre" />
          <Feature icon={ShieldCheck} title="Análise estruturada" description="Resumo, categoria e insights em um só lugar" />
          <Feature icon={Zap} title="Pronto para decidir" description="Resultados organizados e exportáveis" />
        </div>

        <footer className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-slate-200 px-1 pt-5 text-xs text-slate-400 sm:flex-row">
          <span>DocMind AI <span className="mx-1.5 text-slate-300">·</span> Análise inteligente, decisões mais claras</span>
          <span className={`flex items-center gap-1.5 ${apiStatus === 'offline' ? 'text-rose-500' : 'text-slate-400'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${apiStatusDotClasses[apiStatus]}`} />
            {apiStatusLabels[apiStatus]}
          </span>
        </footer>
      </main>
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, accent }) {
  const accents = {
    blue: 'bg-blue-50 text-blue-700',
    violet: 'bg-violet-50 text-violet-700',
    green: 'bg-emerald-50 text-emerald-700',
  }

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-card sm:p-4">
      <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${accents[accent]}`}>
        <Icon size={16} />
      </span>
      <p className="mt-3 text-[10px] leading-4 text-slate-500 sm:text-xs">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tracking-tight text-navy-950 sm:text-xl">{value}</p>
    </div>
  )
}

function Feature({ icon: Icon, title, description }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-emerald-700">
        <Icon size={17} />
      </span>
      <div>
        <p className="text-xs font-semibold text-slate-700">{title}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">{description}</p>
      </div>
    </div>
  )
}

export default App
