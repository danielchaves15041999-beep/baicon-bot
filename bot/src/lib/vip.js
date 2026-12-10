import { ChannelType, PermissionFlagsBits, Routes } from 'discord.js';
import { getGuildConfig, getMember, updateMember, addTimer, removeTimer } from '../db/database.js';
import { VIP_PERMS } from '../db/defaults.js';
import { setVoiceStatus } from './appearance.js';
import { sendLog } from './logger.js';
import { COLORS, card } from './ui.js';
import { ts } from './util.js';
import { emojiText, emojiPlain } from './emojis.js';

const DAY = 86_400_000;
const SET_VOICE_CHANNEL_STATUS = 1n << 48n; // permissão nova (status de canal de voz)

// usado só se o servidor apagar todos os níveis
const FALLBACK_TIER = {
  id: 'vip', name: 'VIP', emoji: '💎', color: '#ec4899', roleId: null, days: 30, createTag: true, createChannel: true, allowGradient: true,
  maxTagMembers: 5, maxChannelMembers: 10, familyCreate: false, familyMax: 0, dailyBonus: 0, perks: '', ...VIP_PERMS,
};

export const isVipActive = (data) => !!data.vip && data.vip.expiresAt > Date.now();

/** Nível VIP ativo de alguém (com as permissões), ou null. */
export function activeTier(guildId, userId) {
  const data = getMember(guildId, userId);
  return isVipActive(data) ? tierOf(guildId, data.vip) : null;
}
/** Lista legível das permissões extras de um nível (para o /vip, /vips e o painel). */
export function permLines(t) {
  const out = [];
  if (t.workBonus > 0) out.push(`+${t.workBonus}% no /trabalhar`);
  if (t.storeDiscount > 0) out.push(`${t.storeDiscount}% de desconto na loja`);
  if (t.repCooldownHours > 0) out.push(`/rep a cada ${t.repCooldownHours} h`);
  if (t.firstLadies > 0) out.push(`${t.firstLadies} ${t.firstLadies === 1 ? 'vaga' : 'vagas'} de primeira dama`);
  if (t.instaFeed) out.push('Posta no Instagram');
  if (t.instaStories) out.push('Posta stories');
  if (t.instaVerified) out.push('Selo de verificado no Instagram');
  if (t.bypassAutomod) out.push('Os filtros de chat não pegam');
  if (t.channelPrivate && t.createChannel) out.push('Canal de voz escondido');
  if (t.commands?.length) out.push(`Libera ${t.commands.map((c) => `/${c}`).join(' ')}`);
  return out;
}

/** Valor de uma permissão do nível VIP da pessoa (null se não for VIP). */
export const vipPerm = (guildId, userId, key) => activeTier(guildId, userId)?.[key] ?? null;

