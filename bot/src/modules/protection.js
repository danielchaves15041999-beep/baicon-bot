// Proteções do servidor: anti-raid, filtro de contas novas, anti-nuke, captcha,
// lockdown, quarentena e sincronização com o AutoMod nativo do Discord.
import {
  AuditLogEvent,
  ChannelType,
  PermissionFlagsBits,
  AutoModerationRuleTriggerType,
  AutoModerationRuleEventType,
  AutoModerationActionType,
} from 'discord.js';
import { getGuildConfig, updateGuildConfig, getState, setState, deleteState, listState, addTimer, removeTimer } from '../db/database.js';
import { card, container, text, sep, row, button, v2, forEdit, COLORS, Style, accentFor } from '../lib/ui.js';
import { hasAnyRole, ts } from '../lib/util.js';
import { MUTE_DENY } from '../lib/moderation.js';
import { log } from '../lib/logger.js';
import { layoutPanel, STYLE_OF } from '../lib/panelLayout.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { NOTICE, clearNotice } from '../lib/notices.js';

const MIN = 60_000;

export const NEWCOMER_ACTIONS = {
  lockdown: 'Trancar todos os canais',
  kick: 'Expulsar',
  ban: 'Banir',
  timeout: 'Castigar',
  quarantine: 'Quarentena',
  alert: 'Só avisar a staff',
};

// ───────────────────────── utilidades ─────────────────────────
export function isTrusted(guild, userId) {
  if (!userId) return false;
  if (userId === guild.ownerId || userId === guild.client.user.id) return true;
  const p = getGuildConfig(guild.id).protection;
  if (p.whitelistUsers.includes(userId)) return true;
  const m = guild.members.cache.get(userId);
  return m ? hasAnyRole(m, p.whitelistRoles) : false;
}

export async function alert(guild, title, body, color = COLORS.danger) {
  const cfg = getGuildConfig(guild.id);
  const p = cfg.protection;
  const channelId = p.alertChannelId || cfg.logs.moderation;
  const ch = channelId ? guild.channels.cache.get(channelId) : null;
  if (!ch?.isTextBased?.()) return;
  await ch.send(card({ title, body, color, footer: ts(Date.now(), 'f') })).catch(() => null);
  if (p.alertRoleId) await ch.send({ content: `<@&${p.alertRoleId}>`, allowedMentions: { roles: [p.alertRoleId] } }).catch(() => null);
}

const LOCK_PERMS = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'AddReactions'];
const LOCKABLE = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];

// ───────────────────────── lockdown ─────────────────────────
export const lockdownState = (guildId) => getState(guildId, 'lockdown');

/** Tranca todos os canais de texto visíveis para @everyone, guardando as permissões anteriores. */
export async function lockGuild(guild, reason = 'Lockdown', byId = null, minutes = 0) {
  if (lockdownState(guild.id)) return { already: true };
  const everyone = guild.roles.everyone;
  const saved = [];
  for (const ch of guild.channels.cache.values()) {
    if (!LOCKABLE.includes(ch.type)) continue;
    if (!ch.permissionsFor(everyone)?.has(PermissionFlagsBits.ViewChannel)) continue;
    const ow = ch.permissionOverwrites.cache.get(everyone.id);
    if (ow?.deny.has(PermissionFlagsBits.SendMessages)) continue; // já estava fechado
    const prev = Object.fromEntries(
      LOCK_PERMS.map((p) => [p, ow?.allow.has(PermissionFlagsBits[p]) ? true : ow?.deny.has(PermissionFlagsBits[p]) ? false : null]),
    );
    const ok = await ch.permissionOverwrites
      .edit(everyone, Object.fromEntries(LOCK_PERMS.map((p) => [p, false])), { reason: `Lockdown: ${reason}` })
      .then(() => true)
      .catch(() => false);
    if (ok) saved.push({ id: ch.id, prev });
  }
  setState(guild.id, 'lockdown', { since: Date.now(), reason, by: byId, saved });
  if (minutes > 0) addTimer({ guildId: guild.id, type: 'lockdown-end', runAt: Date.now() + minutes * MIN });
  await alert(guild, '🔒 Servidor trancado', `**Motivo:** ${reason}\n**Canais trancados:** ${saved.length}${byId ? `\n**Por:** <@${byId}>` : ''}${minutes ? `\n**Destranca:** ${ts(Date.now() + minutes * MIN)}` : ''}`, COLORS.warning);
  return { count: saved.length };
}

