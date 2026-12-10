// Tickets: painel com tipos → formulário → canal privado → assumir / adicionar / fechar
// → transcrição em HTML no log e na DM → avaliação de 1 a 5. Fecha sozinho se ficar parado.
import { ChannelType, OverwriteType, PermissionFlagsBits as P, SnowflakeUtil } from 'discord.js';
import { getGuildConfig, getState, setState, deleteState, listState } from '../db/database.js';
import { container, text, sep, row, button, stringSelect, gallery, fileBlock, v2, card, COLORS, Style, accentFor, isHex, hexToInt } from '../lib/ui.js';
import { log } from '../lib/logger.js';
import { hasAnyRole, isAdmin, ts } from '../lib/util.js';
import { emojiText, isEmoji, withGuild } from '../lib/emojis.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { layoutPanel } from '../lib/panelLayout.js';

import { planAllows } from '../lib/plans.js';
export const cfgOf = (g) => getGuildConfig(g).tickets;
export const typesOf = (g) => cfgOf(g).types.filter((t) => t.id && t.name);
export const typeById = (g, id) => typesOf(g).find((t) => t.id === id) ?? null;
export const questionsOf = (t) => String(t?.questions ?? '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 5);
const OPEN = (chId) => `tko:${chId}`;
const HIST = (n) => `tkh:${String(n).padStart(6, '0')}`;
export const ticketOf = (g, chId) => getState(g, OPEN(chId));
export const openTickets = (g) => listState(g, 'tko:').map((r) => r.value).filter(Boolean);
export const closedTickets = (g, limit = 30) => listState(g, 'tkh:').map((r) => r.value).filter(Boolean).sort((a, b) => b.closedAt - a.closedAt).slice(0, limit);
export const pad = (n) => String(n).padStart(4, '0');
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'ticket';
/** Só usa o emoji se for de verdade e o bot tiver acesso (comum, do pacote ou do servidor). */
export const validEmoji = (e) => (isEmoji(e) ? e : undefined);
const STYLE = { primary: Style.Primary, secondary: Style.Secondary, success: Style.Success, danger: Style.Danger };
/** Botões de dentro do ticket (texto e emoji editáveis no painel). */
export const ticketButtons = (g) => ({ ...DEFAULT_GUILD_CONFIG.tickets.buttons, ...cfgOf(g).buttons });

export const staffRolesFor = (g, type) => [...new Set([...cfgOf(g).staffRoles, ...(type?.staffRoles ?? [])])];
export const isTicketStaff = (member, ticket = null) =>
  !!member && (isAdmin(member) || member.permissions?.has?.(P.ManageGuild) || hasAnyRole(member, staffRolesFor(member.guild.id, ticket ? typeById(member.guild.id, ticket.typeId) : null)));

// ── visual das mensagens (logs, call, fechamento, DM e nota): emoji, título, texto extra e cor no site ──
const LOOK = DEFAULT_GUILD_CONFIG.tickets.look;
/** Uma mensagem já com os padrões. */
export const ticketLook = (g, key) => ({ ...LOOK[key], ...(cfgOf(g).look?.[key] ?? {}) });
// emoji vazio = sem emoji; inválido = o padrão
const glyph = (value, def) => (value === '' ? '' : emojiText(value ?? def, emojiText(def, '')));
const VARS = /\{(num|tipo|usuario|servidor|motivo|por)\}/g;
/** Troca {num} {tipo} {usuario} {servidor} {motivo} {por} no texto escrito no site. */
export const fillVars = (s, vars = {}) => String(s ?? '').replace(VARS, (_, k) => vars[k] ?? '');
const varsOf = (guild, t, extra = {}) => ({ num: pad(t.num), tipo: t.typeName ?? '', usuario: `<@${t.ownerId}>`, servidor: guild.name ?? '', motivo: '', por: '', ...extra });
/** "🎫 Ticket aberto": emoji + título (vazio = o padrão). */
export function lookTitle(g, key, vars = {}) {
  const v = ticketLook(g, key);
  const title = fillVars(String(v.title ?? '').trim() || LOOK[key].title || '', vars).trim();
  return [glyph(v.emoji, LOOK[key].emoji), title].filter(Boolean).join(' ');
}
/** Texto extra escrito no site (vazio = nada). */
export const lookText = (g, key, vars = {}) => fillVars(String(ticketLook(g, key).text ?? '').trim(), vars).trim().slice(0, 1500);
/** Cor da barra: a escolhida no site, senão a padrão daquela mensagem. */
export const lookColor = (g, key, fallback) => (isHex(ticketLook(g, key).color) ? hexToInt(ticketLook(g, key).color) : fallback);
const withText = (body, extra) => [body, extra].filter(Boolean).join('\n');

// ── canal de log (o escolhido em Tickets, senão o log de Staff) ──
const logChannelOf = (guild) => {
  const id = cfgOf(guild.id).logChannelId || getGuildConfig(guild.id).logs?.staff;
  const ch = id ? guild.channels.cache.get(id) : null;
  return ch?.isTextBased?.() ? ch : null;
};
const logFooter = (at = Date.now()) => `Registro • ${ts(at, 'f')}`;
/** Manda no log dos tickets e devolve onde ficou (para atualizar depois). */
async function ticketLog(guild, payload, files = []) {
  const ch = logChannelOf(guild);
  if (!ch) return null;
  const msg = await ch.send({ ...payload, files }).catch((e) => log.warn(`Log de ticket não foi enviado em #${ch.name}: ${e.message}`));
  return msg?.id ? { channelId: ch.id, messageId: msg.id } : null;
}
/** Atualiza uma mensagem de log já enviada (ex.: canal apagado vira o nome dele). */
async function editTicketLog(guild, ref, payload) {
  if (!ref?.messageId) return;
  const msg = await guild.channels.cache.get(ref.channelId)?.messages?.fetch(ref.messageId).catch(() => null);
  if (typeof msg?.edit === 'function') await msg.edit({ components: payload.components }).catch(() => null);
}
// canal que vai ser apagado: no lugar da menção (que vira "# desconhecido"), o nome dele
const goneName = (name) => `\`#${String(name ?? 'canal').replace(/`/g, '')}\``;

