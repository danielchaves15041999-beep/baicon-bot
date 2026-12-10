// Famílias: cada uma tem nome, dona, sub-donas, membros, cargo e canal próprios.
// A staff cria e escolhe a dona; a dona convida. Guardadas em guild_state "fam:<id>".
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { randomBytes } from 'node:crypto';
import { getGuildConfig, getMember, updateMember, allMembers, getState, setState, deleteState, listState } from '../db/database.js';
import { sendLog } from './logger.js';
import { COLORS } from './ui.js';
import { hasAnyRole, isAdmin } from './util.js';
import { isVipActive, tierOf } from './vip.js';
import { emojiText, emojiPlain, normalizeEmoji, isEmoji } from './emojis.js';

export class FamilyError extends Error {}
const fail = (msg) => {
  throw new FamilyError(msg);
};

const KEY = (id) => `fam:${id}`;
export const famCfg = (guildId) => getGuildConfig(guildId).family;
export const famColor = (f) => {
  const n = parseInt(String(f?.color ?? '').replace('#', ''), 16);
  return Number.isFinite(n) ? n : COLORS.pink;
};
/** Nome com emoji para mensagens (aceita emoji do pacote, do servidor ou comum). */
export const famLabel = (f) => `${emojiText(f.emoji) ? `${emojiText(f.emoji)} ` : ''}${f.name}`;
/** Sem emoji próprio — para nome de cargo/canal, listas e imagens. */
export const famPlainLabel = (f) => `${emojiPlain(f.emoji) ? `${emojiPlain(f.emoji)} ` : ''}${f.name}`;
const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
/** Aceita emoji comum, do pacote, do servidor (<:nome:id> ou :nome:) — o resto é descartado. */
const cleanEmoji = (guild, s) => {
  const v = normalizeEmoji(guild, String(s ?? '').trim().slice(0, 64));
  return isEmoji(v) ? v : '';
};
const cleanColor = (s) => (/^#?[0-9a-f]{6}$/i.test(String(s ?? '').trim()) ? `#${String(s).trim().replace('#', '').toLowerCase()}` : null);

// ── leitura ──
export const getFamily = (guildId, id) => (id ? getState(guildId, KEY(id)) : null);
export const listFamilies = (guildId) => {
  migrateLegacy(guildId);
  return listState(guildId, 'fam:')
    .map((r) => r.value)
    .filter(Boolean)
    .sort((a, b) => b.members.length - a.members.length || a.createdAt - b.createdAt);
};
const save = (guildId, f) => (setState(guildId, KEY(f.id), f), f);

/** Família de um membro (dona, sub-dona ou membro). */
export function familyOf(guildId, userId) {
  migrateLegacy(guildId);
  const id = getMember(guildId, userId).familyId;
  const f = getFamily(guildId, id);
  if (f && (f.ownerId === userId || f.members.includes(userId))) return f;
  if (id) updateMember(guildId, userId, (d) => void (d.familyId = null)); // referência velha
  return null;
}
export const roleIn = (f, userId) => (f.ownerId === userId ? 'owner' : f.coOwners.includes(userId) ? 'co' : f.members.includes(userId) ? 'member' : null);
export const ROLE_LABEL = { owner: 'Dona', co: 'Sub-dona', member: 'Membro' };
export const canManage = (f, userId) => ['owner', 'co'].includes(roleIn(f, userId));
export const findFamily = (guildId, query) => {
  const q = String(query ?? '').toLowerCase();
  return listFamilies(guildId).find((f) => f.id === query || f.name.toLowerCase() === q) ?? null;
};

// ── permissões ──
/** Staff de famílias: Gerenciar servidor ou um dos cargos do painel. */
export const isFamilyStaff = (member) =>
  !!member && (isAdmin(member) || member.permissions?.has?.(PermissionFlagsBits.ManageGuild) || hasAnyRole(member, famCfg(member.guild.id).managerRoles));

/** Pode criar a própria família? Retorna { ok, max, why }. */
export function selfCreateRule(member) {
  const cfg = famCfg(member.guild.id);
  if (cfg.createMode === 'everyone') return { ok: true, max: cfg.max };
  if (cfg.createMode === 'vip') {
    const data = getMember(member.guild.id, member.id);
    if (isVipActive(data)) {
      const t = tierOf(member.guild.id, data.vip);
      if (t.familyCreate) return { ok: true, max: t.familyMax || cfg.max };
      return { ok: false, why: `O VIP **${t.name}** não inclui criar família. Peça para a staff criar uma para você.` };
    }
    return { ok: false, why: 'Só a staff e alguns níveis VIP podem criar família aqui. Peça para a staff criar uma e te colocar como dona.' };
  }
  return { ok: false, why: 'Neste servidor só a **staff** cria famílias. Peça para criarem uma e te colocarem como dona.' };
}

// ── cargo e canal ──
async function giveRole(guild, f, userId) {
  if (!f.roleId) return;
  const m = await guild.members.fetch(userId).catch(() => null);
  await m?.roles.add(f.roleId, `Família ${f.name}`).catch(() => null);
}
async function takeRole(guild, f, userId) {
  if (!f.roleId) return;
  const m = await guild.members.fetch(userId).catch(() => null);
  await m?.roles.remove(f.roleId, `Saiu da família ${f.name}`).catch(() => null);
}

async function createResources(guild, f) {
  const cfg = famCfg(guild.id);
  const reason = `Família ${f.name}`;
  if (cfg.createRole && guild.roles?.create) {
    const anchor = cfg.roleAnchorId ? guild.roles.cache.get(cfg.roleAnchorId) : null;
    const role = await guild.roles
      .create({ name: famPlainLabel(f).slice(0, 100), color: famColor(f), permissions: [], mentionable: false, position: anchor ? anchor.position : undefined, reason })
      .catch(() => null);
    if (role) f.roleId = role.id;
  }
  if (cfg.createChannel && guild.channels?.create) {
    const parent = cfg.categoryId && guild.channels.cache.get(cfg.categoryId)?.type === ChannelType.GuildCategory ? cfg.categoryId : null;
    const overwrites = [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.Connect] },
      { id: f.ownerId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.Stream, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.MuteMembers] },
      { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels] },
    ];
    if (f.roleId) overwrites.push({ id: f.roleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.Stream] });
    const ch = await guild.channels.create({ name: famPlainLabel(f).slice(0, 100), type: ChannelType.GuildVoice, parent, reason, permissionOverwrites: overwrites }).catch(() => null);
    if (ch) f.channelId = ch.id;
  }
}

