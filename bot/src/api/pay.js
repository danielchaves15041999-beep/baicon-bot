// Rotas da venda de planos: loja do servidor (site), painel do dono do bot e aviso do Mercado Pago.
import express, { Router } from 'express';
import { listPlans, planOf, publicPlan, savePlans, SALE_METHODS } from '../lib/plans.js';
import {
  PayError, buyInfo, createOrder, getOrder, listOrders, publicOrder, refreshOrder, markSent, cancelOrder, refuseOrder, confirmPaid,
  paySettingsView, savePaySettings, testMercadoPago, payStats, payMethods, handleMercadoPagoHook, METHOD_LABEL, pixCode, normalizePixKey, paySettings,
  testSyncPay, syncPayTestCharge, handleSyncPayHook,
} from '../lib/payments.js';
import QRCode from 'qrcode';

/** O que o servidor pode comprar agora. */
export function shopFor(guildId) {
  const cur = planOf(guildId);
  const plans = listPlans()
    .map((p) => ({ p, buy: buyInfo(p) }))
    .filter((x) => x.buy)
    .map(({ p, buy }) => ({ ...publicPlan(p), ...buy }));
  const open = listOrders().find((o) => o.guildId === guildId && (o.status === 'review' || (o.status === 'pending' && o.expiresAt > Date.now())));
  return {
    ready: plans.length > 0,
    plans,
    labels: METHOD_LABEL,
    current: { id: cur.id, name: cur.name, color: cur.color, until: cur.until, assigned: cur.assigned, none: !!cur.none },
    openId: open?.id ?? null,
    openPlanId: open?.planId ?? null,
    // SyncPay com "dados do comprador": o site pede nome, CPF/CNPJ, e-mail e telefone
    buyerData: !!paySettings().spBuyerData,
  };
}

/**
 * Loja do servidor (vale com o bot no servidor ou antes de adicionar).
 * buyer(req, guildId) → { guildName, botIn } ou lança erro; invite(guildId) → link para adicionar o bot.
 */
export function shopRoutes(r, { buyer, invite }) {
  const own = (o, guildId) => {
    if (!o || o.guildId !== guildId) throw new PayError('Pedido não encontrado.', 404);
    return o;
  };
  const reply = async (o, b, guildId) => ({ order: await publicOrder(o), invite: o.status === 'paid' && !b.botIn ? invite(guildId) : null });

  r.get('/:guildId/plan-shop', async (req, res) => {
    await buyer(req, req.params.guildId);
    res.json(shopFor(req.params.guildId));
  });
  r.post('/:guildId/plan-orders', async (req, res) => {
    const id = req.params.guildId;
    const b = await buyer(req, id);
    const u = req.session.user;
    const out = await createOrder({
      guildId: id, guildName: b.guildName, user: { id: u.id, username: u.username, globalName: u.globalName },
      planId: String(req.body?.planId ?? ''), optionId: String(req.body?.optionId ?? ''), method: String(req.body?.method ?? ''), email: req.body?.email, confirm: req.body?.confirm === true,
      buyer: req.body?.buyer && typeof req.body.buyer === 'object' ? req.body.buyer : null,
      lang: req.get('x-lang'), // avisos no privado saem no idioma do site de quem comprou
    });
    res.json(out);
  });
  r.get('/:guildId/plan-orders/:orderId', async (req, res) => {
    const id = req.params.guildId;
    const b = await buyer(req, id);
    own(getOrder(req.params.orderId), id);
    res.json(await reply(await refreshOrder(req.params.orderId), b, id));
  });
  r.post('/:guildId/plan-orders/:orderId/sent', async (req, res) => {
    const id = req.params.guildId;
    const b = await buyer(req, id);
    const o = own(getOrder(req.params.orderId), id);
    // SyncPay: "Já paguei" pede uma conferência na SyncPay (Pix direto: avisa o dono para conferir)
    if (o.method === 'sp_pix') return res.json(await reply(await refreshOrder(o.id, { force: 'buyer' }), b, id));
    res.json(await reply(markSent(req.params.orderId), b, id));
  });
  r.post('/:guildId/plan-orders/:orderId/cancel', async (req, res) => {
    const id = req.params.guildId;
    const b = await buyer(req, id);
    own(getOrder(req.params.orderId), id);
    res.json(await reply(cancelOrder(req.params.orderId, req.session.user.id), b, id));
  });
}

