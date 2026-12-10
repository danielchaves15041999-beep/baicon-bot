// API do painel do dono do bot (/admin): todos os servidores, os donos, os planos e os bloqueios.
// Só quem é dono do bot (OWNER_IDS ou dono da aplicação no Discord) passa daqui.
import { Router } from 'express';
import { PermissionFlagsBits } from 'discord.js';
import { config } from '../config.js';
import { getGuildConfig, totalCommandUsage, usageByGuild, globalUsage, commandUsage } from '../db/database.js';
import { isBotOwner } from '../lib/botowner.js';
import { listAccess } from '../lib/dashaccess.js';
import { featureList, setFeature } from '../lib/features.js';
import { card } from '../lib/ui.js';
import {
  listPlans, planSettings, savePlans, planOf, assignPlan, clearPlan, planHistory, subOf, blockedList, addBlock, removeBlock, listEvents,
  GATED, AREA_LABEL, LIMITS, PERIODS, NONE_ID,
} from '../lib/plans.js';
import { listKeys, keyStats, generateKeys, setRevoked, deleteKey, clearFinished, KEY_LIMITS } from '../lib/planKeys.js';
import { payMethods, payStats } from '../lib/payments.js';
import { payAdminRoutes } from './pay.js';
import { presencePayload, savePresence, setTempPresence, clearTempPresence } from '../lib/presence.js';
import { updateRoutes } from './updates.js';
import { discordUpdater } from '../modules/updates.js';

