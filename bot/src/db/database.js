import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { DEFAULT_GUILD_CONFIG, DEFAULT_MEMBER, ARRAY_ITEM_TEMPLATES, VIP_PERMS } from './defaults.js';

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
export const db = new DatabaseSync(config.databasePath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS guilds (
    id TEXT PRIMARY KEY,
    config TEXT NOT NULL,
    updated_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS members (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS infractions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    moderator_id TEXT,
    type TEXT NOT NULL,
    reason TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    active INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS idx_infractions_member ON infractions (guild_id, user_id);
  CREATE TABLE IF NOT EXISTS timers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT,
    type TEXT NOT NULL,
    run_at INTEGER NOT NULL,
    data TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_timers_run ON timers (run_at);
  CREATE TABLE IF NOT EXISTS staff_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    staff_id TEXT NOT NULL,
    target_id TEXT,
    type TEXT NOT NULL,
    data TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_staff_actions ON staff_actions (guild_id, type, staff_id);
  CREATE TABLE IF NOT EXISTS command_usage (
    guild_id TEXT NOT NULL,
    day TEXT NOT NULL,
    command TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, day, command)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user TEXT NOT NULL,
    guilds TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS guild_state (
    guild_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (guild_id, key)
  );
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    title TEXT,
    content TEXT NOT NULL,
    role_id TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    total INTEGER NOT NULL DEFAULT 0,
    sent INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    finished_at INTEGER
  );
`);

// ───────────────────────── helpers ─────────────────────────
export const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => structuredClone(v);

export function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch === undefined ? clone(base) : clone(patch);
  const out = clone(base);
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v) : clone(v);
  }
  return out;
}

const parse = (s, fallback) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};

// ───────────────────────── guild config ─────────────────────────
const guildCache = new Map();
const stmtGuildGet = db.prepare('SELECT config FROM guilds WHERE id = ?');
const stmtGuildSet = db.prepare(
  'INSERT INTO guilds (id, config, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at',
);

export function getGuildConfig(guildId) {
  if (guildCache.has(guildId)) return guildCache.get(guildId);
  const row = stmtGuildGet.get(guildId);
  const stored = parse(row?.config, {});
  // família saiu do VIP para um módulo próprio: leva o limite antigo junto
  if (isPlainObject(stored.vip) && 'maxFamily' in stored.vip) {
    if (stored.family?.max == null && Number.isFinite(stored.vip.maxFamily)) stored.family = { ...(stored.family ?? {}), max: stored.vip.maxFamily };
    delete stored.vip.maxFamily;
  }
  // VIP ganhou níveis: as opções que eram globais agora ficam em cada nível
  if (isPlainObject(stored.vip)) for (const k of ['createTag', 'createChannel', 'defaultDays', 'maxTagMembers', 'maxChannelMembers', 'allowGradient']) delete stored.vip[k];
  // família: "quem pode ter" virou "quem pode criar"
  if (isPlainObject(stored.family) && 'who' in stored.family) {
    if (stored.family.createMode == null) stored.family.createMode = stored.family.who === 'everyone' ? 'everyone' : 'vip';
    delete stored.family.who;
  }
  // níveis VIP ganharam permissões próprias: os antigos recebem o padrão (ícone da tag continua liberado)
  if (Array.isArray(stored.vip?.tiers))
    stored.vip.tiers = stored.vip.tiers.map((t) => (isPlainObject(t) && !('tagRename' in t) ? { ...VIP_PERMS, tagIcon: true, ...t } : t));
  // Influencer: a configuração agora fica em instagram.influencer (painel → Instagram, mesma página)
  if (isPlainObject(stored.social?.influencer)) {
    stored.instagram = isPlainObject(stored.instagram) ? stored.instagram : {};
    stored.instagram.influencer ??= { ...stored.social.influencer };
    delete stored.social.influencer;
  }
  // desfaz a junção Influencer + Instagram (campos oldInfluencer/showSocials): o canal guardado volta para o Influencer
  if (isPlainObject(stored.instagram)) {
    const old = stored.instagram.oldInfluencer;
    if (isPlainObject(old) && old.channelId && !stored.instagram.influencer?.channelId) stored.instagram.influencer = { enabled: true, channelId: old.channelId, roleId: old.roleId ?? null };
    delete stored.instagram.oldInfluencer;
    delete stored.instagram.showSocials;
  }
  // tickets: o painel único virou uma lista de painéis (um por canal); o antigo vira o primeiro
  if (isPlainObject(stored.tickets)) {
    const t = stored.tickets;
    if (!Array.isArray(t.panels)) {
      const def = DEFAULT_GUILD_CONFIG.tickets.panels[0];
      t.panels = [
        {
          ...def,
          channelId: t.panelChannelId ?? null,
          title: t.panelTitle ?? def.title,
          description: t.panelDescription ?? def.description,
          image: t.panelImage ?? '',
          style: t.panelStyle ?? def.style,
          placeholder: t.panelPlaceholder ?? def.placeholder,
        },
      ];
    }
    for (const k of ['panelChannelId', 'panelTitle', 'panelDescription', 'panelImage', 'panelStyle', 'panelPlaceholder']) delete t[k];
  }
  // o emoji da moeda era trocado em dois lugares (Economia e Emojis): agora fica só em Emojis → Moeda
  const oldCoin = stored.economy?.currencyEmoji;
  if (typeof oldCoin === 'string' && oldCoin && oldCoin !== '🪙') {
    stored.appearance = isPlainObject(stored.appearance) ? stored.appearance : {};
    stored.appearance.buttonEmojis = isPlainObject(stored.appearance.buttonEmojis) ? stored.appearance.buttonEmojis : {};
    stored.appearance.buttonEmojis.coin ??= oldCoin;
    stored.economy.currencyEmoji = '🪙';
  }
  const cfg = deepMerge(DEFAULT_GUILD_CONFIG, stored);
  cfg.plan = 'beta';
  guildCache.set(guildId, cfg);
  return cfg;
}

export function saveGuildConfig(guildId, cfg) {
  cfg.plan = 'beta';
  stmtGuildSet.run(guildId, JSON.stringify(cfg), Date.now());
  guildCache.set(guildId, cfg);
  return cfg;
}

export function updateGuildConfig(guildId, mutator) {
  const cfg = clone(getGuildConfig(guildId));
  mutator(cfg);
  return saveGuildConfig(guildId, cfg);
}

/** Valida um valor vindo da dashboard contra o modelo padrão. */
export function sanitize(input, template, pathKey = '') {
  if (template === null) {
    if (input === null || input === undefined || input === '') return null;
    return String(input).slice(0, 4000);
  }
  if (typeof template === 'string') return input == null ? template : String(input).slice(0, 4000);
  if (typeof template === 'number') {
    const n = Number(input);
    return Number.isFinite(n) ? n : template;
  }
  if (typeof template === 'boolean') return Boolean(input);
  if (Array.isArray(template)) {
    if (!Array.isArray(input)) return clone(template);
    const itemTemplate = ARRAY_ITEM_TEMPLATES[pathKey];
    const items = input.slice(0, 100);
    if (itemTemplate) return items.filter(isPlainObject).map((it) => sanitize(it, itemTemplate, pathKey));
    return items
      .filter((v) => typeof v === 'string' || typeof v === 'number')
      .map((v) => String(v).slice(0, 200));
  }
  if (isPlainObject(template)) {
    if (!isPlainObject(input)) return clone(template);
    // objeto-dicionário (ex.: commands.roles, featureFlags)
    if (Object.keys(template).length === 0) {
      const out = {};
      for (const [k, v] of Object.entries(input).slice(0, 200)) {
        if (!/^[\w-]{1,64}$/.test(k)) continue;
        if (Array.isArray(v)) out[k] = v.filter((x) => typeof x === 'string').slice(0, 50);
        else if (['string', 'number', 'boolean'].includes(typeof v)) out[k] = v;
      }
      return out;
    }
    const out = {};
    for (const [k, tv] of Object.entries(template)) {
      const childPath = pathKey ? `${pathKey}.${k}` : k;
      out[k] = k in input ? sanitize(input[k], tv, childPath) : clone(tv);
    }
    return out;
  }
  return clone(template);
}

export function setGuildSection(guildId, section, value) {
  if (!(section in DEFAULT_GUILD_CONFIG) || section === 'plan') throw new Error('Seção inválida');
  const clean = sanitize(value, DEFAULT_GUILD_CONFIG[section], section);
  return updateGuildConfig(guildId, (cfg) => {
    cfg[section] = clean;
  });
}

// ───────────────────────── members ─────────────────────────
const stmtMemberGet = db.prepare('SELECT data FROM members WHERE guild_id = ? AND user_id = ?');
const stmtMemberSet = db.prepare(
  'INSERT INTO members (guild_id, user_id, data) VALUES (?, ?, ?) ON CONFLICT(guild_id, user_id) DO UPDATE SET data = excluded.data',
);
const stmtMembersAll = db.prepare('SELECT user_id, data FROM members WHERE guild_id = ?');

export function getMember(guildId, userId) {
  const row = stmtMemberGet.get(guildId, userId);
  return deepMerge(DEFAULT_MEMBER, parse(row?.data, {}));
}

export function saveMember(guildId, userId, data) {
  stmtMemberSet.run(guildId, userId, JSON.stringify(data));
  return data;
}

/** Carrega, aplica a função e salva (síncrono — sem condições de corrida). */
export function updateMember(guildId, userId, mutator) {
  const data = getMember(guildId, userId);
  const result = mutator(data);
  saveMember(guildId, userId, data);
  return result === undefined ? data : result;
}

export function allMembers(guildId) {
  return stmtMembersAll.all(guildId).map((r) => ({ userId: r.user_id, data: deepMerge(DEFAULT_MEMBER, parse(r.data, {})) }));
}

export function leaderboard(guildId, scoreFn, limit = 10) {
  return allMembers(guildId)
    .map((m) => ({ ...m, score: scoreFn(m.data) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Zera um ou mais campos (ex.: 'stats.messages') de todos os membros do servidor. */
export function resetMemberStat(guildId, statPaths) {
  const paths = [statPaths].flat();
  const rows = allMembers(guildId);
  db.exec('BEGIN');
  try {
    for (const { userId, data } of rows) {
      for (const p of paths) {
        const keys = p.split('.');
        let obj = data;
        for (const k of keys.slice(0, -1)) obj = obj[k];
        obj[keys.at(-1)] = keys.at(-1) === 'movStartedAt' ? null : 0;
      }
      saveMember(guildId, userId, data);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return rows.length;
}

// ───────────────────────── infractions ─────────────────────────
export function addInfraction({ guildId, userId, moderatorId, type, reason, expiresAt = null }) {
  const r = db
    .prepare('INSERT INTO infractions (guild_id, user_id, moderator_id, type, reason, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(guildId, userId, moderatorId, type, reason ?? null, Date.now(), expiresAt);
  return Number(r.lastInsertRowid);
}

export function listInfractions(guildId, userId, type = null, onlyActive = false) {
  let sql = 'SELECT * FROM infractions WHERE guild_id = ? AND user_id = ?';
  const params = [guildId, userId];
  if (type) {
    sql += ' AND type = ?';
    params.push(type);
  }
  if (onlyActive) sql += ' AND active = 1';
  return db.prepare(sql + ' ORDER BY id DESC').all(...params);
}

/** Quantas ações de um tipo o staff fez desde `since` (limite diário de bans/expulsões por cargo). */
export function countModeratorActions(guildId, moderatorId, type, since) {
  return db.prepare('SELECT COUNT(*) AS n FROM infractions WHERE guild_id = ? AND moderator_id = ? AND type = ? AND created_at >= ?').get(guildId, moderatorId, type, since).n;
}

export function recentInfractions(guildId, limit = 20) {
  return db.prepare('SELECT * FROM infractions WHERE guild_id = ? ORDER BY id DESC LIMIT ?').all(guildId, limit);
}

export function deactivateInfraction(id) {
  db.prepare('UPDATE infractions SET active = 0 WHERE id = ?').run(id);
}

export function infractionCounts(guildId) {
  return db.prepare('SELECT type, COUNT(*) AS total FROM infractions WHERE guild_id = ? GROUP BY type').all(guildId);
}

// ───────────────────────── timers ─────────────────────────
export function addTimer({ guildId, userId = null, type, runAt, data = {} }) {
  db.prepare('DELETE FROM timers WHERE guild_id = ? AND user_id IS ? AND type = ?').run(guildId, userId, type);
  db.prepare('INSERT INTO timers (guild_id, user_id, type, run_at, data) VALUES (?, ?, ?, ?, ?)').run(
    guildId,
    userId,
    type,
    runAt,
    JSON.stringify(data),
  );
}

export function removeTimer(guildId, userId, type) {
  db.prepare('DELETE FROM timers WHERE guild_id = ? AND user_id IS ? AND type = ?').run(guildId, userId, type);
}

export function dueTimers(now = Date.now()) {
  const rows = db.prepare('SELECT * FROM timers WHERE run_at <= ? ORDER BY run_at LIMIT 50').all(now);
  return rows.map((r) => ({ ...r, data: parse(r.data, {}) }));
}

export function deleteTimerById(id) {
  db.prepare('DELETE FROM timers WHERE id = ?').run(id);
}

// ───────────────────────── staff actions ─────────────────────────
export function addStaffAction({ guildId, staffId, targetId, type, data = {} }) {
  db.prepare('INSERT INTO staff_actions (guild_id, staff_id, target_id, type, data, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    guildId,
    staffId,
    targetId ?? null,
    type,
    JSON.stringify(data),
    Date.now(),
  );
}

export function listStaffActions(guildId, type, { staffId = null, targetId = null, limit = 10 } = {}) {
  let sql = 'SELECT * FROM staff_actions WHERE guild_id = ? AND type = ?';
  const params = [guildId, type];
  if (staffId) {
    sql += ' AND staff_id = ?';
    params.push(staffId);
  }
  if (targetId) {
    sql += ' AND target_id = ?';
    params.push(targetId);
  }
  return db
    .prepare(sql + ' ORDER BY id DESC LIMIT ?')
    .all(...params, limit)
    .map((r) => ({ ...r, data: parse(r.data, {}) }));
}

// ───────────────────────── command usage ─────────────────────────
const stmtUsage = db.prepare(
  'INSERT INTO command_usage (guild_id, day, command, count) VALUES (?, ?, ?, 1) ON CONFLICT(guild_id, day, command) DO UPDATE SET count = count + 1',
);
export function trackCommand(guildId, command) {
  stmtUsage.run(guildId ?? 'dm', new Date().toISOString().slice(0, 10), command);
}

export function commandUsage(guildId, days = 14) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const perDay = db
    .prepare('SELECT day, SUM(count) AS total FROM command_usage WHERE guild_id = ? AND day >= ? GROUP BY day ORDER BY day')
    .all(guildId, since);
  const top = db
    .prepare('SELECT command, SUM(count) AS total FROM command_usage WHERE guild_id = ? AND day >= ? GROUP BY command ORDER BY total DESC LIMIT 8')
    .all(guildId, since);
  return { perDay, top };
}

/** Comandos usados por servidor nos últimos dias: Map(guildId → total). */
export function usageByGuild(days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const rows = db.prepare('SELECT guild_id, SUM(count) AS total FROM command_usage WHERE day >= ? GROUP BY guild_id').all(since);
  return new Map(rows.map((r) => [r.guild_id, r.total]));
}

/** Uso de todos os servidores juntos: por dia e comandos mais usados. */
export function globalUsage(days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const perDay = db.prepare('SELECT day, SUM(count) AS total FROM command_usage WHERE day >= ? GROUP BY day ORDER BY day').all(since);
  const top = db.prepare('SELECT command, SUM(count) AS total FROM command_usage WHERE day >= ? GROUP BY command ORDER BY total DESC LIMIT 10').all(since);
  return { perDay, top };
}

export function totalCommandUsage() {
  return db.prepare('SELECT COALESCE(SUM(count), 0) AS total FROM command_usage').get().total;
}

// ───────────────────────── sessions ─────────────────────────
export function createSession(id, user, guilds, ttlMs) {
  const now = Date.now();
  db.prepare('INSERT INTO sessions (id, user, guilds, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    JSON.stringify(user),
    JSON.stringify(guilds),
    now,
    now + ttlMs,
  );
}

export function getSession(id) {
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    deleteSession(id);
    return null;
  }
  return { id: row.id, user: parse(row.user, null), guilds: parse(row.guilds, []), createdAt: row.created_at };
}

export function updateSessionGuilds(id, guilds) {
  db.prepare('UPDATE sessions SET guilds = ? WHERE id = ?').run(JSON.stringify(guilds), id);
}

export function deleteSession(id) {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
}

export function purgeSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
}

// ───────────────────────── estado de execução (lockdown, raid, quarentena) ─────────────────────────
export function getState(guildId, key, fallback = null) {
  const row = db.prepare('SELECT value FROM guild_state WHERE guild_id = ? AND key = ?').get(guildId, key);
  return row ? parse(row.value, fallback) : fallback;
}

export function setState(guildId, key, value) {
  db.prepare(
    'INSERT INTO guild_state (guild_id, key, value) VALUES (?, ?, ?) ON CONFLICT(guild_id, key) DO UPDATE SET value = excluded.value',
  ).run(guildId, key, JSON.stringify(value));
}

export function deleteState(guildId, key) {
  db.prepare('DELETE FROM guild_state WHERE guild_id = ? AND key = ?').run(guildId, key);
}

export function listState(guildId, prefix) {
  return db
    .prepare('SELECT key, value FROM guild_state WHERE guild_id = ? AND key LIKE ?')
    .all(guildId, `${prefix}%`)
    .map((r) => ({ key: r.key, value: parse(r.value, null) }));
}

// ───────────────────────── announcements ─────────────────────────
export function createAnnouncement({ guildId, authorId, title, content, roleId }) {
  const r = db
    .prepare('INSERT INTO announcements (guild_id, author_id, title, content, role_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(guildId, authorId, title ?? null, content, roleId ?? null, Date.now());
  return Number(r.lastInsertRowid);
}

export function getAnnouncement(id) {
  return db.prepare('SELECT * FROM announcements WHERE id = ?').get(id) ?? null;
}

export function listAnnouncements(guildId, limit = 15) {
  return db.prepare('SELECT * FROM announcements WHERE guild_id = ? ORDER BY id DESC LIMIT ?').all(guildId, limit);
}

export function nextQueuedAnnouncement() {
  return db.prepare("SELECT * FROM announcements WHERE status IN ('queued','running') ORDER BY id LIMIT 1").get() ?? null;
}

export function updateAnnouncement(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  db.prepare(`UPDATE announcements SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(
    ...keys.map((k) => fields[k]),
    id,
  );
}
