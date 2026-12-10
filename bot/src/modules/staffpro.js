// Staff avançada: metas por período (cada área vira % e a nota geral usa pesos), relatório no fim
// do período, pedidos de ausência com aprovação, hierarquia (upar/rebaixar) e recrutamento com
// escolha de cargos. Tudo configurável no painel → Staff.
import { getGuildConfig, getMember, updateMember, allMembers, getState, setState, deleteState, addTimer, removeTimer, listStaffActions } from '../db/database.js';
import { container, text, sep, section, thumb, row, button, stringSelect, v2, card, COLORS, Style, accentFor } from '../lib/ui.js';
import { E, withGuild } from '../lib/emojis.js';
import { sendLog, log } from '../lib/logger.js';
import { bar, canManageRole, fillTemplate, hasAnyRole, num, ts, truncate } from '../lib/util.js';
import { recordStaffAction } from '../lib/staff.js';
import { liveVoiceSeconds } from './voice.js';

import { planAllows } from '../lib/plans.js';
const DAY = 86_400_000;
const BRT = -3 * 3_600_000; // horário de Brasília (sem horário de verão)
const MONDAY = Date.UTC(2024, 0, 1); // uma segunda-feira, para alinhar as quinzenas

export const staffCfg = (g) => getGuildConfig(g).staff;
export const PERIOD_LABEL = { weekly: 'Semana', biweekly: 'Quinzena', monthly: 'Mês' };

// ── período das metas ──
export function periodBounds(period, now = Date.now()) {
  const d = new Date(now + BRT);
  d.setUTCHours(0, 0, 0, 0);
  let end;
  if (period === 'monthly') {
    d.setUTCDate(1);
    const e = new Date(d);
    e.setUTCMonth(e.getUTCMonth() + 1);
    end = e.getTime();
  } else {
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // volta para a segunda
    const len = period === 'biweekly' ? 14 : 7;
    if (period === 'biweekly' && Math.floor((d.getTime() - MONDAY) / (7 * DAY)) % 2) d.setUTCDate(d.getUTCDate() - 7);
    end = d.getTime() + len * DAY;
  }
  return { start: d.getTime() - BRT, end: end - BRT };
}

/** Período atual (guardado para saber quando fechar e mandar o relatório). */
export function currentPeriod(g) {
  const st = getState(g, 'goals:period');
  if (st?.end > Date.now() && st.period === staffCfg(g).goals.period) return st;
  return { ...periodBounds(staffCfg(g).goals.period), period: staffCfg(g).goals.period };
}

const snapshotOf = (g, userId, d) => ({
  messages: d.stats.messages,
  voiceSeconds: d.stats.voiceSeconds + liveVoiceSeconds(g, userId),
  recmig: d.stats.recruits + d.stats.migrations,
});

/** Começa um período novo: guarda o ponto de partida de todo mundo. */
function startPeriod(g) {
  const per = { ...periodBounds(staffCfg(g).goals.period), period: staffCfg(g).goals.period, startedAt: Date.now() };
  for (const { userId, data } of allMembers(g)) updateMember(g, userId, (d) => void (d.goalBase = { start: per.start, ...snapshotOf(g, userId, data) }));
  setState(g, 'goals:period', per);
  return per;
}

export const isAbsent = (data) => !!data.absence && data.absence.until > Date.now();

