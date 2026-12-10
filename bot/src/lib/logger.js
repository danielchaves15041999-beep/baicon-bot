import { getGuildConfig } from '../db/database.js';
import { card, COLORS } from './ui.js';
import { ts } from './util.js';

/**
 * Envia um registro para o canal de logs configurado na dashboard.
 * @param {import('discord.js').Guild} guild
 * @param {'moderation'|'messages'|'members'|'voice'|'staff'|'economy'|'vip'} type
 */
export async function sendLog(guild, type, payload, channelOverride = null) {
  if (!guild) return;
  const cfg = getGuildConfig(guild.id);
  const channelId = channelOverride || cfg.logs[type];
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel?.isTextBased?.()) return;
  const { title, body, color = COLORS.brand, thumbnail, image, files } = payload;
  const msg = card({ title, body, color, thumbnail, image, files: files?.map((f) => f.name), footer: `Registro • ${ts(Date.now(), 'f')}` });
  await channel.send({ ...msg, files }).catch((e) => log.warn(`Log "${type}" não foi enviado em #${channel.name}: ${e.message}`));
}

// cores só no terminal; em arquivo de log (serviço) vai texto limpo com data/hora
const tty = process.stdout.isTTY;
const tag = (color, label) => (tty ? `\x1b[${color}m[${label}]\x1b[0m` : `${new Date().toISOString()} [${label}]`);
export const log = {
  error: (...a) => console.error(tag(31, 'erro'), ...a),
  info: (...a) => console.log(tag(36, 'info'), ...a),
  warn: (...a) => console.warn(tag(33, 'aviso'), ...a),
};
