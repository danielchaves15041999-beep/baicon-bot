import { Events } from 'discord.js';
import { onInteraction } from './interaction.js';
import { onMemberJoin, onMemberLeave, startWelcome } from '../modules/welcome.js';
import { runAutomod } from '../modules/automod.js';
import { onJoinProtection, onAuditLog } from '../modules/protection.js';
import { syncAppEmojis, withGuild, withSystem } from '../lib/emojis.js';
import { handleVoiceUpdate, initVoice } from '../modules/voice.js';
import { startScheduler } from '../modules/scheduler.js';
import { startAnnouncements } from '../modules/announcements.js';
import { startRanking } from '../modules/ranking.js';
import { startTickets, onTicketVoice } from '../modules/tickets.js';
import { startGoals } from '../modules/staffpro.js';
import { startFivem, onVoicePonto } from '../modules/fivem.js';
import { startCity } from '../modules/cidade.js';
import { startRpCity, onMemberUpdate as cityMemberUpdate, onMemberLeave as cityMemberLeave } from '../modules/rpcity.js';
import { startBotAdmin, onGuildJoin, onGuildLeave } from '../modules/botadmin.js';
import { planAllows } from '../lib/plans.js';
import { onInstagramMessage, forgetPost, quietDeletes, startStoryCleaner } from '../modules/instagram.js';
import { photoGate } from '../modules/verify.js';
import { startAutoclean, noteMessage, quietCleans } from '../modules/autoclean.js';
import { startPresence } from '../lib/presence.js';
import { startUpdates } from '../modules/updates.js';
import { startDrafts } from '../modules/draft.js';
import { applyMuteOverwrite } from '../lib/moderation.js';
import { getGuildConfig, updateMember } from '../db/database.js';
import { setClient } from '../lib/client.js';
import { addBoosted, boostFor } from '../lib/staff.js';
import { sendLog, log } from '../lib/logger.js';
import { COLORS } from '../lib/ui.js';
import { truncate } from '../lib/util.js';
import { startGuildCommands, onJoinCommands } from '../lib/guildcommands.js';

const lastCounted = new Map();

function countMessage(message) {
  const mv = getGuildConfig(message.guildId).staff.movement;
  if ((message.content?.trim().length ?? 0) < mv.minMessageLength && !message.attachments.size) return;
  if (mv.ignoredChannels.includes(message.channelId)) return;
  const key = `${message.guildId}:${message.author.id}`;
  const now = Date.now();
  if (now - (lastCounted.get(key) ?? 0) < mv.messageCooldown * 1000) return;
  lastCounted.set(key, now);
  const pct = boostFor(message.guildId, message.author.id, 'chat', message.member);
  updateMember(message.guildId, message.author.id, (m) => {
    addBoosted(m, 'messages', 1, pct);
  });
}

