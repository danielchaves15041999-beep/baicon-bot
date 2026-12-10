// Venda de planos pelo site.
// - SyncPay (Pix): o aviso da SyncPay (assinado) libera o plano na hora. Como a SyncPay só deixa consultar
//   cada transação 5 vezes, a consulta é de reserva (5 min, 15 min e depois do prazo) — ver lib/syncpay.js.
// - Mercado Pago (Pix e cartão): o bot confere o pagamento sozinho (aviso do Mercado Pago + conferência a cada 30 s)
//   e ativa o plano na hora em que ele é aprovado.
// - Pix direto na chave do dono do bot: gera o Pix com o valor certo; a pessoa avisa que pagou e o dono confirma
//   com um clique (no privado do Discord ou em /admin/pagamentos). Banco não avisa ninguém de Pix numa chave comum.
// Pedidos e configurações ficam em guild_state com guild_id '0' (pay:orders e pay:settings).
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import QRCode from 'qrcode';
import { getState, setState } from '../db/database.js';
import { config } from '../config.js';
import { listPlans, planOf, assignPlan, pushEvent, setSellingCheck } from './plans.js';
import { realSpClient, SyncPayError, verifySignature, verifyBearer, readHook, validDocument } from './syncpay.js';

const G = '0';
const MIN = 60_000;
const DAY = 86_400_000;
const MAX_ORDERS = 1000;

export class PayError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

/** 'paid' (pedido), 'review' (Pix direto: pessoa disse que pagou), 'refused' (dono recusou), 'error' (pago mas não deu para ativar). */
export const payEvents = new EventEmitter();

// ───────── configurações ─────────
const KEY_TYPES = ['cpf', 'cnpj', 'phone', 'email', 'aleatoria'];
const DEFAULTS = {
  spClientId: '', spClientSecret: '', spHookSecret: '', spPix: true, spBuyerData: false, spLastHook: null, spTest: null,
  mpToken: '', mpPix: true, mpCard: false, pixKeyType: 'aleatoria', pixKey: '', pixName: '', pixCity: '', expireMin: 30, notify: true, dmBuyer: true,
};
const raw = () => ({ ...DEFAULTS, ...(getState(G, 'pay:settings') ?? {}) });
const patchSettings = (fn) => {
  const s = raw();
  fn(s);
  setState(G, 'pay:settings', s);
  return s;
};
const TOKEN_RE = /^(APP_USR|TEST)-[A-Za-z0-9_-]{20,300}$/;
/** Token do Mercado Pago: MP_ACCESS_TOKEN no .env vale mais que o salvo pelo painel. */
export const mpToken = () => String(process.env.MP_ACCESS_TOKEN || raw().mpToken || '').trim();
/** Chaves da SyncPay: SYNCPAY_CLIENT_ID / SYNCPAY_CLIENT_SECRET / SYNCPAY_WEBHOOK_SECRET no .env valem mais que o painel. */
const spCreds = () => {
  const s = raw();
  return {
    id: String(process.env.SYNCPAY_CLIENT_ID || s.spClientId || '').trim(),
    secret: String(process.env.SYNCPAY_CLIENT_SECRET || s.spClientSecret || '').trim(),
    hook: String(process.env.SYNCPAY_WEBHOOK_SECRET || s.spHookSecret || '').trim(),
  };
};
const spReady = () => {
  const c = spCreds();
  return c.id.length >= 6 && c.secret.length >= 6;
};

const ascii = (s, max) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .,-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Arruma a chave Pix conforme o tipo (ou null se não for válida). */
export function normalizePixKey(type, key) {
  const k = String(key ?? '').trim();
  const digits = k.replace(/\D/g, '');
  if (type === 'cpf') return digits.length === 11 ? digits : null;
  if (type === 'cnpj') return digits.length === 14 ? digits : null;
  if (type === 'phone') {
    const d = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
    return d.length === 10 || d.length === 11 ? `+55${d}` : null;
  }
  if (type === 'email') return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(k) && k.length <= 77 ? k.toLowerCase() : null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k) ? k.toLowerCase() : null;
}

const pixReady = (s = raw()) => !!(normalizePixKey(s.pixKeyType, s.pixKey) && ascii(s.pixName, 25) && ascii(s.pixCity, 15));
const mpReady = () => TOKEN_RE.test(mpToken());

/** O que cada forma de pagamento tem disponível agora. */
export function payMethods() {
  const s = raw();
  const mp = mpReady();
  return { sp_pix: spReady() && s.spPix, mp_pix: mp && s.mpPix, mp_card: mp && s.mpCard, pix: pixReady(s) };
}

export const webhookUrl = () => (config.dashboardUrl.startsWith('https://') ? `${config.dashboardUrl}/api/pay/mercadopago` : null);
/** Endereço para colocar no webhook da SyncPay (precisa ser https). */
export const spHookUrl = () => (config.dashboardUrl.startsWith('https://') ? `${config.dashboardUrl}/api/pay/syncpay` : null);

const mask = (v) => (v ? (v.length > 10 ? `${v.slice(0, 4)}••••${v.slice(-4)}` : `••••${v.slice(-2)}`) : '');

