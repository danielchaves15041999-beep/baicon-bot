import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Search, X, ChevronDown } from 'lucide-react';
import { useGuild } from '../pages/dashboard/GuildContext.jsx';
import { api } from '../lib/api.js';
import { cx, spring } from './ui.jsx';

// Um seletor de emoji para o painel inteiro: emojis do servidor, os criados no painel (bot),
// o pacote Baicon e emojis comuns. O valor salvo é '<:nome:id>', 'bc:chave' ou o emoji unicode.

const CUSTOM_RE = /^<(a?):(\w{2,32}):(\d{17,20})>$/;
const cdn = (id, animated, size = 64) => `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}?size=${size}`;

/** Mostra o emoji de um valor salvo ('bc:x', '<:nome:id>' ou unicode). */
export function EmojiGlyph({ value, size = 22, className }) {
  if (!value) return null;
  if (value.startsWith('bc:')) return <img src={`/emojis/bc_${value.slice(3)}.png`} alt="" className={className} style={{ width: size, height: size }} />;
  const m = CUSTOM_RE.exec(value);
  if (m) return <img src={cdn(m[3], m[1])} alt="" className={className} style={{ width: size, height: size }} />;
  return (
    <span className={className} style={{ fontSize: size * 0.85, lineHeight: 1 }}>
      {value}
    </span>
  );
}

/** Para listas nativas (<select>), que só mostram texto: só o emoji comum aparece. */
export const plainEmoji = (value) => (value && !value.startsWith('bc:') && !CUSTOM_RE.test(value) ? value : '');

export const isEmojiValue = (v) => !!v && (v.startsWith('bc:') || CUSTOM_RE.test(v) || (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(v) && v.length <= 16));

// ── biblioteca (carregada uma vez por servidor) ──
let packPromise = null;
const libCache = new Map(); // id do servidor → promessa (vários seletores na mesma página fazem um pedido só)

export function useEmojiLibrary() {
  const { guild } = useGuild();
  const [lib, setLib] = useState(null);
  const load = useCallback(
    (force = false) => {
      packPromise ??= fetch('/emojis/manifest.json')
        .then((r) => r.json())
        .catch(() => []);
      // guarda por 1 minuto: emojis novos do servidor aparecem ao trocar de página
      const hit = libCache.get(guild.id);
      if (force || !hit || Date.now() - hit.at > 60_000)
        libCache.set(guild.id, {
          at: Date.now(),
          p: Promise.all([packPromise, api(`/guilds/${guild.id}/emojis`).catch(() => ({ custom: [], server: [] }))]).then(([pack, info]) => ({
            pack,
            custom: info.custom ?? [],
            server: (info.server ?? []).filter((e) => !e.name.startsWith('bc_')),
          })),
        });
      let alive = true;
      libCache.get(guild.id).p.then((v) => alive && setLib(v));
      return () => (alive = false);
    },
    [guild.id],
  );
  useEffect(() => load(), [load]);
  return { lib, reload: () => load(true) };
}

const COMMON = [
  '😀', '😂', '🥰', '😍', '😎', '🥳', '😇', '🤩', '😈', '👀', '🔥', '✨', '⭐', '🌟', '💫', '⚡', '💥', '💯', '✅', '❌', '⚠️', '🚨', '🔔', '📢',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💕', '💌', '💎', '👑', '🏆', '🥇', '🥈', '🥉', '🎖️', '🏅', '🎁', '🎉', '🎊', '🎈', '🎀',
  '🛟', '🎫', '🎟️', '📩', '📨', '📬', '📝', '📋', '📌', '📎', '🔗', '🔒', '🔓', '🔑', '🛡️', '⚙️', '🔧', '🧰', '💼', '💰', '🪙', '💸', '🛒', '🛍️',
  '🤝', '🙋', '👋', '👍', '👎', '🙏', '💪', '🫶', '👤', '👥', '🏠', '🏡', '👨‍👩‍👧', '🦋', '🌸', '🌹', '🍀', '🌙', '☀️', '🌈', '❄️', '🌊', '🍕', '☕',
  '🎮', '🎧', '🎵', '🎤', '📸', '📷', '🎥', '📺', '💻', '📱', '🖼️', '🎨', '✏️', '📚', '🚀', '🛸', '🐱', '🐶', '🦊', '🐼', '🐸', '🦄', '🐉', '👻',
];

