// Chaves de plano: o dono do bot gera chaves (plano + dias) e quem tem a chave ativa no servidor.
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { KeyRound, Copy, Download, Sparkles, Search, Ban, RotateCcw, Trash2, CheckCircle2, Server, Eraser } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Badge, Button, Counter, Field, Input, NumberInput, PageHeader, Section, Select, Tabs, cx, spring } from '../../components/ui.jsx';
import { PlanBadge, fmtDate } from '../../components/plans.jsx';
import { useAdminData, Loading, LoadError, ConfirmButton, num, ago } from './AdminLayout.jsx';

const DURATIONS = [
  { value: '7', label: '7 dias' },
  { value: '15', label: '15 dias' },
  { value: '30', label: '30 dias' },
  { value: '60', label: '60 dias' },
  { value: '90', label: '90 dias' },
  { value: '180', label: '6 meses' },
  { value: '365', label: '1 ano' },
  { value: 'custom', label: 'Outro' },
  { value: 'none', label: 'Sem prazo' },
];
const DEADLINES = [
  { value: '', label: 'Sem data (vale até alguém usar)' },
  { value: '1', label: '1 dia' },
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
  { value: '365', label: '1 ano' },
];
const STATUS = {
  available: { label: 'Disponível', tone: 'ok' },
  used: { label: 'Usada', tone: 'muted' },
  expired: { label: 'Vencida', tone: 'warn' },
  revoked: { label: 'Cancelada', tone: 'bad' },
  noplan: { label: 'Plano apagado', tone: 'bad' },
  inactive: { label: 'Plano desligado', tone: 'warn' },
};
const daysText = (d) => (d ? `${d} dia${d === 1 ? '' : 's'}` : 'sem prazo');

function Stat({ label, value, delay }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay }} className="rounded-lg border border-line bg-surface p-4">
      <p className="label text-muted">{label}</p>
      <Counter value={value} className="display mt-3 block text-3xl" />
    </motion.div>
  );
}

async function copy(text, toast, msg = 'Copiado.') {
  try {
    await navigator.clipboard.writeText(text);
    toast.ok(msg);
  } catch {
    toast.error('O navegador não deixou copiar. Selecione e copie na mão.');
  }
}