/** Log "Ticket aberto". Com closed, o canal aparece pelo nome (ele vai ser apagado). */
export function openLogPayload(guild, t, { channelName, closedAt } = {}) {
  const g = guild.id;
  const canal = closedAt ? `**Canal:** ${goneName(channelName)} · fechado ${ts(closedAt, 'R')}` : `**Canal:** <#${t.channelId}>`;
  const body = withText(`**#${pad(t.num)}** · ${t.typeName}\n**Por:** <@${t.ownerId}>\n${canal}`, lookText(g, 'openLog', varsOf(guild, t)));
  return card({ title: lookTitle(g, 'openLog', varsOf(guild, t)), body, color: lookColor(g, 'openLog', COLORS.brand), footer: logFooter(t.openedAt) });
}

/** Log "Call de ticket criada". Com ended, a call aparece pelo nome e quanto durou. */
export function callLogPayload(guild, t, { by, voiceId, voiceName, at, ended } = {}) {
  const g = guild.id;
  const vars = varsOf(guild, t, { por: by ? `<@${by}>` : '' });
  const call = ended ? `**Call:** ${goneName(voiceName)} · encerrada, durou ${ended.mins} min` : `**Call:** <#${voiceId}>`;
  const body = withText(`**#${pad(t.num)}** · ${t.typeName}\n**Por:** <@${by}>\n${call}`, lookText(g, 'callLog', vars));
  return card({ title: lookTitle(g, 'callLog', vars), body, color: lookColor(g, 'callLog', COLORS.brand), footer: logFooter(at) });
}

// ── painéis (um por canal; cada um mostra todos os tipos ou só os escolhidos) ──
const PANEL = (id) => `tkpanel:${id}`;
export const panelsOf = (g) => (cfgOf(g).panels ?? []).filter((p) => p.id);
export const panelById = (g, id) => panelsOf(g).find((p) => p.id === id) ?? (id ? null : panelsOf(g)[0] ?? null);
/** Tipos que o painel mostra (vazio = todos, na ordem da lista de tipos). */
export const panelTypes = (g, panel) => {
  const all = typesOf(g);
  const ids = panel?.types ?? [];
  return ids.length ? all.filter((t) => ids.includes(t.id)) : all;
};
/** Mensagens publicadas de cada painel: { [panelId]: { channelId, messageId } } */
export const publishedPanels = (g) => Object.fromEntries(listState(g, 'tkpanel:').map((r) => [r.key.slice('tkpanel:'.length), r.value]));
// antes havia um painel só (chave "tkpanel"): passa a ser o primeiro da lista
function migratePanelState(g) {
  const legacy = getState(g, 'tkpanel');
  if (!legacy) return;
  const first = panelsOf(g)[0];
  if (first && !getState(g, PANEL(first.id))) setState(g, PANEL(first.id), legacy);
  deleteState(g, 'tkpanel');
}

export function panelPayload(guildId, panel = panelsOf(guildId)[0]) {
  const p = panel ?? {};
  const types = panelTypes(guildId, panel);
  const actions = [];
  if (p.style === 'buttons') {
    for (let i = 0; i < types.length; i += 5) actions.push(row(...types.slice(i, i + 5).map((t) => button({ id: `ticket:open:${t.id}`, label: t.name, emoji: validEmoji(t.emoji), style: STYLE[t.color] ?? Style.Secondary }))));
  } else if (types.length)
    actions.push(
      row(
        stringSelect({
          id: 'ticket:open',
          placeholder: p.placeholder || 'Escolha o motivo do ticket…',
          options: types.map((t) => ({ label: t.name, value: t.id, description: t.description || undefined, emoji: validEmoji(t.emoji) })),
        }),
      ),
    );
  const box = layoutPanel(p.layout, {
    // título e texto em blocos separados: cada um é traduzido sozinho
    head: [`## ${p.title || 'Atendimento'}`, p.description?.trim() ? p.description : null],
    image: p.image,
    body: types.length ? [] : [text('-# Nenhum tipo de ticket configurado ainda.')],
    actions,
    note: '-# Um canal privado é criado só para você e a equipe.',
    accent: accentFor(guildId),
  });
  return v2([box]);
}

/** Publica um painel no canal. Publicar o mesmo painel de novo troca a mensagem antiga dele (os outros painéis ficam). */
export async function postPanel(guild, channel, panelId = null) {
  migratePanelState(guild.id);
  const panel = panelById(guild.id, panelId);
  if (!panel) throw new Error('Esse painel não existe. Crie um no painel do site → Tickets.');
  const old = getState(guild.id, PANEL(panel.id));
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  const msg = await channel.send(panelPayload(guild.id, panel));
  setState(guild.id, PANEL(panel.id), { channelId: channel.id, messageId: msg.id });
  return { msg, panel };
}

/** Painéis já publicados: atualiza cada mensagem; o painel apagado no site some do canal. */
export async function refreshTicketPanel(guild) {
  migratePanelState(guild.id);
  const panels = panelsOf(guild.id);
  for (const { key, value: st } of listState(guild.id, 'tkpanel:')) {
    const panel = panels.find((p) => PANEL(p.id) === key);
    const ch = guild.channels.cache.get(st?.channelId);
    if (!panel) {
      if (st?.messageId) await ch?.messages?.delete(st.messageId).catch(() => null);
      deleteState(guild.id, key);
      continue;
    }
    const msg = st?.messageId ? await ch?.messages?.fetch(st.messageId).catch(() => null) : null;
    if (!msg) {
      deleteState(guild.id, key);
      continue;
    }
    await msg.edit({ components: panelPayload(guild.id, panel).components }).catch(() => null);
  }
}

