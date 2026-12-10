// Painel do dono do bot no modo demonstração: servidores e donos fictícios, planos de verdade
// (salvos no banco da demonstração). Só funciona com DASHBOARD_DEMO=1 e sem token.
import { Router } from 'express';
import { config } from '../config.js';
import { isDemo, DEMO_ID, demoUser } from './demo.js';
import { getGuildConfig } from '../db/database.js';
import { featureList, setFeature } from '../lib/features.js';
import { planOf, assignPlan, clearPlan, planHistory, subOf, savePlans, blockedList, addBlock, removeBlock, listPlans, listEvents } from '../lib/plans.js';
import { planBrief, plansPayload, systemsOn, keyRoutes, planOption, planStats, presenceRoutes } from './admin.js';
import { payAdminRoutes } from './pay.js';
import { payStats } from '../lib/payments.js';
import { updateRoutes } from './updates.js';
import { updateSettings, updateById, buildUpdate, markSent, dropSent, UpdateError } from '../modules/updates.js';

const DAY = 86_400_000;
const now = Date.now();
const OWNERS = [
  { id: demoUser.id, name: 'Usuário Demo', username: 'demo' },
  { id: '600000000000000001', name: 'Rafa', username: 'rafa.rp' },
  { id: '600000000000000002', name: 'Júlia', username: 'juh' },
  { id: '600000000000000003', name: 'Pedro', username: 'pedrinho' },
  { id: '600000000000000004', name: 'Nina', username: 'nina_ofc' },
];
const g = (id, name, ownerIdx, members, days, usage) => ({ id, name, icon: null, members, ownerId: OWNERS[ownerIdx].id, joinedAt: now - days * DAY, createdAt: now - (days + 400) * DAY, boosts: members > 1000 ? 14 : 2, tier: members > 1000 ? 3 : 1, usage, admin: ownerIdx !== 3, access: ownerIdx === 0 ? 2 : 0 });
let GUILDS = [
  g(DEMO_ID, 'Servidor Demo', 0, 1337, 40, 812),
  g('100000000000000002', 'Cidade Alta RP', 1, 5230, 12, 2140),
  g('100000000000000003', 'Facção Norte', 1, 640, 9, 388),
  g('100000000000000004', 'Comunidade da Juh', 2, 2105, 80, 954),
  g('100000000000000005', 'Café & Chat', 2, 312, 3, 41),
  g('100000000000000006', 'Pedro Games', 3, 88, 1, 6),
  g('100000000000000007', 'Nina Fã Clube', 4, 4410, 150, 1630),
];
const events = [
  { type: 'join', guildId: '100000000000000006', name: 'Pedro Games', ownerId: OWNERS[3].id, members: 88, at: now - DAY },
  { type: 'join', guildId: '100000000000000005', name: 'Café & Chat', ownerId: OWNERS[2].id, members: 312, at: now - 3 * DAY },
  { type: 'leave', guildId: '100000000000000099', name: 'Servidor Teste', ownerId: OWNERS[3].id, members: 12, at: now - 5 * DAY },
  { type: 'join', guildId: '100000000000000003', name: 'Facção Norte', ownerId: OWNERS[1].id, members: 640, at: now - 9 * DAY },
];

const owner = (id) => {
  const o = OWNERS.find((x) => x.id === id);
  return { id, name: o?.name ?? `Usuário ${id.slice(-4)}`, username: o?.username ?? null, avatar: null, createdAt: now - 900 * DAY };
};
const row = (x) => ({ ...x, owner: owner(x.ownerId), plan: planBrief(planOf(x.id)) });
const find = (id) => GUILDS.find((x) => x.id === id);

