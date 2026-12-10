import { Shield } from 'lucide-react';
import { useSection, SaveBar } from './GuildContext.jsx';
import { RolePicker, RoleSinglePicker, UserIdList } from '../../components/pickers.jsx';
import { Field, NumberInput, PageHeader, Section, Select, Toggle } from '../../components/ui.jsx';
import { ModPermissionTable } from './ModRoles.jsx';

export default function Moderation() {
  const s = useSection('moderation');
  const d = s.draft;
  return (
    <div className="space-y-5">
      <PageHeader icon={Shield} title="Moderação" description="O que cada cargo pode usar (ban, castigo, mute, nuke…), limites, mute, advertências e blacklist." />

      <Section title="Equipe e comportamento">
        <Field label="Cargos com acesso total" hint="Usam todos os comandos de moderação, sem limites. Para escolher comando por comando, use a tabela abaixo.">
          <RolePicker value={d.modRoles} onChange={(v) => s.set('modRoles', v)} placeholder="Nenhum" />
        </Field>
        <Field label="Cargo de mute" hint="Vazio = o bot cria um cargo “Mutado” automaticamente no primeiro /mute.">
          <RoleSinglePicker value={d.muteRoleId} onChange={(v) => s.set('muteRoleId', v)} onlyAssignable />
        </Field>
        <div className="grid gap-3 md:grid-cols-2">
          <Field inline label="Avisar por DM" hint="Envia ao membro o motivo e a duração da punição.">
            <Toggle checked={d.dmOnPunish} onChange={(v) => s.set('dmOnPunish', v)} />
          </Field>
          <Field inline label="Motivo obrigatório" hint="Ban, kick, castigo e mute exigem um motivo.">
            <Toggle checked={d.requireReason} onChange={(v) => s.set('requireReason', v)} />
          </Field>
        </div>
      </Section>

      <ModPermissionTable s={s} />

      <Section title="Advertências com escalada" description="Cada advertência dá o cargo do nível correspondente; ao atingir o limite, a punição é aplicada sozinha.">
        <Field label="Cargos por nível (em ordem: 1ª, 2ª, 3ª…)">
          <RolePicker value={d.advertence.roles} onChange={(v) => s.set('advertence.roles', v)} onlyAssignable placeholder="Opcional" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Limite de advertências" hint="0 = sem punição automática">
            <NumberInput min={0} max={20} value={d.advertence.max} onChange={(v) => s.set('advertence.max', v)} />
          </Field>
          <Field label="Ao atingir o limite">
            <Select
              value={d.advertence.action}
              onChange={(v) => s.set('advertence.action', v)}
              options={[
                { value: 'ban', label: 'Banir' },
                { value: 'kick', label: 'Expulsar' },
                { value: 'timeout', label: 'Castigar (timeout)' },
                { value: 'none', label: 'Nada' },
              ]}
            />
          </Field>
          <Field label="Duração do castigo (min)">
            <NumberInput min={1} max={40320} value={d.advertence.timeoutMinutes} onChange={(v) => s.set('advertence.timeoutMinutes', v)} disabled={d.advertence.action !== 'timeout'} />
          </Field>
        </div>
      </Section>

      <Section title="Blacklist" description="Quem está aqui é banido de novo se entrar e é ignorado pelo /unbanall.">
        <UserIdList value={d.blacklist} onChange={(v) => s.set('blacklist', v)} />
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
