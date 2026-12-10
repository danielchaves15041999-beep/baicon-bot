import { AnimatePresence, motion } from 'motion/react';
import { ListFilter } from 'lucide-react';
import { useSection, SaveBar } from './GuildContext.jsx';
import { RolePicker, ChannelMultiPicker } from '../../components/pickers.jsx';
import { Field, NumberInput, PageHeader, Section, Select, TagInput, Toggle, ease } from '../../components/ui.jsx';

/** Linha de filtro: interruptor + campos que aparecem quando ligado. */
function FilterRow({ title, hint, on, onToggle, children }) {
  return (
    <div className="rounded-md border border-line bg-bg/60">
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div>
          <p className="text-sm font-bold">{title}</p>
          <p className="mt-0.5 text-xs text-muted">{hint}</p>
        </div>
        <Toggle checked={on} onChange={onToggle} label={title} />
      </div>
      <AnimatePresence initial={false}>
        {on && children && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
            <div className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Automod() {
  const s = useSection('automod');
  const d = s.draft;
  return (
    <div className="space-y-5">
      <PageHeader icon={ListFilter} title="Filtros de chat" description="Apagam (e podem castigar) mensagens problemáticas na hora. Quem tem “Gerenciar mensagens” e os níveis VIP com “Filtros de chat não pegam” nunca são afetados.">
        <div className="flex items-center gap-3">
          <span className="label text-muted">{d.enabled ? 'Ligado' : 'Desligado'}</span>
          <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar filtros" />
        </div>
      </PageHeader>

      <motion.div animate={{ opacity: d.enabled ? 1 : 0.45 }} className="space-y-5">
        <Section title="Filtros">
          <FilterRow title="Anti-spam" hint="Muitas mensagens em pouco tempo" on={d.antiSpam} onToggle={(v) => s.set('antiSpam', v)}>
            <Field label="Mensagens">
              <NumberInput min={2} max={30} value={d.spamMessages} onChange={(v) => s.set('spamMessages', v)} />
            </Field>
            <Field label="Em segundos">
              <NumberInput min={1} max={60} value={d.spamSeconds} onChange={(v) => s.set('spamSeconds', v)} />
            </Field>
          </FilterRow>
          <FilterRow title="Mensagens repetidas" hint="A mesma mensagem enviada várias vezes seguidas" on={d.repeatFilter} onToggle={(v) => s.set('repeatFilter', v)}>
            <Field label="Repetições permitidas antes de apagar">
              <NumberInput min={2} max={10} value={d.repeatCount} onChange={(v) => s.set('repeatCount', v)} />
            </Field>
          </FilterRow>
          <FilterRow title="Convites" hint="discord.gg/… de outros servidores" on={d.antiInvite} onToggle={(v) => s.set('antiInvite', v)} />
          <FilterRow title="Links" hint="Bloqueia links, exceto os domínios liberados" on={d.antiLink} onToggle={(v) => s.set('antiLink', v)}>
            <Field label="Domínios liberados" hint="Enter para adicionar" className="sm:col-span-2">
              <TagInput value={d.allowedDomains} onChange={(v) => s.set('allowedDomains', v)} placeholder="ex.: youtube.com" />
            </Field>
          </FilterRow>
          <FilterRow title="Menções em massa" hint="Muitas pessoas/cargos marcados numa mensagem" on={d.antiMassMention} onToggle={(v) => s.set('antiMassMention', v)}>
            <Field label="Máximo de menções">
              <NumberInput min={1} max={50} value={d.mentionLimit} onChange={(v) => s.set('mentionLimit', v)} />
            </Field>
          </FilterRow>
          <FilterRow title="CAPS LOCK" hint="Mensagens quase todas em maiúsculas" on={d.capsFilter} onToggle={(v) => s.set('capsFilter', v)}>
            <Field label="% de maiúsculas">
              <NumberInput min={30} max={100} value={d.capsPercent} onChange={(v) => s.set('capsPercent', v)} />
            </Field>
            <Field label="Só em mensagens com pelo menos (letras)">
              <NumberInput min={4} max={200} value={d.capsMinLength} onChange={(v) => s.set('capsMinLength', v)} />
            </Field>
          </FilterRow>
          <FilterRow title="Flood de emojis" hint="Emojis demais numa mensagem" on={d.emojiFilter} onToggle={(v) => s.set('emojiFilter', v)}>
            <Field label="Máximo de emojis">
              <NumberInput min={1} max={100} value={d.emojiLimit} onChange={(v) => s.set('emojiLimit', v)} />
            </Field>
          </FilterRow>
          <FilterRow title="Flood de linhas" hint="Mensagens com quebras de linha demais" on={d.linesFilter} onToggle={(v) => s.set('linesFilter', v)}>
            <Field label="Máximo de linhas">
              <NumberInput min={3} max={100} value={d.linesLimit} onChange={(v) => s.set('linesLimit', v)} />
            </Field>
          </FilterRow>
          <Field label="Palavras proibidas" hint="Ignora acentos e maiúsculas">
            <TagInput value={d.badWords} onChange={(v) => s.set('badWords', v)} placeholder="Digite e pressione Enter" />
          </Field>
        </Section>

        <Section title="Punição e exceções">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Ação">
              <Select
                value={d.action}
                onChange={(v) => s.set('action', v)}
                options={[
                  { value: 'delete', label: 'Apagar a mensagem' },
                  { value: 'timeout', label: 'Apagar + castigar' },
                ]}
              />
            </Field>
            <Field label="Castigo (minutos)">
              <NumberInput min={1} max={40320} value={d.timeoutMinutes} onChange={(v) => s.set('timeoutMinutes', v)} disabled={d.action !== 'timeout'} />
            </Field>
          </div>
          <Field label="Cargos ignorados">
            <RolePicker value={d.ignoredRoles} onChange={(v) => s.set('ignoredRoles', v)} placeholder="Nenhum" />
          </Field>
          <Field label="Canais ignorados">
            <ChannelMultiPicker kind="any" value={d.ignoredChannels} onChange={(v) => s.set('ignoredChannels', v)} placeholder="Nenhum" />
          </Field>
        </Section>
      </motion.div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
