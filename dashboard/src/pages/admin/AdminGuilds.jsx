import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { motion } from 'motion/react';
import { Server, Search, ArrowLeft, ArrowUpRight, Check, Minus, LogOut, BadgePercent, RotateCcw, MessageCircle, History, Sparkles } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Badge, Button, Card, Field, Input, NumberInput, PageHeader, Section, Select, Toggle, cx, ease } from '../../components/ui.jsx';
import { HBars } from '../../components/charts.jsx';
import { PlanBadge, fmtDate, daysLeft } from '../../components/plans.jsx';
import { useAdminData, Loading, LoadError, Avatar, ConfirmButton, DmBox, num, ago } from './AdminLayout.jsx';

const SORTS = [
  { value: 'members', label: 'Mais membros' },
  { value: 'usage', label: 'Mais ativos (30 dias)' },
  { value: 'joined', label: 'Chegaram por último' },
  { value: 'expires', label: 'Plano acaba antes' },
  { value: 'name', label: 'Nome (A-Z)' },
];

/** "até 12/01/2027 · 30 dias" ou "sem prazo" ou "padrão" */
export function PlanStatus({ plan }) {
  if (plan.paused) return <span className="text-xs text-warn">{plan.paused.name} pausado</span>;
  if (plan.none) return <span className="text-xs text-warn">sem plano</span>;
  if (!plan.assigned) return <span className="text-xs text-muted">padrão</span>;
  if (!plan.until) return <span className="text-xs text-muted">sem prazo</span>;
  const left = daysLeft(plan.until);
  return <span className={cx('text-xs', left <= 7 ? 'text-warn' : 'text-muted')}>até {fmtDate(plan.until)} · {left} dia{left === 1 ? '' : 's'}</span>;
}

