// Chaves de plano. O dono do bot gera chaves no painel /admin (plano + quantos dias + quantas vezes
// cada uma pode ser usada + até quando dá para ativar). O dono do servidor ativa a chave pelo painel
// do servidor ou com /plano ativar, e o plano entra na hora com o prazo da chave.
// Tudo fica em guild_state com guild_id '0', na lista 'plans:keys'.
import { randomInt } from 'node:crypto';
import { getState, setState } from '../db/database.js';
import { listPlans, planOf, assignPlan, pushEvent } from './plans.js';

const G = '0';
const STORE = 'plans:keys';
const DAY = 86_400_000;
const MAX_KEYS = 5000;
// sem 0/O e 1/I para ninguém confundir na hora de digitar
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUPS = 4;

export const KEY_LIMITS = { count: 100, uses: 1000, days: 3650, validDays: 365 };

export class KeyError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const int = (v, min, max) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const fmt = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' });

/** "abcd efgh-jklm…" → "ABCD-EFGH-JKLM-NPQR" (ou '' se não tiver o tamanho certo) */
export function normalizeCode(input) {
  const raw = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== GROUPS * 4) return '';
  return raw.match(/.{4}/g).join('-');
}

function newCode() {
  let s = '';
  for (let i = 0; i < GROUPS * 4; i += 1) s += ALPHABET[randomInt(ALPHABET.length)];
  return s.match(/.{4}/g).join('-');
}

const load = () => {
  const v = getState(G, STORE);
  return Array.isArray(v) ? v : [];
};
const save = (list) => setState(G, STORE, list);

/** available · used · expired · revoked · noplan · inactive (plano desligado: volta a valer se ligar) */
export function keyStatus(k, plans = listPlans(), now = Date.now()) {
  if (k.revoked) return 'revoked';
  if ((k.used?.length ?? 0) >= k.uses) return 'used';
  if (k.expiresAt && k.expiresAt <= now) return 'expired';
  const plan = plans.find((p) => p.id === k.planId);
  if (!plan) return 'noplan';
  if (plan.active === false) return 'inactive';
  return 'available';
}

const withStatus = (k, plans, now) => {
  const plan = plans.find((p) => p.id === k.planId);
  return { ...k, status: keyStatus(k, plans, now), planName: plan?.name ?? k.planName ?? k.planId, planColor: plan?.color ?? null, left: Math.max(0, k.uses - (k.used?.length ?? 0)) };
};

export function listKeys() {
  const plans = listPlans();
  const now = Date.now();
  return load().map((k) => withStatus(k, plans, now));
}

export function keyStats(list = listKeys()) {
  const since = Date.now() - 30 * DAY;
  const count = (s) => list.filter((k) => k.status === s).length;
  const uses = list.flatMap((k) => k.used ?? []);
  return {
    total: list.length,
    available: count('available'),
    used: count('used'),
    expired: count('expired'),
    revoked: count('revoked'),
    noplan: count('noplan'),
    inactive: count('inactive'),
    redeemed: uses.length,
    redeemed30: uses.filter((u) => u.at >= since).length,
    guilds: new Set(uses.map((u) => u.guildId)).size,
  };
}

/**
 * Gera chaves. days = null → o plano fica sem prazo. uses = quantos servidores podem usar a mesma chave.
 * validDays = até quando a chave pode ser ativada (null = sem data).
 */
export function generateKeys({ planId, days = null, count = 1, uses = 1, validDays = null, note = '', by = null } = {}) {
  const plan = listPlans().find((p) => p.id === planId);
  if (!plan) throw new KeyError('Escolha um plano que existe.');
  if (!plan.active) throw new KeyError(`O plano ${plan.name} está desligado. Ligue ele em Planos para gerar chaves.`);
  const n = int(count, 1, KEY_LIMITS.count) ?? 1;
  const u = int(uses, 1, KEY_LIMITS.uses) ?? 1;
  const d = days == null || days === '' || Number(days) <= 0 ? null : int(days, 1, KEY_LIMITS.days);
  const v = validDays == null || validDays === '' || Number(validDays) <= 0 ? null : int(validDays, 1, KEY_LIMITS.validDays);
  const list = load();
  if (list.length + n > MAX_KEYS) throw new KeyError(`O limite é ${MAX_KEYS} chaves guardadas. Apague as usadas ou canceladas para gerar mais.`);
  const taken = new Set(list.map((k) => k.code));
  const now = Date.now();
  const created = [];
  while (created.length < n) {
    const code = newCode();
    if (taken.has(code)) continue;
    taken.add(code);
    created.push({ code, planId: plan.id, planName: plan.name, days: d, uses: u, used: [], createdAt: now, createdBy: by, expiresAt: v ? now + v * DAY : null, note: str(note, 120), revoked: false });
  }
  save([...created, ...list]);
  const plans = listPlans();
  return created.map((k) => withStatus(k, plans, now));
}

