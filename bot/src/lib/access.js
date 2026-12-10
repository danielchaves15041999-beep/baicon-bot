import { PermissionFlagsBits } from 'discord.js';
import { getGuildConfig } from '../db/database.js';
import { isOwner } from '../config.js';
import { hasAnyRole, isAdmin } from './util.js';
import { activeTier as vipTier } from './vip.js';
import { MOD_COMMANDS, modCommandName, modRulesOf } from './moderation.js';

export const LEVEL_LABEL = {
  everyone: 'Todos',
  staff: 'Staff',
  mod: 'Moderação',
  admin: 'Administração',
  vip: 'Gerente de VIP',
  partnership: 'Gerente de parcerias',
  announcer: 'Anunciante',
  verifier: 'Verificador',
  owner: 'Dono do bot',
};

const manageGuild = (m) => isAdmin(m) || m.permissions.has(PermissionFlagsBits.ManageGuild);

/**
 * Pode verificar membros (/verificar e pedidos do painel)? Cargos e pessoas escolhidos em
 * Verificação por foto; sem ninguém escolhido, a staff. Administração sempre pode.
 */
export function isVerifier(member) {
  if (!member?.guild) return false;
  const cfg = getGuildConfig(member.guild.id);
  if (manageGuild(member) || hasAnyRole(member, cfg.staff.adminRoles)) return true;
  const v = cfg.staff.verify;
  const roles = v.verifierRoles ?? [];
  const users = v.verifierUsers ?? [];
  if (roles.length || users.length) return users.includes(member.id) || hasAnyRole(member, roles);
  return hasAnyRole(member, [...cfg.staff.staffRoles, ...cfg.moderation.modRoles]);
}

/** Verifica um nível de acesso para um membro. */
export function hasLevel(member, level, perm = null) {
  if (!member) return false;
  const cfg = getGuildConfig(member.guild.id);
  switch (level) {
    case 'everyone':
      return true;
    case 'owner':
      return isOwner(member.id);
    case 'admin':
      return manageGuild(member) || hasAnyRole(member, cfg.staff.adminRoles);
    case 'mod':
      return (
        manageGuild(member) ||
        (perm != null && member.permissions.has(perm)) ||
        hasAnyRole(member, [...cfg.moderation.modRoles, ...cfg.staff.adminRoles])
      );
    case 'staff':
      return (
        manageGuild(member) ||
        hasAnyRole(member, [...cfg.staff.staffRoles, ...cfg.staff.adminRoles, ...cfg.moderation.modRoles])
      );
    case 'vip':
      return manageGuild(member) || hasAnyRole(member, cfg.vip.managerRoles);
    case 'partnership':
      return manageGuild(member) || hasAnyRole(member, cfg.partnership.managerRoles);
    case 'announcer':
      return manageGuild(member) || hasAnyRole(member, cfg.announcements.managerRoles);
    case 'verifier':
      return isVerifier(member);
    default:
      return false;
  }
}

const list = (dict, name) => (Array.isArray(dict?.[name]) ? dict[name] : []);
const cooldowns = new Map(); // guild:comando:usuário → último uso

/**
 * Checa se o comando pode ser usado aqui. Retorna null (ok) ou uma mensagem de erro.
 * Ordem (tudo configurável na dashboard → Comandos):
 *  1. desativado · 2. canais (gerais e do comando) · 3. liberado explicitamente (cargo, nível VIP ou
 *  tabela de moderação por cargo) → 4. bloqueado para o cargo · 5. "só estes cargos" · 6. nível padrão
 *  do comando · 7. tempo de espera.
 * Quem tem Gerenciar servidor passa por tudo. Cargos "livres" ignoram canais e tempo de espera.
 */
export function checkCommandAccess(interaction, command) {
  const { member, guild, channelId } = interaction;
  if (!guild) return command.dm ? null : 'Este comando só funciona em servidores.';
  const cfg = getGuildConfig(guild.id);
  const c = cfg.commands;
  const name = command.data.name;
  const admin = manageGuild(member);

  if (command.level === 'owner') return isOwner(member.id) ? null : 'Apenas os desenvolvedores do bot podem usar este comando.';
  if (c.disabled.includes(name)) return 'Este comando foi desativado neste servidor pela dashboard.';
  if (admin) return null;
  const free = hasAnyRole(member, c.bypassRoles ?? []);

  if (!free) {
    const parentId = interaction.channel?.parentId;
    const inList = (ids) => ids.includes(channelId) || (parentId && ids.includes(parentId));
    if (inList(c.blockedChannels)) return 'Comandos estão bloqueados neste canal.';
    const own = list(c.channels, name);
    if (own.length) {
      if (!inList(own)) return `Use \`/${name}\` em: ${own.map((id) => `<#${id}>`).join(', ')}`;
    } else if (c.allowedChannels.length && !inList(c.allowedChannels)) return `Use comandos em: ${c.allowedChannels.map((id) => `<#${id}>`).join(', ')}`;
  }

  const only = list(c.roles, name);
  const allow = list(c.allow, name);
  const tier = vipTier(guild.id, member.id);
  let explicit = hasAnyRole(member, [...only, ...allow]) || !!tier?.commands?.includes(name);
  // tabela de moderação: quem tem um cargo da tabela só usa os comandos marcados para ele
  const modName = modCommandName(name);
  if (!explicit && MOD_COMMANDS.has(modName)) {
    const rules = modRulesOf(member);
    // "Cargos com acesso total" usam todos os comandos da tabela (inclusive nuke e lockdown)
    if (hasAnyRole(member, cfg.moderation.modRoles)) explicit = true;
    else if (rules) {
      if (!rules.some((r) => r.commands.includes(modName))) return `Seu cargo não pode usar \`/${name}\`. Isso é escolhido em Moderação → Permissões por cargo.`;
      explicit = true;
    }
  }
  if (!explicit) {
    const denied = list(c.deny, name);
    if (denied.length && hasAnyRole(member, denied)) return 'Seu cargo não tem permissão para usar este comando.';
    if (only.length) return 'Você não tem um dos cargos autorizados a usar este comando.';
    if (!hasLevel(member, command.level ?? 'everyone', command.perm ?? null)) return `Você precisa de acesso **${LEVEL_LABEL[command.level] ?? command.level}** para usar este comando.`;
  }

  const wait = Number(c.cooldowns?.[name]) || 0;
  if (wait > 0 && !free) {
    const key = `${guild.id}:${name}:${member.id}`;
    const last = cooldowns.get(key) ?? 0;
    if (Date.now() - last < wait * 1000) return `Espere <t:${Math.ceil((last + wait * 1000) / 1000)}:R> para usar \`/${name}\` de novo.`;
    cooldowns.set(key, Date.now());
  }
  return null;
}