const log = (guild, title, body, f) => sendLog(guild, 'vip', { title, body, color: f ? famColor(f) : COLORS.pink }, famCfg(guild.id).logChannelId);

function assertFree(guildId, userId, exceptId = null) {
  const cur = familyOf(guildId, userId);
  if (cur && cur.id !== exceptId) fail(`<@${userId}> já está na família **${famLabel(cur)}**${cur.ownerId === userId ? ' (é a dona)' : ''}.`);
}

// ── ações ──
export async function createFamily(guild, { name, ownerId, emoji = '', color = null, max = null, description = '', createdBy = null }) {
  const n = cleanName(name);
  if (n.length < 2) fail('Dê um nome à família (2 a 40 letras).');
  if (!ownerId) fail('Escolha a dona da família.');
  if (listFamilies(guild.id).some((f) => f.name.toLowerCase() === n.toLowerCase())) fail(`Já existe uma família chamada **${n}**.`);
  assertFree(guild.id, ownerId);
  const f = {
    id: randomBytes(4).toString('hex'),
    name: n,
    emoji: cleanEmoji(guild, emoji) || '🏠',
    color: cleanColor(color) ?? '#ec4899',
    description: String(description ?? '').slice(0, 200),
    ownerId,
    coOwners: [],
    members: [],
    max: Math.min(100, Math.max(1, Number(max) || famCfg(guild.id).max)),
    roleId: null,
    channelId: null,
    createdAt: Date.now(),
    createdBy,
  };
  await createResources(guild, f);
  save(guild.id, f);
  updateMember(guild.id, ownerId, (d) => void (d.familyId = f.id));
  await giveRole(guild, f, ownerId);
  await log(guild, '🏠 Família criada', `**${famLabel(f)}**\n**Dona:** <@${ownerId}>${createdBy ? `\n**Por:** <@${createdBy}>` : ''}`, f);
  return f;
}