// ── abrir ──
/** Confere se a pessoa pode abrir. Retorna a mensagem de erro ou null. */
export function openProblem(guild, userId, type) {
  const c = cfgOf(guild.id);
  if (!c.enabled) return 'Os tickets estão desativados neste servidor.';
  if (!type) return 'Esse tipo de ticket não existe mais. Peça para a equipe atualizar o painel.';
  const mine = openTickets(guild.id).filter((t) => t.ownerId === userId);
  if (mine.length >= Math.max(1, c.maxOpen)) return `Você já tem ${mine.length > 1 ? 'tickets abertos' : 'um ticket aberto'}: ${mine.map((t) => `<#${t.channelId}>`).join(' ')}`;
  return null;
}

function welcomePayload(guild, t, type, staff) {
  const answers = t.answers ?? [];
  const b = ticketButtons(guild.id);
  const look = cfgOf(guild.id).welcomeLook ?? {};
  const box = layoutPanel(
    // a linha "Atendimento: @cargos" marca a equipe: nunca some
    { ...(look.layout ?? {}), hideNote: false },
    {
      head: `## ${emojiText(type.emoji, '🎫')} Ticket #${pad(t.num)} · ${type.name}\nOlá <@${t.ownerId}>! ${type.welcome || 'Conte com calma o que você precisa — a equipe já foi avisada.'}`,
      image: look.image,
      body: answers.length ? [text(answers.map(([q, a]) => `**${q}**\n> ${String(a).replace(/\n/g, '\n> ')}`).join('\n\n').slice(0, 3800))] : [],
      actions: [
        row(
          button({ id: 'ticket:claim', label: b.claimLabel || 'Assumir', emoji: validEmoji(b.claimEmoji), style: Style.Primary }),
          button({ id: 'ticket:add', label: b.addLabel || 'Adicionar pessoa', emoji: validEmoji(b.addEmoji) }),
          voiceCfg(guild.id).enabled ? button({ id: 'ticket:call', label: b.callLabel || 'Criar call', emoji: validEmoji(b.callEmoji) }) : null,
          button({ id: 'ticket:close', label: b.closeLabel || 'Fechar', emoji: validEmoji(b.closeEmoji), style: Style.Danger }),
        ),
      ],
      note: `-# Aberto ${ts(t.openedAt, 'R')} • Atendimento: ${staff.length ? staff.map((id) => `<@&${id}>`).join(' ') : 'administração'}`,
      accent: accentFor(guild.id),
      defaults: { buttonPos: 'bottom' },
    },
  );
  const p = v2([box], { mentions: [t.ownerId] });
  p.allowedMentions = { users: [t.ownerId], roles: cfgOf(guild.id).pingStaff ? staff : [] };
  return p;
}

export async function createTicket(guild, user, type, answers = []) {
  const c = cfgOf(guild.id);
  const num = (Number(getState(guild.id, 'tkcount', 0)) || 0) + 1;
  setState(guild.id, 'tkcount', num);
  const staff = staffRolesFor(guild.id, type).filter((id) => guild.roles.cache.has(id));
  const parent = [type.categoryId, c.categoryId].find((id) => id && guild.channels.cache.get(id)?.type === ChannelType.GuildCategory) ?? null;
  const base = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const ch = await guild.channels.create({
    name: `${slug(type.name)}-${pad(num)}`,
    type: ChannelType.GuildText,
    parent,
    topic: `Ticket #${pad(num)} • ${type.name} • aberto por ${user.username} (${user.id})`,
    reason: `Ticket de ${user.username}`,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
      { id: user.id, allow: base },
      ...staff.map((id) => ({ id, allow: [...base, P.ManageMessages] })),
      { id: guild.members.me.id, allow: [...base, P.ManageChannels, P.ManageMessages] },
    ],
  });
  const t = { num, channelId: ch.id, ownerId: user.id, typeId: type.id, typeName: type.name, openedAt: Date.now(), claimedBy: null, answers, added: [] };
  setState(guild.id, OPEN(ch.id), t);
  const msg = await ch.send(welcomePayload(guild, t, type, staff));
  await msg.pin().catch(() => null);
  // guarda onde ficou o log: ao fechar, a menção do canal (que vira "# desconhecido") troca pelo nome
  const openLog = await ticketLog(guild, openLogPayload(guild, t));
  if (openLog && ticketOf(guild.id, ch.id)) setState(guild.id, OPEN(ch.id), { ...ticketOf(guild.id, ch.id), openLog, channelName: ch.name });
  return ch;
}

// ── durante o atendimento ──
export async function claimTicket(guild, channel, member) {
  const t = ticketOf(guild.id, channel.id);
  if (!t) return { error: 'Este canal não é um ticket aberto.' };
  if (t.claimedBy) return { error: `Este ticket já foi assumido por <@${t.claimedBy}>.` };
  t.claimedBy = member.id;
  setState(guild.id, OPEN(channel.id), t);
  await channel.setTopic(`Ticket #${pad(t.num)} • ${t.typeName} • com ${member.displayName}`).catch(() => null);
  return { ok: true, t };
}

export async function addToTicket(guild, channel, userId, by) {
  const t = ticketOf(guild.id, channel.id);
  if (!t) return { error: 'Este canal não é um ticket aberto.' };
  if (userId === t.ownerId || t.added.includes(userId)) return { error: `<@${userId}> já está no ticket.` };
  await channel.permissionOverwrites.edit(userId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true, EmbedLinks: true });
  t.added.push(userId);
  setState(guild.id, OPEN(channel.id), t);
  // se o ticket tem call aberta, a pessoa também entra nela
  await guild.channels.cache.get(t.voiceId)?.permissionOverwrites.edit(userId, VOICE_EDIT, { type: OverwriteType.Member }).catch(() => null);
  await channel.send({ ...card({ body: `➕ <@${userId}> foi adicionado(a) ao ticket por <@${by}>.`, color: COLORS.brand }), allowedMentions: { users: [userId] } });
  return { ok: true };
}

