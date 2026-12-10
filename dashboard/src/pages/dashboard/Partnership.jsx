import { Handshake } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Field, PageHeader, Section, Textarea, Toggle } from '../../components/ui.jsx';

const VARS = ['{server}', '{invite}', '{representative}', '{description}', '{staff}'];

export default function Partnership() {
  const { config } = useGuild();
  const s = useSection('partnership');
  const d = s.draft;
  const preview = d.template
    .replace('{server}', 'Servidor Exemplo')
    .replace('{invite}', 'https://discord.gg/exemplo')
    .replace('{representative}', '@Representante')
    .replace('{description}', 'Uma comunidade incrível de jogos e amizades.')
    .replace('{staff}', '@Você');
  return (
    <div className="space-y-5">
      <PageHeader icon={Handshake} title="Parcerias" description="/parceria abre um formulário (com seletor de usuário) e publica usando o modelo abaixo.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar parcerias" />
      </PageHeader>
      <Section title="Onde e quem">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Canal de parcerias">
            <ChannelPicker value={d.channelId} onChange={(v) => s.set('channelId', v)} />
          </Field>
          <Field label="Cargos que fecham parcerias">
            <RolePicker value={d.managerRoles} onChange={(v) => s.set('managerRoles', v)} />
          </Field>
          <Field label="Cargo mencionado" hint="Ex.: @Parcerias (opcional)">
            <RoleSinglePicker value={d.pingRoleId} onChange={(v) => s.set('pingRoleId', v)} />
          </Field>
        </div>
      </Section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Modelo da mensagem">
          <Textarea rows={8} value={d.template} maxLength={2000} onChange={(e) => s.set('template', e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {VARS.map((v) => (
              <button key={v} type="button" onClick={() => s.set('template', `${d.template}${v}`)} className="rounded-lg border border-line-2 bg-surface-3 px-2 py-0.5 font-mono text-xs text-brand hover:border-brand">
                {v}
              </button>
            ))}
          </div>
        </Section>
        <Section title="Pré-visualização">
          <div className="whitespace-pre-wrap rounded-xl bg-[#2b2d31] p-4 text-sm text-soft" style={{ borderLeft: `4px solid ${config.appearance.accentColor}` }}>
            {preview.replace(/\*\*(.+?)\*\*/g, '$1')}
          </div>
        </Section>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