export async function unlockGuild(guild, byId = null) {
  const st = lockdownState(guild.id);
  if (!st) return { notLocked: true };
  for (const s of st.saved) {
    const ch = guild.channels.cache.get(s.id);
    if (ch) await ch.permissionOverwrites.edit(guild.roles.everyone, s.prev, { reason: 'Fim do lockdown' }).catch(() => null);
  }
  deleteState(guild.id, 'lockdown');
  removeTimer(guild.id, null, 'lockdown-end');
  // o aviso "Servidor trancado" sai do chat (vale para o comando, o tempo acabando e o site)
  await clearNotice(guild, NOTICE.lockdown);
  await alert(guild, '🔓 Servidor destrancado', `**Canais liberados:** ${st.saved.length}${byId ? `\n**Por:** <@${byId}>` : ''}`, COLORS.success);
  return { count: st.saved.length };
}

// ───────────────────────── quarentena ─────────────────────────
export async function ensureQuarantineRole(guild) {
  const id = getGuildConfig(guild.id).protection.quarantineRoleId;
  let role = id ? guild.roles.cache.get(id) : null;
  if (role) return role;
  role = await guild.roles.create({ name: 'Quarentena', color: 0x52525b, permissions: [], reason: 'Cargo de quarentena criado automaticamente' });
  updateGuildConfig(guild.id, (c) => {
    c.protection.quarantineRoleId = role.id;
  });
  for (const ch of guild.channels.cache.values()) {
    if (ch.isThread() || !ch.permissionOverwrites) continue;
    await ch.permissionOverwrites.edit(role, { ...MUTE_DENY, Connect: false }, { reason: 'Configurando quarentena' }).catch(() => null);
  }
  return role;
}

export const isQuarantined = (guildId, userId) => !!getState(guildId, `q:${userId}`);

/** Remove os cargos do membro (guardando para devolver depois) e aplica o cargo de quarentena. */
export async function quarantine(member, reason, byId = null) {
  const guild = member.guild;
  if (isQuarantined(guild.id, member.id)) return { already: true };
  const role = await ensureQuarantineRole(guild);
  const me = guild.members.me;
  const removable = member.roles.cache.filter((r) => r.id !== guild.id && r.id !== role.id && !r.managed && me.roles.highest.comparePositionTo(r) > 0);
  setState(guild.id, `q:${member.id}`, { roles: [...removable.keys()], reason, by: byId, since: Date.now() });
  if (removable.size) await member.roles.remove(removable, `Quarentena: ${reason}`).catch(() => null);
  await member.roles.add(role, `Quarentena: ${reason}`).catch(() => null);
  if (member.voice?.channelId) await member.voice.disconnect('Quarentena').catch(() => null);
  return { removed: removable.size };
}

export async function unquarantine(member) {
  const guild = member.guild;
  const st = getState(guild.id, `q:${member.id}`);
  if (!st) return { notQuarantined: true };
  const roleId = getGuildConfig(guild.id).protection.quarantineRoleId;
  if (roleId) await member.roles.remove(roleId, 'Fim da quarentena').catch(() => null);
  const back = st.roles.filter((id) => guild.roles.cache.has(id));
  if (back.length) await member.roles.add(back, 'Fim da quarentena').catch(() => null);
  deleteState(guild.id, `q:${member.id}`);
  await clearNotice(guild, NOTICE.quarantine(member.id));
  return { restored: back.length };
}

export const quarantinedList = (guildId) => listState(guildId, 'q:').map((s) => ({ userId: s.key.slice(2), ...s.value }));

// ───────────────────────── anti-raid ─────────────────────────
const joins = new Map();

export function raidState(guildId) {
  const st = getState(guildId, 'raid');
  return st && st.until > Date.now() ? st : null;
}

export async function startRaid(guild, { minutes, byId = null, manual = false } = {}) {
  const cfg = getGuildConfig(guild.id).protection.antiRaid;
  const until = Date.now() + (minutes ?? cfg.durationMinutes) * MIN;
  const st = { since: Date.now(), until, manual, by: byId, action: cfg.action, caught: 0 };
  setState(guild.id, 'raid', st);
  addTimer({ guildId: guild.id, type: 'raid-end', runAt: until });
  await alert(
    guild,
    '🚨 Modo anti-raid ATIVADO',
    `${manual ? `Ativado manualmente por <@${byId}>.` : `Detectadas **${cfg.joins} entradas em ${cfg.seconds}s**.`}\n**Novos membros:** ${NEWCOMER_ACTIONS[cfg.action]}\n**Termina:** ${ts(until)}`,
  );
  if (cfg.action === 'lockdown') await lockGuild(guild, 'Modo anti-raid', byId);
  return st;
}

