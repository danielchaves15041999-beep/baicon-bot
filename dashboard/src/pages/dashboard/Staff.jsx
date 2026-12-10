import { useState } from 'react';
import { Link } from 'react-router';
import { Users, MessageSquare, Mic, ClipboardList, Magnet, Truck, BadgeCheck, Handshake, Send } from 'lucide-react';
import { motion } from 'motion/react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, ChannelMultiPicker, RolePicker } from '../../components/pickers.jsx';
import { Button, Field, NumberInput, PageHeader, Section, Toggle, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { RecruitSection, BoostSection, GoalsSection, HierarchySection, AbsenceSection } from './StaffPro.jsx';

/** Painel "Ranking da Staff" em imagem, que o bot atualiza sozinho. */
function RankingPanel({ s }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const r = s.draft.ranking;
  const publish = async () => {
    setBusy(true);
    try {
      await api(`/guilds/${guild.id}/ranking/post`, { method: 'POST' });
      toast.ok('Ranking publicado! Ele se atualiza sozinho.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Ranking da Staff (automático)" description="Uma imagem com Top Chat, Top Call e Top Rec/Mig, com botões para o Top 10 de cada área e das famílias. O bot edita a mesma mensagem sozinho.">
      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <Field label="Canal do ranking">
            <ChannelPicker value={r.channelId} onChange={(v) => s.set('ranking.channelId', v)} />
          </Field>
          <Field label="Atualizar a cada (minutos)">
            <NumberInput min={1} max={240} value={r.intervalMinutes} onChange={(v) => s.set('ranking.intervalMinutes', v)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={Send} loading={busy} onClick={publish} disabled={!r.channelId || s.dirty}>
              Publicar ranking
            </Button>
            <span className="text-xs text-muted">{s.dirty ? 'Salve antes de publicar.' : 'Ou use /mov painel no canal que quiser.'}</span>
          </div>
        </div>
        <img src="/ranking-preview.png" alt="Prévia do ranking" className="w-full rounded-md border border-line" />
      </div>
    </Section>
  );
}

const POINTS = [
  { key: 'message', label: 'Por mensagem', icon: MessageSquare },
  { key: 'voiceMinute', label: 'Por minuto em call', icon: Mic },
  { key: 'register', label: 'Por registro', icon: ClipboardList },
  { key: 'recruit', label: 'Por recrutamento', icon: Magnet },
  { key: 'migrate', label: 'Por migração', icon: Truck },
  { key: 'verify', label: 'Por verificação', icon: BadgeCheck },
  { key: 'partnership', label: 'Por parceria', icon: Handshake },
];

export default function Staff() {
  const s = useSection('staff');
  const d = s.draft;
  return (
    <div className="space-y-5">
      <PageHeader icon={Users} title="Staff e movimentação" description="Equipe, bônus em % de call, chat e recrutamento, recrutamento com escolha de cargos, hierarquia, ausências e a pontuação da movimentação." />

      <Section title="Equipe">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cargos de staff" hint="Podem usar /register, /recrutar, /migrar, /verificar, /mov…">
            <RolePicker value={d.staffRoles} onChange={(v) => s.set('staffRoles', v)} />
          </Field>
          <Field label="Cargos de administração" hint="Tudo da staff, mais: resetar dados e pontos, moderação sem limites e os comandos de administração (lockdown, raid, nuke, captcha…)">
            <RolePicker value={d.adminRoles} onChange={(v) => s.set('adminRoles', v)} />
          </Field>
        </div>
      </Section>

      <BoostSection s={s} />
      <RecruitSection s={s} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Migração">
          <Field label="Cargos dados ao migrar">
            <RolePicker value={d.migrate.roles} onChange={(v) => s.set('migrate.roles', v)} onlyAssignable placeholder="Nenhum" />
          </Field>
          <Field label="Canal de log">
            <ChannelPicker value={d.migrate.logChannelId} onChange={(v) => s.set('migrate.logChannelId', v)} placeholder="Log de Staff" />
          </Field>
        </Section>
        <Section title="Verificação por foto" description="Cargo de verificado, quem pode verificar, o painel “Pedir verificação” e os canais em que só verificado posta foto ficam na página própria.">
          <Button as={Link} to="../verificacao-foto" variant="secondary" icon={BadgeCheck}>
            Abrir Verificação por foto
          </Button>
        </Section>
      </div>

      <Section title="Pontuação da movimentação" description="Os pontos são recalculados na hora — mude os valores e o ranking do /mov se ajusta sozinho.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {POINTS.map((p, i) => (
            <motion.div key={p.key} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: i * 0.03 }} className="rounded-xl border border-line bg-surface-2/60 p-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-soft">
                <p.icon className="size-4 text-brand" /> {p.label}
              </p>
              <NumberInput min={0} max={10000} value={d.movement.points[p.key]} onChange={(v) => s.set(`movement.points.${p.key}`, v)} />
            </motion.div>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Mínimo de caracteres por mensagem">
            <NumberInput min={0} max={200} value={d.movement.minMessageLength} onChange={(v) => s.set('movement.minMessageLength', v)} />
          </Field>
          <Field label="Intervalo entre mensagens contadas (s)" hint="Evita farm de spam">
            <NumberInput min={0} max={600} value={d.movement.messageCooldown} onChange={(v) => s.set('movement.messageCooldown', v)} />
          </Field>
          <Field inline label="Ranking só de quem iniciou" hint="/mov iniciar">
            <Toggle checked={d.movement.onlyStarted} onChange={(v) => s.set('movement.onlyStarted', v)} />
          </Field>
        </div>
        <Field label="Canais que não contam mensagens">
          <ChannelMultiPicker value={d.movement.ignoredChannels} onChange={(v) => s.set('movement.ignoredChannels', v)} placeholder="Nenhum" />
        </Field>
      </Section>

      <GoalsSection s={s} />
      <div className="grid gap-5 xl:grid-cols-2">
        <HierarchySection s={s} />
        <AbsenceSection s={s} />
      </div>
      <RankingPanel s={s} />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
