import { Suspense, useMemo, useState } from 'react';
import { NavLink, Link, Navigate, useLocation, useOutlet, useParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard, Palette, Command, BadgePercent, Shield, ScrollText, ListFilter, Siren, Radiation, ScanFace, Bot, DoorOpen,
  MessageCircle, Handshake, Megaphone, ClipboardList, Users, UsersRound, Coins, Gem, Crown, ArrowLeft, PanelLeft, ServerCrash, Smile, LifeBuoy, Camera,
  KeyRound, Lock, Paintbrush, Gamepad2, Archive, Clock, IdCard, Crosshair, Server, BadgeCheck, Eraser, LayoutTemplate, Swords,
  Building2, ShieldCheck, ClipboardCheck, RadioTower, Contact, Terminal,
} from 'lucide-react';
import { GuildProvider, useGuildData } from './GuildContext.jsx';
import { useApp } from '../../lib/context.jsx';
import { loginUrl } from '../../lib/api.js';
import { Button, Empty, Spinner, cx, ease, spring } from '../../components/ui.jsx';
import { GuildIcon } from '../Servers.jsx';
import { inPlan, PlanBadge, AREA_NAMES } from '../../components/plans.jsx';

// cada grupo é uma "área" que o dono libera para quem ele adicionar (Acesso ao painel)
export const NAV = [
  {
    group: 'Geral',
    area: 'geral',
    items: [
      { to: '', label: 'Visão geral', icon: LayoutDashboard, free: true },
      { to: 'acesso', label: 'Acesso ao painel', icon: KeyRound, ownerOnly: true },
      { to: 'aparencia', label: 'Aparência', icon: Palette },
      { to: 'emojis', label: 'Emojis', icon: Smile },
      { to: 'cores', label: 'Cores', icon: Paintbrush },
      { to: 'comandos', label: 'Comandos', icon: Command },
      { to: 'plano', label: 'Plano', icon: BadgePercent, free: true },
    ],
  },
  {
    group: 'Moderação',
    area: 'moderacao',
    items: [
      { to: 'moderacao', label: 'Moderação', icon: Shield },
      { to: 'limpeza', label: 'Limpeza automática', icon: Eraser },
      { to: 'logs', label: 'Logs', icon: ScrollText },
    ],
  },
  {
    group: 'Proteção',
    area: 'protecao',
    items: [
      { to: 'protecao', label: 'Filtros de chat', icon: ListFilter },
      { to: 'anti-raid', label: 'Anti-raid', icon: Siren },
      { to: 'anti-nuke', label: 'Anti-nuke', icon: Radiation },
      { to: 'verificacao', label: 'Captcha', icon: ScanFace },
      { to: 'automod-nativo', label: 'AutoMod nativo', icon: Bot },
    ],
  },
  {
    group: 'Comunidade',
    area: 'comunidade',
    items: [
      { to: 'boas-vindas', label: 'Boas-vindas', icon: DoorOpen },
      { to: 'mensagens', label: 'Mensagens e embeds', icon: LayoutTemplate },
      { to: 'social', label: 'Social', icon: MessageCircle },
      { to: 'instagram', label: 'Instagram e influencer', icon: Camera },
      { to: 'familia', label: 'Família', icon: UsersRound },
      { to: 'tickets', label: 'Tickets', icon: LifeBuoy },
      { to: 'parcerias', label: 'Parcerias', icon: Handshake },
      { to: 'anuncios', label: 'Anúncios por DM', icon: Megaphone },
      // recurso extra: só aparece se o dono do bot liberou para este servidor
      { to: 'draft-lol', label: 'Draft LoL', icon: Swords, feature: 'draft' },
    ],
  },
  {
    group: 'Staff',
    area: 'staff',
    items: [
      { to: 'registro', label: 'Registro', icon: ClipboardList },
      { to: 'staff', label: 'Staff e movimentação', icon: Users },
      { to: 'verificacao-foto', label: 'Verificação por foto', icon: BadgeCheck },
    ],
  },
  {
    group: 'Recompensas',
    area: 'recompensas',
    items: [
      { to: 'economia', label: 'Economia', icon: Coins },
      { to: 'vip', label: 'VIP', icon: Gem },
      { to: 'primeira-dama', label: 'Primeira Dama', icon: Crown },
    ],
  },
  {
    group: 'FiveM',
    area: 'fivem',
    items: [
      { to: 'fivem', label: 'Facção e metas', icon: Gamepad2 },
      { to: 'fivem-bau', label: 'Baú', icon: Archive },
      { to: 'fivem-ponto', label: 'Bate-ponto', icon: Clock },
      { to: 'fivem-alistamento', label: 'Alistamento e ADV', icon: IdCard },
      { to: 'fivem-acoes', label: 'Ações e encomendas', icon: Crosshair },
      { to: 'fivem-cidade', label: 'Status da cidade', icon: Server },
    ],
  },
  {
    // recurso extra: o grupo inteiro só aparece se o dono do bot liberou a Cidade RP para este servidor
    group: 'Cidade RP',
    area: 'fivem',
    items: [
      { to: 'cidade', label: 'Conexão', icon: Building2, feature: 'cidade' },
      { to: 'cidade-entrada', label: 'Quem pode entrar', icon: ShieldCheck, feature: 'cidade' },
      { to: 'cidade-whitelist', label: 'Whitelist', icon: ClipboardCheck, feature: 'cidade' },
      { to: 'cidade-status', label: 'Status e avisos', icon: RadioTower, feature: 'cidade' },
      { to: 'cidade-jogadores', label: 'Jogadores e banimentos', icon: Contact, feature: 'cidade' },
      { to: 'cidade-logs', label: 'Logs do servidor', icon: Terminal, feature: 'cidade' },
    ],
  },
];

