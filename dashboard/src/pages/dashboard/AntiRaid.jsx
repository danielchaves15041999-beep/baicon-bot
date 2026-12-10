import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Siren, Lock, LockOpen, ShieldAlert, Biohazard } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Button, Field, NumberInput, PageHeader, Section, Select, StatusDot, Toggle, Empty, cx, ease } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const ACTIONS = [
  { value: 'lockdown', label: 'Trancar todos os canais' },
  { value: 'kick', label: 'Expulsar quem entrar' },
  { value: 'ban', label: 'Banir quem entrar' },
  { value: 'timeout', label: 'Castigar quem entrar' },
  { value: 'quarantine', label: 'Quarentena para quem entrar' },
  { value: 'alert', label: 'Só avisar a staff' },
];
const AGE_ACTIONS = ACTIONS.filter((a) => a.value !== 'lockdown');

export function useProtectionLive() {
  const { guild } = useGuild();
  const [live, setLive] = useState(null);
  const load = useCallback(() => api(`/guilds/${guild.id}/protection`).then(setLive).catch(() => setLive(null)), [guild.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);
  return { live, setLive, reload: load };
}

function LivePanel({ live, reload }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const raid = live?.status.raid;
  const lock = live?.status.lockdown;
  const act = async (key, path, body, ok) => {
    setBusy(key);
    try {
      await api(`/guilds/${guild.id}/protection/${path}`, { method: 'POST', body });
      toast.ok(ok);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
      <div className={cx('p-5 transition-colors', raid ? 'bg-bad/15' : 'bg-surface')}>
        <p className="label flex items-center gap-2 text-muted">
          <StatusDot on={!!raid} /> Modo anti-raid
        </p>
        <AnimatePresence mode="wait">
          <motion.p key={raid ? 'on' : 'off'} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.25, ease }} className={cx('display mt-3 text-3xl', raid && 'text-bad')}>
            {raid ? 'Raid ativo' : 'Tranquilo'}
          </motion.p>
        </AnimatePresence>
        <p className="mt-1 text-sm text-muted">{raid ? `Até ${new Date(raid.until).toLocaleTimeString('pt-BR')} • ${raid.caught} barrados` : 'Nenhum ataque em andamento.'}</p>
        <Button size="sm" className="mt-4" variant={raid ? 'secondary' : 'danger'} icon={Siren} loading={busy === 'raid'} onClick={() => act('raid', 'raid', { active: !raid }, raid ? 'Modo anti-raid encerrado.' : 'Modo anti-raid ativado!')}>
          {raid ? 'Encerrar raid' : 'Ativar agora'}
        </Button>
      </div>
      <div className={cx('p-5 transition-colors', lock ? 'bg-warn/10' : 'bg-surface')}>
        <p className="label flex items-center gap-2 text-muted">
          <StatusDot on={!!lock} /> Lockdown
        </p>
        <AnimatePresence mode="wait">
          <motion.p key={lock ? 'on' : 'off'} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.25, ease }} className={cx('display mt-3 text-3xl', lock && 'text-warn')}>
            {lock ? 'Trancado' : 'Aberto'}
          </motion.p>
        </AnimatePresence>
        <p className="mt-1 text-sm text-muted">{lock ? `${lock.saved?.length ?? 0} canais trancados • ${lock.reason}` : 'Todos os canais funcionando.'}</p>
        <Button size="sm" className="mt-4" variant="secondary" icon={lock ? LockOpen : Lock} loading={busy === 'lock'} onClick={() => act('lock', 'lockdown', { active: !lock }, lock ? 'Servidor destrancado.' : 'Servidor trancado.')}>
          {lock ? 'Destrancar' : 'Trancar servidor'}
        </Button>
      </div>
    </div>
  );
}