export async function addMember(guild, f, userId, by = null) {
  f = getFamily(guild.id, f.id) ?? fail('Essa família não existe mais.');
  if (f.ownerId === userId || f.members.includes(userId)) fail(`<@${userId}> já faz parte da família.`);
  if (f.members.length >= f.max) fail(`A família **${f.name}** está cheia (${f.max}).`);
  assertFree(guild.id, userId);
  f.members.push(userId);
  save(guild.id, f);
  updateMember(guild.id, userId, (d) => void (d.familyId = f.id));
  await giveRole(guild, f, userId);
  await log(guild, '🏠 Entrou na família', `<@${userId}> entrou em **${famLabel(f)}**${by ? ` (por <@${by}>)` : ''}.`, f);
  return f;
}

export async function removeMember(guild, f, userId, how = null) {
  f = getFamily(guild.id, f.id) ?? fail('Essa família não existe mais.');
  if (f.ownerId === userId) fail('A dona não pode sair. Passe a família para outra pessoa ou apague a família.');
  if (!f.members.includes(userId)) fail(`<@${userId}> não está na família.`);
  f.members = f.members.filter((id) => id !== userId);
  f.coOwners = f.coOwners.filter((id) => id !== userId);
  save(guild.id, f);
  updateMember(guild.id, userId, (d) => void (d.familyId = null));
  await takeRole(guild, f, userId);
  await log(guild, '🏠 Saiu da família', how ?? `<@${userId}> saiu de **${famLabel(f)}**.`, f);
  return f;
}

export async function setCoOwner(guild, f, userId, on) {
  f = getFamily(guild.id, f.id) ?? fail('Essa família não existe mais.');
  if (!f.members.includes(userId)) fail('Só membros da família podem virar sub-dona.');
  f.coOwners = on ? [...new Set([...f.coOwners, userId])] : f.coOwners.filter((id) => id !== userId);
  save(guild.id, f);
  await log(guild, '🏠 Sub-dona', `<@${userId}> ${on ? 'agora é sub-dona' : 'deixou de ser sub-dona'} de **${famLabel(f)}**.`, f);
  return f;
}

/** Troca a dona (staff "seta" a dona ou a dona passa a família). A dona antiga vira membro. */
export async function setOwner(guild, f, newOwnerId, by = null) {
  f = getFamily(guild.id, f.id) ?? fail('Essa família não existe mais.');
  if (f.ownerId === newOwnerId) fail(`<@${newOwnerId}> já é a dona.`);
  const inside = f.members.includes(newOwnerId);
  if (!inside) assertFree(guild.id, newOwnerId);
  const old = f.ownerId;
  f.members = f.members.filter((id) => id !== newOwnerId);
  f.coOwners = f.coOwners.filter((id) => id !== newOwnerId);
  const oldStays = !!old && (await guild.members.fetch(old).catch(() => null)) !== null && f.members.length < f.max;
  if (oldStays) f.members.unshift(old);
  f.ownerId = newOwnerId;
  save(guild.id, f);
  updateMember(guild.id, newOwnerId, (d) => void (d.familyId = f.id));
  if (old && !oldStays) {
    updateMember(guild.id, old, (d) => void (d.familyId = null));
    await takeRole(guild, f, old);
  }
  await giveRole(guild, f, newOwnerId);
  // permissões do canal acompanham a dona
  const ch = f.channelId ? guild.channels?.cache.get(f.channelId) : null;
  if (ch) {
    await ch.permissionOverwrites.edit(newOwnerId, { ViewChannel: true, Connect: true, Speak: true, Stream: true, MoveMembers: true, MuteMembers: true }).catch(() => null);
    if (old) await ch.permissionOverwrites.delete(old).catch(() => null);
  }
  await log(guild, '👑 Nova dona', `**${famLabel(f)}**\n**Dona:** <@${newOwnerId}>${old ? `\n**Antes:** <@${old}>${oldStays ? ' (continua como membro)' : ''}` : ''}${by ? `\n**Por:** <@${by}>` : ''}`, f);
  return f;
}

