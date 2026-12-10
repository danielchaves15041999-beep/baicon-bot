// Ranking da staff: painel em imagem que se atualiza sozinho + Top 10 de cada área nos botões.
import { getGuildConfig, allMembers, getState, setState, deleteState } from '../db/database.js';
import { listFamilies, famPlainLabel } from '../lib/family.js';
import { renderRankPanel, renderTopList } from '../lib/rankcard.js';
import { liveVoiceSeconds } from './voice.js';
import { container, text, gallery, row, button, v2, sep } from '../lib/ui.js';
import { num } from '../lib/util.js';
import { log } from '../lib/logger.js';
import { withGuild } from '../lib/emojis.js';
import { goalProgress } from './staffpro.js';

import { planAllows } from '../lib/plans.js';
export const AREAS = {
  chat: { title: 'Top Chat', list: 'Mov. Chat', unit: 'mensagens enviadas', emoji: 'bc:chat' },
  call: { title: 'Top Call', list: 'Mov. Call', unit: 'tempo em call', emoji: 'bc:voice' },
  recmig: { title: 'Top Rec/Mig', list: 'Rec/Mig', unit: 'recrutamentos + migrações', emoji: 'bc:recruit' },
  fam: { title: 'Famílias', list: 'Famílias', unit: 'pessoas na família', emoji: 'bc:family' },
  meta: { title: 'Metas', list: 'Metas %', unit: 'nota geral das metas do período', emoji: 'bc:mov' },
};
const hours = (sec) => `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}m`;

/** Pontuação de cada área (só quem iniciou a movimentação, se o painel pedir). */
function scores(guild, key) {
  const g = guild.id;
  if (key === 'fam')
    return listFamilies(g)
      .map((f) => ({ userId: f.ownerId, score: f.members.length + 1, value: num(f.members.length + 1), name: famPlainLabel(f), sub: `DONA: ${guild.members.cache.get(f.ownerId)?.displayName ?? '—'}` }))
      .sort((a, b) => b.score - a.score);
  const onlyStarted = getGuildConfig(g).staff.movement.onlyStarted;
  return allMembers(g)
    .filter((m) => !onlyStarted || m.data.stats.movStartedAt)
    .map((m) => {
      const s = m.data.stats;
      if (key === 'meta') {
        const p = goalProgress(g, m.userId, m.data);
        return { userId: m.userId, score: p.absent ? 0 : p.overall, value: `${p.overall}%` };
      }
      const score = key === 'chat' ? s.messages : key === 'call' ? s.voiceSeconds + liveVoiceSeconds(g, m.userId) : s.recruits + s.migrations;
      return { userId: m.userId, score, value: key === 'call' ? hours(score) : num(score) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** Completa nome e foto (busca no Discord quem não está no cache). */
async function withPeople(guild, list) {
  const missing = list.map((x) => x.userId).filter((id) => !guild.members.cache.has(id));
  if (missing.length) await guild.members.fetch({ user: missing }).catch(() => null);
  return list.map((x) => {
    const m = guild.members.cache.get(x.userId);
    return { ...x, name: x.name ?? m?.displayName ?? `Membro ${x.userId.slice(-4)}`, avatar: m?.displayAvatarURL({ extension: 'png', size: 128 }) ?? null };
  });
}

// o botão Metas só aparece quando as metas estão ligadas
const buttonsRow = (g) => row(...['call', 'chat', 'recmig', 'fam', ...(getGuildConfig(g).staff.goals.enabled ? ['meta'] : [])].map((k) => button({ id: `mov:top:${k}`, label: AREAS[k].list, emoji: AREAS[k].emoji })));

export async function rankPanelPayload(guild) {
  const keys = ['chat', 'call', 'recmig'];
  const areas = await Promise.all(keys.map(async (key) => ({ key, title: AREAS[key].title, unit: AREAS[key].unit, rows: await withPeople(guild, scores(guild, key).slice(0, 3)) })));
  const png = await renderRankPanel({ guildName: guild.name, areas });
  const every = getGuildConfig(guild.id).staff.ranking.intervalMinutes;
  return {
    ...v2([
      container([
        text(`## 🏆 Ranking da Staff\nClique num botão abaixo para ver o Top 10 de cada área • Atualiza a cada ${every} min`),
        gallery('attachment://ranking.png'),
        sep(false),
        buttonsRow(guild.id),
      ]),
    ]),
    files: [{ attachment: png, name: 'ranking.png' }],
  };
}

const topCache = new Map(); // guildId:key → { at, png }
export async function topListPayload(guild, key) {
  const area = AREAS[key];
  if (!area) return null;
  const ck = `${guild.id}:${key}`;
  let png = topCache.get(ck)?.at > Date.now() - 60_000 ? topCache.get(ck).png : null;
  if (!png) {
    const rows = await withPeople(guild, scores(guild, key).slice(0, 10));
    png = await renderTopList({ key, title: area.list, unit: area.unit, guildName: guild.name, rows });
    topCache.set(ck, { at: Date.now(), png });
  }
  return { ...v2([container([gallery(`attachment://top-${key}.png`)])], { ephemeral: true }), files: [{ attachment: png, name: `top-${key}.png` }] };
}

/** Publica o painel num canal e passa a atualizar sozinho. */
export async function postRankPanel(guild, channel) {
  const old = getState(guild.id, 'rank:panel');
  if (old?.messageId) {
    const ch = guild.channels.cache.get(old.channelId);
    await ch?.messages?.delete(old.messageId).catch(() => null);
  }
  const msg = await channel.send(await rankPanelPayload(guild));
  setState(guild.id, 'rank:panel', { channelId: channel.id, messageId: msg.id, at: Date.now() });
  return msg;
}

async function refresh(guild) {
  const st = getState(guild.id, 'rank:panel');
  if (!st) return;
  const ch = guild.channels.cache.get(st.channelId);
  const msg = ch ? await ch.messages.fetch(st.messageId).catch(() => null) : null;
  if (!msg) return deleteState(guild.id, 'rank:panel'); // apagaram o painel
  await msg.edit({ ...(await rankPanelPayload(guild)), attachments: [] });
  setState(guild.id, 'rank:panel', { ...st, at: Date.now() });
}

export function startRanking(client) {
  const tick = async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!planAllows(guild.id, 'staff')) continue; // plano do servidor não inclui
      const st = getState(guild.id, 'rank:panel');
      if (!st) continue;
      const every = Math.max(1, getGuildConfig(guild.id).staff.ranking.intervalMinutes) * 60_000;
      if (Date.now() - (st.at ?? 0) < every) continue;
      await withGuild(guild.id, () => refresh(guild), 'staff').catch((err) => log.warn('ranking', guild.id, err.message));
    }
  };
  setInterval(tick, 60_000).unref();
}
