// Atualizações do bot (painel do dono → Atualizações): cada melhoria nova vira um post no canal que o
// dono do bot escolheu, num servidor onde o bot está.
// • As novidades vêm do arquivo bot/updates.json — quem mexe no código escreve ali a cada melhoria.
//   Quando o bot liga, as novidades novas do arquivo entram na lista e, com "mandar sozinho" ligado,
//   já são postadas no canal.
// • O dono também escreve as dele no painel, edita (o post no Discord é atualizado junto) e reenvia.
// Tudo fica no estado global do bot (guild_state '0'). O texto é do dono: não passa pela tradução;
// só os títulos fixos (Novidades, Melhorias, Correções) seguem o idioma do servidor escolhido.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChannelType, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { getState, setState, deleteState } from '../db/database.js';
import { container, text, sep, gallery, row, button, COLORS } from '../lib/ui.js';
import { withGuild } from '../lib/emojis.js';
import { config, inviteUrl } from '../config.js';
import { log } from '../lib/logger.js';

const G = '0';
const CFG = 'bot:updates:cfg';
const LIST = 'bot:updates:list';
const SEEN = 'bot:updates:seen'; // ids do arquivo que já entraram na lista (apagar não traz de volta)
const ERR = 'bot:updates:error';
export const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../updates.json');

export const MAX_UPDATES = 100;
export const MAX_ITEMS = 25;
export const MAX_ITEM = 300;
export const MAX_TITLE = 100;
export const MAX_INTRO = 1000;
export const MAX_AUTO = 3; // quando chegam muitas de uma vez, posta só as mais novas (sem encher o canal)
export const KINDS = {
  novo: { emoji: '✨', label: 'Novidades' },
  melhoria: { emoji: '⚡', label: 'Melhorias' },
  correcao: { emoji: '🐛', label: 'Correções' },
};
const SENDABLE = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

export class UpdateError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}
const notFound = () => new UpdateError('Essa atualização não existe mais. Recarregue a página.', 404);

