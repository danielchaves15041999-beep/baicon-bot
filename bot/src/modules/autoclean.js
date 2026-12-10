// Limpeza automática de canais (painel → Moderação → Limpeza automática).
// Cada regra vale para alguns canais (ou categorias inteiras) e tem um jeito de apagar:
//   timer    cada mensagem some X tempo depois de enviada
//   limit    só as últimas N mensagens ficam no canal
//   schedule o canal é limpo de tempos em tempos (a cada X horas ou em horários fixos, horário de Brasília)
// Nunca apaga: o aviso da própria limpeza e, conforme a regra, fixadas, painéis com botões, fotos/arquivos,
// bots, cargos e pessoas escolhidos, e o que já estava no canal antes de ligar.
//
// Como funciona: o bot passa pelo canal buscando as mensagens (de 100 em 100, das novas para as antigas)
// e apaga em lote. Depois de uma passada completa ele guarda um "piso" (mais velho que isso só sobrou o que
// fica), então as próximas passadas leem só o começo do canal. Mensagens com mais de 14 dias não entram no
// apagar em lote do Discord: saem uma por uma, aos poucos.
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { getGuildConfig, getState, setState, deleteState } from '../db/database.js';
import { ARRAY_ITEM_TEMPLATES } from '../db/defaults.js';
import { v2, row, button, card, success, failure, info, forEdit, Style, COLORS, accentFor } from '../lib/ui.js';
import { layoutPanel } from '../lib/panelLayout.js';
import { withGuild } from '../lib/emojis.js';
import { planAllows } from '../lib/plans.js';
import { sendLog, log } from '../lib/logger.js';
import { getClient } from '../lib/client.js';
import { formatDuration, hasAnyRole, num, ts, chunk } from '../lib/util.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const BRT = -3 * HOUR; // horário de Brasília (sem horário de verão)
const BULK_AGE = 14 * DAY - 10 * MIN; // o Discord só apaga em lote mensagens com menos de 14 dias
const PAGES_PER_RUN = 10; // até 1000 mensagens lidas por vez
const PAGES_PER_PASS = 60; // uma passada lê no máximo 6000 mensagens
const OLD_PER_RUN = 20; // mensagens antigas (uma por uma) por vez
const MAX_RUNNING = 4; // canais limpando ao mesmo tempo
export const MODES = ['timer', 'limit', 'schedule'];
const TARGETS = ['all', 'members', 'bots'];

const NEED = [
  [PermissionFlagsBits.ViewChannel, 'Ver canal'],
  [PermissionFlagsBits.ReadMessageHistory, 'Ler histórico de mensagens'],
  [PermissionFlagsBits.ManageMessages, 'Gerenciar mensagens'],
];

/** Mensagens apagadas pela limpeza: o log de "Mensagem apagada" não registra cada uma. */
export const quietCleans = new Set();
const quiet = (ids) => {
  for (const id of ids) quietCleans.add(id);
  setTimeout(() => ids.forEach((id) => quietCleans.delete(id)), 2 * MIN).unref?.();
};

const cfgOf = (g) => getGuildConfig(g).autoclean;
const clampN = (v, a, b, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d;
};
const ids = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);

/** "04:30" → minutos do dia (ou null). */
export const parseHM = (s) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
};

