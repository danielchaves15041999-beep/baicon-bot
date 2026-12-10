import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, Save } from 'lucide-react';
import { api, setIn } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Button } from '../../components/ui.jsx';

const GuildCtx = createContext(null);
export const GuildProvider = GuildCtx.Provider;
export const useGuild = () => useContext(GuildCtx);

/** Carrega os dados do servidor (canais, cargos, configuração…) */
export function useGuildData(guildId) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api(`/guilds/${guildId}`));
    } catch (err) {
      setError(err);
    }
  }, [guildId]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  return { data, setData, error, reload: load };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Rascunho editável de uma seção da configuração, com salvar/descartar.
 * const { draft, set, dirty, save, reset, saving } = useSection('moderation')
 */
export function useSection(section) {
  const { guild, config, setConfig } = useGuild();
  const toast = useToast();
  const original = config[section];
  const [draft, setDraft] = useState(() => structuredClone(original));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(structuredClone(original));
  }, [original]);

  const set = useCallback((path, value) => setDraft((d) => setIn(d, path, value)), []);
  const reset = useCallback(() => setDraft(structuredClone(original)), [original]);
  const save = useCallback(async () => {
    setSaving(true);
    try {
      const res = await api(`/guilds/${guild.id}/config/${section}`, { method: 'PUT', body: draft });
      setConfig(res.config);
      toast.ok('Alterações salvas! O bot já está usando a nova configuração.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }, [guild.id, section, draft, setConfig, toast]);

  return { draft, set, setDraft, dirty: !same(draft, original), save, reset, saving };
}

/** Barra flutuante "você tem alterações não salvas" */
export function SaveBar({ dirty, onSave, onReset, saving }) {
  // portal no <body>: o `filter` da transição de página quebraria o position: fixed
  return createPortal(
    <AnimatePresence>
      {dirty && (
        <motion.div
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="fixed inset-x-0 bottom-5 z-50 mx-auto flex w-[min(94vw,700px)] items-center justify-between gap-3 rounded-lg border-2 border-paper bg-bg px-4 py-3 shadow-hard"
        >
          <p className="label flex items-center font-bold text-paper">
            <motion.span animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 1, repeat: Infinity }} className="mr-2.5 inline-block size-2 bg-brand" />
            Alterações não salvas
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onReset} disabled={saving}>
              Descartar
            </Button>
            <Button size="sm" icon={Save} onClick={onSave} loading={saving}>
              Salvar
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
