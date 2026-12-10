import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Megaphone, Send, X } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, Button, Field, Input, NumberInput, PageHeader, Section, Textarea, Empty, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const STATUS = {
  queued: ['Na fila', 'muted'],
  running: ['Enviando', 'brand'],
  done: ['Concluído', 'ok'],
  cancelled: ['Cancelado', 'warn'],
  failed: ['Falhou', 'bad'],
};

function Composer({ onCreated }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [form, setForm] = useState({ title: '', content: '', roleId: null, confirm: false });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const { id } = await api(`/guilds/${guild.id}/announcements`, { method: 'POST', body: form });
      toast.ok(`Anúncio #${id} entrou na fila!`);
      setForm({ title: '', content: '', roleId: null, confirm: false });
      onCreated();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Novo anúncio por DM" description="Enviado um por um, no intervalo configurado, apenas para membros do cargo escolhido.">
      <Field label="Título">
        <Input value={form.title} maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Evento hoje às 20h!" />
      </Field>
      <Field label="Mensagem" hint="Markdown do Discord é suportado">
        <Textarea rows={5} maxLength={2000} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
      </Field>
      <Field label="Cargo que vai receber">
        <RoleSinglePicker value={form.roleId} onChange={(v) => setForm({ ...form, roleId: v })} />
      </Field>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-warn/30 bg-warn/5 p-3 text-sm text-soft">
        <input type="checkbox" checked={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.checked })} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
        Confirmo que os membros desse cargo aceitaram receber avisos por DM (anúncios em massa sem consentimento podem ser tratados como spam pelo Discord).
      </label>
      <Button icon={Send} loading={busy} onClick={submit} disabled={!form.content || !form.roleId || !form.confirm}>
        Colocar na fila
      </Button>
    </Section>
  );
}

export default function Announcements() {
  const { guild } = useGuild();
  const s = useSection('announcements');
  const [list, setList] = useState(null);

  const load = useCallback(() => api(`/guilds/${guild.id}/announcements`).then((d) => setList(d.announcements)).catch(() => setList([])), [guild.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  const cancel = async (id) => {
    await api(`/guilds/${guild.id}/announcements/${id}/cancel`, { method: 'POST' }).catch(() => null);
    load();
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Megaphone} title="Anúncios por DM" description="Crie e acompanhe envios em tempo real (também disponível com /anunciar)." />
      <div className="grid gap-5 xl:grid-cols-2">
        <Composer onCreated={load} />
        <div className="space-y-5">
          <Section title="Configuração">
            <Field label="Quem pode usar /anunciar" hint="Além de quem tem “Gerenciar servidor”">
              <RolePicker value={s.draft.managerRoles} onChange={(v) => s.set('managerRoles', v)} />
            </Field>
            <Field label="Intervalo entre DMs (segundos)" hint="Valores maiores reduzem risco de limite do Discord">
              <NumberInput min={1} max={60} value={s.draft.delaySeconds} onChange={(v) => s.set('delaySeconds', v)} />
            </Field>
          </Section>
          <Section title="Histórico" description="Atualiza sozinho a cada 4 segundos.">
            {list && !list.length && <Empty icon={Megaphone} title="Nenhum anúncio ainda" />}
            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {list?.map((a) => {
                  const done = a.sent + a.failed;
                  const pct = a.total ? Math.round((done / a.total) * 100) : a.status === 'done' ? 100 : 0;
                  const [label, tone] = STATUS[a.status] ?? [a.status, 'muted'];
                  return (
                    <motion.div key={a.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="rounded-xl border border-line bg-surface-2/60 p-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-muted">#{a.id}</span>
                        <p className="flex-1 truncate text-sm font-semibold">{a.title || a.content}</p>
                        <Badge tone={tone}>{label}</Badge>
                        {['queued', 'running'].includes(a.status) && (
                          <button onClick={() => cancel(a.id)} className="rounded-lg p-1 text-muted hover:bg-bad/10 hover:text-red-300" aria-label="Cancelar">
                            <X className="size-4" />
                          </button>
                        )}
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
                        <motion.div animate={{ width: `${pct}%` }} transition={spring} className="h-full bg-brand" />
                      </div>
                      <p className="mt-1.5 text-xs text-muted tabular-nums">
                        {done}/{a.total} • ✅ {a.sent} enviados • ❌ {a.failed} falharam (DM fechada)
                      </p>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </Section>
        </div>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