function Quarantined({ live, reload }) {
  const { guild } = useGuild();
  const toast = useToast();
  const release = async (id) => {
    try {
      const r = await api(`/guilds/${guild.id}/protection/unquarantine/${id}`, { method: 'POST' });
      toast.ok(`Liberado — ${r.restored ?? 0} cargo(s) devolvido(s).`);
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };
  if (!live) return null;
  if (!live.quarantined.length) return <Empty icon={Biohazard} title="Ninguém em quarentena">Use /quarentena, o menu de botão direito ou deixe o anti-raid mandar suspeitos para cá.</Empty>;
  return (
    <div className="divide-y divide-line rounded-md border border-line">
      {live.quarantined.map((q) => (
        <div key={q.userId} className="flex items-center gap-3 px-4 py-3">
          {q.user?.avatar ? <img src={q.user.avatar} alt="" className="size-8 rounded-sm" /> : <span className="size-8 rounded-sm bg-surface-3" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{q.user?.name ?? q.userId}</p>
            <p className="truncate text-xs text-muted">{q.reason}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => release(q.userId)}>
            Liberar
          </Button>
        </div>
      ))}
    </div>
  );
}

export default function AntiRaid() {
  const s = useSection('protection');
  const d = s.draft;
  const { live, reload } = useProtectionLive();
  return (
    <div className="space-y-5">
      <PageHeader icon={Siren} title="Anti-raid" description="Detecta entradas em massa e contas recém-criadas. Inclui controle ao vivo de raid, lockdown e quarentena." />
      <LivePanel live={live} reload={reload} />

      <Section title="Detecção de raid" action={<Toggle checked={d.antiRaid.enabled} onChange={(v) => s.set('antiRaid.enabled', v)} label="Ativar anti-raid" />}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Entradas">
            <NumberInput min={3} max={100} value={d.antiRaid.joins} onChange={(v) => s.set('antiRaid.joins', v)} />
          </Field>
          <Field label="Em segundos">
            <NumberInput min={3} max={300} value={d.antiRaid.seconds} onChange={(v) => s.set('antiRaid.seconds', v)} />
          </Field>
          <Field label="Durante o raid">
            <Select value={d.antiRaid.action} onChange={(v) => s.set('antiRaid.action', v)} options={ACTIONS} />
          </Field>
          <Field label="Duração (min)">
            <NumberInput min={1} max={1440} value={d.antiRaid.durationMinutes} onChange={(v) => s.set('antiRaid.durationMinutes', v)} />
          </Field>
        </div>
        <p className="text-sm text-muted">
          Se <b className="text-paper">{d.antiRaid.joins}</b> pessoas entrarem em <b className="text-paper">{d.antiRaid.seconds}s</b>, o modo anti-raid liga por <b className="text-paper">{d.antiRaid.durationMinutes} min</b> e a ação escolhida é aplicada.
        </p>
      </Section>

      <Section title="Contas novas" description="Barra contas criadas há poucos dias — a maioria das contas de raid e spam é recém-criada." action={<Toggle checked={d.accountAge.enabled} onChange={(v) => s.set('accountAge.enabled', v)} label="Ativar filtro de contas novas" />}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Idade mínima (dias)">
            <NumberInput min={1} max={365} value={d.accountAge.minDays} onChange={(v) => s.set('accountAge.minDays', v)} />
          </Field>
          <Field label="Ação">
            <Select value={d.accountAge.action} onChange={(v) => s.set('accountAge.action', v)} options={AGE_ACTIONS} />
          </Field>
          <Field label="Castigo (min)">
            <NumberInput min={1} max={40320} value={d.accountAge.timeoutMinutes} onChange={(v) => s.set('accountAge.timeoutMinutes', v)} disabled={d.accountAge.action !== 'timeout'} />
          </Field>
        </div>
      </Section>

      <Section title="Alertas e quarentena" description="Para onde vão os avisos de raid/nuke e qual cargo isola suspeitos.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Canal de alertas" hint="Vazio = log de moderação">
            <ChannelPicker value={d.alertChannelId} onChange={(v) => s.set('alertChannelId', v)} />
          </Field>
          <Field label="Cargo mencionado nos alertas">
            <RoleSinglePicker value={d.alertRoleId} onChange={(v) => s.set('alertRoleId', v)} />
          </Field>
          <Field label="Cargo de quarentena" hint="Vazio = criado na primeira vez">
            <RoleSinglePicker value={d.quarantineRoleId} onChange={(v) => s.set('quarantineRoleId', v)} onlyAssignable />
          </Field>
        </div>
      </Section>

      <Section title="Em quarentena agora" action={<ShieldAlert className="size-4 text-muted" />}>
        <Quarantined live={live} reload={reload} />
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
