const envBase = import.meta.env.VITE_API_BASE_URL || '';
const API_BASE = envBase.replace(/\/$/, '');

export const apiUrl = (path: string) => (API_BASE ? `${API_BASE}${path}` : path);

/** Read a failed response's message: FastAPI sends {"detail": "..."}; fall back to the raw text. */
export const readError = async (response: Response) => {
  const text = await response.text();
  try {
    const detail = JSON.parse(text)?.detail;
    if (typeof detail === 'string') return detail;
  } catch {
    // not JSON
  }
  return text;
};