export async function endRaid(guild, byId = null) {
  const st = getState(guild.id, 'raid');
  if (!st) return null;
  deleteState(guild.id, 'raid');
  removeTimer(guild.id, null, 'raid-end');
  await clearNotice(guild, NOTICE.raid);
  if (st.action === 'lockdown' && lockdownState(guild.id)?.reason === 'Modo anti-raid') await unlockGuild(guild, byId);
  await alert(guild, '✅ Modo anti-raid encerrado', `**Membros barrados durante o raid:** ${st.caught}${byId ? `\n**Encerrado por:** <@${byId}>` : ''}`, COLORS.success);
  return st;
}

async function handleNewcomer(member, action, reason, minutes) {
  try {
    if (action === 'kick' && member.kickable) {
      await member.send(card({ body: `Você foi removido de **${member.guild.name}**: ${reason}. Tente novamente mais tarde.`, color: COLORS.warning })).catch(() => null);
      await member.kick(reason);
      return true;
    }
    if (action === 'ban' && member.bannable) {
      await member.ban({ reason });
      return true;
    }
    if (action === 'timeout' && member.moderatable) await member.timeout(Math.min(minutes, 40320) * MIN, reason);
    if (action === 'quarantine') await quarantine(member, reason);
  } catch (err) {
    log.warn('proteção (novo membro):', err.message);
  }
  return false;
}

/** Chamado em toda entrada. Retorna true se o membro foi removido (pula boas-vindas). */
export async function onJoinProtection(member) {
  if (member.user.bot) return false;
  const guild = member.guild;
  const p = getGuildConfig(guild.id).protection;
  const now = Date.now();

  if (p.accountAge.enabled) {
    const days = (now - member.user.createdTimestamp) / 86_400_000;
    if (days < p.accountAge.minDays) {
      const reason = `Conta criada há ${days < 1 ? 'menos de 1 dia' : `${Math.floor(days)} dia(s)`} (mínimo ${p.accountAge.minDays})`;
      await alert(guild, '🧒 Conta nova barrada', `**Membro:** ${member} (\`${member.user.username}\`)\n**Motivo:** ${reason}\n**Ação:** ${NEWCOMER_ACTIONS[p.accountAge.action]}`, COLORS.warning);
      if (p.accountAge.action !== 'alert' && (await handleNewcomer(member, p.accountAge.action, reason, p.accountAge.timeoutMinutes))) return true;
    }
  }

  if (p.antiRaid.enabled) {
    const list = (joins.get(guild.id) ?? []).filter((t) => now - t < p.antiRaid.seconds * 1000);
    list.push(now);
    joins.set(guild.id, list);
    if (!raidState(guild.id) && list.length >= p.antiRaid.joins) await startRaid(guild);
  }
  const raid = raidState(guild.id);
  if (raid) {
    setState(guild.id, 'raid', { ...raid, caught: raid.caught + 1 });
    if (!['lockdown', 'alert'].includes(raid.action) && (await handleNewcomer(member, raid.action, 'Entrou durante um raid', p.antiRaid.durationMinutes))) return true;
  }

  if (p.captcha.enabled && p.captcha.unverifiedRoleId && guild.roles.cache.has(p.captcha.unverifiedRoleId)) {
    await member.roles.add(p.captcha.unverifiedRoleId, 'Aguardando captcha').catch(() => null);
    if (p.captcha.timeoutMinutes > 0) addTimer({ guildId: guild.id, userId: member.id, type: 'captcha-timeout', runAt: now + p.captcha.timeoutMinutes * MIN });
  }
  return false;
}

// ───────────────────────── anti-nuke ─────────────────────────
const NUKE_EVENTS = {
  [AuditLogEvent.ChannelDelete]: 'channelDelete',
  [AuditLogEvent.ChannelCreate]: 'channelCreate',
  [AuditLogEvent.RoleDelete]: 'roleDelete',
  [AuditLogEvent.RoleCreate]: 'roleCreate',
  [AuditLogEvent.MemberBanAdd]: 'ban',
  [AuditLogEvent.MemberKick]: 'kick',
  [AuditLogEvent.WebhookCreate]: 'webhookCreate',
};
export const NUKE_LABELS = {
  channelDelete: 'canais apagados',
  channelCreate: 'canais criados',
  roleDelete: 'cargos apagados',
  roleCreate: 'cargos criados',
  ban: 'banimentos',
  kick: 'expulsões',
  webhookCreate: 'webhooks criados',
};
const DANGEROUS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ManageWebhooks,
];
const nukeHits = new Map();

