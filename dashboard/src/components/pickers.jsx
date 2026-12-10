import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Hash, Volume2, Folder, Search, X, Check, Megaphone, Plus, UserRound } from 'lucide-react';
import { useGuild } from '../pages/dashboard/GuildContext.jsx';
import { Button, Input, cx } from './ui.jsx';
import { api } from '../lib/api.js';

/** Lista de usuários por ID (blacklist, whitelist), mostrando nome e avatar. */
export function UserIdList({ value, onChange, tone = 'bad', empty = 'Ninguém na lista.' }) {
  const { guild } = useGuild();
  const [input, setInput] = useState('');
  const [names, setNames] = useState({});
  useEffect(() => {
    const missing = value.filter((id) => !(id in names));
    if (!missing.length) return;
    api(`/guilds/${guild.id}/users`, { method: 'POST', body: { ids: missing } })
      .then(({ users }) => setNames((n) => ({ ...n, ...Object.fromEntries(users.map((u) => [u.id, u])) })))
      .catch(() => null);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = () => {
    const id = input.replace(/\D/g, '');
    if (id.length >= 17 && !value.includes(id)) onChange([...value, id]);
    setInput('');
  };
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} placeholder="ID do usuário (ex.: 123456789012345678)" className="font-mono" />
        <Button variant="secondary" icon={Plus} onClick={add}>
          Adicionar
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <AnimatePresence initial={false}>
          {value.map((id) => (
            <motion.span
              key={id}
              layout
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              className={cx('inline-flex items-center gap-2 rounded-sm border py-1 pl-1 pr-2 text-sm', tone === 'bad' ? 'border-bad/40 bg-bad/10' : 'border-brand/40 bg-brand/10')}
            >
              {names[id]?.avatar ? <img src={names[id].avatar} alt="" className="size-6 rounded-sm" /> : <UserRound className="size-5 text-muted" />}
              {names[id]?.name ?? <span className="font-mono text-xs">{id}</span>}
              <X className="size-4 cursor-pointer text-muted hover:text-paper" onClick={() => onChange(value.filter((x) => x !== id))} />
            </motion.span>
          ))}
        </AnimatePresence>
        {!value.length && <p className="text-sm text-muted">{empty}</p>}
      </div>
    </div>
  );
}

const TEXT = [0, 5];
const VOICE = [2, 13];
const CATEGORY = [4];
export const CHANNEL_KINDS = { text: TEXT, voice: VOICE, category: CATEGORY, any: [...TEXT, ...VOICE, ...CATEGORY] };

function ChannelIcon({ type, className = 'size-4' }) {
  if (VOICE.includes(type)) return <Volume2 className={className} />;
  if (CATEGORY.includes(type)) return <Folder className={className} />;
  if (type === 5) return <Megaphone className={className} />;
  return <Hash className={className} />;
}

export const roleDot = (color) => <span className="size-3 shrink-0 rounded-full" style={{ background: color && color !== '#000000' ? color : '#99aab5' }} />;

