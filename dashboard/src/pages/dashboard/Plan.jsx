import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BadgePercent, MessageCircle, KeyRound, AlertTriangle, CheckCircle2, ShoppingCart, Clock } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { api } from '../../lib/api.js';
import { useApp, useToast } from '../../lib/context.jsx';
import { Button, Input, PageHeader, Section, ease } from '../../components/ui.jsx';
import { PlanCard, formatPrice, fmtDate, daysLeft, formatKey } from '../../components/plans.jsx';
import { Checkout, brl } from '../../components/Checkout.jsx';

function RedeemKey({ guildId, canRedeem, onDone, selling }) {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [done, setDone] = useState(null);
  const ready = code.replace(/-/g, '').length === 16;

  const send = async (yes = false) => {
    setBusy(true);
    try {
      const res = await api(`/guilds/${guildId}/plan/redeem`, { method: 'POST', body: { key: code, confirm: yes } });
      if (res.needConfirm) {
        setConfirm(res);
        return;
      }
      setConfirm(null);
      setCode('');
      setDone(res);
      toast.ok(`Plano ${res.plan.name} ${res.extended ? 'renovado' : 'ativado'}.`);
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={selling ? 'Tenho uma chave' : 'Ativar com uma chave'} description="Recebeu uma chave de plano? Cole aqui. O plano entra na hora. No Discord, dá para usar /plano ativar.">
      {canRedeem ? (
        <>
          <form
            className="flex flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) send(false);
            }}
          >
            <Input
              value={code}
              onChange={(e) => {
                setCode(formatKey(e.target.value));
                setConfirm(null);
                setDone(null);
              }}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              spellCheck={false}
              autoComplete="off"
              aria-label="Chave de plano"
              className="font-mono text-lg font-bold tracking-[0.18em] sm:max-w-md"
            />
            <Button type="submit" icon={KeyRound} loading={busy && !confirm} disabled={!ready} variant={selling ? 'secondary' : undefined}>
              Ativar chave
            </Button>
          </form>
          <AnimatePresence>
            {confirm && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }} className="rounded-md border border-warn/60 bg-warn/10 p-4">
                <p className="flex items-center gap-2 font-bold text-warn">
                  <AlertTriangle className="size-4" /> Trocar de plano?
                </p>
                <p className="mt-2 text-sm">
                  Este servidor está no plano <b>{confirm.current.name}</b> {confirm.current.until ? `até ${fmtDate(confirm.current.until)}` : 'sem prazo'}. Essa chave ativa o plano <b>{confirm.next.name}</b> {confirm.next.days ? `por ${confirm.next.days} dias` : 'sem prazo'} e o plano {confirm.current.name} acaba na hora. Os dias que faltam dele não passam para o novo.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" loading={busy} onClick={() => send(true)}>
                    Trocar para {confirm.next.name}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                    Cancelar
                  </Button>
                </div>
              </motion.div>
            )}
            {done && (
              <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 text-sm text-ok">
                <CheckCircle2 className="size-4" />
                Plano {done.plan.name} {done.extended ? 'renovado' : 'ativado'}
                {done.plan.until ? `, vale até ${fmtDate(done.plan.until)}.` : ', sem prazo.'}
              </motion.p>
            )}
          </AnimatePresence>
        </>
      ) : (
        <p className="text-sm text-muted">Só o dono do servidor (ou quem tem acesso a tudo no painel) {selling ? 'compra o plano ou ativa chaves' : 'ativa chaves'}. Fale com o dono.</p>
      )}
    </Section>
  );
}

const daysLabel = (d) => (d == null ? 'sem prazo' : d === 365 ? '1 ano' : d === 180 ? '6 meses' : `${d} dias`);

