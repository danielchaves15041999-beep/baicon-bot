// Painel do dono do bot (/admin): outro painel, com menu próprio, só para quem é dono do bot.
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useOutlet } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { LayoutDashboard, Server, Users, BadgePercent, Settings2, Ban, ArrowLeft, PanelLeft, ShieldCheck, LogOut, Lock, ServerCrash, Send, KeyRound, Wallet, Activity, Rocket } from 'lucide-react';
import { useApp, useToast } from '../../lib/context.jsx';
import { api, loginUrl } from '../../lib/api.js';
import { Button, Empty, Spinner, StatusDot, Textarea, cx, ease, spring } from '../../components/ui.jsx';

export const ADMIN_NAV = [
  { to: '', label: 'Visão geral', icon: LayoutDashboard },
  { to: 'servidores', label: 'Servidores', icon: Server },
  { to: 'donos', label: 'Donos', icon: Users },
  { to: 'planos', label: 'Planos', icon: BadgePercent },
  { to: 'chaves', label: 'Chaves de plano', icon: KeyRound },
  { to: 'pagamentos', label: 'Pagamentos', icon: Wallet },
  { to: 'status', label: 'Status do bot', icon: Activity },
  { to: 'atualizacoes', label: 'Atualizações', icon: Rocket },
  { to: 'config', label: 'Página e avisos', icon: Settings2 },
  { to: 'bloqueios', label: 'Bloqueios', icon: Ban },
];

/** Busca dados da API do painel do dono. */
export function useAdminData(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api(`/admin${path}`));
    } catch (err) {
      setError(err);
    }
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, setData, error, reload: load };
}

export function Loading() {
  return (
    <div className="grid place-items-center py-24">
      <Spinner />
    </div>
  );
}
export function LoadError({ error, onRetry }) {
  return (
    <Empty icon={ServerCrash} title="Não foi possível carregar">
      <p>{error.message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          Tentar de novo
        </Button>
      )}
    </Empty>
  );
}

/** Foto de pessoa ou ícone de servidor (iniciais quando não tem imagem). */
export function Avatar({ src, name = '', size = 36, round = false }) {
  if (src) return <img src={src} alt="" className={cx('shrink-0 object-cover', round ? 'rounded-full' : 'rounded-md')} style={{ width: size, height: size }} />;
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2);
  return (
    <span className={cx('grid shrink-0 place-items-center border border-line-2 bg-surface-2 font-black uppercase', round ? 'rounded-full' : 'rounded-md')} style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials || '?'}
    </span>
  );
}

export const num = (n) => Number(n ?? 0).toLocaleString('pt-BR');
export function ago(ms) {
  if (!ms) return '—';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  if (d < 30) return `há ${d} dia${d === 1 ? '' : 's'}`;
  if (d < 365) return `há ${Math.floor(d / 30)} ${Math.floor(d / 30) === 1 ? 'mês' : 'meses'}`;
  const y = Math.floor(d / 365);
  return `há ${y} ano${y === 1 ? '' : 's'}`;
}
export function duration(ms) {
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}min` : `${m}min`;
}

/** Botão que pede um segundo clique para confirmar (sair de servidor, bloquear…). */
export function ConfirmButton({ children, confirm = 'Clique de novo para confirmar', onConfirm, icon, size = 'sm', variant = 'danger', disabled }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      size={size}
      variant={armed ? 'danger' : variant}
      icon={icon}
      loading={busy}
      disabled={disabled}
      onClick={async () => {
        if (!armed) return setArmed(true);
        setBusy(true);
        try {
          await onConfirm();
        } finally {
          setBusy(false);
          setArmed(false);
        }
      }}
      className={armed ? '!border-bad !bg-bad !text-ink' : undefined}
    >
      {armed ? confirm : children}
    </Button>
  );
}

/** Caixa para mandar uma mensagem no privado do dono de um servidor. */
export function DmBox({ userId, name, onDone }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api('/admin/dm', { method: 'POST', body: { userId, text } });
      toast.ok(`Mensagem enviada para ${name}.`);
      setText('');
      onDone?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <Textarea rows={3} maxLength={1800} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Mensagem para ${name} (chega no privado, enviada pelo bot)`} />
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-muted">{text.length}/1800</span>
        <Button size="sm" icon={Send} loading={busy} disabled={text.trim().length < 2} onClick={send}>
          Enviar
        </Button>
      </div>
    </div>
  );
}

function FrozenOutlet() {
  const outlet = useOutlet();
  const [frozen] = useState(outlet);
  return frozen;
}

