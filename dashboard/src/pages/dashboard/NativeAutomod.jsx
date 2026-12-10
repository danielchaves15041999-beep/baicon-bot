import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bot, RefreshCw } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { Badge, Button, Field, NumberInput, PageHeader, Section, TagInput, Toggle, ease } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const TONE = { criada: 'brand', atualizada: 'ok', desativada: 'muted', desligada: 'muted', erro: 'bad' };

export default function NativeAutomod() {
  const { guild } = useGuild();
  const toast = useToast();
  const s = useSection('protection');
  const a = s.draft.nativeAutomod;
  const [results, setResults] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await api(`/guilds/${guild.id}/protection/automod-sync`, { method: 'POST' });
      setResults(r.results);
      toast.ok('Regras sincronizadas com o Discord.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Bot} title="AutoMod nativo" description="Usa o AutoMod do próprio Discord: a mensagem é bloqueada antes de aparecer, mesmo se o bot estiver offline.">
        <div className="flex items-center gap-3">
          <span className="label text-muted">{a.enabled ? 'Ligado' : 'Desligado'}</span>
          <Toggle checked={a.enabled} onChange={(v) => s.set('nativeAutomod.enabled', v)} label="Ativar AutoMod nativo" />
        </div>
      </PageHeader>

      <motion.div animate={{ opacity: a.enabled ? 1 : 0.45 }} className="space-y-5">
        <Section title="Regras">
          <Field inline label="Palavrões, conteúdo sexual e ofensas" hint="Listas prontas mantidas pelo Discord">
            <Toggle checked={a.presets} onChange={(v) => s.set('nativeAutomod.presets', v)} />
          </Field>
          <Field inline label="Spam" hint="Detector de spam do Discord">
            <Toggle checked={a.spam} onChange={(v) => s.set('nativeAutomod.spam', v)} />
          </Field>
          <Field label="Máximo de menções por mensagem" hint="0 = desligado. Inclui proteção contra raid de menções.">
            <NumberInput min={0} max={50} value={a.mentionLimit} onChange={(v) => s.set('nativeAutomod.mentionLimit', v)} className="max-w-40" />
          </Field>
          <Field label="Palavras bloqueadas" hint="Aceita curingas do Discord, ex.: *palavra*">
            <TagInput value={a.keywords} onChange={(v) => s.set('nativeAutomod.keywords', v)} placeholder="Digite e pressione Enter" />
          </Field>
        </Section>
      </motion.div>

      <Section title="Aplicar no Discord" description="Salve as alterações e sincronize — as regras aparecem em Configurações do servidor → AutoMod.">
        <Button icon={RefreshCw} loading={syncing} disabled={s.dirty} onClick={sync}>
          {s.dirty ? 'Salve antes de sincronizar' : 'Sincronizar agora'}
        </Button>
        <AnimatePresence>
          {results && (
            <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} transition={{ duration: 0.35, ease }} className="divide-y divide-line overflow-hidden rounded-md border border-line">
              {results.map((r, i) => (
                <motion.li key={r.rule} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span>
                    {r.rule}
                    {r.error && <span className="block text-xs text-bad">{r.error}</span>}
                  </span>
                  <Badge tone={TONE[r.status] ?? 'muted'}>{r.status}</Badge>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
