import { API_BASE_URL } from './config'

async function readJsonResponse(response) {
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('A API retornou uma resposta inválida.')
  }

  if (!response.ok) {
    const detail = Array.isArray(payload.detail)
      ? payload.detail.map((item) => item.msg).join('; ')
      : payload.detail
    throw new Error(detail || `Falha na API (${response.status}).`)
  }

  return payload
}

export async function checkApiHealth(signal) {
  const response = await fetch(`${API_BASE_URL}/api/health`, { signal })
  return readJsonResponse(response)
}

export async function analyzeDocument({ text, file, mode, instruction }) {
  let body
  let headers

  if (file) {
    body = new FormData()
    body.append('file', file)
    body.append('mode', mode)
    if (instruction) body.append('instruction', instruction)
  } else {
    headers = { 'Content-Type': 'application/json' }
    body = JSON.stringify({ text, mode, instruction: instruction || null })
  }

  const response = await fetch(`${API_BASE_URL}/api/analyze`, {
    method: 'POST',
    headers,
    body,
  })
  const data = await readJsonResponse(response)
  return {
    data,
    provider: response.headers.get('X-LLM-Provider'),
    model: response.headers.get('X-LLM-Model'),
  }
}