export const tierList = (guildId) => {
  const tiers = getGuildConfig(guildId).vip.tiers.filter((t) => t.id && t.name);
  return tiers.length ? tiers : [FALLBACK_TIER];
};
export const tierById = (guildId, id) => tierList(guildId).find((t) => t.id === id) ?? null;
export const defaultTier = (guildId) => tierById(guildId, getGuildConfig(guildId).vip.defaultTierId) ?? tierList(guildId)[0];
/** Nível de um VIP (VIPs antigos, sem nível, usam o nível padrão). */
export const tierOf = (guildId, vip) => (vip ? (tierById(guildId, vip.tierId) ?? defaultTier(guildId)) : null);
/** Emoji do nível em mensagens (aceita emoji do pacote, do servidor ou comum). */
export const tierEmoji = (t) => emojiText(t?.emoji, '💎');
export const tierLabel = (t) => `${emojiText(t.emoji) ? `${emojiText(t.emoji)} ` : ''}${t.name}`;
/** Versão sem emoji próprio — para nomes de cargo/canal e listas de opções. */
export const tierPlainLabel = (t) => `${emojiPlain(t.emoji) ? `${emojiPlain(t.emoji)} ` : ''}${t.name}`;
export const tierColor = (t) => {
  const n = parseInt(String(t?.color ?? '').replace('#', ''), 16);
  return Number.isFinite(n) ? n : COLORS.pink;
};
export const perksOf = (t) => String(t.perks ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

/** Bônus do /daily (%) do membro, conforme o nível VIP. */
export function vipDailyBonus(guildId, data) {
  if (!isVipActive(data)) return null;
  const t = tierOf(guildId, data.vip);
  return t.dailyBonus > 0 ? { pct: t.dailyBonus, tier: t } : null;
}

function scheduleTimers(guildId, userId, expiresAt) {
  removeTimer(guildId, userId, 'vip-expire');
  removeTimer(guildId, userId, 'vip-warn');
  addTimer({ guildId, userId, type: 'vip-expire', runAt: expiresAt });
  const warnDays = getGuildConfig(guildId).vip.warnDays;
  const warnAt = expiresAt - warnDays * DAY;
  if (warnDays > 0 && warnAt > Date.now()) addTimer({ guildId, userId, type: 'vip-warn', runAt: warnAt });
}

/**
 * Concede, estende ou muda o nível do VIP.
 * @param {{ days?: number|null, tierId?: string|null, staff?: object }} opts days null = dias padrão do nível; 0 = só muda o nível
 */
export async function grantVip(guild, member, { days = null, tierId = null, staff = null } = {}) {
  const cfg = getGuildConfig(guild.id).vip;
  const data = getMember(guild.id, member.id);
  const active = isVipActive(data);
  const prevTier = active ? tierOf(guild.id, data.vip) : null;
  const tier = (tierId && tierById(guild.id, tierId)) || prevTier || defaultTier(guild.id);
  const addDays = days ?? tier.days;
  const base = active ? data.vip.expiresAt : Date.now();
  const expiresAt = base + Math.max(0, addDays) * DAY;
  const vip = {
    ...(data.vip ?? {}),
    tierId: tier.id,
    expiresAt,
    since: active ? data.vip.since : Date.now(),
    tagMembers: data.vip?.tagMembers ?? [],
    channelMembers: data.vip?.channelMembers ?? [],
  };
  const reason = `VIP ${tier.name} por ${staff?.username ?? 'sistema'}`;

  // cargos: geral + do nível (tira o do nível anterior)
  if (cfg.vipRoleId) await member.roles.add(cfg.vipRoleId, reason).catch(() => null);
  for (const t of tierList(guild.id)) if (t.roleId && t.id !== tier.id && member.roles.cache.has(t.roleId)) await member.roles.remove(t.roleId, reason).catch(() => null);
  if (tier.roleId) await member.roles.add(tier.roleId, reason).catch(() => null);

  // tag pessoal
  const tag = guild.roles.cache.get(vip.roleId);
  if (tier.createTag && !tag) {
    const anchor = cfg.tagAnchorRoleId ? guild.roles.cache.get(cfg.tagAnchorRoleId) : null;
    const role = await guild.roles
      .create({ name: `${emojiPlain(tier.emoji, '✦')} ${member.displayName}`.slice(0, 100), color: tierColor(tier), permissions: [], mentionable: false, position: anchor ? anchor.position : undefined, reason })
      .catch(() => null);
    if (role) {
      vip.roleId = role.id;
      await member.roles.add(role, reason).catch(() => null);
    }
  } else if (!tier.createTag && tag) {
    // o nível novo não tem tag: tira (ou apaga) a que existia
    if (cfg.deleteOnExpire) await tag.delete(reason).catch(() => null);
    else await member.roles.remove(tag, reason).catch(() => null);
    vip.roleId = null;
    vip.tagMembers = [];
  }

  // canal de voz
  const voice = guild.channels.cache.get(vip.channelId);
  if (tier.createChannel && !voice) {
    const parent = cfg.channelsCategoryId && guild.channels.cache.get(cfg.channelsCategoryId)?.type === ChannelType.GuildCategory ? cfg.channelsCategoryId : null;
    const channel = await guild.channels
      .create({
        name: `${emojiPlain(tier.emoji, '💎')} ${member.displayName}`.slice(0, 100),
        type: ChannelType.GuildVoice,
        parent,
        reason,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: tier.channelPrivate ? [PermissionFlagsBits.Connect, PermissionFlagsBits.ViewChannel] : [PermissionFlagsBits.Connect] },
          {
            id: member.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.Stream, PermissionFlagsBits.MuteMembers, PermissionFlagsBits.MoveMembers, SET_VOICE_CHANNEL_STATUS],
          },
          { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels] },
        ],
      })
      .catch(() => null);
    if (channel) {
      vip.channelId = channel.id;
      if (cfg.voiceStatus) await setVoiceStatus(channel, `${emojiPlain(tier.emoji, '💎')} Canal ${tier.name} de ${member.displayName}`);
    }
  } else if (tier.createChannel && voice) {
    // mudou de nível: o canal fica visível ou escondido conforme o nível novo
    await voice.permissionOverwrites.edit(guild.roles.everyone, { Connect: false, ViewChannel: tier.channelPrivate ? false : null }, { reason }).catch(() => null);
  } else if (!tier.createChannel && voice) {
    await voice.delete(reason).catch(() => null);
    vip.channelId = null;
    vip.channelMembers = [];
  }

  updateMember(guild.id, member.id, (d) => {
    d.vip = vip;
  });
  scheduleTimers(guild.id, member.id, expiresAt);

  const what = !active ? 'concedido' : prevTier.id !== tier.id ? `mudou de ${tierLabel(prevTier)} para ${tierLabel(tier)}` : 'estendido';
  await sendLog(guild, 'vip', {
    title: `💎 VIP ${what}`,
    body: `**Membro:** ${member}\n**Nível:** ${tierLabel(tier)}\n**Dias somados:** ${addDays}\n**Expira:** ${ts(expiresAt, 'f')}${staff ? `\n**Por:** <@${staff.id}>` : ''}`,
    color: tierColor(tier),
    thumbnail: member.displayAvatarURL(),
  });
  if (cfg.announceChannelId && (!active || prevTier.id !== tier.id)) {
    const ch = guild.channels.cache.get(cfg.announceChannelId);
    if (ch?.isTextBased?.())
      await ch
        .send(card({ title: `${tierEmoji(tier)} Novo VIP ${tier.name}!`, body: `${member} agora é **VIP ${tier.name}**. Obrigado pelo apoio! 💜`, color: tierColor(tier), thumbnail: member.displayAvatarURL(), mentions: [member.id] }))
        .catch(() => null);
  }
  return { ...vip, tier, previousTier: prevTier, action: !active ? 'new' : prevTier.id !== tier.id ? 'tier' : 'extend' };
}