/** Painel do dono do bot: /admin/payments… (igual no bot de verdade e na demonstração). */
export function payAdminRoutes(r) {
  const orderRow = (o) => ({
    id: o.id, status: o.status, method: o.method, methodLabel: METHOD_LABEL[o.method], price: o.price, days: o.days,
    planId: o.planId, planName: o.planName, guildId: o.guildId, guildName: o.guildName, userId: o.userId, userName: o.userName,
    createdAt: o.createdAt, expiresAt: o.expiresAt, paidAt: o.paidAt ?? null, sentAt: o.sentAt ?? null, paidBy: o.paidBy ?? null,
    replace: !!o.replace, error: o.error ?? null, mpId: o.mpId ?? null,
    spId: o.spId ?? null, spChecks: o.method === 'sp_pix' ? (o.spChecks ?? 0) : null, refund: o.refund ?? null,
  });
  const payload = () => ({
    settings: paySettingsView(),
    stats: payStats(),
    orders: listOrders().slice(0, 300).map(orderRow),
    plans: listPlans().map((p) => ({ id: p.id, name: p.name, color: p.color, active: p.active, sale: p.sale })),
  });
  r.get('/payments', (req, res) => res.json(payload()));
  r.put('/payments/settings', (req, res) => {
    savePaySettings(req.body ?? {});
    res.json(payload());
  });
  r.post('/payments/test', async (req, res) => res.json(await testMercadoPago()));
  r.post('/payments/syncpay/test', async (req, res) => res.json(await testSyncPay()));
  r.post('/payments/syncpay/test-charge', async (req, res) => res.json(await syncPayTestCharge()));
  // IP de saída deste servidor (a SyncPay só aceita IPs autorizados no painel dela)
  r.post('/payments/server-ip', async (req, res) => {
    const ip = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(8000) })
      .then((x) => x.json())
      .then((d) => (typeof d?.ip === 'string' && /^[0-9a-f.:]{3,45}$/i.test(d.ip) ? d.ip : null))
      .catch(() => null);
    if (!ip) throw new PayError('Não consegui descobrir o IP agora. Tente de novo.', 502);
    res.json({ ip });
  });
  // liga uma forma de pagamento em todos os planos que estão à venda
  r.post('/payments/enable-method', (req, res) => {
    const m = String(req.body?.method ?? '');
    if (!SALE_METHODS.includes(m)) throw new PayError('Forma de pagamento desconhecida.');
    let changed = 0;
    const plans = listPlans().map((p) => {
      if (!p.sale?.on || p.sale.methods.includes(m)) return p;
      changed += 1;
      return { ...p, sale: { ...p.sale, methods: [...p.sale.methods, m] } };
    });
    if (changed) savePlans({ plans });
    res.json({ ...payload(), changed });
  });
  // Pix de teste (R$ 1,00) para conferir a chave no app do banco antes de vender
  r.post('/payments/pix-preview', async (req, res) => {
    const s = paySettings();
    const key = normalizePixKey(s.pixKeyType, s.pixKey);
    if (!key || !s.pixName || !s.pixCity) throw new PayError('Salve a chave, o nome e a cidade primeiro.');
    const code = pixCode({ key, name: s.pixName, city: s.pixCity, amount: 1, txid: 'TESTE' });
    res.json({ code, image: await QRCode.toDataURL(code, { margin: 1, width: 280 }) });
  });
  r.post('/payments/:id/check', async (req, res) => {
    if (!getOrder(req.params.id)) throw new PayError('Pedido não encontrado.', 404);
    await refreshOrder(req.params.id, { force: true });
    res.json(payload());
  });
  r.post('/payments/:id/confirm', (req, res) => {
    const o = getOrder(req.params.id);
    if (!o) throw new PayError('Pedido não encontrado.', 404);
    if (!['pending', 'review', 'expired', 'canceled', 'refused'].includes(o.status)) throw new PayError('Esse pedido já foi resolvido.');
    const done = confirmPaid(o.id, { by: req.session?.user?.id ?? 'admin' });
    if (done.status === 'error') throw new PayError(done.error);
    res.json(payload());
  });
  r.post('/payments/:id/refuse', (req, res) => {
    refuseOrder(req.params.id, req.session?.user?.id ?? null);
    res.json(payload());
  });
  r.post('/payments/:id/cancel', (req, res) => {
    cancelOrder(req.params.id, req.session?.user?.id ?? null);
    res.json(payload());
  });
}

/** /api/pay: aviso do Mercado Pago (sem login nem cabeçalho do painel). */
export function payHookRouter() {
  const r = Router();
  r.post('/mercadopago', async (req, res) => {
    // responde 200 sempre: o Mercado Pago repete o aviso se não receber resposta
    await handleMercadoPagoHook({ query: req.query, body: req.body }).catch(() => null);
    res.json({ ok: true });
  });
  // SyncPay: a assinatura é do corpo cru, então guarda os bytes exatos (express.json guarda em req.rawBody)
  r.post('/syncpay', express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
    const buf = req.rawBody ?? (Buffer.isBuffer(req.body) ? req.body : null);
    const rawBody = buf ? buf.toString('utf8') : '';
    let body = req.body;
    if (Buffer.isBuffer(body)) {
      try {
        body = JSON.parse(rawBody || '{}');
      } catch {
        body = {};
      }
    }
    const out = await handleSyncPayHook({ headers: req.headers, rawBody, body: body ?? {}, query: req.query }).catch(() => ({}));
    if (out.reject) return res.status(401).json({ ok: false });
    res.json({ ok: true });
  });
  r.get('/status', (req, res) => res.json({ methods: payMethods() }));
  return r;
}
