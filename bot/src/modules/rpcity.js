// Cidade RP (recurso extra "cidade", liberado pelo dono do bot): o servidor FiveM conversa com o bot pelo
// recurso "baicon" (baixado no painel → Cidade RP). O recurso pergunta ao bot se cada pessoa pode entrar
// (deferrals do playerConnecting), manda um batimento a cada 15 s com quem está na cidade e recebe a fila de
// ações (expulsar, anunciar, grupos). Sem o recurso instalado, o status usa a lista pública do FiveM.
// Também: whitelist com perguntas (modais em páginas), banimentos, horas na cidade, avisos e logs do servidor.
import crypto from 'node:crypto';
import { getGuildConfig, updateGuildConfig, updateMember, getMember, allMembers, getState, setState, deleteState, listState } from '../db/database.js';
import {
  container, text, sep, section, thumb, row, button, v2, COLORS, Style, accentFor, isHex, hexToInt, modal, label, textInput, radioGroup, readModal,
} from '../lib/ui.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { emojiText, withGuild } from '../lib/emojis.js';
import { log } from '../lib/logger.js';
import { bar, num, ts, truncate, fillTemplate, hasAnyRole, canManageRole, clamp } from '../lib/util.js';
import { hasLevel } from '../lib/access.js';
import { layoutPanel } from '../lib/panelLayout.js';
import { hasFeature } from '../lib/features.js';
import { planAllows } from '../lib/plans.js';
import { fetchStatus, parseAddress } from './cidade.js';

const SEC = 1000;
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const BRT = -3 * HOUR; // horário de Brasília
export const BEAT_SECONDS = 15;
const OFFLINE_MS = 60_000; // sem batimento por 1 min = cidade fora do ar
const ACTION_TTL = 10 * MIN;
const GLOBAL = '0';
const GRAY = 0x6b7280;

let client = null;
export const cfgOf = (g) => getGuildConfig(g).cidade;
/** Recurso liberado pelo dono do bot, ligado no painel e dentro do plano. */
export const cityOn = (g) => !!g && hasFeature(g, 'cidade') && cfgOf(g).enabled !== false && planAllows(g, 'fivem');
const rid = (n = 10) => crypto.randomBytes(n).toString('base64url').replace(/[-_]/g, '').slice(0, n);
const strip = (s) => String(s ?? '').replace(/\^\d/g, '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
const clean = (s, n) => strip(s).slice(0, n);
export const fmtH = (sec) => `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}m`;

// ───────────────────────── visual (cards V2, botões e emojis editáveis no site) ─────────────────────────
const LOOK = DEFAULT_GUILD_CONFIG.cidade.look;
const STYLES = { primary: Style.Primary, secondary: Style.Secondary, success: Style.Success, danger: Style.Danger };
const lookOf = (g) => cfgOf(g).look ?? LOOK;
const glyph = (value, def) => (value === '' ? '' : emojiText(value ?? def, emojiText(def, '')));
export const cEmoji = (g, key) => glyph(lookOf(g).emojis?.[key], LOOK.emojis[key]);
const tag = (g, key, str) => [cEmoji(g, key), str].filter(Boolean).join(' ');
export function cButton(g, key, id, extra = {}) {
  const def = LOOK.buttons[key];
  const b = { ...def, ...(lookOf(g).buttons?.[key] ?? {}) };
  return button({ id, label: String(b.label ?? '').trim() || def.label, emoji: b.emoji === '' ? undefined : b.emoji || def.emoji, style: STYLES[b.style] ?? STYLES[def.style] ?? Style.Secondary, ...extra });
}
export const lookCard = (g, key) => ({ ...LOOK.cards[key], ...(lookOf(g).cards?.[key] ?? {}) });
/** "🔨 Banimento": emoji + título do card (o título aceita as variáveis da mensagem). */
export function cardHead(g, key, vars = {}, fallbackTitle = '') {
  const v = lookCard(g, key);
  const title = fillTemplate(String(v.title ?? '').trim() || fallbackTitle || LOOK.cards[key].title || '', vars);
  return [glyph(v.emoji, LOOK.cards[key].emoji), title].filter(Boolean).join(' ');
}
const cardColor = (g, key, fallback) => (isHex(lookCard(g, key).color) ? hexToInt(lookCard(g, key).color) : (fallback ?? accentFor(g)));
const cardExtra = (g, key, vars) => {
  const t = String(lookCard(g, key).text ?? '').trim();
  return t ? fillTemplate(t, vars) : '';
};

/** Mensagem simples num card: título do site, corpo do bot e o texto extra do site. */
export function msgCard(g, key, { vars = {}, body = '', fallbackTitle = '', color, footer, buttons, thumbnail, ephemeral = false, mentions = [] } = {}) {
  const parts = [`## ${cardHead(g, key, vars, fallbackTitle)}`, body, cardExtra(g, key, vars)].filter(Boolean).join('\n');
  const blocks = [thumbnail ? section(parts, thumb(thumbnail)) : text(parts)];
  if (footer) blocks.push(sep(), text(`-# ${footer}`));
  if (buttons?.length) blocks.push(row(...buttons));
  return v2([container(blocks, { accent: cardColor(g, key, color) })], { ephemeral, mentions });
}

export function cityName(guild) {
  const c = cfgOf(guild.id);
  return clean(c.name, 80) || clean(liveOf(guild.id).name, 80) || guild.name;
}
const baseVars = (guild, extra = {}) => ({ cidade: cityName(guild), servidor: guild.name, convite: cfgOf(guild.id).access.invite || 'o Discord da cidade', ...extra });

// ───────────────────────── quem é da equipe ─────────────────────────
export const isCityStaff = (member) => !!member && (hasLevel(member, 'admin') || hasAnyRole(member, cfgOf(member.guild.id).staffRoles));
export const canReview = (member) => isCityStaff(member) || hasAnyRole(member, cfgOf(member.guild.id).whitelist.reviewerRoles);

// ───────────────────────── chave do recurso ─────────────────────────
const TOKEN_KEY = 'city:token';
const hashOf = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
export const tokenInfo = (g) => {
  const t = getState(g, TOKEN_KEY);
  return t ? { at: t.at, preview: `${t.token.slice(0, 6)}…${t.token.slice(-4)}` } : null;
};
export const cityToken = (g) => getState(g, TOKEN_KEY)?.token ?? null;
/** Gera uma chave nova (a antiga para de funcionar na hora). */
export function rotateToken(g) {
  const old = getState(g, TOKEN_KEY);
  if (old?.hash) deleteState(GLOBAL, `citykey:${old.hash}`);
  const token = `bc_${crypto.randomBytes(24).toString('base64url')}`;
  const hash = hashOf(token);
  setState(g, TOKEN_KEY, { token, hash, at: Date.now() });
  setState(GLOBAL, `citykey:${hash}`, g);
  return token;
}
export const ensureToken = (g) => cityToken(g) ?? rotateToken(g);
/** Chave do recurso → id do servidor do Discord (ou null). */
export function guildOfToken(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 120) return null;
  const hash = hashOf(token);
  const g = getState(GLOBAL, `citykey:${hash}`);
  if (!g) return null;
  const saved = getState(g, TOKEN_KEY);
  if (!saved?.hash || saved.hash.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(saved.hash), Buffer.from(hash))) return null;
  return g;
}

// ───────────────────────── identificadores ─────────────────────────
const ID_KINDS = ['discord', 'license', 'license2', 'fivem', 'steam', 'xbl', 'live'];
/** ['license:abc', 'discord:123', 'ip:…'] → { discord, license, fivem… } (IP nunca é guardado). */
export function parseIds(list) {
  const out = {};
  for (const raw of Array.isArray(list) ? list.slice(0, 20) : []) {
    const m = /^([a-z0-9]+):([\w.-]{1,80})$/i.exec(String(raw));
    if (!m) continue;
    const k = m[1].toLowerCase();
    if (ID_KINDS.includes(k) && !out[k]) out[k] = m[2];
  }
  if (out.discord && !/^\d{15,22}$/.test(out.discord)) delete out.discord;
  if (!out.license && out.license2) out.license = out.license2;
  return out;
}
function cleanPlayer(p) {
  const src = Math.floor(Number(p?.src));
  if (!Number.isFinite(src) || src < 1 || src > 65535) return null;
  const ids = parseIds(p.ids);
  return { src, name: clean(p.name, 64) || `Jogador ${src}`, discord: ids.discord ?? null, license: ids.license ?? null, fivem: ids.fivem ?? null, ping: clamp(Math.floor(Number(p.ping) || 0), 0, 9999) };
}

// ───────────────────────── cidade ao vivo (memória + cópia no banco) ─────────────────────────
const live = new Map();
export function liveOf(g) {
  let l = live.get(g);
  if (!l) {
    const snap = getState(g, 'city:live');
    l = { players: new Map(), max: snap?.max ?? 0, name: snap?.name ?? '', version: snap?.version ?? '', startedAt: snap?.startedAt ?? 0, lastBeat: snap?.lastBeat ?? 0, restored: true };
    // o bot reiniciou com a cidade aberta: quem estava continua contando de onde parou
    if (snap && Date.now() - snap.lastBeat < 5 * MIN) for (const p of snap.players ?? []) l.players.set(p.src, { ...p, groups: p.groups ?? [], counted: Math.max(p.counted ?? p.joinedAt, snap.lastBeat) });
    live.set(g, l);
  }
  return l;
}
const persist = (g, l) =>
  setState(g, 'city:live', {
    max: l.max, name: l.name, version: l.version, startedAt: l.startedAt, lastBeat: l.lastBeat,
    players: [...l.players.values()].map(({ src, name, discord, license, fivem, ping, joinedAt, counted, groups }) => ({ src, name, discord, license, fivem, ping, joinedAt, counted, groups })),
  });