/** Status do bot (o mesmo no painel de verdade e na demonstração). */
export function presenceRoutes(r) {
  r.get('/presence', (req, res) => res.json(presencePayload()));
  r.put('/presence', (req, res) => {
    savePresence(req.body ?? {});
    res.json(presencePayload());
  });
  r.post('/presence/temp', (req, res) => {
    try {
      setTempPresence(req.body ?? {});
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    res.json(presencePayload());
  });
  r.delete('/presence/temp', (req, res) => {
    clearTempPresence();
    res.json(presencePayload());
  });
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

// seções da configuração que têm liga/desliga (resumo do servidor)
export const SYSTEM_LABELS = {
  welcome: 'Boas-vindas', leave: 'Saída', register: 'Registro', staff: 'Staff', economy: 'Economia', vip: 'VIP', firstLady: 'Primeira dama',
  family: 'Família', tickets: 'Tickets', instagram: 'Instagram', social: 'Social', partnership: 'Parcerias', protection: 'Proteção', automod: 'Filtros de chat',
  fivem: 'FiveM', logs: 'Logs', moderation: 'Moderação', tellonym: 'Tellonym',
};
export const systemsOn = (cfg) =>
  Object.entries(SYSTEM_LABELS)
    .filter(([k]) => typeof cfg?.[k]?.enabled === 'boolean')
    .map(([k, label]) => ({ key: k, label, on: cfg[k].enabled }));

export const planBrief = (p) => ({ id: p.id, name: p.name, color: p.color, until: p.until, since: p.since, assigned: p.assigned, isDefault: p.isDefault, none: !!p.none, active: p.active !== false, paused: p.paused ?? null });
/** Plano para listas e seletores do painel do dono. */
export const planOption = (p) => ({ id: p.id, name: p.name, color: p.color, active: p.active !== false });

/** Por plano: servidores usando agora (counts), servidores que têm o plano mesmo pausado (holders) e chaves que ainda servem (keys). */
export function planStats(guildIds) {
  const counts = {};
  const holders = {};
  const now = Date.now();
  for (const id of guildIds) {
    const cur = planOf(id).id;
    counts[cur] = (counts[cur] ?? 0) + 1;
    const sub = subOf(id);
    if (sub && (!sub.until || sub.until > now)) holders[sub.planId] = (holders[sub.planId] ?? 0) + 1;
  }
  const keys = {};
  for (const k of listKeys()) if (k.status === 'available' || k.status === 'inactive') keys[k.planId] = (keys[k.planId] ?? 0) + 1;
  return { counts, holders, keys };
}
export const plansPayload = () => ({
  plans: listPlans(),
  settings: planSettings(),
  gated: GATED.map((id) => ({ id, label: AREA_LABEL[id] })),
  limits: Object.entries(LIMITS).map(([id, l]) => ({ id, ...l })),
  periods: PERIODS,
  // formas de pagamento prontas (o editor de plano mostra o que falta configurar)
  pay: (({ sp_pix, mp_pix, mp_card, pix }) => ({ syncpay: sp_pix, mercadopago: mp_pix || mp_card, pix }))(payMethods()),
});

/** Rotas das chaves de plano (iguais no bot de verdade e no modo demonstração). */
export function keyRoutes(r) {
  const payload = () => {
    const keys = listKeys();
    const def = planSettings().defaultPlan;
    return { keys, stats: keyStats(keys), plans: listPlans().map((p) => ({ ...planOption(p), isDefault: p.id === def })), limits: KEY_LIMITS };
  };
  const wrap = (fn) => (req, res) => {
    try {
      fn(req, res);
    } catch (err) {
      throw new HttpError(err.status ?? 400, err.message);
    }
  };
  r.get('/keys', (req, res) => res.json(payload()));
  r.post(
    '/keys',
    wrap((req, res) => {
      const b = req.body ?? {};
      const created = generateKeys({ planId: String(b.planId ?? ''), days: b.days, count: b.count, uses: b.uses, validDays: b.validDays, note: b.note, by: req.session?.user?.id ?? null });
      res.json({ created, ...payload() });
    }),
  );
  r.post('/keys/clear', (req, res) => res.json({ removed: clearFinished(), ...payload() }));
  r.post(
    '/keys/:code/revoke',
    wrap((req, res) => {
      setRevoked(req.params.code, req.body?.revoked !== false);
      res.json(payload());
    }),
  );
  r.delete(
    '/keys/:code',
    wrap((req, res) => {
      deleteKey(req.params.code);
      res.json(payload());
    }),
  );
}

export function adminRouter(client) {
  const r = Router();

  r.use((req, res, next) => (isBotOwner(req.session.user.id) ? next() : next(new HttpError(403, 'Só o dono do bot abre este painel.'))));

  const userInfo = (id) => {
    const u = client.users.cache.get(id);
    return { id, name: u ? (u.globalName ?? u.username) : `Usuário ${String(id).slice(-4)}`, username: u?.username ?? null, avatar: u?.displayAvatarURL({ size: 64 }) ?? null, createdAt: u?.createdTimestamp ?? null };
  };
  const fetchUsers = async (ids) => {
    const missing = [...new Set(ids)].filter((id) => id && !client.users.cache.has(id)).slice(0, 100);
    if (missing.length) await Promise.all(missing.map((id) => client.users.fetch(id).catch(() => null)));
  };
  const guildOr404 = (id) => client.guilds.cache.get(id) ?? (() => { throw new HttpError(404, 'O bot não está mais nesse servidor.'); })();

  const guildRow = (g, usage) => ({
    id: g.id,
    name: g.name,
    icon: g.iconURL({ size: 128 }),
    members: g.memberCount ?? 0,
    ownerId: g.ownerId,
    owner: userInfo(g.ownerId),
    joinedAt: g.joinedTimestamp ?? null,
    createdAt: g.createdTimestamp,
    boosts: g.premiumSubscriptionCount ?? 0,
    tier: g.premiumTier,
    usage: usage.get(g.id) ?? 0,
    plan: planBrief(planOf(g.id)),
    admin: g.members.me?.permissions.has(PermissionFlagsBits.Administrator) ?? false,
    access: listAccess(g.id).length,
  });

  r.get('/me', (req, res) => res.json({ ok: true, user: req.session.user }));

  r.get('/overview', async (req, res) => {
    const guilds = [...client.guilds.cache.values()];
    await fetchUsers(guilds.map((g) => g.ownerId));
    const usage = usageByGuild(30);
    const rows = guilds.map((g) => guildRow(g, usage));
    const plans = listPlans();
    const now = Date.now();
    const mem = process.memoryUsage();
    res.json({
      bot: {
        id: client.user?.id,
        name: client.user?.username ?? config.botName,
        tag: client.user?.tag ?? null,
        avatar: client.user?.displayAvatarURL({ size: 128 }) ?? null,
        uptime: client.uptime ?? 0,
        ping: client.ws.ping,
        memory: Math.round(mem.rss / 1048576),
        node: process.version,
        version: config.version,
      },
      totals: {
        guilds: rows.length,
        members: rows.reduce((a, g) => a + g.members, 0),
        owners: new Set(rows.map((g) => g.ownerId)).size,
        commands: totalCommandUsage(),
        commands30: [...usage.values()].reduce((a, n) => a + n, 0),
        paid: rows.filter((g) => g.plan.assigned && !g.plan.isDefault).length,
      },
      revenue: payStats(),
      usage: globalUsage(30),
      plans: [
        ...plans.map((p) => ({ ...planOption(p), price: p.price, period: p.period, count: rows.filter((g) => g.plan.id === p.id).length })),
        ...(rows.some((g) => g.plan.none) ? [{ id: NONE_ID, name: 'Sem plano', color: '#8a8a8a', active: true, price: 0, period: 'month', count: rows.filter((g) => g.plan.none).length }] : []),
      ],
      expiring: rows.filter((g) => g.plan.until && g.plan.until - now < 7 * 86_400_000).sort((a, b) => a.plan.until - b.plan.until).slice(0, 10),
      top: [...rows].sort((a, b) => b.usage - a.usage).slice(0, 6),
      newest: [...rows].sort((a, b) => (b.joinedAt ?? 0) - (a.joinedAt ?? 0)).slice(0, 6),
      events: listEvents().slice(0, 15),
    });
  });

  r.get('/guilds', async (req, res) => {
    const guilds = [...client.guilds.cache.values()];
    await fetchUsers(guilds.map((g) => g.ownerId));
    const usage = usageByGuild(30);
    res.json({ guilds: guilds.map((g) => guildRow(g, usage)).sort((a, b) => b.members - a.members), plans: listPlans().map(planOption) });
  });

  r.get('/guilds/:id', async (req, res) => {
    const g = guildOr404(req.params.id);
    const hist = planHistory(g.id);
    await fetchUsers([g.ownerId, ...hist.map((h) => h.by), ...listAccess(g.id).map((a) => a.userId)]);
    const cfg = getGuildConfig(g.id);
    res.json({
      guild: {
        ...guildRow(g, usageByGuild(30)),
        channels: g.channels.cache.size,
        roles: g.roles.cache.size,
        features: g.features,
        locale: g.preferredLocale,
        vanity: g.vanityURLCode ?? null,
        description: g.description ?? null,
      },
      sub: subOf(g.id),
      history: hist.map((h) => ({ ...h, byUser: h.by ? userInfo(h.by) : null })),
      usage: commandUsage(g.id, 30),
      systems: systemsOn(cfg),
      accessUsers: listAccess(g.id).map((a) => ({ ...userInfo(a.userId), areas: a.areas })),
      plans: listPlans().map(planOption),
      features: featureList(g.id),
      dashboard: `${config.dashboardUrl}/dashboard/${g.id}`,
    });
  });

  // ── recursos extras (Draft LoL…): só o dono do bot liga, servidor por servidor ──
  r.put('/guilds/:id/features', (req, res) => {
    const g = guildOr404(req.params.id);
    try {
      setFeature(g.id, String(req.body?.feature ?? ''), req.body?.on === true, req.session.user.id);
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    res.json({ features: featureList(g.id) });
  });

  // ── plano do servidor ──
  r.put('/guilds/:id/plan', (req, res) => {
    const g = guildOr404(req.params.id);
    const { planId, days, extend, note } = req.body ?? {};
    try {
      res.json({ plan: planBrief(assignPlan(g.id, String(planId ?? ''), { days, extend: !!extend, note, by: req.session.user.id })), sub: subOf(g.id) });
    } catch (err) {
      throw new HttpError(400, err.message);
    }
  });
  r.delete('/guilds/:id/plan', (req, res) => {
    const g = guildOr404(req.params.id);
    res.json({ plan: planBrief(clearPlan(g.id, { by: req.session.user.id })), sub: null });
  });

  // ── sair do servidor (e bloquear, se pedir) ──
  r.post('/guilds/:id/leave', async (req, res) => {
    const g = guildOr404(req.params.id);
    if (req.body?.block) addBlock('guild', g.id, { reason: req.body?.reason, name: g.name, by: req.session.user.id });
    await g.leave();
    res.json({ ok: true });
  });

  // ── mensagem no privado do dono de um servidor ──
  r.post('/dm', async (req, res) => {
    const userId = String(req.body?.userId ?? '').replace(/\D/g, '');
    const body = String(req.body?.text ?? '').trim().slice(0, 1800);
    if (body.length < 2) throw new HttpError(400, 'Escreva a mensagem.');
    // só para donos de servidores que usam o bot (o painel não manda mensagem para qualquer pessoa)
    if (!client.guilds.cache.some((g) => g.ownerId === userId)) throw new HttpError(400, 'Essa pessoa não é dona de nenhum servidor com o bot.');
    const user = await client.users.fetch(userId).catch(() => null);
    const ok = user ? await user.send(card({ title: `📬 Mensagem de ${client.user?.username ?? config.botName}`, body })).then(() => true).catch(() => false) : false;
    if (!ok) throw new HttpError(400, 'Não consegui mandar: a pessoa fecha a DM para bots ou não divide servidor com o bot.');
    res.json({ ok: true });
  });

  // ── donos de servidores ──
  r.get('/owners', async (req, res) => {
    const guilds = [...client.guilds.cache.values()];
    await fetchUsers(guilds.map((g) => g.ownerId));
    const usage = usageByGuild(30);
    const blocked = new Set(blockedList().users.map((u) => u.id));
    const map = new Map();
    for (const g of guilds) {
      const row = guildRow(g, usage);
      const o = map.get(g.ownerId) ?? { ...userInfo(g.ownerId), guilds: [], members: 0, usage: 0, since: null, blocked: blocked.has(g.ownerId) };
      o.guilds.push({ id: row.id, name: row.name, icon: row.icon, members: row.members, plan: row.plan, usage: row.usage });
      o.members += row.members;
      o.usage += row.usage;
      o.since = Math.min(o.since ?? Infinity, row.joinedAt ?? Infinity);
      map.set(g.ownerId, o);
    }
    res.json({ owners: [...map.values()].map((o) => ({ ...o, since: Number.isFinite(o.since) ? o.since : null })).sort((a, b) => b.guilds.length - a.guilds.length || b.members - a.members) });
  });

  // ── planos ──
  r.get('/plans', (req, res) => {
    res.json({ ...plansPayload(), ...planStats([...client.guilds.cache.keys()]) });
  });
  r.put('/plans', (req, res) => {
    try {
      savePlans({ plans: req.body?.plans, settings: req.body?.settings });
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    res.json({ ...plansPayload(), ...planStats([...client.guilds.cache.keys()]) });
  });

  // ── chaves de plano ──
  keyRoutes(r);

  // ── pagamentos (Mercado Pago / Pix direto) ──
  payAdminRoutes(r);

  // ── status do bot ──
  presenceRoutes(r);

  // ── atualizações (novidades postadas no canal escolhido) ──
  updateRoutes(r, discordUpdater(client));

  // ── bloqueios ──
  r.get('/blocked', async (req, res) => {
    const b = blockedList();
    await fetchUsers(b.users.map((u) => u.id));
    res.json({ guilds: b.guilds, users: b.users.map((u) => ({ ...u, user: userInfo(u.id) })) });
  });
  r.post('/blocked', async (req, res) => {
    const type = req.body?.type === 'user' ? 'user' : 'guild';
    const id = String(req.body?.id ?? '').replace(/\D/g, '');
    const g = type === 'guild' ? client.guilds.cache.get(id) : null;
    const u = type === 'user' ? await client.users.fetch(id).catch(() => null) : null;
    try {
      addBlock(type, id, { reason: req.body?.reason, name: g?.name ?? u?.username ?? req.body?.name ?? '', by: req.session.user.id });
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    // bloqueou: sai na hora dos servidores atingidos (se pediu)
    let left = 0;
    if (req.body?.leave) {
      const hit = [...client.guilds.cache.values()].filter((x) => (type === 'guild' ? x.id === id : x.ownerId === id));
      for (const x of hit) if (await x.leave().then(() => true).catch(() => false)) left += 1;
    }
    res.json({ ok: true, left });
  });
  r.delete('/blocked/:type/:id', (req, res) => {
    removeBlock(req.params.type === 'user' ? 'user' : 'guild', req.params.id);
    res.json({ ok: true });
  });

  return r;
}
