import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Plus, Search } from 'lucide-react';
import { Page } from '../components/Layout.jsx';
import { Badge, MaskText, Spinner, cx, ease, spring } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useApp } from '../lib/context.jsx';
import { LEVEL_LABEL } from '../lib/categories.js';

function CommandRow({ cmd, open, onToggle, index }) {
  return (
    <motion.div layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="border-b border-line">
      <button onClick={onToggle} className="group grid w-full grid-cols-[3rem_1fr_auto] items-center gap-4 py-4 text-left sm:grid-cols-[3rem_14rem_1fr_auto]">
        <span className={cx('font-mono text-xs', open ? 'text-brand' : 'text-muted')}>{String(index + 1).padStart(3, '0')}</span>
        <span className={cx('font-mono text-[15px] font-bold transition-colors', open ? 'text-brand' : 'group-hover:text-brand')}>
          {cmd.context ? cmd.name : `/${cmd.name}`}
          {cmd.isNew && <Badge className="ml-2 align-middle">novo</Badge>}
        </span>
        <span className="hidden truncate text-sm text-soft sm:block">{cmd.description}</span>
        <motion.span animate={{ rotate: open ? 45 : 0 }} transition={spring}>
          <Plus className={cx('size-5', open ? 'text-brand' : 'text-muted')} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
            <div className="grid gap-4 pb-6 pl-16 sm:grid-cols-[14rem_1fr] sm:pl-[4rem]">
              <div className="space-y-2">
                <p className="text-sm text-soft sm:hidden">{cmd.description}</p>
                <p className="label text-muted">Acesso</p>
                <p className="text-sm font-bold">{LEVEL_LABEL[cmd.level] ?? cmd.level}</p>
              </div>
              <div>
                <p className="label mb-2 text-muted">Como usar</p>
                <div className="flex flex-col gap-1.5">
                  {(cmd.usage.length ? cmd.usage : [cmd.context ? `Botão direito → Apps → ${cmd.name}` : `/${cmd.name}`]).map((u) => (
                    <code key={u} className="w-fit rounded-sm bg-surface-2 px-2.5 py-1 font-mono text-sm text-paper">
                      {u}
                    </code>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export default function Commands() {
  const { info } = useApp();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    api('/public/commands').then(setData).catch(() => setData({ categories: [], commands: [] }));
  }, []);

  const list = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    return data.commands.filter((c) => (tab === 'all' || c.category === tab) && (!s || c.name.includes(s) || c.description.toLowerCase().includes(s)));
  }, [data, tab, q]);

  const tabs = [{ id: 'all', name: 'Todos' }, ...(data?.categories ?? [])];
  const count = (id) => (id === 'all' ? data?.commands.length : data?.commands.filter((c) => c.category === id).length) ?? 0;
  const current = data?.categories.find((c) => c.id === tab);

  return (
    <Page className="mx-auto max-w-6xl px-6 py-14">
      <p className="label mb-5 text-muted">Referência completa</p>
      <MaskText lines={['Comandos']} className="display text-6xl sm:text-8xl" />
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-5 max-w-xl text-soft">
        {info?.plansCount > 1 || info?.noFree ? 'Alguns sistemas dependem do plano do servidor.' : `Todos liberados no plano ${info?.plan?.name ?? 'Beta'}.`} Clique em um comando para ver como usar.
      </motion.p>

      <div className="sticky top-16 z-30 -mx-2 mt-10 bg-bg px-2 pt-3">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="buscar comando…"
            className="h-12 w-full rounded-md border border-line-2 bg-surface pl-11 pr-4 font-mono text-sm outline-none focus:border-brand focus:shadow-[3px_3px_0_0_var(--color-brand)]"
          />
        </div>
        <LayoutGroup>
          <div className="no-scrollbar mt-3 flex gap-1 overflow-x-auto border-b border-line">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  setOpen(null);
                }}
                className={cx('label relative flex shrink-0 items-center gap-1.5 px-3 pb-3 pt-2 font-bold transition-colors', tab === t.id ? 'text-paper' : 'text-muted hover:text-soft')}
              >
                {t.name}
                <span className={cx('font-mono', tab === t.id ? 'text-brand' : 'text-line-2')}>{count(t.id)}</span>
                {tab === t.id && <motion.span layoutId="cmd-tab" transition={spring} className="absolute inset-x-0 -bottom-px h-[3px] bg-brand" />}
              </button>
            ))}
          </div>
        </LayoutGroup>
      </div>

      <AnimatePresence mode="wait">
        <motion.p key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-2 mt-6 text-sm text-muted">
          {current ? current.description : 'Todos os comandos, em ordem alfabética.'}
        </motion.p>
      </AnimatePresence>

      {!data ? (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      ) : (
        <motion.div layout className="border-t border-line">
          <AnimatePresence mode="popLayout">
            {list.map((cmd, i) => (
              <CommandRow key={cmd.name} index={i} cmd={cmd} open={open === cmd.name} onToggle={() => setOpen(open === cmd.name ? null : cmd.name)} />
            ))}
          </AnimatePresence>
          {!list.length && <p className="py-16 text-center text-muted">Nada encontrado para “{q}”.</p>}
        </motion.div>
      )}
    </Page>
  );
}
