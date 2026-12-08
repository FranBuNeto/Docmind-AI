const isLocalDevelopment =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1'

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (isLocalDevelopment ? 'http://localhost:8000' : window.location.origin)