/** Progresso de alguém nas metas do período atual. */
export function goalProgress(g, userId, data = null) {
  const cfg = staffCfg(g).goals;
  const per = currentPeriod(g);
  const d = data ?? getMember(g, userId);
  const now = snapshotOf(g, userId, d);
  const base = d.goalBase?.start === per.start ? d.goalBase : { messages: 0, voiceSeconds: 0, recmig: 0 };
  const done = { call: Math.max(0, now.voiceSeconds - base.voiceSeconds), chat: Math.max(0, now.messages - base.messages), recmig: Math.max(0, now.recmig - base.recmig) };
  const target = { call: cfg.callHours * 3600, chat: cfg.messages, recmig: cfg.recmig };
  const areas = {};
  let wsum = 0;
  let score = 0;
  for (const k of ['call', 'chat', 'recmig']) {
    if (!(target[k] > 0)) continue;
    const pct = Math.round((done[k] / target[k]) * 100);
    const w = Math.max(0, Number(cfg.weights?.[k]) || 0);
    areas[k] = { done: done[k], target: target[k], pct, weight: w };
    if (w > 0) {
      wsum += w;
      score += w * Math.min(100, pct);
    }
  }
  const overall = wsum ? Math.round(score / wsum) : 0;
  return { period: per, areas, overall, pass: overall >= (cfg.passPercent || 100), absent: isAbsent(d) };
}

const fmtH = (sec) => `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}m`;
const AREA = {
  call: { name: 'Call', key: 'voice', fmt: (a) => `${fmtH(a.done)} de ${fmtH(a.target)}` },
  chat: { name: 'Chat', key: 'chat', fmt: (a) => `${num(a.done)} de ${num(a.target)} mensagens` },
  recmig: { name: 'Rec/Mig', key: 'recruit', fmt: (a) => `${num(a.done)} de ${num(a.target)}` },
};

/** /mov metas */
export function goalsView(guild, user, member) {
  const g = guild.id;
  const cfg = staffCfg(g).goals;
  if (!cfg.enabled) return card({ body: 'As metas estão desligadas. A administração liga no painel do site → Staff → Metas.', color: COLORS.warning, ephemeral: true });
  const p = goalProgress(g, user.id);
  const exempt = member && hasAnyRole(member, cfg.exemptRoles);
  const lines = Object.entries(p.areas).map(([k, a]) => `${E[AREA[k].key]} **${AREA[k].name}** ${bar(Math.min(100, a.pct), 100, 10)} **${a.pct}%**\n-# ${AREA[k].fmt(a)}${a.weight ? ` • peso ${a.weight}%` : ' • não conta na nota'}`);
  const status = p.absent
    ? `${E.time} Ausente até ${ts(getMember(g, user.id).absence.until, 'D')} — fora das metas.`
    : exempt
      ? '-# Este cargo está fora das metas.'
      : p.pass
        ? `${E.ok} Meta batida!`
        : `Faltam **${Math.max(0, (cfg.passPercent || 100) - p.overall)}%** para bater a meta.`;
  const title = `Metas de ${member?.displayName ?? user.username}`; // frase inteira para o tradutor
  return v2([
    container(
      [
        section([`## ${E.mov} ${title}`, `-# ${PERIOD_LABEL[p.period.period] ?? 'Período'} de ${ts(p.period.start, 'd')} a ${ts(p.period.end - 1, 'd')} • fecha ${ts(p.period.end, 'R')}`], thumb(user.displayAvatarURL())),
        sep(),
        text(lines.join('\n') || 'Nenhuma meta definida.'),
        sep(),
        text(`### Nota geral: ${p.overall}%\n${status}`),
      ],
      { accent: accentFor(g) },
    ),
  ]);
}

/** Membros que entram nas metas: têm cargo de staff e não estão isentos. */
async function staffMembers(guild) {
  const s = staffCfg(guild.id);
  const roles = [...new Set([...s.staffRoles, ...s.adminRoles, ...getGuildConfig(guild.id).moderation.modRoles])];
  if (!roles.length) return [];
  await guild.members.fetch().catch(() => null);
  return [...guild.members.cache.values()].filter((m) => !m.user.bot && hasAnyRole(m, roles) && !hasAnyRole(m, s.goals.exemptRoles));
}