async function punishNuker(guild, userId, reason) {
  const n = getGuildConfig(guild.id).protection.antiNuke;
  const member = await guild.members.fetch(userId).catch(() => null);
  let done = 'nenhuma (sem permissão para agir)';
  if (member) {
    try {
      if (n.punishment === 'ban' && member.bannable) {
        await member.ban({ reason: `Anti-nuke: ${reason}` });
        done = 'banido';
      } else if (n.punishment === 'kick' && member.kickable) {
        await member.kick(`Anti-nuke: ${reason}`);
        done = 'expulso';
      } else {
        const me = guild.members.me;
        const roles = member.roles.cache.filter((r) => r.id !== guild.id && !r.managed && me.roles.highest.comparePositionTo(r) > 0);
        if (roles.size) await member.roles.remove(roles, `Anti-nuke: ${reason}`);
        done = `cargos removidos (${roles.size})`;
      }
    } catch (err) {
      done = `falhou: ${err.message}`;
    }
  }
  const body = `**Quem:** <@${userId}>\n**O que fez:** ${reason}\n**Ação tomada:** ${done}`;
  await alert(guild, '☢️ Anti-nuke acionado', body);
  const owner = await guild.fetchOwner().catch(() => null);
  if (owner && owner.id !== userId) await owner.send(card({ title: `☢️ Anti-nuke em ${guild.name}`, body, color: COLORS.danger })).catch(() => null);
}

export async function onAuditLog(entry, guild) {
  const n = getGuildConfig(guild.id).protection.antiNuke;
  if (!n.enabled) return;
  const executorId = entry.executorId;
  if (!executorId || isTrusted(guild, executorId)) return;

  if (entry.action === AuditLogEvent.BotAdd && n.blockBots) {
    const bot = await guild.members.fetch(entry.targetId).catch(() => null);
    if (bot?.kickable) await bot.kick('Anti-nuke: bot adicionado por alguém fora da whitelist').catch(() => null);
    await alert(guild, '🤖 Bot bloqueado', `<@${executorId}> adicionou o bot <@${entry.targetId}>, que foi removido.\nAdicione quem pode colocar bots na **whitelist** da dashboard.`, COLORS.warning);
    return;
  }

  if (n.blockDangerousPerms && entry.action === AuditLogEvent.RoleUpdate) {
    const change = entry.changes?.find((c) => c.key === 'permissions');
    if (change) {
      const before = BigInt(change.old ?? 0);
      const after = BigInt(change.new ?? 0);
      const added = after & ~before;
      if (DANGEROUS.some((f) => (added & f) === f)) {
        await guild.roles.cache.get(entry.targetId)?.setPermissions(before, 'Anti-nuke: permissão perigosa revertida').catch(() => null);
        await punishNuker(guild, executorId, `deu permissões perigosas ao cargo <@&${entry.targetId}> (revertido)`);
        return;
      }
    }
  }

  if (n.blockDangerousPerms && entry.action === AuditLogEvent.MemberRoleUpdate) {
    const added = entry.changes?.find((c) => c.key === '$add')?.new ?? [];
    const dangerous = added.map((r) => guild.roles.cache.get(r.id)).filter((r) => r && DANGEROUS.some((f) => r.permissions.has(f)));
    if (dangerous.length) {
      const target = await guild.members.fetch(entry.targetId).catch(() => null);
      if (target) await target.roles.remove(dangerous, 'Anti-nuke: cargo perigoso removido').catch(() => null);
      await punishNuker(guild, executorId, `deu cargo perigoso (${dangerous.map((r) => r.name).join(', ')}) para <@${entry.targetId}> (revertido)`);
      return;
    }
  }

  const type = NUKE_EVENTS[entry.action];
  const limit = type ? n[type] : 0;
  if (!limit) return;
  const key = `${guild.id}:${executorId}:${type}`;
  const now = Date.now();
  const list = (nukeHits.get(key) ?? []).filter((t) => now - t < n.seconds * 1000);
  list.push(now);
  nukeHits.set(key, list);
  if (list.length >= limit) {
    nukeHits.delete(key);
    await punishNuker(guild, executorId, `${list.length} ${NUKE_LABELS[type]} em ${n.seconds}s`);
  }
}