/** Configurações para o painel do dono (token e segredos nunca voltam inteiros). */
export function paySettingsView() {
  const s = raw();
  const token = mpToken();
  const sp = spCreds();
  return {
    spReady: spReady(),
    spClientId: mask(sp.id),
    spSecretSet: !!sp.secret,
    spHookSet: !!sp.hook,
    spFromEnv: !!(process.env.SYNCPAY_CLIENT_ID || process.env.SYNCPAY_CLIENT_SECRET),
    spHookFromEnv: !!process.env.SYNCPAY_WEBHOOK_SECRET,
    spPix: s.spPix,
    spBuyerData: s.spBuyerData,
    spHookUrl: spHookUrl(),
    spLastHook: s.spLastHook,
    spTest: s.spTest ? { at: s.spTest.at, paidAt: s.spTest.paidAt ?? null, seenAt: s.spTest.seenAt ?? null, untrustedAt: s.spTest.untrustedAt ?? null } : null,
    mpReady: mpReady(),
    mpTokenEnd: token ? token.slice(-4) : '',
    mpTest: token.startsWith('TEST-'),
    mpFromEnv: !!process.env.MP_ACCESS_TOKEN,
    mpPix: s.mpPix,
    mpCard: s.mpCard,
    pixKeyType: s.pixKeyType,
    pixKey: s.pixKey,
    pixName: s.pixName,
    pixCity: s.pixCity,
    pixReady: pixReady(s),
    expireMin: s.expireMin,
    notify: s.notify,
    dmBuyer: s.dmBuyer,
    webhookUrl: webhookUrl(),
    methods: payMethods(),
  };
}

export function savePaySettings(input = {}) {
  const s = raw();
  const next = { ...s };
  // SyncPay
  if (input.clearSyncPay) {
    next.spClientId = '';
    next.spClientSecret = '';
    spTok = { key: '', token: '', exp: 0 };
  } else {
    const id = typeof input.spClientId === 'string' ? input.spClientId.trim() : '';
    const secret = typeof input.spClientSecret === 'string' ? input.spClientSecret.trim() : '';
    if (id || secret) {
      if (!id || !secret) throw new PayError('Cole o Client ID e o Client Secret juntos (os dois aparecem quando você cria a chave na SyncPay).');
      if (id.length < 6 || id.length > 200 || secret.length < 6 || secret.length > 500 || /\s/.test(id + secret)) throw new PayError('Esse Client ID ou Client Secret não parece certo. Copie de novo da SyncPay (Developer → API → Chaves API).');
      next.spClientId = id;
      next.spClientSecret = secret;
      spTok = { key: '', token: '', exp: 0 };
    }
  }
  if (input.clearHookSecret) next.spHookSecret = '';
  else if (typeof input.spHookSecret === 'string' && input.spHookSecret.trim()) {
    const h = input.spHookSecret.trim();
    if (h.length < 8 || h.length > 500 || /\s/.test(h)) throw new PayError('Esse token do webhook não parece certo. Copie de novo (ele aparece uma vez só, quando você salva o webhook na SyncPay).');
    next.spHookSecret = h;
  }
  if ('spPix' in input) next.spPix = !!input.spPix;
  if ('spBuyerData' in input) next.spBuyerData = !!input.spBuyerData;
  // Mercado Pago
  if (input.clearToken) next.mpToken = '';
  else if (typeof input.mpToken === 'string' && input.mpToken.trim()) {
    const t = input.mpToken.trim();
    if (!TOKEN_RE.test(t)) throw new PayError('Esse não parece um Access Token do Mercado Pago. Ele começa com APP_USR- (produção) ou TEST- (teste).');
    next.mpToken = t;
  }
  if ('mpPix' in input) next.mpPix = !!input.mpPix;
  if ('mpCard' in input) next.mpCard = !!input.mpCard;
  if ('pixKeyType' in input || 'pixKey' in input) {
    const type = KEY_TYPES.includes(input.pixKeyType) ? input.pixKeyType : s.pixKeyType;
    const keyIn = String(input.pixKey ?? s.pixKey ?? '').trim();
    if (keyIn && !normalizePixKey(type, keyIn))
      throw new PayError({ cpf: 'CPF precisa ter 11 números.', cnpj: 'CNPJ precisa ter 14 números.', phone: 'Telefone com DDD (10 ou 11 números).', email: 'E-mail inválido.', aleatoria: 'A chave aleatória tem o formato 123e4567-e89b-12d3-a456-426614174000.' }[type]);
    next.pixKeyType = type;
    next.pixKey = keyIn ? normalizePixKey(type, keyIn) : '';
  }
  if ('pixName' in input) next.pixName = String(input.pixName ?? '').trim().slice(0, 40);
  if ('pixCity' in input) next.pixCity = String(input.pixCity ?? '').trim().slice(0, 40);
  if (next.pixKey && (!ascii(next.pixName, 25) || !ascii(next.pixCity, 15))) throw new PayError('Para o Pix direto, preencha o nome de quem recebe e a cidade.');
  if ('expireMin' in input) next.expireMin = Math.min(1440, Math.max(10, Math.floor(Number(input.expireMin) || 30)));
  if ('notify' in input) next.notify = !!input.notify;
  if ('dmBuyer' in input) next.dmBuyer = !!input.dmBuyer;
  setState(G, 'pay:settings', next);
  return paySettingsView();
}
export const paySettings = () => raw();

