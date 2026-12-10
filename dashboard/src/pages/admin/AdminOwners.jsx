import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Users, Search, ChevronDown, MessageCircle, Ban } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Badge, Button, Field, Input, PageHeader, Toggle, cx, ease } from '../../components/ui.jsx';
import { PlanBadge } from '../../components/plans.jsx';
import { useAdminData, Loading, LoadError, Avatar, ConfirmButton, DmBox, num, ago } from './AdminLayout.jsx';
import { PlanStatus } from './AdminGuilds.jsx';

function OwnerCard({ o, open, onToggle, onBlocked }) {
  const toast = useToast();
  const [dm, setDm] = useState(false);
  const [leave, setLeave] = useState(true);

  const block = async () => {
    try {
      const res = await api('/admin/blocked', { method: 'POST', body: { type: 'user', id: o.id, leave, reason: 'Bloqueado pelo painel do dono' } });
      toast.ok(`${o.name} bloqueado${res.left ? `. O bot saiu de ${res.left} servidor${res.left === 1 ? '' : 'es'}` : ''}.`);
      onBlocked();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className={cx('rounded-lg border bg-surface', open ? 'border-paper' : 'border-line')}>
      <button onClick={onToggle} className="flex w-full items-center gap-4 p-4 text-left">
        <Avatar src={o.avatar} name={o.name} size={44} round />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate font-extrabold">
            {o.name} {o.blocked && <Badge tone="bad">bloqueado</Badge>}
          </p>
          <p className="truncate font-mono text-xs text-muted">
            {o.username ? `@${o.username} · ` : ''}
            {o.id}
          </p>
        </div>
        <div className="hidden gap-6 text-right sm:flex">
          {[
            ['Servidores', o.guilds.length],
            ['Membros', num(o.members)],
            ['Comandos 30d', num(o.usage)],
          ].map(([k, v]) => (
            <div key={k}>
              <p className="label text-muted">{k}</p>
              <p className="font-mono font-bold">{v}</p>
            </div>
          ))}
        </div>
        <ChevronDown className={cx('size-5 shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
            <div className="space-y-4 border-t border-line p-4">
              <p className="text-xs text-muted">Usa o bot {ago(o.since)}.</p>
              <ul className="divide-y divide-line rounded-md border border-line">
                {o.guilds.map((g) => (
                  <li key={g.id}>
                    <Link to={`/admin/servidores/${g.id}`} className="group flex items-center gap-3 px-3 py-2.5 hover:bg-surface-2">
                      <Avatar src={g.icon} name={g.name} size={30} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold group-hover:text-brand">{g.name}</span>
                        <span className="block font-mono text-[11px] text-muted">
                          {num(g.members)} membros · {num(g.usage)} comandos
                        </span>
                      </span>
                      <span className="text-right">
                        <PlanBadge plan={g.plan} />
                        <span className="mt-1 block">
                          <PlanStatus plan={g.plan} />
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" icon={MessageCircle} onClick={() => setDm((v) => !v)}>
                  Mandar mensagem
                </Button>
                {!o.blocked && (
                  <>
                    <ConfirmButton icon={Ban} onConfirm={block} confirm={leave ? 'Confirmar: bloquear e sair' : 'Confirmar: bloquear'}>
                      Bloquear dono
                    </ConfirmButton>
                    <label className="flex items-center gap-2 text-xs text-muted">
                      <Toggle checked={leave} onChange={setLeave} label="Sair dos servidores dele agora" /> sair dos servidores dele agora
                    </label>
                  </>
                )}
              </div>
              {dm && <DmBox userId={o.id} name={o.name} onDone={() => setDm(false)} />}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function AdminOwners() {
  const { data, error, reload } = useAdminData('/owners');
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [open, setOpen] = useState(params.get('q') ?? null);

  const list = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    if (!t) return data.owners;
    return data.owners.filter((o) => o.id.includes(t) || o.name.toLowerCase().includes(t) || (o.username ?? '').toLowerCase().includes(t) || o.guilds.some((g) => g.name.toLowerCase().includes(t)));
  }, [data, q]);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <div className="space-y-5">
      <PageHeader icon={Users} index="Painel do dono do bot" title="Donos" description={`${num(data.owners.length)} pessoas são donas de servidores que usam o bot.`} />
      <Field>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, @, ID ou servidor" className="pl-10" />
        </div>
      </Field>
      <div className="space-y-3">
        {list.map((o) => (
          <OwnerCard key={o.id} o={o} open={open === o.id || list.length === 1} onToggle={() => setOpen(open === o.id ? null : o.id)} onBlocked={reload} />
        ))}
        {!list.length && <p className="py-10 text-center text-sm text-muted">Ninguém com essa busca.</p>}
      </div>
    </div>
  );
}