/** Relatório no fim do período. */
export async function goalsReport(guild, per) {
  const g = guild.id;
  const cfg = staffCfg(g).goals;
  const people = await staffMembers(guild);
  const rows = people.map((m) => ({ m, p: goalProgress(g, m.id) })).sort((a, b) => b.p.overall - a.p.overall);
  const line = ({ m, p }) => `<@${m.id}> **${p.overall}%**${Object.entries(p.areas).length ? ` -# ${Object.entries(p.areas).map(([k, a]) => `${AREA[k].name} ${a.pct}%`).join(' · ')}` : ''}`;
  const passed = rows.filter((r) => !r.p.absent && r.p.pass);
  const failed = rows.filter((r) => !r.p.absent && !r.p.pass);
  const away = rows.filter((r) => r.p.absent);
  const body = [
    `**${PERIOD_LABEL[per.period] ?? 'Período'}** de ${ts(per.start, 'd')} a ${ts(per.end - 1, 'd')} • meta: nota ${cfg.passPercent || 100}%`,
    `\n${E.ok} **Bateram a meta (${passed.length})**\n${passed.map(line).join('\n') || '—'}`,
    `\n${E.error} **Abaixo da meta (${failed.length})**\n${failed.map(line).join('\n') || '—'}`,
    away.length ? `\n${E.time} **Ausentes (${away.length})**: ${away.map((r) => `<@${r.m.id}>`).join(' ')}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  await sendLog(guild, 'staff', { title: '🎯 Relatório de metas', body: truncate(body, 3900), color: COLORS.brand }, cfg.reportChannelId);
}

export function startGoals(client) {
  const tick = async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!planAllows(guild.id, 'staff')) continue; // plano do servidor não inclui
      const cfg = staffCfg(guild.id).goals;
      if (!cfg.enabled) continue;
      await withGuild(guild.id, async () => {
        const per = getState(guild.id, 'goals:period');
        if (!per || per.period !== cfg.period) return void startPeriod(guild.id); // primeira vez ou trocou o período
        if (Date.now() < per.end) return;
        await goalsReport(guild, per);
        startPeriod(guild.id);
      }, 'staff').catch((err) => log.warn('metas', guild.id, err.message));
    }
  };
  setInterval(tick, 5 * 60_000).unref();
  setTimeout(tick, 15_000).unref?.();
}

// ── ausência ──
export async function requestAbsence(guild, member, days, reason) {
  const cfg = staffCfg(guild.id).absence;
  if (!cfg.enabled) return { error: 'Os pedidos de ausência estão desligados.' };
  const d = Math.min(Math.max(1, days), Math.max(1, cfg.maxDays));
  const chId = cfg.channelId || getGuildConfig(guild.id).logs.staff;
  const ch = chId ? guild.channels.cache.get(chId) : null;
  if (!ch?.isTextBased?.()) return { error: 'O canal de pedidos de ausência não foi escolhido no painel (Staff → Ausência).' };
  const msg = await ch.send(
    v2([
      container(
        [
          section([`## ${E.time} Pedido de ausência`, `**Staff:** ${member}\n**Dias:** ${d} (até ${ts(Date.now() + d * DAY, 'D')})\n**Motivo:** ${truncate(reason || '—', 500)}`], thumb(member.displayAvatarURL())),
          row(button({ id: `mov:absok:${member.id}:${d}`, label: 'Aprovar', emoji: 'bc:ok', style: Style.Success }), button({ id: `mov:absno:${member.id}`, label: 'Recusar', emoji: 'bc:cancel', style: Style.Danger })),
        ],
        { accent: COLORS.warning },
      ),
    ]),
  );
  setState(guild.id, `abs:req:${member.id}`, { days: d, reason, at: Date.now(), channelId: ch.id, messageId: msg.id });
  return { ok: true, channel: ch, days: d };
}