export function registerEvents(client) {
  setClient(client);
  client.once(Events.ClientReady, (c) => {
    log.info(`Online como ${c.user.tag} em ${c.guilds.cache.size} servidores.`);
    startPresence(c); // status do bot (painel do dono → Status do bot)
    initVoice(c);
    startScheduler(c);
    startAnnouncements(c);
    startRanking(c);
    startTickets(c);
    startGoals(c);
    startFivem(c);
    startCity(c);
    startRpCity(c); // Cidade RP: servidor FiveM ligado ao bot pelo recurso baicon (recurso extra do dono)
    startBotAdmin(c);
    startStoryCleaner(c);
    startAutoclean(c);
    startWelcome(c); // boas-vindas e saídas marcadas para sumir depois
    startDrafts(c); // draft de LoL: tempo de cada ação, mensagem no Discord e campeões da Riot
    startUpdates(c).catch((e) => log.warn('atualizações', e.message)); // novidades novas do updates.json → canal do dono
    syncAppEmojis(c);
    // comandos em cada servidor, no idioma dele
    startGuildCommands(c).catch((e) => log.error('Falha ao registrar comandos:', e.message));
  });

  client.on(Events.InteractionCreate, onInteraction);
  client.on(Events.GuildMemberAdd, (m) => withGuild(m.guild.id, async () => {
    try {
      // proteções primeiro (contas novas, anti-raid, captcha); se o membro foi removido, sem boas-vindas
      if (planAllows(m.guild.id, 'protecao') && (await withSystem('protection', () => onJoinProtection(m)))) return;
      if (planAllows(m.guild.id, 'comunidade')) await withSystem('welcome', () => onMemberJoin(m));
    } catch (e) {
      log.error('join', e);
    }
  }));
  client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => planAllows(guild.id, 'protecao') && withGuild(guild.id, () => onAuditLog(entry, guild).catch((e) => log.error('anti-nuke', e)), 'protection'));
  client.on(Events.GuildMemberRemove, (m) => planAllows(m.guild.id, 'comunidade') && withGuild(m.guild.id, () => onMemberLeave(m).catch((e) => log.error('leave', e)), 'welcome'));
  // Cidade RP: cargos mudaram → grupos no jogo; perdeu o acesso ou saiu do Discord → sai da cidade
  client.on(Events.GuildMemberUpdate, (before, after) => {
    const same = !before.partial && before.roles.cache.size === after.roles.cache.size && before.roles.cache.every((r) => after.roles.cache.has(r.id));
    if (same) return;
    try {
      withGuild(after.guild.id, () => cityMemberUpdate(after), 'fivem');
    } catch (e) {
      log.error('cidade', e);
    }
  });
  client.on(Events.GuildMemberRemove, (m) => {
    try {
      withGuild(m.guild.id, () => cityMemberLeave(m), 'fivem');
    } catch (e) {
      log.error('cidade', e);
    }
  });
  client.on(Events.GuildCreate, (guild) =>
    onGuildJoin(guild)
      .catch((e) => log.error('entrada', e))
      .finally(() => client.guilds.cache.has(guild.id) && onJoinCommands(client, guild.id)), // se ficou (não era bloqueado)
  );
  client.on(Events.GuildDelete, (guild) => onGuildLeave(guild).catch((e) => log.error('saída', e)));

  client.on(Events.MessageCreate, (message) => withGuild(message.guildId, async () => {
    // limpeza automática vale para todo mundo (bots e webhooks também)
    try {
      noteMessage(message);
    } catch (err) {
      log.warn('limpeza', err.message);
    }
    if (!message.inGuild() || message.author.bot || message.webhookId) return;
    try {
      if (planAllows(message.guildId, 'protecao') && (await withSystem('protection', () => runAutomod(message)))) return;
      // canais em que só verificado posta foto (Staff → Verificação por foto)
      if (planAllows(message.guildId, 'staff') && (await photoGate(message))) return;
      if (planAllows(message.guildId, 'staff')) countMessage(message);
      if (planAllows(message.guildId, 'comunidade')) await withSystem('instagram', () => onInstagramMessage(message));
    } catch (err) {
      log.error('messageCreate', err);
    }
  }));

  client.on(Events.MessageDelete, (message) => withGuild(message.guildId, async () => {
    if (message.guildId) forgetPost(message.guildId, message.id);
    if (quietDeletes.has(message.id)) return; // o bot trocou a mensagem por um post do Instagram
    if (quietCleans.has(message.id)) return; // limpeza automática (o resumo vai para o log uma vez só)
    if (!message.inGuild?.() || message.partial || message.author?.bot) return;
    await sendLog(message.guild, 'messages', {
      title: '🗑️ Mensagem apagada',
      body: `**Autor:** ${message.author} • **Canal:** ${message.channel}\n>>> ${truncate(message.content || '(sem texto)', 1500)}${message.attachments.size ? `\n📎 ${message.attachments.size} anexo(s)` : ''}`,
      color: COLORS.danger,
    });
  }));

  client.on(Events.MessageUpdate, (before, after) => withGuild(after.guildId, async () => {
    if (!after.inGuild?.() || before.partial || after.author?.bot || before.content === after.content) return;
    await sendLog(after.guild, 'messages', {
      title: '✏️ Mensagem editada',
      body: `**Autor:** ${after.author} • [Ir para a mensagem](${after.url})\n**Antes:**\n>>> ${truncate(before.content || '(vazio)', 700)}\n**Depois:**\n${truncate(after.content || '(vazio)', 700)}`,
      color: COLORS.warning,
    });
  }));

  client.on(Events.VoiceStateUpdate, (before, after) => withGuild(after.guild.id, async () => {
    handleVoiceUpdate(before, after);
    if (before.channelId === after.channelId) return;
    onTicketVoice(before, after); // call de ticket vazia some sozinha
    if (planAllows(after.guild.id, 'fivem')) withSystem('fivem', () => onVoicePonto(before, after)).catch((e) => log.warn('ponto', e.message)); // ponto que exige call
    const member = after.member ?? before.member;
    if (!member || member.user.bot) return;
    let body;
    if (!before.channelId) body = `🟢 ${member} entrou em <#${after.channelId}>`;
    else if (!after.channelId) body = `🔴 ${member} saiu de <#${before.channelId}>`;
    else body = `🔁 ${member} trocou de <#${before.channelId}> para <#${after.channelId}>`;
    await sendLog(after.guild, 'voice', { title: '🎙️ Voz', body, color: COLORS.info });
  }));

  client.on(Events.ChannelCreate, (channel) => {
    if (channel.guild) applyMuteOverwrite(channel);
  });

  client.on(Events.Error, (err) => log.error('client', err));
}
