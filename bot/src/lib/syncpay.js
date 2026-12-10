// SyncPay (https://docs.syncpayments.com.br): Pix pela API de parceiro.
// - Token: POST /v1/auth-token com client_id e client_secret (vale 1 hora; fica guardado e é reaproveitado).
// - Cobrança Pix: POST /v1/cash-in (valor em reais) → pix_code (copia e cola) e identifier.
// - Consulta: GET /v1/transaction/{identifier}. Só 5 consultas por transação (a 6ª dá 429), então a confirmação
//   vem pelo aviso (webhook) e a consulta fica de reserva.
// - Aviso assinado (evento "transaction"): cabeçalho X-SyncPay-Signature = "t=<unix>,v1=<hex>", HMAC-SHA256 de
//   "{t}.{corpo cru}" com o token do webhook. Aviso antigo (cashin.*): Authorization: Bearer <token do webhook>.
import crypto from 'node:crypto';

export const SP_BASE = 'https://api.syncpayments.com.br/api/partner';

/** Erro da SyncPay já com a mensagem para mostrar (status = código HTTP da SyncPay, ou 0 se nem respondeu). */
export class SyncPayError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.spStatus = status;
    this.data = data;
  }
}

function explain(path, status, data) {
  const msg = String(data?.message ?? data?.error_description ?? data?.error ?? '').trim();
  if (path.endsWith('/auth-token') && (status === 401 || data?.error === 'invalid_client'))
    return 'A SyncPay recusou o Client ID ou o Client Secret. Confira em Developer → API → Chaves API (a chave precisa estar Ativa).';
  if (status === 401 || status === 403)
    return 'A SyncPay recusou o pedido. Confira se o IP deste servidor está em Developer → API → IPs Autorizados e se a chave tem a permissão Venda.';
  if (status === 429) return 'A SyncPay pediu para esperar (muitas consultas). Tente de novo em alguns minutos.';
  if (status === 404) return 'A SyncPay não encontrou essa transação.';
  if (status === 422 && data?.action === 'wait_for_approval') return 'A conta da SyncPay ainda não foi aprovada. Espere a aprovação para vender.';
  if (status === 422) {
    const first = data?.errors && Object.values(data.errors).flat()[0];
    return `A SyncPay não aceitou os dados: ${first || msg || 'dados inválidos'}.`;
  }
  return `SyncPay: ${msg || `erro ${status}`}`;
}

async function spFetch(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(SP_BASE + path, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new SyncPayError('Não consegui falar com a SyncPay agora. Tente de novo em instantes.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new SyncPayError(explain(path, res.status, data), res.status, data);
  return data;
}

/** Cliente de verdade (nos testes e na demonstração entra um de mentira com as mesmas funções). */
export const realSpClient = {
  auth: (clientId, clientSecret) => spFetch('/v1/auth-token', { method: 'POST', body: { client_id: clientId, client_secret: clientSecret } }),
  cashIn: (token, body) => spFetch('/v1/cash-in', { method: 'POST', token, body }),
  transaction: (token, identifier) => spFetch(`/v1/transaction/${encodeURIComponent(identifier)}`, { token }),
  balance: (token) => spFetch('/v1/balance', { token }),
};

// ───────── aviso (webhook) ─────────
/** Lê "t=123,v1=abc" (aceita mais de um v1). */
export function parseSignature(header) {
  const out = { t: null, v1: [] };
  for (const part of String(header ?? '').split(',')) {
    const [k, ...rest] = part.trim().split('=');
    const v = rest.join('=').trim();
    if (k === 't') out.t = Number(v);
    else if (k === 'v1' && v) out.v1.push(v.toLowerCase());
  }
  return out;
}

export const signBody = (secret, t, rawBody) => crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');

const sameText = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Confere a assinatura. Devolve { ok: true } ou { ok: false, why }.
 * Janela de 5 minutos para o horário (t) — evita aviso antigo reenviado por outra pessoa.
 */
export function verifySignature({ header, rawBody, secret, now = Date.now(), tolerance = 300 }) {
  if (!secret) return { ok: false, why: 'sem token do webhook salvo' };
  const { t, v1 } = parseSignature(header);
  if (!Number.isFinite(t) || !v1.length) return { ok: false, why: 'assinatura em formato estranho' };
  if (Math.abs(now / 1000 - t) > tolerance) return { ok: false, why: 'aviso velho (mais de 5 minutos)' };
  const want = signBody(secret, t, rawBody ?? '');
  return v1.some((sig) => sameText(sig, want)) ? { ok: true } : { ok: false, why: 'assinatura não confere (token do webhook errado?)' };
}

/** Authorization: Bearer <token do webhook> (avisos antigos, sem assinatura). */
export function verifyBearer(authHeader, secret) {
  const m = /^Bearer\s+(.+)$/i.exec(String(authHeader ?? '').trim());
  return !!(secret && m && sameText(m[1].trim(), secret));
}

/** Tira do aviso o que interessa, venha no formato novo (transaction.*) ou antigo (cashin.*). */
export function readHook(body = {}) {
  const tx = body.transaction ?? body.data?.transaction ?? (body.data && typeof body.data === 'object' ? body.data : null) ?? body;
  const ids = [tx.reference_id, tx.identifier, tx.id, body.id, body.identifier, body.reference_id].filter((x) => typeof x === 'string' || typeof x === 'number').map(String);
  const amount = tx.amount ?? body.amount;
  return {
    event: String(body.event ?? ''),
    eventId: body.event_id ? String(body.event_id) : null,
    ids: [...new Set(ids)],
    status: tx.status ?? body.status ?? null,
    amount: amount == null || amount === '' ? null : Number(amount),
    currency: tx.currency ?? body.currency ?? null,
    code: tx.payment?.pix?.code ?? tx.pix_code ?? body.pix_code ?? null,
    description: tx.description ?? body.description ?? null,
  };
}

// ───────── CPF / CNPJ (a SyncPay confere o dígito) ─────────
export function validDocument(doc) {
  const d = String(doc ?? '').replace(/\D/g, '');
  if (d.length === 11) {
    if (/^(\d)\1{10}$/.test(d)) return false;
    const dv = (n) => {
      let s = 0;
      for (let i = 0; i < n; i += 1) s += Number(d[i]) * (n + 1 - i);
      const r = (s * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
  }
  if (d.length === 14) {
    if (/^(\d)\1{13}$/.test(d)) return false;
    const dv = (n) => {
      const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      const s = w.reduce((a, x, i) => a + x * Number(d[i]), 0);
      const r = s % 11;
      return r < 2 ? 0 : 11 - r;
    };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  }
  return false;
}