export const resourceOnline = (g) => Date.now() - liveOf(g).lastBeat < OFFLINE_MS;
/** O recurso está instalado (falou com o bot nas últimas 24 h)? */
export const hasResource = (g) => liveOf(g).lastBeat > 0 && Date.now() - liveOf(g).lastBeat < DAY;
export const onlinePlayers = (g) => (resourceOnline(g) ? [...liveOf(g).players.values()] : []);

// ───────────────────────── horas na cidade ─────────────────────────
/** Segunda-feira 00:00 (Brasília) da semana de `now`. */
export function weekStart(now = Date.now()) {
  const d = new Date(now + BRT);
  const back = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back) - BRT;
}
/** Soma o tempo de quem está na cidade até `until`. */
function credit(g, p, until = Date.now()) {
  const secs = Math.floor((until - (p.counted ?? until)) / SEC);
  p.counted = Math.max(p.counted ?? 0, until);
  if (!p.discord || secs <= 0 || !cfgOf(g).players.hours) return;
  updateMember(g, p.discord, (m) => {
    const c = m.city;
    const ws = weekStart(until);
    if (c.week.start !== ws) c.week = { start: ws, secs: 0 };
    c.secs += secs;
    c.week.secs += secs;
    c.lastSeen = until;
    c.name = p.name;
    if (p.license) c.license = p.license;
  });
}
export const weekSecs = (d, now = Date.now()) => (d.city?.week?.start === weekStart(now) ? d.city.week.secs : 0);

// ───────────────────────── fila de logs (junta várias numa mensagem, sem estourar o limite do Discord) ─────────────────────────
const logQueues = new Map(); // canal → { guildId, items, dropped }
function queueLog(guild, channelId, content, accent) {
  if (!channelId || !guild.channels.cache.has(channelId)) return;
  let q = logQueues.get(channelId);
  if (!q) logQueues.set(channelId, (q = { guildId: guild.id, items: [], dropped: 0 }));
  if (q.items.length >= 200) {
    q.items.shift();
    q.dropped++;
  }
  q.items.push({ content: truncate(content, 3800), accent });
}
export async function flushLogs() {
  for (const [channelId, q] of logQueues) {
    if (!q.items.length) {
      logQueues.delete(channelId);
      continue;
    }
    const ch = client?.guilds.cache.get(q.guildId)?.channels.cache.get(channelId);
    const batch = q.items.splice(0, 8);
    if (!ch?.isTextBased?.()) {
      logQueues.delete(channelId);
      continue;
    }
    const blocks = batch.map((it) => container([text(it.content)], { accent: it.accent ?? COLORS.brand }));
    if (q.dropped) {
      blocks.push(container([text(`-# ${q.dropped} registro(s) ficaram de fora: chegaram muitos de uma vez.`)], { accent: COLORS.warning }));
      q.dropped = 0;
    }
    await ch.send(v2(blocks)).catch((e) => log.warn(`[cidade] log não foi enviado em #${ch.name}: ${e.message}`));
  }
}
const cityLog = (guild, key, { vars = {}, body = '', fallbackTitle = '', color, channelId = null } = {}) =>
  queueLog(guild, channelId || cfgOf(guild.id).logChannelId, [`### ${cardHead(guild.id, key, vars, fallbackTitle)}`, body, cardExtra(guild.id, key, vars)].filter(Boolean).join('\n'), cardColor(guild.id, key, color));
const who = (p) => `**${p.name}**${p.discord ? ` · <@${p.discord}>` : ' · sem Discord'}`;

// ───────────────────────── fila de ações para o servidor ─────────────────────────
const queues = new Map();
const queueOf = (g) => {
  if (!queues.has(g)) queues.set(g, getState(g, 'city:queue') ?? []);
  return queues.get(g);
};
export function queueAction(g, action) {
  const q = queueOf(g).filter((a) => Date.now() - a.at < ACTION_TTL);
  q.push({ id: rid(12), at: Date.now(), ...action });
  queues.set(g, q.slice(-300));
  setState(g, 'city:queue', queues.get(g));
}
function takeActions(g, done = []) {
  const ack = new Set((Array.isArray(done) ? done : []).map(String));
  const before = queueOf(g);
  const q = before.filter((a) => !ack.has(a.id) && Date.now() - a.at < ACTION_TTL);
  if (q.length !== before.length) {
    queues.set(g, q);
    setState(g, 'city:queue', q);
  }
  // sem campos vazios: o json do FiveM não tem null
  return q.map(({ at, ...a }) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== null && v !== undefined)));
}
export const pendingActions = (g) => queueOf(g).filter((a) => Date.now() - a.at < ACTION_TTL).length;

// ───────────────────────── grupos do jogo (cargo do Discord → ACE) ─────────────────────────
/** "admin" → "group.admin" · inválido → null (o nome vai num comando do servidor: só letras, números, _ . -) */
export function normGroup(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  if (!s.startsWith('group.')) s = `group.${s}`;
  return /^group\.[A-Za-z0-9_.-]{1,40}$/.test(s) ? s : null;
}
export function groupsOf(member) {
  const out = new Set();
  for (const x of cfgOf(member.guild.id).access.groups) {
    const gname = normGroup(x.group);
    if (x.roleId && gname && member.roles.cache.has(x.roleId)) out.add(gname);
  }
  return [...out];
}
const pendingGroups = new Map(); // `${g}:${discord}` → grupos dados na entrada (aplicados no playerJoining)

// ───────────────────────── banimentos ─────────────────────────
export const bansOf = (g) => (getState(g, 'city:bans') ?? []).filter((b) => !b.until || b.until > Date.now());
const saveBans = (g, list) => setState(g, 'city:bans', list.filter((b) => !b.until || b.until > Date.now()).slice(-3000));
export function findBan(g, ids) {
  return bansOf(g).find((b) => (b.discord && b.discord === ids.discord) || (b.license && b.license === ids.license) || (b.fivem && b.fivem === ids.fivem)) ?? null;
}
/** 25/12/2026 às 18:30 (Brasília): vai no texto do FiveM, que não entende o <t:…> do Discord. */
export function fmtDate(ms) {
  const d = new Date(ms + BRT);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} às ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
const banUntil = (b) => (b.until ? fmtDate(b.until) : 'para sempre');

