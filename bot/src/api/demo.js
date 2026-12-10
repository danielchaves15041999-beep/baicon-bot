// Modo demonstração: permite abrir a dashboard sem conectar o bot ao Discord.
// Só é ativado com DASHBOARD_DEMO=1 **e** sem DISCORD_TOKEN — nunca em produção.
import { Router } from 'express';
import { config } from '../config.js';
import {
  getGuildConfig, setGuildSection, saveGuildConfig, commandUsage, infractionCounts, recentInfractions,
  listAnnouncements, createAnnouncement, setState, getState, updateMember,
} from '../db/database.js';
import { cityRoutes } from './rpcity.js';
import { handleHello, handleBeat, weekStart } from '../modules/rpcity.js';
import { DEFAULT_GUILD_CONFIG } from '../db/defaults.js';
import { publicCommandList, CATEGORIES } from '../lib/registry.js';
import { ownerFeatures, hasFeature } from '../lib/features.js';
import { guildDrafts } from '../modules/draft.js';
import { AREAS, areaOfPath } from '../lib/dashaccess.js';
import { planOf, publicPlans, areaBlock, GATED, requiresPlan, getPlanHint } from '../lib/plans.js';
import { redeemKey } from '../lib/planKeys.js';
import { shopRoutes, shopFor } from './pay.js';
import { messageRoutes } from './messages.js';
import { sendMessage, deleteCopy, MessageError } from '../modules/messages.js';
import crypto from 'node:crypto';
import { useMpClient, useSpClient, pixCode, paySettings, savePaySettings, shopReady, startPayments, getOrder, handleSyncPayHook } from '../lib/payments.js';
import { SyncPayError, signBody } from '../lib/syncpay.js';

export const isDemo = process.env.DASHBOARD_DEMO === '1' && !config.token;
export const DEMO_ID = '100000000000000001';
const demoPanels = {}; // painéis de ticket "publicados" na demonstração
const demoAccessList = []; // pessoas liberadas no painel (demonstração)
const demoAccess = process.env.DEMO_AREAS !== undefined ? { role: 'member', areas: process.env.DEMO_AREAS.split(',').filter(Boolean) } : { role: 'owner', areas: [] };

export const demoUser = { id: '200000000000000002', username: 'demo', globalName: 'Usuário Demo', avatar: null };
export const demoSession = { id: 'demo', user: demoUser, guilds: [{ id: DEMO_ID, name: 'Servidor Demo', icon: null, owner: true, permissions: '8' }] };

const ch = (id, name, type, parentId = null, position = 0) => ({ id: `3000000000000000${id}`, name, type, parentId, position });
const CHANNELS = [
  ch(10, 'informações', 4, null, 0),
  ch(11, 'boas-vindas', 0, '300000000000000010', 1),
  ch(12, 'regras', 0, '300000000000000010', 2),
  ch(20, 'comunidade', 4, null, 3),
  ch(21, 'chat-geral', 0, '300000000000000020', 4),
  ch(22, 'parcerias', 5, '300000000000000020', 5),
  ch(23, 'tellonym', 0, '300000000000000020', 6),
  ch(24, 'influencers', 0, '300000000000000020', 7),
  ch(30, 'logs', 4, null, 8),
  ch(31, 'logs-moderação', 0, '300000000000000030', 9),
  ch(32, 'logs-staff', 0, '300000000000000030', 10),
  ch(40, 'vip', 4, null, 11),
  ch(41, 'Call Geral', 2, '300000000000000040', 12),
];
const PERMS = { 10: ['Administrator'], 11: ['ManageGuild', 'BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages'], 12: ['BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages'] };
const role = (id, name, color, position, managed = false) => ({ id: `4000000000000000${id}`, name, color, position, managed, assignable: !managed, perms: PERMS[id] ?? [] });
const ROLES = [
  role(10, 'Dono', '#f1c40f', 20),
  role(11, 'Administrador', '#e74c3c', 19),
  role(12, 'Moderador', '#3498db', 18),
  role(13, 'Staff', '#9b59b6', 17),
  role(14, 'VIP', '#e91e63', 15),
  role(15, 'Primeira Dama', '#ff9ff3', 14),
  role(16, 'Registrado', '#2ecc71', 10),
  role(17, 'Não registrado', '#95a5a6', 9),
  role(18, 'Menino', '#5dade2', 8),
  role(19, 'Menina', '#f1948a', 7),
  role(20, '+18', '#af7ac5', 6),
  role(21, '-18', '#76d7c4', 5),
  role(22, 'Nexa', '#8b5cf6', 21, true),
];

// membros fictícios (busca, VIPs e famílias)
const PEOPLE = ['Lys', 'Lys+', 'Poderosa', 'Ana', 'Analys', 'Lyslys', 'Anl', 'Dan', 'Lys++', 'Daniel'].map((name, i) => ({ id: `50000000000000000${i}`, name }));
const person = (raw) => PEOPLE.find((p) => p.id === String(raw ?? '').replace(/\D/g, '')) ?? null;
const info = (id) => ({ id, name: person(id)?.name ?? `Usuário ${String(id).slice(-4)}`, avatar: null });
let demoVips = [{ ...PEOPLE[0], avatar: null, tierId: 'premium', expiresAt: Date.now() + 12 * 86_400_000, since: Date.now() - 18 * 86_400_000, active: true }];
const memberStub = (id) => ({ id, roles: { add: async () => null, remove: async () => null } });
const demoGuild = {
  id: DEMO_ID,
  name: 'Servidor Demo',
  roles: { cache: new Map(), everyone: { id: DEMO_ID } },
  channels: { cache: new Map() },
  members: { cache: new Map(), me: null, fetch: async (id) => (person(id) ? memberStub(id) : null) },
};