/** A pessoa pode abrir este item do menu? (dono: tudo · liberado: as áreas que o dono escolheu) */
export function canOpen(access, item, area) {
  if (!item) return true;
  if (item.ownerOnly) return access?.role === 'owner';
  if (item.free || !access || access.role === 'owner') return true;
  return !access.areas?.length || access.areas.includes(area);
}
/** Item do menu e área a partir do pedaço do endereço (ex.: 'tickets'). */
export const navItemOf = (segment) => {
  for (const g of NAV) for (const item of g.items) if (item.to === segment) return { item, area: g.area };
  return { item: null, area: null };
};

/** Página de uma área que o plano do servidor não inclui. */
function PlanLocked({ guildId, plan, area, contact }) {
  const { info } = useApp();
  return (
    <div className="mx-auto max-w-lg py-16">
      <Empty icon={Lock} title={plan?.none ? 'Este servidor ainda não tem plano' : `Fora do plano ${plan?.name ?? ''}`}>
        <p>
          {plan?.none
            ? `${info?.shop ? 'Compre um plano ou ative uma chave' : 'Ative uma chave de plano'} para liberar ${AREA_NAMES[area] ?? 'esta parte'}. Nada foi apagado: o que já estava configurado volta a funcionar com o plano.`
            : `${AREA_NAMES[area] ?? 'Esta parte'} não está no plano deste servidor. Nada foi apagado: o que já estava configurado volta a funcionar quando o plano incluir essa área.`}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button as={Link} to={`/dashboard/${guildId}/plano`} size="sm">
            {plan?.none ? (info?.shop ? 'Comprar ou ativar chave' : 'Ativar chave') : 'Ver planos'}
          </Button>
          {contact?.contactUrl && (
            <Button as="a" href={contact.contactUrl} target="_blank" rel="noreferrer" variant="secondary" size="sm">
              Falar sobre o plano
            </Button>
          )}
        </div>
      </Empty>
    </div>
  );
}

