import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CircleCheck, TriangleAlert, X } from 'lucide-react';
import { api } from './api.js';

// ───────── App (sessão + informações públicas do bot) ─────────
const AppCtx = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [info, setInfo] = useState(null);

  const refreshUser = useCallback(async () => {
    try {
      const { user: u } = await api('/auth/me');
      setUser(u);
    } catch {
      setUser(null);
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    api('/public/info')
      .then(setInfo)
      .catch(() => setInfo({ name: 'Nexa', online: false, guilds: 0, users: 0, commandsRun: 0, plan: { name: 'Beta' } }));
  }, [refreshUser]);

  useEffect(() => {
    // a página do draft tem o título dela
    if (info?.name && !window.location.pathname.startsWith('/draft/')) document.title = `${info.name} • Dashboard`;
  }, [info?.name]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => null);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loadingUser, info, logout, refreshUser }), [user, loadingUser, info, logout, refreshUser]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export const useApp = () => useContext(AppCtx);

// ───────── Toasts ─────────
const ToastCtx = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, type = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  const toast = useMemo(() => ({ ok: (m) => push(m, 'ok'), error: (m) => push(m, 'error') }), [push]);

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 60, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 60, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className={`pointer-events-auto flex items-start gap-3 rounded-md border-2 bg-bg px-4 py-3 ${t.type === 'ok' ? 'border-brand shadow-hard' : 'border-bad'}`}
            >
              {t.type === 'ok' ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-ok" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0 text-bad" />}
              <p className="flex-1 text-sm text-soft">{t.message}</p>
              <button onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} className="text-muted hover:text-white" aria-label="Fechar">
                <X className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
