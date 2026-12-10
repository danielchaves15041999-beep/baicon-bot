// FiveM / RP: facção com farm e metas por período, baú (estoque), bate-ponto, alistamento (set),
// advertências em escada (ADV 1, 2, 3…), ações com vagas e encomendas. Tudo configurado no painel → FiveM.
// O status da cidade (servidor FiveM) fica em modules/cidade.js.
import { getGuildConfig, getMember, updateMember, allMembers, getState, setState, deleteState, listState } from '../db/database.js';
import {
  container, text, sep, section, thumb, row, button, stringSelect, userSelect, gallery, v2, card, COLORS, Style, accentFor,
  modal, label, textInput, fileUpload, isHex, hexToInt,
} from '../lib/ui.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { E, emojiText, withGuild } from '../lib/emojis.js';
import { sendLog, log } from '../lib/logger.js';
import { bar, canManageRole, fillTemplate, hasAnyRole, num, ts, truncate, clamp } from '../lib/util.js';
import { hasLevel } from '../lib/access.js';
import { recordStaffAction } from '../lib/staff.js';
import { layoutPanel } from '../lib/panelLayout.js';

import { planAllows } from '../lib/plans.js';
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const BRT = -3 * HOUR; // horário de Brasília (sem horário de verão)

export const cfgOf = (g) => getGuildConfig(g).fivem;
export const itemsOf = (g) => cfgOf(g).items.filter((i) => i.id && i.name);
export const itemById = (g, id) => itemsOf(g).find((i) => i.id === id) ?? null;
export const itemIcon = (item) => emojiText(item?.emoji, '📦');
export const itemName = (g, id) => (id === 'total' ? 'no total' : (itemById(g, id)?.name ?? id));
const itemTag = (g, id) => (id === 'total' ? '**Total** (qualquer item)' : `${itemIcon(itemById(g, id))} ${itemName(g, id)}`);
const sumOf = (obj) => Object.values(obj ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);
export const fmtH = (sec) => `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}m`;
export const PERIOD_LABEL = { weekly: 'Semana', biweekly: 'Quinzena', monthly: 'Mês' };
const fvLog = (guild, payload, channelId = null) => sendLog(guild, 'staff', payload, channelId || cfgOf(guild.id).logChannelId);

// ── visual (cada página da FiveM no site tem a parte "Visual"): cards V2, botões e emojis ──
const LOOK = DEFAULT_GUILD_CONFIG.fivem.look;
const STYLES = { primary: Style.Primary, secondary: Style.Secondary, success: Style.Success, danger: Style.Danger };
const lookOf = (g) => cfgOf(g).look ?? LOOK;
/** Emoji salvo → texto do Discord. '' = a pessoa tirou o emoji; inválido (ex.: servidor que o bot saiu) = o padrão. */
const glyph = (value, def) => (value === '' ? '' : emojiText(value ?? def, emojiText(def, '')));
/** Emoji de status (troféu, medalhas, em serviço…) pronto para texto. */
export const fvEmoji = (g, key) => glyph(lookOf(g).emojis?.[key], LOOK.emojis[key]);
/** Emoji de um botão para usar em texto (ex.: o status "Entregue" mostra o emoji do botão Entregue). */
const btnEmoji = (g, key) => glyph(lookOf(g).buttons?.[key]?.emoji, LOOK.buttons[key].emoji);
/** Botão com o texto, emoji e cor escolhidos no painel. */
export function fvButton(g, key, id, extra = {}) {
  const def = LOOK.buttons[key];
  const b = { ...def, ...(lookOf(g).buttons?.[key] ?? {}) };
  return button({ id, label: String(b.label ?? '').trim() || def.label, emoji: b.emoji === '' ? undefined : b.emoji || def.emoji, style: STYLES[b.style] ?? STYLES[def.style] ?? Style.Secondary, ...extra });
}
/** Card salvo (o alistamento usa recruit.panelText; a cidade usa city.title e city.image). */
export function lookCard(g, key) {
  const c = cfgOf(g);
  const v = { ...LOOK.cards[key], ...(lookOf(g).cards?.[key] ?? {}) };
  if (key === 'recruit') v.text = c.recruit.panelText;
  if (key === 'city') Object.assign(v, { title: c.city.title, image: c.city.image });
  return v;
}
export const cardEmoji = (g, key) => glyph(lookCard(g, key).emoji, LOOK.cards[key].emoji);
/** "📦 Farm da facção #12": emoji + título do card (+ complemento). */
export function cardHead(g, key, extra = '') {
  const title = String(lookCard(g, key).title ?? '').trim() || LOOK.cards[key].title || '';
  return [cardEmoji(g, key), title, extra].filter(Boolean).join(' ');
}
/** Cor da barra do card: a escolhida, senão a padrão (a do sistema em Cores). */
export const cardColor = (g, key, fallback = accentFor(g)) => (isHex(lookCard(g, key).color) ? hexToInt(lookCard(g, key).color) : fallback);
export const cardText = (g, key) => (String(lookCard(g, key).text ?? '').trim() ? text(String(lookCard(g, key).text).trim()) : null);
export const cardImage = (g, key) => (/^https?:\/\/\S+$/.test(lookCard(g, key).image ?? '') ? gallery(lookCard(g, key).image) : null);
/** Painel fixo (farm, baú, ponto, alistamento, cidade) na ordem escolhida no site (imagem, botões, rodapé…). */
export function panelBox(g, key, parts) {
  const v = lookCard(g, key);
  return layoutPanel(v.layout, { image: v.image, accent: cardColor(g, key), defaults: LOOK.cards[key]?.layout, ...parts });
}

// ── quem é quem ──
/** Liderança: quem administra o servidor ou tem um cargo de liderança da FiveM. */
export const isLeader = (member) => !!member && (hasLevel(member, 'admin') || hasAnyRole(member, cfgOf(member.guild.id).leaderRoles));
/** Membro da facção (vazio no painel = qualquer pessoa do servidor). */
export function isMember(member) {
  if (!member) return false;
  const c = cfgOf(member.guild.id);
  return !c.memberRoles.length || hasAnyRole(member, c.memberRoles) || isLeader(member);
}
export const canApproveFarm = (m) => isLeader(m) || hasAnyRole(m, cfgOf(m.guild.id).farm.approverRoles);
export const canApproveRecruit = (m) => isLeader(m) || hasAnyRole(m, cfgOf(m.guild.id).recruit.approverRoles);
export const canWithdraw = (m) => isLeader(m) || hasAnyRole(m, cfgOf(m.guild.id).chest.withdrawRoles);
export function canDeposit(m) {
  const roles = cfgOf(m.guild.id).chest.depositRoles;
  return roles.length ? hasAnyRole(m, roles) || isLeader(m) : isMember(m);
}
export function canPonto(m) {
  const c = cfgOf(m.guild.id);
  const roles = c.ponto.roles.length ? c.ponto.roles : c.memberRoles;
  return !roles.length || hasAnyRole(m, roles) || isLeader(m);
}
export const canCreateAction = (m) => isLeader(m) || hasAnyRole(m, cfgOf(m.guild.id).actions.creatorRoles);
export const canOrder = (m) => isLeader(m) || hasAnyRole(m, cfgOf(m.guild.id).orders.creatorRoles);

// ── período (semana, quinzena ou mês) ──
function nextWeekday(now, weekday, hour) {
  const d = new Date(now + BRT); // campos UTC = hora de Brasília
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour));
  t.setUTCDate(t.getUTCDate() + ((weekday - d.getUTCDay() + 7) % 7));
  if (t.getTime() <= d.getTime()) t.setUTCDate(t.getUTCDate() + 7);
  return t.getTime() - BRT;
}

/** Começo e fim do período que contém `now`, pelo dia e hora de fechamento escolhidos. */
export function periodBounds(c, now = Date.now()) {
  const hour = clamp(Math.floor(Number(c.closeHour) || 0), 0, 23);
  const wd = clamp(Math.floor(Number(c.closeWeekday) || 0), 0, 6);
  if (c.period === 'monthly') {
    // fecha no último dia do mês, na hora escolhida
    const d = new Date(now + BRT);
    let end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, hour) - BRT;
    if (end <= now) end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0, hour) - BRT;
    const e = new Date(end + BRT);
    return { start: Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), 0, hour) - BRT, end, period: 'monthly' };
  }
  let end = nextWeekday(now, wd, hour);
  if (c.period === 'biweekly') {
    const ref = nextWeekday(Date.UTC(2024, 0, 1), wd, hour);
    if (Math.round((end - ref) / WEEK) % 2) end += WEEK;
    return { start: end - 2 * WEEK, end, period: 'biweekly' };
  }
  return { start: end - WEEK, end, period: 'weekly' };
}
const keyOf = (c) => `${c.period}:${c.closeWeekday}:${c.closeHour}`;

/** Período atual (o que está guardado; se mudaram o fechamento no meio, mantém o começo). */
export function currentPeriod(g, now = Date.now()) {
  const c = cfgOf(g);
  const st = getState(g, 'fv:period');
  if (st && now < st.end && st.key === keyOf(c)) return st;
  const b = { ...periodBounds(c, now), key: keyOf(c) };
  return st && now < st.end ? { ...b, start: st.start } : b;
}
const periodText = (per) => `${PERIOD_LABEL[per.period] ?? 'Período'} de ${ts(per.start, 'd')} a ${ts(per.end - 1, 'd')} • fecha ${ts(per.end, 'R')}`;

const emptyWeek = (start) => ({ start, farm: {}, ponto: 0, actions: 0 });
export const weekOf = (d, per) => (d.rp.week?.start === per.start ? { ...emptyWeek(per.start), ...d.rp.week } : emptyWeek(per.start));
/** Soma no período atual e no total da pessoa. */
function bump(g, userId, fn) {
  const per = currentPeriod(g);
  updateMember(g, userId, (d) => {
    if (d.rp.week?.start !== per.start) d.rp.week = emptyWeek(per.start);
    d.rp.week.farm ??= {};
    d.rp.totals.farm ??= {};
    fn(d.rp.week, d.rp.totals);
  });
}

// ── metas ──
/** Meta da pessoa: a do primeiro cargo da lista que ela tem, senão a padrão. { item: qtd, total: qtd } */
export function goalFor(g, member) {
  const f = cfgOf(g).farm;
  const rule = member?.roles?.cache ? f.roleGoals.find((r) => r.roleId && member.roles.cache.has(r.roleId)) : null;
  const ids = new Set(itemsOf(g).map((i) => i.id));
  return Object.fromEntries(
    Object.entries((rule ? rule.goal : f.goal) ?? {})
      .map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0))])
      .filter(([k, v]) => v > 0 && (k === 'total' || ids.has(k))),
  );
}