/** Regra salva (pode faltar campo) → regra completa e dentro dos limites. */
export function ruleOf(raw) {
  const base = ARRAY_ITEM_TEMPLATES['autoclean.rules'];
  const r = { ...base, ...(raw ?? {}), notice: { ...base.notice, ...(raw?.notice ?? {}) } };
  r.mode = MODES.includes(r.mode) ? r.mode : 'timer';
  r.after = clampN(r.after, 5, 14 * 86_400, 300);
  r.keep = clampN(r.keep, 1, 1000, 50);
  r.scheduleKind = r.scheduleKind === 'daily' ? 'daily' : 'every';
  r.every = clampN(r.every, 5, 30 * 1440, 360);
  r.times = ids(r.times).filter((t) => parseHM(t) != null).slice(0, 12);
  r.days = (Array.isArray(r.days) ? r.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  r.target = TARGETS.includes(r.target) ? r.target : 'all';
  r.doneSeconds = clampN(r.doneSeconds, 0, 3600, 10);
  for (const k of ['channels', 'keepBots', 'keepRoles', 'keepUsers']) r[k] = ids(r[k]);
  return r;
}

/** Regras valendo agora (módulo ligado, no plano, regra ligada e com canal). */
export function activeRules(guildId) {
  const c = cfgOf(guildId);
  if (!c.enabled || !planAllows(guildId, 'moderacao')) return [];
  return c.rules.filter((r) => r?.enabled && r.id && r.channels?.length).map(ruleOf);
}
export const findRule = (guildId, ruleId) => {
  const raw = cfgOf(guildId).rules.find((r) => r?.id === ruleId);
  return raw ? ruleOf(raw) : null;
};

/** Regra que vale para o canal: a que escolheu o canal vence a que escolheu a categoria dele. */
export function ruleForChannel(guildId, channel, rules = activeRules(guildId)) {
  if (!channel || channel.isThread?.()) return null;
  return rules.find((r) => r.channels.includes(channel.id)) ?? (channel.parentId ? rules.find((r) => r.channels.includes(channel.parentId)) : null) ?? null;
}

const cleanable = (ch) => ch?.isTextBased?.() && !ch.isThread?.() && ch.type !== ChannelType.GuildCategory;

/** Canais de uma regra (categorias viram os canais delas). Sem os que outra regra pegou direto. */
export function channelsOf(guild, rule, rules = activeRules(guild.id)) {
  const out = new Map();
  for (const id of rule.channels) {
    const ch = guild.channels.cache.get(id);
    if (!ch) continue;
    if (ch.type === ChannelType.GuildCategory) {
      for (const c of guild.channels.cache.values()) if (c.parentId === ch.id && cleanable(c)) out.set(c.id, c);
    } else if (cleanable(ch)) out.set(ch.id, ch);
  }
  return [...out.values()].filter((ch) => {
    const owner = ruleForChannel(guild.id, ch, rules.some((r) => r.id === rule.id) ? rules : [...rules, rule]);
    return !owner || owner.id === rule.id;
  });
}

/** Permissões que faltam ao bot no canal (nomes). */
export function missingPerms(ch) {
  const me = ch?.guild?.members?.me;
  const perms = me ? ch.permissionsFor(me) : null;
  if (!perms) return NEED.map(([, n]) => n);
  if (perms.has(PermissionFlagsBits.Administrator)) return [];
  return NEED.filter(([p]) => !perms.has(p)).map(([, n]) => n);
}

// ───────────────────────── o que fica ─────────────────────────
const isMedia = (m) =>
  m.attachments?.size > 0 || m.stickers?.size > 0 || (m.embeds ?? []).some((e) => e.image || e.video || ['image', 'gifv', 'video'].includes(e.data?.type));

/** Desde quando a regra vale (para "não apagar o que já estava no canal"). */
function sinceOf(guildId, rule) {
  const all = getState(guildId, 'clean:since') ?? {};
  if (!all[rule.id]) {
    all[rule.id] = Date.now();
    setState(guildId, 'clean:since', all);
  }
  return all[rule.id];
}

const PANELS = 'clean:panels'; // avisos publicados: { canal: { messageId, ruleId } }
const panelsOf = (g) => getState(g, PANELS) ?? {};

/** A mensagem fica no canal? */
export function keeps(m, rule, ctx = {}) {
  if (ctx.panels?.has(m.id)) return true; // aviso da limpeza
  if (rule.keepPinned && m.pinned) return true;
  if (ctx.checkDeletable !== false && !m.deletable) return true; // o Discord não deixa (mensagem do sistema, sem permissão…)
  const bot = !!(m.author?.bot || m.webhookId);
  if (rule.target === 'members' && bot) return true;
  if (rule.target === 'bots' && !bot) return true;
  if (rule.keepPanels && bot && m.components?.length) return true;
  if (m.author && (rule.keepBots.includes(m.author.id) || rule.keepUsers.includes(m.author.id))) return true;
  if (rule.keepMedia && isMedia(m)) return true;
  if (!rule.history && ctx.since && m.createdTimestamp < ctx.since) return true;
  if (rule.keepRoles.length && !bot) {
    const member = m.member ?? m.guild?.members?.cache?.get(m.author?.id);
    if (member && hasAnyRole(member, rule.keepRoles)) return true;
  }
  return false;
}

/** Busca no servidor quem escreveu (para ver os cargos) — só quem ainda não está na memória. */
async function fetchAuthors(guild, batch) {
  const missing = [...new Set([...batch.values()].filter((m) => m.author && !m.author.bot && !m.webhookId && !guild.members.cache.has(m.author.id)).map((m) => m.author.id))];
  if (missing.length) await guild.members.fetch({ user: missing.slice(0, 100), time: 15_000 }).catch(() => null);
}

// ───────────────────────── passada no canal ─────────────────────────
// canal → { guildId, next, busy, floor, pass, old: [mensagens antigas na fila] }
const chans = new Map();
const stOf = (guildId, chId) => {
  let s = chans.get(chId);
  if (!s) chans.set(chId, (s = { guildId, next: 0, busy: false, floor: 0, pass: null, old: [] }));
  return s;
};

function addStats(guildId, ruleId, n, all = false) {
  if (!n) return;
  const stats = getState(guildId, 'clean:stats') ?? {};
  const s = (stats[ruleId] ??= { deleted: 0, lastAt: 0, lastAll: 0 });
  s.deleted += n;
  s.lastAt = Date.now();
  if (all) s.lastAll = Date.now();
  setState(guildId, 'clean:stats', stats);
}

/** Apaga uma lista de mensagens. Retorna quantas saíram. */
async function wipe(ch, list) {
  let deleted = 0;
  for (const part of chunk(list, 100)) {
    quiet(part.map((m) => m.id));
    if (part.length === 1) deleted += await part[0].delete().then(() => 1).catch(() => 0);
    else deleted += (await ch.bulkDelete(part.map((m) => m.id), true).catch((e) => (log.warn('limpeza', ch.id, e.message), null)))?.size ?? 0;
  }
  return deleted;
}

/** Mensagens com mais de 14 dias: uma por uma, poucas por vez (o Discord é lento com elas). */
async function drainOld(st) {
  let n = 0;
  for (const m of st.old.splice(0, OLD_PER_RUN)) {
    quiet([m.id]);
    n += await m.delete().then(() => 1).catch(() => 0);
  }
  return n;
}

/**
 * Um pedaço da passada no canal (até PAGES_PER_RUN páginas). all = apaga tudo menos as exceções
 * (limpeza programada e "Limpar agora"); senão segue o modo da regra (timer / limit).
 * Retorna { deleted, finished }.
 */
export async function step(guild, ch, rule, st, { all = false } = {}) {
  const now = Date.now();
  if (!st.pass || (all && !st.pass.all)) st.pass = { start: now, before: null, pages: 0, kept: 0, oldestKept: null, nextDue: Infinity, all, deleted: 0 };
  const p = st.pass;
  const since = rule.history ? 0 : sinceOf(guild.id, rule);
  const floor = Math.max(p.all ? 0 : st.floor, since);
  const ctx = { panels: new Set(Object.values(panelsOf(guild.id)).map((x) => x.messageId)), since };
  const recent = [];
  let finished = false;
  for (let i = 0; i < PAGES_PER_RUN; i++) {
    const batch = await ch.messages.fetch({ limit: 100, ...(p.before ? { before: p.before } : {}), cache: false }).catch(() => null);
    p.pages++;
    if (!batch?.size) {
      finished = true;
      break;
    }
    if (rule.keepRoles.length) await fetchAuthors(guild, batch);
    for (const m of batch.values()) {
      if (keeps(m, rule, ctx)) continue;
      let del = p.all;
      if (!p.all && rule.mode === 'timer') {
        const due = m.createdTimestamp + rule.after * SEC;
        if (due <= Date.now()) del = true;
        else p.nextDue = Math.min(p.nextDue, due);
      } else if (!p.all && rule.mode === 'limit') {
        if (p.kept < rule.keep) {
          p.kept++;
          p.oldestKept = m.createdTimestamp;
        } else del = true;
      }
      if (!del) continue;
      if (Date.now() - m.createdTimestamp < BULK_AGE) recent.push(m);
      else if (!st.old.some((o) => o.id === m.id)) st.old.push(m);
    }
    p.before = batch.lastKey();
    if (batch.size < 100 || (floor && batch.last().createdTimestamp < floor) || p.pages >= PAGES_PER_PASS) {
      finished = true;
      break;
    }
  }
  const deleted = (await wipe(ch, recent)) + (await drainOld(st));
  p.deleted += deleted;
  if (finished) {
    // piso: mais velho que isso só sobrou o que fica (a próxima passada para ali)
    if (p.pages >= PAGES_PER_PASS && !p.deleted) st.floor = Math.max(st.floor, p.start - 1); // canal enorme só com o que fica
    else if (p.pages < PAGES_PER_PASS) st.floor = p.all ? p.start : rule.mode === 'timer' ? p.start - rule.after * SEC : rule.mode === 'limit' ? (p.oldestKept ?? p.start) : st.floor;
    st.lastPass = { all: p.all, deleted: p.deleted, nextDue: p.nextDue, at: Date.now() };
    st.pass = null;
  }
  addStats(guild.id, rule.id, deleted, finished && p.all);
  return { deleted, finished, total: p.deleted, nextDue: p.nextDue };
}

let running = 0;
/** Roda o canal agora (respeitando quem já está rodando). */
async function runChannel(chId, st, { all = false } = {}) {
  st.busy = true;
  running++;
  try {
    const guild = getClient()?.guilds.cache.get(st.guildId);
    const ch = guild?.channels.cache.get(chId);
    const rule = ch ? ruleForChannel(guild.id, ch) : null;
    if (!rule || missingPerms(ch).length) {
      chans.delete(chId);
      return null;
    }
    // programada: fora do horário só termina o que sobrou da última limpeza
    if (rule.mode === 'schedule' && !all && !st.pass?.all) {
      const n = await drainOld(st);
      addStats(guild.id, rule.id, n);
      st.next = st.old.length ? Date.now() + 2 * SEC : 0;
      return null;
    }
    const r = await withGuild(guild.id, () => step(guild, ch, rule, st, { all: all || !!st.pass?.all }), 'moderation');
    if (!r.finished || st.old.length) st.next = Date.now() + 1500;
    else if (rule.mode === 'timer' && Number.isFinite(r.nextDue)) st.next = r.nextDue + 500;
    else st.next = 0;
    return r;
  } catch (err) {
    log.warn('limpeza', chId, err.message);
    st.next = Date.now() + MIN;
    return null;
  } finally {
    st.busy = false;
    running--;
  }
}

// ───────────────────────── eventos ─────────────────────────
/** Mensagem nova num canal com limpeza: marca quando passar de novo. */
export function noteMessage(message) {
  if (!message.inGuild?.()) return;
  const rule = ruleForChannel(message.guildId, message.channel);
  if (!rule || rule.mode === 'schedule') return;
  const st = stOf(message.guildId, message.channelId);
  const now = Date.now();
  if (rule.mode === 'timer') {
    if (keeps(message, rule, { checkDeletable: false, since: rule.history ? 0 : sinceOf(message.guildId, rule) })) return;
    const due = message.createdTimestamp + rule.after * SEC + 300;
    st.next = st.next ? Math.min(st.next, due) : due;
  } else if (!st.next || st.next > now + 3 * SEC) st.next = now + 3 * SEC; // junta as mensagens de uns segundos numa passada só
}

/** Configuração salva no site: começa do zero (passada completa) e atualiza os avisos. */
export async function onCleanConfig(guild) {
  const rules = activeRules(guild.id);
  const active = new Set(rules.map((r) => r.id));
  // regra desligada ou apagada: esquece "desde quando" e a última limpeza (religar começa a contar de novo)
  const since = getState(guild.id, 'clean:since') ?? {};
  for (const id of Object.keys(since)) if (!active.has(id)) delete since[id];
  setState(guild.id, 'clean:since', since);
  for (const r of cfgOf(guild.id).rules) if (!active.has(r.id)) deleteState(guild.id, `clean:last:${r.id}`);
  for (const [chId, st] of chans) if (st.guildId === guild.id) {
    st.floor = 0;
    st.pass = null;
    if (!ruleForChannel(guild.id, guild.channels.cache.get(chId), rules)) chans.delete(chId);
  }
  scheduleRules(guild, rules);
  await refreshNotices(guild).catch((e) => log.warn('limpeza', 'avisos', e.message));
}

/** Agenda uma passada em todos os canais das regras timer/limit (escalonado). */
function scheduleRules(guild, rules = activeRules(guild.id)) {
  let i = 0;
  for (const rule of rules) {
    if (rule.mode === 'schedule') continue;
    for (const ch of channelsOf(guild, rule, rules)) {
      const st = stOf(guild.id, ch.id);
      if (!st.busy && !st.next) st.next = Date.now() + 2 * SEC + i++ * 1500;
    }
  }
}

// ───────────────────────── limpeza programada ─────────────────────────
/** Último horário programado até agora (horário de Brasília) ou null. */
export function lastDaily(rule, now = Date.now()) {
  const mins = rule.times.map(parseHM).filter((x) => x != null);
  if (!mins.length) return null;
  const days = rule.days.length ? rule.days : [0, 1, 2, 3, 4, 5, 6];
  for (let back = 0; back <= 7; back++) {
    const local = new Date(now + BRT - back * DAY);
    if (!days.includes(local.getUTCDay())) continue;
    const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BRT;
    const past = mins.map((m) => base + m * MIN).filter((at) => at <= now);
    if (past.length) return Math.max(...past);
  }
  return null;
}
/** Próximo horário programado (horário de Brasília) ou null. */
export function nextDaily(rule, now = Date.now()) {
  const mins = rule.times.map(parseHM).filter((x) => x != null);
  if (!mins.length) return null;
  const days = rule.days.length ? rule.days : [0, 1, 2, 3, 4, 5, 6];
  for (let fwd = 0; fwd <= 7; fwd++) {
    const local = new Date(now + BRT + fwd * DAY);
    if (!days.includes(local.getUTCDay())) continue;
    const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BRT;
    const next = mins.map((m) => base + m * MIN).filter((at) => at > now);
    if (next.length) return Math.min(...next);
  }
  return null;
}

/** Quando a regra programada limpa de novo (ou null). */
export function nextRun(guildId, rule, now = Date.now()) {
  if (rule.mode !== 'schedule') return null;
  if (rule.scheduleKind === 'daily') return nextDaily(rule, now);
  const last = getState(guildId, `clean:last:${rule.id}`) ?? now;
  return Math.max(now, last + rule.every * MIN);
}

/**
 * Limpa agora todos os canais da regra (tudo menos as exceções). Espera até `budget` páginas por canal;
 * o que sobrar continua sozinho em seguida. Retorna { deleted, channels, more }.
 */
export async function cleanNow(guild, rule, { channels = null, budget = 3, reason = '', by = null } = {}) {
  const list = (channels ?? channelsOf(guild, rule)).filter((ch) => cleanable(ch) && !missingPerms(ch).length);
  let deleted = 0;
  let more = false;
  for (const ch of list) {
    const st = stOf(guild.id, ch.id);
    for (let wait = 0; st.busy && wait < 100; wait++) await new Promise((r) => setTimeout(r, 200));
    if (st.busy) {
      more = true;
      continue;
    }
    st.busy = true;
    let here = 0;
    try {
      st.pass = null;
      for (let i = 0; i < budget; i++) {
        const r = await step(guild, ch, rule, st, { all: true });
        here += r.deleted;
        if (r.finished && !st.old.length) break;
      }
    } finally {
      st.busy = false;
    }
    deleted += here;
    if (st.pass || st.old.length) {
      more = true;
      st.next = Date.now() + 1500; // termina sozinho
    }
    if (rule.doneMsg && here > 0) doneNotice(ch, rule, here);
  }
  if (cfgOf(guild.id).log && deleted > 0)
    await sendLog(guild, 'messages', {
      title: '🧹 Limpeza automática',
      body: `**${num(deleted)}** mensagens apagadas em ${list.map((c) => `<#${c.id}>`).join(', ')}.${by ? `\n-# Limpar agora por <@${by}>` : reason ? `\n-# ${reason}` : ''}`,
    }).catch(() => null);
  return { deleted, channels: list.length, more };
}

/** "🧹 Canal limpo" depois de limpar tudo (some sozinho). */
function doneNotice(ch, rule, n) {
  const payload = card({ body: `🧹 Canal limpo: **${num(n)}** mensagens apagadas.`, color: COLORS.success, guildId: ch.guild.id });
  ch.send(payload)
    .then((msg) => rule.doneSeconds && setTimeout(() => (quiet([msg.id]), msg.delete().catch(() => null)), rule.doneSeconds * SEC).unref?.())
    .catch(() => null);
}

async function scheduleTick(client) {
  for (const guild of client.guilds.cache.values()) {
    for (const rule of activeRules(guild.id)) {
      if (rule.mode !== 'schedule') continue;
      const key = `clean:last:${rule.id}`;
      const last = getState(guild.id, key);
      const now = Date.now();
      if (!last) {
        setState(guild.id, key, now); // primeira vez: só começa a contar
        continue;
      }
      const due = rule.scheduleKind === 'daily' ? (lastDaily(rule, now) ?? 0) > last : now - last >= rule.every * MIN;
      if (!due) continue;
      setState(guild.id, key, now);
      await withGuild(guild.id, () => cleanNow(guild, rule, { reason: 'Limpeza programada' }), 'moderation').catch((e) => log.warn('limpeza', guild.id, e.message));
      refreshNotices(guild, rule.id).catch(() => null); // "próxima limpeza" muda
    }
  }
}

export function startAutoclean(client) {
  // passadas dos canais (timer / limit / o que sobrou)
  setInterval(() => {
    const now = Date.now();
    for (const [chId, st] of chans) {
      if (running >= MAX_RUNNING) break;
      if (!st.busy && st.next && st.next <= now) runChannel(chId, st, { all: !!st.pass?.all });
    }
  }, 2 * SEC).unref();
  // limpezas programadas
  setInterval(() => scheduleTick(client).catch((e) => log.warn('limpeza', e.message)), 30 * SEC).unref();
  // ao ligar: uma passada completa em cada canal (pega o que chegou com o bot fora do ar);
  // depois, de 10 em 10 minutos, uma conferida rápida (só até o piso)
  const sweep = () => {
    for (const guild of client.guilds.cache.values()) scheduleRules(guild);
  };
  setTimeout(sweep, 20 * SEC).unref?.();
  setInterval(sweep, 10 * MIN).unref();
}

// ───────────────────────── aviso no canal ─────────────────────────
/** Resumo da regra em letra pequena (texto do bot, traduzido). */
export function ruleSummary(guildId, rule) {
  if (rule.mode === 'timer') return `-# As mensagens são apagadas ${formatDuration(rule.after * SEC)} depois de enviadas.`;
  if (rule.mode === 'limit') return `-# Só as últimas ${num(rule.keep)} mensagens ficam no canal.`;
  const next = nextRun(guildId, rule);
  const lines = [];
  if (rule.scheduleKind === 'every') lines.push(`-# O canal é limpo a cada ${formatDuration(rule.every * MIN)}.`);
  if (next) lines.push(`-# Próxima limpeza: ${ts(next, 'f')} (${ts(next, 'R')})`);
  return lines.join('\n');
}

export function noticePayload(guild, rule) {
  const n = rule.notice;
  const buttons = [
    n.buttonClear ? button({ id: `limpeza:agora:${rule.id}`, label: n.clearLabel || 'Limpar agora', emoji: n.clearEmoji || null, style: Style.Secondary }) : null,
    n.buttonMine ? button({ id: 'limpeza:minhas', label: n.mineLabel || 'Apagar minhas mensagens', emoji: n.mineEmoji || null, style: Style.Secondary }) : null,
  ].filter(Boolean);
  return v2([
    layoutPanel(n.layout, {
      head: [`## ${n.title || 'Limpeza automática'}`, n.text?.trim() ? n.text : null],
      image: n.image,
      actions: buttons.length ? [row(...buttons)] : [],
      note: ruleSummary(guild.id, rule),
      accent: accentFor(guild.id),
    }),
  ]);
}

/** Publica o aviso nos canais da regra (troca o antigo). Retorna quantos canais. */
export async function postNotices(guild, ruleId) {
  const rule = findRule(guild.id, ruleId);
  if (!rule) throw new Error('Essa regra não existe mais. Salve e tente de novo.');
  const list = channelsOf(guild, rule).slice(0, 25);
  if (!list.length) throw new Error('Escolha os canais da regra e salve antes.');
  const panels = panelsOf(guild.id);
  let sent = 0;
  for (const ch of list) {
    const old = panels[ch.id];
    if (old?.messageId) {
      quiet([old.messageId]);
      await ch.messages.delete(old.messageId).catch(() => null);
    }
    const msg = await ch.send(noticePayload(guild, rule)).catch((e) => (log.warn('limpeza', 'aviso', e.message), null));
    if (msg) {
      panels[ch.id] = { messageId: msg.id, ruleId: rule.id };
      sent++;
    } else delete panels[ch.id];
  }
  setState(guild.id, PANELS, panels);
  if (!sent) throw new Error('Não consegui enviar o aviso. Veja se o bot pode falar nesses canais.');
  return sent;
}

/** Avisos publicados: atualiza com a configuração nova; some se a regra ou o aviso foi desligado. */
export async function refreshNotices(guild, onlyRule = null) {
  const panels = panelsOf(guild.id);
  const rules = activeRules(guild.id);
  let changed = false;
  for (const [chId, p] of Object.entries(panels)) {
    if (onlyRule && p.ruleId !== onlyRule) continue;
    const ch = guild.channels.cache.get(chId);
    const rule = findRule(guild.id, p.ruleId);
    const stillHere = ch && rule && rule.enabled && rule.notice.enabled && channelsOf(guild, rule, rules).some((c) => c.id === chId);
    const msg = ch ? await ch.messages.fetch(p.messageId).catch(() => null) : null;
    if (!msg || !stillHere) {
      if (msg) {
        quiet([msg.id]);
        await msg.delete().catch(() => null);
      }
      delete panels[chId];
      changed = true;
      continue;
    }
    await msg.edit({ components: noticePayload(guild, rule).components }).catch((e) => log.warn('limpeza', 'aviso', e.message));
  }
  if (changed) setState(guild.id, PANELS, panels);
}

// ───────────────────────── botões do aviso ─────────────────────────
const mineCool = new Map();

/** Botões "Limpar agora" e "Apagar minhas mensagens" (prefixo limpeza:). */
export const cleanButtons = {
  data: { name: 'limpeza' },
  category: 'moderacao',
  async component(interaction, action, args) {
    const guild = interaction.guild;
    const ch = interaction.channel;
    if (!guild || !ch) return;
    if (action === 'agora') {
      const rule = findRule(guild.id, args[0]);
      if (!rule || !activeRules(guild.id).some((r) => r.id === rule.id)) return interaction.reply(failure('Essa limpeza está desligada.'));
      const member = interaction.member;
      const can = member.permissionsIn(ch).has(PermissionFlagsBits.ManageMessages) || hasAnyRole(member, cfgOf(guild.id).managers);
      if (!can) return interaction.reply(failure('Só a staff pode limpar o canal.'));
      if (missingPerms(ch).length) return interaction.reply(failure(`O bot precisa de: ${missingPerms(ch).join(', ')}.`));
      await interaction.deferReply({ flags: 64 });
      const r = await cleanNow(guild, rule, { channels: [ch], by: interaction.user.id });
      return interaction.editReply(forEdit(success(`🧹 **${num(r.deleted)}** mensagens apagadas.${r.more ? '\n-# Ainda tem mais: o bot continua apagando sozinho.' : ''}`)));
    }
    if (action === 'minhas') {
      const key = `${guild.id}:${interaction.user.id}`;
      const wait = (mineCool.get(key) ?? 0) - Date.now();
      if (wait > 0) return interaction.reply(failure(`Espere ${Math.ceil(wait / 1000)} segundos para usar de novo.`));
      mineCool.set(key, Date.now() + 30 * SEC);
      if (missingPerms(ch).length) return interaction.reply(failure('O bot não tem permissão para apagar mensagens aqui.'));
      await interaction.deferReply({ flags: 64 });
      const limit = Date.now() - BULK_AGE;
      const mine = [];
      let before;
      for (let i = 0; i < 10; i++) {
        const batch = await ch.messages.fetch({ limit: 100, ...(before ? { before } : {}), cache: false }).catch(() => null);
        if (!batch?.size) break;
        for (const m of batch.values()) if (m.author?.id === interaction.user.id && !m.pinned && m.createdTimestamp > limit) mine.push(m);
        before = batch.lastKey();
        if (batch.size < 100 || batch.last().createdTimestamp < limit) break;
      }
      const n = await wipe(ch, mine);
      if (!n) return interaction.editReply(forEdit(info('Não achei mensagens suas para apagar aqui.')));
      return interaction.editReply(forEdit(success(`🗑️ **${num(n)}** mensagens suas foram apagadas.\n-# Mensagens fixadas e com mais de 14 dias ficam.`)));
    }
  },
};

// ───────────────────────── painel do site ─────────────────────────
/** Dados para a página: bots do servidor, números de cada regra, permissões que faltam e avisos publicados. */
export async function cleanInfo(guild) {
  const client = guild.client;
  const botIds = new Set(guild.roles.cache.filter((r) => r.tags?.botId).map((r) => r.tags.botId));
  for (const m of guild.members.cache.values()) if (m.user.bot) botIds.add(m.id);
  botIds.add(client.user.id);
  const bots = await Promise.all(
    [...botIds].slice(0, 60).map(async (id) => {
      const u = client.users.cache.get(id) ?? (await client.users.fetch(id).catch(() => null));
      return u ? { id, name: u.globalName ?? u.username, avatar: u.displayAvatarURL({ size: 64 }), self: id === client.user.id } : null;
    }),
  );
  const cfg = cfgOf(guild.id);
  const rules = cfg.rules.map(ruleOf);
  const perms = {};
  const channels = {};
  for (const rule of rules) {
    const list = channelsOf(guild, rule, rules.filter((r) => r.enabled));
    channels[rule.id] = list.map((c) => c.id);
    for (const ch of list) {
      const miss = missingPerms(ch);
      if (miss.length) perms[ch.id] = miss;
    }
  }
  const next = Object.fromEntries(rules.filter((r) => r.mode === 'schedule').map((r) => [r.id, nextRun(guild.id, r)]));
  return {
    bots: bots.filter(Boolean).sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name)),
    stats: getState(guild.id, 'clean:stats') ?? {},
    perms,
    channels,
    next,
    panels: panelsOf(guild.id),
  };
}