// ───────── Pix "copia e cola" (BR Code do Banco Central) ─────────
const tlv = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
function crc16(s) {
  let crc = 0xffff;
  for (const byte of Buffer.from(s, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
/** Monta o Pix copia e cola com valor e identificador (txid). */
export function pixCode({ key, name, city, amount, txid }) {
  const mai = tlv('00', 'br.gov.bcb.pix') + tlv('01', key);
  const payload =
    tlv('00', '01') +
    tlv('26', mai) +
    tlv('52', '0000') +
    tlv('53', '986') +
    (amount ? tlv('54', Number(amount).toFixed(2)) : '') +
    tlv('58', 'BR') +
    tlv('59', ascii(name, 25)) +
    tlv('60', ascii(city, 15)) +
    tlv('62', tlv('05', String(txid || '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) +
    '6304';
  return payload + crc16(payload);
}

// ───────── Mercado Pago ─────────
const MP = 'https://api.mercadopago.com';
async function mpFetch(path, { method = 'GET', body, token, idem } = {}) {
  let res;
  try {
    res = await fetch(MP + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(idem ? { 'X-Idempotency-Key': idem } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new PayError('Não consegui falar com o Mercado Pago agora. Tente de novo em instantes.', 502);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new PayError('O Mercado Pago recusou o token. Confira o Access Token em Pagamentos.', 502);
  if (!res.ok) throw new PayError(`Mercado Pago: ${data?.cause?.[0]?.description || data?.message || `erro ${res.status}`}`, 502);
  return data;
}
export const realMpClient = {
  createPix: (token, body, idem) => mpFetch('/v1/payments', { method: 'POST', token, body, idem }),
  createPreference: (token, body, idem) => mpFetch('/checkout/preferences', { method: 'POST', token, body, idem }),
  getPayment: (token, id) => mpFetch(`/v1/payments/${encodeURIComponent(id)}`, { token }),
  searchPayments: (token, ref) => mpFetch(`/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc&limit=20`, { token }),
  me: (token) => mpFetch('/users/me', { token }),
};
let mp = realMpClient;
/** Troca o cliente do Mercado Pago (testes e modo demonstração). */
export const useMpClient = (client) => {
  mp = client ?? realMpClient;
};

/** Data no formato que o Mercado Pago pede (horário de Brasília). */
const mpDate = (ms) => new Date(ms - 3 * 3_600_000).toISOString().replace('Z', '-03:00');

/** Testa o token: devolve a conta do Mercado Pago. */
export async function testMercadoPago() {
  const token = mpToken();
  if (!token) throw new PayError('Coloque o Access Token do Mercado Pago primeiro.');
  const me = await mp.me(token);
  return { ok: true, id: me.id ?? null, nickname: me.nickname ?? null, site: me.site_id ?? null, test: token.startsWith('TEST-') };
}

// ───────── SyncPay ─────────
let sp = realSpClient;
/** Troca o cliente da SyncPay (testes e modo demonstração). */
export const useSpClient = (client) => {
  sp = client ?? realSpClient;
  spTok = { key: '', token: '', exp: 0 };
};
// token de 1 hora: guardado e reaproveitado (a SyncPay pede para não gerar um a cada chamada)
let spTok = { key: '', token: '', exp: 0 };
async function spToken(fresh = false) {
  const { id, secret } = spCreds();
  if (!id || !secret) throw new PayError('Coloque o Client ID e o Client Secret da SyncPay primeiro.');
  const key = crypto.createHash('sha256').update(`${id}:${secret}`).digest('hex');
  if (!fresh && spTok.key === key && spTok.exp - MIN > Date.now()) return spTok.token;
  const r = await sp.auth(id, secret);
  if (!r?.access_token) throw new SyncPayError('A SyncPay não devolveu o token de acesso.', 0);
  spTok = { key, token: String(r.access_token), exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
  return spTok.token;
}
/** Chama a SyncPay com o token (se o token vencer antes da hora, pega outro e tenta uma vez). */
async function spCall(fn, { retry = true } = {}) {
  try {
    return await fn(await spToken());
  } catch (err) {
    if (retry && err instanceof SyncPayError && err.spStatus === 401 && spTok.token) {
      spTok = { key: '', token: '', exp: 0 };
      return fn(await spToken(true));
    }
    throw err;
  }
}
const asPay = (err) => (err instanceof SyncPayError ? new PayError(err.message, 502) : err);

/** Testa as chaves: pega o token e lê o saldo. */
export async function testSyncPay() {
  if (!spReady()) throw new PayError('Coloque o Client ID e o Client Secret da SyncPay primeiro.');
  try {
    const r = await spCall((t) => sp.balance(t));
    const n = Number(String(r?.balance ?? '').replace(',', '.'));
    return { ok: true, balance: Number.isFinite(n) ? n : null };
  } catch (err) {
    throw asPay(err);
  }
}

/** Pix de teste de R$ 1,00 na SyncPay: pagando, dá para ver o aviso (webhook) chegando em Pagamentos. */
export async function syncPayTestCharge() {
  if (!spReady()) throw new PayError('Coloque o Client ID e o Client Secret da SyncPay primeiro.');
  const hook = spHookUrl();
  let r;
  try {
    r = await spCall((t) => sp.cashIn(t, { amount: 1, description: `Teste do ${config.botName} (pode pagar: o valor é seu)`, ...(hook ? { webhook_url: `${hook}?teste=1` } : {}) }));
  } catch (err) {
    throw asPay(err);
  }
  if (!r?.pix_code) throw new PayError('A SyncPay não devolveu o Pix de teste.', 502);
  const test = { id: String(r.identifier ?? ''), code: String(r.pix_code), at: Date.now(), paidAt: null, seenAt: null };
  patchSettings((s) => void (s.spTest = test));
  return { code: test.code, image: await QRCode.toDataURL(test.code, { margin: 1, width: 280 }) };
}

// ───────── o que está à venda ─────────
const METHOD_OF = { sp_pix: 'syncpay', mp_pix: 'mercadopago', mp_card: 'mercadopago', pix: 'pix' };
export const METHOD_LABEL = { sp_pix: 'Pix (SyncPay)', mp_pix: 'Pix (Mercado Pago)', mp_card: 'Cartão (Mercado Pago)', pix: 'Pix direto' };

/** Formas de pagamento que dá para usar num plano agora. */
export function methodsFor(plan) {
  if (!plan?.active || !plan.sale?.on || !plan.sale.options?.length) return [];
  const on = payMethods();
  return Object.keys(METHOD_OF).filter((m) => on[m] && plan.sale.methods.includes(METHOD_OF[m]));
}
/** Opções de compra de um plano para o site (ou null se não está à venda). */
export function buyInfo(plan) {
  const methods = methodsFor(plan);
  if (!methods.length) return null;
  return { methods, options: plan.sale.options, from: Math.min(...plan.sale.options.map((o) => o.price)) };
}
export const shopReady = () => listPlans().some((p) => methodsFor(p).length > 0);
setSellingCheck(shopReady);

// ───────── pedidos ─────────
const loadOrders = () => getState(G, 'pay:orders') ?? [];
const saveOrders = (list) => setState(G, 'pay:orders', list.slice(0, MAX_ORDERS));
/** Lê, muda e salva de uma vez (tudo síncrono: não mistura com outra mudança). */
function updateOrder(id, fn) {
  const list = loadOrders();
  const o = list.find((x) => x.id === id);
  if (!o) throw new PayError('Pedido não encontrado.', 404);
  const out = fn(o);
  saveOrders(list);
  return out ?? o;
}
export const getOrder = (id) => loadOrders().find((x) => x.id === id) ?? null;
export const listOrders = () => loadOrders();

const newId = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `BC${[...crypto.randomBytes(10)].map((b) => abc[b % abc.length]).join('')}`;
};
const daysText = (d) => (d ? `${d} dia${d === 1 ? '' : 's'}` : 'sem prazo');
const brl = (n) => `R$ ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const money = brl;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

/** Pedido pronto para o site (com o QR Code em imagem). */
export async function publicOrder(o) {
  const plan = listPlans().find((p) => p.id === o.planId);
  const qrImage = o.qr && ['pending', 'review'].includes(o.status) ? await QRCode.toDataURL(o.qr, { margin: 1, width: 320, errorCorrectionLevel: 'M' }) : null;
  const now = planOf(o.guildId);
  return {
    id: o.id, status: o.status, method: o.method, methodLabel: METHOD_LABEL[o.method], price: o.price, days: o.days,
    plan: { id: o.planId, name: plan?.name ?? o.planName, color: plan?.color ?? '#d4ff3f' },
    createdAt: o.createdAt, expiresAt: o.expiresAt, paidAt: o.paidAt ?? null, sentAt: o.sentAt ?? null,
    qr: ['pending', 'review'].includes(o.status) ? (o.qr ?? null) : null, qrImage, link: o.status === 'pending' ? (o.link ?? null) : null,
    until: o.status === 'paid' && now.id === o.planId ? now.until : null,
    error: o.status === 'error' ? o.error : null,
    // SyncPay: dá para pedir uma conferência ("Já paguei") enquanto sobrar consulta
    checkable: o.method === 'sp_pix' && o.status === 'pending' && (o.spChecks ?? 0) < SP_AUTO,
  };
}

/**
 * Cria (ou reaproveita) um pedido. Retorna { order } ou { needConfirm, current, next } quando o servidor
 * já tem outro plano (a compra troca o plano; precisa chamar de novo com confirm = true).
 */
export async function createOrder({ guildId, guildName = '', user, planId, optionId, method, email = '', buyer = null, confirm = false, lang = '' }) {
  const plan = listPlans().find((p) => p.id === planId);
  const methods = methodsFor(plan);
  if (!plan || !methods.length) throw new PayError('Esse plano não está à venda pelo site agora.');
  if (!methods.includes(method)) throw new PayError('Escolha uma forma de pagamento.');
  const opt = plan.sale.options.find((o) => o.id === optionId);
  if (!opt) throw new PayError('Escolha por quanto tempo quer o plano.');

  const cur = planOf(guildId);
  const same = cur.assigned && cur.id === plan.id;
  if (same && !cur.until) throw new PayError(`Este servidor já tem o plano ${plan.name} sem prazo.`);
  if (cur.assigned && !same && !confirm)
    return { needConfirm: true, current: { id: cur.id, name: cur.name, color: cur.color, until: cur.until }, next: { id: plan.id, name: plan.name, color: plan.color, days: opt.days } };
  const mail = String(email ?? '').trim().toLowerCase();
  if (METHOD_OF[method] === 'mercadopago' && !EMAIL_RE.test(mail)) throw new PayError('Coloque seu e-mail. O Mercado Pago manda o comprovante para ele.');
  // SyncPay com "dados do comprador" ligado: nome, CPF/CNPJ, e-mail e telefone vão junto (não ficam guardados aqui)
  let client = null;
  if (method === 'sp_pix' && raw().spBuyerData) {
    const name = String(buyer?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const document = String(buyer?.document ?? '').replace(/\D/g, '');
    const phone = String(buyer?.phone ?? '').replace(/\D/g, '');
    if (name.length < 3) throw new PayError('Coloque seu nome completo.');
    if (!validDocument(document)) throw new PayError('CPF ou CNPJ inválido. Confira os números.');
    if (!EMAIL_RE.test(mail)) throw new PayError('Coloque seu e-mail.');
    if (phone.length < 10 || phone.length > 13) throw new PayError('Coloque o telefone com DDD.');
    client = { name, document, email: mail, phone };
  }

  const now = Date.now();
  const list = loadOrders();
  // mesmo pedido ainda aberto: reaproveita o Pix em vez de gerar outro
  const open = list.find((o) => o.guildId === guildId && o.userId === user.id && o.planId === plan.id && o.optionId === opt.id && o.method === method && o.status === 'pending' && o.expiresAt > now + 3 * MIN);
  if (open) return { order: await publicOrder(open) };
  if (list.filter((o) => o.userId === user.id && now - o.createdAt < 60 * MIN).length >= 8) throw new PayError('Muitos pedidos seguidos. Espere um pouco e tente de novo.', 429);
  if (list.filter((o) => o.guildId === guildId && o.status === 'pending' && o.expiresAt > now).length >= 5) throw new PayError('Este servidor já tem vários pagamentos abertos. Pague um deles ou espere expirar.', 429);

  const s = raw();
  const id = newId();
  const minutes = method === 'pix' || method === 'sp_pix' ? s.expireMin : method === 'mp_card' ? Math.max(60, s.expireMin) : Math.max(30, s.expireMin);
  const order = {
    id, guildId, guildName: String(guildName).slice(0, 100), userId: user.id, userName: String(user.globalName ?? user.username ?? '').slice(0, 64),
    lang: ['pt-BR', 'pt-PT', 'es', 'en'].includes(lang) ? lang : '',
    planId: plan.id, planName: plan.name, optionId: opt.id, days: opt.days, price: opt.price, method, status: 'pending',
    createdAt: now, expiresAt: now + minutes * MIN, replace: cur.assigned && !same,
  };
  const title = `${config.botName} - Plano ${plan.name} (${daysText(opt.days)})`;
  const hook = webhookUrl();
  if (method === 'sp_pix') {
    const spHook = spHookUrl();
    let r;
    try {
      r = await spCall((t) =>
        sp.cashIn(t, {
          amount: opt.price,
          description: `${title} - pedido ${id}`.slice(0, 190),
          // aviso só desta cobrança (padrão antigo da SyncPay): chega mesmo sem webhook criado no painel
          ...(spHook ? { webhook_url: `${spHook}?pedido=${id}` } : {}),
          ...(client ? { client } : {}),
        }),
      );
    } catch (err) {
      throw asPay(err);
    }
    order.spId = String(r?.identifier ?? '');
    order.qr = r?.pix_code ? String(r.pix_code) : null;
    order.spChecks = 0;
    order.spNextAt = nextSpCheck(order, now);
    if (!order.qr || !order.spId) throw new PayError('A SyncPay não devolveu o Pix. Tente de novo.', 502);
  } else if (method === 'mp_pix') {
    const pay = await mp.createPix(
      mpToken(),
      {
        transaction_amount: opt.price,
        description: `${title} - ${order.guildName}`.slice(0, 200),
        payment_method_id: 'pix',
        payer: { email: mail },
        external_reference: id,
        date_of_expiration: mpDate(order.expiresAt),
        ...(hook ? { notification_url: hook } : {}),
        metadata: { order_id: id, guild_id: guildId, plan_id: plan.id },
      },
      id,
    );
    order.mpId = String(pay.id ?? '');
    order.qr = pay.point_of_interaction?.transaction_data?.qr_code ?? null;
    order.link = pay.point_of_interaction?.transaction_data?.ticket_url ?? null;
    if (!order.qr) throw new PayError('O Mercado Pago não devolveu o Pix. Confira se a conta aceita Pix (precisa ter uma chave Pix cadastrada no Mercado Pago).', 502);
  } else if (method === 'mp_card') {
    const back = `${config.dashboardUrl}/servidores?pedido=${id}&servidor=${guildId}`;
    const pref = await mp.createPreference(
      mpToken(),
      {
        items: [{ id: plan.id, title, quantity: 1, unit_price: opt.price, currency_id: 'BRL' }],
        payer: { email: mail },
        external_reference: id,
        ...(hook ? { notification_url: hook } : {}),
        back_urls: { success: back, pending: back, failure: back },
        auto_return: 'approved',
        expires: true,
        expiration_date_from: mpDate(now - MIN),
        expiration_date_to: mpDate(order.expiresAt),
        // boleto e lotérica demoram dias: ficam de fora
        payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
        metadata: { order_id: id, guild_id: guildId, plan_id: plan.id },
      },
      id,
    );
    order.prefId = String(pref.id ?? '');
    order.link = pref.init_point ?? null;
    if (!order.link) throw new PayError('O Mercado Pago não devolveu o link de pagamento.', 502);
  } else {
    order.qr = pixCode({ key: normalizePixKey(s.pixKeyType, s.pixKey), name: s.pixName, city: s.pixCity, amount: opt.price, txid: id });
  }
  saveOrders([order, ...loadOrders()]);
  return { order: await publicOrder(order) };
}

/** Pagamento aprovado: ativa o plano (uma vez só). by = 'mercadopago' ou o id de quem confirmou. */
export function confirmPaid(orderId, { amount = null, mpId = null, by = 'mercadopago' } = {}) {
  let fresh = false;
  const o = updateOrder(orderId, (o) => {
    if (o.status === 'paid') return;
    if (amount != null && Number(amount) + 0.001 < o.price) {
      o.status = 'error';
      o.error = `Pagaram ${brl(amount)}, mas o plano custa ${brl(o.price)}. O plano não foi ativado.`;
      return;
    }
    if (!listPlans().some((p) => p.id === o.planId)) {
      o.status = 'error';
      o.error = 'O plano foi apagado depois da compra. Ative outro plano à mão para esse servidor.';
      return;
    }
    const cur = planOf(o.guildId);
    const same = cur.assigned && cur.id === o.planId;
    assignPlan(o.guildId, o.planId, { days: o.days, extend: same, note: `Pago pelo site (pedido ${o.id})`, by: o.userId, order: o.id, force: true });
    o.status = 'paid';
    o.paidAt = Date.now();
    o.paidBy = by;
    if (mpId) o.mpId = String(mpId);
    fresh = true;
  });
  if (fresh) {
    pushEvent({ type: 'paid', guildId: o.guildId, name: o.guildName, userId: o.userId, userName: o.userName, plan: o.planName, days: o.days, price: o.price, method: o.method, order: o.id });
    payEvents.emit('paid', o);
  } else if (o.status === 'error') payEvents.emit('error', o);
  return o;
}

// ───────── SyncPay: conferência de reserva (no máximo 5 consultas por transação na SyncPay) ─────────
const SP_AUTO = 4; // consultas automáticas e do comprador; a 5ª fica para o dono do bot ("Conferir agora")
const SP_MAX = 5;
/** Próxima consulta automática: 5 min, 15 min e 10 min depois do prazo (ou null se acabou). */
function nextSpCheck(o, now = Date.now()) {
  if ((o.spChecks ?? 0) >= SP_AUTO) return null;
  const mins = [5, 15, Math.max(20, Math.round((o.expiresAt - o.createdAt) / MIN) + 10)];
  const at = mins.map((m) => o.createdAt + m * MIN).find((t) => t > now + 30_000);
  return at ?? null;
}

/** Aplica o status da SyncPay no pedido (vindo do aviso assinado ou da consulta). */
function applySpStatus(orderId, { status, amount = null, currency = null, ref = null }) {
  let o = getOrder(orderId);
  if (!o) return null;
  if (ref && !o.spRef && String(ref) !== o.spId) o = updateOrder(o.id, (x) => void (x.spRef = String(ref)));
  if (currency && String(currency).toUpperCase() !== 'BRL') return o;
  if (status === 'completed') {
    if (o.status !== 'paid') updateOrder(o.id, (x) => void (x.spNextAt = null));
    return confirmPaid(o.id, { amount, by: 'syncpay' });
  }
  if (['failed', 'refused'].includes(status) && ['pending', 'expired'].includes(o.status))
    return updateOrder(o.id, (x) => {
      x.status = 'expired';
      x.spNextAt = null;
      x.error = 'A SyncPay cancelou ou recusou este Pix.';
    });
  // devolvido / contestado depois de pago: avisa o dono (o plano não é tirado sozinho)
  if (['refunded', 'refunding', 'chargeback', 'med'].includes(status) && o.status === 'paid' && o.refund !== status) {
    const n = updateOrder(o.id, (x) => {
      x.refund = status;
      x.refundAt = Date.now();
    });
    payEvents.emit('refund', n);
    return n;
  }
  return getOrder(o.id);
}

/** Consulta a transação na SyncPay (conta uma das 5 consultas). admin = true mostra o erro. */
async function spCheck(orderId, { admin = false } = {}) {
  const o = updateOrder(orderId, (x) => {
    x.spChecks = (x.spChecks ?? 0) + 1;
    x.spLastAt = Date.now();
    x.spNextAt = nextSpCheck(x);
  });
  let data;
  try {
    data = (await spCall((t) => sp.transaction(t, o.spId), { retry: false }))?.data ?? null;
  } catch (err) {
    if (err instanceof SyncPayError && err.spStatus === 429)
      updateOrder(o.id, (x) => {
        x.spChecks = SP_MAX;
        x.spNextAt = null;
      });
    if (admin) throw asPay(err);
    return null;
  }
  if (!data) return null;
  return applySpStatus(o.id, { status: data.status, amount: data.amount, currency: data.currency, ref: data.reference_id });
}

const checkedAt = new Map();
/**
 * Confere se o pedido foi pago (e marca como expirado se passou do prazo).
 * force: true = dono do bot ("Conferir agora"); 'buyer' = comprador clicou "Já paguei" (SyncPay).
 */
export async function refreshOrder(orderId, { force = false } = {}) {
  let o = getOrder(orderId);
  if (!o || ['paid', 'canceled', 'refused', 'error'].includes(o.status)) return o;
  const now = Date.now();
  if (o.method === 'sp_pix' && o.spId && spReady()) {
    const n = o.spChecks ?? 0;
    const due =
      force === true ? n < SP_MAX
      : force === 'buyer' ? n < SP_AUTO && now - (o.spLastAt ?? 0) > 90_000 && now - o.createdAt > 20_000
      : !!o.spNextAt && now >= o.spNextAt && n < SP_AUTO;
    if (force === true && !due) throw new PayError('A SyncPay só deixa consultar cada Pix 5 vezes, e este já chegou no limite. Confira no painel da SyncPay e, se caiu, use “Liberar mesmo assim”.');
    if (due) {
      const r = await spCheck(o.id, { admin: force === true });
      if (r?.status === 'paid') return r;
    }
  }
  if (METHOD_OF[o.method] === 'mercadopago' && mpReady() && (force || now - (checkedAt.get(o.id) ?? 0) > 4000)) {
    checkedAt.set(o.id, now);
    const found = await mp.searchPayments(mpToken(), o.id).catch(() => null);
    const ok = (found?.results ?? []).find((p) => p.status === 'approved' && p.external_reference === o.id && (p.currency_id ?? 'BRL') === 'BRL');
    if (ok) return confirmPaid(o.id, { amount: ok.transaction_amount, mpId: ok.id, by: 'mercadopago' });
  }
  o = getOrder(orderId);
  if (o.status === 'pending' && now > o.expiresAt) o = updateOrder(o.id, (x) => void (x.status = 'expired'));
  return o;
}

/** Pix direto: a pessoa avisou que pagou. O dono do bot confere e confirma. */
export function markSent(orderId) {
  let fresh = false;
  const o = updateOrder(orderId, (o) => {
    if (o.method !== 'pix') throw new PayError('Esse pagamento é conferido sozinho pelo Mercado Pago.');
    if (o.status === 'review') return;
    if (o.status !== 'pending' && o.status !== 'expired') throw new PayError('Esse pedido não está mais aberto.');
    o.status = 'review';
    o.sentAt = Date.now();
    fresh = true;
  });
  if (fresh) payEvents.emit('review', o);
  return o;
}

export function cancelOrder(orderId, by = null) {
  return updateOrder(orderId, (o) => {
    if (!['pending', 'review', 'expired'].includes(o.status)) throw new PayError('Esse pedido não pode mais ser cancelado.');
    o.status = 'canceled';
    o.canceledAt = Date.now();
    o.canceledBy = by;
  });
}

/** Dono do bot recusou um Pix direto (não caiu na conta). */
export function refuseOrder(orderId, by = null) {
  const o = updateOrder(orderId, (o) => {
    if (!['pending', 'review', 'expired'].includes(o.status)) throw new PayError('Esse pedido não está esperando confirmação.');
    o.status = 'refused';
    o.refusedAt = Date.now();
    o.refusedBy = by;
  });
  payEvents.emit('refused', o);
  return o;
}

/** Aviso do Mercado Pago (webhook). Nunca confia no que chega: busca o pagamento no Mercado Pago. */
let hookHits = [];
export async function handleMercadoPagoHook({ query = {}, body = {} }) {
  const now = Date.now();
  hookHits = hookHits.filter((t) => now - t < MIN);
  if (hookHits.length >= 120) return { ignored: 'limite' };
  hookHits.push(now);
  const type = body?.type ?? body?.topic ?? query.type ?? query.topic ?? 'payment';
  if (type !== 'payment') return { ignored: type };
  const id = String(body?.data?.id ?? query['data.id'] ?? query.id ?? '').replace(/\D/g, '');
  if (!id || !mpReady()) return { ignored: 'sem id' };
  const pay = await mp.getPayment(mpToken(), id).catch(() => null);
  const order = pay?.external_reference ? getOrder(pay.external_reference) : null;
  if (!order || METHOD_OF[order.method] !== 'mercadopago') return { ignored: 'pedido' };
  if (pay.status === 'approved' && (pay.currency_id ?? 'BRL') === 'BRL') return { order: confirmPaid(order.id, { amount: pay.transaction_amount, mpId: pay.id }).status };
  // Pix cancelado/expirado no Mercado Pago
  if (order.method === 'mp_pix' && order.status === 'pending' && ['cancelled', 'rejected'].includes(pay.status) && String(pay.id) === order.mpId) updateOrder(order.id, (x) => void (x.status = 'expired'));
  return { order: getOrder(order.id).status };
}

/** Acha o pedido da SyncPay pelo identificador, pelo Pix copia e cola, pela descrição ou pelo ?pedido= do endereço. */
function findSpOrder(h, pedido) {
  const list = loadOrders().filter((o) => o.method === 'sp_pix');
  return (
    list.find((o) => o.spId && h.ids.includes(o.spId)) ??
    list.find((o) => o.spRef && h.ids.includes(o.spRef)) ??
    (h.code ? list.find((o) => o.qr === h.code) : null) ??
    (h.description ? list.find((o) => String(h.description).includes(o.id)) : null) ??
    (/^BC[A-Z0-9]{10}$/.test(String(pedido ?? '')) ? list.find((o) => o.id === pedido) : null) ??
    null
  );
}

let spHits = [];
const seenEvents = [];
/**
 * Aviso da SyncPay. Com assinatura (evento "transaction") ou com o token do webhook no Authorization, o conteúdo
 * vale direto. Sem isso (ex.: aviso da própria cobrança sem token salvo), não confia: consulta a SyncPay.
 * Devolve { reject: true } quando a assinatura não confere (a rota responde 401).
 */
export async function handleSyncPayHook({ headers = {}, rawBody = '', body = {}, query = {} }) {
  const now = Date.now();
  spHits = spHits.filter((t) => now - t < MIN);
  if (spHits.length >= 240) return { ignored: 'limite' };
  spHits.push(now);
  const secret = spCreds().hook;
  const h = readHook(body && typeof body === 'object' ? body : {});
  const event = h.event || String(headers['x-syncpay-event'] ?? '') || 'cashin';
  const note = (extra) =>
    patchSettings((s) => {
      s.spLastHook = { at: now, event: event.slice(0, 40), status: h.status ? String(h.status).slice(0, 30) : null, ...extra };
    });

  let trusted = false;
  let why = null;
  const sig = headers['x-syncpay-signature'];
  if (sig) {
    const v = verifySignature({ header: sig, rawBody, secret, now });
    if (v.ok) trusted = true;
    else if (secret) {
      note({ ok: false, trusted: false, why: v.why });
      return { reject: true, why: v.why };
    } else why = v.why;
  } else if (verifyBearer(headers.authorization, secret)) trusted = true;
  else why = secret ? 'aviso sem assinatura (conferido na SyncPay)' : 'sem token do webhook salvo (conferido na SyncPay)';

  if (h.eventId) {
    if (seenEvents.includes(h.eventId)) return { ignored: 'repetido' };
    seenEvents.push(h.eventId);
    if (seenEvents.length > 500) seenEvents.shift();
  }

  // Pix de teste do painel
  const test = raw().spTest;
  if (test && (h.ids.includes(test.id) || (h.code && h.code === test.code) || query.teste === '1')) {
    patchSettings((s) => {
      if (!s.spTest) return;
      s.spTest.seenAt = now;
      if (!trusted) s.spTest.untrustedAt = now;
      if (trusted && h.status === 'completed') s.spTest.paidAt = now;
    });
    note({ ok: true, trusted, why, test: true, matched: false });
    return { test: true, trusted };
  }

  const order = findSpOrder(h, query.pedido);
  note({ ok: true, trusted, why, matched: !!order, order: order?.id ?? null });
  if (!order) return { ignored: 'pedido' };
  if (trusted) return { order: applySpStatus(order.id, { status: h.status, amount: h.amount, currency: h.currency, ref: h.ids.find((x) => x !== order.spId) ?? null })?.status };
  // sem prova de que veio da SyncPay: só consulta (no máximo 1 por minuto e dentro do limite de 5)
  if (['pending', 'expired', 'canceled'].includes(order.status) && (order.spChecks ?? 0) < SP_AUTO && now - (order.spLastAt ?? 0) > MIN) {
    const r = await spCheck(order.id);
    return { order: (r ?? getOrder(order.id)).status, checked: true };
  }
  return { order: order.status };
}

/** Conferência automática (roda a cada 30 s). SyncPay só consulta nos horários marcados (5 consultas no máximo). */
export async function sweepOrders() {
  const now = Date.now();
  const list = loadOrders();
  const due = list
    .filter(
      (o) =>
        (METHOD_OF[o.method] === 'mercadopago' || o.method === 'sp_pix') &&
        (o.status === 'pending' || (o.status === 'expired' && now - o.expiresAt < 2 * 3_600_000)) &&
        now - o.createdAt < 2 * DAY &&
        (o.method !== 'sp_pix' || o.status === 'pending' || (o.spNextAt && now >= o.spNextAt)),
    )
    .slice(0, 20);
  for (const o of due) await refreshOrder(o.id).catch(() => null);
  // Pix direto sem aviso de pagamento: expira no prazo
  const stale = loadOrders().filter((o) => o.method === 'pix' && o.status === 'pending' && now > o.expiresAt);
  for (const o of stale) updateOrder(o.id, (x) => void (x.status = 'expired'));
  return due.length;
}

let timer = null;
export function startPayments() {
  if (timer) return;
  timer = setInterval(() => sweepOrders().catch(() => null), 30_000);
  timer.unref?.();
}

/** Números para o painel do dono. */
export function payStats() {
  const list = loadOrders();
  const now = Date.now();
  const paid = list.filter((o) => o.status === 'paid');
  const sum = (arr) => Math.round(arr.reduce((a, o) => a + o.price, 0) * 100) / 100;
  return {
    total: sum(paid),
    last30: sum(paid.filter((o) => now - o.paidAt < 30 * DAY)),
    paid: paid.length,
    pending: list.filter((o) => o.status === 'pending' && o.expiresAt > now).length,
    review: list.filter((o) => o.status === 'review').length,
  };
}
