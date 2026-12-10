import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { LogOut, Server, Menu, X, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { useApp } from '../lib/context.jsx';
import { loginUrl } from '../lib/api.js';
import { Button, cx, spring, ease } from './ui.jsx';
import { LangPicker } from '../lib/i18n.jsx';

export function Logo({ size = 34 }) {
  const { info } = useApp();
  const name = info?.name ?? 'Baicon';
  return (
    <Link to="/" className="group flex items-center gap-3">
      <motion.span
        whileHover={{ rotate: -6 }}
        transition={spring}
        className="grid place-items-center rounded-md bg-brand font-black text-ink"
        style={{ width: size, height: size, fontSize: size * 0.55, fontStretch: '125%' }}
      >
        {name[0]}
      </motion.span>
      <span className="display text-lg leading-none">{name}</span>
      <span className="label rounded-sm border border-line-2 px-1.5 py-0.5 !text-[9px] text-muted">beta</span>
    </Link>
  );
}

const LINKS = [
  { to: '/', label: 'Início' },
  { to: '/comandos', label: 'Comandos' },
  { to: '/planos', label: 'Plano' },
  { to: '/servidores', label: 'Painel' },
];

export function Navbar() {
  const { user, logout, info } = useApp();
  const [menu, setMenu] = useState(false);
  const [mobile, setMobile] = useState(false);
  const location = useLocation();

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-bg/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((l, i) => (
            <NavLink key={l.to} to={l.to} end={l.to === '/'} className="relative px-4 py-2">
              {({ isActive }) => (
                <>
                  <span className={cx('label font-bold transition-colors', isActive ? 'text-paper' : 'text-muted hover:text-paper')}>
                    <span className="mr-1.5 text-line-2">0{i + 1}</span>
                    {l.to === '/planos' && (info?.plansCount > 1 || info?.noFree) ? 'Planos' : l.label}
                  </span>
                  {isActive && <motion.span layoutId="nav-bar" transition={spring} className="absolute inset-x-4 -bottom-[13px] h-[3px] bg-brand" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LangPicker />
          {user ? (
            <div className="relative">
              <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-md border border-line-2 py-1 pl-1 pr-3 text-sm font-bold hover:border-paper">
                <img src={user.avatarUrl} alt="" className="size-7 rounded-sm" />
                <span className="hidden sm:inline" translate="no">{user.globalName ?? user.username}</span>
              </button>
              <AnimatePresence>
                {menu && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15 }}
                    onMouseLeave={() => setMenu(false)}
                    className="absolute right-0 top-full mt-2 w-56 rounded-md border border-line-2 bg-surface p-1 shadow-hard"
                  >
                    <Link to="/servidores" onClick={() => setMenu(false)} className="flex items-center gap-2 rounded-sm px-3 py-2 text-sm hover:bg-surface-3">
                      <Server className="size-4" /> Meus servidores
                    </Link>
                    {user.botOwner && (
                      <Link to="/admin" onClick={() => setMenu(false)} className="flex items-center gap-2 rounded-sm px-3 py-2 text-sm hover:bg-surface-3">
                        <ShieldCheck className="size-4 text-brand" /> Painel do dono do bot
                      </Link>
                    )}
                    <button
                      onClick={() => {
                        setMenu(false);
                        logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-sm text-bad hover:bg-bad/10"
                    >
                      <LogOut className="size-4" /> Sair
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <Button as="a" href={loginUrl(location.pathname.startsWith('/dashboard') ? location.pathname : '/servidores')} size="sm" variant="paper">
              Entrar com Discord
            </Button>
          )}
          <button className="rounded-md p-2 text-muted hover:text-paper md:hidden" onClick={() => setMobile((m) => !m)} aria-label="Menu">
            {mobile ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {mobile && (
          <motion.nav initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden border-t border-line md:hidden">
            <div className="flex flex-col p-3">
              {LINKS.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.to === '/'} onClick={() => setMobile(false)} className={({ isActive }) => cx('display px-3 py-3 text-2xl', isActive ? 'text-brand' : 'text-paper')}>
                  {l.label}
                </NavLink>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

export function Footer() {
  const { info } = useApp();
  const name = info?.name ?? 'Baicon';
  return (
    <footer className="mt-32 overflow-hidden border-t border-line">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 sm:grid-cols-[2fr_1fr_1fr]">
        <div>
          <p className="label text-muted">Bot de Discord • {info?.plansCount > 1 || info?.noFree ? 'planos para todo servidor' : `plano ${(info?.plan?.name ?? 'beta').toLowerCase()} gratuito`}</p>
          <p className="mt-3 max-w-sm text-sm text-soft">Moderação, proteção, staff, VIP e economia — configurados por um painel, sem decorar comando nenhum.</p>
        </div>
        <div className="space-y-2.5">
          <p className="label text-muted">Navegar</p>
          {LINKS.map((l) => (
            <Link key={l.to} className="group flex items-center gap-1 text-sm font-bold hover:text-brand" to={l.to}>
              {l.label} <ArrowUpRight className="size-3.5 opacity-0 transition group-hover:opacity-100" />
            </Link>
          ))}
        </div>
        <div className="space-y-2.5">
          <p className="label text-muted">Links</p>
          {info?.invite ? (
            <a className="block text-sm font-bold hover:text-brand" href={info.invite}>
              Adicionar ao Discord
            </a>
          ) : (
            info?.noFree && (
              <Link className="block text-sm font-bold hover:text-brand" to={info.shop ? '/planos' : '/servidores'}>
                {info.shop ? 'Comprar plano' : 'Ativar chave'}
              </Link>
            )
          )}
          {info?.support && (
            <a className="block text-sm font-bold hover:text-brand" href={info.support}>
              Suporte
            </a>
          )}
        </div>
      </div>
      <motion.p
        initial={{ y: '40%', opacity: 0 }}
        whileInView={{ y: 0, opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1, ease }}
        className="display select-none whitespace-nowrap px-4 text-center text-[22vw] leading-[0.8] text-surface-3"
      >
        {name}
      </motion.p>
    </footer>
  );
}

export function Background() {
  return <div aria-hidden className="grain pointer-events-none fixed inset-0 z-[60]" />;
}

/** Transição das páginas públicas: sobe e aparece, com uma barra verde varrendo o topo. */
export function Page({ children, className }) {
  return (
    <motion.main initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.45, ease }} className={cx('relative', className)}>
      <motion.span
        aria-hidden
        initial={{ scaleX: 0 }}
        animate={{ scaleX: [0, 1, 1], opacity: [1, 1, 0] }}
        transition={{ duration: 0.9, ease, times: [0, 0.6, 1] }}
        className="absolute left-0 right-0 top-0 z-40 h-[2px] origin-left bg-brand"
      />
      {children}
    </motion.main>
  );
}