/** Bane pelo Discord e/ou licença do FiveM. Quem estiver na cidade é expulso. */
export async function addBan(guild, { discord = null, license = null, name = '', reason = '', days = 0, by = null }) {
  const g = guild.id;
  if (discord && !/^\d{15,22}$/.test(discord)) return { error: 'ID do Discord inválido.' };
  if (license && !/^[\w]{8,80}$/.test(license)) return { error: 'Licença inválida (use a parte depois de license:).' };
  // pega a licença do último personagem visto (e o Discord de quem está online com essa licença)
  if (discord && !license) license = getMember(g, discord).city.license || null;
  const on = onlinePlayers(g).find((p) => (discord && p.discord === discord) || (license && p.license === license));
  if (on) {
    discord ??= on.discord;
    license ??= on.license;
    name ||= on.name;
  }
  if (!discord && !license) return { error: 'Diga quem banir: a pessoa do Discord, o ID na cidade ou a licença.' };
  const ban = { id: rid(8), discord, license, fivem: on?.fivem ?? null, name: clean(name, 64), reason: clean(reason, 300) || 'Sem motivo informado', by, at: Date.now(), until: days > 0 ? Date.now() + Math.min(days, 3650) * DAY : 0 };
  saveBans(g, [...bansOf(g).filter((b) => !((discord && b.discord === discord) || (license && b.license === license))), ban]);
  const vars = baseVars(guild, { motivo: ban.reason, ate: banUntil(ban) });
  for (const p of onlinePlayers(g).filter((x) => (discord && x.discord === discord) || (license && x.license === license)))
    queueAction(g, { type: 'kick', src: p.src, discord: p.discord, license: p.license, reason: fillTemplate(cfgOf(g).access.bannedText, vars) });
  cityLog(guild, 'ban', {
    color: COLORS.danger,
    body: `${discord ? `<@${discord}>` : ''}${ban.name ? ` **${ban.name}**` : ''}${license ? `\n-# license:${license}` : ''}\n**Motivo:** ${ban.reason}\n**Até:** ${banUntil(ban)}${by ? `\n-# Por <@${by}>` : ''}`,
  });
  return { ban, kicked: !!on };
}
export function removeBan(guild, key, by = null) {
  const g = guild.id;
  const list = bansOf(g);
  const ban = list.find((b) => b.id === key || b.discord === key || b.license === key);
  if (!ban) return { error: 'Não achei esse banimento.' };
  saveBans(g, list.filter((b) => b !== ban));
  cityLog(guild, 'ban', { fallbackTitle: 'Banimento', color: COLORS.success, body: `**Desbanido:** ${ban.discord ? `<@${ban.discord}>` : ''} ${ban.name ?? ''}${ban.license ? `\n-# license:${ban.license}` : ''}${by ? `\n-# Por <@${by}>` : ''}` });
  return { ban };
}

/** Expulsa da cidade (pelo ID no servidor, pelo Discord ou pela licença). */
export function kickPlayer(guild, { src = null, discord = null, license = null, reason = '', by = null }) {
  const g = guild.id;
  if (!resourceOnline(g)) return { error: 'A cidade não está conectada ao bot agora (recurso baicon desligado ou servidor fora do ar).' };
  const list = onlinePlayers(g).filter((p) => (src && p.src === src) || (discord && p.discord === discord) || (license && p.license === license));
  if (!list.length) return { error: 'Essa pessoa não está na cidade agora.' };
  const why = clean(reason, 300) || 'Você foi expulso da cidade.';
  for (const p of list) queueAction(g, { type: 'kick', src: p.src, discord: p.discord, license: p.license, reason: why });
  cityLog(guild, 'ban', { fallbackTitle: 'Expulsão', vars: {}, color: COLORS.warning, body: `**Expulso:** ${list.map(who).join(', ')}\n**Motivo:** ${why}${by ? `\n-# Por <@${by}>` : ''}` });
  return { players: list };
}

/** Aviso dentro do jogo (chat + notificação) e, se quiser, num canal do Discord. */
export async function announce(guild, { title = '', message, channelId = null, game = true, by = null }) {
  const g = guild.id;
  const msg = String(message ?? '').trim().slice(0, 1500);
  if (!msg) return { error: 'Escreva o aviso.' };
  const t = clean(title, 80) || clean(lookCard(g, 'announce').title, 80) || 'Aviso da cidade';
  let inGame = false;
  if (game && resourceOnline(g)) {
    queueAction(g, { type: 'announce', title: t, text: msg });
    inGame = true;
  }
  let posted = false;
  const ch = channelId ? guild.channels.cache.get(channelId) : null;
  if (ch?.isTextBased?.()) posted = !!(await ch.send(msgCard(g, 'announce', { vars: baseVars(guild), fallbackTitle: t, body: msg, footer: by ? `Por ${guild.members.cache.get(by)?.displayName ?? 'equipe'}` : null })).catch(() => null));
  if (!inGame && !posted) return { error: game ? 'A cidade não está conectada agora, e não tinha canal do Discord para mandar.' : 'Escolha um canal.' };
  return { inGame, posted };
}

// ───────────────────────── quem pode entrar ─────────────────────────
const wlKey = (uid) => `city:wl:${uid}`;
export const wlOf = (g, uid) => getState(g, wlKey(uid));
export const hasWhitelist = (member) => wlOf(member.guild.id, member.id)?.status === 'approved' || hasAnyRole(member, cfgOf(member.guild.id).whitelist.giveRoles);

/** Ainda tem acesso (sem contar banimento e manutenção)? */
export function canEnter(member) {
  const a = cfgOf(member.guild.id).access;
  if (a.mode === 'open' || a.mode === 'member' || isCityStaff(member)) return true;
  if (a.mode === 'whitelist') return hasWhitelist(member);
  if (a.mode === 'roles') return hasAnyRole(member, a.roles);
  return true;
}

const DENY_LABEL = {
  ban: 'Banido', nodiscord: 'Sem o Discord aberto', notmember: 'Não está no Discord', maintenance: 'Manutenção',
  whitelist: 'Sem whitelist', roles: 'Sem o cargo de entrada', full: 'Cidade cheia (vaga reservada)',
};
const deniedSeen = new Map();
function logDenied(guild, { name, ids, why }) {
  const k = `${guild.id}:${ids.discord ?? ids.license ?? name}`;
  if (Date.now() - (deniedSeen.get(k) ?? 0) < MIN) return;
  deniedSeen.set(k, Date.now());
  if (deniedSeen.size > 5000) deniedSeen.clear();
  const c = cfgOf(guild.id);
  bump(guild.id, 'denied');
  cityLog(guild, 'denied', {
    channelId: c.players.deniedChannelId,
    color: COLORS.warning,
    body: `**${name}**${ids.discord ? ` · <@${ids.discord}>` : ' · sem Discord'}\n**Motivo:** ${DENY_LABEL[why] ?? why}`,
  });
}

/** Números do dia (painel do site). */
function bump(g, key) {
  const day = new Date(Date.now() + BRT).toISOString().slice(0, 10);
  const s = getState(g, 'city:today');
  const next = s?.day === day ? s : { day, joins: 0, denied: 0, peak: 0 };
  if (key === 'peak') next.peak = Math.max(next.peak, liveOf(g).players.size);
  else next[key] = (next[key] ?? 0) + 1;
  setState(g, 'city:today', next);
}

/**
 * Alguém está entrando na cidade (playerConnecting). Responde { allow, reason, groups }.
 * Ordem: banimento → Discord aberto → está no Discord → manutenção → modo de entrada → vagas reservadas.
 */
export async function checkConnect(guild, body = {}) {
  const g = guild.id;
  const a = cfgOf(g).access;
  const ids = parseIds(body.ids);
  const name = clean(body.name, 64) || 'Jogador';
  const ban = findBan(g, ids);
  const deny = (why, template, extra = {}) => {
    logDenied(guild, { name, ids, why });
    return { allow: false, why, reason: truncate(fillTemplate(template, baseVars(guild, extra)), 900) };
  };
  if (ban) return deny('ban', a.bannedText, { motivo: ban.reason, ate: banUntil(ban) });
  if (!ids.discord) {
    if (a.requireDiscord || a.mode !== 'open') return deny('nodiscord', a.noDiscordText);
    return { allow: true, groups: [] };
  }
  const member = await guild.members.fetch(ids.discord).catch(() => null);
  if (!member && a.mode !== 'open') return deny('notmember', a.notMemberText);
  const staff = !!member && isCityStaff(member);
  if (a.maintenance && !(staff && a.staffBypass)) return deny('maintenance', a.maintenanceText);
  if (member && !staff) {
    if (a.mode === 'whitelist' && !hasWhitelist(member)) {
      const rec = wlOf(g, member.id);
      const note = rec?.status === 'pending' ? '\n\nSua whitelist já foi enviada e está em análise.' : '';
      return deny('whitelist', a.deniedText + note);
    }
    if (a.mode === 'roles' && !hasAnyRole(member, a.roles)) return deny('roles', a.deniedText);
  }
  const max = Math.floor(Number(body.max)) || liveOf(g).max || 0;
  const players = Math.floor(Number(body.players)) || liveOf(g).players.size;
  const reserved = clamp(Math.floor(a.reservedSlots) || 0, 0, 1024);
  if (reserved > 0 && max > 0 && players >= max - reserved) {
    const vip = !!member && ((staff && a.staffBypass) || hasAnyRole(member, a.reservedRoles));
    if (!vip) return deny('full', `A cidade está cheia. As últimas ${reserved} vagas são reservadas.`);
  }
  const groups = member ? groupsOf(member) : [];
  pendingGroups.set(`${g}:${ids.discord}`, groups);
  return { allow: true, groups, discord: ids.discord, staff };
}

// ───────────────────────── entrou / saiu ─────────────────────────
async function setOnlineRole(guild, discord, on) {
  const roleId = cfgOf(guild.id).players.onlineRoleId;
  if (!roleId || !discord) return;
  const role = guild.roles.cache.get(roleId);
  if (!role || !guild.members.me || guild.members.me.roles.highest.comparePositionTo(role) <= 0) return;
  const member = guild.members.cache.get(discord) ?? (await guild.members.fetch(discord).catch(() => null));
  if (!member) return;
  if (on && !member.roles.cache.has(roleId)) await member.roles.add(roleId, 'Entrou na cidade').catch(() => null);
  if (!on && member.roles.cache.has(roleId)) await member.roles.remove(roleId, 'Saiu da cidade').catch(() => null);
}

function onJoin(guild, l, p, { quiet = false } = {}) {
  const g = guild.id;
  const now = Date.now();
  const groups = p.discord ? (pendingGroups.get(`${g}:${p.discord}`) ?? []) : [];
  if (p.discord) pendingGroups.delete(`${g}:${p.discord}`);
  l.players.set(p.src, { ...p, joinedAt: now, counted: now, groups });
  if (p.discord)
    updateMember(g, p.discord, (m) => {
      m.city.sessions += 1;
      m.city.firstSeen ||= now;
      m.city.lastSeen = now;
      m.city.name = p.name;
      if (p.license) m.city.license = p.license;
    });
  setOnlineRole(guild, p.discord, true).catch(() => null);
  if (quiet) return;
  bump(g, 'joins');
  bump(g, 'peak');
  cityLog(guild, 'join', { channelId: cfgOf(g).players.joinLeaveChannelId, color: COLORS.success, body: `${who(p)} · ID **${p.src}**` });
}

function onLeave(guild, l, src, { quiet = false, at = Date.now(), reason = '' } = {}) {
  const g = guild.id;
  const p = l.players.get(src);
  if (!p) return;
  credit(g, p, at);
  l.players.delete(src);
  if (p.discord && ![...l.players.values()].some((x) => x.discord === p.discord)) setOnlineRole(guild, p.discord, false).catch(() => null);
  if (quiet) return;
  const why = clean(reason, 120);
  cityLog(guild, 'leave', { channelId: cfgOf(g).players.joinLeaveChannelId, color: GRAY, body: `${who(p)} · ID **${p.src}** · ficou ${fmtH(Math.floor((at - p.joinedAt) / SEC))}${why ? `\n-# ${why}` : ''}` });
}

/** Lista que veio do servidor → entra quem é novo, sai quem sumiu (sem log quando `quiet`). */
function reconcile(guild, l, list, { quiet = false, leaveAt = Date.now() } = {}) {
  const fresh = new Map();
  for (const raw of Array.isArray(list) ? list.slice(0, 2048) : []) {
    const p = cleanPlayer(raw);
    if (p) fresh.set(p.src, p);
  }
  for (const src of [...l.players.keys()]) if (!fresh.has(src)) onLeave(guild, l, src, { quiet, at: leaveAt });
  for (const [src, p] of fresh) {
    const cur = l.players.get(src);
    if (cur && (!cur.license || !p.license || cur.license === p.license)) {
      Object.assign(cur, { name: p.name, ping: p.ping, discord: cur.discord ?? p.discord, license: cur.license ?? p.license });
      continue;
    }
    if (cur) onLeave(guild, l, src, { quiet: true });
    onJoin(guild, l, p, { quiet });
  }
}

const settingsFor = (guild) => ({ whenOffline: cfgOf(guild.id).access.whenOffline === 'deny' ? 'deny' : 'allow', beat: BEAT_SECONDS, name: cityName(guild) });

function readServerInfo(l, body) {
  const max = Math.floor(Number(body.max));
  if (max > 0 && max <= 2048) l.max = max;
  if (body.name) l.name = clean(body.name, 100);
  if (body.version) l.version = clean(body.version, 20);
}

/** O recurso ligou (servidor iniciou ou o recurso foi reiniciado). */
export function handleHello(guild, body = {}) {
  const g = guild.id;
  const l = liveOf(g);
  const uptime = Number(body.uptime) || 0;
  // servidor acabou de ligar: quem estava conta até o último batimento e sai sem log
  if (uptime > 0 && uptime < 5 * MIN) for (const src of [...l.players.keys()]) onLeave(guild, l, src, { quiet: true, at: l.lastBeat || Date.now() });
  readServerInfo(l, body);
  l.startedAt = uptime > 0 ? Date.now() - uptime : Date.now();
  reconcile(guild, l, body.players, { quiet: true, leaveAt: l.lastBeat || Date.now() });
  l.lastBeat = Date.now();
  l.restored = false;
  persist(g, l);
  markDirty(g);
  setState(g, 'city:hello', { at: Date.now(), version: l.version });
  return { ok: true, guild: guild.name, city: cityName(guild), settings: settingsFor(guild) };
}

/** Batimento a cada 15 s: quem está na cidade + ações feitas → devolve as ações novas. */
export function handleBeat(guild, body = {}) {
  const g = guild.id;
  const l = liveOf(g);
  const first = l.restored || Date.now() - l.lastBeat > OFFLINE_MS; // primeiro batimento depois de o bot (ou a cidade) voltar: sem log
  const before = `${l.players.size}`;
  reconcile(guild, l, body.players, { quiet: first, leaveAt: first ? l.lastBeat || Date.now() : Date.now() });
  readServerInfo(l, body);
  l.lastBeat = Date.now();
  l.restored = false;
  persist(g, l);
  if (`${l.players.size}` !== before || first) markDirty(g);
  bump(g, 'peak');
  return { ok: true, actions: takeActions(g, body.done), settings: settingsFor(guild) };
}

/** Eventos soltos do recurso: entrou, saiu e logs do servidor. */
export function handleEvent(guild, body = {}) {
  const g = guild.id;
  const l = liveOf(g);
  const type = String(body.type ?? '');
  if (type === 'join') {
    const p = cleanPlayer(body);
    if (!p) return { error: 'Jogador inválido.' };
    const cur = l.players.get(p.src);
    if (!cur || (cur.license && p.license && cur.license !== p.license)) {
      if (cur) onLeave(guild, l, p.src, { quiet: true });
      onJoin(guild, l, p);
      persist(g, l);
      markDirty(g);
    }
    return { ok: true };
  }
  if (type === 'leave') {
    const src = Math.floor(Number(body.src));
    if (l.players.has(src)) {
      onLeave(guild, l, src, { reason: body.reason });
      persist(g, l);
      markDirty(g);
    }
    return { ok: true };
  }
  if (type === 'log' || type === 'logs') {
    const items = type === 'logs' ? (Array.isArray(body.items) ? body.items.slice(0, 50) : []) : [body];
    for (const it of items) serverLog(guild, it);
    return { ok: true };
  }
  return { error: 'Evento desconhecido.' };
}

/** exports.baicon:Log('mortes', 'texto', { campo = 'valor' }) → canal escolhido para esse tipo. */
function serverLog(guild, it) {
  const sl = cfgOf(guild.id).serverLogs;
  const key = clean(it?.key, 40).toLowerCase() || 'geral';
  const type = sl.types.find((t) => String(t.key).toLowerCase() === key);
  const channelId = type?.channelId || sl.channelId;
  if (!channelId) return;
  const fields = it?.fields && typeof it.fields === 'object' && !Array.isArray(it.fields) ? Object.entries(it.fields).slice(0, 15) : [];
  const head = `### ${[emojiText(type?.emoji ?? '', ''), clean(type?.name, 60) || key].filter(Boolean).join(' ')}`;
  const lines = fields.map(([k, v]) => `**${clean(k, 40)}:** ${clean(typeof v === 'object' ? JSON.stringify(v) : v, 300)}`);
  const body = String(it?.text ?? '').replace(/\^\d/g, '').trim().slice(0, 1500);
  queueLog(guild, channelId, [head, body, ...lines, `-# ${ts(Date.now(), 'T')}`].filter(Boolean).join('\n'), isHex(type?.color) ? hexToInt(type.color) : accentFor(guild.id));
}

// ───────────────────────── cargos mudaram no Discord ─────────────────────────
/** Cargos mudaram: atualiza os grupos no jogo e expulsa quem perdeu o acesso. */
export function onMemberUpdate(member) {
  const g = member.guild.id;
  if (!cityOn(g)) return;
  const mine = onlinePlayers(g).filter((p) => p.discord === member.id);
  if (!mine.length) return;
  const c = cfgOf(g);
  if (c.access.kickOnLose && !canEnter(member)) {
    for (const p of mine) queueAction(g, { type: 'kick', src: p.src, discord: p.discord, license: p.license, reason: fillTemplate(c.access.deniedText, baseVars(member.guild)) });
    cityLog(member.guild, 'ban', { fallbackTitle: 'Expulsão', color: COLORS.warning, body: `<@${member.id}> perdeu o acesso à cidade e foi expulso.` });
    return;
  }
  const next = groupsOf(member);
  for (const p of mine) {
    const add = next.filter((x) => !p.groups?.includes(x));
    const remove = (p.groups ?? []).filter((x) => !next.includes(x));
    if (!add.length && !remove.length) continue;
    p.groups = next;
    queueAction(g, { type: 'groups', src: p.src, discord: p.discord, license: p.license, add, remove });
  }
  persist(g, liveOf(g));
}
/** Saiu do Discord com a pessoa na cidade. */
export function onMemberLeave(member) {
  const g = member.guild.id;
  if (!cityOn(g)) return;
  const c = cfgOf(g);
  if (!c.access.kickOnLose || c.access.mode === 'open') return;
  for (const p of onlinePlayers(g).filter((x) => x.discord === member.id))
    queueAction(g, { type: 'kick', src: p.src, discord: p.discord, license: p.license, reason: fillTemplate(c.access.notMemberText, baseVars(member.guild)) });
}

// ───────────────────────── status (painel, avisos, canal de voz, reinícios) ─────────────────────────
/** Estado da cidade agora: pelo recurso, senão pela lista pública do FiveM. */
export function currentStatus(g) {
  const c = cfgOf(g);
  const l = liveOf(g);
  if (hasResource(g)) {
    const on = resourceOnline(g);
    const list = on ? [...l.players.values()].sort((a, b) => a.src - b.src) : [];
    return { source: 'resource', online: on, maintenance: on && c.access.maintenance, players: list.length, max: l.max, name: l.name, list, at: l.lastBeat, version: l.version, startedAt: l.startedAt };
  }
  const pub = getState(g, 'city:pub');
  if (pub && parseAddress(c.address)) {
    const on = pub.shown ?? pub.online;
    return { source: 'public', online: on, maintenance: on && c.access.maintenance, players: on ? pub.players : 0, max: pub.max, name: pub.name, list: on ? (pub.list ?? []).map((n) => ({ name: n })) : [], at: pub.at, connect: pub.connect, direct: pub.direct, error: pub.error };
  }
  return { source: 'none', online: false, maintenance: false, players: 0, max: 0, name: '', list: [], at: 0 };
}
const shownOf = (st) => (st.source === 'none' ? null : st.online ? (st.maintenance ? 'maintenance' : 'online') : 'offline');

/** Próximos reinícios ('HH:MM' de Brasília) → timestamp do próximo. */
export function nextRestart(g, now = Date.now()) {
  let best = null;
  for (const t of cfgOf(g).status.restarts) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t).trim());
    if (!m || +m[1] > 23 || +m[2] > 59) continue;
    const d = new Date(now + BRT);
    let at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +m[1], +m[2]) - BRT;
    if (at <= now) at += DAY;
    if (!best || at < best) best = at;
  }
  return best;
}
const connectUrl = (g, st) => {
  const c = cfgOf(g);
  if (/^https?:\/\//i.test(c.connectUrl)) return c.connectUrl;
  const a = parseAddress(c.address);
  return a?.kind === 'cfx' ? `https://cfx.re/join/${a.code}` : (st?.connect ?? null);
};

export function statusPayload(guild) {
  const g = guild.id;
  const c = cfgOf(g);
  const st = currentStatus(g);
  const v = lookCard(g, 'status');
  const vars = baseVars(guild, { online: st.players, max: st.max || '?' });
  const title = `## ${cardHead(g, 'status', vars, cityName(guild))}`;
  const lines = [];
  if (st.source === 'none') lines.push('-# Instale o recurso baicon no servidor (painel → Cidade RP → Conexão) ou coloque o endereço da cidade.');
  else if (!st.online) lines.push(`${tag(g, 'offline', '**Offline**')}${st.error && st.source === 'public' ? `\n-# ${st.error}` : ''}`);
  else {
    lines.push(`${st.maintenance ? tag(g, 'maintenance', '**Em manutenção**') : tag(g, 'online', '**Online**')} — **${num(st.players)}**${st.max ? `/${num(st.max)}` : ''} na cidade`);
    if (st.max) lines.push(bar(st.players, st.max, 14));
  }
  const nr = nextRestart(g);
  if (nr) lines.push(`🔄 Próximo reinício ${ts(nr, 't')} (${ts(nr, 'R')})`);
  const extra = cardExtra(g, 'status', vars);
  const head = [text(`${title}\n${lines.join('\n')}`), extra ? text(extra) : null];
  const body = [];
  if (c.status.showPlayers && st.online && st.list.length) {
    const names = st.list.slice(0, 80).map((p) => (p.src ? `\`${p.src}\` ${p.name}` : p.name));
    body.push(text(`${tag(g, 'players', '**Na cidade agora**')}\n${truncate(names.join(' · '), 1800)}${st.list.length > 80 ? `\n-# … e mais ${st.list.length - 80}` : ''}`));
  }
  const url = connectUrl(g, st);
  if (!url && st.direct) body.push(text(`-# Para entrar: aperte F8 no FiveM e digite \`connect ${st.direct}\``));
  const accent = st.online ? (st.maintenance ? COLORS.warning : COLORS.success) : st.source === 'none' ? accentFor(g) : COLORS.danger;
  return v2([
    layoutPanel(v.layout, {
      head,
      body,
      image: v.image,
      actions: [row(url ? cButton(g, 'connect', null, { url }) : null, cButton(g, 'refresh', 'cidade:refresh'), cButton(g, 'players', 'cidade:players'))],
      note: `-# Atualizado ${ts(st.at || Date.now(), 'R')}`,
      accent: cardColor(g, 'status', accent),
      defaults: LOOK.cards.status.layout,
    }),
  ]);
}

/** Lista de quem está na cidade (só quem clicou vê). */
export function playersPayload(guild) {
  const g = guild.id;
  const st = currentStatus(g);
  if (!st.online) return msgCard(g, 'status', { vars: baseVars(guild), fallbackTitle: cityName(guild), body: tag(g, 'offline', 'A cidade está offline agora.'), ephemeral: true });
  const now = Date.now();
  const lines = st.list.slice(0, 60).map((p) => (p.src ? `\`${String(p.src).padStart(3, ' ')}\` **${p.name}**${p.discord ? ` · <@${p.discord}>` : ''}${p.joinedAt ? ` · ${fmtH(Math.floor((now - p.joinedAt) / SEC))}` : ''}${p.ping ? ` · ${p.ping}ms` : ''}` : `• ${p.name}`));
  const body = `${tag(g, 'players', `**${num(st.players)}**${st.max ? `/${num(st.max)}` : ''} na cidade`)}\n${lines.join('\n') || '-# Ninguém agora.'}${st.list.length > 60 ? `\n-# … e mais ${st.list.length - 60}` : ''}`;
  return msgCard(g, 'status', { vars: baseVars(guild), fallbackTitle: cityName(guild), body, ephemeral: true, color: COLORS.success });
}

const panels = (g) => getState(g, 'city:panels') ?? {};
export const cityPanels = panels;
const dirty = new Set();
const lastEdit = new Map();
export const markDirty = (g) => dirty.add(g);

async function editPanel(guild, kind) {
  const p = panels(guild.id)[kind];
  if (!p) return;
  const ch = guild.channels.cache.get(p.channelId);
  const msg = ch ? await ch.messages.fetch(p.messageId).catch(() => null) : null;
  if (!msg) {
    const next = { ...panels(guild.id) };
    delete next[kind];
    return setState(guild.id, 'city:panels', next);
  }
  const payload = kind === 'status' ? statusPayload(guild) : whitelistPanel(guild);
  await msg.edit({ components: payload.components }).catch((e) => log.warn('[cidade] painel', e.message));
}
/** Atualiza os painéis já publicados (depois de salvar o visual no site). */
export async function refreshPanels(guild) {
  await editPanel(guild, 'status');
  await editPanel(guild, 'whitelist');
}

/** Publica (ou republica) o painel de status ou de whitelist no canal escolhido. */
export async function postPanel(guild, kind, channel) {
  const old = panels(guild.id)[kind];
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  if (kind === 'status' && !hasResource(guild.id)) await refreshPublic(guild, { force: true }).catch(() => null);
  const msg = await channel.send(kind === 'status' ? statusPayload(guild) : whitelistPanel(guild));
  setState(guild.id, 'city:panels', { ...panels(guild.id), [kind]: { channelId: channel.id, messageId: msg.id, at: Date.now() } });
  return msg;
}

/** Sem o recurso: consulta a lista pública do FiveM de tempos em tempos (cai só depois de 2 falhas). */
export async function refreshPublic(guild, { force = false } = {}) {
  const g = guild.id;
  const c = cfgOf(g);
  if (!parseAddress(c.address)) return null;
  const prev = getState(g, 'city:pub');
  const every = Math.max(1, c.status.intervalMinutes) * MIN;
  if (prev?.at && Date.now() - prev.at < (force ? 15 * SEC : every - 5 * SEC)) return prev;
  const st = await fetchStatus(c.address);
  const fails = st.online ? 0 : (prev?.fails ?? 0) + 1;
  const shown = st.online ? true : fails >= 2 ? false : (prev?.shown ?? false);
  const next = { ...st, list: st.list.slice(0, 200), fails, shown };
  setState(g, 'city:pub', next);
  markDirty(g);
  return next;
}

async function notifyChange(guild, value, st) {
  const c = cfgOf(guild.id);
  const ch = guild.channels.cache.get(c.status.notifyChannelId);
  if (!ch?.isTextBased?.()) return;
  const ping = c.status.pingRoleId && guild.roles.cache.has(c.status.pingRoleId) ? c.status.pingRoleId : null;
  const vars = baseVars(guild, { online: st.players, max: st.max || '?' });
  const key = value === 'online' ? 'online' : value === 'maintenance' ? 'maintenance' : 'offline';
  const body = key === 'online' ? tag(guild.id, 'players', `**${num(st.players)}** na cidade agora.`) : key === 'maintenance' ? fillTemplate(c.access.maintenanceText, vars) : '';
  const payload = msgCard(guild.id, key, { vars, body: `${body}${ping ? `\n<@&${ping}>` : ''}`, color: key === 'online' ? COLORS.success : key === 'maintenance' ? COLORS.warning : COLORS.danger, buttons: key === 'online' && connectUrl(guild.id, st) ? [cButton(guild.id, 'connect', null, { url: connectUrl(guild.id, st) })] : [] });
  payload.allowedMentions = { users: [], roles: ping ? [ping] : [], parse: [] };
  await ch.send(payload).catch(() => null);
}

const voiceDone = new Map(); // canal → { name, at }
async function updateVoice(guild, st) {
  const c = cfgOf(guild.id).status;
  if (!c.voiceChannelId) return;
  const ch = guild.channels.cache.get(c.voiceChannelId);
  if (!ch || typeof ch.setName !== 'function') return;
  const vars = baseVars(guild, { online: st.players, max: st.max || '?' });
  const name = truncate(fillTemplate(st.online ? c.voiceName : c.voiceOffline, vars), 100).trim();
  if (!name || ch.name === name) return;
  const last = voiceDone.get(ch.id);
  if (last && Date.now() - last.at < 10 * MIN) return; // o Discord deixa mudar o nome 2x a cada 10 min
  voiceDone.set(ch.id, { name, at: Date.now() });
  await ch.setName(name, 'Contador da cidade').catch((e) => log.warn('[cidade] contador', e.message));
}

async function restartWarnings(guild) {
  const g = guild.id;
  const c = cfgOf(g).status;
  const warn = clamp(Math.floor(c.restartWarn) || 0, 0, 120);
  if (!warn) return;
  const nr = nextRestart(g);
  if (!nr) return;
  const left = nr - Date.now();
  if (left > warn * MIN || left < (warn - 1) * MIN - 30 * SEC) return;
  const key = `${nr}`;
  if (getState(g, 'city:rstLast') === key) return;
  setState(g, 'city:rstLast', key);
  const vars = baseVars(guild, { quando: ts(nr, 'R'), hora: ts(nr, 't'), minutos: warn });
  if (c.restartGame && resourceOnline(g)) queueAction(g, { type: 'announce', title: clean(lookCard(g, 'restart').title, 80) || 'Reinício', text: `A cidade reinicia em ${warn} minuto(s).` });
  const ch = guild.channels.cache.get(c.restartChannelId || c.notifyChannelId);
  if (!ch?.isTextBased?.()) return;
  const ping = c.restartPing && c.pingRoleId && guild.roles.cache.has(c.pingRoleId) ? c.pingRoleId : null;
  const payload = msgCard(g, 'restart', { vars, body: ping ? `<@&${ping}>` : '', color: COLORS.warning });
  payload.allowedMentions = { users: [], roles: ping ? [ping] : [], parse: [] };
  await ch.send(payload).catch(() => null);
}

/** Uma volta do relógio (a cada 20 s) para um servidor. */
export async function tickGuild(guild) {
  const g = guild.id;
  const l = liveOf(g);
  // a cidade parou de mandar batimento: quem estava conta até o último e sai sem log
  if (l.players.size && !resourceOnline(g)) {
    for (const src of [...l.players.keys()]) onLeave(guild, l, src, { quiet: true, at: l.lastBeat });
    persist(g, l);
    markDirty(g);
  }
  if (!hasResource(g) && parseAddress(cfgOf(g).address)) await refreshPublic(guild);
  const st = currentStatus(g);
  const value = shownOf(st);
  const prev = getState(g, 'city:shown');
  if (value && prev?.value !== value) {
    setState(g, 'city:shown', { value, since: Date.now() });
    markDirty(g);
    if (prev?.value) await notifyChange(guild, value, st);
  }
  if (dirty.has(g) && Date.now() - (lastEdit.get(g) ?? 0) >= 30 * SEC) {
    dirty.delete(g);
    lastEdit.set(g, Date.now());
    await editPanel(guild, 'status');
  }
  if (value) await updateVoice(guild, st);
  await restartWarnings(guild);
}

/** Salva as horas de quem está na cidade (a cada 5 min, para não perder se o bot cair). */
function flushHours() {
  for (const [g, l] of live) {
    if (!resourceOnline(g)) continue;
    const now = Date.now();
    for (const p of l.players.values()) credit(g, p, now);
    persist(g, l);
  }
}

export function startRpCity(c) {
  client = c;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      for (const guild of client.guilds.cache.values()) {
        if (!cityOn(guild.id)) continue;
        await withGuild(guild.id, () => tickGuild(guild), 'fivem').catch((err) => log.warn('[cidade]', guild.id, err.message));
      }
    } finally {
      running = false;
    }
  };
  setInterval(tick, 20 * SEC).unref();
  setTimeout(tick, 15 * SEC).unref?.();
  setInterval(() => flushLogs().catch(() => null), 2500).unref();
  setInterval(flushHours, 5 * MIN).unref();
  // pedidos de whitelist abertos há muito tempo (sessão do modal) somem da memória
  setInterval(() => {
    for (const [k, s] of sessions) if (Date.now() - s.at > 30 * MIN) sessions.delete(k);
  }, 5 * MIN).unref();
}
export const getClient = () => client;
/** Só o cliente (sem os relógios): usado nos testes. */
export const useClient = (c) => (client = c);

// ───────────────────────── horas: ranking e ficha do jogador ─────────────────────────
export function rankingRows(g, period = 'week') {
  const now = Date.now();
  return allMembers(g)
    .map((m) => ({ userId: m.userId, secs: period === 'week' ? weekSecs(m.data, now) : m.data.city?.secs ?? 0, name: m.data.city?.name ?? '', lastSeen: m.data.city?.lastSeen ?? 0 }))
    .filter((x) => x.secs > 0)
    .sort((a, b) => b.secs - a.secs);
}
export function rankingPayload(guild, period = 'week') {
  const g = guild.id;
  const size = clamp(Math.floor(cfgOf(g).players.rankingSize) || 10, 3, 25);
  const rows = rankingRows(g, period).slice(0, size);
  const medal = (i) => [cEmoji(g, 'medal1'), cEmoji(g, 'medal2'), cEmoji(g, 'medal3')][i] || `**${i + 1}.**`;
  const lines = rows.map((r, i) => `${medal(i)} <@${r.userId}>${r.name ? ` · ${r.name}` : ''} — ${tag(g, 'hours', fmtH(r.secs))}`);
  const body = `${period === 'week' ? `Semana desde ${ts(weekStart(), 'd')}` : 'Desde o começo'}\n\n${lines.join('\n') || '-# Ninguém jogou ainda.'}`;
  return msgCard(g, 'ranking', { vars: baseVars(guild), body });
}
export function playerPayload(guild, user) {
  const g = guild.id;
  const d = getMember(g, user.id);
  const c = d.city;
  const rec = wlOf(g, user.id);
  const ban = bansOf(g).find((b) => b.discord === user.id);
  const on = onlinePlayers(g).find((p) => p.discord === user.id);
  const wl = rec ? { approved: `${cEmoji(g, 'correct')} aprovada`, pending: `${cEmoji(g, 'pending')} em análise`, refused: `${cEmoji(g, 'wrong')} recusada`, removed: 'removida' }[rec.status] : null;
  const lines = [
    `<@${user.id}>${c.name ? ` · personagem **${c.name}**` : ''}`,
    on ? tag(g, 'online', `Na cidade agora · ID **${on.src}** · há ${fmtH(Math.floor((Date.now() - on.joinedAt) / SEC))}`) : c.lastSeen ? `Visto por último ${ts(c.lastSeen, 'R')}` : 'Nunca entrou na cidade (com o Discord aberto).',
    `${tag(g, 'hours', `**${fmtH(weekSecs(d))}** nesta semana · **${fmtH(c.secs)}** no total`)} · ${num(c.sessions)} entrada(s)`,
    wl ? `**Whitelist:** ${wl}${rec.decidedAt ? ` ${ts(rec.decidedAt, 'R')}` : ''}` : null,
    ban ? `🔨 **Banido** até ${banUntil(ban)} — ${ban.reason}` : null,
    c.license ? `-# license:${c.license}` : null,
  ].filter(Boolean);
  return msgCard(g, 'player', { vars: baseVars(guild), fallbackTitle: 'Jogador', body: lines.join('\n'), thumbnail: user.displayAvatarURL?.({ size: 128 }) ?? null });
}

// ───────────────────────── whitelist ─────────────────────────
/** Perguntas válidas (códigos únicos, escolha com 2 a 10 opções). */
export function questionsOf(g) {
  const seen = new Set();
  return cfgOf(g)
    .whitelist.questions.filter((q) => String(q.label ?? '').trim())
    .slice(0, 25)
    .map((q, i) => {
      let id = String(q.id ?? '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || `q${i + 1}`;
      while (seen.has(id)) id = `${id}_${i + 1}`;
      seen.add(id);
      // opções vazias saem; a certa continua apontando para a mesma opção (o índice salvo é o da lista do site)
      const kept = (q.options ?? []).map((o, j) => [String(o).trim().slice(0, 100), j]).filter(([o]) => o).slice(0, 10);
      const options = kept.map(([o]) => o);
      const type = q.type === 'choice' && options.length >= 2 ? 'choice' : q.type === 'long' ? 'long' : 'short';
      const maxLen = clamp(Math.floor(q.max) || (type === 'long' ? 1500 : 100), 1, 4000);
      return {
        id, type, options, label: String(q.label).trim().slice(0, 100), placeholder: String(q.placeholder ?? '').slice(0, 100), required: q.required !== false,
        max: maxLen, min: clamp(Math.floor(q.min) || 0, 0, maxLen), correct: type === 'choice' && q.correct >= 0 ? kept.findIndex(([, j]) => j === Math.floor(q.correct)) : -1,
      };
    });
}
const PER_PAGE = 5; // um modal do Discord tem no máximo 5 campos
const pagesOf = (g) => Math.max(1, Math.ceil(questionsOf(g).length / PER_PAGE));
const sessions = new Map(); // `${g}:${uid}` → { answers, order, page, at }

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Pode começar a whitelist? { error } ou { ok } */
export function wlBlock(member) {
  const g = member.guild.id;
  const c = cfgOf(g).whitelist;
  if (!c.enabled) return 'A whitelist está fechada agora.';
  if (!questionsOf(g).length) return 'A whitelist ainda não tem perguntas. A equipe monta no painel do site → Cidade RP → Whitelist.';
  if (hasWhitelist(member)) return 'Você já tem whitelist na cidade.';
  const rec = wlOf(g, member.id);
  if (rec?.status === 'pending') return 'Sua whitelist já foi enviada e está em análise. Aguarde a equipe.';
  if (rec?.status === 'removed') return 'Sua whitelist foi removida pela equipe. Fale com ela para tentar de novo.';
  if (c.maxAttempts > 0 && (rec?.attempts ?? 0) >= c.maxAttempts) return `Você já usou as ${c.maxAttempts} tentativas da whitelist. Fale com a equipe.`;
  if (rec?.status === 'refused' && rec.decidedAt) {
    const again = rec.decidedAt + Math.max(0, c.cooldownHours) * HOUR;
    if (again > Date.now()) return `Sua última whitelist foi recusada. Você pode tentar de novo ${ts(again, 'R')}.`;
  }
  return null;
}

function wlModal(g, s, page) {
  const qs = questionsOf(g).slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const total = pagesOf(g);
  const base = clean(lookCard(g, 'whitelist').title, 30) || 'Whitelist';
  const comps = qs.map((q) => {
    const long = q.label.length > 45;
    const title = long ? `${q.label.slice(0, 44)}…` : q.label;
    if (q.type === 'choice') {
      const order = s.order[q.id] ?? q.options.map((_, i) => i);
      return label(title, radioGroup({ id: q.id, required: q.required, options: order.map((i) => ({ value: String(i), label: q.options[i], default: s.answers[q.id] === String(i) })) }), long ? q.label : undefined);
    }
    return label(title, textInput({ id: q.id, paragraph: q.type === 'long', placeholder: q.placeholder || undefined, required: q.required, min: q.min > 0 ? q.min : undefined, max: q.max, value: s.answers[q.id] || undefined }), long ? q.label : undefined);
  });
  return modal(`cidade:wl:${page}`, total > 1 ? `${base} (${page + 1}/${total})` : base, comps);
}

/** Botão "Fazer whitelist": abre a primeira página (ou a página onde a pessoa parou). */
export function openWhitelist(member, { next = false } = {}) {
  const g = member.guild.id;
  const block = wlBlock(member);
  if (block) return { error: block };
  const k = `${g}:${member.id}`;
  let s = sessions.get(k);
  if (!s || (!next && s.page >= pagesOf(g))) {
    s = { answers: {}, order: {}, page: 0, at: Date.now() };
    for (const q of questionsOf(g)) if (q.type === 'choice') s.order[q.id] = shuffle(q.options.map((_, i) => i));
    sessions.set(k, s);
  }
  if (!next) s.page = s.page && s.page < pagesOf(g) ? s.page : 0;
  s.at = Date.now();
  return { modal: wlModal(g, s, Math.min(s.page, pagesOf(g) - 1)) };
}

/** Nota nas perguntas de escolha com resposta certa: { right, total, pct } ou null. */
export function scoreOf(g, answers) {
  const graded = questionsOf(g).filter((q) => q.type === 'choice' && q.correct >= 0);
  if (!graded.length) return null;
  const right = graded.filter((q) => String(answers[q.id]) === String(q.correct)).length;
  return { right, total: graded.length, pct: Math.round((right / graded.length) * 100) };
}

/** Uma página do modal foi enviada. Devolve o que responder para a pessoa. */
export async function submitWhitelistPage(interaction, page) {
  const guild = interaction.guild;
  const g = guild.id;
  const k = `${g}:${interaction.user.id}`;
  const s = sessions.get(k);
  if (!s) return { reply: { error: 'Sua whitelist expirou. Clique em **Fazer whitelist** de novo.' } };
  const v = readModal(interaction);
  for (const q of questionsOf(g).slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE)) s.answers[q.id] = String(v[q.id] ?? '').trim().slice(0, 4000);
  s.page = page + 1;
  s.at = Date.now();
  const total = pagesOf(g);
  if (s.page < total) return { next: { page: s.page, total } };
  sessions.delete(k);
  return { done: await finishWhitelist(guild, interaction.member, s.answers) };
}

const userTag = (u) => (u ? { name: u.globalName ?? u.username, username: u.username, avatar: u.displayAvatarURL?.({ size: 128 }) ?? null, createdAt: u.createdTimestamp ?? null } : null);

/** Respostas completas: aprova, recusa ou manda para a equipe conforme o modo. */
export async function finishWhitelist(guild, member, answers) {
  const g = guild.id;
  const c = cfgOf(g).whitelist;
  const prev = wlOf(g, member.id);
  const score = scoreOf(g, answers);
  const rec = { status: 'pending', answers, score, at: Date.now(), attempts: (prev?.attempts ?? 0) + 1, user: userTag(member.user), messageId: null, channelId: null };
  setState(g, wlKey(member.id), rec);
  const pass = !score || score.pct >= c.minScore;
  if (c.mode === 'auto' || (c.mode === 'autoReview' && !pass)) {
    const reason = pass ? '' : `Você acertou ${score.right} de ${score.total} (${score.pct}%). O mínimo é ${c.minScore}%.`;
    const r = await decideWhitelist(guild, member.id, { ok: pass, by: null, reason, auto: true });
    return { status: pass ? 'approved' : 'refused', score, reason, error: r.error };
  }
  await postReview(guild, member.id);
  return { status: 'pending', score };
}

function answerBlocks(g, rec) {
  const qs = questionsOf(g);
  const out = [];
  let cur = '';
  const push = (s) => {
    if (cur.length + s.length + 2 > 3500) {
      out.push(cur);
      cur = '';
    }
    cur += (cur ? '\n' : '') + s;
  };
  for (const q of qs) {
    const a = rec.answers?.[q.id];
    if (a === undefined) continue;
    if (q.type === 'choice') {
      const chosen = q.options[Number(a)] ?? '—';
      const mark = q.correct >= 0 ? (String(a) === String(q.correct) ? cEmoji(g, 'correct') : cEmoji(g, 'wrong')) : '•';
      push(`${mark} **${q.label}**\n> ${chosen}${q.correct >= 0 && String(a) !== String(q.correct) ? `\n-# Certa: ${q.options[q.correct]}` : ''}`);
    } else push(`**${q.label}**\n${a ? truncate(a, 1200).split('\n').map((x) => `> ${x}`).join('\n') : '> —'}`);
  }
  if (cur) out.push(cur);
  return out.map((t) => text(t));
}

/** Card da whitelist para a equipe (com Aprovar / Recusar enquanto está em análise). */
export function reviewPayload(guild, uid) {
  const g = guild.id;
  const c = cfgOf(g).whitelist;
  const rec = wlOf(g, uid);
  const u = rec?.user;
  const vars = baseVars(guild, { usuario: u?.name ?? uid });
  const scoreLine = rec?.score ? `**Acertos:** ${rec.score.right} de ${rec.score.total} (${rec.score.pct}%) ${rec.score.pct >= c.minScore ? cEmoji(g, 'correct') : cEmoji(g, 'wrong')}` : null;
  const head = [`## ${cardHead(g, 'wlReview', vars)}`, `<@${uid}>${u ? ` · ${u.username}` : ''}${u?.createdAt ? ` · conta criada ${ts(u.createdAt, 'R')}` : ''}`, `Tentativa **${rec?.attempts ?? 1}** · enviada ${ts(rec?.at ?? Date.now(), 'R')}`, scoreLine, cardExtra(g, 'wlReview', vars)].filter(Boolean).join('\n');
  const blocks = [u?.avatar ? section(head, thumb(u.avatar)) : text(head), sep(), ...answerBlocks(g, rec ?? {})];
  let accent = cardColor(g, 'wlReview', COLORS.info);
  if (rec?.status === 'pending') blocks.push(sep(), row(cButton(g, 'approve', `cidade:wlok:${uid}`), cButton(g, 'refuse', `cidade:wlno:${uid}`)));
  else if (rec) {
    const ok = rec.status === 'approved';
    accent = ok ? COLORS.success : COLORS.danger;
    const by = rec.by ? `<@${rec.by}>` : 'automático (nota)';
    blocks.push(sep(), text(`${ok ? cEmoji(g, 'correct') : cEmoji(g, 'wrong')} **${ok ? 'Aprovada' : rec.status === 'removed' ? 'Removida' : 'Recusada'}** por ${by} ${ts(rec.decidedAt ?? Date.now(), 'R')}${rec.reason ? `\n**Motivo:** ${rec.reason}` : ''}`));
  }
  return v2([container(blocks, { accent })], { mentions: [] });
}

async function postReview(guild, uid) {
  const g = guild.id;
  const c = cfgOf(g);
  const ch = guild.channels.cache.get(c.whitelist.reviewChannelId || c.logChannelId);
  if (!ch?.isTextBased?.()) return null;
  const msg = await ch.send(reviewPayload(guild, uid)).catch((e) => log.warn('[cidade] whitelist', e.message));
  if (msg) setState(g, wlKey(uid), { ...wlOf(g, uid), messageId: msg.id, channelId: ch.id });
  return msg;
}
async function editReview(guild, uid) {
  const rec = wlOf(guild.id, uid);
  if (!rec?.messageId) return;
  const ch = guild.channels.cache.get(rec.channelId);
  const msg = ch ? await ch.messages.fetch(rec.messageId).catch(() => null) : null;
  if (msg) await msg.edit({ components: reviewPayload(guild, uid).components }).catch(() => null);
}

/** Aprova ou recusa. Na aprovação: cargos, apelido e DM. */
export async function decideWhitelist(guild, uid, { ok, by = null, reason = '', auto = false }) {
  const g = guild.id;
  const c = cfgOf(g).whitelist;
  const rec = wlOf(g, uid);
  if (!rec) return { error: 'Essa whitelist não existe mais.' };
  if (rec.status !== 'pending') return { error: `Essa whitelist já foi ${rec.status === 'approved' ? 'aprovada' : 'decidida'}.` };
  Object.assign(rec, { status: ok ? 'approved' : 'refused', by, reason: clean(reason, 500), decidedAt: Date.now(), auto });
  setState(g, wlKey(uid), rec);
  const member = await guild.members.fetch(uid).catch(() => null);
  const vars = baseVars(guild, { ...rec.answers, usuario: member?.user?.username ?? rec.user?.username ?? '', motivo: rec.reason || 'não informado', quando: c.cooldownHours > 0 ? ts(Date.now() + c.cooldownHours * HOUR, 'R') : 'quando quiser' });
  const warn = [];
  if (ok && member) {
    const me = guild.members.me;
    const can = (id) => {
      const role = guild.roles.cache.get(id);
      return role && !role.managed && me && me.roles.highest.comparePositionTo(role) > 0;
    };
    const add = c.giveRoles.filter((id) => !member.roles.cache.has(id));
    const del = c.removeRoles.filter((id) => member.roles.cache.has(id));
    if ([...add, ...del].some((id) => !can(id))) warn.push('Não consegui mexer em algum cargo: o cargo do bot precisa ficar acima deles.');
    if (add.filter(can).length) await member.roles.add(add.filter(can), 'Whitelist aprovada').catch(() => warn.push('Não consegui dar os cargos.'));
    if (del.filter(can).length) await member.roles.remove(del.filter(can), 'Whitelist aprovada').catch(() => null);
    const nick = truncate(fillTemplate(c.nickname, vars).replace(/\{\w+\}/g, '').trim(), 32);
    if (nick && member.id !== guild.ownerId) await member.setNickname(nick, 'Whitelist aprovada').catch(() => warn.push('Não consegui trocar o apelido (cargo da pessoa acima do bot?).'));
  }
  if (c.dm) {
    const user = member?.user ?? (await client?.users.fetch(uid).catch(() => null));
    if (user) await user.send(msgCard(g, ok ? 'wlApproved' : 'wlRefused', { vars, body: fillTemplate(ok ? c.approvedText : c.refusedText, vars), color: ok ? COLORS.success : COLORS.danger, footer: guild.name })).catch(() => null);
  }
  await editReview(guild, uid);
  cityLog(guild, ok ? 'wlApproved' : 'wlRefused', { vars, color: ok ? COLORS.success : COLORS.danger, body: `<@${uid}>${rec.answers?.nome ? ` · ${clean(rec.answers.nome, 60)}` : ''}${rec.score ? ` · ${rec.score.pct}% de acertos` : ''}\n${by ? `Por <@${by}>` : 'Decidido sozinho pela nota'}${rec.reason ? `\n**Motivo:** ${rec.reason}` : ''}` });
  return { ok: true, rec, warn };
}

/** Libera direto (sem perguntas): /cidade whitelist liberar ou o painel do site. */
export async function grantWhitelist(guild, user, by) {
  const g = guild.id;
  const prev = wlOf(g, user.id);
  if (prev?.status === 'approved') return { error: 'Essa pessoa já tem whitelist.' };
  setState(g, wlKey(user.id), { status: 'pending', answers: prev?.answers ?? {}, score: prev?.score ?? null, at: Date.now(), attempts: prev?.attempts ?? 0, user: userTag(user), messageId: prev?.status === 'pending' ? prev.messageId : null, channelId: prev?.status === 'pending' ? prev.channelId : null, manual: true });
  return decideWhitelist(guild, user.id, { ok: true, by, reason: '' });
}

/** Tira a whitelist (e os cargos dela). Quem estiver na cidade sai se "expulsar quem perde o acesso" estiver ligado. */
export async function revokeWhitelist(guild, uid, by, reason = '') {
  const g = guild.id;
  const c = cfgOf(g);
  const rec = wlOf(g, uid);
  const member = await guild.members.fetch(uid).catch(() => null);
  if (rec?.status !== 'approved' && !(member && hasAnyRole(member, c.whitelist.giveRoles))) return { error: 'Essa pessoa não tem whitelist.' };
  setState(g, wlKey(uid), { ...(rec ?? { answers: {}, attempts: 0 }), status: 'removed', by, reason: clean(reason, 300), decidedAt: Date.now() });
  if (member) {
    const roles = c.whitelist.giveRoles.filter((id) => member.roles.cache.has(id) && canManageRole(guild.members.me, guild.roles.cache.get(id)));
    if (roles.length) await member.roles.remove(roles, 'Whitelist removida').catch(() => null);
    // sem o evento de cargo (não tinha cargo para tirar): confere o acesso aqui
    if (!roles.length) onMemberUpdate(member);
  }
  cityLog(guild, 'wlRefused', { fallbackTitle: 'Whitelist removida', color: COLORS.danger, body: `<@${uid}> perdeu a whitelist.${reason ? `\n**Motivo:** ${clean(reason, 300)}` : ''}\n-# Por <@${by}>` });
  return { ok: true };
}

export const pendingWhitelists = (g) =>
  listState(g, 'city:wl:')
    .filter((x) => x.value?.status === 'pending')
    .map((x) => ({ userId: x.key.slice('city:wl:'.length), ...x.value }))
    .sort((a, b) => a.at - b.at);
export const recentWhitelists = (g, n = 30) =>
  listState(g, 'city:wl:')
    .filter((x) => x.value && x.value.status !== 'pending')
    .map((x) => ({ userId: x.key.slice('city:wl:'.length), ...x.value }))
    .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
    .slice(0, n);

/** Painel com o botão "Fazer whitelist". */
export function whitelistPanel(guild) {
  const g = guild.id;
  const v = lookCard(g, 'whitelist');
  const c = cfgOf(g).whitelist;
  const vars = baseVars(guild);
  const qs = questionsOf(g);
  const graded = qs.filter((q) => q.type === 'choice' && q.correct >= 0).length;
  const info = [`${qs.length} pergunta(s)${pagesOf(g) > 1 ? ` em ${pagesOf(g)} partes` : ''}`, graded && c.mode !== 'review' ? `nota mínima ${c.minScore}%` : null, c.cooldownHours > 0 ? `recusado espera ${c.cooldownHours}h` : null].filter(Boolean).join(' · ');
  const head = [text(`## ${cardHead(g, 'whitelist', vars)}`), String(v.text ?? '').trim() ? text(fillTemplate(String(v.text).trim(), vars)) : null];
  return v2([
    layoutPanel(v.layout, {
      head,
      image: v.image,
      actions: [row(cButton(g, 'wlStart', 'cidade:wl'), cButton(g, 'wlStatus', 'cidade:wlme'))],
      note: c.enabled ? `-# ${info}` : '-# A whitelist está fechada agora.',
      accent: cardColor(g, 'whitelist'),
      defaults: LOOK.cards.whitelist.layout,
    }),
  ]);
}

/** "Minha whitelist" (só a pessoa vê). */
export function myWhitelist(member) {
  const g = member.guild.id;
  const rec = wlOf(g, member.id);
  const c = cfgOf(g).whitelist;
  let body;
  if (hasAnyRole(member, c.giveRoles) || rec?.status === 'approved') body = `${cEmoji(g, 'correct')} Sua whitelist está **aprovada**. Pode entrar na cidade!`;
  else if (!rec) body = 'Você ainda não fez a whitelist. Clique em **Fazer whitelist**.';
  else if (rec.status === 'pending') body = `${cEmoji(g, 'pending')} Sua whitelist está **em análise** desde ${ts(rec.at, 'R')}.`;
  else if (rec.status === 'refused') {
    const again = (rec.decidedAt ?? 0) + Math.max(0, c.cooldownHours) * HOUR;
    body = `${cEmoji(g, 'wrong')} Sua última whitelist foi **recusada** ${ts(rec.decidedAt ?? rec.at, 'R')}.${rec.reason ? `\n**Motivo:** ${rec.reason}` : ''}\n${again > Date.now() ? `Você pode tentar de novo ${ts(again, 'R')}.` : 'Você já pode tentar de novo.'}`;
  } else body = 'Sua whitelist foi removida. Fale com a equipe.';
  return msgCard(g, 'whitelist', { vars: baseVars(member.guild), body, ephemeral: true });
}

// ───────────────────────── manutenção ─────────────────────────
export async function setMaintenance(guild, on, { reason = '', kick = false, by = null } = {}) {
  const g = guild.id;
  updateGuildConfig(g, (cfg) => {
    cfg.cidade.access.maintenance = !!on;
    if (on && clean(reason, 300)) cfg.cidade.access.maintenanceText = String(reason).trim().slice(0, 300);
  });
  let kicked = 0;
  if (on && kick && resourceOnline(g)) {
    const text_ = fillTemplate(cfgOf(g).access.maintenanceText, baseVars(guild));
    for (const p of onlinePlayers(g)) {
      const m = p.discord ? guild.members.cache.get(p.discord) : null;
      if (m && isCityStaff(m) && cfgOf(g).access.staffBypass) continue;
      queueAction(g, { type: 'kick', src: p.src, discord: p.discord, license: p.license, reason: text_ });
      kicked++;
    }
  }
  if (resourceOnline(g)) queueAction(g, { type: 'announce', title: on ? 'Manutenção' : 'Cidade liberada', text: on ? fillTemplate(cfgOf(g).access.maintenanceText, baseVars(guild)) : 'A manutenção acabou.' });
  cityLog(guild, 'maintenance', { color: on ? COLORS.warning : COLORS.success, fallbackTitle: 'Manutenção', body: `${on ? 'Manutenção **ligada**' : 'Manutenção **desligada**'}${kicked ? ` · ${kicked} pessoa(s) expulsa(s)` : ''}${by ? `\n-# Por <@${by}>` : ''}` });
  markDirty(g);
  return { on: !!on, kicked };
}

// ───────────────────────── resumo para o painel do site ─────────────────────────
export function overview(guild) {
  const g = guild.id;
  const l = liveOf(g);
  const st = currentStatus(g);
  const hello = getState(g, 'city:hello');
  const today = getState(g, 'city:today');
  const day = new Date(Date.now() + BRT).toISOString().slice(0, 10);
  const now = Date.now();
  return {
    status: { ...st, list: st.list.slice(0, 300).map((p) => ({ src: p.src ?? null, name: p.name, discord: p.discord ?? null, ping: p.ping ?? null, joinedAt: p.joinedAt ?? null, groups: p.groups ?? [] })) },
    shown: getState(g, 'city:shown'),
    resource: { installed: hasResource(g), online: resourceOnline(g), lastBeat: l.lastBeat || null, version: l.version || hello?.version || null, startedAt: l.startedAt || null, firstHello: hello?.at ?? null, queued: pendingActions(g) },
    token: tokenInfo(g),
    today: today?.day === day ? today : { day, joins: 0, denied: 0, peak: 0 },
    nextRestart: nextRestart(g),
    panels: panels(g),
    pending: pendingWhitelists(g).map((x) => ({ userId: x.userId, user: x.user, at: x.at, score: x.score, attempts: x.attempts, answers: x.answers })),
    recent: recentWhitelists(g),
    bans: bansOf(g).sort((a, b) => b.at - a.at).slice(0, 200),
    ranking: rankingRows(g, 'week').slice(0, 15),
    rankingTotal: rankingRows(g, 'total').slice(0, 15),
    weekStart: weekStart(now),
  };
}