export function demoRouter() {
  const r = Router();
  if (!isDemo) return r;

  // lista de servidores: o Demo (com o bot) e um sem o bot, para testar "ativar chave antes de adicionar"
  const NEW_ID = '100000000000000009';
  const listRow = (id, name, botIn) => {
    const plan = planOf(id);
    const needsKey = requiresPlan() && !plan.assigned;
    return { id, name, icon: null, botIn, role: 'owner', canBuy: true, invite: needsKey && !botIn ? null : '#', needsKey, plan: { id: plan.id, name: plan.name, color: plan.color, until: plan.until, assigned: plan.assigned, none: !!plan.none } };
  };
  r.get('/', (req, res) => res.json({ guilds: [listRow(DEMO_ID, 'Servidor Demo', true), listRow(NEW_ID, 'Servidor Novo', false)], requirePlan: requiresPlan(), shop: shopReady() }));

  // compra de plano na demonstração: Mercado Pago de mentira (o botão "Simular pagamento" aprova)
  const fakePays = new Map();
  let seq = 9000;
  const fakePay = (ref, amount) => {
    seq += 1;
    const p = { id: seq, status: 'pending', external_reference: ref, transaction_amount: amount, currency_id: 'BRL' };
    fakePays.set(seq, p);
    return p;
  };
  useMpClient({
    createPix: async (token, body) => {
      const p = fakePay(body.external_reference, body.transaction_amount);
      return { id: p.id, point_of_interaction: { transaction_data: { qr_code: pixCode({ key: '123e4567-e12b-12d1-a456-426655440000', name: 'Baicon Demo', city: 'Sao Paulo', amount: body.transaction_amount, txid: body.external_reference }), ticket_url: null } } };
    },
    createPreference: async (token, body) => {
      const p = fakePay(body.external_reference, body.items[0].unit_price);
      return { id: `pref-${p.id}`, init_point: `${config.dashboardUrl}/planos#pagamento-demo` };
    },
    getPayment: async (token, id) => {
      const p = fakePays.get(Number(id));
      if (!p) throw new Error('não existe');
      return p;
    },
    searchPayments: async (token, ref) => ({ results: [...fakePays.values()].filter((p) => p.external_reference === ref) }),
    me: async () => ({ id: 1, nickname: 'CONTA_DEMO', site_id: 'MLB' }),
  });
  if (!paySettings().mpToken && !process.env.MP_ACCESS_TOKEN)
    savePaySettings({ mpToken: 'TEST-0000000000000000-demo-demo', mpPix: true, mpCard: true, pixKeyType: 'email', pixKey: 'pagamentos@exemplo.com', pixName: 'Baicon Demo', pixCity: 'Sao Paulo' });

  // SyncPay de mentira: guarda as cobranças; "Simular pagamento" manda um aviso assinado de verdade
  const fakeSp = new Map();
  useSpClient({
    auth: async () => ({ access_token: 'demo-token', token_type: 'Bearer', expires_in: 3600 }),
    cashIn: async (token, body) => {
      const identifier = crypto.randomUUID();
      const pix_code = pixCode({ key: '123e4567-e12b-12d1-a456-426655440000', name: 'SyncPay Demo', city: 'Sao Paulo', amount: body.amount, txid: identifier.replace(/-/g, '').slice(0, 25) });
      fakeSp.set(identifier, { reference_id: identifier, status: 'pending', amount: body.amount, currency: 'BRL', description: body.description ?? null, pix_code });
      return { message: 'Cashin request successfully submitted', pix_code, identifier };
    },
    transaction: async (token, id) => {
      const t = fakeSp.get(id);
      if (!t) throw new SyncPayError('A SyncPay não encontrou essa transação.', 404);
      return { data: t };
    },
    balance: async () => ({ balance: String([...fakeSp.values()].filter((t) => t.status === 'completed').reduce((a, t) => a + t.amount, 1234.56).toFixed(2)) }),
  });
  if (!paySettings().spClientId && !process.env.SYNCPAY_CLIENT_ID) savePaySettings({ spClientId: 'demo-client-id-0000', spClientSecret: 'demo-client-secret-0000', spHookSecret: 'demo-webhook-token-0000', spPix: true });
  const demoHookSecret = () => process.env.SYNCPAY_WEBHOOK_SECRET || paySettings().spHookSecret;
  startPayments();
  const demoBuyer = async (req, id) => {
    if (id === DEMO_ID) return { guildName: 'Servidor Demo', botIn: true };
    if (id === NEW_ID) return { guildName: 'Servidor Novo', botIn: false };
    const e = new Error('Servidor não encontrado (modo demonstração).');
    e.status = 404;
    e.expose = true;
    throw e;
  };
  r.get('/:guildId/plan-shop', async (req, res) => {
    await demoBuyer(req, req.params.guildId);
    res.json({ ...shopFor(req.params.guildId), demo: true });
  });
  // simula o pagamento: SyncPay manda o aviso assinado (como a de verdade); Mercado Pago aprova e o painel confere
  r.post('/:guildId/plan-orders/:orderId/simulate', async (req, res) => {
    const o = getOrder(req.params.orderId);
    const t = o?.method === 'sp_pix' ? fakeSp.get(o.spId) : null;
    if (t) {
      t.status = 'completed';
      const payload = { event: 'transaction.updated', event_id: crypto.randomUUID(), occurred_at: new Date().toISOString(), transaction: { reference_id: t.reference_id, status: 'completed', payment_method: 'pix', amount: t.amount, currency: 'BRL', description: t.description, payment: { pix: { code: t.pix_code }, card: null } } };
      const rawBody = JSON.stringify(payload);
      const ts = Math.floor(Date.now() / 1000);
      await handleSyncPayHook({ headers: { 'x-syncpay-event': 'transaction.updated', 'x-syncpay-signature': `t=${ts},v1=${signBody(demoHookSecret(), ts, rawBody)}` }, rawBody, body: payload });
      return res.json({ ok: true });
    }
    const p = [...fakePays.values()].find((x) => x.external_reference === o?.id);
    if (!p) return res.status(400).json({ error: 'Só pedidos do Mercado Pago dão para simular. No Pix direto, use "Já paguei" e confirme em /admin/pagamentos.' });
    p.status = 'approved';
    res.json({ ok: true });
  });
  shopRoutes(r, { buyer: demoBuyer, invite: () => '#' });
  r.post('/:guildId/activate-key', (req, res) => {
    if (req.params.guildId !== NEW_ID) return res.status(400).json({ error: 'O bot já está nesse servidor. Ative a chave na página Plano do painel dele.' });
    try {
      res.json({ ...redeemKey({ code: req.body?.key, guildId: NEW_ID, guildName: 'Servidor Novo', userId: demoUser.id, userName: demoUser.globalName, confirm: req.body?.confirm === true }), invite: '#' });
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });

  r.use('/:guildId', (req, res, next) => (req.params.guildId === DEMO_ID ? next() : res.status(404).json({ error: 'Servidor não encontrado (modo demonstração).' })));
  // o plano do servidor demo também trava as áreas que ele não inclui
  r.use('/:guildId', (req, res, next) => {
    if (planOf(DEMO_ID).none && !(req.method === 'GET' && req.path === '/') && !req.path.startsWith('/plan/'))
      return res.status(403).json({ error: `Este servidor ainda não tem plano. ${getPlanHint()} na página Plano para usar o painel.` });
    const block = areaBlock(DEMO_ID, areaOfPath(req.path));
    return block ? res.status(403).json({ error: block }) : next();
  });

  r.get('/:guildId', (req, res) => {
    res.json({
      guild: { id: DEMO_ID, name: 'Servidor Demo', icon: null, banner: null, memberCount: 1337, premiumTier: 2, features: ['ROLE_ICONS'], ownerId: demoUser.id },
      channels: CHANNELS,
      roles: ROLES,
      config: getGuildConfig(DEMO_ID),
      defaults: DEFAULT_GUILD_CONFIG,
      bot: { nick: null, username: config.botName, avatar: null, defaultAvatar: 'https://cdn.discordapp.com/embed/avatars/0.png', banner: null },
      commands: publicCommandList(DEMO_ID),
      categories: CATEGORIES,
      features: ownerFeatures(DEMO_ID),
      access: demoAccess,
      areas: AREAS,
      plan: planOf(DEMO_ID),
      planInfo: { ...publicPlans(), gated: GATED },
    });
  });

  // ativar plano com chave (mesma regra do bot: dono ou acesso a tudo)
  r.post('/:guildId/plan/redeem', (req, res) => {
    if (demoAccess.role !== 'owner' && demoAccess.areas.length) return res.status(403).json({ error: 'Só o dono do servidor ou quem tem acesso a tudo no painel ativa chaves.' });
    try {
      res.json(redeemKey({ code: req.body?.key, guildId: DEMO_ID, guildName: 'Servidor Demo', userId: demoUser.id, userName: demoUser.globalName, confirm: req.body?.confirm === true }));
    } catch (err) {
      res.status(err.status ?? 400).json({ error: err.message });
    }
  });

  // acesso ao painel (na memória). DEMO_AREAS=staff,comunidade simula alguém liberado só para essas áreas.
  const accessJson =(a) => ({ ...a, user: info(a.userId), addedByUser: { id: demoUser.id, name: demoUser.globalName, avatar: null } });
  r.get('/:guildId/access', (req, res) => res.json({ users: demoAccessList.map(accessJson), owner: { id: demoUser.id, name: demoUser.globalName, avatar: null }, max: 25 }));
  r.post('/:guildId/access', (req, res) => {
    const p = person(req.body?.userId);
    if (!p) return res.status(400).json({ error: 'Essa pessoa não está no servidor.' });
    if (demoAccessList.some((a) => a.userId === p.id)) return res.status(400).json({ error: 'Essa pessoa já tem acesso.' });
    demoAccessList.push({ userId: p.id, areas: (req.body?.areas ?? []).filter((a) => a in AREAS), addedBy: demoUser.id, addedAt: Date.now() });
    res.json({ users: demoAccessList.map(accessJson) });
  });
  r.patch('/:guildId/access/:userId', (req, res) => {
    const a = demoAccessList.find((x) => x.userId === req.params.userId);
    if (!a) return res.status(404).json({ error: 'Essa pessoa não tem acesso.' });
    a.areas = (req.body?.areas ?? []).filter((x) => x in AREAS);
    res.json({ users: demoAccessList.map(accessJson) });
  });
  r.delete('/:guildId/access/:userId', (req, res) => {
    demoAccessList.splice(demoAccessList.findIndex((x) => x.userId === req.params.userId) >>> 0, 1);
    res.json({ users: demoAccessList.map(accessJson) });
  });

  r.put('/:guildId/config/:section', (req, res) => {
    const { section } = req.params;
    if (!(section in DEFAULT_GUILD_CONFIG) || section === 'plan') return res.status(400).json({ error: 'Seção inválida.' });
    if (section === 'draft' && !hasFeature(DEMO_ID, 'draft')) return res.status(403).json({ error: 'O Draft de LoL não está liberado neste servidor.' });
    if (section === 'cidade' && !hasFeature(DEMO_ID, 'cidade')) return res.status(403).json({ error: 'A Cidade RP não está liberada neste servidor.' });
    res.json({ config: setGuildSection(DEMO_ID, section, req.body ?? {}) });
  });

  r.get('/:guildId/draft', (req, res) => {
    if (!hasFeature(DEMO_ID, 'draft')) return res.status(403).json({ error: 'O Draft de LoL não está liberado neste servidor.' });
    const name = (d, id) => d.players[id]?.name ?? id;
    res.json({
      drafts: guildDrafts(DEMO_ID).map((d) => ({
        id: d.id, url: `/draft/${d.id}`, status: d.status, format: d.format, score: d.score, winner: d.winner, host: name(d, d.hostId) ?? d.hostName, hostId: d.hostId,
        teams: { a: d.teams.a.map((id) => name(d, id)), b: d.teams.b.map((id) => name(d, id)) }, games: d.games.length, createdAt: d.createdAt, endedAt: d.endedAt ?? null,
      })),
    });
  });

  r.post('/:guildId/config/:section/reset', (req, res) => {
    const cfg = structuredClone(getGuildConfig(DEMO_ID));
    cfg[req.params.section] = structuredClone(DEFAULT_GUILD_CONFIG[req.params.section]);
    res.json({ config: saveGuildConfig(DEMO_ID, cfg) });
  });

  r.get('/:guildId/stats', (req, res) => {
    const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10), total: 20 + Math.round(30 * Math.abs(Math.sin(i))) }));
    const real = commandUsage(DEMO_ID, 14);
    const u = (id, name, score) => ({ id, name, avatar: null, score });
    res.json({
      members: 1337,
      channels: CHANNELS.length,
      roles: ROLES.length,
      boosts: 7,
      tracked: 412,
      activeVips: 9,
      totalMessages: 58231,
      totalVoiceHours: 1290,
      usage: real.perDay.length ? real : { perDay: days, top: [{ command: 'perfil', total: 120 }, { command: 'daily', total: 98 }, { command: 'register', total: 64 }, { command: 'ban', total: 12 }] },
      infractions: infractionCounts(DEMO_ID).length ? infractionCounts(DEMO_ID) : [{ type: 'advertence', total: 14 }, { type: 'timeout', total: 9 }, { type: 'ban', total: 3 }],
      recent: recentInfractions(DEMO_ID, 8).map((i) => ({ ...i, user: { id: i.user_id, name: i.user_id }, moderator: null })),
      topCoins: [u('1', 'Luna', 98200), u('2', 'Kai', 54100), u('3', 'Mia', 31050)],
      topStaff: [u('4', 'Theo', 1840), u('5', 'Bia', 1325)],
    });
  });

  r.get('/:guildId/protection', (req, res) =>
    res.json({
      status: { filters: getGuildConfig(DEMO_ID).automod.enabled, antiRaid: getGuildConfig(DEMO_ID).protection.antiRaid.enabled, accountAge: false, antiNuke: getGuildConfig(DEMO_ID).protection.antiNuke.enabled, captcha: false, nativeAutomod: false, raid: null, lockdown: null, quarantined: 1 },
      quarantined: [{ userId: '7', user: { id: '7', name: 'conta_suspeita123', avatar: null }, reason: 'Conta criada ontem', since: Date.now() - 3_600_000, roles: [] }],
    }),
  );
  r.get('/:guildId/tellonym/preview', async (req, res) => {
    const { previewCard } = await import('../modules/tellonym.js');
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }).send(await previewCard(String(req.query.theme ?? 'claro'), req.query.anon !== '0'));
  });
  r.get('/:guildId/emojis', (req, res) => res.json({ installed: ['bc_logo', 'bc_coin'], used: 12, limit: 100, custom: [], maxCustom: 50, server: [] }));
  r.get('/:guildId/emoji-icons', async (req, res) => {
    const { searchIcons, iconCount } = await import('../lib/emojiart.js');
    res.json({ icons: searchIcons(String(req.query.q ?? '')), total: iconCount() });
  });
  // loja, metas e stories (demonstração)
  r.get('/:guildId/shop', (req, res) => res.json({ sold: {}, panel: null }));
  r.post('/:guildId/shop/panel', (req, res) => res.json({ ok: true }));
  r.post('/:guildId/staff/verify-panel', (req, res) => res.json({ ok: true }));
  r.post('/:guildId/instagram/stories/clear', (req, res) => res.json({ removed: 12 }));
  // limpeza automática: bots e números fictícios
  const demoClean = () => {
    const rules = getGuildConfig(DEMO_ID).autoclean.rules;
    return {
      bots: [
        { id: '1577453045468368918', name: 'Baicon', avatar: null, self: true },
        { id: '235148962103951360', name: 'Carl-bot', avatar: null },
        { id: '159985870458322944', name: 'MEE6', avatar: null },
        { id: '432610292342587392', name: 'Mudae', avatar: null },
        { id: '282859044593598464', name: 'ProBot', avatar: null },
      ],
      stats: Object.fromEntries(rules.map((x, i) => [x.id, { deleted: 1240 - i * 310, lastAt: Date.now() - (i + 1) * 4 * 60_000, lastAll: Date.now() - 3_600_000 }])),
      perms: {},
      channels: Object.fromEntries(rules.map((x) => [x.id, x.channels])),
      next: Object.fromEntries(rules.filter((x) => x.mode === 'schedule').map((x) => [x.id, Date.now() + 5 * 3_600_000])),
      panels: {},
    };
  };
  // boas-vindas: teste e prévia da imagem (gerada de verdade, com uma foto fictícia)
  r.post('/:guildId/welcome/test', (req, res) => res.json({ ok: true }));
  r.post('/:guildId/welcome/card', async (req, res) => {
    const { renderWelcomeCard } = await import('../lib/welcomecard.js');
    const { cleanWelcomeCard } = await import('../modules/welcome.js');
    const vars = { user: 'Usuário Demo', username: 'demo', displayname: 'Usuário Demo', server: 'Servidor Demo', count: 1234, id: demoUser.id };
    const png = await renderWelcomeCard({ avatar: null, name: 'Usuário Demo', server: 'Servidor Demo', card: cleanWelcomeCard(req.body?.card), vars, accent: getGuildConfig(DEMO_ID).appearance.accentColor });
    res.json({ image: `data:image/png;base64,${png.toString('base64')}` });
  });
  // mensagens e embeds V2: salvar e montar são de verdade; o envio é de mentira (sem Discord)
  const msgGuild = {
    id: DEMO_ID,
    name: 'Servidor Demo',
    memberCount: 1234,
    channels: { cache: new Map(CHANNELS.map((c) => [c.id, c])) },
    roles: { cache: new Map(ROLES.map((x) => [x.id, x])) },
  };
  let fakeMsg = 0n;
  messageRoutes(r, {
    guild: () => msgGuild,
    ops: {
      async send(req, m, channelId) {
        const c = CHANNELS.find((x) => x.id === channelId);
        if (!c || ![0, 5].includes(c.type)) throw new MessageError('Escolha um canal de texto para enviar.');
        fakeMsg += 1n;
        await sendMessage(msgGuild, m, { id: c.id, send: async () => ({ id: String(1500000000000000000n + fakeMsg) }) });
      },
      update: async (req, m) => ({ updated: m.sent.length, gone: 0, failed: [] }),
      removeCopy: (req, m, messageId) => deleteCopy(msgGuild, m, messageId),
    },
  });
  r.get('/:guildId/autoclean', (req, res) => res.json(demoClean()));
  r.post('/:guildId/autoclean/run', (req, res) => res.json({ deleted: 87, channels: 1, more: false, info: demoClean() }));
  r.post('/:guildId/autoclean/notice', (req, res) => res.json({ sent: 1, info: demoClean() }));
  r.get('/:guildId/staff/goals', async (req, res) => {
    const { periodBounds } = await import('../modules/staffpro.js');
    const g = getGuildConfig(DEMO_ID).staff.goals;
    const mk = (i, call, chat, rec, extra = {}) => {
      const areas = {};
      let ws = 0;
      let sc = 0;
      for (const [k, done, target] of [['call', call * 3600, g.callHours * 3600], ['chat', chat, g.messages], ['recmig', rec, g.recmig]]) {
        if (!(target > 0)) continue;
        const pct = Math.round((done / target) * 100);
        areas[k] = { done, target, pct, weight: g.weights[k] };
        ws += g.weights[k];
        sc += g.weights[k] * Math.min(100, pct);
      }
      const overall = ws ? Math.round(sc / ws) : 0;
      return { ...info(PEOPLE[i].id), areas, overall, pass: overall >= g.passPercent, absent: false, exempt: false, ...extra };
    };
    res.json({
      period: { ...periodBounds(g.period), period: g.period },
      rows: [mk(0, 12, 420, 6), mk(1, 9, 310, 4), mk(2, 6.5, 280, 2), mk(3, 3, 120, 1), mk(4, 0, 40, 0, { absent: true })].sort((a, b) => b.overall - a.overall),
    });
  });

  r.get('/:guildId/tickets', (req, res) => {
    const now = Date.now();
    const tk = (num, typeName, owner, extra) => ({ num, typeName, typeId: typeName.toLowerCase(), ownerId: PEOPLE[owner].id, owner: info(PEOPLE[owner].id), ...extra });
    const history = [
      tk(41, 'Suporte', 2, { openedAt: now - 9e6, closedAt: now - 3e6, claimer: info(PEOPLE[3].id), claimedBy: PEOPLE[3].id, rating: 5, messages: 18, reason: 'Resolvido' }),
      tk(40, 'Denúncia', 5, { openedAt: now - 9e7, closedAt: now - 8e7, claimer: info(PEOPLE[4].id), claimedBy: PEOPLE[4].id, rating: 4, messages: 31, reason: '' }),
      tk(39, 'Parceria', 7, { openedAt: now - 3e8, closedAt: now - 2.9e8, claimer: null, claimedBy: null, rating: null, messages: 6, reason: 'Sem resposta' }),
    ];
    res.json({
      open: [tk(42, 'Comprar VIP', 1, { openedAt: now - 1.2e6, channelId: '1', channelName: 'comprar-vip-0042', claimer: info(PEOPLE[3].id), claimedBy: PEOPLE[3].id })],
      history,
      stats: { open: 1, closedWeek: 2, avgRating: 4.5, rated: 2 },
      panels: demoPanels,
    });
  });
  // demo: "publica" o painel só na memória
  r.post('/:guildId/tickets/panel', (req, res) => {
    const panels = getGuildConfig(DEMO_ID).tickets.panels;
    const panel = panels.find((p) => p.id === req.body?.panelId) ?? panels[0];
    if (!panel) return res.status(404).json({ error: 'Esse painel não existe mais.' });
    if (!panel.channelId) return res.status(400).json({ error: 'Escolha o canal deste painel e salve antes.' });
    demoPanels[panel.id] = { channelId: panel.channelId, messageId: 'demo' };
    res.json({ ok: true, panels: demoPanels });
  });

  // FiveM: facção fictícia (em memória)
  const fvNow = Date.now();
  const fv = {
    period: { period: 'weekly', start: fvNow - 3 * 86_400_000, end: fvNow + 4 * 86_400_000 - 3_600_000 },
    stock: { polvora: 1840, capsula: 960, dinheiro: 125_000 },
    chestLog: [
      { at: fvNow - 9e5, itemId: 'polvora', qty: 300, kind: 'farm', by: PEOPLE[1].id, reason: 'Farm aprovado' },
      { at: fvNow - 4e6, itemId: 'capsula', qty: -200, kind: 'ret', by: PEOPLE[0].id, reason: 'Ação do banco' },
      { at: fvNow - 9e6, itemId: 'dinheiro', qty: 40_000, kind: 'dep', by: PEOPLE[2].id, reason: 'Venda de armas' },
      { at: fvNow - 3e7, itemId: 'polvora', qty: -500, kind: 'order', by: PEOPLE[0].id, reason: 'Encomenda #003' },
    ],
    panels: {},
    city: { online: true, players: 87, max: 128, name: 'Cidade Alta RP', list: ['Luna', 'Kai', 'Mia', 'Theo', 'Bia'], at: fvNow - 60_000, connect: 'https://cfx.re/join/abc123' },
    history: [{ start: fvNow - 10 * 86_400_000, end: fvNow - 3 * 86_400_000, period: 'weekly', passed: 6, failed: 2, away: 1, totals: { polvora: 2400, capsula: 1900 }, hours: 61 * 3600, sales: { count: 3, value: 180_000 }, manual: false }],
  };
  const fvRow = (i, farm, ponto, extra = {}) => {
    const goal = getGuildConfig(DEMO_ID).fivem.farm.goal ?? {};
    const rows = Object.entries(goal).filter(([, v]) => v > 0).map(([key, target]) => {
      const done = key === 'total' ? Object.values(farm).reduce((a, b) => a + b, 0) : (farm[key] ?? 0);
      return { key, base: target, target, done, pct: Math.round((done / target) * 100) };
    });
    const total = Object.values(farm).reduce((a, b) => a + b, 0);
    return { ...info(PEOPLE[i].id), member: true, farm, total, ponto, actions: 2, goal: rows, hours: null, pass: rows.every((x) => x.done >= x.target), hasGoal: rows.length > 0, away: false, exempt: false, advs: 0, rpName: `${PEOPLE[i].name} Souza`, passport: String(1000 + i * 37), onDuty: null, ...extra };
  };
  r.get('/:guildId/fivem', (req, res) => {
    const rows = [
      fvRow(1, { polvora: 420, capsula: 310 }, 14 * 3600, { onDuty: { start: Date.now() - 5_400_000, paused: false } }),
      fvRow(2, { polvora: 300, capsula: 300 }, 9 * 3600),
      fvRow(3, { polvora: 180, capsula: 90 }, 4 * 3600, { advs: 1, onDuty: { start: Date.now() - 2e6, paused: true } }),
      fvRow(4, { polvora: 60 }, 3600, { advs: 2 }),
      fvRow(5, {}, 0, { away: true }),
      fvRow(6, {}, 0, { exempt: true, hasGoal: false }),
    ].sort((a, b) => b.total - a.total);
    res.json({
      period: fv.period, rows, stock: fv.stock, chestLog: fv.chestLog.map((x) => ({ ...x, user: info(x.by) })),
      pending: { farm: 2, recruits: 1 }, history: fv.history,
      orders: [
        { num: 4, client: 'Facção Vermelha', items: [{ itemId: 'polvora', qty: 500 }], loose: ['2 coletes'], value: 90_000, status: 'making', at: Date.now() - 4e6 },
        { num: 3, client: 'Mecânica do Zé', items: [{ itemId: 'capsula', qty: 200 }], loose: [], value: 45_000, status: 'delivered', at: Date.now() - 9e7 },
      ],
      sales: { start: fv.period.start, count: 1, value: 45_000 },
      panels: fv.panels, city: fv.city,
    });
  });
  r.post('/:guildId/fivem/panel', (req, res) => {
    const c = getGuildConfig(DEMO_ID).fivem;
    const kind = String(req.body?.kind ?? '');
    const chId = { farm: c.farm.panelChannelId, chest: c.chest.panelChannelId, ponto: c.ponto.panelChannelId, recruit: c.recruit.panelChannelId, city: c.city.channelId }[kind];
    if (kind === 'city' ? !c.city.channelId : !(kind in { farm: 1, chest: 1, ponto: 1, recruit: 1 })) return res.status(400).json({ error: 'Painel inválido.' });
    if (!chId) return res.status(400).json({ error: 'Escolha o canal deste painel e salve antes.' });
    fv.panels[kind] = { channelId: chId, messageId: 'demo' };
    res.json({ ok: true, panels: fv.panels });
  });
  r.post('/:guildId/fivem/stock', (req, res) => {
    const qty = Math.floor(Number(req.body?.qty));
    const itemId = String(req.body?.itemId ?? '');
    if (!Number.isFinite(qty) || qty < 0) return res.status(400).json({ error: 'Quantidade inválida.' });
    fv.chestLog.unshift({ at: Date.now(), itemId, qty: qty - (fv.stock[itemId] ?? 0), kind: 'set', by: demoUser.id, reason: 'Ajuste pelo painel do site' });
    fv.stock[itemId] = qty;
    res.json({ stock: fv.stock, chestLog: fv.chestLog.map((x) => ({ ...x, user: info(x.by) })) });
  });
  r.post('/:guildId/fivem/close', (req, res) => {
    fv.history.unshift({ start: fv.period.start, end: Date.now(), period: 'weekly', passed: 2, failed: 2, away: 1, totals: { polvora: 960, capsula: 700 }, hours: 28 * 3600, sales: { count: 1, value: 45_000 }, manual: true });
    fv.period = { ...fv.period, start: Date.now() };
    res.json({ ok: true, result: { passed: 2, failed: 2, away: 1 }, period: fv.period });
  });
  r.post('/:guildId/fivem/city/test', (req, res) => {
    const a = String(req.body?.address ?? '').trim();
    res.json({ status: a ? { ...fv.city, at: Date.now() } : { online: false, players: 0, max: 0, name: '', list: [], at: Date.now(), error: 'Endereço inválido. Use o código do cfx.re (ex.: abc123) ou IP:porta.' } });
  });

  r.get('/:guildId/members/search', (req, res) => {
    const q = String(req.query.q ?? '').toLowerCase();
    res.json({ members: PEOPLE.filter((p) => p.name.toLowerCase().includes(q) || p.id === q).slice(0, 10).map((p) => ({ ...p, username: p.name.toLowerCase(), avatar: null })) });
  });

  // VIPs fictícios (em memória)
  r.get('/:guildId/vips', (req, res) => res.json({ vips: demoVips }));
  r.post('/:guildId/vips', (req, res) => {
    const p = person(req.body?.userId);
    if (!p) return res.status(400).json({ error: 'Membro não encontrado neste servidor.' });
    const tier = getGuildConfig(DEMO_ID).vip.tiers.find((t) => t.id === req.body?.tierId) ?? getGuildConfig(DEMO_ID).vip.tiers[0];
    const days = Number(req.body?.days) || tier?.days || 30;
    const cur = demoVips.find((v) => v.id === p.id);
    if (cur) Object.assign(cur, { tierId: tier?.id ?? null, expiresAt: Math.max(cur.expiresAt, Date.now()) + days * 86_400_000, active: true });
    else demoVips.unshift({ ...p, avatar: null, tierId: tier?.id ?? null, expiresAt: Date.now() + days * 86_400_000, since: Date.now(), active: true });
    res.json({ ok: true });
  });
  r.patch('/:guildId/vips/:userId', (req, res) => {
    const cur = demoVips.find((v) => v.id === req.params.userId);
    if (!cur) return res.status(400).json({ error: 'Este membro não é VIP ativo.' });
    if (req.body?.tierId) cur.tierId = req.body.tierId;
    cur.expiresAt += (Number(req.body?.addDays) || 0) * 86_400_000;
    res.json({ ok: true });
  });
  r.delete('/:guildId/vips/:userId', (req, res) => {
    demoVips = demoVips.filter((v) => v.id !== req.params.userId);
    res.json({ ok: true });
  });

  // Famílias (usa a lógica real com um servidor de mentira, sem cargos/canais)
  const famJson = (f) => ({ ...f, owner: info(f.ownerId), people: f.members.map(info) });
  const fam = (fn) => async (req, res) => {
    const lib = await import('../lib/family.js');
    try {
      await fn(req, res, lib);
    } catch (err) {
      if (err instanceof lib.FamilyError) return res.status(400).json({ error: err.message.replace(/<@(\d+)>/g, (_, id) => info(id).name).replace(/\*\*/g, '') });
      throw err;
    }
  };
  const need = (lib, req) => lib.getFamily(DEMO_ID, req.params.famId) ?? (() => { throw new lib.FamilyError('Família não encontrada.'); })();
  r.get('/:guildId/families', fam((req, res, lib) => res.json({ families: lib.listFamilies(DEMO_ID).map(famJson) })));
  r.post('/:guildId/families', fam(async (req, res, lib) => {
    if (!person(req.body?.ownerId)) throw new lib.FamilyError('Membro não encontrado neste servidor.');
    res.json({ family: famJson(await lib.createFamily(demoGuild, { ...req.body, ownerId: person(req.body.ownerId).id, createdBy: demoUser.id })) });
  }));
  r.patch('/:guildId/families/:famId', fam(async (req, res, lib) => {
    const { name, emoji, color, max, description, ownerId } = req.body ?? {};
    let f = await lib.editFamily(demoGuild, need(lib, req), { name, emoji, color, max, description });
    if (ownerId && ownerId !== f.ownerId) f = await lib.setOwner(demoGuild, f, ownerId, demoUser.id);
    res.json({ family: famJson(f) });
  }));
  r.delete('/:guildId/families/:famId', fam(async (req, res, lib) => res.json({ ok: await lib.deleteFamily(demoGuild, need(lib, req)) })));
  r.post('/:guildId/families/:famId/members', fam(async (req, res, lib) => {
    if (!person(req.body?.userId)) throw new lib.FamilyError('Membro não encontrado neste servidor.');
    res.json({ family: famJson(await lib.addMember(demoGuild, need(lib, req), person(req.body.userId).id)) });
  }));
  r.delete('/:guildId/families/:famId/members/:userId', fam(async (req, res, lib) => res.json({ family: famJson(await lib.removeMember(demoGuild, need(lib, req), req.params.userId)) })));
  r.post('/:guildId/families/:famId/co/:userId', fam(async (req, res, lib) => {
    const f = need(lib, req);
    res.json({ family: famJson(await lib.setCoOwner(demoGuild, f, req.params.userId, !f.coOwners.includes(req.params.userId))) });
  }));
  r.get('/:guildId/announcements', (req, res) => res.json({ announcements: listAnnouncements(DEMO_ID, 20) }));
  // ── Cidade RP de mentira: o recurso baicon "conectado" com algumas pessoas na cidade ──
  const cityMember = (id) => {
    const p = person(id);
    if (!p) return null;
    const user = { id, username: p.name.toLowerCase(), globalName: p.name, bot: false, createdTimestamp: Date.now() - 400 * 86_400_000, displayAvatarURL: () => null, send: async () => null };
    return { id, guild: cityGuild, user, displayName: p.name, permissions: { has: () => false }, roles: { cache: new Map(), add: async () => null, remove: async () => null }, setNickname: async () => null };
  };
  const cityGuild = {
    id: DEMO_ID,
    name: 'Servidor Demo',
    ownerId: demoUser.id,
    client: null,
    roles: { cache: new Map() },
    channels: { cache: new Map() },
    members: {
      cache: new Map(),
      me: null,
      fetch: async (id) => {
        const m = cityMember(String(id));
        if (!m) throw new Error('Unknown Member');
        return m;
      },
    },
  };
  const RP_NAMES = ['Luna Vasquez', 'Kai Moreira', 'Mia Torres', 'Theo Almeida', 'Bia Santos', 'Leo Ferraz'];
  const demoKicked = new Map(); // src → quando saiu (volta depois de 2 min)
  const cityPlayers = () =>
    RP_NAMES.map((name, i) => ({ src: i + 1, name, ping: 28 + i * 9, ids: [`license:${'a1b2c3d4'.repeat(4)}${String(i).padStart(4, '0')}`, `discord:${PEOPLE[i].id}`, `fivem:${100200 + i}`] })).filter((p) => !(Date.now() - (demoKicked.get(p.src) ?? 0) < 120_000));
  const citySeed = (g) => {
    if (getState(DEMO_ID, 'city:demoSeed')) return;
    setState(DEMO_ID, 'city:demoSeed', Date.now());
    const now = Date.now();
    const answers = (i, nome) => ({ nome, idade: String(18 + i), historia: 'Chegou na cidade fugindo de uma dívida antiga. Trabalha de mecânico durante o dia e quer abrir a própria oficina, sem se meter com o crime.', rdm: '0', vdm: i % 2 ? '1' : '0', meta: '0', power: '0', vida: '0' });
    for (const [i, nome] of [[7, 'Davi Rocha'], [8, 'Clara Nunes']]) {
      const a = answers(i, nome);
      const right = ['rdm', 'vdm', 'meta', 'power', 'vida'].filter((k) => a[k] === '0').length;
      setState(DEMO_ID, `city:wl:${PEOPLE[i].id}`, { status: 'pending', answers: a, score: { right, total: 5, pct: right * 20 }, at: now - i * 600_000, attempts: 1, user: { name: PEOPLE[i].name, username: PEOPLE[i].name.toLowerCase(), avatar: null, createdAt: now - 300 * 86_400_000 } });
    }
    PEOPLE.slice(0, 6).forEach((p, i) =>
      updateMember(DEMO_ID, p.id, (m) => {
        m.city.secs = (40 - i * 6) * 3600 + i * 1700;
        m.city.week = { start: weekStart(now), secs: (12 - i) * 3600 + i * 900 };
        m.city.sessions = 20 - i;
        m.city.firstSeen = now - 30 * 86_400_000;
        m.city.name = RP_NAMES[i];
      }),
    );
    handleHello(g, { version: '1.0.0', name: 'Cidade Demo RP', max: 128, uptime: 3 * 3_600_000, players: [] });
  };
  cityRoutes(r, {
    guild: () => cityGuild,
    userInfo: info,
    beforeRead: async (g) => {
      citySeed(g);
      // o "servidor" manda o batimento e executa o que estava na fila (expulsões somem da lista)
      const out = handleBeat(g, { players: cityPlayers(), max: 128, name: 'Cidade Demo RP', version: '1.0.0', done: [] });
      for (const a of out.actions) if (a.type === 'kick' && a.src) demoKicked.set(a.src, Date.now());
      if (out.actions.length) handleBeat(g, { players: cityPlayers(), max: 128, name: 'Cidade Demo RP', version: '1.0.0', done: out.actions.map((a) => a.id) });
    },
  });

  r.post('/:guildId/announcements', (req, res) => {
    if (!req.body?.confirm || !req.body?.content || !req.body?.roleId) return res.status(400).json({ error: 'Preencha a mensagem, o cargo e confirme o consentimento.' });
    res.json({ id: createAnnouncement({ guildId: DEMO_ID, authorId: demoUser.id, title: req.body.title, content: req.body.content, roleId: req.body.roleId }) });
  });
  r.post('/:guildId/users', (req, res) => res.json({ users: (req.body?.ids ?? []).map((id) => (person(id) ? info(id) : { id, name: null, avatar: null })) }));
  r.use('/:guildId', (req, res) => res.status(400).json({ error: 'Indisponível no modo demonstração — conecte o bot com um token para usar.' }));
  return r;
}
