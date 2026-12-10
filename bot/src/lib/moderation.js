import { PermissionFlagsBits } from 'discord.js';
import { getGuildConfig, updateGuildConfig, addInfraction, listInfractions, countModeratorActions } from '../db/database.js';
import { sendLog } from './logger.js';
import { card, COLORS } from './ui.js';
import { formatDuration, ts, hasAnyRole, isAdmin } from './util.js';
import { E } from './emojis.js';

// o emoji é lido na hora (getter) porque os emojis próprios carregam depois do bot ligar
// a cor também é lida na hora: cada servidor escolhe as suas no painel → Cores
const meta = (label, emojiKey, colorKey) => ({ label, get color() { return COLORS[colorKey]; }, get emoji() { return E[emojiKey]; } });
export const ACTION_META = {
  ban: meta('Banimento', 'ban', 'danger'),
  unban: meta('Desbanimento', 'unban', 'success'),
  kick: meta('Expulsão', 'kick', 'warning'),
  timeout: meta('Castigo', 'timeout', 'warning'),
  untimeout: meta('Castigo removido', 'untimeout', 'success'),
  mute: meta('Mute', 'mute', 'warning'),
  unmute: meta('Desmute', 'unmute', 'success'),
  mutecall: meta('Mute em call', 'mutecall', 'warning'),
  unmutecall: meta('Desmute em call', 'unmute', 'success'),
  advertence: meta('Advertência', 'advertence', 'warning'),
  unadvertence: meta('Advertência removida', 'ok', 'success'),
  warn: meta('Alerta', 'warn', 'info'),
  automod: meta('Proteção automática', 'automod', 'danger'),
};

/** Lê o motivo respeitando a opção "motivo obrigatório" da dashboard. */
export function getReason(interaction, name = 'motivo') {
  const reason = interaction.options.getString(name)?.trim();
  if (!reason && getGuildConfig(interaction.guildId).moderation.requireReason) return { error: 'Este servidor exige um motivo para punições.' };
  return { reason: reason || 'Sem motivo informado' };
}

export async function notifyUser(user, guild, action, { reason, moderator, duration } = {}) {
  if (!getGuildConfig(guild.id).moderation.dmOnPunish || user.bot) return false;
  const meta = ACTION_META[action] ?? { label: action, emoji: '📌', color: COLORS.brand };
  const lines = [`Você recebeu uma ação de **${meta.label.toLowerCase()}** em **${guild.name}**.`, `**Motivo:** ${reason ?? 'Sem motivo informado'}`];
  if (duration) lines.push(`**Duração:** ${formatDuration(duration)} (até ${ts(Date.now() + duration, 'f')})`);
  if (moderator) lines.push(`**Staff:** ${moderator.username}`);
  return user
    .send(card({ title: `${meta.emoji} ${meta.label}`, body: lines.join('\n'), color: meta.color, thumbnail: guild.iconURL() ?? undefined }))
    .then(() => true)
    .catch(() => false);
}