const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const para = (v, n) => String(v ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const snow = (v) => (/^\d{17,20}$/.test(String(v ?? '')) ? String(v) : '');
const isHttps = (u) => /^https:\/\/\S+$/i.test(String(u ?? '').trim());
const cleanId = (v) => (/^[\w.-]{3,40}$/.test(String(v ?? '')) ? String(v) : null);
const newId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** "2026-12-05" ou "2026-12-05T18:30" → ms (só a data vale meio-dia, para não virar o dia anterior no fuso). */
const parseDate = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v ?? '').trim();
  const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00` : s);
  return Number.isFinite(ms) ? ms : null;
};

// ───────────────────────── configuração ─────────────────────────
/** Onde mandar e como (sempre completo). roleId: '' | 'everyone' | 'here' | id do cargo. */
export function updateSettings() {
  const raw = getState(G, CFG) ?? {};
  const role = String(raw.roleId ?? '');
  return {
    guildId: snow(raw.guildId),
    channelId: snow(raw.channelId),
    roleId: role === 'everyone' || role === 'here' ? role : snow(role),
    auto: raw.auto !== false,
    crosspost: raw.crosspost !== false,
    siteButton: raw.siteButton !== false,
    inviteButton: !!raw.inviteButton,
  };
}
export function saveUpdateSettings(input = {}) {
  const role = String(input.roleId ?? '');
  const guildId = snow(input.guildId);
  setState(G, CFG, {
    guildId,
    channelId: guildId ? snow(input.channelId) : '',
    roleId: !guildId ? '' : role === 'everyone' || role === 'here' ? role : snow(role),
    auto: input.auto !== false,
    crosspost: input.crosspost !== false,
    siteButton: input.siteButton !== false,
    inviteButton: !!input.inviteButton,
  });
  return updateSettings();
}

export const lastUpdateError = () => getState(G, ERR);
const setError = (message) => setState(G, ERR, { message: String(message).slice(0, 300), at: Date.now() });
const clearError = () => deleteState(G, ERR);

// ───────────────────────── lista ─────────────────────────
const rawList = () => (Array.isArray(getState(G, LIST)) ? getState(G, LIST) : []);
const order = (a, b) => (b.date ?? 0) - (a.date ?? 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0);
const writeList = (list) => setState(G, LIST, [...list].sort(order).slice(0, MAX_UPDATES));

/** Atualização limpa e válida (erro amigável se faltar algo). */
export function cleanUpdate(u = {}, prev = null) {
  const title = line(u.title, MAX_TITLE);
  if (!title) throw new UpdateError('Dê um título para a atualização.');
  const items = (Array.isArray(u.items) ? u.items : [])
    .map((i) => ({ type: i?.type in KINDS ? i.type : 'novo', text: line(i?.text, MAX_ITEM) }))
    .filter((i) => i.text)
    .slice(0, MAX_ITEMS);
  const intro = para(u.intro, MAX_INTRO);
  if (!items.length && !intro) throw new UpdateError('Escreva pelo menos uma novidade.');
  return {
    id: prev?.id ?? cleanId(u.id) ?? newId(),
    title,
    version: line(u.version, 20).replace(/^v(?=\d)/i, ''),
    intro,
    items,
    image: isHttps(u.image) ? String(u.image).trim().slice(0, 500) : '',
    date: parseDate(u.date) ?? prev?.date ?? Date.now(),
    source: prev?.source ?? (u.source === 'bot' ? 'bot' : 'dono'),
    quiet: !!(prev?.quiet ?? u.quiet),
    sent: prev?.sent ?? [],
    createdAt: prev?.createdAt ?? Date.now(),
    editedAt: prev ? Date.now() : null,
  };
}

export const listUpdates = () => [...rawList()].sort(order);
export const updateById = (id) => rawList().find((u) => u.id === id) ?? null;

/** Cria ou troca (pelo id). */
export function saveUpdate(input = {}) {
  const list = rawList();
  const prev = input.id ? list.find((u) => u.id === input.id) : null;
  if (input.id && !prev) throw notFound();
  if (!prev && list.length >= MAX_UPDATES) throw new UpdateError(`Limite de ${MAX_UPDATES} atualizações. Apague as mais velhas.`);
  const u = cleanUpdate(input, prev);
  buildUpdate(u, updateSettings()); // confere o tamanho antes de salvar
  writeList(prev ? list.map((x) => (x.id === u.id ? u : x)) : [u, ...list]);
  return u;
}
export function deleteUpdate(id) {
  const list = rawList();
  if (!list.some((u) => u.id === id)) throw notFound();
  writeList(list.filter((u) => u.id !== id));
}
function patch(id, fn) {
  const list = rawList();
  const u = list.find((x) => x.id === id);
  if (!u) return null;
  fn(u);
  writeList(list);
  return u;
}
export const markSent = (id, copy) => patch(id, (u) => (u.sent = [...(u.sent ?? []), copy].slice(-10)));
export const dropSent = (id, messageId) => patch(id, (u) => (u.sent = (u.sent ?? []).filter((s) => s.messageId !== messageId)));

/** Lê o bot/updates.json e coloca na lista o que ainda não entrou. Devolve as novas (mais velha primeiro). */
export function syncFromFile(file = FILE) {
  let entries = [];
  try {
    entries = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') log.warn('atualizações', `updates.json inválido: ${e.message}`);
    return [];
  }
  if (!Array.isArray(entries)) return [];
  const seen = new Set(getState(G, SEEN) ?? []);
  const list = rawList();
  const fresh = [];
  entries.forEach((e, i) => {
    const id = cleanId(e?.id);
    if (!id || seen.has(id)) return;
    seen.add(id);
    if (list.some((u) => u.id === id)) return;
    try {
      // mesma data: a que vem antes no arquivo fica por cima
      const u = cleanUpdate({ ...e, id, source: 'bot' });
      u.createdAt = Date.now() - i;
      fresh.push(u);
    } catch (err) {
      log.warn('atualizações', `"${id}" ignorada: ${err.message}`);
    }
  });
  setState(G, SEEN, [...seen].slice(-500));
  if (fresh.length) writeList([...fresh, ...list]);
  return fresh.sort((a, b) => -order(a, b));
}

// ───────────────────────── mensagem ─────────────────────────
const pingText = (roleId) => (roleId === 'everyone' ? '@everyone' : roleId === 'here' ? '@here' : roleId ? `<@&${roleId}>` : '');
const pingAllowed = (roleId) => (roleId === 'everyone' || roleId === 'here' ? { parse: ['everyone'] } : roleId ? { roles: [roleId], parse: [] } : { parse: [] });

/** Post da atualização (Components V2). */
export function buildUpdate(u, s = updateSettings(), { ping = true } = {}) {
  const meta = [u.version ? `v${u.version}` : null, `<t:${Math.floor((u.date ?? Date.now()) / 1000)}:D>`].filter(Boolean).join(' • ');
  const blocks = [text(`## 🚀 ${u.title}\n-# ${meta}`)];
  if (u.intro) blocks.push(text(u.intro));
  for (const [type, k] of Object.entries(KINDS)) {
    const items = (u.items ?? []).filter((i) => i.type === type);
    if (items.length) blocks.push(text(`### ${k.emoji} ${k.label}\n${items.map((i) => `- ${i.text}`).join('\n')}`));
  }
  if (u.image) blocks.push(gallery(u.image));
  const buttons = [
    s.siteButton ? button({ label: 'Abrir o site', url: config.dashboardUrl, emoji: '🌐' }) : null,
    s.inviteButton && config.clientId ? button({ label: 'Adicionar o bot', url: inviteUrl(), emoji: '➕' }) : null,
  ].filter(Boolean);
  if (buttons.length) blocks.push(sep(), row(...buttons));
  const size = blocks.reduce((n, b) => n + (b.content?.length ?? 0), 0);
  if (size > 3800) throw new UpdateError('A atualização ficou grande demais para uma mensagem do Discord. Tire alguns itens ou encurte o texto.');
  const p = ping ? pingText(s.roleId) : '';
  return {
    components: [p ? text(p) : null, container(blocks, { accent: COLORS.brand })].filter(Boolean),
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: ping ? pingAllowed(s.roleId) : { parse: [] },
  };
}

