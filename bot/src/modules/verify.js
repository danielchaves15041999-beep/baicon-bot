// Verificação por foto (v2).
//  • Painel no Discord: a pessoa clica em "Pedir verificação", manda a foto (e responde a pergunta, se tiver).
//  • O pedido chega no canal dos verificadores com Aprovar / Recusar. Só verificadores respondem
//    (cargos e pessoas escolhidos no painel; sem ninguém escolhido, a staff).
//  • Canais "só verificado posta foto": foto, vídeo e link de imagem de quem não é verificado são apagados.
// Tudo configurado em staff.verify (painel → Staff → Verificação por foto).
import { AttachmentBuilder } from 'discord.js';
import { getGuildConfig, getState, setState, deleteState } from '../db/database.js';
import { container, text, sep, section, thumb, gallery, row, button, v2, card, success, failure, modal, label, textInput, fileUpload, readModal, forEdit, COLORS, Style, accentFor } from '../lib/ui.js';
import { E } from '../lib/emojis.js';
import { canManageRole, hasAnyRole, ts, num, truncate } from '../lib/util.js';
import { isVerifier } from '../lib/access.js';
import { recordStaffAction } from '../lib/staff.js';
import { sendLog, log } from '../lib/logger.js';
import { layoutPanel, STYLE_OF } from '../lib/panelLayout.js';

const MIN = 60_000;
const MAX_PHOTO = 10 * 1024 * 1024; // limite de upload do bot
const cfgOf = (guildId) => getGuildConfig(guildId).staff.verify;
const reqKey = (userId) => `verify:req:${userId}`; // pedido aberto de alguém → { channelId, messageId }
const msgKey = (messageId) => `verify:msg:${messageId}`; // dados do card de um pedido (para editar depois)
const coolKey = (userId) => `verify:cool:${userId}`; // recusado: pode pedir de novo depois de…

/** Canal onde chegam os pedidos (vazio = canal dos comprovantes = log de staff). */
function requestsChannel(guild) {
  const v = cfgOf(guild.id);
  const id = v.panel.requestsChannelId || v.logChannelId || getGuildConfig(guild.id).logs.staff;
  const ch = id ? guild.channels.cache.get(id) : null;
  return ch?.isTextBased?.() ? ch : null;
}

// ───────────────────────── painel ─────────────────────────
export function verifyPanel(guildId) {
  const p = cfgOf(guildId).panel;
  return v2([
    layoutPanel(p.layout, {
      head: [`## ${p.title || 'Verificação'}`, p.text?.trim() ? p.text : null],
      image: p.image,
      actions: [row(button({ id: 'verificar:pedir', label: p.buttonLabel || 'Pedir verificação', emoji: p.buttonEmoji || 'bc:verify', style: STYLE_OF[p.buttonStyle] ?? Style.Success }))],
      accent: accentFor(guildId),
    }),
  ]);
}

const PANEL_KEY = 'verify:panel'; // mensagem publicada → { channelId, messageId }

/** Publica o painel. Publicar de novo apaga a mensagem antiga. */
export async function postVerifyPanel(guild) {
  const id = cfgOf(guild.id).panel.channelId;
  const ch = id ? guild.channels.cache.get(id) : null;
  if (!ch?.isTextBased?.()) throw new Error('Escolha e salve o canal do painel antes.');
  const old = getState(guild.id, PANEL_KEY);
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  const msg = await ch.send(verifyPanel(guild.id));
  setState(guild.id, PANEL_KEY, { channelId: ch.id, messageId: msg.id });
  return msg;
}

/** Painel já publicado: atualiza com a configuração nova (salvar no site). */
export async function refreshVerifyPanel(guild) {
  const st = getState(guild.id, PANEL_KEY);
  if (!st?.messageId) return;
  const msg = await guild.channels.cache.get(st.channelId)?.messages?.fetch(st.messageId).catch(() => null);
  if (!msg) return deleteState(guild.id, PANEL_KEY);
  await msg.edit({ components: verifyPanel(guild.id).components }).catch((err) => log.warn('verify', 'painel', err.message));
}

