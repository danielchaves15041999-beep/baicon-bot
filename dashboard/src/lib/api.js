// Cliente da API do bot. Toda requisição que altera dados leva o cabeçalho anti-CSRF.
import { currentLang } from './i18n.jsx';
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Lang': currentLang(), // o bot usa para o idioma "automático" do servidor e dos avisos no privado
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-Requested-With': 'dashboard' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Erro ${res.status}`);
  return data;
}

export const loginUrl = (redirect = '/servidores') => `/api/auth/login?redirect=${encodeURIComponent(redirect)}`;

export function fileToDataUri(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Atualiza um valor aninhado de forma imutável: setIn(obj, 'a.b.c', 1) */
export function setIn(obj, path, value) {
  const keys = Array.isArray(path) ? path : String(path).split('.');
  const copy = Array.isArray(obj) ? [...obj] : { ...obj };
  const [head, ...rest] = keys;
  copy[head] = rest.length ? setIn(obj?.[head] ?? {}, rest, value) : value;
  return copy;
}

export const getIn = (obj, path) => String(path).split('.').reduce((o, k) => o?.[k], obj);

export const uid = () => Math.random().toString(36).slice(2, 10);