/** Comprar ou renovar pelo site (Pix / cartão). Só aparece se tiver plano à venda. */
function BuyPlan({ guild, plan, shop, onPaid, onClosed }) {
  const [open, setOpen] = useState(null); // planId escolhido (ou '' para continuar o pedido aberto)
  if (!shop?.ready) return null;
  return (
    <Section title={plan.none ? 'Comprar um plano' : 'Comprar, renovar ou trocar'} description="Pague com Pix ou cartão. O plano é liberado neste servidor assim que o pagamento cai.">
      {shop.openId && (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-brand/50 bg-brand/10 px-4 py-3 text-sm">
          <Clock className="size-4 text-brand" /> Você tem um pagamento aberto.
          <button type="button" onClick={() => setOpen(shop.openPlanId ?? '')} className="font-bold text-brand hover:underline">
            Continuar
          </button>
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shop.plans.map((p) => {
          const mine = plan.assigned && plan.id === p.id;
          return (
            <div key={p.id} className="flex flex-col rounded-md border bg-bg/60 p-4" style={{ borderColor: mine ? p.color : undefined }}>
              <p className="flex items-center gap-2 font-extrabold">
                <span className="size-2.5 rounded-[2px]" style={{ background: p.color }} />
                {p.name}
                {mine && <span className="label text-muted">seu plano</span>}
              </p>
              <ul className="mt-2 flex-1 space-y-0.5 text-sm text-soft">
                {p.options.map((o) => (
                  <li key={o.id} className="flex justify-between gap-2">
                    <span>{daysLabel(o.days)}</span>
                    <span className="font-mono">{brl(o.price)}</span>
                  </li>
                ))}
              </ul>
              <Button size="sm" icon={ShoppingCart} className="mt-3" onClick={() => setOpen(p.id)} disabled={mine && !plan.until}>
                {mine ? (plan.until ? 'Renovar' : 'Já é sem prazo') : plan.assigned ? 'Trocar para este' : 'Comprar plano'}
              </Button>
            </div>
          );
        })}
      </div>
      <Checkout
        guild={guild}
        open={open !== null}
        planId={open || null}
        onClose={() => {
          setOpen(null);
          onClosed();
        }}
        onPaid={onPaid}
      />
    </Section>
  );
}

export default function Plan() {
  const { guild, plan, planInfo, access, reload } = useGuild();
  const { info } = useApp();
  const left = daysLeft(plan.until);
  const others = (planInfo?.plans ?? []).filter((p) => p.id !== plan.id);
  const canRedeem = !access || access.role === 'owner' || !access.areas?.length;
  const [shop, setShop] = useState(null);
  const loadShop = useCallback(() => {
    if (!canRedeem) return;
    api(`/guilds/${guild.id}/plan-shop`)
      .then(setShop)
      .catch(() => setShop(null));
  }, [guild.id, canRedeem]);
  useEffect(loadShop, [loadShop]);
  // tem plano à venda pelo site? (quem não pode comprar vê pelo aviso público)
  const selling = canRedeem ? !!shop?.ready : !!info?.shop;
  const contact = planInfo?.contactUrl ? (
    <Button as="a" href={planInfo.contactUrl} target="_blank" rel="noreferrer" icon={MessageCircle}>
      Falar sobre o plano
    </Button>
  ) : null;

  return (
    <div className="space-y-5">
      <PageHeader icon={BadgePercent} title={plan.none ? 'Sem plano' : `Plano ${plan.name}`} description={plan.none ? `${guild.name} ainda não tem plano. ${selling ? 'Compre um plano ou ative uma chave abaixo' : 'Ative uma chave abaixo'} para liberar o bot.` : `Plano ativo em ${guild.name}.`}>
        {contact}
      </PageHeader>

      {plan.none ? (
        <p className="flex items-start gap-2 rounded-md border border-warn/50 bg-warn/10 px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>Sem plano, o painel só abre esta página e, no Discord, só os comandos informativos funcionam (/plano, /ajuda…). {selling ? 'Compre um plano ou ative uma chave' : 'Ative uma chave de plano'} para liberar o bot. Nada do que já foi configurado é apagado.</span>
        </p>
      ) : (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        {[
          ['Plano', plan.name],
          ['Preço', formatPrice(plan.price, plan.period)],
          ['Expira', plan.until ? fmtDate(plan.until) : 'Nunca'],
        ].map(([k, v], i) => (
          <div key={k} className={i === 1 ? 'p-6 text-ink' : 'bg-surface p-6'} style={i === 1 ? { background: plan.color } : undefined}>
            <p className={`label ${i === 1 ? 'text-ink/60' : 'text-muted'}`}>{k}</p>
            <p className="display mt-3 text-3xl sm:text-4xl">{v}</p>
            {i === 2 && left !== null && <p className="mt-1 text-xs text-muted">{left === 0 ? 'acaba hoje' : `faltam ${left} dia${left === 1 ? '' : 's'}`}</p>}
            {i === 0 && <p className="mt-1 text-xs text-muted">{plan.assigned ? `ativo desde ${fmtDate(plan.since)}` : 'plano padrão de todo servidor'}</p>}
          </div>
        ))}
      </motion.div>
      )}

      {plan.paused && (
        <p className="flex items-start gap-2 rounded-md border border-warn/50 bg-warn/10 px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            O plano <b>{plan.paused.name}</b> deste servidor está pausado pela equipe do bot. Enquanto isso, {plan.none ? 'o servidor fica sem plano' : `vale o plano ${plan.name}`}.
            {plan.paused.until ? ` O prazo dele continua contando (vai até ${fmtDate(plan.paused.until)}).` : ''}
          </span>
        </p>
      )}
      {plan.assigned && plan.active === false && (
        <p className="rounded-md border border-line-2 px-4 py-3 text-sm text-soft">Este plano não é mais oferecido. Ele continua valendo aqui {plan.until ? `até ${fmtDate(plan.until)}` : 'sem prazo'}, mas não dá para renovar.</p>
      )}
      {planInfo?.contactText && <p className="text-sm text-muted">{planInfo.contactText}</p>}

      <BuyPlan guild={guild} plan={plan} shop={canRedeem ? shop : null} onPaid={reload} onClosed={loadShop} />

      <RedeemKey guildId={guild.id} canRedeem={canRedeem} onDone={reload} selling={selling} />

      <div className={plan.none ? '' : 'grid gap-5 lg:grid-cols-[1fr_1fr]'}>
        {!plan.none && (
          <Section title="O que está incluído">
            <PlanCard plan={plan} current />
          </Section>
        )}
        {others.length > 0 && (
          <Section
            title={plan.none ? 'Planos' : 'Outros planos'}
            description={selling ? 'Veja o que cada plano libera. Para ter um deles, compre acima ou use uma chave.' : plan.none ? 'Peça uma chave à equipe do bot para ativar um deles.' : 'Para ter outro plano, peça uma chave à equipe do bot.'}
          >
            <div className={plan.none ? 'grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'grid gap-4'}>
              {others.map((p) => (
                <PlanCard key={p.id} plan={p} compact />
              ))}
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}
