import { PermissionFlagsBits } from 'discord.js';
import { getGuildConfig } from '../db/database.js';
import { modAction } from '../lib/moderation.js';
import { card, COLORS } from '../lib/ui.js';
import { hasAnyRole, truncate } from '../lib/util.js';
import { vipPerm } from '../lib/vip.js';

const recent = new Map(); // "guild:user" → timestamps
const lastMessages = new Map(); // "guild:user" → { text, count, at }
const INVITE_RE = /(discord\.gg|discord(?:app)?\.com\/invite)\/[\w-]+/i;
const LINK_RE = /https?:\/\/([^\s/<>]+)/gi;
const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function violation(message, cfg) {
  const content = message.content ?? '';
  if (cfg.antiInvite && INVITE_RE.test(content)) return 'Convites de outros servidores não são permitidos.';
  if (cfg.antiLink) {
    for (const m of content.matchAll(LINK_RE)) {
      const host = m[1].toLowerCase().replace(/^www\./, '');
      if (!cfg.allowedDomains.some((d) => host === d || host.endsWith(`.${d}`))) return 'Links não são permitidos aqui.';
    }
  }
  if (cfg.antiMassMention && message.mentions.users.size + message.mentions.roles.size > cfg.mentionLimit) return 'Menções em massa não são permitidas.';
  if (cfg.badWords.length) {
    const text = normalize(content);
    if (cfg.badWords.some((w) => w && new RegExp(`(^|\\W)${normalize(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|\\W)`, 'i').test(text)))
      return 'Sua mensagem contém palavras proibidas.';
  }
  if (cfg.capsFilter) {
    const letters = content.replace(/[^\p{L}]/gu, '');
    if (letters.length >= cfg.capsMinLength) {
      const upper = [...letters].filter((ch) => ch !== ch.toLowerCase()).length;
      if ((upper / letters.length) * 100 >= cfg.capsPercent) return 'Evite escrever tudo em MAIÚSCULAS.';
    }
  }
  if (cfg.emojiFilter) {
    const count = (content.match(/\p{Extended_Pictographic}/gu)?.length ?? 0) + (content.match(/<a?:\w+:\d+>/g)?.length ?? 0);
    if (count > cfg.emojiLimit) return 'Emojis demais em uma mensagem só.';
  }
  if (cfg.linesFilter && content.split('\n').length > cfg.linesLimit) return 'Quebras de linha demais (flood).';
  if (cfg.repeatFilter && content.trim()) {
    const key = `${message.guildId}:${message.author.id}`;
    const norm = normalize(content).replace(/\s+/g, ' ').trim();
    const prev = lastMessages.get(key);
    const same = prev && prev.text === norm && Date.now() - prev.at < 60_000 ? prev.count + 1 : 1;
    lastMessages.set(key, { text: norm, count: same, at: Date.now() });
    if (same >= cfg.repeatCount) return 'Não repita a mesma mensagem.';
  }
  if (cfg.antiSpam) {
    const key = `${message.guildId}:${message.author.id}`;
    const now = Date.now();
    const list = (recent.get(key) ?? []).filter((t) => now - t < cfg.spamSeconds * 1000);
    list.push(now);
    recent.set(key, list);
    if (list.length > cfg.spamMessages) return 'Calma! Você está enviando mensagens rápido demais.';
  }
  return null;
}

/** Retorna true se a mensagem foi removida. */
export async function runAutomod(message) {
  const cfg = getGuildConfig(message.guildId).automod;
  if (!cfg.enabled || !message.member) return false;
  if (message.member.permissions.has(PermissionFlagsBits.ManageMessages)) return false;
  if (cfg.ignoredChannels.includes(message.channelId) || cfg.ignoredChannels.includes(message.channel.parentId)) return false;
  if (hasAnyRole(message.member, cfg.ignoredRoles)) return false;
  if (vipPerm(message.guildId, message.author.id, 'bypassAutomod')) return false; // nível VIP que ignora os filtros

  const reason = violation(message, cfg);
  if (!reason) return false;

  await message.delete().catch(() => null);
  if (cfg.action === 'timeout' && message.member.moderatable) await message.member.timeout(cfg.timeoutMinutes * 60_000, `Proteção automática: ${reason}`).catch(() => null);
  const warn = await message.channel.send({ ...card({ body: `🛡️ ${message.author}, ${reason}`, color: COLORS.danger, mentions: [message.author.id] }) }).catch(() => null);
  if (warn) setTimeout(() => warn.delete().catch(() => null), 6000).unref?.();
  await modAction(message.guild, {
    action: 'automod',
    user: message.author,
    moderator: message.client.user,
    reason,
    extra: `**Canal:** ${message.channel}\n**Mensagem:** ${truncate(message.content, 500) || '(vazia)'}`,
    record: cfg.action === 'timeout',
  });
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, list] of recent) if (!list.some((t) => now - t < 60_000)) recent.delete(k);
  for (const [k, v] of lastMessages) if (now - v.at > 60_000) lastMessages.delete(k);
}, 60_000).unref();