export async function removeFromTicket(guild, channel, userId) {
  const t = ticketOf(guild.id, channel.id);
  if (!t) return { error: 'Este canal não é um ticket aberto.' };
  if (userId === t.ownerId) return { error: 'Quem abriu o ticket não pode ser removido. Feche o ticket.' };
  await channel.permissionOverwrites.delete(userId).catch(() => null);
  t.added = t.added.filter((id) => id !== userId);
  setState(guild.id, OPEN(channel.id), t);
  // sai da call do ticket também (e é desconectado se estiver nela)
  const vc = guild.channels.cache.get(t.voiceId);
  if (vc) {
    await vc.permissionOverwrites.delete(userId).catch(() => null);
    if (vc.members?.has(userId)) await vc.members.get(userId).voice.disconnect('Saiu do ticket').catch(() => null);
  }
  return { ok: true };
}

// ── call de voz do ticket ──
/** Configuração da call (sempre completa). */
export const voiceCfg = (g) => ({ ...DEFAULT_GUILD_CONFIG.tickets.voice, ...(cfgOf(g).voice ?? {}) });
const VOICE_ALLOW = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD, P.SendMessages, P.ReadMessageHistory];
const VOICE_STAFF = [...VOICE_ALLOW, P.MoveMembers, P.MuteMembers, P.DeafenMembers];
const VOICE_EDIT = { ViewChannel: true, Connect: true, Speak: true, Stream: true, UseVAD: true, SendMessages: true, ReadMessageHistory: true };
/** call aberta → canal do ticket (para achar rápido quando alguém entra ou sai) */
const calls = new Map();
const emptyTimers = new Map();
export const ticketCalls = () => calls;

/** Quem pode criar e encerrar a call: a equipe; quem abriu também, se o painel deixar. */
export const canUseCall = (member, t) => isTicketStaff(member, t) || (voiceCfg(member.guild.id).who === 'both' && member.id === t.ownerId);

export function callName(g, t, username = '') {
  const v = voiceCfg(g);
  const name = String(v.name || '🔊 Ticket #{num}')
    .replace(/\{num\}/g, pad(t.num))
    .replace(/\{usuario\}/g, username)
    .replace(/\{tipo\}/g, t.typeName ?? '')
    .trim();
  return (name || `Ticket #${pad(t.num)}`).slice(0, 100);
}

/** Permissões da call: ninguém vê, menos quem abriu, quem foi adicionado, a equipe e quem criou. */
function callOverwrites(guild, t, creatorId) {
  const type = typeById(guild.id, t.typeId);
  const map = new Map();
  const put = (id, kind, allow) => {
    if (!id) return;
    const cur = map.get(id);
    map.set(id, { id, type: kind, allow: [...new Set([...(cur?.allow ?? []), ...allow])], ...(cur?.deny ? { deny: cur.deny } : {}) });
  };
  map.set(guild.roles.everyone.id, { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [P.ViewChannel, P.Connect] });
  for (const id of staffRolesFor(guild.id, type).filter((r) => guild.roles.cache.has(r))) put(id, OverwriteType.Role, VOICE_STAFF);
  for (const id of [t.ownerId, ...(t.added ?? [])]) put(id, OverwriteType.Member, VOICE_ALLOW);
  put(creatorId, OverwriteType.Member, VOICE_STAFF);
  put(guild.members.me.id, OverwriteType.Member, [P.ViewChannel, P.Connect, P.ManageChannels, P.MoveMembers]);
  return [...map.values()];
}

function clearEmpty(voiceId) {
  clearTimeout(emptyTimers.get(voiceId));
  emptyTimers.delete(voiceId);
}

/** Apaga a call se ela continuar vazia depois de X minutos (0 = nunca, só quando o ticket fechar). */
function scheduleEmpty(guild, voiceId) {
  clearEmpty(voiceId);
  const mins = Math.max(0, Math.min(1440, Number(voiceCfg(guild.id).emptyMinutes) || 0));
  if (!mins) return;
  const timer = setTimeout(() => {
    emptyTimers.delete(voiceId);
    const vc = guild.channels.cache.get(voiceId);
    if (vc?.members?.size) return; // alguém entrou
    const chId = calls.get(voiceId);
    const ch = guild.channels.cache.get(chId);
    if (!ch) return void calls.delete(voiceId);
    withGuild(guild.id, () => endTicketCall(guild, ch, null, 'empty'), 'tickets').catch((e) => log.warn('call do ticket', e.message));
  }, mins * 60_000);
  timer.unref?.();
  emptyTimers.set(voiceId, timer);
}

const callMinutes = (t) => (t.voiceAt ? Math.max(1, Math.round((Date.now() - t.voiceAt) / 60_000)) : 0);