function FrozenOutlet() {
  const outlet = useOutlet();
  const [frozen] = useState(outlet);
  return frozen;
}

function Sidebar({ guild, access, plan, features, onNavigate }) {
  const { info } = useApp();
  let n = 0;
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((item) => canOpen(access, item, g.area) && (!item.feature || features?.[item.feature])) })).filter((g) => g.items.length);
  return (
    <div className="flex h-full flex-col">
      <Link to="/servidores" className="label mb-5 flex items-center gap-1.5 font-bold text-muted hover:text-paper">
        <ArrowLeft className="size-3.5" /> Trocar servidor
      </Link>
      <div className="mb-6 flex items-center gap-3 border-b border-line pb-5">
        <GuildIcon guild={{ name: guild.name, icon: guild.icon }} size={42} />
        <div className="min-w-0">
          <p className="truncate font-extrabold">{guild.name}</p>
          <p className="font-mono text-xs text-muted">
            {guild.memberCount.toLocaleString('pt-BR')} membros · <span className={access?.role === 'owner' ? 'text-brand' : 'text-soft'}>{access?.role === 'owner' ? 'dono' : 'acesso liberado'}</span>
          </p>
          <PlanBadge plan={plan} className="mt-1.5" />
        </div>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto pb-6 pr-1">
        {groups.map((g) => (
          <div key={g.group}>
            <p className="label mb-2 px-3 text-line-2">{g.group}</p>
            <div className="space-y-px">
              {g.items.map((item) => {
                n += 1;
                const num = String(n).padStart(2, '0');
                // fora do plano do servidor (sem plano: tudo menos a página Plano)
                const locked = item.to !== 'plano' && (plan?.none || (!item.free && !inPlan(plan, g.area)));
                return (
                  <NavLink key={item.to} to={item.to} end={item.to === ''} onClick={onNavigate} className="relative block">
                    {({ isActive }) => (
                      <div className={cx('relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-bold transition-colors', isActive ? 'text-ink' : 'text-muted hover:text-paper')}>
                        {isActive && <motion.span layoutId="side-active" transition={spring} className="absolute inset-0 rounded-md bg-brand" />}
                        <span className={cx('relative font-mono text-[10px]', isActive ? 'text-ink/60' : 'text-line-2')}>{num}</span>
                        <item.icon className="relative size-4" strokeWidth={2.2} />
                        <span className="relative">{item.to === 'plano' ? (plan?.none ? (info?.shop ? 'Comprar plano' : 'Ativar plano') : `Plano ${plan?.name ?? ''}`) : item.label}</span>
                        {locked && <Lock className={cx('relative ml-auto size-3.5', isActive ? 'text-ink/60' : 'text-line-2')} aria-label="Fora do plano" />}
                      </div>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}

export default function DashboardLayout() {
  const { guildId } = useParams();
  const location = useLocation();
  const { user, loadingUser } = useApp();
  const { data, setData, error, reload } = useGuildData(guildId);
  const [drawer, setDrawer] = useState(false);

  const ctx = useMemo(() => {
    if (!data) return null;
    return {
      ...data,
      setConfig: (config) => setData((d) => ({ ...d, config })),
      setBot: (bot) => setData((d) => ({ ...d, bot })),
      reload,
    };
  }, [data, setData, reload]);

  if (!loadingUser && !user)
    return (
      <div className="mx-auto max-w-4xl px-6 py-24">
        <h1 className="display text-5xl">Faça login para acessar o painel</h1>
        <Button as="a" href={loginUrl(location.pathname)} variant="paper" className="mt-8">
          Entrar com Discord
        </Button>
      </div>
    );

  if (error)
    return (
      <div className="mx-auto max-w-lg px-6 py-20">
        <Empty icon={ServerCrash} title="Não foi possível abrir este servidor">
          <p>{error.message}</p>
          <Button as={Link} to="/servidores" variant="secondary" size="sm" className="mt-4">
            Voltar aos servidores
          </Button>
        </Empty>
      </div>
    );

  if (!ctx)
    return (
      <div className="grid min-h-[70vh] place-items-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-1 w-40 overflow-hidden rounded-full bg-surface-3">
            <motion.div className="h-full w-1/3 bg-brand" animate={{ x: ['-100%', '300%'] }} transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }} />
          </div>
          <p className="label text-muted">Carregando servidor</p>
        </div>
      </div>
    );

  // página aberta: a pessoa liberada só entra nas áreas que o dono escolheu (o servidor também confere)
  const current = navItemOf(location.pathname.split('/')[3] ?? '');
  const allowed = canOpen(ctx.access, current.item, current.area);
  // o plano do servidor também precisa incluir a área (o servidor confere de novo ao salvar)
  const planOk = !current.item || current.item.to === 'plano' || (!ctx.plan?.none && (current.item.free || inPlan(ctx.plan, current.area)));
  // sem plano: a visão geral leva direto para a página Plano (ativar chave)
  if (ctx.plan?.none && current.item?.to === '') return <Navigate to={`/dashboard/${guildId}/plano`} replace />;

  return (
    <GuildProvider value={ctx}>
      <div className="mx-auto flex max-w-[1440px] gap-8 px-4 py-8 sm:px-6">
        <aside className="sticky top-24 hidden h-[calc(100vh-8rem)] w-64 shrink-0 lg:block">
          <Sidebar guild={ctx.guild} access={ctx.access} plan={ctx.plan} features={ctx.features} />
        </aside>

        <AnimatePresence>
          {drawer && (
            <>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} className="fixed inset-0 z-50 bg-black/70 lg:hidden" />
              <motion.aside initial={{ x: -320 }} animate={{ x: 0 }} exit={{ x: -320 }} transition={{ duration: 0.35, ease }} className="fixed inset-y-0 left-0 z-50 w-72 border-r border-line bg-bg p-5 lg:hidden">
                <Sidebar guild={ctx.guild} access={ctx.access} plan={ctx.plan} features={ctx.features} onNavigate={() => setDrawer(false)} />
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <div className="min-w-0 flex-1 pb-28">
          <button onClick={() => setDrawer(true)} className="label mb-5 flex items-center gap-2 rounded-md border border-line-2 px-3 py-2 font-bold text-soft lg:hidden">
            <PanelLeft className="size-4" /> Menu
          </button>
          <AnimatePresence mode="wait">
            <motion.div key={location.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease }}>
              {current.item?.feature && !ctx.features?.[current.item.feature] ? (
                <div className="mx-auto max-w-lg py-16">
                  <Empty icon={Lock} title="Recurso não liberado">
                    <p>Esta parte só aparece quando o dono do bot libera para o servidor.</p>
                    <Button as={Link} to={`/dashboard/${guildId}`} variant="secondary" size="sm" className="mt-4">
                      Voltar à visão geral
                    </Button>
                  </Empty>
                </div>
              ) : allowed && !planOk ? (
                <PlanLocked guildId={guildId} plan={ctx.plan} area={current.area} contact={ctx.planInfo} />
              ) : allowed ? (
                <Suspense
                  fallback={
                    <div className="grid place-items-center py-24">
                      <Spinner />
                    </div>
                  }
                >
                  <FrozenOutlet />
                </Suspense>
              ) : (
                <div className="mx-auto max-w-lg py-16">
                  <Empty icon={Lock} title="Você não tem acesso a esta parte">
                    <p>{current.item?.ownerOnly ? 'Só o dono do servidor mexe em quem acessa o painel.' : 'O dono do servidor não liberou esta área do painel para você.'}</p>
                    <Button as={Link} to={`/dashboard/${guildId}`} variant="secondary" size="sm" className="mt-4">
                      Voltar à visão geral
                    </Button>
                  </Empty>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </GuildProvider>
  );
}
