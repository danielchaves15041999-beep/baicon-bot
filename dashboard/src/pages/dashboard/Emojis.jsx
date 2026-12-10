import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Smile, Download, Plus, Check } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { BotEmojiEditor } from './BotEmojis.jsx';
import { EmojiCreator } from './EmojiCreator.jsx';
import { Button, PageHeader, Section, Spinner, Tabs, cx, ease, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

export default function Emojis() {
  const { guild } = useGuild();
  const toast = useToast();
  const [pack, setPack] = useState(null);
  const [info, setInfo] = useState(null);
  const [cat, setCat] = useState('Todos');
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const s = useSection('appearance');

  useEffect(() => {
    fetch('/emojis/manifest.json')
      .then((r) => r.json())
      .then(setPack)
      .catch(() => setPack([]));
    api(`/guilds/${guild.id}/emojis`).then(setInfo).catch(() => setInfo({ installed: [], used: 0, limit: 50 }));
  }, [guild.id]);

  const categories = useMemo(() => ['Todos', ...new Set((pack ?? []).map((p) => p.category))], [pack]);
  const list = (pack ?? []).filter((p) => cat === 'Todos' || p.category === cat);
  const installed = new Set(info?.installed ?? []);
  const free = info ? info.limit - info.used : 0;

  const toggle = (name) => {
    if (installed.has(name)) return;
    setSelected((s) => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });
  };

  const install = async () => {
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/emojis`, { method: 'POST', body: { names: [...selected] } });
      const added = r.results.filter((x) => x.status === 'adicionado').length;
      const err = r.results.find((x) => x.status === 'erro');
      setInfo((i) => ({ ...i, installed: r.installed, used: r.used, limit: r.limit, server: r.server ?? i?.server }));
      setSelected(new Set());
      if (added) toast.ok(`${added} emoji(s) adicionados ao servidor!`);
      if (err) toast.error(`Alguns não entraram: ${err.error}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Smile} title="Emojis" description="Troque os emojis que o bot usa, crie emojis novos e adicione o pacote Baicon ao servidor.">
        {info && (
          <div className="text-right">
            <p className="label text-muted">Espaços de emoji</p>
            <p className="font-mono text-sm">
              <span className={free <= 5 ? 'text-warn' : 'text-brand'}>{info.used}</span> / {info.limit}
            </p>
          </div>
        )}
      </PageHeader>

      <Section title="Emojis do bot" description="Troque qualquer emoji que o bot usa — nas mensagens (moedas, reputação, call, loja, recrutamento…) e nos botões — por um emoji do servidor, um que você criou, outro do pacote ou um emoji comum. Vale só neste servidor.">
        <BotEmojiEditor pack={pack} value={s.draft.buttonEmojis ?? {}} onChange={(v) => s.set('buttonEmojis', v)} />
      </Section>
      <Section title="Criar emoji" description="Monte um emoji no estilo Baicon (símbolo + cor) ou envie uma imagem. Ele fica no bot (sem gastar espaço) ou no servidor (para os membros usarem).">
        <EmojiCreator info={info} onChange={(r) => setInfo((i) => ({ ...i, ...r }))} />
      </Section>


      <Section
        title={`Pacote Baicon • ${pack?.length ?? 0} emojis`}
        description="Clique para selecionar. Os que já estão no servidor aparecem marcados."
        action={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(list.filter((p) => !installed.has(p.name)).map((p) => p.name)))}>
              Selecionar visíveis
            </Button>
            {selected.size > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Limpar
              </Button>
            )}
          </div>
        }
      >
        <Tabs id="emoji-cat" value={cat} onChange={setCat} tabs={categories.map((c) => ({ value: c, label: c }))} />
        {!pack ? (
          <div className="grid place-items-center py-16">
            <Spinner />
          </div>
        ) : (
          <motion.div layout className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
            <AnimatePresence mode="popLayout">
              {list.map((p, i) => {
                const isIn = installed.has(p.name);
                const isSel = selected.has(p.name);
                return (
                  <motion.button
                    key={p.name}
                    layout
                    type="button"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    transition={{ ...spring, delay: Math.min(i, 24) * 0.012 }}
                    whileHover={{ y: -4 }}
                    onClick={() => toggle(p.name)}
                    className={cx(
                      'group relative flex flex-col items-center gap-2 rounded-md border bg-bg/60 px-2 pb-3 pt-7 transition-colors',
                      isSel ? 'border-brand shadow-hard' : isIn ? 'border-line opacity-70' : 'border-line hover:border-line-2',
                    )}
                  >
                    <motion.img src={`/emojis/${p.name}.png`} alt={p.label} width={56} height={56} className="size-14" whileHover={{ rotate: -8, scale: 1.12 }} transition={spring} />
                    <span className="w-full truncate text-center text-xs font-bold">{p.label}</span>
                    <span className="w-full truncate text-center font-mono text-[10px] text-muted">:{p.name}:</span>
                    {isIn && (
                      <span title="Já está no servidor" className="label absolute left-1.5 top-1.5 flex items-center gap-1 rounded-sm bg-ok px-1 py-0.5 !text-[9px] font-bold text-ink">
                        <Check className="size-3" strokeWidth={3} /> no server
                      </span>
                    )}
                    {isSel && (
                      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-sm bg-brand text-ink">
                        <Check className="size-3.5" strokeWidth={3} />
                      </motion.span>
                    )}
                    <a
                      href={`/emojis/${p.name}.png`}
                      download={`${p.name}.png`}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute bottom-1.5 right-1.5 rounded-sm p-1 text-muted opacity-0 transition hover:text-paper group-hover:opacity-100"
                      aria-label={`Baixar ${p.label}`}
                    >
                      <Download className="size-3.5" />
                    </a>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </Section>

      {createPortal(
      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={{ duration: 0.35, ease }}
            className={cx('fixed inset-x-0 z-50 mx-auto flex w-[min(94vw,640px)] items-center justify-between gap-3 rounded-lg border-2 border-paper bg-bg px-4 py-3 shadow-hard', s.dirty ? 'bottom-24' : 'bottom-5')}
          >
            <p className="label font-bold">
              {selected.size} selecionado(s){selected.size > free && <span className="ml-2 text-warn">• só cabem {free}</span>}
            </p>
            <Button size="sm" icon={Plus} loading={busy} onClick={install}>
              Adicionar ao servidor
            </Button>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
