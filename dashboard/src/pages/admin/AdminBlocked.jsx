import { useState } from 'react';
import { Ban, Server, User, Unlock } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Button, Field, Input, PageHeader, Section, Select, Toggle } from '../../components/ui.jsx';
import { fmtDate } from '../../components/plans.jsx';
import { useAdminData, Loading, LoadError, Avatar } from './AdminLayout.jsx';

export default function AdminBlocked() {
  const toast = useToast();
  const { data, error, reload } = useAdminData('/blocked');
  const [form, setForm] = useState({ type: 'guild', id: '', reason: '', leave: true });
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    try {
      const res = await api('/admin/blocked', { method: 'POST', body: form });
      toast.ok(`Bloqueado.${res.left ? ` O bot saiu de ${res.left} servidor${res.left === 1 ? '' : 'es'}.` : ''}`);
      setForm({ ...form, id: '', reason: '' });
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  const unblock = async (type, id) => {
    try {
      await api(`/admin/blocked/${type}/${id}`, { method: 'DELETE' });
      toast.ok('Desbloqueado. O bot pode ser adicionado de novo.');
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const Row = ({ icon, title, sub, reason, at, onUnblock }) => (
    <li className="flex flex-wrap items-center gap-3 py-3">
      {icon}
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{title}</p>
        <p className="font-mono text-[11px] text-muted">{sub}</p>
      </div>
      {reason && <p className="max-w-xs truncate text-sm text-soft">{reason}</p>}
      <span className="text-xs text-muted">{fmtDate(at)}</span>
      <Button size="sm" variant="secondary" icon={Unlock} onClick={onUnblock}>
        Desbloquear
      </Button>
    </li>
  );

  return (
    <div className="space-y-5">
      <PageHeader icon={Ban} index="Painel do dono do bot" title="Bloqueios" description="Servidores e donos bloqueados: se alguém adicionar o bot, ele sai sozinho na hora." />

      <Section title="Bloquear">
        <div className="grid gap-4 md:grid-cols-[12rem_1fr_1fr]">
          <Field label="O quê">
            <Select value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={[{ value: 'guild', label: 'Servidor' }, { value: 'user', label: 'Dono (todos os servidores dele)' }]} />
          </Field>
          <Field label={form.type === 'guild' ? 'ID do servidor' : 'ID da pessoa'}>
            <Input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value.replace(/\D/g, '') })} placeholder="123456789012345678" className="font-mono" />
          </Field>
          <Field label="Motivo (só você vê)">
            <Input value={form.reason} maxLength={200} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
        </div>
        <Field inline label="Sair agora" hint="Se o bot já estiver lá, sai na hora.">
          <Toggle checked={form.leave} onChange={(v) => setForm({ ...form, leave: v })} label="Sair agora" />
        </Field>
        <Button icon={Ban} loading={busy} disabled={!/^\d{17,20}$/.test(form.id)} onClick={add}>
          Bloquear
        </Button>
      </Section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title={`Servidores (${data.guilds.length})`}>
          {data.guilds.length ? (
            <ul className="divide-y divide-line">
              {data.guilds.map((g) => (
                <Row key={g.id} icon={<Server className="size-5 text-muted" />} title={g.name || 'Servidor'} sub={g.id} reason={g.reason} at={g.at} onUnblock={() => unblock('guild', g.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nenhum servidor bloqueado.</p>
          )}
        </Section>
        <Section title={`Donos (${data.users.length})`}>
          {data.users.length ? (
            <ul className="divide-y divide-line">
              {data.users.map((u) => (
                <Row key={u.id} icon={u.user?.avatar ? <Avatar src={u.user.avatar} name={u.user.name} size={28} round /> : <User className="size-5 text-muted" />} title={u.user?.name ?? u.name ?? 'Pessoa'} sub={u.id} reason={u.reason} at={u.at} onUnblock={() => unblock('user', u.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nenhum dono bloqueado.</p>
          )}
        </Section>
      </div>
    </div>
  );
}