// ───────────────────────── envio (bot de verdade) ─────────────────────────
/** Canal onde o bot consegue postar (erro amigável se não der). */
export function sendableChannel(guild, channelId) {
  const ch = guild?.channels?.cache?.get(channelId);
  if (!ch || !SENDABLE.includes(ch.type)) throw new UpdateError('Escolha um canal de texto ou de anúncios em "Onde mandar".');
  const me = guild.members?.me;
  const perms = me ? ch.permissionsFor?.(me) : null;
  if (perms && !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) throw new UpdateError(`Não tenho permissão para mandar mensagens em #${ch.name}.`);
  return ch;
}

/** Servidores, canais e cargos para escolher no painel. */
export function targetsOf(client) {
  const guilds = () => [...client.guilds.cache.values()].map((g) => ({ id: g.id, name: g.name, icon: g.iconURL?.({ size: 64 }) ?? null, members: g.memberCount ?? 0 })).sort((a, b) => a.name.localeCompare(b.name));
  const channels = (guildId) => {
    const g = client.guilds.cache.get(guildId);
    if (!g) return [];
    const me = g.members.me;
    return [...g.channels.cache.values()]
      .filter((c) => SENDABLE.includes(c.type))
      .sort((a, b) => (a.parent?.rawPosition ?? -1) - (b.parent?.rawPosition ?? -1) || a.rawPosition - b.rawPosition)
      .map((c) => ({ id: c.id, name: c.name, parent: c.parent?.name ?? null, announcement: c.type === ChannelType.GuildAnnouncement, canSend: me ? c.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) ?? false : true }));
  };
  const roles = (guildId) => {
    const g = client.guilds.cache.get(guildId);
    if (!g) return [];
    return [...g.roles.cache.values()].filter((r) => r.id !== g.id && !r.managed).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, color: r.hexColor }));
  };
  return { guilds, channels, roles };
}