// ───────────────────────── captcha ─────────────────────────
const POOL = [
  ['🍎', 'maçã'], ['🚗', 'carro'], ['🐶', 'cachorro'], ['⭐', 'estrela'], ['🎈', 'balão'], ['🍕', 'pizza'],
  ['🌙', 'lua'], ['🔑', 'chave'], ['🎸', 'guitarra'], ['⚽', 'bola'], ['🐱', 'gato'], ['🌵', 'cacto'],
  ['🚀', 'foguete'], ['🍩', 'rosquinha'], ['🎁', 'presente'], ['🐢', 'tartaruga'],
];
const captchaSessions = new Map();

export function captchaPanel(guildId) {
  const p = { ...DEFAULT_GUILD_CONFIG.protection.captcha.panel, ...(getGuildConfig(guildId).protection.captcha.panel ?? {}) };
  return v2([
    layoutPanel(p.layout, {
      head: [`## ${p.title?.trim() || '🛡️ Verificação'}`, p.text?.trim() ? p.text.trim() : null],
      image: p.image,
      actions: [row(button({ id: 'captcha:start', label: p.buttonLabel?.trim() || 'Verificar', emoji: p.buttonEmoji || undefined, style: STYLE_OF[p.buttonStyle] ?? Style.Success }))],
      accent: accentFor(guildId),
    }),
  ]);
}

const CAPTCHA_PANEL = 'captcha:panel'; // mensagem publicada → { channelId, messageId }

/** Publica o painel do captcha. Publicar de novo apaga a mensagem antiga. */
export async function postCaptchaPanel(guild, channel) {
  const old = getState(guild.id, CAPTCHA_PANEL);
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  const msg = await channel.send(captchaPanel(guild.id));
  setState(guild.id, CAPTCHA_PANEL, { channelId: channel.id, messageId: msg.id });
  return msg;
}

/** Painel já publicado: atualiza com a configuração nova (salvar no site). */
export async function refreshCaptchaPanel(guild) {
  const st = getState(guild.id, CAPTCHA_PANEL);
  if (!st?.messageId) return;
  const msg = await guild.channels.cache.get(st.channelId)?.messages?.fetch(st.messageId).catch(() => null);
  if (!msg) return deleteState(guild.id, CAPTCHA_PANEL);
  await msg.edit({ components: captchaPanel(guild.id).components }).catch((err) => log.warn('captcha', 'painel', err.message));
}

export function captchaChallenge(guildId, userId, note) {
  const key = `${guildId}:${userId}`;
  const prev = captchaSessions.get(key);
  const picks = [...POOL.keys()].sort(() => Math.random() - 0.5).slice(0, 5);
  const answer = picks[Math.floor(Math.random() * picks.length)];
  captchaSessions.set(key, { answer, attempts: prev?.attempts ?? 0 });
  const max = getGuildConfig(guildId).protection.captcha.maxAttempts;
  return v2(
    [
      container(
        [
          text(`### Clique em: **${POOL[answer][1]}**${note ? `\n${note}` : ''}`),
          // emoji como objeto cru: o desafio usa os emojis comuns (reconhecíveis), não o pacote
          row(...picks.map((i) => button({ id: `captcha:pick:${userId}:${i}`, emoji: { name: POOL[i][0] } }))),
          text(`-# Tentativas restantes: ${Math.max(0, max - (prev?.attempts ?? 0))}`),
        ],
        { accent: accentFor(guildId) },
      ),
    ],
    { ephemeral: true },
  );
}

export async function completeCaptcha(member) {
  const c = getGuildConfig(member.guild.id).protection.captcha;
  if (c.unverifiedRoleId) await member.roles.remove(c.unverifiedRoleId, 'Captcha concluído').catch(() => null);
  if (c.verifiedRoleId) await member.roles.add(c.verifiedRoleId, 'Captcha concluído').catch(() => null);
  removeTimer(member.guild.id, member.id, 'captcha-timeout');
  captchaSessions.delete(`${member.guild.id}:${member.id}`);
}