function Sidebar({ onNavigate }) {
  const { info } = useApp();
  return (
    <div className="flex h-full flex-col">
      <Link to="/" className="label mb-5 flex items-center gap-1.5 font-bold text-muted hover:text-paper">
        <ArrowLeft className="size-3.5" /> Voltar ao site
      </Link>
      <div className="mb-6 flex items-center gap-3 border-b border-line pb-5">
        <Avatar src={info?.avatar} name={info?.name ?? 'Bot'} size={42} />
        <div className="min-w-0">
          <p className="truncate font-extrabold">{info?.name ?? 'Bot'}</p>
          <p className="flex items-center gap-2 font-mono text-xs text-muted">
            <StatusDot on={!!info?.online} className="scale-75" /> {info?.online ? 'online' : 'offline'} · {num(info?.guilds)} servidores
          </p>
        </div>
      </div>
      <p className="label mb-2 px-3 text-line-2">Dono do bot</p>
      <nav className="flex-1 space-y-px overflow-y-auto pb-6 pr-1">
        {ADMIN_NAV.map((item, i) => (
          <NavLink key={item.to} to={item.to} end={item.to === ''} onClick={onNavigate} className="relative block">
            {({ isActive }) => (
              <div className={cx('relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-bold transition-colors', isActive ? 'text-ink' : 'text-muted hover:text-paper')}>
                {isActive && <motion.span layoutId="admin-active" transition={spring} className="absolute inset-0 rounded-md bg-brand" />}
                <span className={cx('relative font-mono text-[10px]', isActive ? 'text-ink/60' : 'text-line-2')}>{String(i + 1).padStart(2, '0')}</span>
                <item.icon className="relative size-4" strokeWidth={2.2} />
                <span className="relative">{item.label}</span>
              </div>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function TopBar() {
  const { user, info, logout } = useApp();
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-bg/95">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/admin" className="flex items-center gap-3">
          <span className="grid size-[34px] place-items-center rounded-md bg-brand text-lg font-black text-ink" style={{ fontStretch: '125%' }}>
            {(info?.name ?? 'B')[0]}
          </span>
          <span className="display text-lg leading-none">{info?.name ?? 'Baicon'}</span>
          <span className="label flex items-center gap-1 rounded-sm bg-paper px-1.5 py-0.5 !text-[9px] font-bold text-ink">
            <ShieldCheck className="size-3" /> dono
          </span>
        </Link>
        {user && (
          <div className="flex items-center gap-2">
            <Link to="/servidores" className="label hidden px-3 font-bold text-muted hover:text-paper sm:block">
              Meus servidores
            </Link>
            <span className="flex items-center gap-2 rounded-md border border-line-2 py-1 pl-1 pr-3 text-sm font-bold">
              <img src={user.avatarUrl} alt="" className="size-7 rounded-sm" />
              <span className="hidden sm:inline">{user.globalName ?? user.username}</span>
            </span>
            <button onClick={logout} className="rounded-md p-2 text-muted hover:text-bad" aria-label="Sair">
              <LogOut className="size-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

export default function AdminLayout() {
  const { user, loadingUser } = useApp();
  const location = useLocation();
  const [state, setState] = useState({ status: 'loading' });
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (!user) return;
    api('/admin/me')
      .then(() => setState({ status: 'ok' }))
      .catch((err) => setState({ status: err.status === 403 ? 'denied' : 'error', message: err.message }));
  }, [user]);

  let body;
  if (loadingUser || (user && state.status === 'loading')) body = <Loading />;
  else if (!user)
    body = (
      <div className="mx-auto max-w-4xl px-6 py-24">
        <p className="label mb-5 text-muted">Painel do dono do bot</p>
        <h1 className="display text-5xl">Entre com o Discord</h1>
        <Button as="a" href={loginUrl('/admin')} variant="paper" className="mt-8">
          Entrar com Discord
        </Button>
      </div>
    );
  else if (state.status !== 'ok')
    body = (
      <div className="mx-auto max-w-lg px-6 py-20">
        <Empty icon={Lock} title={state.status === 'denied' ? 'Só o dono do bot entra aqui' : 'Não foi possível abrir'}>
          <p>{state.status === 'denied' ? 'Este painel é da equipe do bot. Para configurar o seu servidor, use o painel normal.' : state.message}</p>
          <Button as={Link} to="/servidores" variant="secondary" size="sm" className="mt-4">
            Meus servidores
          </Button>
        </Empty>
      </div>
    );
  else
    body = (
      <div className="mx-auto flex max-w-[1440px] gap-8 px-4 py-8 sm:px-6">
        <aside className="sticky top-24 hidden h-[calc(100vh-8rem)] w-60 shrink-0 lg:block">
          <Sidebar />
        </aside>
        <AnimatePresence>
          {drawer && (
            <>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} className="fixed inset-0 z-50 bg-black/70 lg:hidden" />
              <motion.aside initial={{ x: -320 }} animate={{ x: 0 }} exit={{ x: -320 }} transition={{ duration: 0.35, ease }} className="fixed inset-y-0 left-0 z-50 w-72 border-r border-line bg-bg p-5 lg:hidden">
                <Sidebar onNavigate={() => setDrawer(false)} />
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
              <Suspense fallback={<Loading />}>
                <FrozenOutlet />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    );

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <div className="flex-1">{body}</div>
    </div>
  );
}