// ───────────────────────── pedido ─────────────────────────
/** Mensagem de erro se a pessoa não pode pedir agora (ou null). */
async function requestBlock(member) {
  const v = cfgOf(member.guild.id);
  if (!v.roleId) return 'A verificação ainda não foi configurada neste servidor.';
  if (member.roles.cache.has(v.roleId)) return 'Você já está verificado(a)!';
  const open = getState(member.guild.id, reqKey(member.id));
  if (open) {
    // o pedido ainda existe? (alguém pode ter apagado a mensagem)
    const msg = await member.guild.channels.cache.get(open.channelId)?.messages?.fetch(open.messageId).catch(() => null);
    if (msg) return 'Seu pedido já está com os verificadores. Espere a resposta.';
    deleteState(member.guild.id, reqKey(member.id));
    deleteState(member.guild.id, msgKey(open.messageId));
  }
  const until = getState(member.guild.id, coolKey(member.id));
  if (until && until > Date.now()) return `Seu último pedido foi recusado. Você pode pedir de novo ${ts(until, 'R')}.`;
  return null;
}

function requestModal(guildId) {
  const p = cfgOf(guildId).panel;
  const comps = [text('Um verificador vai olhar seu pedido. Você recebe a resposta no privado.')];
  if (p.askPhoto) comps.push(label('Sua foto', fileUpload({ id: 'foto', min: 1, max: 1, required: true }), p.photoHint?.trim() || undefined));
  if (p.question?.trim()) comps.push(label(p.question.trim(), textInput({ id: 'resposta', paragraph: true, max: 500, required: true })));
  return modal('verificar:enviar', p.title?.trim() || 'Verificação', comps);
}

/** Botão "Pedir verificação" do painel. */
export async function startRequest(interaction) {
  const block = await requestBlock(interaction.member);
  if (block) return interaction.reply(failure(block));
  const p = cfgOf(interaction.guildId).panel;
  if (p.askPhoto || p.question?.trim()) return interaction.showModal(requestModal(interaction.guildId));
  return submitRequest(interaction); // sem foto e sem pergunta: o pedido vai direto
}

/** Card do pedido no canal dos verificadores. state: null = esperando resposta. */
function requestCard(guildId, d, state = null, { ping = [] } = {}) {
  const lines = [
    `**Membro:** <@${d.userId}> (\`${d.userId}\`)`,
    `**Conta criada:** ${ts(d.createdAt, 'R')}`,
    d.joinedAt ? `**Entrou no servidor:** ${ts(d.joinedAt, 'R')}` : null,
    d.answer ? `**${truncate(d.question || 'Resposta', 80)}**\n${truncate(d.answer, 600)}` : null,
  ].filter(Boolean);
  const blocks = [];
  if (ping.length) blocks.push(text(ping.map((id) => `<@&${id}>`).join(' ')));
  blocks.push(section([`## ${E.verify} Pedido de verificação`, lines.join('\n')], thumb(d.avatar)));
  if (d.file) blocks.push(gallery(`attachment://${d.file}`));
  blocks.push(sep());
  let accent = COLORS.warning;
  if (!state) {
    blocks.push(text(`-# Pedido ${ts(d.at, 'R')} • só verificadores podem responder`));
    blocks.push(row(
      button({ id: `verificar:ok:${d.userId}`, label: 'Aprovar', emoji: 'bc:ok', style: Style.Success }),
      button({ id: `verificar:no:${d.userId}`, label: 'Recusar', emoji: 'bc:cancel', style: Style.Danger }),
    ));
  } else if (state.kind === 'ok') {
    accent = COLORS.success;
    blocks.push(text(`${E.ok} **Aprovado por** <@${state.by}> ${ts(state.at, 'R')}`));
    blocks.push(row(button({ id: `verificar:tirar:${d.userId}`, label: 'Tirar verificação', emoji: 'bc:cancel' })));
  } else if (state.kind === 'no') {
    accent = COLORS.danger;
    blocks.push(text(`${E.error} **Recusado por** <@${state.by}> ${ts(state.at, 'R')}${state.reason ? `\n**Motivo:** ${truncate(state.reason, 300)}` : ''}`));
  } else if (state.kind === 'removed') {
    accent = COLORS.danger;
    blocks.push(text(`${E.error} **Verificação tirada por** <@${state.by}> ${ts(state.at, 'R')}`));
  } else if (state.kind === 'left') {
    accent = COLORS.danger;
    blocks.push(text(`${E.error} A pessoa saiu do servidor antes da resposta.`));
  }
  const payload = v2([container(blocks, { accent })], { mentions: [d.userId] });
  payload.allowedMentions = { users: [], roles: ping, parse: [] }; // só marca os verificadores
  return payload;
}