function download(codes, plan) {
  const blob = new Blob([`${codes.join('\n')}\n`], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `chaves-${plan.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function Generator({ data, onCreated }) {
  const toast = useToast();
  const plans = data.plans.filter((p) => p.active !== false); // só dá para gerar chave de plano ligado
  const [form, setForm] = useState({ planId: plans.find((p) => !p.isDefault)?.id ?? plans[0]?.id ?? '', duration: '30', customDays: 45, count: 1, uses: 1, validDays: '', note: '' });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const plan = plans.find((p) => p.id === form.planId);
  const days = form.duration === 'none' ? null : form.duration === 'custom' ? form.customDays : Number(form.duration);
  const okDays = days === null || (days >= 1 && days <= data.limits.days);

  const generate = async () => {
    setBusy(true);
    try {
      const res = await api('/admin/keys', { method: 'POST', body: { planId: form.planId, days, count: form.count, uses: form.uses, validDays: form.validDays || null, note: form.note } });
      onCreated(res);
      toast.ok(`${res.created.length} chave${res.created.length === 1 ? '' : 's'} gerada${res.created.length === 1 ? '' : 's'}.`);
      set('note', '');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Gerar chaves" description="Escolha o plano e quanto tempo ele dura. Quem receber a chave ativa no painel do servidor (em Plano) ou com /plano ativar no Discord.">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Plano">
          <Select value={form.planId} onChange={(v) => set('planId', v)} options={plans.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
        <Field label="Anotação (só você vê)" hint="Ex.: venda para o servidor X, sorteio de dezembro.">
          <Input value={form.note} maxLength={120} onChange={(e) => set('note', e.target.value)} placeholder="Opcional" />
        </Field>
      </div>

      <Field label="Quanto tempo o plano dura" hint="Conta a partir do dia em que a chave for ativada. Se o servidor já tiver o mesmo plano, os dias são somados.">
        <div className="flex flex-wrap gap-1.5">
          {DURATIONS.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => set('duration', d.value)}
              className={cx('rounded-md border px-3 py-1.5 text-sm font-bold transition-colors', form.duration === d.value ? 'border-brand bg-brand text-ink' : 'border-line-2 text-soft hover:text-paper')}
            >
              {d.label}
            </button>
          ))}
        </div>
        {form.duration === 'custom' && (
          <div className="mt-3 flex items-center gap-3">
            <NumberInput value={form.customDays} min={1} max={data.limits.days} onChange={(v) => set('customDays', Math.floor(v))} className="w-32" />
            <span className="text-sm text-muted">dias (até {num(data.limits.days)})</span>
          </div>
        )}
      </Field>

      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Quantas chaves" hint={`De 1 a ${data.limits.count} por vez.`}>
          <NumberInput value={form.count} min={1} max={data.limits.count} onChange={(v) => set('count', Math.max(1, Math.min(data.limits.count, Math.floor(v))))} />
        </Field>
        <Field label="Servidores por chave" hint="1 = a chave serve para um servidor só. Mais que 1: a mesma chave ativa em vários servidores.">
          <NumberInput value={form.uses} min={1} max={data.limits.uses} onChange={(v) => set('uses', Math.max(1, Math.min(data.limits.uses, Math.floor(v))))} />
        </Field>
        <Field label="Prazo para ativar" hint="Depois disso a chave não funciona mais, mesmo sem uso.">
          <Select value={form.validDays} onChange={(v) => set('validDays', v)} options={DEADLINES} />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-2 px-4 py-3">
        <p className="text-sm">
          {plan ? (
            <>
              Vai gerar <b>{form.count}</b> chave{form.count === 1 ? '' : 's'} do plano <b style={{ color: plan.color }}>{plan.name}</b>, cada uma com <b>{daysText(days)}</b>
              {form.uses > 1 ? <> e válida para <b>{form.uses} servidores</b></> : null}.
            </>
          ) : (
            'Nenhum plano ligado. Ligue ou crie um plano em Planos.'
          )}
        </p>
        <Button icon={Sparkles} loading={busy} disabled={!plan || !okDays} onClick={generate}>
          Gerar chaves
        </Button>
      </div>
    </Section>
  );
}

function NewKeys({ created, onClose }) {
  const toast = useToast();
  const codes = created.map((k) => k.code);
  const k0 = created[0];
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="rounded-lg border-2 border-brand bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label flex items-center gap-2 text-brand">
            <CheckCircle2 className="size-4" /> Chaves novas
          </p>
          <p className="mt-1 text-sm text-soft">
            {codes.length} chave{codes.length === 1 ? '' : 's'} do plano <b>{k0.planName}</b>, {daysText(k0.days)}. Mande para quem vai usar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={Copy} onClick={() => copy(codes.join('\n'), toast, codes.length > 1 ? 'Todas copiadas.' : 'Copiada.')}>
            {codes.length > 1 ? 'Copiar todas' : 'Copiar'}
          </Button>
          <Button size="sm" variant="secondary" icon={Download} onClick={() => download(codes, k0.planName)}>
            Baixar .txt
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {codes.map((c) => (
          <li key={c} className="flex items-center justify-between gap-2 rounded-md border border-line-2 bg-bg px-3 py-2">
            <span className="select-all font-mono text-sm font-bold tracking-wider">{c}</span>
            <button onClick={() => copy(c, toast)} className="rounded p-1 text-muted hover:text-brand" aria-label="Copiar chave">
              <Copy className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

function KeyRow({ k, onChange }) {
  const toast = useToast();
  const st = STATUS[k.status] ?? STATUS.available;
  const act = async (path, method, msg) => {
    try {
      const res = await api(`/admin/keys/${k.code}${path}`, { method, body: method === 'POST' ? { revoked: k.status !== 'revoked' } : undefined });
      onChange(res);
      toast.ok(msg);
    } catch (err) {
      toast.error(err.message);
    }
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button onClick={() => copy(k.code, toast)} className={cx('group flex items-center gap-2 font-mono text-sm font-bold tracking-wider', !['available', 'inactive'].includes(k.status) && 'text-muted line-through decoration-1')} title="Copiar">
          {k.code}
          <Copy className="size-3.5 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
        </button>
        <PlanBadge plan={{ name: k.planName, color: k.planColor ?? '#777777' }} />
        <span className="text-sm">{daysText(k.days)}</span>
        <span className="font-mono text-xs text-muted" title="Servidores que usaram / máximo">
          {k.used.length}/{k.uses} uso{k.uses === 1 ? '' : 's'}
        </span>
        <Badge tone={st.tone}>{st.label}</Badge>
        <span className="ml-auto flex items-center gap-2">
          {k.status !== 'used' && (
            <ConfirmButton size="sm" variant="secondary" icon={k.status === 'revoked' ? RotateCcw : Ban} confirm={k.status === 'revoked' ? 'Liberar de novo?' : 'Cancelar mesmo?'} onConfirm={() => act('/revoke', 'POST', k.status === 'revoked' ? 'Chave liberada de novo.' : 'Chave cancelada.')}>
              {k.status === 'revoked' ? 'Liberar' : 'Cancelar'}
            </ConfirmButton>
          )}
          <ConfirmButton size="sm" variant="ghost" icon={Trash2} confirm="Apagar?" onConfirm={() => act('', 'DELETE', 'Chave apagada.')}>
            <span className="sr-only">Apagar</span>
          </ConfirmButton>
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        Criada {fmtDate(k.createdAt)}
        {k.expiresAt ? ` · ativa até ${fmtDate(k.expiresAt)}` : ''}
        {k.note ? <span className="text-soft"> · “{k.note}”</span> : null}
      </p>
      {k.used.length > 0 && (
        <ul className="mt-2 space-y-1">
          {k.used.map((u) => (
            <li key={`${u.guildId}-${u.at}`} className="flex flex-wrap items-center gap-2 text-xs">
              <Server className="size-3.5 text-muted" />
              <Link to={`/admin/servidores/${u.guildId}`} className="font-bold hover:text-brand">
                {u.guildName || u.guildId}
              </Link>
              <span className="text-muted">
                ativada por {u.userName || u.userId} · {ago(u.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function AdminKeys() {
  const toast = useToast();
  const { data, setData, error, reload } = useAdminData('/keys');
  const [created, setCreated] = useState(null);
  const [tab, setTab] = useState('available');
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState('');
  const [limit, setLimit] = useState(60);

  const list = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    const termCode = term.replace(/[^a-z0-9]/g, '');
    return data.keys.filter(
      (k) =>
        (tab === 'all' || k.status === tab || (tab === 'expired' && k.status === 'noplan')) &&
        (!plan || k.planId === plan) &&
        (!term ||
          (termCode && k.code.toLowerCase().replace(/-/g, '').includes(termCode)) ||
          k.note?.toLowerCase().includes(term) ||
          k.used.some((u) => u.guildName?.toLowerCase().includes(term) || u.userName?.toLowerCase().includes(term) || u.guildId === term)),
    );
  }, [data, tab, q, plan]);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const s = data.stats;

  const clear = async () => {
    try {
      const res = await api('/admin/keys/clear', { method: 'POST' });
      setData(res);
      toast.ok(res.removed ? `${res.removed} chave${res.removed === 1 ? '' : 's'} apagada${res.removed === 1 ? '' : 's'}.` : 'Nada para limpar.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={KeyRound} index="Painel do dono do bot" title="Chaves de plano" description="Gere chaves que ativam um plano por quantos dias você quiser. Cada chave é usada uma vez por servidor." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Disponíveis" value={s.available} delay={0} />
        <Stat label="Usadas" value={s.used} delay={0.04} />
        <Stat label="Ativações (30 dias)" value={s.redeemed30} delay={0.08} />
        <Stat label="Servidores que ativaram" value={s.guilds} delay={0.12} />
      </div>

      <Generator
        data={data}
        onCreated={(res) => {
          setData(res);
          setCreated(res.created);
          setTab('available');
        }}
      />

      {created?.length > 0 && <NewKeys created={created} onClose={() => setCreated(null)} />}

      <Section
        title={`Todas as chaves (${num(s.total)})`}
        action={
          s.total - s.available - (s.inactive ?? 0) > 0 ? (
            <ConfirmButton size="sm" variant="secondary" icon={Eraser} confirm="Apagar as que não servem mais?" onConfirm={clear}>
              Limpar usadas e vencidas
            </ConfirmButton>
          ) : null
        }
      >
        <Tabs
          id="keys"
          value={tab}
          onChange={(v) => {
            setTab(v);
            setLimit(60);
          }}
          tabs={[
            { value: 'available', label: `Disponíveis ${s.available}` },
            { value: 'used', label: `Usadas ${s.used}` },
            { value: 'expired', label: `Vencidas ${s.expired + s.noplan}` },
            { value: 'revoked', label: `Canceladas ${s.revoked}` },
            ...(s.inactive ? [{ value: 'inactive', label: `Plano desligado ${s.inactive}` }] : []),
            { value: 'all', label: `Todas ${s.total}` },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar chave, anotação ou servidor" className="pl-9" />
          </div>
          <Select value={plan} onChange={setPlan} options={[{ value: '', label: 'Todos os planos' }, ...data.plans.map((p) => ({ value: p.id, label: p.name }))]} />
        </div>
        {list.length ? (
          <>
            <ul className="divide-y divide-line">
              {list.slice(0, limit).map((k) => (
                <KeyRow key={k.code} k={k} onChange={setData} />
              ))}
            </ul>
            {list.length > limit && (
              <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + 60)}>
                Mostrar mais ({num(list.length - limit)})
              </Button>
            )}
          </>
        ) : (
          <p className="py-6 text-center text-sm text-muted">{data.keys.length ? 'Nenhuma chave aqui.' : 'Nenhuma chave ainda. Gere a primeira acima.'}</p>
        )}
      </Section>
    </div>
  );
}