export async function approveAbsence(guild, userId, days, by) {
  const req = getState(guild.id, `abs:req:${userId}`);
  deleteState(guild.id, `abs:req:${userId}`);
  const until = Date.now() + days * DAY;
  updateMember(guild.id, userId, (d) => void (d.absence = { until, reason: req?.reason ?? '', by: by.id }));
  const cfg = staffCfg(guild.id).absence;
  const member = await guild.members.fetch(userId).catch(() => null);
  if (member && cfg.roleId) await member.roles.add(cfg.roleId, 'Ausência aprovada').catch(() => null);
  addTimer({ guildId: guild.id, userId, type: 'absence-end', runAt: until });
  await member?.send(card({ title: '🌴 Ausência aprovada', body: `Sua ausência em **${guild.name}** foi aprovada até ${ts(until, 'f')}. Você fica fora das metas nesse tempo.`, color: COLORS.success })).catch(() => null);
  await sendLog(guild, 'staff', { title: '🌴 Ausência aprovada', body: `<@${userId}> até ${ts(until, 'f')}\n**Por:** ${by}${req?.reason ? `\n**Motivo:** ${truncate(req.reason, 300)}` : ''}`, color: COLORS.success });
  return until;
}

export async function endAbsence(guild, userId, early = false) {
  const data = getMember(guild.id, userId);
  if (!data.absence) return false;
  updateMember(guild.id, userId, (d) => void (d.absence = null));
  removeTimer(guild.id, userId, 'absence-end');
  const cfg = staffCfg(guild.id).absence;
  const member = await guild.members.fetch(userId).catch(() => null);
  if (member && cfg.roleId && member.roles.cache.has(cfg.roleId)) await member.roles.remove(cfg.roleId, 'Ausência terminou').catch(() => null);
  if (!early) await member?.send(card({ body: `Sua ausência em **${guild.name}** terminou. Bem-vindo(a) de volta! 👋`, color: COLORS.brand })).catch(() => null);
  await sendLog(guild, 'staff', { title: '👋 Fim da ausência', body: `<@${userId}> voltou${early ? ' antes do prazo' : ''}.` });
  return true;
}

// ── hierarquia ──
/** Sobe (+1) ou desce (-1) a pessoa na hierarquia da staff. */
export async function moveRank(guild, member, dir, by, reason = '') {
  const h = staffCfg(guild.id).hierarchy.filter((id) => guild.roles.cache.has(id));
  if (!h.length) return { error: 'Monte a hierarquia da staff no painel do site (Staff → Hierarquia).' };
  const idx = h.reduce((max, id, i) => (member.roles.cache.has(id) ? i : max), -1);
  const next = idx + dir;
  if (dir > 0 && idx === h.length - 1) return { error: `${member} já está no topo da hierarquia.` };
  if (dir < 0 && idx < 0) return { error: `${member} não está na hierarquia da staff.` };
  const me = guild.members.me;
  const toRemove = h.filter((id) => member.roles.cache.has(id));
  const toAdd = next >= 0 ? h[next] : null;
  for (const id of [...toRemove, toAdd].filter(Boolean)) if (!canManageRole(me, guild.roles.cache.get(id))) return { error: `Não consigo mexer no cargo <@&${id}> (está acima do meu).` };
  if (toRemove.length) await member.roles.remove(toRemove, `${dir > 0 ? 'Promovido' : 'Rebaixado'} por ${by.username ?? by.user?.username}`).catch(() => null);
  if (toAdd) await member.roles.add(toAdd, `${dir > 0 ? 'Promovido' : 'Rebaixado'} por ${by.username ?? by.user?.username}`).catch(() => null);
  const from = idx >= 0 ? h[idx] : null;
  const title = dir > 0 ? '⬆️ Promoção na staff' : '⬇️ Rebaixamento na staff';
  const body = `${member} ${toAdd ? `agora é <@&${toAdd}>` : 'saiu da staff'}${from ? ` (era <@&${from}>)` : ''}.\n**Por:** ${by}${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}`;
  await sendLog(guild, 'staff', { title, body, color: dir > 0 ? COLORS.success : COLORS.warning, thumbnail: member.displayAvatarURL() });
  await member.send(card({ title, body: `Em **${guild.name}**: ${toAdd ? `você agora é **${guild.roles.cache.get(toAdd)?.name}**` : 'você saiu da staff'}.${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}`, color: dir > 0 ? COLORS.success : COLORS.warning })).catch(() => null);
  return { title, body, toAdd, from };
}