/** Modal enviado (ou clique direto): manda o pedido para os verificadores. */
export async function submitRequest(interaction) {
  const { guild, member } = interaction;
  const block = await requestBlock(member);
  if (block) return interaction.reply(failure(block));
  const v = cfgOf(guild.id);
  const values = interaction.isModalSubmit() ? readModal(interaction) : {};
  const photo = [values.foto ?? []].flat()[0] ?? null;
  if (v.panel.askPhoto) {
    if (!photo) return interaction.reply(failure('Mande uma foto para pedir a verificação.'));
    if (!String(photo.content_type ?? '').startsWith('image/')) return interaction.reply(failure('O arquivo precisa ser uma foto (PNG, JPG, GIF ou WEBP).'));
    if (photo.size > MAX_PHOTO) return interaction.reply(failure('A foto pode ter no máximo 10 MB.'));
  }
  const ch = requestsChannel(guild);
  if (!ch) return interaction.reply(failure('Os pedidos de verificação ainda não foram configurados. Avise a staff.'));
  await interaction.deferReply({ flags: 64 });

  const ext = (String(photo?.filename ?? 'foto.png').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png';
  const file = photo ? new AttachmentBuilder(photo.url, { name: `verificacao-${member.id}.${ext}` }) : null;
  const data = {
    userId: member.id,
    avatar: member.displayAvatarURL({ size: 256 }),
    createdAt: member.user.createdTimestamp,
    joinedAt: member.joinedTimestamp ?? null,
    question: v.panel.question?.trim() || '',
    answer: String(values.resposta ?? '').trim(),
    file: file?.name ?? null,
    at: Date.now(),
  };
  const ping = v.panel.pingVerifiers ? (v.verifierRoles ?? []).filter((id) => guild.roles.cache.has(id)).slice(0, 10) : [];
  const msg = await ch.send({ ...requestCard(guild.id, data, null, { ping }), files: file ? [file] : [] }).catch((e) => {
    log.warn(`Pedido de verificação não foi enviado em #${ch.name}: ${e.message}`);
    return null;
  });
  if (!msg) return interaction.editReply(forEdit(failure('Não consegui mandar seu pedido para os verificadores. Avise a staff.')));
  setState(guild.id, reqKey(member.id), { channelId: ch.id, messageId: msg.id, at: data.at });
  setState(guild.id, msgKey(msg.id), data);
  return interaction.editReply(forEdit(success('Pedido enviado! Um verificador vai olhar e você recebe a resposta no privado.')));
}

// ───────────────────────── respostas ─────────────────────────
/**
 * Dá o cargo de verificado. Retorna { ok, member, total, already } ou { error, left }.
 * Conta uma verificação para quem aprovou (pontos da movimentação).
 */
export async function approve(guild, userId, by) {
  const v = cfgOf(guild.id);
  if (!v.roleId) return { error: 'O cargo de verificado não foi escolhido no painel (Staff → Verificação por foto).' };
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return { error: 'A pessoa saiu do servidor.', left: true };
  const role = guild.roles.cache.get(v.roleId);
  if (!role || !canManageRole(guild.members.me, role)) return { error: 'Não consigo dar o cargo de verificado. Deixe o cargo do bot acima dele.' };
  deleteState(guild.id, coolKey(userId));
  if (member.roles.cache.has(role.id)) return { ok: true, member, already: true, total: null };
  const reason = `Verificado por ${by.username}`;
  const added = await member.roles.add(role, reason).then(() => true).catch(() => false);
  if (!added) return { error: 'O Discord não deixou dar o cargo de verificado. Confira as permissões do bot.' };
  if (v.removeRoleId && member.roles.cache.has(v.removeRoleId)) await member.roles.remove(v.removeRoleId, reason).catch(() => null);
  const total = recordStaffAction(guild.id, by.id, member.id, 'verify');
  if (v.panel.dmResult) {
    const photos = (v.photoOnly.channels ?? []).filter((id) => guild.channels.cache.has(id)).slice(0, 5);
    await member
      .send(card({ title: '✅ Verificação aprovada', body: `Você foi verificado(a) em **${guild.name}**!${photos.length ? `\nAgora você pode postar fotos em ${photos.map((id) => `<#${id}>`).join(', ')}.` : ''}`, color: COLORS.success }))
      .catch(() => null);
  }
  return { ok: true, member, total };
}

/** Recusa: a pessoa só pode pedir de novo depois do tempo escolhido no painel. */
async function reject(guild, userId, reason) {
  const v = cfgOf(guild.id);
  const mins = Math.max(0, Number(v.panel.cooldownMinutes) || 0);
  const until = mins ? Date.now() + mins * MIN : null;
  if (until) setState(guild.id, coolKey(userId), until);
  if (!v.panel.dmResult) return;
  const member = await guild.members.fetch(userId).catch(() => null);
  await member
    ?.send(card({ title: '❌ Verificação recusada', body: `Seu pedido de verificação em **${guild.name}** foi recusado.${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}${until ? `\nVocê pode pedir de novo ${ts(until, 'R')}.` : ''}`, color: COLORS.danger }))
    .catch(() => null);
}

/** Tira o cargo de verificado (e devolve o de não verificado, se tiver). */
export async function unverify(guild, userId, by) {
  const v = cfgOf(guild.id);
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return { error: 'A pessoa saiu do servidor.' };
  if (!v.roleId || !member.roles.cache.has(v.roleId)) return { error: `${member} não está verificado(a).` };
  const reason = `Verificação tirada por ${by.username}`;
  const ok = await member.roles.remove(v.roleId, reason).then(() => true).catch(() => false);
  if (!ok) return { error: 'O Discord não deixou tirar o cargo. Deixe o cargo do bot acima dele.' };
  if (v.removeRoleId && !member.roles.cache.has(v.removeRoleId)) await member.roles.add(v.removeRoleId, reason).catch(() => null);
  return { ok: true, member };
}

/** Edita o card do pedido; se o Discord recusar a foto na edição, edita sem ela. */
async function renderAnswer(interaction, data, state) {
  try {
    await interaction.editReply(forEdit(requestCard(interaction.guildId, data, state)));
  } catch (err) {
    if (!data.file) throw err;
    await interaction.editReply(forEdit(requestCard(interaction.guildId, { ...data, file: null }, state)));
  }
}

/** Dados do card salvos; pedidos antigos sem dados viram um card mínimo. */
async function cardData(interaction, userId) {
  const saved = getState(interaction.guildId, msgKey(interaction.message.id));
  if (saved) return saved;
  const user = await interaction.client.users.fetch(userId).catch(() => null);
  return { userId, avatar: (user ?? interaction.client.user).displayAvatarURL({ size: 256 }), createdAt: user?.createdTimestamp ?? Date.now(), joinedAt: null, question: '', answer: '', file: interaction.message.attachments.first()?.name ?? null, at: interaction.message.createdTimestamp };
}

/** Pedido terminou (aprovado/recusado): libera a pessoa para um pedido novo no futuro. */
function closeRequest(guildId, userId, messageId) {
  const open = getState(guildId, reqKey(userId));
  if (open?.messageId === messageId) deleteState(guildId, reqKey(userId));
}

async function logApproval(guild, member, by, url) {
  const v = cfgOf(guild.id);
  const logId = v.logChannelId || getGuildConfig(guild.id).logs.staff;
  if (!logId || logId === requestsChannel(guild)?.id) return; // o próprio pedido já é o registro
  await sendLog(guild, 'staff', { title: '✅ Membro verificado', body: `**Membro:** ${member} (\`${member.id}\`)\n**Verificador:** ${by}${url ? `\n[Ver o pedido](${url})` : ''}`, thumbnail: member.displayAvatarURL(), color: COLORS.success }, logId);
}

/** Erro se quem clicou não pode responder este pedido agora (ou null). */
function answerBlock(interaction, userId, data) {
  if (userId === interaction.user.id) return 'Você não pode responder o seu próprio pedido.';
  if (data?.status === 'ok') return 'Esse pedido já foi aprovado.';
  return null;
}

export async function answerApprove(interaction, userId) {
  const saved = getState(interaction.guildId, msgKey(interaction.message.id));
  const block = answerBlock(interaction, userId, saved);
  if (block) return interaction.reply(failure(block));
  await interaction.deferUpdate();
  const data = saved ?? (await cardData(interaction, userId));
  const res = await approve(interaction.guild, userId, interaction.user);
  if (res.error && !res.left) return interaction.followUp(failure(res.error));
  closeRequest(interaction.guildId, userId, interaction.message.id);
  if (res.left) {
    deleteState(interaction.guildId, msgKey(interaction.message.id));
    return renderAnswer(interaction, data, { kind: 'left' });
  }
  setState(interaction.guildId, msgKey(interaction.message.id), { ...data, status: 'ok' }); // guardado para "Tirar verificação"
  await renderAnswer(interaction, data, { kind: 'ok', by: interaction.user.id, at: Date.now() });
  if (!res.already) await logApproval(interaction.guild, res.member, interaction.user, interaction.message.url);
  return interaction.followUp(success(res.already ? `${res.member} já estava verificado(a).` : `${res.member} foi verificado(a)!${res.total ? ` Você tem **${num(res.total)}** verificações.` : ''}`));
}

export function rejectModal(userId) {
  return modal(`verificar:motivo:${userId}`, 'Recusar verificação', [
    label('Motivo', textInput({ id: 'motivo', paragraph: true, max: 300, required: false, placeholder: 'Ex.: a foto está cortada, mande de novo' }), 'A pessoa recebe no privado'),
  ]);
}

export async function answerReject(interaction, userId) {
  const reason = String(readModal(interaction).motivo ?? '').trim();
  const saved = getState(interaction.guildId, msgKey(interaction.message.id));
  const block = answerBlock(interaction, userId, saved);
  if (block) return interaction.reply(failure(block));
  await interaction.deferUpdate();
  const data = saved ?? (await cardData(interaction, userId));
  closeRequest(interaction.guildId, userId, interaction.message.id);
  deleteState(interaction.guildId, msgKey(interaction.message.id));
  await renderAnswer(interaction, data, { kind: 'no', by: interaction.user.id, at: Date.now(), reason });
  await reject(interaction.guild, userId, reason);
}

export async function answerRemove(interaction, userId) {
  await interaction.deferUpdate();
  const res = await unverify(interaction.guild, userId, interaction.user);
  if (res.error) return interaction.followUp(failure(res.error));
  const data = await cardData(interaction, userId);
  deleteState(interaction.guildId, msgKey(interaction.message.id));
  await renderAnswer(interaction, data, { kind: 'removed', by: interaction.user.id, at: Date.now() });
  return interaction.followUp(success(`Verificação de ${res.member} tirada.`));
}

/** /verificar direto: se a pessoa tinha um pedido aberto, o card dele vira "aprovado". */
export async function closeOpenRequestAsApproved(guild, userId, by) {
  const open = getState(guild.id, reqKey(userId));
  if (!open) return;
  deleteState(guild.id, reqKey(userId));
  const data = getState(guild.id, msgKey(open.messageId));
  const msg = await guild.channels.cache.get(open.channelId)?.messages?.fetch(open.messageId).catch(() => null);
  if (!msg || !data) return;
  const state = { kind: 'ok', by: by.id, at: Date.now() };
  await msg.edit(forEdit(requestCard(guild.id, data, state))).catch(() => msg.edit(forEdit(requestCard(guild.id, { ...data, file: null }, state))).catch(() => null));
}

// ───────────────────────── só verificado posta foto ─────────────────────────
const MEDIA_FILE = /\.(png|jpe?g|gif|webp|bmp|heic|avif|mp4|mov|webm|mkv)$/i;
const MEDIA_LINK = /https?:\/\/\S+\.(png|jpe?g|gif|webp|bmp|avif|mp4|mov|webm)(\?\S*)?(\s|$)|https?:\/\/(\S+\.)?(tenor\.com|giphy\.com|imgur\.com|gyazo\.com|prnt\.sc)\//i;
const lastNotice = new Map(); // guild:usuário → último aviso (no máximo um a cada 30 s)

/** Apaga foto/vídeo de quem não é verificado nos canais escolhidos. true = apagou. */
export async function photoGate(message) {
  const v = cfgOf(message.guildId);
  const po = v.photoOnly;
  if (!v.roleId || !po?.channels?.length) return false;
  const parentId = message.channel?.parentId;
  if (!po.channels.includes(message.channelId) && !(parentId && po.channels.includes(parentId))) return false;
  const media =
    message.attachments.some((a) => /^(image|video)\//.test(a.contentType ?? '') || MEDIA_FILE.test(a.name ?? '')) ||
    (po.links && MEDIA_LINK.test(message.content ?? ''));
  if (!media) return false;
  const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member || member.roles.cache.has(v.roleId) || hasAnyRole(member, po.allowRoles ?? []) || isVerifier(member)) return false;
  const deleted = await message.delete().then(() => true).catch(() => false);
  if (!deleted) return false;
  const key = `${message.guildId}:${member.id}`;
  if (Date.now() - (lastNotice.get(key) ?? 0) < 30_000) return true;
  lastNotice.set(key, Date.now());
  const where = v.panel.channelId ? `<#${v.panel.channelId}>` : '';
  const body = po.warnText?.trim()
    ? po.warnText.replaceAll('{user}', `${member}`).replaceAll('{canal}', where || '#verificação')
    : `${member}, só quem é verificado(a) pode mandar foto aqui.${where ? ` Peça a sua verificação em ${where}.` : ''}`;
  const warn = await message.channel.send(card({ body: `${E.error} ${body}`, color: COLORS.danger, mentions: [member.id] })).catch(() => null);
  if (warn) setTimeout(() => warn.delete().catch(() => null), 10_000).unref?.();
  return true;
}