/** Parte do período em que a pessoa NÃO estava ausente (1 = o período todo, 0 = ausente o tempo todo). */
export function presence(d, per) {
  const a = d.rp.absence;
  if (!a?.until) return 1;
  const overlap = Math.max(0, Math.min(a.until, per.end) - Math.max(a.from ?? 0, per.start));
  return clamp(1 - overlap / (per.end - per.start), 0, 1);
}

/** Progresso de alguém no período: itens, horas de ponto, ausência e se bateu a meta. */
export function progress(g, userId, member = null, data = null, per = currentPeriod(g)) {
  const c = cfgOf(g);
  const d = data ?? getMember(g, userId);
  const w = weekOf(d, per);
  const factor = presence(d, per);
  const total = sumOf(w.farm);
  const goal = c.farm.enabled ? goalFor(g, member) : {};
  const rows = Object.entries(goal).map(([key, base]) => {
    const target = Math.ceil(base * factor);
    const done = key === 'total' ? total : Number(w.farm[key]) || 0;
    return { key, base, target, done, pct: target ? Math.min(999, Math.round((done / target) * 100)) : 100 };
  });
  const hours = c.ponto.enabled && c.ponto.goalHours > 0 ? { done: w.ponto, target: Math.ceil(c.ponto.goalHours * 3600 * factor) } : null;
  const exempt = !!member && hasAnyRole(member, c.farm.exemptRoles);
  const pass = rows.every((r) => r.done >= r.target) && (!hours || hours.done >= hours.target);
  return { per, w, total, rows, hours, factor, away: factor <= 0.02, exempt, pass, hasGoal: rows.length > 0 || !!hours };
}

const goalLine = (g, goal) => Object.entries(goal).map(([k, v]) => `**${num(v)}** ${itemTag(g, k)}`).join(' · ') || 'sem meta';

/** /farm meta e o botão "Minha meta". */
export function metaView(guild, member, user = member?.user) {
  const g = guild.id;
  const c = cfgOf(g);
  const d = getMember(g, user.id);
  const p = progress(g, user.id, member, d);
  const lines = p.rows.map((r) => `${itemTag(g, r.key)} ${bar(Math.min(100, r.pct), 100, 10)} **${r.pct}%**\n-# ${num(r.done)} de ${num(r.target)}${r.target !== r.base ? ` (meta cheia ${num(r.base)}, reduzida pela ausência)` : ''}`);
  if (p.hours) lines.push(`${E.time} **Horas de ponto** ${bar(Math.min(100, (p.hours.done / Math.max(1, p.hours.target)) * 100), 100, 10)}\n-# ${fmtH(p.hours.done)} de ${fmtH(p.hours.target)}`);
  const other = Object.entries(p.w.farm).filter(([k, v]) => v > 0 && !p.rows.some((r) => r.key === k));
  if (other.length) lines.push(`-# Também farmou: ${other.map(([k, v]) => `${itemIcon(itemById(g, k))} ${num(v)}`).join(' · ')}`);
  const advs = activeAdvs(d);
  const status = p.exempt
    ? '-# Seu cargo está fora das metas.'
    : p.away
      ? `${E.time} Ausente neste período — fora da meta.`
      : !p.hasGoal
        ? '-# Nenhuma meta definida para você.'
        : p.pass
          ? `${fvEmoji(g, 'goalOk')} **Meta batida!**`
          : `Ainda falta: ${p.rows.filter((r) => r.done < r.target).map((r) => `**${num(r.target - r.done)}** ${itemName(g, r.key)}`).join(', ')}${p.hours && p.hours.done < p.hours.target ? `${p.rows.some((r) => r.done < r.target) ? ' e ' : ''}**${fmtH(p.hours.target - p.hours.done)}** de ponto` : ''}.`;
  const blocks = [
    section([`## ${cardHead(g, 'meta', member?.displayName ?? user.username)}`, `-# ${periodText(p.per)}`], thumb(user.displayAvatarURL())),
    sep(),
    text(lines.join('\n') || 'Nada farmado ainda neste período.'),
    sep(),
    text(`${status}${advs.length ? `\n${E.advertence} Advertências: **${advs.length}**${c.adv.max ? `/${c.adv.max}` : ''}` : ''}`),
  ];
  return v2([container(blocks, { accent: cardColor(g, 'meta') })], { ephemeral: true });
}