/** Remove o VIP (expiração ou manual). */
export async function revokeVip(guild, userId, reasonText = 'VIP expirado') {
  const cfg = getGuildConfig(guild.id).vip;
  const data = getMember(guild.id, userId);
  const vip = data.vip;
  removeTimer(guild.id, userId, 'vip-expire');
  removeTimer(guild.id, userId, 'vip-warn');
  if (!vip) return false;
  const tier = tierOf(guild.id, vip);
  const member = await guild.members.fetch(userId).catch(() => null);
  if (member) {
    if (cfg.vipRoleId) await member.roles.remove(cfg.vipRoleId, reasonText).catch(() => null);
    for (const t of tierList(guild.id)) if (t.roleId && member.roles.cache.has(t.roleId)) await member.roles.remove(t.roleId, reasonText).catch(() => null);
  }
  if (vip.roleId) {
    const role = guild.roles.cache.get(vip.roleId);
    if (role) {
      if (cfg.deleteOnExpire) await role.delete(reasonText).catch(() => null);
      else if (member) await member.roles.remove(role, reasonText).catch(() => null);
    }
  }
  if (vip.channelId && cfg.deleteOnExpire) await guild.channels.cache.get(vip.channelId)?.delete(reasonText).catch(() => null);
  updateMember(guild.id, userId, (d) => {
    d.vip = null;
  });
  if (member) await member.send(card({ title: `${tierEmoji(tier)} Seu VIP ${tier.name} terminou`, body: `Seu VIP em **${guild.name}** chegou ao fim. Obrigado pelo apoio! 💜`, color: tierColor(tier) })).catch(() => null);
  await sendLog(guild, 'vip', { title: '💎 VIP removido', body: `**Membro:** <@${userId}>\n**Nível:** ${tierLabel(tier)}\n**Motivo:** ${reasonText}`, color: COLORS.danger });
  return true;
}

/** Aviso por DM alguns dias antes de acabar. */
export async function warnVip(guild, userId) {
  const data = getMember(guild.id, userId);
  if (!isVipActive(data)) return;
  const tier = tierOf(guild.id, data.vip);
  const member = await guild.members.fetch(userId).catch(() => null);
  await member
    ?.send(card({ title: `${tierEmoji(tier)} Seu VIP ${tier.name} está acabando`, body: `Seu VIP em **${guild.name}** termina ${ts(data.vip.expiresAt)} (${ts(data.vip.expiresAt, 'f')}).\nFale com a staff para renovar.`, color: tierColor(tier) }))
    .catch(() => null);
}

/** Edita a tag VIP; tenta gradiente (cores aprimoradas) e cai para cor sólida se o servidor não suportar. */
export async function editVipTag(guild, roleId, { name, color, secondary, iconDataUri }) {
  const body = {};
  if (name) body.name = name.slice(0, 100);
  if (iconDataUri && guild.features.includes('ROLE_ICONS')) body.icon = iconDataUri;
  const primary = color != null ? color : undefined;
  if (primary !== undefined && secondary != null && guild.features.includes('ENHANCED_ROLE_COLORS')) {
    body.colors = { primary_color: primary, secondary_color: secondary, tertiary_color: null };
  } else if (primary !== undefined) body.color = primary;
  try {
    return await guild.client.rest.patch(Routes.guildRole(guild.id, roleId), { body, reason: 'Tag VIP editada' });
  } catch (err) {
    if (body.colors) {
      delete body.colors;
      body.color = primary;
      return guild.client.rest.patch(Routes.guildRole(guild.id, roleId), { body, reason: 'Tag VIP editada' });
    }
    throw err;
  }
}