export function Popover({ open, onClose, anchorRef, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (!ref.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) onClose();
    };
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchorRef]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line-2 bg-surface-2 shadow-2xl"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PickerList({ items, selected, onPick, render, placeholder = 'Buscar…' }) {
  const [q, setQ] = useState('');
  const filtered = useMemo(() => items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())), [items, q]);
  return (
    <>
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Search className="size-4 text-muted" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="h-11 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" />
      </div>
      <div className="max-h-64 overflow-y-auto p-1.5">
        {filtered.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted">Nada encontrado.</p>}
        {filtered.map((item) => {
          const active = selected.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => onPick(item.id)}
              className={cx('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors disabled:opacity-40', active ? 'bg-brand/15 text-white' : 'text-soft hover:bg-surface-3')}
            >
              {render(item)}
              <span className="flex-1 truncate">{item.name}</span>
              {item.hint && <span className="text-xs text-muted">{item.hint}</span>}
              {active && <Check className="size-4 text-brand" />}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Seletor de canal (um). kind: 'text' | 'voice' | 'category' | 'any' */
export function ChannelPicker({ value, onChange, kind = 'text', placeholder = 'Selecione um canal', allowClear = true }) {
  const { channels } = useGuild();
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const items = useMemo(() => {
    const cats = Object.fromEntries(channels.filter((c) => c.type === 4).map((c) => [c.id, c.name]));
    return channels.filter((c) => CHANNEL_KINDS[kind].includes(c.type)).map((c) => ({ ...c, hint: c.parentId ? cats[c.parentId] : undefined }));
  }, [channels, kind]);
  const current = channels.find((c) => c.id === value);
  return (
    <div className="relative">
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-full items-center gap-2 rounded-xl border border-line-2 bg-surface-2 px-3.5 text-left text-sm transition hover:border-line-2 focus:border-brand"
      >
        {current ? (
          <>
            <ChannelIcon type={current.type} className="size-4 text-muted" />
            <span className="flex-1 truncate">{current.name}</span>
          </>
        ) : (
          <span className="flex-1 text-muted">{value ? 'Canal removido' : placeholder}</span>
        )}
        {allowClear && value && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
            className="rounded-md p-0.5 text-muted hover:bg-surface-3 hover:text-white"
          >
            <X className="size-4" />
          </span>
        )}
        <ChevronDown className={cx('size-4 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor}>
        <PickerList
          items={items}
          selected={value ? [value] : []}
          onPick={(id) => {
            onChange(id);
            setOpen(false);
          }}
          render={(c) => <ChannelIcon type={c.type} className="size-4 text-muted" />}
          placeholder="Buscar canal…"
        />
      </Popover>
    </div>
  );
}

/** Seletor de canais (vários) */
export function ChannelMultiPicker({ value = [], onChange, kind = 'text', placeholder = 'Adicionar canais' }) {
  const { channels } = useGuild();
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const items = channels.filter((c) => CHANNEL_KINDS[kind].includes(c.type));
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="relative">
      <div ref={anchor} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-xl border border-line-2 bg-surface-2 px-2.5 py-2 text-sm">
        <AnimatePresence initial={false}>
          {value.map((id) => {
            const c = channels.find((x) => x.id === id);
            return (
              <motion.span key={id} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} className="inline-flex items-center gap-1 rounded-lg bg-surface-3 px-2 py-1 text-xs">
                <ChannelIcon type={c?.type ?? 0} className="size-3.5 text-muted" />
                {c?.name ?? 'removido'}
                <X
                  className="size-3.5 cursor-pointer text-muted hover:text-white"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(id);
                  }}
                />
              </motion.span>
            );
          })}
        </AnimatePresence>
        {!value.length && <span className="px-1 text-muted">{placeholder}</span>}
        <ChevronDown className="ml-auto size-4 text-muted" />
      </div>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor}>
        <PickerList items={items} selected={value} onPick={toggle} render={(c) => <ChannelIcon type={c.type} className="size-4 text-muted" />} placeholder="Buscar canal…" />
      </Popover>
    </div>
  );
}

/** Seletor de cargos (vários) */
export function RolePicker({ value = [], onChange, placeholder = 'Adicionar cargos', onlyAssignable = false, max }) {
  const { roles } = useGuild();
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const items = roles.filter((r) => !r.managed).map((r) => ({ ...r, disabled: onlyAssignable && !r.assignable }));
  const toggle = (id) => {
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (!max || value.length < max) onChange([...value, id]);
  };
  return (
    <div className="relative">
      <div ref={anchor} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-xl border border-line-2 bg-surface-2 px-2.5 py-2 text-sm">
        <AnimatePresence initial={false}>
          {value.map((id) => {
            const r = roles.find((x) => x.id === id);
            return (
              <motion.span key={id} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} className="inline-flex items-center gap-1.5 rounded-lg bg-surface-3 px-2 py-1 text-xs">
                {roleDot(r?.color)}
                {r?.name ?? 'removido'}
                <X
                  className="size-3.5 cursor-pointer text-muted hover:text-white"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(id);
                  }}
                />
              </motion.span>
            );
          })}
        </AnimatePresence>
        {!value.length && <span className="px-1 text-muted">{placeholder}</span>}
        <ChevronDown className="ml-auto size-4 text-muted" />
      </div>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor}>
        <PickerList items={items} selected={value} onPick={toggle} render={(r) => roleDot(r.color)} placeholder="Buscar cargo…" />
      </Popover>
    </div>
  );
}