export async function editFamily(guild, f, { name, emoji, color, description, max }) {
  f = getFamily(guild.id, f.id) ?? fail('Essa família não existe mais.');
  if (name !== undefined) {
    const n = cleanName(name);
    if (n.length < 2) fail('O nome precisa ter de 2 a 40 letras.');
    if (listFamilies(guild.id).some((x) => x.id !== f.id && x.name.toLowerCase() === n.toLowerCase())) fail(`Já existe uma família chamada **${n}**.`);
    f.name = n;
  }
  if (emoji !== undefined) f.emoji = cleanEmoji(guild, emoji) || f.emoji;
  if (color !== undefined && cleanColor(color)) f.color = cleanColor(color);
  if (description !== undefined) f.description = String(description ?? '').slice(0, 200);
  if (max !== undefined) f.max = Math.min(100, Math.max(1, Number(max) || f.max));
  save(guild.id, f);
  const role = f.roleId ? guild.roles?.cache.get(f.roleId) : null;
  if (role) await role.edit({ name: famPlainLabel(f).slice(0, 100), color: famColor(f) }).catch(() => null);
  const ch = f.channelId ? guild.channels?.cache.get(f.channelId) : null;
  if (ch) await ch.setName(famPlainLabel(f).slice(0, 100)).catch(() => null);
  return f;
}

export async function deleteFamily(guild, f, by = null) {
  f = getFamily(guild.id, f.id) ?? fail('Essa família não existe mais.');
  for (const id of [f.ownerId, ...f.members]) updateMember(guild.id, id, (d) => void (d.familyId === f.id && (d.familyId = null)));
  if (f.roleId) await guild.roles?.cache.get(f.roleId)?.delete(`Família ${f.name} apagada`).catch(() => null);
  if (f.channelId) await guild.channels?.cache.get(f.channelId)?.delete(`Família ${f.name} apagada`).catch(() => null);
  deleteState(guild.id, KEY(f.id));
  await log(guild, '🗑️ Família apagada', `**${famLabel(f)}** (dona <@${f.ownerId}>, ${f.members.length} membro(s))${by ? `\n**Por:** <@${by}>` : ''}`, f);
  return true;
}

/** Linha do /perfil. */
export function familyLine(guildId, userId) {
  const f = familyOf(guildId, userId);
  return f ? `${emojiText(f.emoji, '🏠')} Família **${f.name}** · ${ROLE_LABEL[roleIn(f, userId)].toLowerCase()}` : null;
}

// ── formato antigo (lista "family" no membro) → famílias ──
const migrated = new Set();
function migrateLegacy(guildId) {
  if (migrated.has(guildId)) return;
  migrated.add(guildId);
  for (const { userId, data } of allMembers(guildId)) {
    if (!data.family?.length) continue;
    const members = data.family.filter((id) => !getMember(guildId, id).familyId && id !== userId);
    const f = {
      id: randomBytes(4).toString('hex'),
      name: `Família ${userId.slice(-4)}`,
      emoji: '🏠',
      color: '#ec4899',
      description: '',
      ownerId: userId,
      coOwners: [],
      members,
      max: Math.max(famCfg(guildId).max, members.length),
      roleId: null,
      channelId: null,
      createdAt: Date.now(),
      createdBy: null,
    };
    if (!data.familyId) {
      save(guildId, f);
      for (const id of [userId, ...members]) updateMember(guildId, id, (d) => void (d.familyId = f.id));
    }
    updateMember(guildId, userId, (d) => void (d.family = []));
  }
}