export async function modAction(guild, { action, user, moderator, reason, duration, extra, record = true, expiresAt = null }) {
  const meta = ACTION_META[action] ?? { label: action, emoji: '📌', color: COLORS.brand };
  let caseId = null;
  if (record) caseId = addInfraction({ guildId: guild.id, userId: user.id, moderatorId: moderator?.id, type: action, reason, expiresAt });
  const body = [
    `**Membro:** <@${user.id}> (\`${user.id}\`)`,
    moderator ? `**Staff:** <@${moderator.id}>` : null,
    `**Motivo:** ${reason ?? 'Sem motivo informado'}`,
    duration ? `**Duração:** ${formatDuration(duration)}` : null,
    extra ?? null,
    caseId ? `-# Caso #${caseId}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  await sendLog(guild, 'moderation', { title: `${meta.emoji} ${meta.label}`, body, color: meta.color, thumbnail: user.displayAvatarURL?.() });
  return caseId;
}

export const MUTE_DENY = {
  SendMessages: false,
  SendMessagesInThreads: false,
  CreatePublicThreads: false,
  CreatePrivateThreads: false,
  AddReactions: false,
  Speak: false,
};

/** Garante que exista o cargo de mute e retorna-o. */
export async function ensureMuteRole(guild) {
  const cfg = getGuildConfig(guild.id);
  let role = cfg.moderation.muteRoleId ? guild.roles.cache.get(cfg.moderation.muteRoleId) : null;
  if (role) return role;
  role = await guild.roles.create({ name: 'Mutado', color: 0x4b5563, permissions: [], reason: 'Cargo de mute criado automaticamente' });
  updateGuildConfig(guild.id, (c) => {
    c.moderation.muteRoleId = role.id;
  });
  for (const channel of guild.channels.cache.values()) {
    if (channel.isThread() || !channel.permissionOverwrites) continue;
    await channel.permissionOverwrites.edit(role, MUTE_DENY, { reason: 'Configurando cargo de mute' }).catch(() => null);
  }
  return role;
}

export async function applyMuteOverwrite(channel) {
  const cfg = getGuildConfig(channel.guild.id);
  if (!cfg.moderation.muteRoleId || !channel.permissionOverwrites || channel.isThread?.()) return;
  await channel.permissionOverwrites.edit(cfg.moderation.muteRoleId, MUTE_DENY).catch(() => null);
}

/** Aplica uma advertência e a escalada configurada (cargos por nível + ação final). */
export async function applyAdvertence(guild, member, moderator, reason) {
  const cfg = getGuildConfig(guild.id).moderation.advertence;
  const caseId = await modAction(guild, { action: 'advertence', user: member.user, moderator, reason });
  const count = listInfractions(guild.id, member.id, 'advertence', true).length;
  const roles = cfg.roles.filter((id) => guild.roles.cache.has(id));
  if (roles.length) {
    const target = roles[Math.min(count, roles.length) - 1];
    const remove = roles.filter((r) => r !== target && member.roles.cache.has(r));
    if (remove.length) await member.roles.remove(remove, 'Escalada de advertências').catch(() => null);
    if (target) await member.roles.add(target, `Advertência ${count}`).catch(() => null);
  }
  let consequence = null;
  if (cfg.max > 0 && count >= cfg.max && cfg.action !== 'none') {
    const why = `Atingiu ${count} advertências`;
    try {
      if (cfg.action === 'ban' && member.bannable) {
        await notifyUser(member.user, guild, 'ban', { reason: why, moderator });
        await member.ban({ reason: why });
        consequence = 'banido';
      } else if (cfg.action === 'kick' && member.kickable) {
        await notifyUser(member.user, guild, 'kick', { reason: why, moderator });
        await member.kick(why);
        consequence = 'expulso';
      } else if (cfg.action === 'timeout' && member.moderatable) {
        const dur = Math.min(cfg.timeoutMinutes, 40320) * 60_000;
        await member.timeout(dur, why);
        consequence = `castigado por ${formatDuration(dur)}`;
      }
      if (consequence) await modAction(guild, { action: cfg.action === 'timeout' ? 'timeout' : cfg.action, user: member.user, moderator, reason: why });
    } catch {
      consequence = null;
    }
  }
  return { caseId, count, consequence, max: cfg.max };
}

export const hasModPerm = (member, perm) => member.permissions.has(perm) || member.permissions.has(PermissionFlagsBits.Administrator);

// ── permissões de moderação por cargo (dashboard → Moderação → Permissões por cargo) ──
/** Comandos que entram na tabela de permissões (o painel mostra os mesmos, em grupos). */
export const MOD_COMMANDS = new Set([
  'ban', 'unban', 'kick', 'castigar', 'removecastigo', 'mute', 'unmute', 'mutecall', 'unmutecall',
  'warn', 'advertence', 'removeadvertence', 'advertencias', 'quarentena', 'removequarentena',
  'clear', 'lock', 'unlock', 'slowmode', 'nuke', 'addrole', 'removerole', 'grole',
  'unbanall', 'lockdown', 'limparraid', 'scan',
]);
const MOD_ALIAS = { bangif: 'ban' }; // o GIF de ban segue a permissão de banir
export const modCommandName = (name) => MOD_ALIAS[name] ?? name;

const fullModAccess = (member, cfg) =>
  isAdmin(member) || member.permissions.has(PermissionFlagsBits.ManageGuild) || hasAnyRole(member, [...cfg.moderation.modRoles, ...cfg.staff.adminRoles]);

/**
 * Regras dos cargos do membro. null = sem restrição (dono, Gerenciar servidor, cargo de acesso total
 * ou nenhum cargo configurado na tabela).
 */
export function modRulesOf(member) {
  if (!member?.guild) return null;
  const cfg = getGuildConfig(member.guild.id);
  const rules = (cfg.moderation.roleRules ?? []).filter((r) => r.roleId && member.roles.cache.has(r.roleId));
  if (!rules.length || fullModAccess(member, cfg)) return null;
  return rules;
}

/** Limite do cargo para um comando (o mais generoso entre os cargos que liberam o comando; 0 = sem limite). */
export function modLimit(member, command, key) {
  const rules = modRulesOf(member)?.filter((r) => r.commands.includes(command));
  if (!rules?.length) return 0;
  return rules.some((r) => !Number(r[key])) ? 0 : Math.max(...rules.map((r) => Number(r[key])));
}

/** Bans e expulsões por dia (conta as últimas 24h). Retorna a mensagem de erro ou null. */
export function dailyLimitError(member, type) {
  const key = type === 'ban' ? 'banPerDay' : 'kickPerDay';
  const max = modLimit(member, type, key);
  if (!max) return null;
  const used = countModeratorActions(member.guild.id, member.id, type, Date.now() - 86_400_000);
  if (used < max) return null;
  return `Seu cargo pode ${type === 'ban' ? 'banir' : 'expulsar'} até **${max}** por dia e você já usou ${used} nas últimas 24h.`;
}

/** Tempo máximo de castigo/mute do cargo. Retorna a mensagem de erro ou null. */
export function durationLimitError(member, command, durationMs) {
  const key = command === 'castigar' ? 'maxTimeoutMinutes' : 'maxMuteMinutes';
  const max = modLimit(member, command, key);
  if (!max) return null;
  if (!durationMs) return `Seu cargo precisa informar um tempo (máximo ${formatDuration(max * 60_000)}).`;
  if (durationMs > max * 60_000) return `Seu cargo pode usar \`/${command}\` por no máximo **${formatDuration(max * 60_000)}**.`;
  return null;
}

export function durationChoices(focused) {
  const presets = ['5m', '10m', '30m', '1h', '6h', '12h', '1d', '3d', '7d', '14d', '28d'];
  const q = String(focused ?? '').toLowerCase();
  return presets.filter((p) => p.startsWith(q) || !q).map((p) => ({ name: p, value: p }));
}
