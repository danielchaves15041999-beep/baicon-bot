import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Plus, ServerCrash, RefreshCw, KeyRound, Lock, CheckCircle2, ShoppingCart } from 'lucide-react';
import { Page } from '../components/Layout.jsx';
import { Button, Empty, Input, MaskText, Spinner, cx, ease } from '../components/ui.jsx';
import { PlanBadge, fmtDate, formatKey } from '../components/plans.jsx';
import { useApp, useToast } from '../lib/context.jsx';
import { api, loginUrl } from '../lib/api.js';
import { Checkout } from '../components/Checkout.jsx';

export function GuildIcon({ guild, size = 64 }) {
  if (guild.icon) return <img src={guild.icon} alt="" className="rounded-md object-cover" style={{ width: size, height: size }} />;
  const initials = guild.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2);
  return (
    <div className="grid place-items-center rounded-md border border-line-2 bg-surface-2 font-black uppercase" style={{ width: size, height: size, fontSize: size * 0.34, fontStretch: '125%' }}>
      {initials}
    </div>
  );
}

const cardCls = 'group block h-full rounded-lg border border-line bg-surface p-5 transition-all';
const hoverCls = 'hover:-translate-x-1 hover:-translate-y-1 hover:border-paper hover:shadow-hard';

function CardTop({ g, i }) {
  return (
    <>
      <div className="flex items-start justify-between">
        <GuildIcon guild={g} size={56} />
        <span className="flex items-center gap-2 font-mono text-xs text-muted">
          {g.role === 'member' && (
            <span title="O dono do servidor liberou o painel para você" className="rounded-sm border border-line-2 px-1.5 py-0.5 text-[10px] font-bold uppercase">
              compartilhado
            </span>
          )}
          {String(i + 1).padStart(2, '0')}
        </span>
      </div>
      <p className="mt-5 truncate text-lg font-extrabold">{g.name}</p>
    </>
  );
}