/** Seletor de cargo (um) */
export function RoleSinglePicker({ value, onChange, placeholder = 'Selecione um cargo', onlyAssignable = false }) {
  const { roles } = useGuild();
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const current = roles.find((r) => r.id === value);
  const items = roles.filter((r) => !r.managed).map((r) => ({ ...r, disabled: onlyAssignable && !r.assignable }));
  return (
    <div className="relative">
      <button ref={anchor} type="button" onClick={() => setOpen((o) => !o)} className="flex h-11 w-full items-center gap-2 rounded-xl border border-line-2 bg-surface-2 px-3.5 text-left text-sm">
        {current ? (
          <>
            {roleDot(current.color)}
            <span className="flex-1 truncate">{current.name}</span>
          </>
        ) : (
          <span className="flex-1 text-muted">{value ? 'Cargo removido' : placeholder}</span>
        )}
        {value && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
            className="rounded-md p-0.5 text-muted hover:bg-surface-3 hover:text-white"
          >
            <X className="size-4" />
          </span>
        )}
        <ChevronDown className={cx('size-4 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor}>
        <PickerList
          items={items}
          selected={value ? [value] : []}
          onPick={(id) => {
            onChange(id);
            setOpen(false);
          }}
          render={(r) => roleDot(r.color)}
          placeholder="Buscar cargo…"
        />
      </Popover>
    </div>
  );
}

/** Várias pessoas do servidor: busca pelo nome para adicionar; mostra nome e foto de cada uma. */
export function MemberMultiPicker({ value = [], onChange, empty = 'Ninguém escolhido.' }) {
  const { guild } = useGuild();
  const [names, setNames] = useState({});
  useEffect(() => {
    const missing = value.filter((id) => !(id in names));
    if (!missing.length) return;
    api(`/guilds/${guild.id}/users`, { method: 'POST', body: { ids: missing } })
      .then(({ users }) => setNames((n) => ({ ...n, ...Object.fromEntries(users.map((u) => [u.id, u])) })))
      .catch(() => null);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (id, m) => {
    if (!id || value.includes(id)) return;
    if (m) setNames((n) => ({ ...n, [id]: m }));
    onChange([...value, id]);
  };
  return (
    <div className="space-y-3">
      <MemberPicker value={null} onChange={add} exclude={value} placeholder="Buscar pessoa pelo nome…" />
      <div className="flex flex-wrap gap-2">
        <AnimatePresence initial={false}>
          {value.map((id) => (
            <motion.span key={id} layout initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} className="inline-flex items-center gap-2 rounded-sm border border-brand/40 bg-brand/10 py-1 pl-1 pr-2 text-sm">
              <MemberAvatar member={names[id] ?? { id }} size={24} />
              {names[id]?.name ?? <span className="font-mono text-xs">{id}</span>}
              <X className="size-4 cursor-pointer text-muted hover:text-paper" onClick={() => onChange(value.filter((x) => x !== id))} />
            </motion.span>
          ))}
        </AnimatePresence>
        {!value.length && <p className="text-sm text-muted">{empty}</p>}
      </div>
    </div>
  );
}

/** Foto (ou inicial) de um membro. */
export function MemberAvatar({ member, size = 28 }) {
  if (member?.avatar) return <img src={member.avatar} alt="" className="shrink-0 rounded-sm object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="grid shrink-0 place-items-center rounded-sm bg-surface-3 font-mono text-[11px] font-bold text-soft" style={{ width: size, height: size }}>
      {(member?.name ?? '?').slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Escolhe um membro do servidor buscando pelo nome (ou colando o ID). */
export function MemberPicker({ value, onChange, placeholder = 'Buscar membro pelo nome…', exclude = [] }) {
  const { guild } = useGuild();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const anchor = useRef(null);

  // mostra o nome de um valor que já veio preenchido
  useEffect(() => {
    if (!value) return setPicked(null);
    if (picked?.id === value) return;
    api(`/guilds/${guild.id}/users`, { method: 'POST', body: { ids: [value] } })
      .then(({ users }) => setPicked(users[0] ?? { id: value }))
      .catch(() => setPicked({ id: value }));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setResults([]);
    setLoading(true);
    const t = setTimeout(() => {
      api(`/guilds/${guild.id}/members/search?q=${encodeURIComponent(term)}`)
        .then(({ members }) => setResults(members.filter((m) => !exclude.includes(m.id))))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, guild.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (value && picked)
    return (
      <div className="flex h-11 items-center gap-2.5 rounded-md border border-brand/50 bg-brand/5 px-2.5">
        <MemberAvatar member={picked} />
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{picked.name ?? <span className="font-mono text-xs">{picked.id}</span>}</span>
        <button type="button" onClick={() => onChange(null, null)} className="rounded-sm p-1 text-muted hover:bg-surface-3 hover:text-paper" aria-label="Trocar membro">
          <X className="size-4" />
        </button>
      </div>
    );

  return (
    <div className="relative" ref={anchor}>
      <div className="flex h-11 items-center gap-2 rounded-md border border-line-2 bg-bg px-3 focus-within:border-brand focus-within:shadow-[3px_3px_0_0_var(--color-brand)]">
        <Search className="size-4 shrink-0 text-muted" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60"
        />
        {loading && <span className="size-3 animate-ping rounded-full bg-brand" />}
      </div>
      <Popover open={open && q.trim().length >= 2} onClose={() => setOpen(false)} anchorRef={anchor}>
        <div className="max-h-64 overflow-y-auto p-1.5">
          {!loading && !results.length && <p className="px-3 py-4 text-center text-sm text-muted">Ninguém encontrado com “{q.trim()}”.</p>}
          {results.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setPicked(m);
                onChange(m.id, m);
                setQ('');
                setOpen(false);
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-soft hover:bg-surface-3 hover:text-paper"
            >
              <MemberAvatar member={m} />
              <span className="flex-1 truncate font-bold">{m.name}</span>
              <span className="font-mono text-xs text-muted">@{m.username}</span>
            </button>
          ))}
        </div>
      </Popover>
    </div>
  );
}