/** Trata o clique em um emoji do captcha. */
export async function captchaPick(interaction, pickIndex) {
  const key = `${interaction.guildId}:${interaction.user.id}`;
  const session = captchaSessions.get(key);
  if (!session) return interaction.update(forEdit(captchaChallenge(interaction.guildId, interaction.user.id, 'O desafio expirou — tente este.')));
  const c = getGuildConfig(interaction.guildId).protection.captcha;
  if (Number(pickIndex) === session.answer) {
    await completeCaptcha(interaction.member);
    return interaction.update(forEdit(card({ body: '✅ Verificado! Bem-vindo(a) ao servidor.', color: COLORS.success })));
  }
  session.attempts += 1;
  if (session.attempts >= c.maxAttempts) {
    captchaSessions.delete(key);
    await interaction.update(forEdit(card({ body: '❌ Tentativas esgotadas.', color: COLORS.danger })));
    if (c.kickOnFail && interaction.member.kickable) {
      await interaction.member.send(card({ body: `Você não concluiu a verificação de **${interaction.guild.name}**. Pode entrar de novo e tentar outra vez.`, color: COLORS.warning })).catch(() => null);
      await interaction.member.kick('Falhou no captcha').catch(() => null);
    }
    return;
  }
  return interaction.update(forEdit(captchaChallenge(interaction.guildId, interaction.user.id, '❌ Errado, tente de novo.')));
}

// ───────────────────────── AutoMod nativo do Discord ─────────────────────────
const RULES = {
  presets: 'Baicon • Palavrões e ofensas',
  spam: 'Baicon • Spam',
  mentions: 'Baicon • Menções em massa',
  keywords: 'Baicon • Palavras bloqueadas',
};

/** Cria/atualiza as regras do AutoMod nativo (bloqueiam a mensagem antes de ela aparecer). */
export async function syncNativeAutomod(guild) {
  const cfg = getGuildConfig(guild.id);
  const a = cfg.protection.nativeAutomod;
  const alertChannel = cfg.protection.alertChannelId || cfg.logs.moderation;
  const actions = [{ type: AutoModerationActionType.BlockMessage, metadata: { customMessage: 'Mensagem bloqueada pela proteção do servidor.' } }];
  if (alertChannel) actions.push({ type: AutoModerationActionType.SendAlertMessage, metadata: { channel: alertChannel } });

  const existing = await guild.autoModerationRules.fetch();
  const wanted = [
    { key: 'presets', triggerType: AutoModerationRuleTriggerType.KeywordPreset, triggerMetadata: { presets: [1, 2, 3] }, on: a.enabled && a.presets },
    { key: 'spam', triggerType: AutoModerationRuleTriggerType.Spam, triggerMetadata: {}, on: a.enabled && a.spam },
    { key: 'mentions', triggerType: AutoModerationRuleTriggerType.MentionSpam, triggerMetadata: { mentionTotalLimit: Math.max(1, Math.min(50, a.mentionLimit || 6)), mentionRaidProtectionEnabled: true }, on: a.enabled && a.mentionLimit > 0 },
    { key: 'keywords', triggerType: AutoModerationRuleTriggerType.Keyword, triggerMetadata: { keywordFilter: a.keywords.slice(0, 1000).map((k) => k.slice(0, 60)) }, on: a.enabled && a.keywords.length > 0 },
  ];
  const results = [];
  for (const w of wanted) {
    const name = RULES[w.key];
    const rule = existing.find((r) => r.name === name);
    try {
      if (rule) {
        await rule.edit({ enabled: w.on, triggerMetadata: w.triggerMetadata, actions, reason: 'Sincronizado pela dashboard' });
        results.push({ rule: name, status: w.on ? 'atualizada' : 'desativada' });
      } else if (w.on) {
        await guild.autoModerationRules.create({ name, eventType: AutoModerationRuleEventType.MessageSend, triggerType: w.triggerType, triggerMetadata: w.triggerMetadata, actions, enabled: true, reason: 'Criada pela dashboard' });
        results.push({ rule: name, status: 'criada' });
      } else results.push({ rule: name, status: 'desligada' });
    } catch (err) {
      results.push({ rule: name, status: 'erro', error: err.message?.includes('maximum') || err.code === 30035 ? 'o servidor já tem uma regra desse tipo' : err.message });
    }
  }
  return results;
}

/** Resumo de tudo para o /protecao e a dashboard. */
export function protectionStatus(guild) {
  const cfg = getGuildConfig(guild.id);
  const p = cfg.protection;
  return {
    filters: cfg.automod.enabled,
    antiRaid: p.antiRaid.enabled,
    accountAge: p.accountAge.enabled,
    antiNuke: p.antiNuke.enabled,
    captcha: p.captcha.enabled,
    nativeAutomod: p.nativeAutomod.enabled,
    raid: raidState(guild.id),
    lockdown: lockdownState(guild.id),
    quarantined: quarantinedList(guild.id).length,
  };
}