/** Servidor sem o bot e sem plano: ativa a chave aqui e só depois aparece o botão de adicionar. */
function NeedsKeyCard({ g, i, onActivated, shop, onBuy }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = code.replace(/-/g, '').length === 16;

  const send = async () => {
    setBusy(true);
    try {
      const res = await api(`/guilds/${g.id}/activate-key`, { method: 'POST', body: { key: code } });
      toast.ok(`Plano ${res.plan.name} ativado em ${g.name}. Agora é só adicionar o bot.`);
      onActivated({ ...g, needsKey: false, invite: res.invite, plan: { ...res.plan, assigned: true, none: false } });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx(cardCls, 'border-dashed')}>
      <CardTop g={g} i={i} />
      <AnimatePresence mode="wait" initial={false}>
        {open ? (
          <motion.form
            key="form"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease }}
            className="mt-4 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !busy) send();
            }}
          >
            <Input autoFocus value={code} onChange={(e) => setCode(formatKey(e.target.value))} placeholder="XXXX-XXXX-XXXX-XXXX" spellCheck={false} autoComplete="off" aria-label={`Chave de plano para ${g.name}`} className="font-mono font-bold tracking-[0.14em]" />
            <div className="flex gap-2">
              <Button type="submit" size="sm" icon={KeyRound} loading={busy} disabled={!ready}>
                Ativar
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
            </div>
          </motion.form>
        ) : (
          <motion.div key="cta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-4">
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <Lock className="size-3.5" /> Precisa de um plano para adicionar o bot
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {shop && (
                <Button size="sm" icon={ShoppingCart} onClick={() => onBuy(g)}>
                  Comprar plano
                </Button>
              )}
              <button onClick={() => setOpen(true)} className={cx('label flex items-center gap-1.5 font-bold hover:underline', shop ? 'text-soft' : 'text-brand')}>
                <KeyRound className="size-3.5" /> {shop ? 'Tenho uma chave' : 'Ativar chave'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Servidor com o bot. Sem plano (ou vindo de "Comprar" na página Planos), os botões ficam no próprio card,
 * iguais aos do servidor sem o bot: "Comprar plano" + "Tenho uma chave" (ou só "Ativar chave" sem loja).
 */
function BotInCard({ g, i, shop, wantPlan, onBuy }) {
  const none = !!g.plan?.none;
  const canBuy = g.canBuy ?? g.role === 'owner';
  const buyHere = shop && canBuy && (none || wantPlan);
  const panel = `/dashboard/${g.id}`;

  if (!none && !buyHere)
    return (
      <Link to={panel} className={cx(cardCls, hoverCls)}>
        <CardTop g={g} i={i} />
        <p className="label mt-4 flex items-center gap-1.5 font-bold text-muted group-hover:text-brand">
          Configurar <ArrowUpRight className="size-3.5" />
        </p>
      </Link>
    );

  const linkCls = 'label flex items-center gap-1.5 font-bold hover:underline';
  return (
    <div className={cx(cardCls, none && 'border-dashed')}>
      <CardTop g={g} i={i} />
      {none && (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-warn">
          <Lock className="size-3.5" /> Sem plano: o bot está travado neste servidor
        </p>
      )}
      <div className={cx('flex flex-wrap items-center gap-x-4 gap-y-2', none ? 'mt-3' : 'mt-4')}>
        {buyHere && (
          <Button size="sm" icon={ShoppingCart} onClick={() => onBuy(g)}>
            Comprar plano
          </Button>
        )}
        {!none ? (
          <Link to={panel} className={cx(linkCls, 'text-muted hover:text-brand')}>
            Configurar <ArrowUpRight className="size-3.5" />
          </Link>
        ) : canBuy ? (
          <Link to={`${panel}/plano`} className={cx(linkCls, shop ? 'text-soft' : 'text-brand')}>
            <KeyRound className="size-3.5" /> {shop ? 'Tenho uma chave' : 'Ativar chave'}
          </Link>
        ) : (
          <>
            <span className="text-xs text-muted">Só o dono do servidor {shop ? 'compra o plano' : 'ativa a chave'}.</span>
            <Link to={`${panel}/plano`} className={cx(linkCls, 'text-soft')}>
              Ver plano <ArrowUpRight className="size-3.5" />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function Servers() {
  const { user, loadingUser } = useApp();
  const [guilds, setGuilds] = useState(null);
  const [requirePlan, setRequirePlan] = useState(false);
  const [shop, setShop] = useState(false);
  const [error, setError] = useState(null);
  const [params, setParams] = useSearchParams();
  // ?comprar=plano (vindo da página Planos) e ?pedido=…&servidor=… (volta do Mercado Pago)
  const buyPlan = params.get('comprar');
  const [buy, setBuy] = useState(null);

  useEffect(() => {
    if (!user) return;
    api('/guilds')
      .then((d) => {
        setGuilds(d.guilds);
        setRequirePlan(!!d.requirePlan);
        setShop(!!d.shop);
        const back = params.get('pedido');
        const g = back && d.guilds.find((x) => x.id === params.get('servidor'));
        if (g) setBuy({ guild: g, orderId: back });
      })
      .catch((e) => setError(e.message));
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loadingUser)
    return (
      <Page className="grid min-h-[60vh] place-items-center">
        <Spinner />
      </Page>
    );

  if (!user)
    return (
      <Page className="mx-auto max-w-4xl px-6 py-24">
        <p className="label mb-5 text-muted">Painel de controle</p>
        <MaskText lines={['Entre para', 'continuar.']} className="display text-6xl sm:text-7xl" lineClassName={(i) => (i === 1 ? 'text-brand' : '')} />
        <p className="mt-6 max-w-md text-soft">Faça login com o Discord para ver os servidores que você gerencia.</p>
        <Button as="a" href={loginUrl(`/servidores${window.location.search}`)} variant="paper" size="lg" className="mt-8">
          Entrar com Discord
        </Button>
      </Page>
    );

  const replace = (next) => setGuilds((list) => list.map((x) => (x.id === next.id ? next : x)));
  const openBuy = (g) => setBuy({ guild: g, planId: buyPlan });
  const closeBuy = () => {
    setBuy(null);
    if (params.get('pedido')) setParams({}, { replace: true });
  };
  // pagou: o servidor ganha o plano e (sem o bot) o botão de adicionar
  const onPaid = (res) => {
    const g = buy?.guild;
    if (!g) return;
    replace({ ...g, needsKey: false, invite: res.invite ?? g.invite, plan: { ...res.order.plan, until: res.order.until, assigned: true, none: false } });
  };
  const wantPlan = buyPlan && guilds?.length ? buyPlan : null;

  return (
    <Page className="mx-auto max-w-6xl px-6 py-14">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label mb-5 text-muted">Servidores que são seus ou que o dono liberou para você</p>
          <MaskText lines={['Escolha um', 'servidor.']} className="display text-5xl sm:text-7xl" />
        </div>
        <Button as="a" href={loginUrl('/servidores')} variant="secondary" size="sm" icon={RefreshCw}>
          Atualizar lista
        </Button>
      </div>

      {requirePlan && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-4">
          <p className="flex items-start gap-2 text-sm text-soft">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-brand" />
            <span>
              Para usar o bot, o servidor precisa de um plano. {shop ? <>No seu servidor, clique em <b className="text-paper">Comprar plano</b> (Pix ou cartão, libera na hora) ou use uma chave. Depois é só adicionar o bot.</> : <>Clique em <b className="text-paper">Ativar chave</b> no seu servidor, cole a chave e depois adicione o bot.</>}
            </span>
          </p>
          <Button as={Link} to="/planos" size="sm" variant="secondary">
            Ver planos
          </Button>
        </div>
      )}

      {wantPlan && (
        <p className="mb-6 flex items-center gap-2 rounded-md border border-brand/50 bg-brand/10 px-4 py-3 text-sm">
          <ShoppingCart className="size-4 shrink-0 text-brand" />
          <span>
            Escolha o servidor que vai receber o plano e clique em <b>Comprar plano</b>.
          </span>
        </p>
      )}

      {error && <Empty icon={ServerCrash} title="Não foi possível carregar">{error}</Empty>}
      {!guilds && !error && (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      )}
      {guilds && !guilds.length && <Empty icon={ServerCrash} title="Nenhum servidor encontrado">Só aparecem os servidores que são seus ou em que o dono liberou o painel para você. Se ele acabou de liberar, clique em “Atualizar lista”.</Empty>}

      {guilds && (
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {guilds.map((g, i) => (
            <motion.div key={g.id} variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }} transition={{ duration: 0.5, ease }}>
              {!g.botIn && g.needsKey ? (
                <NeedsKeyCard g={g} i={i} onActivated={replace} shop={shop} onBuy={openBuy} />
              ) : g.botIn ? (
                <BotInCard g={g} i={i} shop={shop} wantPlan={!!wantPlan} onBuy={openBuy} />
              ) : (
                <a href={g.invite} className={cx(cardCls, hoverCls)}>
                  <CardTop g={g} i={i} />
                  {g.plan?.assigned && (
                    <p className="mt-2 flex items-center gap-2 text-xs text-ok">
                      <CheckCircle2 className="size-3.5" /> <PlanBadge plan={g.plan} /> {g.plan.until ? `até ${fmtDate(g.plan.until)}` : 'sem prazo'}
                    </p>
                  )}
                  <p className="label mt-4 flex items-center gap-1.5 font-bold text-muted group-hover:text-brand">
                    <Plus className="size-3.5" /> Adicionar bot
                  </p>
                </a>
              )}
            </motion.div>
          ))}
        </motion.div>
      )}

      <Checkout guild={buy?.guild} open={!!buy} orderId={buy?.orderId ?? null} planId={buy?.planId ?? null} onClose={closeBuy} onPaid={onPaid} />
    </Page>
  );
}
