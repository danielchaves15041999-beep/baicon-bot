// Perfil do bot por servidor (avatar, banner, bio e apelido) — recurso novo da API:
// PATCH /guilds/{guild.id}/members/@me aceita nick, avatar, banner e bio.
import { Routes } from 'discord.js';

/**
 * @param {import('discord.js').Guild} guild
 * @param {{nick?: string|null, avatar?: string|null, banner?: string|null, bio?: string|null}} changes
 *   avatar/banner: data URI (data:image/png;base64,...) ou null para remover
 */
export async function editBotProfile(guild, changes) {
  const body = {};
  for (const key of ['nick', 'avatar', 'banner', 'bio']) if (key in changes) body[key] = changes[key];
  if (!Object.keys(body).length) return null;
  return guild.client.rest.patch(Routes.guildMember(guild.id, '@me'), { body, reason: 'Aparência alterada' });
}

export function botProfile(guild) {
  const me = guild.members.me;
  return {
    nick: me?.nickname ?? null,
    username: guild.client.user.username,
    avatar: me?.avatar ? me.displayAvatarURL({ size: 256 }) : null,
    defaultAvatar: guild.client.user.displayAvatarURL({ size: 256 }),
    banner: me?.banner ? me.bannerURL?.({ size: 1024 }) ?? null : null,
  };
}

/** Define o status (texto) de um canal de voz — PUT /channels/{id}/voice-status */
export async function setVoiceStatus(channel, status) {
  if (!channel?.isVoiceBased?.()) return null;
  return channel.client.rest
    .put(`/channels/${channel.id}/voice-status`, { body: { status: status ? String(status).slice(0, 500) : null } })
    .catch(() => null);
}
