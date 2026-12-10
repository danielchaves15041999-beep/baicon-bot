import { motion } from 'motion/react';
import { Radiation } from 'lucide-react';
import { useSection, SaveBar } from './GuildContext.jsx';
import { RolePicker, UserIdList } from '../../components/pickers.jsx';
import { Field, NumberInput, PageHeader, Section, Select, Toggle, ease } from '../../components/ui.jsx';

const LIMITS = [
  ['channelDelete', 'Canais apagados'],
  ['roleDelete', 'Cargos apagados'],
  ['ban', 'Banimentos'],
  ['kick', 'Expulsões'],
  ['channelCreate', 'Canais criados'],
  ['roleCreate', 'Cargos criados'],
  ['webhookCreate', 'Webhooks criados'],
];

export default function AntiNuke() {
  const s = useSection('protection');
  const n = s.draft.antiNuke;
  return (
    <div className="space-y-5">
      <PageHeader icon={Radiation} title="Anti-nuke" description="Protege contra admins ou bots que tentam destruir o servidor. Lê o registro de auditoria em tempo real.">
        <div className="flex items-center gap-3">
          <span className="label text-muted">{n.enabled ? 'Ligado' : 'Desligado'}</span>
          <Toggle checked={n.enabled} onChange={(v) => s.set('antiNuke.enabled', v)} label="Ativar anti-nuke" />
        </div>
      </PageHeader>

      <motion.div animate={{ opacity: n.enabled ? 1 : 0.45 }} className="space-y-5">
        <Section title="Limites" description={`Quem passar de um limite dentro de ${n.seconds}s é punido na hora. 0 = não monitorar.`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {LIMITS.map(([key, label], i) => (
              <motion.div key={key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease, delay: i * 0.03 }} className="rounded-md border border-line bg-bg/60 p-3">
                <p className="label mb-2 text-muted">{label}</p>
                <NumberInput min={0} max={100} value={n[key]} onChange={(v) => s.set(`antiNuke.${key}`, v)} />
              </motion.div>
            ))}
            <div className="rounded-md border border-brand/40 bg-brand/5 p-3">
              <p className="label mb-2 text-brand">Janela (segundos)</p>
              <NumberInput min={5} max={600} value={n.seconds} onChange={(v) => s.set('antiNuke.seconds', v)} />
            </div>
          </div>
          <Field label="Punição">
            <Select
              value={n.punishment}
              onChange={(v) => s.set('antiNuke.punishment', v)}
              options={[
                { value: 'strip', label: 'Remover todos os cargos (recomendado)' },
                { value: 'kick', label: 'Expulsar' },
                { value: 'ban', label: 'Banir' },
              ]}
            />
          </Field>
        </Section>

        <Section title="Bloqueios extras">
          <Field inline label="Bloquear bots desconhecidos" hint="Bot adicionado por quem não está na whitelist é removido na hora.">
            <Toggle checked={n.blockBots} onChange={(v) => s.set('antiNuke.blockBots', v)} />
          </Field>
          <Field inline label="Bloquear permissões perigosas" hint="Dar Administrador, Gerenciar cargos/canais, Banir… a um cargo ou membro é revertido e o autor punido.">
            <Toggle checked={n.blockDangerousPerms} onChange={(v) => s.set('antiNuke.blockDangerousPerms', v)} />
          </Field>
        </Section>
      </motion.div>

      <Section title="Whitelist" description="O dono do servidor e o próprio bot já são confiáveis. Quem estiver aqui também é ignorado pelo anti-nuke.">
        <Field label="Cargos confiáveis">
          <RolePicker value={s.draft.whitelistRoles} onChange={(v) => s.set('whitelistRoles', v)} placeholder="Nenhum" />
        </Field>
        <Field label="Usuários confiáveis">
          <UserIdList tone="brand" value={s.draft.whitelistUsers} onChange={(v) => s.set('whitelistUsers', v)} empty="Ninguém além do dono." />
        </Field>
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