export default function AdminGuilds() {
  const { data, error, reload } = useAdminData('/guilds');
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState('');
  const [sort, setSort] = useState('members');

  const rows = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    const list = data.guilds.filter(
      (g) => (!plan || g.plan.id === plan) && (!t || g.name.toLowerCase().includes(t) || g.id.includes(t) || g.ownerId.includes(t) || g.owner.name.toLowerCase().includes(t) || (g.owner.username ?? '').toLowerCase().includes(t)),
    );
    const by = {
      members: (a, b) => b.members - a.members,
      usage: (a, b) => b.usage - a.usage,
      joined: (a, b) => (b.joinedAt ?? 0) - (a.joinedAt ?? 0),
      expires: (a, b) => (a.plan.until ?? Infinity) - (b.plan.until ?? Infinity),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[sort]);
  }, [data, q, plan, sort]);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <div className="space-y-5">
      <PageHeader icon={Server} index="Painel do dono do bot" title="Servidores" description={`O bot está em ${num(data.guilds.length)} servidores. Clique em um para ver os detalhes e mudar o plano.`} />

      <div className="grid gap-3 md:grid-cols-[1fr_14rem_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por servidor, dono ou ID" className="pl-10" />
        </div>
        <Select value={plan} onChange={setPlan} options={[{ value: '', label: 'Todos os planos' }, ...data.plans.map((p) => ({ value: p.id, label: p.active === false ? `${p.name} (desligado)` : p.name })), ...(data.guilds.some((g) => g.plan.none) ? [{ value: '_none', label: 'Sem plano' }] : [])]} />
        <Select value={sort} onChange={setSort} options={SORTS} />
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              {['Servidor', 'Dono', 'Membros', 'Comandos 30d', 'Plano', 'Entrou', ''].map((h) => (
                <th key={h} className="label px-4 py-3 font-bold text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((g, i) => (
              <motion.tr
                key={g.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3, ease, delay: Math.min(i, 20) * 0.02 }}
                onClick={() => navigate(g.id)}
                className="group cursor-pointer border-b border-line last:border-0 hover:bg-surface-2"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar src={g.icon} name={g.name} size={34} />
                    <div className="min-w-0">
                      <p className="truncate font-bold group-hover:text-brand">{g.name}</p>
                      <p className="font-mono text-[11px] text-muted">{g.id}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Avatar src={g.owner.avatar} name={g.owner.name} size={24} round />
                    <span className="truncate">{g.owner.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 font-mono">{num(g.members)}</td>
                <td className="px-4 py-3 font-mono">{num(g.usage)}</td>
                <td className="px-4 py-3">
                  <PlanBadge plan={g.plan} />
                  <div className="mt-1">
                    <PlanStatus plan={g.plan} />
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-muted" title={fmtDate(g.joinedAt)}>
                  {ago(g.joinedAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <ArrowUpRight className="ml-auto size-4 text-muted group-hover:text-brand" />
                </td>
              </motion.tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  Nenhum servidor com esse filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const DURATIONS = [
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
  { value: '365', label: '1 ano' },
  { value: 'custom', label: 'Outro' },
  { value: 'none', label: 'Sem prazo' },
];

function PlanForm({ guild, plans, sub, onChange }) {
  const toast = useToast();
  const current = guild.plan;
  const usable = plans.filter((p) => p.active !== false); // plano desligado não pode ser ativado
  const [planId, setPlanId] = useState(current.assigned && usable.some((p) => p.id === current.id) ? current.id : (usable.find((p) => p.id !== current.id)?.id ?? usable[0]?.id ?? ''));
  const [dur, setDur] = useState('30');
  const [custom, setCustom] = useState(15);
  const [extend, setExtend] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const canExtend = current.assigned && current.id === planId && !!current.until;
  const days = dur === 'none' ? null : dur === 'custom' ? custom : Number(dur);

  const apply = async () => {
    setBusy(true);
    try {
      const res = await api(`/admin/guilds/${guild.id}/plan`, { method: 'PUT', body: { planId, days, extend: canExtend && extend, note } });
      toast.ok(`Plano ${res.plan.name} ativado${res.plan.until ? ` até ${fmtDate(res.plan.until)}` : ', sem prazo'}.`);
      setNote('');
      onChange();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    try {
      const res = await api(`/admin/guilds/${guild.id}/plan`, { method: 'DELETE' });
      toast.ok(res.plan.none ? 'O servidor ficou sem plano.' : `Voltou para o plano ${res.plan.name}.`);
      onChange();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <Section
      title="Plano"
      description="Quem paga você ativa aqui. Quando o prazo acaba, o servidor volta sozinho para o plano padrão."
      action={
        <div className="text-right">
          <PlanBadge plan={current} />
          <div className="mt-1">
            <PlanStatus plan={current} />
          </div>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plano">
          <Select value={planId} onChange={setPlanId} options={usable.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
        <Field label="Prazo">
          <Select value={dur} onChange={setDur} options={DURATIONS} />
        </Field>
        {dur === 'custom' && (
          <Field label="Quantos dias">
            <NumberInput value={custom} min={1} max={3650} onChange={(v) => setCustom(Math.max(1, Math.min(3650, v)))} />
          </Field>
        )}
        <Field label="Anotação (opcional)" hint="Ex.: pagou por Pix dia 04/12." className={dur === 'custom' ? '' : 'sm:col-span-2'}>
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Só você vê" />
        </Field>
      </div>
      {canExtend && dur !== 'none' && (
        <Field inline label="Somar ao prazo atual" hint={`Hoje vai até ${fmtDate(current.until)}. Ligado: soma os dias a essa data. Desligado: conta a partir de hoje.`}>
          <Toggle checked={extend} onChange={setExtend} label="Somar ao prazo atual" />
        </Field>
      )}
      {current.paused && (
        <p className="rounded-md border border-warn/50 bg-warn/10 px-3 py-2 text-sm text-warn">
          O plano {current.paused.name} deste servidor está pausado porque você desligou o plano. Vale o padrão até ligar de novo{current.paused.until ? ` (o prazo vai até ${fmtDate(current.paused.until)})` : ''}.
        </p>
      )}
      {current.assigned && current.active === false && (
        <p className="rounded-md border border-line-2 px-3 py-2 text-sm text-soft">O plano {current.name} está desligado: este servidor continua com ele até o prazo, mas não dá para renovar.</p>
      )}
      {sub?.note && <p className="text-xs text-muted">Última anotação: {sub.note}</p>}
      <div className="flex flex-wrap gap-2">
        <Button icon={BadgePercent} loading={busy} disabled={!planId} onClick={apply}>
          {canExtend && extend && dur !== 'none' ? 'Renovar' : 'Ativar plano'}
        </Button>
        {current.assigned && (
          <ConfirmButton icon={RotateCcw} variant="secondary" onConfirm={clear} confirm="Confirmar: voltar ao padrão">
            Voltar ao plano padrão
          </ConfirmButton>
        )}
      </div>
    </Section>
  );
}

/** Recursos extras que só o dono do bot libera (ex.: Draft LoL). Ligado: a página aparece no painel do servidor e o comando no Discord. */
function FeaturesForm({ guildId, features }) {
  const toast = useToast();
  const [list, setList] = useState(features);
  const [busy, setBusy] = useState(null);
  const toggle = async (f, on) => {
    setBusy(f.id);
    try {
      const res = await api(`/admin/guilds/${guildId}/features`, { method: 'PUT', body: { feature: f.id, on } });
      setList(res.features);
      toast.ok(on ? `${f.label} liberado. O comando aparece no servidor em alguns segundos.` : `${f.label} desligado neste servidor.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section title="Recursos extras" description="Só você libera. Ligado: a página aparece no painel do servidor e o comando no Discord.">
      {list.map((f) => (
        <Field
          key={f.id}
          inline
          label={
            <span className="flex items-center gap-2">
              <Sparkles className="size-4 text-brand" /> {f.label}
              {f.on && <Badge tone="ok">liberado</Badge>}
            </span>
          }
          hint={`${f.description}${f.on && f.at ? ` · desde ${fmtDate(f.at)}` : ''}`}
        >
          <Toggle checked={f.on} disabled={busy === f.id} onChange={(v) => toggle(f, v)} label={f.label} />
        </Field>
      ))}
    </Section>
  );
}

const HIST = { set: 'Ativou', extend: 'Renovou', removed: 'Voltou ao padrão', expired: 'Acabou o prazo' };

export function AdminGuild() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useAdminData(`/guilds/${id}`);
  const [block, setBlock] = useState(false);
  const [reason, setReason] = useState('');
  const [dm, setDm] = useState(false);

  if (error)
    return (
      <div className="space-y-4">
        <Link to="/admin/servidores" className="label flex items-center gap-1.5 font-bold text-muted hover:text-paper">
          <ArrowLeft className="size-3.5" /> Servidores
        </Link>
        <LoadError error={error} onRetry={reload} />
      </div>
    );
  if (!data) return <Loading />;
  const g = data.guild;

  const leave = async () => {
    try {
      await api(`/admin/guilds/${g.id}/leave`, { method: 'POST', body: { block, reason } });
      toast.ok(`O bot saiu de ${g.name}${block ? ' e não volta mais' : ''}.`);
      navigate('/admin/servidores');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <Link to="/admin/servidores" className="label flex items-center gap-1.5 font-bold text-muted hover:text-paper">
        <ArrowLeft className="size-3.5" /> Servidores
      </Link>
      <div className="flex flex-wrap items-center gap-4 border-b border-line pb-6">
        <Avatar src={g.icon} name={g.name} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="display truncate text-3xl sm:text-4xl">{g.name}</h1>
          <p className="mt-1 font-mono text-xs text-muted">
            {g.id} · {g.locale} {g.vanity ? `· discord.gg/${g.vanity}` : ''}
          </p>
        </div>
        <PlanBadge plan={g.plan} className="text-sm" />
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
        {[
          ['Membros', num(g.members)],
          ['Comandos 30d', num(g.usage)],
          ['Canais / cargos', `${g.channels} / ${g.roles}`],
          ['Impulsos', `${g.boosts} (nível ${g.tier})`],
          ['Bot entrou', fmtDate(g.joinedAt)],
          ['Servidor criado', fmtDate(g.createdAt)],
          ['Bot é admin', g.admin ? 'Sim' : 'Não'],
          ['Pessoas no painel', 1 + g.access],
        ].map(([k, v]) => (
          <div key={k} className="bg-surface p-4">
            <p className="label text-muted">{k}</p>
            <p className={cx('mt-2 font-extrabold', k === 'Bot é admin' && !g.admin && 'text-warn')}>{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <PlanForm key={JSON.stringify(g.plan)} guild={g} plans={data.plans} sub={data.sub} onChange={reload} />

          {data.features?.length > 0 && <FeaturesForm guildId={g.id} features={data.features} />}

          <Section title="Histórico do plano">
            {data.history.length ? (
              <ul className="divide-y divide-line">
                {data.history.map((h, i) => (
                  <li key={`${h.at}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                    <History className="size-4 text-muted" />
                    <span className="font-bold">{h.key ? (h.action === 'extend' ? 'Renovou com chave' : 'Ativou com chave') : (HIST[h.action] ?? h.action)}</span>
                    <span>{h.planName}</span>
                    {h.action !== 'removed' && h.action !== 'expired' && <span className="text-xs text-muted">{h.until ? `até ${fmtDate(h.until)}` : 'sem prazo'}</span>}
                    {h.key ? <span className="font-mono text-xs text-soft">{h.key}</span> : h.note && <span className="text-xs text-soft">“{h.note}”</span>}
                    <span className="ml-auto text-xs text-muted">
                      {h.byUser ? `${h.byUser.name} · ` : ''}
                      {fmtDate(h.at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Esse servidor nunca teve plano ativado.</p>
            )}
          </Section>

          <Section title="Sistemas ligados" description="O que o servidor ligou no painel dele.">
            <div className="flex flex-wrap gap-2">
              {data.systems.map((s) => (
                <span key={s.key} className={cx('inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs font-bold', s.on ? 'border-ok/50 text-ok' : 'border-line-2 text-muted')}>
                  {s.on ? <Check className="size-3.5" /> : <Minus className="size-3.5" />} {s.label}
                </span>
              ))}
            </div>
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="Dono">
            <div className="flex items-center gap-3">
              <Avatar src={g.owner.avatar} name={g.owner.name} size={48} round />
              <div className="min-w-0">
                <p className="truncate font-extrabold">{g.owner.name}</p>
                <p className="font-mono text-xs text-muted">
                  {g.owner.username ? `@${g.owner.username} · ` : ''}
                  {g.owner.id}
                </p>
                {g.owner.createdAt && <p className="text-xs text-muted">Conta criada em {fmtDate(g.owner.createdAt)}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={MessageCircle} onClick={() => setDm((v) => !v)}>
                Mandar mensagem
              </Button>
              <Button as={Link} to={`/admin/donos?q=${g.owner.id}`} size="sm" variant="ghost">
                Outros servidores dele
              </Button>
            </div>
            {dm && <DmBox userId={g.owner.id} name={g.owner.name} onDone={() => setDm(false)} />}
            {data.accessUsers.length > 0 && (
              <div>
                <p className="label mb-2 text-muted">Liberados no painel do servidor</p>
                <ul className="space-y-1.5">
                  {data.accessUsers.map((u) => (
                    <li key={u.id} className="flex items-center gap-2 text-sm">
                      <Avatar src={u.avatar} name={u.name} size={22} round />
                      <span className="truncate">{u.name}</span>
                      <Badge tone="muted" className="ml-auto">
                        {u.areas.length ? `${u.areas.length} área${u.areas.length === 1 ? '' : 's'}` : 'tudo'}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>

          <Card>
            <p className="mb-4 font-bold">Comandos mais usados (30 dias)</p>
            {data.usage.top.length ? <HBars rows={data.usage.top.map((t) => ({ label: `/${t.command}`, value: t.total }))} unit="" /> : <p className="text-sm text-muted">Ninguém usou comandos ainda.</p>}
          </Card>

          <Section title="Tirar o bot do servidor" className="border-bad/40">
            <p className="text-sm text-muted">O bot sai na hora. Os dados do servidor ficam guardados, caso ele volte.</p>
            <Field inline label="Bloquear também" hint="Se alguém adicionar o bot de novo, ele sai sozinho.">
              <Toggle checked={block} onChange={setBlock} label="Bloquear também" />
            </Field>
            {block && <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Motivo do bloqueio (só você vê)" />}
            <ConfirmButton icon={LogOut} onConfirm={leave} confirm={`Confirmar: sair de ${g.name}`}>
              Sair do servidor
            </ConfirmButton>
          </Section>
        </div>
      </div>
    </div>
  );
}
