// Executa ações agendadas: fim de mute, fim de mute em call e expiração de VIP.
import { dueTimers, deleteTimerById, addTimer, getGuildConfig, getMember, purgeSessions } from '../db/database.js';
import { revokeVip, warnVip } from '../lib/vip.js';
import { modAction } from '../lib/moderation.js';
import { log } from '../lib/logger.js';
import { endRaid, unlockGuild } from './protection.js';
import { card, COLORS } from '../lib/ui.js';
import { expireStory } from './instagram.js';
import { withGuild } from '../lib/emojis.js';
import { systemOfTimer } from '../lib/systems.js';
import { expireItem } from './shop.js';
import { endAbsence } from './staffpro.js';

async function runTimer(client, t) {
  const guild = client.guilds.cache.get(t.guild_id);
  if (!guild) return;
  switch (t.type) {
    case 'unmute': {
      const roleId = getGuildConfig(guild.id).moderation.muteRoleId;
      const member = await guild.members.fetch(t.user_id).catch(() => null);
      if (member && roleId && member.roles.cache.has(roleId)) {
        await member.roles.remove(roleId, 'Mute expirou').catch(() => null);
        await modAction(guild, { action: 'unmute', user: member.user, moderator: client.user, reason: 'Tempo de mute acabou', record: false });
      }
      break;
    }
    case 'unmutecall': {
      const member = await guild.members.fetch(t.user_id).catch(() => null);
      if (!member) break;
      if (member.voice.channelId) {
        await member.voice.setMute(false, 'Mute em call expirou').catch(() => null);
      } else if ((t.data.retries ?? 0) < 720) {
        // fora da call: tenta de novo em 2 minutos (o mute do servidor persiste ao reentrar)
        addTimer({ guildId: guild.id, userId: t.user_id, type: 'unmutecall', runAt: Date.now() + 120_000, data: { retries: (t.data.retries ?? 0) + 1 } });
      }
      break;
    }
    case 'vip-expire': {
      // um VIP estendido pode ter deixado um timer antigo para trás
      const data = getMember(guild.id, t.user_id);
      if (data.vip && data.vip.expiresAt > Date.now() + 60_000) break;
      await revokeVip(guild, t.user_id, 'VIP expirou');
      break;
    }
    case 'vip-warn':
      await warnVip(guild, t.user_id);
      break;
    case 'shop-expire':
      await expireItem(guild, t.data);
      break;
    case 'absence-end':
      await endAbsence(guild, t.user_id);
      break;
    case 'story-expire':
      await expireStory(guild, t.data.messageId);
      break;
    case 'raid-end':
      await endRaid(guild);
      break;
    case 'lockdown-end':
      await unlockGuild(guild);
      break;
    case 'captcha-timeout': {
      const c = getGuildConfig(guild.id).protection.captcha;
      const member = await guild.members.fetch(t.user_id).catch(() => null);
      if (member && c.enabled && c.unverifiedRoleId && member.roles.cache.has(c.unverifiedRoleId) && member.kickable) {
        await member.send(card({ body: `Você não concluiu a verificação de **${guild.name}** a tempo. Pode entrar de novo quando quiser.`, color: COLORS.warning })).catch(() => null);
        await member.kick('Não fez o captcha a tempo').catch(() => null);
      }
      break;
    }
    default:
      break;
  }
}

export function startScheduler(client) {
  const tick = async () => {
    for (const t of dueTimers()) {
      deleteTimerById(t.id);
      await withGuild(t.guild_id, () => runTimer(client, t), systemOfTimer(t.type)).catch((err) => log.error('timer', t.type, err));
    }
  };
  setInterval(tick, 20_000).unref();
  setInterval(purgeSessions, 3_600_000).unref();
  tick();
}