// ── ranking ──
export function farmRanking(g, per = currentPeriod(g)) {
  return allMembers(g)
    .map(({ userId, data }) => ({ userId, data, w: weekOf(data, per) }))
    .map((x) => ({ ...x, total: sumOf(x.w.farm) }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);
}
export function pontoRanking(g, per = currentPeriod(g)) {
  const open = shiftsOf(g);
  const now = Date.now();
  return allMembers(g)
    .map(({ userId, data }) => ({ userId, secs: weekOf(data, per).ponto + (open[userId] ? Math.floor(workedMs(open[userId], now) / 1000) : 0) }))
    .filter((x) => x.secs > 0)
    .sort((a, b) => b.secs - a.secs);
}
const medal = (g, i) => (i < 3 && fvEmoji(g, `medal${i + 1}`)) || `**${i + 1}.**`;
/** "🏆 Ranking" (sem espaço sobrando quando o emoji foi tirado). */
const withEmoji = (emoji, str) => (emoji ? `${emoji} ${str}` : str);
const farmBits = (g, farm) => Object.entries(farm).filter(([, v]) => v > 0).map(([k, v]) => `${itemIcon(itemById(g, k))} ${num(v)}`).join(' · ');

export function rankingView(guild) {
  const g = guild.id;
  const per = currentPeriod(g);
  const rank = farmRanking(g, per).slice(0, 15);
  const lines = rank.map((r, i) => `${medal(g, i)} <@${r.userId}> — **${num(r.total)}**\n-# ${farmBits(g, r.w.farm)}`);
  return v2([container([text(`## ${withEmoji(fvEmoji(g, 'trophy'), 'Ranking do farm')}\n-# ${periodText(per)}`), sep(), text(lines.join('\n') || 'Ninguém farmou ainda neste período.')], { accent: cardColor(g, 'farm') })], { ephemeral: true });
}

// ── advertências ──
export const activeAdvs = (d, now = Date.now()) => (d.rp.advs ?? []).filter((a) => !a.expiresAt || a.expiresAt > now);

/** Deixa só o cargo de ADV certo (ADV 1, 2, 3…) conforme o número de advertências. */
async function syncAdvRoles(guild, member, n) {
  const ladder = cfgOf(guild.id).adv.roles.filter((id) => guild.roles.cache.has(id));
  if (!ladder.length || !member) return;
  const me = guild.members.me;
  const target = n > 0 ? ladder[Math.min(n, ladder.length) - 1] : null;
  const remove = ladder.filter((id) => id !== target && member.roles.cache.has(id) && canManageRole(me, guild.roles.cache.get(id)));
  if (remove.length) await member.roles.remove(remove, 'Advertências da facção').catch(() => null);
  if (target && !member.roles.cache.has(target) && canManageRole(me, guild.roles.cache.get(target))) await member.roles.add(target, 'Advertências da facção').catch(() => null);
}

/** Dá uma advertência. `by` = quem deu (null = fechamento automático). */
export async function giveAdv(guild, member, reason, by = null) {
  const g = guild.id;
  const c = cfgOf(g).adv;
  const now = Date.now();
  const n = updateMember(g, member.id, (d) => {
    d.rp.advs = activeAdvs(d, now);
    d.rp.advs.push({ at: now, by: by?.id ?? null, reason: truncate(reason || '—', 300), expiresAt: c.expireDays > 0 ? now + c.expireDays * DAY : 0 });
    return d.rp.advs.length;
  });
  await syncAdvRoles(guild, member, n);
  let punished = null;
  if (c.max > 0 && n >= c.max && c.onMax !== 'none') punished = await punish(guild, member, c.onMax, n);
  const body = [
    `${member} recebeu a **${n}ª advertência**${c.max ? ` (${n}/${c.max})` : ''}.`,
    `**Motivo:** ${truncate(reason || '—', 300)}`,
    `**Por:** ${by ?? 'fechamento automático'}`,
    punished ? `\n${E.error} ${punished}` : null,
  ].filter(Boolean).join('\n');
  await fvLog(guild, { title: '⚠️ Advertência', body, color: COLORS.warning, thumbnail: member.displayAvatarURL() }, c.announceChannelId);
  await member.send(card({ title: `⚠️ Advertência em ${guild.name}`, body: `Você recebeu a **${n}ª advertência**${c.max ? ` de ${c.max}` : ''}.\n**Motivo:** ${truncate(reason || '—', 300)}${punished ? `\n\n${punished}` : ''}`, color: COLORS.warning })).catch(() => null);
  return { n, punished };
}

async function punish(guild, member, mode, n) {
  const g = guild.id;
  const c = cfgOf(g);
  updateMember(g, member.id, (d) => void (d.rp.advs = []));
  if (mode === 'kick') {
    if (!member.kickable) return `Chegou a ${n} advertências, mas não consigo expulsar (cargo acima do meu).`;
    await member.send(card({ body: `Você foi removido(a) de **${guild.name}** por chegar a ${n} advertências.`, color: COLORS.danger })).catch(() => null);
    await member.kick(`Chegou a ${n} advertências da facção`).catch(() => null);
    return `Chegou a ${n} advertências e foi **expulso(a) do servidor**.`;
  }
  // 'strip': sai da facção (cargos da facção, do alistamento e de ADV)
  const me = guild.members.me;
  const ids = [...new Set([...c.memberRoles, ...c.recruit.giveRoles, ...c.adv.roles])].filter((id) => member.roles.cache.has(id) && canManageRole(me, guild.roles.cache.get(id)));
  if (ids.length) await member.roles.remove(ids, `Chegou a ${n} advertências da facção`).catch(() => null);
  return `Chegou a ${n} advertências e **saiu da facção** (cargos removidos).`;
}

/** Tira a última advertência. */
export async function removeAdv(guild, userId, by = null, reason = '') {
  const g = guild.id;
  const left = updateMember(g, userId, (d) => {
    const list = activeAdvs(d);
    if (!list.length) return -1;
    list.pop();
    d.rp.advs = list;
    return list.length;
  });
  if (left < 0) return { error: 'Essa pessoa não tem advertências.' };
  const member = await guild.members.fetch(userId).catch(() => null);
  await syncAdvRoles(guild, member, left);
  await fvLog(guild, { title: '🧽 Advertência retirada', body: `<@${userId}> agora tem **${left}** advertência(s).\n**Por:** ${by ?? 'meta batida'}${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}`, color: COLORS.success }, cfgOf(g).adv.announceChannelId);
  return { left };
}

/** Advertências com prazo que já venceram. */
async function expireAdvs(guild) {
  const g = guild.id;
  if (!(cfgOf(g).adv.expireDays > 0)) return;
  const now = Date.now();
  for (const { userId, data } of allMembers(g)) {
    const all = data.rp.advs ?? [];
    const active = activeAdvs(data, now);
    if (active.length === all.length) continue;
    updateMember(g, userId, (d) => void (d.rp.advs = activeAdvs(d, now)));
    await syncAdvRoles(guild, await guild.members.fetch(userId).catch(() => null), active.length);
  }
}

// ── farm: entregas ──
export function farmModal(g, forUser = null) {
  const c = cfgOf(g);
  const comps = [
    label('Item', stringSelect({ id: 'item', placeholder: 'Escolha o item…', options: itemsOf(g).slice(0, 25).map((i) => ({ label: i.name, value: i.id, emoji: i.emoji || undefined })) })),
    label('Quantidade', textInput({ id: 'qty', placeholder: 'Ex.: 150', max: 9 })),
  ];
  if (c.farm.proof !== 'off') comps.push(label('Print da entrega', fileUpload({ id: 'proof', required: c.farm.proof === 'required' }), c.farm.proof === 'required' ? 'Obrigatório: foto do item no inventário ou do baú' : 'Opcional'));
  comps.push(label('Observação (opcional)', textInput({ id: 'note', required: false, max: 200 })));
  return modal(forUser ? `farm:send:${forUser.id}` : 'farm:send', forUser ? `Lançar farm de ${forUser.username}`.slice(0, 45) : 'Registrar farm', comps);
}

export const parseQty = (s) => {
  const n = Math.floor(Number(String(s ?? '').replace(/[.\s]/g, '').replace(',', '.')));
  return Number.isFinite(n) && n > 0 && n <= 10_000_000 ? n : null;
};

const reqKey = (id) => `fv:freq:${id}`;
function nextId(g, key) {
  const n = (Number(getState(g, key, 0)) || 0) + 1;
  setState(g, key, n);
  return n;
}

/** Card da entrega (no canal de aprovação). status: null = aguardando · { ok, by, qty, reason } */
function farmReqCard(g, req, status = null) {
  const item = itemById(g, req.itemId);
  const lines = [
    `**Membro:** <@${req.userId}>`,
    `**Item:** ${itemIcon(item)} ${item?.name ?? req.itemId} • **Quantidade:** ${num(status?.qty ?? req.qty)}${status?.qty && status.qty !== req.qty ? ` ~~${num(req.qty)}~~` : ''}`,
    req.note ? `**Obs.:** ${truncate(req.note, 200)}` : null,
    req.launchedBy ? `-# Lançado por <@${req.launchedBy}>` : null,
  ].filter(Boolean);
  const head = status ? (status.ok ? `## ${E.ok} Farm aprovado #${req.id}` : `## ${E.error} Farm recusado #${req.id}`) : `## ${cardHead(g, 'farmReq', `#${req.id}`)}`;
  const blocks = [section([head, lines.join('\n')], thumb(req.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png'))];
  if (req.file) blocks.push(gallery(`attachment://${req.file}`));
  else if (req.proofUrl) blocks.push(gallery(req.proofUrl));
  if (status) blocks.push(sep(), text(`-# ${status.ok ? 'Aprovado' : 'Recusado'} por ${status.by} ${ts(Date.now(), 'R')}${status.reason ? ` • ${truncate(status.reason, 200)}` : ''}`));
  else
    blocks.push(
      row(fvButton(g, 'approve', `farm:ok:${req.id}`), fvButton(g, 'adjust', `farm:adj:${req.id}`), fvButton(g, 'refuse', `farm:no:${req.id}`)),
    );
  return v2([container(blocks, { accent: status ? (status.ok ? COLORS.success : COLORS.danger) : cardColor(g, 'farmReq') })]);
}

/** Recebe uma entrega (modal). Retorna { ok, approved, channel } ou { error }. */
export async function submitFarm(guild, member, { itemId, qty, note, proof }, launchedBy = null) {
  const g = guild.id;
  const c = cfgOf(g);
  const item = itemById(g, itemId);
  if (!item) return { error: 'Escolha um item da lista.' };
  if (!qty) return { error: 'Quantidade inválida. Use só números (ex.: 150).' };
  if (c.farm.proof === 'required' && !proof && !launchedBy) return { error: 'Mande o print da entrega.' };
  const id = nextId(g, 'fv:freq:seq');
  const ext = (proof?.filename?.split('.').pop() ?? 'png').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'png';
  const req = { id, userId: member.id, avatar: member.displayAvatarURL(), itemId, qty, note: truncate(note ?? '', 200), proofUrl: proof?.url ?? null, file: proof ? `farm-${id}.${ext}` : null, at: Date.now(), launchedBy: launchedBy?.id ?? null };
  // lançado pela liderança ou sem aprovação: conta na hora
  if (launchedBy || !c.farm.approval) {
    await creditFarm(guild, req, launchedBy ?? member);
    const ch = guild.channels.cache.get(c.farm.approvalChannelId || c.logChannelId || getGuildConfig(g).logs.staff);
    if (ch?.isTextBased?.()) await sendReqCard(ch, g, req, { ok: true, by: `${launchedBy ?? 'aprovação automática'}`, qty });
    return { ok: true, approved: true, req };
  }
  const ch = guild.channels.cache.get(c.farm.approvalChannelId || c.logChannelId || getGuildConfig(g).logs.staff);
  if (!ch?.isTextBased?.()) return { error: 'A liderança ainda não escolheu o canal de aprovação do farm (painel → FiveM → Farm).' };
  const msg = await sendReqCard(ch, g, req);
  if (!msg) return { error: 'Não consegui mandar para o canal de aprovação (o bot pode falar lá?).' };
  setState(g, reqKey(id), { ...req, channelId: ch.id, messageId: msg.id });
  return { ok: true, approved: false, channel: ch, req };
}

async function sendReqCard(ch, g, req, status = null) {
  const payload = farmReqCard(g, req, status);
  // o print é reenviado como anexo: o link do formulário expira em poucas horas
  if (req.file && req.proofUrl) {
    const msg = await ch.send({ ...payload, files: [{ attachment: req.proofUrl, name: req.file }] }).catch(() => null);
    if (msg) return msg;
    req.file = null; // não deu para baixar: mostra o link mesmo
  }
  return ch.send(farmReqCard(g, req, status)).catch((e) => (log.warn('farm', e.message), null));
}

async function creditFarm(guild, req, by) {
  const g = guild.id;
  const c = cfgOf(g);
  bump(g, req.userId, (w, t) => {
    w.farm[req.itemId] = (Number(w.farm[req.itemId]) || 0) + req.qty;
    t.farm[req.itemId] = (Number(t.farm[req.itemId]) || 0) + req.qty;
  });
  if (c.chest.enabled && c.farm.toChest) await moveStock(guild, { itemId: req.itemId, qty: req.qty, by: req.userId, reason: `Farm #${req.id}`, kind: 'farm', quiet: true });
  refreshSoon(guild, 'farm');
}

/** Aprova (com a quantidade ajustada, se veio) ou recusa uma entrega pendente. */
export async function decideFarm(guild, id, by, { ok, qty = null, reason = '' }) {
  const g = guild.id;
  const req = getState(g, reqKey(id));
  if (!req) return { error: 'Essa entrega já foi decidida.' };
  deleteState(g, reqKey(id)); // antes de qualquer await: dois cliques não contam duas vezes
  const final = { ...req, qty: qty ?? req.qty };
  if (ok) await creditFarm(guild, final, by);
  const status = { ok, by: `${by}`, qty: final.qty, reason };
  const ch = guild.channels.cache.get(req.channelId);
  const msg = ch ? await ch.messages.fetch(req.messageId).catch(() => null) : null;
  if (msg) await msg.edit({ components: farmReqCard(g, req, status).components }).catch(() => null);
  if (cfgOf(g).farm.dm) {
    const member = await guild.members.fetch(req.userId).catch(() => null);
    const item = itemById(g, req.itemId);
    await member
      ?.send(card({ title: ok ? '📦 Farm aprovado' : '📦 Farm recusado', body: `Sua entrega de **${num(final.qty)} ${item?.name ?? ''}** em **${guild.name}** foi ${ok ? 'aprovada' : 'recusada'}.${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}`, color: ok ? COLORS.success : COLORS.danger }))
      .catch(() => null);
  }
  return { ok: true, req: final };
}

// ── ausência ──
const absKey = (userId) => `fv:abs:${userId}`;
export function absenceModal() {
  return modal('farm:ausreq', 'Justificar ausência', [
    label('Quantos dias?', textInput({ id: 'days', placeholder: 'Ex.: 3', max: 3 })),
    label('Motivo', textInput({ id: 'reason', paragraph: true, max: 500, placeholder: 'Ex.: viagem, trabalho, problema no PC…' })),
  ]);
}

export async function requestAbsence(guild, member, days, reason) {
  const g = guild.id;
  const c = cfgOf(g);
  if (!c.farm.absence) return { error: 'As justificativas de ausência estão desligadas.' };
  const d = clamp(Math.floor(Number(days) || 0), 1, Math.max(1, c.farm.absenceMaxDays));
  if (!Number(days)) return { error: 'Diga quantos dias (só o número).' };
  if (getState(g, absKey(member.id))) return { error: 'Você já tem um pedido de ausência esperando a liderança.' };
  const ch = guild.channels.cache.get(c.farm.approvalChannelId || c.logChannelId || getGuildConfig(g).logs.staff);
  if (!ch?.isTextBased?.()) return { error: 'A liderança ainda não escolheu o canal de aprovação (painel → FiveM → Farm).' };
  const msg = await ch
    .send(
      v2([
        container(
          [
            section([`## ${cardHead(g, 'absence')}`, `**Membro:** ${member}\n**Dias:** ${d} (até ${ts(Date.now() + d * DAY, 'D')})\n**Motivo:** ${truncate(reason || '—', 500)}\n-# A meta diminui pelos dias ausentes no período.`], thumb(member.displayAvatarURL())),
            row(fvButton(g, 'approve', `farm:ausok:${member.id}`), fvButton(g, 'refuse', `farm:ausno:${member.id}`)),
          ],
          { accent: cardColor(g, 'absence', COLORS.warning) },
        ),
      ]),
    )
    .catch(() => null);
  if (!msg) return { error: 'Não consegui mandar o pedido para a liderança.' };
  setState(g, absKey(member.id), { days: d, reason: truncate(reason ?? '', 500), at: Date.now() });
  return { ok: true, days: d, channel: ch };
}

export async function decideAbsence(guild, userId, by, ok) {
  const g = guild.id;
  const req = getState(g, absKey(userId));
  if (!req) return { error: 'Esse pedido já foi decidido.' };
  deleteState(g, absKey(userId));
  let until = null;
  if (ok) {
    const from = Date.now();
    until = from + req.days * DAY;
    updateMember(g, userId, (d) => void (d.rp.absence = { from, until, reason: req.reason, by: by.id }));
    refreshSoon(guild, 'farm');
  }
  const member = await guild.members.fetch(userId).catch(() => null);
  await member
    ?.send(card({ title: ok ? '🌴 Ausência aprovada' : '🌴 Ausência recusada', body: ok ? `Sua ausência em **${guild.name}** foi aprovada até ${ts(until, 'f')}. A sua meta diminui pelos dias fora.` : `A liderança de **${guild.name}** recusou o seu pedido de ausência.`, color: ok ? COLORS.success : COLORS.danger }))
    .catch(() => null);
  await fvLog(guild, { title: ok ? '🌴 Ausência aprovada' : '🌴 Ausência recusada', body: `<@${userId}>${ok ? ` até ${ts(until, 'f')}` : ''}\n**Por:** ${by}${req.reason ? `\n**Motivo:** ${truncate(req.reason, 300)}` : ''}`, color: ok ? COLORS.success : COLORS.danger });
  return { ok: true, until, req };
}

// ── baú ──
export const stockOf = (g) => getState(g, 'fv:stock', {}) ?? {};
export const chestLog = (g) => getState(g, 'fv:chestlog', []) ?? [];
const KIND = { dep: 'Depósito no baú', ret: 'Retirada do baú', farm: 'Farm entrou no baú', order: 'Encomenda entregue', set: 'Ajuste do baú' };
/** Emoji de cada movimentação: depósito e retirada usam o emoji dos botões; o resto vem dos emojis de status. */
const kindIcon = (g, kind) => ({ dep: () => btnEmoji(g, 'chestDep'), ret: () => btnEmoji(g, 'chestRet'), farm: () => fvEmoji(g, 'farmIn'), order: () => fvEmoji(g, 'orderOut'), set: () => fvEmoji(g, 'adjust') })[kind]?.() ?? '';

/**
 * Mexe no estoque. qty positivo entra, negativo sai. kind: dep | ret | farm | order | set
 * (set = define o valor exato pelo painel do site; qty vira o valor novo).
 */
export async function moveStock(guild, { itemId, qty, by = null, reason = '', kind = 'dep', quiet = false }) {
  const g = guild.id;
  const c = cfgOf(g);
  const item = itemById(g, itemId);
  if (!item) return { error: 'Esse item não existe mais.' };
  const stock = { ...stockOf(g) };
  const before = Number(stock[itemId]) || 0;
  const after = kind === 'set' ? Math.max(0, Math.floor(qty)) : before + qty;
  if (after < 0) return { error: `O baú só tem **${num(before)}** de ${item.name}.` };
  stock[itemId] = after;
  setState(g, 'fv:stock', stock);
  const byId = typeof by === 'string' ? by : (by?.id ?? null);
  setState(g, 'fv:chestlog', [{ at: Date.now(), itemId, qty: after - before, before, after, by: byId, reason: truncate(reason, 200), kind }, ...chestLog(g)].slice(0, 80));
  const logCh = c.chest.logChannelId || c.logChannelId;
  if (!quiet)
    await fvLog(guild, { title: withEmoji(kindIcon(g, kind), KIND[kind] ?? KIND.dep), body: `${itemIcon(item)} **${item.name}**: ${after - before >= 0 ? '+' : ''}${num(after - before)} (${num(before)} → **${num(after)}**)${byId ? `\n**Por:** <@${byId}>` : ''}${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}`, color: after >= before ? COLORS.success : COLORS.warning }, logCh);
  if (item.alertBelow > 0 && after < item.alertBelow && before >= item.alertBelow)
    await fvLog(guild, { title: withEmoji(fvEmoji(g, 'low'), 'Estoque baixo'), body: `${itemIcon(item)} **${item.name}** está com **${num(after)}** no baú (alerta abaixo de ${num(item.alertBelow)}).`, color: COLORS.danger }, logCh);
  refreshSoon(guild, 'chest');
  return { before, after, item };
}

export function chestModal(kind, g) {
  const c = cfgOf(g);
  const stock = stockOf(g);
  return modal(`farm:chest:${kind}`, kind === 'dep' ? 'Depositar no baú' : 'Retirar do baú', [
    label('Item', stringSelect({ id: 'item', placeholder: 'Escolha o item…', options: itemsOf(g).slice(0, 25).map((i) => ({ label: i.name, value: i.id, emoji: i.emoji || undefined, description: `No baú: ${num(stock[i.id] ?? 0)}` })) })),
    label('Quantidade', textInput({ id: 'qty', placeholder: 'Ex.: 50', max: 9 })),
    label(kind === 'ret' ? 'Motivo da retirada' : 'Observação (opcional)', textInput({ id: 'reason', required: kind === 'ret' && c.chest.requireReason, max: 200, placeholder: kind === 'ret' ? 'Ex.: ação de sábado, venda para a facção X' : '' })),
  ]);
}

export function chestHistoryView(guild) {
  const g = guild.id;
  const list = chestLog(g).slice(0, 15);
  const lines = list.map((x) => `${kindIcon(g, x.kind)} ${ts(x.at, 'R')} ${itemIcon(itemById(g, x.itemId))} **${x.qty >= 0 ? '+' : ''}${num(x.qty)}** ${itemName(g, x.itemId)}${x.by ? ` • <@${x.by}>` : ''}${x.reason ? ` • ${truncate(x.reason, 60)}` : ''}`);
  return v2([container([text(`## ${withEmoji(cardEmoji(g, 'chest'), 'Últimas movimentações do baú')}`), sep(), text(lines.join('\n') || 'Nada ainda.')], { accent: cardColor(g, 'chest') })], { ephemeral: true });
}

// ── bate-ponto ──
export const shiftsOf = (g) => getState(g, 'fv:shifts', {}) ?? {};
const saveShifts = (g, s) => setState(g, 'fv:shifts', s);
export const workedMs = (s, now = Date.now()) => Math.max(0, now - s.start - (s.paused || 0) - (s.pausedAt ? now - s.pausedAt : 0));

async function dutyRole(guild, member, on) {
  const id = cfgOf(guild.id).ponto.onDutyRoleId;
  const role = id ? guild.roles.cache.get(id) : null;
  if (!role || !member || !canManageRole(guild.members.me, role)) return;
  if (on && !member.roles.cache.has(id)) await member.roles.add(id, 'Bate-ponto: em serviço').catch(() => null);
  if (!on && member.roles.cache.has(id)) await member.roles.remove(id, 'Bate-ponto: fora de serviço').catch(() => null);
}

export async function startShift(guild, member) {
  const g = guild.id;
  const c = cfgOf(g).ponto;
  if (!c.enabled) return { error: 'O bate-ponto está desligado.' };
  if (!canPonto(member)) return { error: 'Seu cargo não bate ponto aqui.' };
  const shifts = shiftsOf(g);
  if (shifts[member.id]) return { error: 'Seu ponto já está aberto. Use **Pausar** ou **Encerrar**.' };
  if (c.requireVoice && !member.voice?.channelId) return { error: 'Entre em uma call para abrir o ponto.' };
  shifts[member.id] = { start: Date.now(), paused: 0, pausedAt: 0, auto: false };
  saveShifts(g, shifts);
  await dutyRole(guild, member, true);
  await fvLog(guild, { title: '🟢 Ponto aberto', body: `${member} entrou em serviço ${ts(Date.now(), 't')}.`, color: COLORS.success }, c.logChannelId);
  refreshSoon(guild, 'ponto', 1500);
  return { ok: true };
}

/** Pausa ou retoma. auto = feito pelo bot (saiu/voltou da call). */
export async function togglePause(guild, member, { auto = false, want = null } = {}) {
  const g = guild.id;
  const shifts = shiftsOf(g);
  const s = shifts[member.id];
  if (!s) return { error: 'Seu ponto não está aberto.' };
  const pausing = want ?? !s.pausedAt;
  if (pausing === !!s.pausedAt) return { ok: true, paused: !!s.pausedAt };
  if (!pausing && cfgOf(g).ponto.requireVoice && !member.voice?.channelId) return { error: 'Entre em uma call para retomar o ponto.' };
  if (pausing) Object.assign(s, { pausedAt: Date.now(), auto });
  else Object.assign(s, { paused: (s.paused || 0) + (Date.now() - s.pausedAt), pausedAt: 0, auto: false });
  saveShifts(g, shifts);
  await dutyRole(guild, member, !pausing);
  if (auto) await fvLog(guild, { title: pausing ? '⏸️ Ponto pausado' : '▶️ Ponto retomado', body: `${member} ${pausing ? 'saiu da call — ponto pausado sozinho' : 'voltou para a call — ponto retomado'}.`, color: COLORS.info }, cfgOf(g).ponto.logChannelId);
  refreshSoon(guild, 'ponto', 1500);
  return { ok: true, paused: pausing };
}

/** Fecha o ponto e soma as horas. by/reason quando a liderança ou o limite fecha. */
export async function endShift(guild, userId, { by = null, reason = '' } = {}) {
  const g = guild.id;
  const c = cfgOf(g).ponto;
  const shifts = shiftsOf(g);
  const s = shifts[userId];
  if (!s) return { error: 'Esse ponto não está aberto.' };
  delete shifts[userId];
  saveShifts(g, shifts);
  const cap = c.maxHours > 0 ? c.maxHours * HOUR : Infinity;
  const worked = workedMs(s);
  const secs = Math.floor(Math.min(worked, cap) / 1000);
  bump(g, userId, (w, t) => {
    w.ponto = (w.ponto || 0) + secs;
    t.ponto = (t.ponto || 0) + secs;
  });
  const member = await guild.members.fetch(userId).catch(() => null);
  await dutyRole(guild, member, false);
  const pauses = (s.paused || 0) + (s.pausedAt ? Date.now() - s.pausedAt : 0);
  const week = weekOf(getMember(g, userId), currentPeriod(g)).ponto;
  await fvLog(
    guild,
    { title: '🔴 Ponto encerrado', body: `<@${userId}> trabalhou **${fmtH(secs)}**${worked > cap ? ` (limite de ${c.maxHours}h)` : ''}\n**Início:** ${ts(s.start, 'f')} • **Pausas:** ${fmtH(Math.floor(pauses / 1000))}\n**No período:** ${fmtH(week)}${by ? `\n**Fechado por:** ${by}` : ''}${reason ? `\n**Motivo:** ${reason}` : ''}`, color: COLORS.danger },
    c.logChannelId,
  );
  refreshSoon(guild, 'ponto', 1500);
  return { ok: true, secs, week, capped: worked > cap };
}

export function pontoView(guild, user, member = null) {
  const g = guild.id;
  const c = cfgOf(g).ponto;
  const per = currentPeriod(g);
  const d = getMember(g, user.id);
  const s = shiftsOf(g)[user.id];
  const live = s ? Math.floor(workedMs(s) / 1000) : 0;
  const week = weekOf(d, per).ponto + live;
  const pos = pontoRanking(g, per).findIndex((r) => r.userId === user.id);
  const lines = [
    s ? `${s.pausedAt ? withEmoji(fvEmoji(g, 'paused'), '**Pausado**') : withEmoji(fvEmoji(g, 'onDuty'), '**Em serviço**')} desde ${ts(s.start, 't')} • ${fmtH(live)} neste ponto` : '⚪ Fora de serviço',
    `**No período:** ${fmtH(week)}${c.goalHours > 0 ? ` de ${c.goalHours}h ${bar(Math.min(1, week / (c.goalHours * 3600)) * 100, 100, 8)}` : ''}${pos >= 0 ? ` • ${pos + 1}º no ranking` : ''}`,
    `**Total:** ${fmtH(d.rp.totals.ponto + live)}`,
  ];
  return v2([container([section([`## ${withEmoji(cardEmoji(g, 'ponto'), `Ponto de ${member?.displayName ?? user.username}`)}`, `-# ${periodText(per)}`], thumb(user.displayAvatarURL())), sep(), text(lines.join('\n'))], { accent: cardColor(g, 'ponto') })], { ephemeral: true });
}

export function pontoRankingView(guild) {
  const g = guild.id;
  const per = currentPeriod(g);
  const rank = pontoRanking(g, per).slice(0, 15);
  const open = shiftsOf(g);
  return v2([container([text(`## ${withEmoji(fvEmoji(g, 'trophy'), 'Ranking de horas')}\n-# ${periodText(per)}`), sep(), text(rank.map((r, i) => `${medal(g, i)} <@${r.userId}> — **${fmtH(r.secs)}**${open[r.userId] ? ` ${fvEmoji(g, 'onDuty')}` : ''}`).join('\n') || 'Ninguém bateu ponto ainda neste período.')], { accent: cardColor(g, 'ponto') })], { ephemeral: true });
}

/** Call: sair pausa e voltar retoma (quando o ponto exige call). */
export async function onVoicePonto(before, after) {
  const guild = after.guild;
  if (!cfgOf(guild.id).enabled || !cfgOf(guild.id).ponto.requireVoice || before.channelId === after.channelId) return;
  const member = after.member ?? before.member;
  const s = member ? shiftsOf(guild.id)[member.id] : null;
  if (!s) return;
  if (before.channelId && !after.channelId && !s.pausedAt) await togglePause(guild, member, { auto: true, want: true });
  else if (!before.channelId && after.channelId && s.pausedAt && s.auto) await togglePause(guild, member, { auto: true, want: false });
}

async function checkShifts(guild) {
  const c = cfgOf(guild.id).ponto;
  if (!(c.maxHours > 0)) return;
  for (const [userId, s] of Object.entries(shiftsOf(guild.id))) {
    if (workedMs(s) < c.maxHours * HOUR) continue;
    const r = await endShift(guild, userId, { reason: `fechado sozinho no limite de ${c.maxHours}h` });
    if (r.ok)
      await (await guild.members.fetch(userId).catch(() => null))
        ?.send(card({ body: `Seu ponto em **${guild.name}** ficou aberto ${c.maxHours}h e foi fechado sozinho. Contaram **${fmtH(r.secs)}**.`, color: COLORS.warning }))
        .catch(() => null);
  }
}

// ── alistamento (set) ──
const setKey = (userId) => `fv:set:${userId}`;
export function recruitModal(g) {
  const c = cfgOf(g).recruit;
  const comps = [
    label('Nome no jogo', textInput({ id: 'name', max: 40, placeholder: 'Ex.: João Silva' })),
    label('Passaporte / ID', textInput({ id: 'passport', max: 12, placeholder: 'Ex.: 1234' })),
  ];
  if (c.askPhone) comps.push(label('Telefone no jogo', textInput({ id: 'phone', max: 20, required: false, placeholder: 'Ex.: 555-1234' })));
  if (c.askRecruiter) comps.push(label('Quem te recrutou?', userSelect({ id: 'recruiter', placeholder: 'Escolha quem te trouxe (opcional)', min: 0, required: false })));
  if (c.question?.trim()) comps.push(label(c.question.trim().slice(0, 45), textInput({ id: 'answer', paragraph: true, max: 500 }), c.question.length > 45 ? c.question.slice(0, 100) : undefined));
  return modal('rp:setform', 'Alistamento', comps);
}

function recruitCard(g, req, status = null) {
  const lines = [
    `**Membro:** <@${req.userId}>`,
    `**Nome:** ${req.name} • **ID:** ${req.passport}`,
    req.phone ? `**Telefone:** ${req.phone}` : null,
    req.recruiterId ? `**Recrutado por:** <@${req.recruiterId}>` : null,
    req.answer ? `**${truncate(cfgOf(g).recruit.question || 'Resposta', 80)}**\n${truncate(req.answer, 500)}` : null,
  ].filter(Boolean);
  const blocks = [section([status ? (status.ok ? `## ${E.ok} Alistamento aprovado` : `## ${E.error} Alistamento recusado`) : `## ${cardHead(g, 'recruitReq')}`, lines.join('\n')], thumb(req.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png'))];
  if (status) blocks.push(sep(), text(`-# ${status.ok ? 'Aprovado' : 'Recusado'} por ${status.by} ${ts(Date.now(), 'R')}${status.reason ? ` • ${truncate(status.reason, 200)}` : ''}`));
  else blocks.push(row(fvButton(g, 'approve', `rp:setok:${req.userId}`), fvButton(g, 'refuse', `rp:setno:${req.userId}`)));
  return v2([container(blocks, { accent: status ? (status.ok ? COLORS.success : COLORS.danger) : cardColor(g, 'recruitReq') })]);
}

export async function submitRecruit(guild, member, v) {
  const g = guild.id;
  const c = cfgOf(g).recruit;
  if (!c.enabled) return { error: 'O alistamento está fechado.' };
  if (getState(g, setKey(member.id))) return { error: 'Você já mandou um alistamento. Espere a liderança responder.' };
  const name = String(v.name ?? '').trim();
  const passport = String(v.passport ?? '').trim();
  if (!name || !passport) return { error: 'Preencha o nome e o passaporte.' };
  const recruiterId = v.recruiter?.[0] && v.recruiter[0] !== member.id ? v.recruiter[0] : null;
  const req = { userId: member.id, avatar: member.displayAvatarURL(), name: truncate(name, 40), passport: truncate(passport, 12), phone: truncate(String(v.phone ?? '').trim(), 20), recruiterId, answer: truncate(String(v.answer ?? '').trim(), 500), at: Date.now() };
  const ch = guild.channels.cache.get(c.channelId || cfgOf(g).logChannelId || getGuildConfig(g).logs.staff);
  if (!ch?.isTextBased?.()) return { error: 'A liderança ainda não escolheu o canal dos alistamentos (painel → FiveM → Alistamento).' };
  const msg = await ch.send(recruitCard(g, req)).catch(() => null);
  if (!msg) return { error: 'Não consegui mandar o seu alistamento (o bot pode falar no canal?).' };
  setState(g, setKey(member.id), { ...req, channelId: ch.id, messageId: msg.id });
  return { ok: true };
}

export async function decideRecruit(guild, userId, by, { ok, reason = '' }) {
  const g = guild.id;
  const c = cfgOf(g).recruit;
  const req = getState(g, setKey(userId));
  if (!req) return { error: 'Esse alistamento já foi decidido.' };
  deleteState(g, setKey(userId));
  const member = await guild.members.fetch(userId).catch(() => null);
  const notes = [];
  if (ok) {
    if (!member) notes.push('A pessoa saiu do servidor.');
    else {
      const me = guild.members.me;
      const vars = { nome: req.name, id: req.passport, telefone: req.phone || '', user: member.user.username, server: guild.name };
      if (c.nickname?.trim()) {
        const nick = fillTemplate(c.nickname, vars).slice(0, 32);
        if (member.manageable) await member.setNickname(nick, 'Alistamento aprovado').catch(() => notes.push('Não consegui mudar o apelido.'));
        else notes.push('Não consegui mudar o apelido (cargo acima do meu ou é o dono).');
      }
      const give = c.giveRoles.map((id) => guild.roles.cache.get(id)).filter((r) => r && canManageRole(me, r) && !member.roles.cache.has(r.id));
      if (give.length) await member.roles.add(give, 'Alistamento aprovado').catch(() => notes.push('Não consegui dar os cargos.'));
      const take = c.removeRoles.filter((id) => member.roles.cache.has(id) && canManageRole(me, guild.roles.cache.get(id)));
      if (take.length) await member.roles.remove(take, 'Alistamento aprovado').catch(() => null);
      updateMember(g, userId, (d) => Object.assign(d.rp, { name: req.name, passport: req.passport, phone: req.phone, recruiterId: req.recruiterId, joinedAt: Date.now() }));
      if (c.creditStaff && req.recruiterId) recordStaffAction(g, req.recruiterId, userId, 'recruit', { source: 'alistamento' });
      if (c.dmMessage?.trim()) await member.send(card({ title: `📝 ${guild.name}`, body: fillTemplate(c.dmMessage, { ...vars, user: `${member}` }), color: COLORS.success })).catch(() => null);
    }
  } else {
    await member?.send(card({ title: `📝 ${guild.name}`, body: `Seu alistamento foi recusado.${reason ? `\n**Motivo:** ${truncate(reason, 300)}` : ''}`, color: COLORS.danger })).catch(() => null);
  }
  const ch = guild.channels.cache.get(req.channelId);
  const msg = ch ? await ch.messages.fetch(req.messageId).catch(() => null) : null;
  if (msg) await msg.edit({ components: recruitCard(g, req, { ok, by: `${by}`, reason: reason || notes.join(' ') }).components }).catch(() => null);
  return { ok: true, notes, req };
}

// ── ficha ──
export function fichaView(guild, user, member, viewerIsLeader) {
  const g = guild.id;
  const c = cfgOf(g);
  const d = getMember(g, user.id);
  const p = progress(g, user.id, member, d);
  const advs = activeAdvs(d);
  const s = shiftsOf(g)[user.id];
  const live = s ? Math.floor(workedMs(s) / 1000) : 0;
  const rp = d.rp;
  const id = [rp.name ? `**Nome:** ${rp.name}` : null, rp.passport ? `**ID:** ${rp.passport}` : null, rp.phone ? `**Tel.:** ${rp.phone}` : null].filter(Boolean).join(' • ');
  const [fF, fP, fA] = [cardEmoji(g, 'farm'), cardEmoji(g, 'ponto'), fvEmoji(g, 'actions')];
  const lines = [
    id || '-# Sem ficha de alistamento.',
    rp.recruiterId ? `**Recrutado por:** <@${rp.recruiterId}>${rp.joinedAt ? ` ${ts(rp.joinedAt, 'D')}` : ''}` : rp.joinedAt ? `**Entrou:** ${ts(rp.joinedAt, 'D')}` : null,
    '',
    `### Neste período`,
    withEmoji(fF, `**Farm:** ${num(p.total)}${p.rows.length ? ` • meta ${p.pass ? `batida ${fvEmoji(g, 'goalOk')}`.trim() : `${Math.min(100, Math.round(p.rows.reduce((a, r) => a + Math.min(100, r.pct), 0) / p.rows.length))}%`}` : ''}${p.away ? ' • ausente' : ''}`),
    withEmoji(fP, `**Ponto:** ${fmtH(p.w.ponto + live)}${s ? ` ${withEmoji(fvEmoji(g, 'onDuty'), 'em serviço')}` : ''}`),
    withEmoji(fA, `**Ações:** ${p.w.actions}`),
    '',
    `### Total`,
    [withEmoji(fF, `${num(sumOf(rp.totals.farm))} farmados`), withEmoji(fP, fmtH(rp.totals.ponto + live)), withEmoji(fA, `${rp.totals.actions} ações`)].join(' • '),
    '',
    `${E.advertence} **Advertências:** ${advs.length}${c.adv.max ? `/${c.adv.max}` : ''}`,
    ...advs.slice(-5).map((a, i) => `-# ${i + 1}. ${truncate(a.reason, 80)} • ${ts(a.at, 'd')}${a.expiresAt ? ` (some ${ts(a.expiresAt, 'R')})` : ''}`),
    rp.absence?.until > Date.now() ? `\n${E.time} Ausente até ${ts(rp.absence.until, 'D')}` : null,
  ].filter((x) => x !== null);
  const blocks = [section([`## ${cardHead(g, 'ficha', member?.displayName ?? user.username)}`, `-# ${periodText(p.per)}`], thumb(user.displayAvatarURL())), sep(), text(lines.join('\n'))];
  if (viewerIsLeader && member) blocks.push(row(fvButton(g, 'advGive', `rp:adv:${user.id}`), fvButton(g, 'advRemove', `rp:unadv:${user.id}`, { disabled: !advs.length })));
  return v2([container(blocks, { accent: cardColor(g, 'ficha') })], { ephemeral: true });
}

// ── ações (lista de escalação ao vivo) ──
const actKey = (messageId) => `fv:acao:${messageId}`;
export const actionOf = (g, messageId) => getState(g, actKey(messageId));
const RESULT = { win: ['actWin', 'Vitória'], loss: ['actLoss', 'Derrota'], cancel: ['actCancel', 'Cancelada'] };
/** "✅ Vitória" com o emoji do botão correspondente. */
const resultText = (g, status) => (RESULT[status] ? withEmoji(btnEmoji(g, RESULT[status][0]), RESULT[status][1]) : 'encerrada');

/** notify = marca o cargo de aviso (só na criação; nas edições o texto fica, sem notificar de novo). */
export function actionPayload(g, a, { notify = false } = {}) {
  const ping = a.ping ?? null;
  const closed = a.status !== 'open';
  const list = a.list.map((id, i) => `\`${String(i + 1).padStart(2, '0')}\` <@${id}>`).join('\n') || '-# Ninguém ainda — clique em **Participar**.';
  const blocks = [
    text(`## ${cardHead(g, 'action', a.title)}${closed ? ` — ${resultText(g, a.status)}` : ''}\n${[a.time ? `**Horário:** ${a.time}` : null, a.radio ? `**Rádio:** ${a.radio}` : null, `**Vagas:** ${a.list.length}/${a.slots}`].filter(Boolean).join(' • ')}${ping ? `\n<@&${ping}>` : ''}`),
    sep(),
    text(list),
  ];
  if (a.reserve.length) blocks.push(text(`**Reserva (${a.reserve.length})**\n${a.reserve.map((id) => `<@${id}>`).join(' ')}`));
  blocks.push(text(`-# Criada por <@${a.by}> ${ts(a.at, 'R')}${closed ? ` • encerrada ${ts(a.closedAt ?? Date.now(), 'R')}` : ''}`));
  if (!closed)
    blocks.push(
      row(fvButton(g, 'actJoin', 'rp:aj'), fvButton(g, 'actLeave', 'rp:al')),
      row(fvButton(g, 'actWin', 'rp:af:win'), fvButton(g, 'actLoss', 'rp:af:loss'), fvButton(g, 'actCancel', 'rp:af:cancel')),
    );
  const payload = v2([container(blocks, { accent: closed ? (a.status === 'win' ? COLORS.success : a.status === 'loss' ? COLORS.danger : COLORS.warning) : cardColor(g, 'action') })]);
  payload.allowedMentions = { users: [], roles: notify && ping ? [ping] : [], parse: [] };
  return payload;
}

export async function createAction(guild, channel, by, { title, slots, time, radio }) {
  const g = guild.id;
  const c = cfgOf(g).actions;
  const ping = c.pingRoleId && guild.roles.cache.has(c.pingRoleId) ? c.pingRoleId : null;
  const a = { title: truncate(title, 80), slots: clamp(Math.floor(slots || c.defaultSlots || 10), 1, 50), time: truncate(time ?? '', 40), radio: truncate(radio ?? '', 20), by: by.id, at: Date.now(), list: [], reserve: [], status: 'open', ping };
  const ch = (c.channelId && guild.channels.cache.get(c.channelId)) || channel;
  const msg = await ch.send(actionPayload(g, a, { notify: true }));
  setState(g, actKey(msg.id), { ...a, channelId: ch.id });
  return { msg, channel: ch };
}

/** Entrar, sair e encerrar. Retorna { a } com a ação atualizada ou { error }. */
export function actionJoin(g, messageId, userId) {
  const a = actionOf(g, messageId);
  if (!a || a.status !== 'open') return { error: 'Essa ação já foi encerrada.' };
  if (a.list.includes(userId) || a.reserve.includes(userId)) return { error: 'Você já está nessa ação.' };
  if (a.list.length < a.slots) a.list.push(userId);
  else if (cfgOf(g).actions.reserve) a.reserve.push(userId);
  else return { error: 'As vagas acabaram.' };
  setState(g, actKey(messageId), a);
  return { a, reserve: a.reserve.includes(userId) };
}
export function actionLeave(g, messageId, userId) {
  const a = actionOf(g, messageId);
  if (!a || a.status !== 'open') return { error: 'Essa ação já foi encerrada.' };
  if (!a.list.includes(userId) && !a.reserve.includes(userId)) return { error: 'Você não está nessa ação.' };
  a.list = a.list.filter((id) => id !== userId);
  a.reserve = a.reserve.filter((id) => id !== userId);
  while (a.list.length < a.slots && a.reserve.length) a.list.push(a.reserve.shift()); // a reserva sobe
  setState(g, actKey(messageId), a);
  return { a };
}
export async function actionFinish(guild, messageId, by, result) {
  const g = guild.id;
  const a = actionOf(g, messageId);
  if (!a || a.status !== 'open') return { error: 'Essa ação já foi encerrada.' };
  Object.assign(a, { status: result, closedAt: Date.now(), closedBy: by.id });
  setState(g, actKey(messageId), a);
  if (result !== 'cancel')
    for (const id of a.list)
      bump(g, id, (w, t) => {
        w.actions = (w.actions || 0) + 1;
        t.actions = (t.actions || 0) + 1;
      });
  await fvLog(guild, { title: withEmoji(cardEmoji(g, 'action'), `Ação: ${a.title}`), body: `**Resultado:** ${resultText(g, result)}\n**Participantes (${a.list.length}):** ${a.list.map((id) => `<@${id}>`).join(' ') || '—'}\n**Encerrada por:** ${by}`, color: result === 'win' ? COLORS.success : result === 'loss' ? COLORS.danger : COLORS.warning });
  return { a };
}

// ── encomendas ──
const orderKey = (num) => `fv:order:${num}`;
export const orderOf = (g, n) => getState(g, orderKey(n));
export const ORDER_STATUS = {
  pending: 'Pendente',
  making: 'Em produção',
  ready: 'Pronta para entregar',
  delivered: 'Entregue',
  cancelled: 'Cancelada',
};
/** Emoji do status: "Pendente" vem dos emojis de status; os outros usam o emoji do botão de cada status. */
const orderIcon = (g, status) => (status === 'pending' ? fvEmoji(g, 'pending') : btnEmoji(g, { making: 'ordMaking', ready: 'ordReady', delivered: 'ordDelivered', cancelled: 'ordCancel' }[status] ?? 'ordMaking'));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** "100 pólvora\n50x cápsula, munição x20" → itens do baú encontrados + linhas soltas. */
export function parseOrderItems(g, raw) {
  const items = itemsOf(g);
  const found = [];
  const loose = [];
  for (const line of String(raw ?? '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d[\d.]*)\s*x?\s+(.+)$/i.exec(line) ?? /^(\d[\d.]*)x(.+)$/i.exec(line);
    const m2 = m ? null : /^(.+?)\s*x?\s*(\d[\d.]*)$/i.exec(line);
    const qty = parseQty(m ? m[1] : m2?.[2]);
    const name = norm(m ? m[2] : m2?.[1]);
    const item = qty && name ? items.find((i) => norm(i.name) === name || norm(i.id) === name) ?? items.find((i) => norm(i.name).startsWith(name) || name.startsWith(norm(i.name))) : null;
    if (item) {
      const prev = found.find((f) => f.itemId === item.id);
      if (prev) prev.qty += qty;
      else found.push({ itemId: item.id, qty });
    } else loose.push(truncate(line, 80));
  }
  return { found, loose };
}
export const parseMoney = (s) => {
  const n = Number(String(s ?? '').split(',')[0].replace(/\D/g, ''));
  return Number.isFinite(n) ? n : 0;
};
export const money = (n) => `R$ ${num(n)}`;

export function orderModal() {
  return modal('rp:enc', 'Nova encomenda', [
    label('Cliente', textInput({ id: 'client', max: 60, placeholder: 'Ex.: Facção X / Fulano' })),
    label('Itens (um por linha)', textInput({ id: 'items', paragraph: true, max: 600, placeholder: '100 pólvora\n50 cápsula' })),
    label('Valor total', textInput({ id: 'value', max: 20, required: false, placeholder: 'Ex.: 150000' })),
    label('Prazo', textInput({ id: 'deadline', max: 40, required: false, placeholder: 'Ex.: sábado 20h' })),
    label('Observação', textInput({ id: 'note', max: 300, required: false })),
  ]);
}

export function orderPayload(g, o) {
  const status = ORDER_STATUS[o.status] ? o.status : 'pending';
  const itemLines = [...o.items.map((x) => `${itemIcon(itemById(g, x.itemId))} **${num(x.qty)}** ${itemName(g, x.itemId)}`), ...o.loose.map((l) => `• ${l}`)];
  const lines = [
    `**Cliente:** ${o.client}`,
    o.value ? `**Valor:** ${money(o.value)}` : null,
    o.deadline ? `**Prazo:** ${o.deadline}` : null,
    o.note ? `**Obs.:** ${o.note}` : null,
    `**Registrada por:** <@${o.by}> ${ts(o.at, 'R')}`,
  ].filter(Boolean);
  const done = o.status === 'delivered' || o.status === 'cancelled';
  const blocks = [text(`## ${cardHead(g, 'order', `#${String(o.num).padStart(3, '0')}`)}\n### ${withEmoji(orderIcon(g, status), ORDER_STATUS[status])}`), text(lines.join('\n')), sep(), text(itemLines.join('\n') || '—')];
  if (o.history?.length) blocks.push(text(`-# ${o.history.slice(-4).map((h) => `${orderIcon(g, h.status) || ORDER_STATUS[h.status] || ''} <@${h.by}> ${ts(h.at, 'R')}`).join(' → ')}`));
  if (!done)
    blocks.push(
      row(
        fvButton(g, 'ordMaking', `rp:eo:${o.num}:making`, { disabled: o.status === 'making' }),
        fvButton(g, 'ordReady', `rp:eo:${o.num}:ready`, { disabled: o.status === 'ready' }),
        fvButton(g, 'ordDelivered', `rp:eo:${o.num}:delivered`),
        fvButton(g, 'ordCancel', `rp:eo:${o.num}:cancelled`),
      ),
    );
  return v2([container(blocks, { accent: o.status === 'delivered' ? COLORS.success : o.status === 'cancelled' ? COLORS.danger : cardColor(g, 'order') })]);
}

export async function createOrder(guild, channel, by, v) {
  const g = guild.id;
  const c = cfgOf(g).orders;
  const client = String(v.client ?? '').trim();
  if (!client) return { error: 'Diga quem é o cliente.' };
  const { found, loose } = parseOrderItems(g, v.items);
  if (!found.length && !loose.length) return { error: 'Escreva os itens da encomenda (um por linha, ex.: 100 pólvora).' };
  const n = nextId(g, 'fv:order:seq');
  const o = { num: n, client: truncate(client, 60), items: found, loose, value: parseMoney(v.value), deadline: truncate(String(v.deadline ?? '').trim(), 40), note: truncate(String(v.note ?? '').trim(), 300), by: by.id, at: Date.now(), status: 'pending', history: [] };
  const ch = (c.channelId && guild.channels.cache.get(c.channelId)) || channel;
  const msg = await ch.send(orderPayload(g, o)).catch(() => null);
  if (!msg) return { error: 'Não consegui mandar a encomenda no canal.' };
  setState(g, orderKey(n), { ...o, channelId: ch.id, messageId: msg.id });
  return { ok: true, o, channel: ch };
}

/** Muda o status. Ao entregar, tira os itens do baú (se ligado). */
export async function setOrderStatus(guild, n, by, status) {
  const g = guild.id;
  const c = cfgOf(g);
  const o = orderOf(g, n);
  if (!o) return { error: 'Essa encomenda não existe mais.' };
  if (o.status === 'delivered' || o.status === 'cancelled') return { error: 'Essa encomenda já foi finalizada.' };
  if (!ORDER_STATUS[status]) return { error: 'Status inválido.' };
  if (status === 'delivered' && c.orders.deductStock && c.chest.enabled && o.items.length) {
    const stock = stockOf(g);
    const missing = o.items.filter((x) => (Number(stock[x.itemId]) || 0) < x.qty);
    if (missing.length) return { error: `O baú não tem o suficiente: ${missing.map((x) => `${itemName(g, x.itemId)} (tem ${num(stock[x.itemId] ?? 0)}, precisa ${num(x.qty)})`).join(', ')}.` };
    for (const x of o.items) await moveStock(guild, { itemId: x.itemId, qty: -x.qty, by, reason: `Encomenda #${o.num} — ${o.client}`, kind: 'order', quiet: true });
  }
  o.status = status;
  o.history = [...(o.history ?? []), { status, by: by.id, at: Date.now() }];
  setState(g, orderKey(n), o);
  if (status === 'delivered') {
    const per = currentPeriod(g);
    const st = getState(g, 'fv:sales');
    const cur = st?.start === per.start ? st : { start: per.start, count: 0, value: 0 };
    setState(g, 'fv:sales', { ...cur, count: cur.count + 1, value: cur.value + (o.value || 0) });
    await fvLog(guild, { title: `${cardHead(guild.id, 'order', `#${String(o.num).padStart(3, '0')}`)} entregue`, body: `**Cliente:** ${o.client}${o.value ? `\n**Valor:** ${money(o.value)}` : ''}\n**Por:** ${by}`, color: COLORS.success });
  }
  return { ok: true, o };
}

/** Todas as encomendas guardadas, da mais nova para a mais velha. */
export const allOrders = (g) =>
  listState(g, 'fv:order:')
    .filter((x) => /^fv:order:\d+$/.test(x.key) && x.value)
    .map((x) => x.value)
    .sort((a, b) => b.num - a.num);
/** Pendências esperando a liderança (farm e alistamento). */
export const pendingFarm = (g) => listState(g, 'fv:freq:').filter((x) => /^fv:freq:\d+$/.test(x.key) && x.value).map((x) => x.value);
export const pendingRecruits = (g) => listState(g, 'fv:set:').map((x) => x.value).filter(Boolean);

export function ordersView(guild) {
  const g = guild.id;
  const list = allOrders(g).filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').slice(0, 15);
  const lines = list.map((o) => `${orderIcon(g, o.status) || '•'} **#${String(o.num).padStart(3, '0')}** ${o.client}${o.value ? ` • ${money(o.value)}` : ''}${o.deadline ? ` • ${o.deadline}` : ''} — https://discord.com/channels/${g}/${o.channelId}/${o.messageId}`);
  return v2([container([text(`## ${withEmoji(cardEmoji(g, 'order'), 'Encomendas em aberto')}`), sep(), text(lines.join('\n') || 'Nenhuma encomenda em aberto.')], { accent: cardColor(g, 'order') })], { ephemeral: true });
}

// ── fechamento do período ──
async function factionMembers(guild) {
  const c = cfgOf(guild.id);
  if (!c.memberRoles.length) return null;
  await guild.members.fetch().catch(() => null);
  return [...guild.members.cache.values()].filter((m) => !m.user.bot && hasAnyRole(m, c.memberRoles));
}

/** Relatório do período que acabou + advertências para quem não bateu a meta. */
export async function closePeriod(guild, per, { manual = false, by = null } = {}) {
  const g = guild.id;
  const c = cfgOf(g);
  const datas = new Map(allMembers(g).map((x) => [x.userId, x.data]));
  const members = await factionMembers(guild);
  const people = members
    ? members.map((m) => ({ id: m.id, m }))
    : [...datas.entries()].filter(([, d]) => d.rp.week?.start === per.start).map(([id]) => ({ id, m: guild.members.cache.get(id) ?? null }));
  const rows = people.map(({ id, m }) => ({ id, m, p: progress(g, id, m, datas.get(id) ?? getMember(g, id), per) }));
  const counted = rows.filter((r) => r.p.hasGoal && !r.p.exempt);
  const passed = counted.filter((r) => !r.p.away && r.p.pass);
  const failed = counted.filter((r) => !r.p.away && !r.p.pass);
  const away = counted.filter((r) => r.p.away);
  const totals = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.p.w.farm)) totals[k] = (totals[k] || 0) + (Number(v) || 0);
  const hours = rows.reduce((a, r) => a + (r.p.w.ponto || 0), 0);
  const sales = getState(g, 'fv:sales');
  const sale = sales?.start === per.start ? sales : null;
  const rank = rows.filter((r) => r.p.total > 0).sort((a, b) => b.p.total - a.p.total);
  const missing = (r) => [...r.p.rows.filter((x) => x.done < x.target).map((x) => `${num(x.target - x.done)} ${itemName(g, x.key)}`), r.p.hours && r.p.hours.done < r.p.hours.target ? `${fmtH(r.p.hours.target - r.p.hours.done)} de ponto` : null].filter(Boolean).join(', ');
  const listOf = (arr, fmt, max = 25) => `${arr.slice(0, max).map(fmt).join('\n')}${arr.length > max ? `\n-# … e mais ${arr.length - max}` : ''}`;

  if (!rows.length && !sumOf(totals) && !sale) {
    if (manual) return { empty: true };
    return null; // nada aconteceu e não há membros definidos: sem relatório
  }
  const body = [
    `${PERIOD_LABEL[per.period] ?? 'Período'} de ${ts(per.start, 'd')} a ${ts(per.end - 1, 'd')}${manual ? ` • fechado na mão por ${by}` : ''}`,
    sumOf(totals) ? `\n**Farm total:** ${Object.entries(totals).filter(([, v]) => v > 0).map(([k, v]) => `${itemIcon(itemById(g, k))} ${num(v)} ${itemName(g, k)}`).join(' · ')}` : null,
    hours ? `**Horas de ponto:** ${fmtH(hours)}` : null,
    sale ? `**Encomendas entregues:** ${sale.count}${sale.value ? ` • ${money(sale.value)}` : ''}` : null,
    rank.length ? `\n${withEmoji(fvEmoji(g, 'trophy'), '**Top farm:**')} ${rank.slice(0, 3).map((r, i) => `${medal(g, i)} <@${r.id}> ${num(r.p.total)}`).join(' ')}` : null,
    counted.length ? `\n${E.ok} **Bateram a meta (${passed.length})**\n${listOf(passed, (r) => `<@${r.id}> — ${num(r.p.total)}`) || '—'}` : null,
    counted.length ? `\n${E.error} **Não bateram (${failed.length})**\n${listOf(failed, (r) => `<@${r.id}> — faltou ${missing(r)}`) || '—'}` : null,
    away.length ? `\n${E.time} **Ausentes (${away.length}):** ${away.slice(0, 30).map((r) => `<@${r.id}>`).join(' ')}` : null,
    c.farm.penalty && failed.length ? `\n-# Quem não bateu leva uma advertência.` : null,
  ].filter(Boolean).join('\n');
  await fvLog(guild, { title: `📊 Fechamento: ${PERIOD_LABEL[per.period] ?? 'período'}`, body: truncate(body, 3900), color: COLORS.brand }, c.reportChannelId);

  if (c.farm.enabled && c.farm.penalty) for (const r of failed) if (r.m) await giveAdv(guild, r.m, `Não bateu a meta (${PERIOD_LABEL[per.period]?.toLowerCase() ?? 'período'} até ${new Date(per.end + BRT).toISOString().slice(5, 10).split('-').reverse().join('/')})`).catch((e) => log.warn('adv', e.message));
  if (c.farm.redeem) for (const r of passed) if (activeAdvs(datas.get(r.id) ?? getMember(g, r.id)).length) await removeAdv(guild, r.id, null, 'Bateu a meta do período').catch(() => null);

  const hist = getState(g, 'fv:hist', []) ?? [];
  hist.unshift({ start: per.start, end: per.end, period: per.period, passed: passed.length, failed: failed.length, away: away.length, totals, hours, sales: sale ? { count: sale.count, value: sale.value } : null, top: rank.slice(0, 3).map((r) => ({ userId: r.id, total: r.p.total })), manual });
  setState(g, 'fv:hist', hist.slice(0, 24));
  return { passed: passed.length, failed: failed.length, away: away.length };
}

/** Fecha o período agora (painel ou /farm fechar) e começa outro a partir de agora. */
export async function closeNow(guild, by) {
  const g = guild.id;
  const per = currentPeriod(g);
  const now = Date.now();
  const r = await closePeriod(guild, { ...per, end: now }, { manual: true, by });
  const next = { ...periodBounds(cfgOf(g), now), key: keyOf(cfgOf(g)) };
  setState(g, 'fv:period', { ...next, start: now });
  refreshSoon(guild, 'farm', 500);
  refreshSoon(guild, 'ponto', 500);
  return r;
}

// ── painéis fixos (farm, baú, ponto, alistamento) ──
const panelKey = (kind) => `fv:panel:${kind}`;
export const PANEL_KINDS = { farm: 'farm', chest: 'baú', ponto: 'bate-ponto', recruit: 'alistamento' };
export const panelChannelOf = (g, kind) => ({ farm: cfgOf(g).farm.panelChannelId, chest: cfgOf(g).chest.panelChannelId, ponto: cfgOf(g).ponto.panelChannelId, recruit: cfgOf(g).recruit.panelChannelId })[kind] ?? null;
export const publishedPanels = (g) => Object.fromEntries(Object.keys(PANEL_KINDS).map((k) => [k, getState(g, panelKey(k))]).filter(([, v]) => v));

function farmPanel(guild) {
  const g = guild.id;
  const c = cfgOf(g);
  const per = currentPeriod(g);
  const rank = farmRanking(g, per).slice(0, clamp(c.farm.rankingSize || 10, 3, 25));
  const goal = goalFor(g, null);
  const goalText = Object.keys(goal).length ? `**Meta:** ${goalLine(g, goal)}${c.farm.roleGoals.some((r) => r.roleId) ? '\n-# Alguns cargos têm meta própria — veja em **Minha meta**.' : ''}` : c.farm.roleGoals.some((r) => r.roleId) ? '-# A meta depende do seu cargo — veja em **Minha meta**.' : '-# Sem meta definida.';
  const lines = rank.map((r, i) => {
    const m = guild.members.cache.get(r.userId);
    const p = progress(g, r.userId, m, r.data, per);
    return `${medal(g, i)} <@${r.userId}> — **${num(r.total)}**${p.hasGoal && p.pass && fvEmoji(g, 'goalOk') ? ` ${fvEmoji(g, 'goalOk')}` : ''}\n-# ${farmBits(g, r.w.farm)}`;
  });
  return v2([
    panelBox(g, 'farm', {
      head: [text(`## ${cardHead(g, 'farm')}\n-# ${periodText(per)}`), cardText(g, 'farm'), text(goalText)],
      body: [text(`### ${withEmoji(fvEmoji(g, 'trophy'), 'Ranking')}\n${lines.join('\n') || '-# Ninguém farmou ainda neste período.'}`)],
      actions: [row(fvButton(g, 'farmReg', 'farm:reg'), fvButton(g, 'farmMeta', 'farm:meta'), c.farm.absence ? fvButton(g, 'farmAus', 'farm:aus') : null)],
      note: `-# ${c.farm.approval ? 'Cada entrega passa pela liderança antes de contar.' : 'A entrega conta na hora.'}${c.farm.proof === 'required' ? ' Mande o print junto.' : ''}`,
    }),
  ]);
}

function chestPanel(guild) {
  const g = guild.id;
  const stock = stockOf(g);
  const items = itemsOf(g);
  const value = items.reduce((a, i) => a + (Number(stock[i.id]) || 0) * (i.price || 0), 0);
  const lines = items.map((i) => {
    const n = Number(stock[i.id]) || 0;
    return `${itemIcon(i)} **${i.name}** — ${num(n)}${i.alertBelow > 0 && n < i.alertBelow ? ` ${withEmoji(fvEmoji(g, 'low'), 'baixo')}` : ''}`;
  });
  const last = chestLog(g)[0];
  return v2([
    panelBox(g, 'chest', {
      head: [text(`## ${cardHead(g, 'chest')}`), cardText(g, 'chest')],
      body: [text(lines.join('\n') || '-# Nenhum item cadastrado. A liderança cadastra no painel do site.'), value ? text(`-# Valor estimado: ${money(value)}`) : null],
      actions: [row(fvButton(g, 'chestDep', 'farm:dep'), fvButton(g, 'chestRet', 'farm:ret'), fvButton(g, 'chestHist', 'farm:hist'))],
      note: last ? `-# Última: ${withEmoji(kindIcon(g, last.kind), `${last.qty >= 0 ? '+' : ''}${num(last.qty)} ${itemName(g, last.itemId)}`)}${last.by ? ` por <@${last.by}>` : ''} ${ts(last.at, 'R')}` : '',
    }),
  ]);
}

function pontoPanel(guild) {
  const g = guild.id;
  const c = cfgOf(g).ponto;
  const shifts = Object.entries(shiftsOf(g)).sort((a, b) => a[1].start - b[1].start);
  const lines = shifts.map(([id, s]) => withEmoji(fvEmoji(g, s.pausedAt ? 'paused' : 'onDuty'), `<@${id}> — ${s.pausedAt ? 'pausado' : `desde ${ts(s.start, 't')}`} • ${ts(s.start, 'R')}`));
  const top = pontoRanking(g).slice(0, 5);
  return v2([
    panelBox(g, 'ponto', {
      head: [text(`## ${cardHead(g, 'ponto')}\n-# ${periodText(currentPeriod(g))}`), cardText(g, 'ponto')],
      body: [
        text(`### Em serviço agora (${shifts.length})\n${lines.slice(0, 30).join('\n') || '-# Ninguém em serviço.'}${lines.length > 30 ? `\n-# … e mais ${lines.length - 30}` : ''}`),
        top.length ? text(`### ${withEmoji(fvEmoji(g, 'trophy'), 'Mais horas no período')}\n${top.map((r, i) => `${medal(g, i)} <@${r.userId}> ${fmtH(r.secs)}`).join('\n')}`) : null,
      ],
      actions: [row(fvButton(g, 'pontoStart', 'ponto:start'), fvButton(g, 'pontoPause', 'ponto:pause'), fvButton(g, 'pontoEnd', 'ponto:end'), fvButton(g, 'pontoMe', 'ponto:me'))],
      note: `-# ${[c.requireVoice ? 'Só abre em call; sair da call pausa sozinho.' : null, c.maxHours > 0 ? `Fecha sozinho depois de ${c.maxHours}h.` : null, c.goalHours > 0 ? `Meta: ${c.goalHours}h no período.` : null].filter(Boolean).join(' ') || 'Abra ao entrar em serviço e encerre ao sair.'}`,
    }),
  ]);
}

function recruitPanel(guild) {
  const g = guild.id;
  return v2([panelBox(g, 'recruit', { head: [text(`## ${cardHead(g, 'recruit')}`), cardText(g, 'recruit')], actions: [row(fvButton(g, 'recruit', 'rp:set'))] })]);
}

const BUILDERS = { farm: farmPanel, chest: chestPanel, ponto: pontoPanel, recruit: recruitPanel };
export const panelPayload = (guild, kind) => BUILDERS[kind](guild);

export async function postPanel(guild, kind, channel) {
  if (!BUILDERS[kind]) throw new Error('Painel inválido.');
  const old = getState(guild.id, panelKey(kind));
  if (old?.messageId) await guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => null);
  const msg = await channel.send(panelPayload(guild, kind));
  setState(guild.id, panelKey(kind), { channelId: channel.id, messageId: msg.id });
  return msg;
}

export async function refreshPanel(guild, kind) {
  const st = getState(guild.id, panelKey(kind));
  if (!st || !BUILDERS[kind]) return;
  const ch = guild.channels.cache.get(st.channelId);
  const msg = ch ? await ch.messages.fetch(st.messageId).catch(() => null) : null;
  if (!msg) return deleteState(guild.id, panelKey(kind)); // apagaram o painel
  await msg.edit({ components: panelPayload(guild, kind).components }).catch((err) => log.warn('fivem', kind, err.message));
}
export const refreshAll = (guild) => Promise.all(Object.keys(BUILDERS).map((k) => refreshPanel(guild, k).catch(() => null)));

// várias mudanças seguidas (aprovações em sequência) viram uma edição só
const soon = new Map();
export function refreshSoon(guild, kind, ms = 4000) {
  const key = `${guild.id}:${kind}`;
  if (soon.has(key)) return;
  const t = setTimeout(() => {
    soon.delete(key);
    withGuild(guild.id, () => refreshPanel(guild, kind), 'fivem').catch(() => null);
  }, ms);
  t.unref?.();
  soon.set(key, t);
}

// ── relógio: fecha o período, ponto esquecido e advertências vencidas ──
export function startFivem(client) {
  let ticks = 0;
  const tick = async () => {
    ticks += 1;
    for (const guild of client.guilds.cache.values()) {
      if (!planAllows(guild.id, 'fivem')) continue; // plano do servidor não inclui
      const c = cfgOf(guild.id);
      if (!c.enabled) continue;
      await withGuild(guild.id, async () => {
        const g = guild.id;
        const now = Date.now();
        const st = getState(g, 'fv:period');
        if (!st) setState(g, 'fv:period', currentPeriod(g, now));
        else if (now >= st.end) {
          setState(g, 'fv:period', { ...periodBounds(c, now), key: keyOf(c) }); // antes do relatório: não fecha duas vezes
          await closePeriod(guild, st).catch((e) => log.warn('fechamento', g, e.message));
          refreshSoon(guild, 'farm', 1000);
          refreshSoon(guild, 'ponto', 1000);
        } else if (st.key !== keyOf(c)) setState(g, 'fv:period', currentPeriod(g, now));
        await checkShifts(guild);
        if (ticks % 10 === 1) await expireAdvs(guild);
        if (ticks % 5 === 0 && Object.keys(shiftsOf(g)).length) refreshSoon(guild, 'ponto', 100); // ranking de horas ao vivo
      }, 'fivem').catch((err) => log.warn('fivem', guild.id, err.message));
    }
  };
  setInterval(tick, 60_000).unref();
  setTimeout(tick, 20_000).unref?.();
}