/** A equipe (ou quem abriu, se permitido) cria a call do ticket. Se já existe, devolve a que está aberta. */
export async function startTicketCall(guild, channel, member) {
  const t = ticketOf(guild.id, channel.id);
  if (!t) return { error: 'Este canal não é um ticket aberto.' };
  const v = voiceCfg(guild.id);
  if (!v.enabled) return { error: 'A call dos tickets está desligada. Ligue no painel do site → Tickets → Call do ticket.' };
  const open = t.voiceId ? guild.channels.cache.get(t.voiceId) : null;
  if (open) return { exists: true, voice: open, t };
  const parent = [v.categoryId, channel.parentId].find((id) => id && guild.channels.cache.get(id)?.type === ChannelType.GuildCategory) ?? null;
  const owner = await guild.members.fetch(t.ownerId).catch(() => null);
  const base = { name: callName(guild.id, t, owner?.user?.username ?? ''), type: ChannelType.GuildVoice, parent, reason: `Call do ticket #${pad(t.num)}`, ...(v.userLimit > 0 ? { userLimit: Math.min(99, v.userLimit) } : {}) };
  let vc;
  try {
    vc = await guild.channels.create({ ...base, permissionOverwrites: callOverwrites(guild, t, member.id) });
  } catch (err) {
    // sem permissão para dar todas as permissões (bot sem Administrador): tenta só com o básico
    if (err.code !== 50013) throw err;
    const basic = callOverwrites(guild, t, member.id).map((o) => (o.allow ? { ...o, allow: [P.ViewChannel, P.Connect, P.Speak] } : o));
    vc = await guild.channels.create({ ...base, permissionOverwrites: basic });
  }
  t.voiceId = vc.id;
  t.voiceAt = Date.now();
  t.voiceBy = member.id;
  t.calls = (t.calls ?? 0) + 1;
  setState(guild.id, OPEN(channel.id), t);
  calls.set(vc.id, channel.id);

  // quem já está em outra call vai direto para a do ticket
  const pulled = [];
  if (v.pullMembers)
    for (const m of [owner, member]) {
      if (m?.voice?.channelId && m.voice.channelId !== vc.id && (await m.voice.setChannel(vc, `Call do ticket #${pad(t.num)}`).catch(() => null))) pulled.push(m.id);
    }
  if (!vc.members?.size) scheduleEmpty(guild, vc.id);

  const callMsg = await channel.send(callCardPayload(guild, t, { by: member.id, voiceId: vc.id, pulled: pulled.includes(t.ownerId) })).catch(() => null);
  const callLog = await ticketLog(guild, callLogPayload(guild, t, { by: member.id, voiceId: vc.id, at: t.voiceAt }));
  // guarda as mensagens da call: quando ela acabar, a menção (que vira "# desconhecido") troca pelo nome
  const cur = ticketOf(guild.id, channel.id);
  if (cur?.voiceId === vc.id) setState(guild.id, OPEN(channel.id), { ...cur, voiceName: vc.name, callMsgId: callMsg?.id ?? null, callLog });
  return { ok: true, voice: vc, t, pulled };
}

/** Aviso da call dentro do ticket. Com ended, mostra a call pelo nome, quanto durou e tira os botões. */
export function callCardPayload(guild, t, { by, voiceId, voiceName, pulled = false, ended = null } = {}) {
  const g = guild.id;
  const v = ticketLook(g, 'callCard');
  const vars = varsOf(guild, t, { por: by ? `<@${by}>` : '' });
  const mins = Math.max(0, Number(voiceCfg(g).emptyMinutes) || 0);
  const note = mins ? `A call é apagada se ficar vazia por ${mins} min e quando o ticket fechar.` : 'A call é apagada quando o ticket fechar.';
  // uma frase por linha (cada linha é traduzida sozinha)
  const lines = ended
    ? [`Call ${goneName(voiceName)} encerrada. Durou ${ended.mins} min.`]
    : [`Call criada por <@${by}> para este atendimento: <#${voiceId}>`, `É só clicar para entrar, <@${t.ownerId}>.`];
  if (pulled && !ended) lines.push('-# Você já estava em uma call e foi puxado(a) para cá.');
  const extra = lookText(g, 'callCard', vars);
  return {
    ...card({
      title: lookTitle(g, 'callCard', vars),
      body: withText(lines.join('\n'), ended ? null : extra),
      footer: ended ? null : note,
      color: ended ? 0x4e5058 : lookColor(g, 'callCard', COLORS.brand), // acabou: barra cinza
      buttons: ended
        ? []
        : [
            button({ url: `https://discord.com/channels/${g}/${voiceId}`, label: String(v.joinLabel ?? '').trim() || LOOK.callCard.joinLabel, emoji: validEmoji(ticketButtons(g).callEmoji) }),
            button({ id: 'ticket:callend', label: String(v.endLabel ?? '').trim() || LOOK.callCard.endLabel, emoji: v.endEmoji === '' ? undefined : validEmoji(v.endEmoji) ?? validEmoji(LOOK.callCard.endEmoji), style: Style.Danger }),
          ],
    }),
    allowedMentions: { users: ended ? [] : [t.ownerId] },
  };
}

/** Encerra a call do ticket (botão, comando, ficou vazia ou o ticket fechou). */
export async function endTicketCall(guild, channel, by, why = 'manual') {
  const t = ticketOf(guild.id, channel.id);
  if (!t?.voiceId) return { error: 'Este ticket não tem call aberta.' };
  const voiceId = t.voiceId;
  const mins = callMinutes(t);
  clearEmpty(voiceId);
  calls.delete(voiceId);
  t.callMinutes = (t.callMinutes ?? 0) + mins;
  const vc = guild.channels.cache.get(voiceId);
  const voiceName = vc?.name ?? t.voiceName;
  const ref = { by: t.voiceBy, voiceName, at: t.voiceAt, ended: { mins } };
  const { callMsgId, callLog } = t;
  t.voiceId = null;
  t.voiceAt = null;
  t.callMsgId = null;
  t.callLog = null;
  setState(guild.id, OPEN(channel.id), t);
  await vc?.delete(`Call do ticket #${pad(t.num)} encerrada`).catch(() => null);
  await finishCallMessages(guild, channel, t, ref, { callMsgId, callLog });
  if (why !== 'close') {
    const L = 'callEnded';
    const icon = glyph(ticketLook(guild.id, L).emoji, LOOK[L].emoji);
    // o emoji entra no molde da frase (senão um molde genérico "… por …" traduziria só um pedaço);
    // a frase não começa com menção, assim ela entra na tradução
    const id = by?.id ?? '';
    const said =
      why === 'empty'
        ? icon
          ? `${icon} A call foi apagada porque ficou vazia. Durou ${mins} min.`
          : `A call foi apagada porque ficou vazia. Durou ${mins} min.`
        : icon
          ? `${icon} A call foi encerrada por <@${id}>. Durou ${mins} min.`
          : `A call foi encerrada por <@${id}>. Durou ${mins} min.`;
    const body = withText(said, lookText(guild.id, L, varsOf(guild, t, { por: id ? `<@${id}>` : '' })));
    await channel.send(card({ body, color: lookColor(guild.id, L, COLORS.warning) })).catch(() => null);
  }
  return { ok: true, mins };
}