const TABS = [
  ['server', 'Servidor'],
  ['custom', 'Meus'],
  ['pack', 'Baicon'],
  ['common', 'Comuns'],
];

function Grid({ items, value, onPick }) {
  if (!items.length) return <p className="px-2 py-8 text-center text-sm text-muted">Nada por aqui.</p>;
  return (
    <div className="grid grid-cols-8 gap-1">
      {items.map((it) => (
        <motion.button
          key={it.value}
          type="button"
          title={it.title}
          whileHover={{ scale: 1.18 }}
          transition={spring}
          onClick={() => onPick(it.value)}
          className={cx('grid aspect-square place-items-center rounded-sm border', value === it.value ? 'border-brand bg-brand/15' : 'border-transparent hover:border-line-2 hover:bg-surface-3')}
        >
          <EmojiGlyph value={it.value} size={26} />
        </motion.button>
      ))}
    </div>
  );
}

/**
 * Campo de emoji. Clique para escolher entre os emojis do servidor, os seus, o pacote Baicon e os comuns.
 * <EmojiPicker value={t.emoji} onChange={(v) => set('emoji', v)} />
 */
export function EmojiPicker({ value, onChange, allowEmpty = false, size = 'md', className, title = 'Escolher emoji' }) {
  const { lib } = useEmojiLibrary();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('server');
  const [q, setQ] = useState('');
  const [paste, setPaste] = useState('');
  const [pos, setPos] = useState(null);
  const anchor = useRef(null);
  const panel = useRef(null);

  // abre na aba que faz sentido (a do valor atual, ou o servidor se tiver emojis)
  const openPicker = () => {
    if (!open) {
      const t = value?.startsWith('bc:') ? 'pack' : CUSTOM_RE.test(value ?? '') ? (lib?.custom.some((e) => value.includes(e.id)) ? 'custom' : 'server') : value ? 'common' : lib?.server.length ? 'server' : 'pack';
      setTab(t);
      setQ('');
      setPaste('');
    }
    setOpen((o) => !o);
  };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const w = Math.min(344, window.innerWidth - 16);
      const h = 384;
      const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
      const vh = window.innerHeight;
      // embaixo se couber, senão em cima; se não couber em nenhum, encosta na borda da tela
      const top = vh - r.bottom >= h + 12 ? r.bottom + 6 : r.top >= h + 12 ? r.top - h - 6 : Math.max(8, vh - h - 8);
      setPos({ left, top, width: w });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => !panel.current?.contains(e.target) && !anchor.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items = useMemo(() => {
    if (!lib) return [];
    const term = q.trim().toLowerCase().replace(/:/g, '');
    const match = (s) => !term || String(s).toLowerCase().includes(term);
    if (tab === 'server') return lib.server.filter((e) => match(e.name)).map((e) => ({ value: `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`, title: `:${e.name}:` }));
    if (tab === 'custom') return lib.custom.filter((e) => match(e.label ?? e.name)).map((e) => ({ value: `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`, title: `:${e.label ?? e.name}:` }));
    if (tab === 'pack') return lib.pack.filter((p) => match(p.label) || match(p.key)).map((p) => ({ value: `bc:${p.key}`, title: p.label }));
    return COMMON.map((e) => ({ value: e, title: e }));
  }, [lib, tab, q]);

  const pick = (v) => {
    onChange(v);
    setOpen(false);
  };
  const pasteOk = isEmojiValue(paste.trim());

  const sizes = { sm: 'h-9 w-12', md: 'h-11 w-16', lg: 'h-14 w-20' };
  return (
    <>
      <button
        ref={anchor}
        type="button"
        title={title}
        aria-label={title}
        onClick={openPicker}
        className={cx('group relative flex items-center justify-center gap-1 rounded-md border bg-bg transition-colors', open ? 'border-brand shadow-[3px_3px_0_0_var(--color-brand)]' : 'border-line-2 hover:border-paper', sizes[size], className)}
      >
        {value ? <EmojiGlyph value={value} size={size === 'sm' ? 20 : size === 'lg' ? 30 : 24} /> : <span className="text-lg text-muted">+</span>}
        <ChevronDown className="absolute bottom-0.5 right-0.5 size-3 text-muted opacity-0 transition group-hover:opacity-100" />
      </button>
      {createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div
              ref={panel}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              style={{ left: pos.left, top: pos.top, width: pos.width }}
              className="fixed z-[70] flex h-[384px] flex-col overflow-hidden rounded-md border-2 border-paper bg-surface shadow-hard"
            >
              <div className="flex border-b border-line">
                {TABS.map(([id, name]) => {
                  const count = id === 'server' ? lib?.server.length : id === 'custom' ? lib?.custom.length : id === 'pack' ? lib?.pack.length : COMMON.length;
                  return (
                    <button key={id} type="button" onClick={() => setTab(id)} className={cx('relative flex-1 px-1 py-2.5 text-[11px] font-bold uppercase tracking-wide transition-colors', tab === id ? 'text-paper' : 'text-muted hover:text-paper')}>
                      {name}
                      <span className="ml-1 font-mono text-[10px] text-muted">{count ?? ''}</span>
                      {tab === id && <motion.span layoutId="emoji-tab" transition={spring} className="absolute inset-x-2 bottom-0 h-0.5 bg-brand" />}
                    </button>
                  );
                })}
              </div>
              {tab !== 'common' && (
                <div className="flex items-center gap-2 border-b border-line px-3">
                  <Search className="size-4 text-muted" />
                  <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pelo nome…" className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60" />
                </div>
              )}
              <div className="flex-1 overflow-y-auto p-2">
                {!lib ? (
                  <p className="py-10 text-center text-sm text-muted">Carregando…</p>
                ) : tab === 'server' && !lib.server.length ? (
                  <p className="px-3 py-8 text-center text-sm text-muted">Este servidor ainda não tem emojis. Adicione em Configurações do servidor → Emoji, ou crie um em Painel → Emojis.</p>
                ) : tab === 'custom' && !lib.custom.length ? (
                  <p className="px-3 py-8 text-center text-sm text-muted">Você ainda não criou emojis. Crie em Painel → Emojis → Criar emoji (ficam no bot, sem gastar espaço do servidor).</p>
                ) : (
                  <Grid items={items} value={value} onPick={pick} />
                )}
              </div>
              <div className="flex items-center gap-2 border-t border-line p-2">
                <input
                  value={paste}
                  onChange={(e) => setPaste(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && pasteOk && (e.preventDefault(), pick(paste.trim()))}
                  placeholder="Colar <:nome:id> ou 💖"
                  className="h-9 min-w-0 flex-1 rounded-sm border border-line-2 bg-bg px-2.5 font-mono text-xs outline-none focus:border-brand"
                />
                {paste && <EmojiGlyph value={paste.trim()} size={22} />}
                <button type="button" disabled={!pasteOk} onClick={() => pick(paste.trim())} className="h-9 rounded-sm bg-brand px-3 text-[11px] font-bold uppercase text-ink disabled:opacity-30">
                  Usar
                </button>
                {allowEmpty && value && (
                  <button type="button" onClick={() => pick('')} title="Sem emoji" className="grid size-9 place-items-center rounded-sm border border-line-2 text-muted hover:border-bad hover:text-bad">
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