// ── recrutamento ──
/** Já foi recrutado antes? (quando o servidor só conta um recrutamento por pessoa) */
export function previousRecruit(g, targetId) {
  if (!staffCfg(g).recruit.uniqueTarget) return null;
  return listStaffActions(g, 'recruit', { targetId, limit: 1 })[0] ?? null;
}

/** Cargos que o staff pode escolher na hora de recrutar (os que existem e o bot consegue dar). */
export const choosableRoles = (guild) => staffCfg(guild.id).recruit.choosableRoles.map((id) => guild.roles.cache.get(id)).filter((r) => r && canManageRole(guild.members.me, r));

export function recruitPicker(guild, member, staffId) {
  const roles = choosableRoles(guild);
  const max = Math.max(1, Math.min(staffCfg(guild.id).recruit.maxChoices || 1, roles.length));
  return v2(
    [
      container(
        [
          text(`## ${E.recruit} Recrutar ${member.displayName}\nEscolha quais cargos ${member} vai receber${max > 1 ? ` (até ${max})` : ''}.`),
          row(stringSelect({ id: `recrutar:roles:${member.id}:${staffId}`, placeholder: 'Cargos do recrutamento…', min: 1, max, options: roles.slice(0, 25).map((r) => ({ label: r.name, value: r.id, emoji: 'bc:roles' })) })),
          row(button({ id: `recrutar:go:${member.id}:${staffId}`, label: 'Recrutar sem cargos extras', emoji: 'bc:recruit' }), button({ id: `recrutar:no:${member.id}:${staffId}`, label: 'Cancelar', emoji: 'bc:cancel' })),
        ],
        { accent: accentFor(guild.id) },
      ),
    ],
    { ephemeral: true },
  );
}

/** Conclui o recrutamento: cargos fixos + escolhidos, tira o cargo de visitante, conta e avisa. */
export async function finishRecruit(guild, staff, member, chosen = []) {
  const cfg = staffCfg(guild.id).recruit;
  const reason = `Recrutado por ${staff.username ?? staff.user?.username}`;
  const me = guild.members.me;
  const allowed = new Set(choosableRoles(guild).map((r) => r.id));
  const ids = [...new Set([...cfg.roles, ...chosen.filter((id) => allowed.has(id))])];
  const roles = ids.map((id) => guild.roles.cache.get(id)).filter((r) => r && canManageRole(me, r) && !member.roles.cache.has(r.id));
  if (roles.length) await member.roles.add(roles, reason).catch(() => null);
  if (cfg.removeRoleId && member.roles.cache.has(cfg.removeRoleId)) await member.roles.remove(cfg.removeRoleId, reason).catch(() => null);
  const total = recordStaffAction(guild.id, staff.id, member.id, 'recruit', { roles: roles.map((r) => r.id) });
  const rolesText = roles.map((r) => `<@&${r.id}>`).join(' ') || '—';
  await sendLog(guild, 'staff', { title: '🧲 Recrutamento', body: `**Recrutado:** ${member}\n**Por:** <@${staff.id}>\n**Cargos:** ${rolesText}`, thumbnail: member.displayAvatarURL() }, cfg.logChannelId);
  if (cfg.dmMessage?.trim())
    await member
      .send(card({ title: `👋 ${guild.name}`, body: fillTemplate(cfg.dmMessage, { user: `${member}`, username: member.user.username, server: guild.name, staff: `<@${staff.id}>` }), color: COLORS.brand }))
      .catch(() => null);
  return card({
    title: '🧲 Novo recrutamento',
    body: `${member} foi recrutado(a) por <@${staff.id}>!\n**Cargos:** ${rolesText}`,
    color: COLORS.success,
    footer: `${num(total)} recrutamentos`,
    thumbnail: member.displayAvatarURL(),
    mentions: [member.id],
  });
}