/** A call acabou: o aviso no ticket e o log passam a mostrar a call pelo nome (sem "# desconhecido"). */
async function finishCallMessages(guild, channel, t, ref, { callMsgId, callLog }) {
  if (callMsgId) {
    const msg = await channel.messages?.fetch(callMsgId).catch(() => null);
    if (typeof msg?.edit === 'function') await msg.edit({ components: callCardPayload(guild, t, ref).components }).catch(() => null);
  }
  await editTicketLog(guild, callLog, callLogPayload(guild, t, ref));
}

/** Alguém entrou ou saiu de uma call de ticket: cancela ou marca a limpeza. */
export function onTicketVoice(before, after) {
  if (after.channelId && calls.has(after.channelId)) clearEmpty(after.channelId);
  if (before.channelId && before.channelId !== after.channelId && calls.has(before.channelId) && !before.channel?.members?.size) scheduleEmpty(before.guild, before.channelId);
}

// ── transcrição ──
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function textOf(m) {
  const out = [m.content];
  const walk = (c) => {
    if (!c) return;
    if (c.type === 10 && c.content) out.push(c.content);
    (c.components ?? []).forEach(walk);
    if (c.component) walk(c.component);
  };
  for (const c of m.components ?? []) walk(c.toJSON ? c.toJSON() : c);
  for (const e of m.embeds ?? []) out.push([e.title, e.description].filter(Boolean).join('\n'));
  return out.filter(Boolean).join('\n');
}
async function fetchAll(channel, max = 1000) {
  const all = [];
  let before;
  while (all.length < max) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch?.size) break;
    all.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  return all.reverse();
}
/** Markdown simples do Discord → HTML (o texto já vem escapado). */
function md(guild, s) {
  const when = (sec) => new Date(Number(sec) * 1000).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  return s
    .split('\n')
    .map((l) =>
      l
        .replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="mn">@${esc(guild.members.cache.get(id)?.displayName ?? id)}</span>`)
        .replace(/&lt;@&amp;(\d+)&gt;/g, (_, id) => `<span class="mn">@${esc(guild.roles.cache.get(id)?.name ?? 'cargo')}</span>`)
        .replace(/&lt;#(\d+)&gt;/g, (_, id) => `<span class="mn">#${esc(guild.channels.cache.get(id)?.name ?? 'canal')}</span>`)
        .replace(/&lt;t:(\d+)(?::\w)?&gt;/g, (_, sec) => when(sec))
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/^#{1,3} (.*)$/, '<b class="big">$1</b>')
        .replace(/^-# (.*)$/, '<small>$1</small>')
        .replace(/^&gt; ?(.*)$/, '<span class="q">$1</span>'),
    )
    .join('<br>');
}

export function transcriptHtml(guild, t, msgs, closed) {
  const rows = msgs
    .map((m) => {
      const when = new Date(m.createdTimestamp).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      const files = [...(m.attachments?.values?.() ?? [])]
        .map((a) => (/^image\//.test(a.contentType ?? '') ? `<a href="${esc(a.url)}"><img src="${esc(a.url)}" alt=""></a>` : `<a class="file" href="${esc(a.url)}">📎 ${esc(a.name)}</a>`))
        .join('');
      const body = md(guild, esc(textOf(m)));
      return `<div class="m"><img class="av" src="${esc(m.author.displayAvatarURL({ size: 64 }))}" alt=""><div><p class="h"><b>${esc(m.member?.displayName ?? m.author.username)}</b>${m.author.bot ? '<span class="bot">BOT</span>' : ''}<span class="t">${when}</span></p>${body ? `<p>${body}</p>` : ''}${files}</div></div>`;
    })
    .join('\n');
  const info = [
    ['Ticket', `#${pad(t.num)} · ${t.typeName}`],
    ['Aberto por', t.ownerId],
    ['Assumido por', t.claimedBy ?? '—'],
    ['Fechado por', closed.by],
    ['Motivo', closed.reason || '—'],
    ['Aberto em', new Date(t.openedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
    ['Mensagens', String(msgs.length)],
  ];
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ticket #${pad(t.num)} · ${esc(guild.name)}</title><style>
body{margin:0;background:#0d0d0c;color:#efe9dc;font:15px/1.5 "Segoe UI",system-ui,sans-serif}main{max-width:860px;margin:0 auto;padding:40px 20px}
.k{font:700 11px/1 Consolas,monospace;letter-spacing:.12em;color:#8d897e;text-transform:uppercase}.k i{display:inline-block;width:8px;height:8px;background:#d4ff3f;margin-right:8px}
h1{font:900 34px/1.1 "Segoe UI Black","Segoe UI",sans-serif;text-transform:uppercase;margin:10px 0 24px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin:0 0 28px}dl div{border:1px solid #2b2b27;border-radius:8px;padding:10px 12px;background:#141413}dt{font:700 10px Consolas,monospace;color:#8d897e;text-transform:uppercase;letter-spacing:.1em}dd{margin:4px 0 0;font-weight:700;word-break:break-word}
.m{display:flex;gap:12px;padding:10px 0;border-top:1px solid #1f1f1c}.av{width:36px;height:36px;border-radius:8px;flex:none}.m p{margin:2px 0}.h b{margin-right:8px}.t{color:#8d897e;font-size:12px}.bot{background:#d4ff3f;color:#0d0d0c;font:700 10px Consolas,monospace;padding:1px 4px;border-radius:3px;margin-right:8px}
.mn{background:#2b2b27;color:#d4ff3f;padding:0 4px;border-radius:3px}.big{font-size:18px}small{color:#8d897e}.q{display:inline-block;border-left:3px solid #2b2b27;padding-left:10px;color:#cfc9bc}
.m img:not(.av){max-width:320px;border-radius:8px;margin-top:6px;display:block}.file{display:inline-block;margin-top:6px;color:#d4ff3f}footer{margin-top:32px;color:#8d897e;font:12px Consolas,monospace}
</style><main><p class="k"><i></i>${esc(guild.name)} · transcrição</p><h1>Ticket #${pad(t.num)}</h1><dl>${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${rows}<footer>Gerado pelo Baicon em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</footer></main></html>`;
}

// ── fechar ──
/** DM para quem abriu: aviso de fechado, nota de 1 a 5 e a transcrição. */
export function dmPayload(guild, t, { reason = '', vars = varsOf(guild, t), rating = true, transcript = null } = {}) {
  const g = guild.id;
  const v = ticketLook(g, 'dm');
  const blocks = [text(`## ${lookTitle(g, 'dm', vars)}`), text(`**${guild.name}** · Ticket #${pad(t.num)} (${t.typeName})${reason ? `\n**Motivo:** ${reason}` : ''}`)];
  const extra = lookText(g, 'dm', vars);
  if (extra) blocks.push(text(extra)); // bloco próprio: o texto do dono não passa pela tradução junto
  if (/^https?:\/\/\S+$/.test(v.image ?? '')) blocks.push(gallery(v.image));
  if (rating) {
    const ask = fillVars(String(v.rateText ?? '').trim(), vars).trim();
    // a frase padrão continua inteira (já traduzida); a escrita no site vai sozinha
    blocks.push(sep(), text(!ask || ask === LOOK.dm.rateText ? '**Como foi o atendimento?** Toque numa nota:' : `**${ask.replace(/\*\*/g, '')}**`));
    const star = validEmoji(ticketButtons(g).rateEmoji) ?? '⭐';
    blocks.push(row(...[1, 2, 3, 4, 5].map((n) => button({ id: `ticket:rate:${g}:${t.num}:${n}`, label: String(n), emoji: star, style: n >= 4 ? Style.Success : Style.Secondary }))));
  }
  if (transcript) {
    const label = fillVars(String(v.transcriptText ?? '').trim(), vars).trim() || LOOK.dm.transcriptText;
    blocks.push(sep(), text(`-# ${label}`), fileBlock(transcript));
  }
  return v2([container(blocks, { accent: lookColor(g, 'dm', accentFor(g)) })]);
}

export async function closeTicket(guild, channel, closer, reason = '') {
  const t = ticketOf(guild.id, channel.id);
  if (!t) return { error: 'Este canal não é um ticket aberto.' };
  deleteState(guild.id, OPEN(channel.id)); // evita fechar duas vezes
  if (t.voiceId) {
    // a call do ticket vai junto (o log da call passa a mostrar o nome dela)
    const mins = callMinutes(t);
    t.callMinutes = (t.callMinutes ?? 0) + mins;
    clearEmpty(t.voiceId);
    calls.delete(t.voiceId);
    const vc = guild.channels.cache.get(t.voiceId);
    await editTicketLog(guild, t.callLog, callLogPayload(guild, t, { by: t.voiceBy, voiceName: vc?.name ?? t.voiceName, at: t.voiceAt, ended: { mins } }));
    await vc?.delete(`Ticket #${pad(t.num)} fechado`).catch(() => null);
    t.voiceId = null;
    t.voiceAt = null;
    t.callLog = null;
    t.callMsgId = null;
  }
  const c = cfgOf(guild.id);
  const g = guild.id;
  const vars = varsOf(guild, t, { motivo: reason || '—', por: `<@${closer.id}>` });
  await channel
    .send(
      card({
        title: lookTitle(g, 'closedChannel', vars),
        body: withText(`Fechado por <@${closer.id}>${reason ? `\n**Motivo:** ${reason}` : ''}\nEste canal será apagado em 10 segundos.`, lookText(g, 'closedChannel', vars)),
        color: lookColor(g, 'closedChannel', COLORS.danger),
      }),
    )
    .catch(() => null);
  // o log "Ticket aberto" troca a menção do canal (que vai sumir) pelo nome
  await editTicketLog(guild, t.openLog, openLogPayload(guild, t, { channelName: channel.name ?? t.channelName, closedAt: Date.now() }));
  const msgs = await fetchAll(channel);
  const closed = { by: closer.username ?? closer.user?.username ?? closer.id, reason };
  const html = transcriptHtml(guild, { ...t, ownerId: msgs.find((m) => m.author.id === t.ownerId)?.author.username ?? t.ownerId, claimedBy: t.claimedBy ? (guild.members.cache.get(t.claimedBy)?.displayName ?? t.claimedBy) : null }, msgs, closed);
  const fileName = `ticket-${pad(t.num)}.html`;
  const file = () => ({ attachment: Buffer.from(html, 'utf8'), name: fileName });
  const hist = { ...t, closedAt: Date.now(), closedBy: closer.id, reason, messages: msgs.length, rating: null };
  setState(guild.id, HIST(t.num), hist);

  const mins = Math.max(1, Math.round((hist.closedAt - t.openedAt) / 60_000));
  let summary = `**#${pad(t.num)}** · ${t.typeName}\n**Aberto por:** <@${t.ownerId}>\n**Assumido por:** ${t.claimedBy ? `<@${t.claimedBy}>` : '—'}\n**Fechado por:** <@${closer.id}>${reason ? `\n**Motivo:** ${reason}` : ''}\n**Duração:** ${mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}min` : `${mins} min`} • **Mensagens:** ${msgs.length}`;
  const callLine = t.calls ? `**Tempo em call:** ${t.callMinutes ?? 0} min` : null;
  if (callLine) summary += `\n${callLine}`;
  summary = withText(summary, lookText(g, 'closedLog', vars));
  // a transcrição vai como arquivo e precisa de um componente de arquivo apontando para ela (Components V2)
  const logFiles = c.transcripts ? [file()] : [];
  await ticketLog(guild, card({ title: lookTitle(g, 'closedLog', vars), body: summary, color: lookColor(g, 'closedLog', COLORS.brand), files: logFiles.map((f) => f.name), footer: logFooter() }), logFiles);

  const owner = await guild.client.users.fetch(t.ownerId).catch(() => null);
  if (owner && (c.dmTranscript || c.rating)) {
    await owner
      .send({ ...dmPayload(guild, t, { reason, vars, rating: c.rating, transcript: c.dmTranscript ? fileName : null }), files: c.dmTranscript ? [file()] : [] })
      .catch((e) => log.warn(`Ticket #${pad(t.num)}: DM para ${owner.username} falhou: ${e.message}`));
  }
  setTimeout(() => channel.delete(`Ticket #${pad(t.num)} fechado`).catch(() => null), 10_000).unref?.();
  return { ok: true, hist };
}

export async function rateTicket(client, guildId, num, stars) {
  const h = getState(guildId, HIST(num));
  if (!h) return { error: 'Não encontrei esse ticket.' };
  if (h.rating) return { error: `Você já deu nota ${h.rating} para este atendimento. Obrigado!` };
  h.rating = Math.min(5, Math.max(1, Number(stars) || 0));
  setState(guildId, HIST(num), h);
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return { ok: true, h };
  // estrelas cheias com o emoji da nota escolhido no site
  const star = emojiText(ticketButtons(guildId).rateEmoji, '⭐') || '⭐';
  const vars = varsOf(guild, h, { motivo: h.reason || '—', por: h.claimedBy ? `<@${h.claimedBy}>` : '' });
  const body = withText(`**#${pad(num)}** · ${h.typeName}\n${star.repeat(h.rating)}${'☆'.repeat(5 - h.rating)} (${h.rating}/5) por <@${h.ownerId}>${h.claimedBy ? `\n**Atendido por:** <@${h.claimedBy}>` : ''}`, lookText(guildId, 'ratingLog', vars));
  await ticketLog(guild, card({ title: lookTitle(guildId, 'ratingLog', vars), body, color: lookColor(guildId, 'ratingLog', COLORS.gold), footer: logFooter() }));
  return { ok: true, h };
}

// ── fechar sozinho + limpar canais apagados ──
/** Calls de ticket que estavam abertas quando o bot reiniciou: volta a cuidar delas. */
function restoreCalls(client) {
  for (const guild of client.guilds.cache.values())
    for (const t of openTickets(guild.id)) {
      if (!t.voiceId) continue;
      const vc = guild.channels.cache.get(t.voiceId);
      if (!vc) {
        // apagaram a call na mão: o log dela passa a mostrar o nome
        const mins = callMinutes(t);
        const ref = { by: t.voiceBy, voiceName: t.voiceName, at: t.voiceAt, ended: { mins } };
        const ch = guild.channels.cache.get(t.channelId);
        if (ch) finishCallMessages(guild, ch, t, ref, { callMsgId: t.callMsgId, callLog: t.callLog }).catch(() => null);
        else editTicketLog(guild, t.callLog, callLogPayload(guild, t, ref)).catch(() => null);
        t.callMinutes = (t.callMinutes ?? 0) + mins;
        t.voiceId = null;
        t.voiceAt = null;
        t.callMsgId = null;
        t.callLog = null;
        setState(guild.id, OPEN(t.channelId), t);
        continue;
      }
      calls.set(vc.id, t.channelId);
      if (!vc.members?.size && !emptyTimers.has(vc.id)) scheduleEmpty(guild, vc.id);
    }
}

export function startTickets(client) {
  restoreCalls(client);
  setInterval(() => sweepTickets(client), 5 * 60_000).unref();
}

/** Varredura: tickets com canal apagado vão para o histórico; os parados fecham sozinhos. */
export async function sweepTickets(client) {
  restoreCalls(client);
  for (const guild of client.guilds.cache.values()) {
    if (!planAllows(guild.id, 'comunidade')) continue; // plano do servidor não inclui
    const c = cfgOf(guild.id);
    for (const t of openTickets(guild.id)) {
      const ch = guild.channels.cache.get(t.channelId);
      if (!ch) {
        deleteState(guild.id, OPEN(t.channelId));
        // apagaram o canal na mão: os logs mostram os nomes no lugar de "# desconhecido"
        await withGuild(
          guild.id,
          async () => {
            if (t.voiceId) {
              clearEmpty(t.voiceId);
              calls.delete(t.voiceId);
              const vc = guild.channels.cache.get(t.voiceId);
              await editTicketLog(guild, t.callLog, callLogPayload(guild, t, { by: t.voiceBy, voiceName: vc?.name ?? t.voiceName, at: t.voiceAt, ended: { mins: callMinutes(t) } }));
              await vc?.delete('Canal do ticket apagado').catch(() => null);
            }
            await editTicketLog(guild, t.openLog, openLogPayload(guild, t, { channelName: t.channelName, closedAt: Date.now() }));
          },
          'tickets',
        ).catch((err) => log.warn('ticket', err.message));
        setState(guild.id, HIST(t.num), { ...t, closedAt: Date.now(), closedBy: null, reason: 'Canal apagado', messages: 0, rating: null });
        continue;
      }
      if (!c.autoCloseHours) continue;
      const last = ch.lastMessageId ? Number(SnowflakeUtil.timestampFrom(ch.lastMessageId)) : t.openedAt;
      if (Date.now() - last > c.autoCloseHours * 3_600_000) await withGuild(guild.id, () => closeTicket(guild, ch, client.user, `Sem mensagens há ${c.autoCloseHours}h`), 'tickets').catch((err) => log.warn('ticket', err.message));
    }
  }
}