/** Postar, editar e apagar no Discord (a demonstração troca isto por um de mentira). */
export function discordUpdater(client) {
  const guildOf = (id) => {
    const g = client.guilds.cache.get(id);
    if (!g) throw new UpdateError('O bot não está mais no servidor escolhido. Escolha outro em "Onde mandar".');
    return g;
  };
  return {
    ...targetsOf(client),
    async post(id) {
      const u = updateById(id);
      if (!u) throw notFound();
      const s = updateSettings();
      if (!s.guildId || !s.channelId) throw new UpdateError('Escolha o servidor e o canal em "Onde mandar" antes de enviar.');
      const guild = guildOf(s.guildId);
      const ch = sendableChannel(guild, s.channelId);
      const msg = await withGuild(guild.id, () => ch.send(buildUpdate(u, s))).catch((e) => {
        throw new UpdateError(`O Discord recusou a mensagem: ${e.message}`);
      });
      // canal de anúncios: publica para os servidores que seguem o canal
      const crossposted = s.crosspost && ch.type === ChannelType.GuildAnnouncement ? await msg.crosspost().then(() => true).catch(() => false) : false;
      clearError();
      return markSent(u.id, { guildId: guild.id, channelId: ch.id, messageId: msg.id, at: Date.now(), crossposted });
    },
    /** Depois de editar: troca o texto dos posts já enviados (sem marcar ninguém de novo). */
    async edit(u) {
      const s = updateSettings();
      const out = { updated: 0, gone: 0, failed: [] };
      for (const copy of u.sent ?? []) {
        const ch = client.guilds.cache.get(copy.guildId)?.channels.cache.get(copy.channelId);
        try {
          if (!ch) throw Object.assign(new Error('canal apagado'), { code: 10003 });
          const p = buildUpdate(u, s); // a marcação continua escrita; edição não marca de novo
          await withGuild(copy.guildId, () => ch.messages.edit(copy.messageId, { components: p.components, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } }));
          out.updated += 1;
        } catch (e) {
          if (e.code === 10008 || e.code === 10003) {
            dropSent(u.id, copy.messageId); // o post foi apagado no Discord
            out.gone += 1;
          } else out.failed.push(e.message);
        }
      }
      return out;
    },
    async removeCopy(id, messageId) {
      const u = updateById(id);
      if (!u) throw notFound();
      const copy = (u.sent ?? []).find((s) => s.messageId === messageId);
      if (!copy) throw new UpdateError('Esse envio não está mais na lista.', 404);
      await client.guilds.cache.get(copy.guildId)?.channels.cache.get(copy.channelId)?.messages.delete(messageId).catch(() => null);
      return dropSent(id, messageId);
    },
  };
}

/** Quando o bot liga: novidades novas do arquivo entram na lista e, com "mandar sozinho", vão para o canal. */
export async function startUpdates(client, { updater = discordUpdater(client), file = FILE } = {}) {
  const fresh = syncFromFile(file);
  const s = updateSettings();
  if (!fresh.length) return [];
  if (!s.auto || !s.guildId || !s.channelId) return [];
  const posted = [];
  for (const u of fresh.filter((x) => !x.quiet).slice(-MAX_AUTO)) {
    try {
      await updater.post(u.id);
      posted.push(u.id);
    } catch (e) {
      setError(e.message);
      log.warn('atualizações', `não consegui postar "${u.title}": ${e.message}`);
      break;
    }
  }
  if (posted.length) log.info(`Atualizações: ${posted.length} postada(s) no canal de novidades.`);
  return posted;
}