export function demoAdminRouter() {
  const r = Router();
  if (!isDemo) return r;

  r.get('/me', (req, res) => res.json({ ok: true, user: demoUser }));

  r.get('/overview', (req, res) => {
    const rows = GUILDS.map(row);
    const perDay = Array.from({ length: 30 }, (_, i) => ({ day: new Date(now - (29 - i) * DAY).toISOString().slice(0, 10), total: Math.round(120 + 90 * Math.sin(i / 3) + i * 6) }));
    const plans = listPlans();
    res.json({
      bot: { id: '700000000000000001', name: config.botName, tag: `${config.botName}#0001`, avatar: null, uptime: 3 * 3600_000 + 25 * 60_000, ping: 42, memory: 118, node: process.version, version: config.version },
      totals: { guilds: rows.length, members: rows.reduce((a, x) => a + x.members, 0), owners: new Set(rows.map((x) => x.ownerId)).size, commands: 48210, commands30: perDay.reduce((a, d) => a + d.total, 0), paid: rows.filter((x) => x.plan.assigned && !x.plan.isDefault).length },
      revenue: payStats(),
      usage: { perDay, top: [['ajuda', 820], ['perfil', 610], ['farm', 540], ['ponto', 402], ['daily', 388], ['rank', 290], ['ticket', 201], ['ban', 88]].map(([command, total]) => ({ command, total })) },
      plans: [
        ...plans.map((p) => ({ ...planOption(p), price: p.price, period: p.period, count: rows.filter((x) => x.plan.id === p.id).length })),
        ...(rows.some((x) => x.plan.none) ? [{ id: '_none', name: 'Sem plano', color: '#8a8a8a', active: true, price: 0, period: 'month', count: rows.filter((x) => x.plan.none).length }] : []),
      ],
      expiring: rows.filter((x) => x.plan.until && x.plan.until - Date.now() < 7 * DAY).sort((a, b) => a.plan.until - b.plan.until),
      top: [...rows].sort((a, b) => b.usage - a.usage).slice(0, 6),
      newest: [...rows].sort((a, b) => b.joinedAt - a.joinedAt).slice(0, 6),
      events: [...listEvents(), ...events].sort((a, b) => b.at - a.at).slice(0, 15),
    });
  });

  r.get('/guilds', (req, res) => res.json({ guilds: GUILDS.map(row).sort((a, b) => b.members - a.members), plans: listPlans().map(planOption) }));

  r.get('/guilds/:id', (req, res) => {
    const x = find(req.params.id);
    if (!x) return res.status(404).json({ error: 'O bot não está mais nesse servidor.' });
    res.json({
      guild: { ...row(x), channels: 42, roles: 31, features: ['COMMUNITY', 'ROLE_ICONS'], locale: 'pt-BR', vanity: null, description: null },
      sub: subOf(x.id),
      history: planHistory(x.id).map((h) => ({ ...h, byUser: h.by ? owner(h.by) : null })),
      usage: { perDay: [], top: [{ command: 'ajuda', total: 120 }, { command: 'perfil', total: 88 }, { command: 'farm', total: 61 }] },
      systems: systemsOn(getGuildConfig(x.id)),
      accessUsers: x.access ? [{ ...owner(OWNERS[2].id), areas: [] }, { ...owner(OWNERS[4].id), areas: ['staff'] }] : [],
      plans: listPlans().map(planOption),
      features: featureList(x.id),
      dashboard: `/dashboard/${x.id}`,
    });
  });

  r.put('/guilds/:id/features', (req, res) => {
    const x = find(req.params.id);
    if (!x) return res.status(404).json({ error: 'Servidor não encontrado.' });
    try {
      setFeature(x.id, String(req.body?.feature ?? ''), req.body?.on === true, demoUser.id);
      res.json({ features: featureList(x.id) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  r.put('/guilds/:id/plan', (req, res) => {
    const x = find(req.params.id);
    if (!x) return res.status(404).json({ error: 'Servidor não encontrado.' });
    try {
      const { planId, days, extend, note } = req.body ?? {};
      res.json({ plan: planBrief(assignPlan(x.id, String(planId ?? ''), { days, extend: !!extend, note, by: demoUser.id })), sub: subOf(x.id) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });
  r.delete('/guilds/:id/plan', (req, res) => res.json({ plan: planBrief(clearPlan(req.params.id, { by: demoUser.id })), sub: null }));

  r.post('/guilds/:id/leave', (req, res) => {
    const x = find(req.params.id);
    if (!x) return res.status(404).json({ error: 'Servidor não encontrado.' });
    if (x.id === DEMO_ID) return res.status(400).json({ error: 'Na demonstração não dá para sair do servidor demo.' });
    if (req.body?.block) addBlock('guild', x.id, { reason: req.body?.reason, name: x.name, by: demoUser.id });
    GUILDS = GUILDS.filter((y) => y.id !== x.id);
    events.unshift({ type: 'leave', guildId: x.id, name: x.name, ownerId: x.ownerId, members: x.members, at: Date.now() });
    res.json({ ok: true });
  });

  r.post('/dm', (req, res) => (String(req.body?.text ?? '').trim().length < 2 ? res.status(400).json({ error: 'Escreva a mensagem.' }) : res.json({ ok: true })));

  r.get('/owners', (req, res) => {
    const blocked = new Set(blockedList().users.map((u) => u.id));
    const map = new Map();
    for (const x of GUILDS.map(row)) {
      const o = map.get(x.ownerId) ?? { ...x.owner, guilds: [], members: 0, usage: 0, since: x.joinedAt, blocked: blocked.has(x.ownerId) };
      o.guilds.push({ id: x.id, name: x.name, icon: null, members: x.members, plan: x.plan, usage: x.usage });
      o.members += x.members;
      o.usage += x.usage;
      o.since = Math.min(o.since, x.joinedAt);
      map.set(x.ownerId, o);
    }
    res.json({ owners: [...map.values()].sort((a, b) => b.guilds.length - a.guilds.length || b.members - a.members) });
  });

  r.get('/plans', (req, res) => {
    res.json({ ...plansPayload(), ...planStats(GUILDS.map((x) => x.id)) });
  });
  r.put('/plans', (req, res) => {
    try {
      savePlans({ plans: req.body?.plans, settings: req.body?.settings });
      res.json({ ...plansPayload(), ...planStats(GUILDS.map((x) => x.id)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  r.get('/blocked', (req, res) => {
    const b = blockedList();
    res.json({ guilds: b.guilds, users: b.users.map((u) => ({ ...u, user: owner(u.id) })) });
  });
  r.post('/blocked', (req, res) => {
    const type = req.body?.type === 'user' ? 'user' : 'guild';
    const id = String(req.body?.id ?? '').replace(/\D/g, '');
    try {
      addBlock(type, id, { reason: req.body?.reason, name: (type === 'guild' ? find(id)?.name : owner(id).username) ?? '', by: demoUser.id });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    let left = 0;
    if (req.body?.leave) {
      const before = GUILDS.length;
      GUILDS = GUILDS.filter((x) => x.id === DEMO_ID || (type === 'guild' ? x.id !== id : x.ownerId !== id));
      left = before - GUILDS.length;
    }
    res.json({ ok: true, left });
  });
  r.delete('/blocked/:type/:id', (req, res) => {
    removeBlock(req.params.type === 'user' ? 'user' : 'guild', req.params.id);
    res.json({ ok: true });
  });

  keyRoutes(r);
  payAdminRoutes(r);
  presenceRoutes(r);
  updateRoutes(r, demoUpdater(), { syncOnRead: true });

  return r;
}

// ── atualizações na demonstração: canais e cargos de mentira, "envio" só marca como enviado ──
const DEMO_CHANNELS = [
  ['novidades', 'Informações', true, true],
  ['avisos', 'Informações', false, true],
  ['regras', 'Informações', false, false],
  ['geral', 'Chat', false, true],
  ['comandos', 'Chat', false, true],
];
const DEMO_ROLES = [
  ['Avisos de novidades', '#d4ff3f'],
  ['Membro', '#efe9dc'],
  ['Staff', '#3b82f6'],
];
function demoUpdater() {
  const chId = (guildId, i) => `${guildId.slice(0, -2)}9${i}`;
  const channels = (guildId) =>
    find(guildId) ? DEMO_CHANNELS.map(([name, parent, announcement, canSend], i) => ({ id: chId(guildId, i), name, parent, announcement, canSend })) : [];
  const roles = (guildId) => (find(guildId) ? DEMO_ROLES.map(([name, color], i) => ({ id: `${guildId.slice(0, -2)}8${i}`, name, color })) : []);
  return {
    guilds: () => GUILDS.map((x) => ({ id: x.id, name: x.name, icon: null, members: x.members })).sort((a, b) => a.name.localeCompare(b.name)),
    channels,
    roles,
    async post(id) {
      const s = updateSettings();
      if (!s.guildId || !s.channelId) throw new UpdateError('Escolha o servidor e o canal em "Onde mandar" antes de enviar.');
      const ch = channels(s.guildId).find((c) => c.id === s.channelId);
      if (!ch) throw new UpdateError('Escolha um canal de texto ou de anúncios em "Onde mandar".');
      buildUpdate(updateById(id), s);
      return markSent(id, { guildId: s.guildId, channelId: ch.id, messageId: String(BigInt(Date.now()) << 22n), at: Date.now(), crossposted: s.crosspost && ch.announcement });
    },
    edit: async (u) => ({ updated: u.sent?.length ?? 0, gone: 0, failed: [] }),
    async removeCopy(id, messageId) {
      if (!updateById(id)?.sent?.some((x) => x.messageId === messageId)) throw new UpdateError('Esse envio não está mais na lista.', 404);
      return dropSent(id, messageId);
    },
  };
}
