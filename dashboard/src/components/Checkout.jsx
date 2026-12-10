// Janela de compra de plano: escolhe plano, tempo e forma de pagamento → Pix (QR Code) ou cartão → plano liberado.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, Copy, QrCode, CreditCard, Landmark, Check, AlertTriangle, ExternalLink, Plus, ArrowLeft, Clock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from '../lib/context.jsx';
import { Button, Input, Spinner, cx, ease } from './ui.jsx';
import { fmtDate } from './plans.jsx';

export const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const daysLabel = (d) => (d == null ? 'Sem prazo' : d === 365 ? '1 ano' : d === 180 ? '6 meses' : `${d} dias`);
const METHOD = {
  sp_pix: { icon: QrCode, title: 'Pix', hint: 'Libera na hora' },
  mp_pix: { icon: QrCode, title: 'Pix', hint: 'Libera na hora' },
  mp_card: { icon: CreditCard, title: 'Cartão', hint: 'Página do Mercado Pago' },
  pix: { icon: Landmark, title: 'Pix direto', hint: 'A equipe confere' },
};

function Radio({ on, onClick, children, className, color }) {
  return (
    <button type="button" onClick={onClick} className={cx('rounded-md border p-3 text-left transition-colors', on ? 'border-brand bg-brand/10' : 'border-line-2 hover:border-paper', className)} style={on && color ? { borderColor: color, background: `${color}1a` } : undefined}>
      {children}
    </button>
  );
}

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, until - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  return (
    <span className="font-mono tabular-nums">
      {m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`}
    </span>
  );
}

/** Escolha do plano, do tempo e da forma de pagamento. */
function Choose({ shop, pick, setPick, onSubmit, busy, confirmSwitch }) {
  const plan = shop.plans.find((p) => p.id === pick.planId) ?? shop.plans[0];
  const opt = plan.options.find((o) => o.id === pick.optionId) ?? plan.options[0];
  const method = plan.methods.includes(pick.method) ? pick.method : plan.methods[0];
  const cur = shop.current;
  const same = cur.assigned && cur.id === plan.id;
  const mpMethod = method === 'mp_pix' || method === 'mp_card';
  const buyerForm = method === 'sp_pix' && shop.buyerData; // SyncPay pedindo os dados de quem compra
  const needsMail = mpMethod || buyerForm;
  const b = pick.buyer ?? {};
  const setBuyer = (k, v) => setPick({ ...pick, buyer: { ...b, [k]: v } });
  const digits = (s) => String(s ?? '').replace(/\D/g, '');
  const mailOk = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(pick.email.trim());
  const buyerOk = !buyerForm || (String(b.name ?? '').trim().length >= 3 && [11, 14].includes(digits(b.document).length) && digits(b.phone).length >= 10 && digits(b.phone).length <= 13);
  const ready = (!needsMail || mailOk) && buyerOk;
  const bothPix = plan.methods.includes('sp_pix') && plan.methods.includes('mp_pix');
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) onSubmit({ planId: plan.id, optionId: opt.id, method, ...(buyerForm ? { buyer: { name: b.name, document: b.document, phone: b.phone } } : {}) });
      }}
    >
      {shop.plans.length > 1 && (
        <div>
          <p className="label mb-2 text-muted">Plano</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {shop.plans.map((p) => (
              <Radio key={p.id} on={p.id === plan.id} color={p.color} onClick={() => setPick({ ...pick, planId: p.id, optionId: null })}>
                <span className="flex items-center gap-2 font-extrabold">
                  <span className="size-2.5 rounded-[2px]" style={{ background: p.color }} />
                  {p.name}
                </span>
                <span className="mt-0.5 block text-xs text-muted">a partir de {brl(p.from)}</span>
              </Radio>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="label mb-2 text-muted">Por quanto tempo</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {plan.options.map((o) => (
            <Radio key={o.id} on={o.id === opt.id} onClick={() => setPick({ ...pick, planId: plan.id, optionId: o.id })}>
              <span className="block text-sm font-bold">{daysLabel(o.days)}</span>
              <span className="display mt-1 block text-xl">{brl(o.price)}</span>
            </Radio>
          ))}
        </div>
        {same && cur.until && <p className="mt-2 text-xs text-ok">Você já tem o {plan.name}: os dias são somados ao prazo atual (até {fmtDate(cur.until)}).</p>}
      </div>

      <div>
        <p className="label mb-2 text-muted">Pagar com</p>
        <div className={cx('grid gap-2', plan.methods.length === 3 ? 'sm:grid-cols-3' : plan.methods.length > 1 ? 'sm:grid-cols-2' : '')}>
          {plan.methods.map((m) => {
            const M = METHOD[m];
            if (!M) return null;
            return (
              <Radio key={m} on={m === method} onClick={() => setPick({ ...pick, planId: plan.id, method: m })}>
                <span className="flex items-center gap-2 text-sm font-bold">
                  <M.icon className="size-4" /> {bothPix && m === 'mp_pix' ? 'Pix Mercado Pago' : M.title}
                </span>
                <span className="mt-0.5 block text-xs text-muted">{M.hint}</span>
              </Radio>
            );
          })}
        </div>
      </div>

      {buyerForm && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="label mb-2 block text-muted">Nome completo</span>
            <Input value={b.name ?? ''} onChange={(e) => setBuyer('name', e.target.value)} placeholder="Seu nome" autoComplete="name" maxLength={80} required />
          </label>
          <label className="block">
            <span className="label mb-2 block text-muted">CPF ou CNPJ</span>
            <Input value={b.document ?? ''} onChange={(e) => setBuyer('document', e.target.value.replace(/[^\d.\-/]/g, '').slice(0, 18))} placeholder="000.000.000-00" inputMode="numeric" autoComplete="off" required />
          </label>
          <label className="block">
            <span className="label mb-2 block text-muted">Telefone com DDD</span>
            <Input value={b.phone ?? ''} onChange={(e) => setBuyer('phone', e.target.value.replace(/[^\d()+\-\s]/g, '').slice(0, 20))} placeholder="(11) 91234-5678" inputMode="tel" autoComplete="tel" required />
          </label>
        </div>
      )}
      {needsMail && (
        <label className="block">
          <span className="label mb-2 block text-muted">Seu e-mail</span>
          <Input type="email" value={pick.email} onChange={(e) => setPick({ ...pick, email: e.target.value })} placeholder="voce@email.com" autoComplete="email" required />
          <span className="mt-1.5 block text-xs text-muted">
            {buyerForm ? 'A SyncPay pede esses dados para gerar o Pix. O bot não guarda nada disso.' : 'O Mercado Pago pede para mandar o comprovante. Não usamos para mais nada.'}
          </span>
        </label>
      )}

      {confirmSwitch && (
        <p className="flex items-start gap-2 rounded-md border border-warn/60 bg-warn/10 p-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Este servidor está no plano <b>{confirmSwitch.current.name}</b> {confirmSwitch.current.until ? `até ${fmtDate(confirmSwitch.current.until)}` : 'sem prazo'}. Comprando o <b>{plan.name}</b>, o {confirmSwitch.current.name} acaba quando o pagamento cair e os dias que faltam dele não passam para o novo.
          </span>
        </p>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm">
          Total <b className="display ml-1 text-2xl">{brl(opt.price)}</b>
        </p>
        <Button type="submit" loading={busy} disabled={!ready}>
          {confirmSwitch ? `Trocar e pagar` : method === 'mp_card' ? 'Ir para o pagamento' : 'Gerar Pix'}
        </Button>
      </div>
    </form>
  );
}

/** "Já paguei" da SyncPay: aparece depois de 1 minuto (antes disso o aviso costuma chegar sozinho). */
function LateCheck({ since, busy, onCheck }) {
  const [show, setShow] = useState(Date.now() - since > 60_000);
  useEffect(() => {
    if (show) return undefined;
    const t = setTimeout(() => setShow(true), Math.max(0, 60_000 - (Date.now() - since)));
    return () => clearTimeout(t);
  }, [show, since]);
  if (!show) return null;
  return (
    <Button size="sm" variant="secondary" icon={Check} loading={busy} onClick={onCheck}>
      Já paguei
    </Button>
  );
}

/** Pedido aberto: QR Code / link e o status ao vivo. */
function Pay({ order, demo, onSent, onCancel, onSimulate, busy }) {
  const toast = useToast();
  const pix = order.method !== 'mp_card';
  const copy = () =>
    navigator.clipboard?.writeText(order.qr).then(
      () => toast.ok('Pix copiado. Cole no app do banco.'),
      () => toast.error('O navegador não deixou copiar. Selecione o código e copie.'),
    );
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-4 py-3">
        <p className="text-sm">
          <span className="flex items-center gap-2 font-bold">
            <span className="size-2.5 rounded-[2px]" style={{ background: order.plan.color }} />
            Plano {order.plan.name} · {daysLabel(order.days)}
          </span>
          <span className="text-xs text-muted">{order.methodLabel}</span>
        </p>
        <p className="display text-2xl">{brl(order.price)}</p>
      </div>

      {pix && order.qrImage && (
        <div className="grid gap-4 sm:grid-cols-[200px_1fr] sm:items-center">
          <img src={order.qrImage} alt="QR Code do Pix" className="mx-auto size-48 rounded-md bg-white p-2 sm:size-[200px]" />
          <div className="space-y-3">
            <p className="text-sm text-soft">Abra o app do banco, escolha Pix → QR Code ou Pix copia e cola.</p>
            <div className="rounded-md border border-line-2 bg-bg p-2">
              <p className="line-clamp-3 break-all font-mono text-[11px] text-muted">{order.qr}</p>
            </div>
            <Button size="sm" icon={Copy} onClick={copy}>
              Copiar Pix
            </Button>
          </div>
        </div>
      )}
      {!pix && order.link && (
        <div className="space-y-2 rounded-md border border-line-2 p-4">
          <p className="text-sm text-soft">O pagamento com cartão é feito na página segura do Mercado Pago. Depois de pagar, volte aqui: a tela muda sozinha.</p>
          <Button as="a" href={order.link} target="_blank" rel="noreferrer" icon={ExternalLink}>
            Pagar no Mercado Pago
          </Button>
        </div>
      )}

      {order.status === 'pending' && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="relative inline-flex size-2.5">
            <motion.span className="absolute inset-0 rounded-full bg-brand" animate={{ scale: [1, 2.2], opacity: [0.6, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />
            <span className="relative size-2.5 rounded-full bg-brand" />
          </span>
          {order.method === 'pix' ? 'Depois de pagar, clique em “Já paguei”.' : 'Esperando o pagamento. A tela muda sozinha quando cair.'}
          <span className="ml-auto flex items-center gap-1 text-xs text-muted">
            <Clock className="size-3.5" /> expira em <Countdown until={order.expiresAt} />
          </span>
        </p>
      )}
      {order.status === 'review' && (
        <p className="rounded-md border border-line-2 px-4 py-3 text-sm text-soft">
          <b className="text-paper">Aviso recebido.</b> A equipe do bot confere o Pix e libera o plano. Você recebe uma mensagem no privado do Discord quando for liberado (pode fechar esta janela).
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <button type="button" onClick={onCancel} disabled={!!busy} className="label text-muted hover:text-bad">
          Cancelar pedido
        </button>
        <div className="flex flex-wrap gap-2">
          {demo && order.method !== 'pix' && order.status === 'pending' && (
            <Button size="sm" variant="secondary" loading={busy === 'sim'} onClick={onSimulate}>
              Simular pagamento (demonstração)
            </Button>
          )}
          {order.method === 'pix' && order.status === 'pending' && (
            <Button icon={Check} loading={busy === 'sent'} onClick={onSent}>
              Já paguei
            </Button>
          )}
          {/* SyncPay: libera sozinho; se demorar, a pessoa pede uma conferência */}
          {order.method === 'sp_pix' && order.status === 'pending' && order.checkable && (
            <LateCheck since={order.createdAt} busy={busy === 'sent'} onCheck={onSent} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Janela de compra. guild = { id, name }. Ao pagar chama onPaid({ order, invite }).
 * orderId abre direto um pedido (volta do Mercado Pago). planId já deixa o plano escolhido.
 */
export function Checkout({ guild, open, onClose, onPaid, orderId = null, planId = null }) {
  const toast = useToast();
  const [shop, setShop] = useState(null);
  const [err, setErr] = useState(null);
  const [pick, setPick] = useState({ planId, optionId: null, method: null, email: '' });
  const [order, setOrder] = useState(null);
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(null);
  const [confirmSwitch, setConfirmSwitch] = useState(null);
  const paidOnce = useRef(false);
  const base = `/guilds/${guild?.id}`;

  const apply = useCallback(
    (res) => {
      setOrder(res.order);
      setInvite(res.invite ?? null);
      if (res.order?.status === 'paid' && !paidOnce.current) {
        paidOnce.current = true;
        onPaid?.(res);
      }
    },
    [onPaid],
  );

  // abre: carrega a loja e o pedido aberto (se tiver)
  useEffect(() => {
    if (!open || !guild) return;
    let alive = true;
    paidOnce.current = false;
    setShop(null);
    setErr(null);
    setOrder(null);
    setInvite(null);
    setConfirmSwitch(null);
    setPick((p) => ({ ...p, planId: planId ?? p.planId }));
    api(`${base}/plan-shop`)
      .then(async (s) => {
        if (!alive) return;
        setShop(s);
        // continua o pagamento aberto (se for do plano escolhido)
        const resume = orderId ?? (s.openId && (!planId || s.openPlanId === planId) ? s.openId : null);
        if (resume) {
          const r = await api(`${base}/plan-orders/${resume}`).catch(() => null);
          if (alive && r && (orderId || ['pending', 'review'].includes(r.order.status))) apply(r);
        }
      })
      .catch((e) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [open, guild?.id, orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  // trocou de plano na escolha: o aviso de troca vale de novo só se o servidor pedir
  useEffect(() => setConfirmSwitch(null), [pick.planId]);

  // confere o pedido sozinho enquanto espera
  useEffect(() => {
    if (!open || !order || !['pending', 'review'].includes(order.status)) return undefined;
    const t = setInterval(() => api(`${base}/plan-orders/${order.id}`).then(apply).catch(() => null), order.status === 'review' ? 10_000 : 4_000);
    return () => clearInterval(t);
  }, [open, order?.id, order?.status, base, apply]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);

  const run = async (what, fn) => {
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };
  const create = (sel) =>
    run('create', async () => {
      const res = await api(`${base}/plan-orders`, { method: 'POST', body: { ...sel, email: pick.email.trim(), confirm: !!confirmSwitch } }); // sel traz buyer (SyncPay com dados)
      if (res.needConfirm) return setConfirmSwitch(res);
      setConfirmSwitch(null);
      apply(res);
    });
  const sent = () =>
    run('sent', async () => {
      const res = await api(`${base}/plan-orders/${order.id}/sent`, { method: 'POST' });
      apply(res);
      if (order.method === 'sp_pix' && res.order?.status === 'pending') toast.ok('Ainda não apareceu na SyncPay. Pode levar uns instantes: quando cair, a tela muda sozinha.');
    });
  const cancel = () =>
    run('cancel', async () => {
      await api(`${base}/plan-orders/${order.id}/cancel`, { method: 'POST' });
      setOrder(null);
      toast.ok('Pedido cancelado.');
    });
  const simulate = () =>
    run('sim', async () => {
      await api(`${base}/plan-orders/${order.id}/simulate`, { method: 'POST' });
      apply(await api(`${base}/plan-orders/${order.id}`));
    });

  const status = order?.status;
  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/75 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div role="dialog" aria-modal="true" aria-label="Comprar plano" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.3, ease }} className="w-full max-w-xl rounded-lg border border-line-2 bg-surface shadow-hard">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div className="min-w-0">
                <p className="label text-muted">{guild?.name}</p>
                <h2 className="display mt-1 text-2xl">{status === 'paid' ? 'Plano liberado' : order ? 'Pagamento' : 'Comprar plano'}</h2>
              </div>
              <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-paper">
                <X className="size-5" />
              </button>
            </div>

            <div className="p-5">
              {err && <p className="text-sm text-bad">{err}</p>}
              {!err && !shop && (
                <div className="grid place-items-center py-14">
                  <Spinner />
                </div>
              )}
              {shop && !order && !shop.ready && <p className="text-sm text-muted">Nenhum plano está à venda pelo site agora. Fale com a equipe do bot ou use uma chave de plano.</p>}
              {shop && !order && shop.ready && <Choose shop={shop} pick={pick} setPick={setPick} onSubmit={create} busy={busy === 'create'} confirmSwitch={confirmSwitch} />}

              {order && ['pending', 'review'].includes(status) && <Pay order={order} demo={shop?.demo} onSent={sent} onCancel={cancel} onSimulate={simulate} busy={busy} />}

              {status === 'paid' && (
                <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35, ease }} className="space-y-4 text-center">
                  <span className="mx-auto grid size-14 place-items-center rounded-md bg-brand text-ink">
                    <Check className="size-8" strokeWidth={3} />
                  </span>
                  <p className="text-lg">
                    Plano <b>{order.plan.name}</b> ativo em <b>{guild?.name}</b>
                    <br />
                    <span className="text-sm text-muted">{order.until ? `até ${fmtDate(order.until)}` : 'sem prazo'}</span>
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {invite ? (
                      <Button as="a" href={invite} icon={Plus}>
                        Adicionar bot
                      </Button>
                    ) : (
                      <Button onClick={onClose}>Pronto</Button>
                    )}
                  </div>
                </motion.div>
              )}

              {order && ['expired', 'canceled', 'refused', 'error'].includes(status) && (
                <div className="space-y-4">
                  <p className={cx('flex items-start gap-2 text-sm', status === 'expired' || status === 'canceled' ? 'text-soft' : 'text-bad')}>
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    {status === 'expired' ? 'O tempo para pagar acabou. Se você já pagou, fale com a equipe do bot com o comprovante.' : status === 'canceled' ? 'Este pedido foi cancelado.' : status === 'refused' ? 'A equipe não encontrou esse Pix. Se você pagou, fale com a equipe e mande o comprovante.' : order.error}
                  </p>
                  <p className="font-mono text-xs text-muted">Pedido {order.id}</p>
                  <Button variant="secondary" icon={ArrowLeft} onClick={() => setOrder(null)}>
                    Fazer outro pedido
                  </Button>
                </div>
              )}
            </div>
            {order && ['pending', 'review'].includes(status) && <p className="border-t border-line px-5 py-3 font-mono text-[11px] text-muted">Pedido {order.id}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