function edit(code, fn) {
  const c = normalizeCode(code);
  const list = load();
  const k = list.find((x) => x.code === c);
  if (!k) throw new KeyError('Essa chave não existe.', 404);
  fn(k);
  save(list);
  return withStatus(k, listPlans(), Date.now());
}

/** Cancela (ou volta a liberar) uma chave. Quem já ativou continua com o plano. */
export const setRevoked = (code, revoked) =>
  edit(code, (k) => {
    k.revoked = !!revoked;
    k.revokedAt = revoked ? Date.now() : null;
  });

export function deleteKey(code) {
  const c = normalizeCode(code);
  const list = load();
  const next = list.filter((k) => k.code !== c);
  if (next.length === list.length) throw new KeyError('Essa chave não existe.', 404);
  save(next);
}

/** Apaga de uma vez as chaves que não servem mais (usadas, vencidas, canceladas ou de plano apagado). As de plano desligado ficam. */
export function clearFinished() {
  const plans = listPlans();
  const now = Date.now();
  const list = load();
  const keep = list.filter((k) => ['available', 'inactive'].includes(keyStatus(k, plans, now)));
  save(keep);
  return list.length - keep.length;
}

// ───────── ativar ─────────
// contra quem tenta adivinhar: 8 erros em 10 minutos por pessoa no servidor
const fails = new Map();
const WINDOW = 10 * 60_000;
const MAX_FAILS = 8;

function tooMany(who) {
  const now = Date.now();
  const list = (fails.get(who) ?? []).filter((t) => now - t < WINDOW);
  fails.set(who, list);
  return list.length >= MAX_FAILS;
}
const fail = (who, message, status = 400) => {
  fails.set(who, [...(fails.get(who) ?? []), Date.now()]);
  return new KeyError(message, status);
};

/**
 * Ativa uma chave no servidor.
 * Retorna { ok, plan, extended, days } ou { needConfirm, current, next } quando o servidor já tem
 * outro plano ativo (aí precisa chamar de novo com confirm = true). Erros vêm como KeyError.
 */
export function redeemKey({ code, guildId, guildName = '', userId, userName = '', confirm = false }) {
  const who = `${guildId}:${userId}`;
  if (tooMany(who)) throw new KeyError('Muitas tentativas erradas. Espere alguns minutos e tente de novo.', 429);
  const c = normalizeCode(code);
  if (!c) throw fail(who, 'A chave tem 16 letras e números, no formato XXXX-XXXX-XXXX-XXXX.');
  const list = load();
  const k = list.find((x) => x.code === c);
  if (!k) throw fail(who, 'Chave inválida. Confira se digitou certo.');
  const plans = listPlans();
  const status = keyStatus(k, plans);
  if (status === 'revoked') throw fail(who, 'Essa chave foi cancelada.');
  if (status === 'used') throw fail(who, 'Essa chave já foi usada.');
  if (status === 'expired') throw fail(who, `Essa chave venceu em ${fmt(k.expiresAt)}.`);
  if (status === 'noplan') throw fail(who, 'O plano dessa chave não existe mais. Fale com quem te passou a chave.');
  if (status === 'inactive') throw new KeyError('O plano dessa chave está desligado no momento. Fale com quem te passou a chave.');
  if (k.used.some((x) => x.guildId === guildId)) throw fail(who, 'Essa chave já foi usada neste servidor.');

  const plan = plans.find((p) => p.id === k.planId);
  const current = planOf(guildId);
  const same = current.assigned && current.id === plan.id;
  if (same && !current.until) throw new KeyError(`Este servidor já tem o plano ${plan.name} sem prazo. A chave não foi usada.`);
  if (current.assigned && !same && !confirm)
    return { needConfirm: true, current: { id: current.id, name: current.name, color: current.color, until: current.until }, next: { id: plan.id, name: plan.name, color: plan.color, days: k.days } };

  const after = assignPlan(guildId, plan.id, { days: k.days, extend: same, note: `Chave ${c}`, by: userId, key: c });
  k.used.push({ guildId, guildName: str(guildName, 100), userId, userName: str(userName, 64), at: Date.now() });
  save(list);
  fails.delete(who);
  pushEvent({ type: 'key', guildId, name: str(guildName, 100), userId, userName: str(userName, 64), code: c, plan: plan.name, days: k.days });
  return { ok: true, plan: after, extended: same && !!k.days, days: k.days, code: c };
}
