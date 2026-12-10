// Editor do visual dos painéis V2 (tickets, verificação, captcha, loja, FiveM e cidade).
// Espelha bot/src/lib/panelLayout.js: onde vai a imagem e os botões, linhas, barra, rodapé e aviso do bot.
// Também tem o campo de texto com barra de formatação e a prévia no estilo do Discord.
import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AtSign, Bold, ExternalLink, Hash, Heading2, Heading3, Italic, List, Quote, Strikethrough, Type } from 'lucide-react';
import { useGuild } from '../pages/dashboard/GuildContext.jsx';
import { ColorInput, Textarea, Toggle, cx, spring } from './ui.jsx';
import { EmojiGlyph, EmojiPicker } from './EmojiPicker.jsx';
import { Popover, PickerList, roleDot } from './pickers.jsx';

export const LAYOUT_DEFAULT = { imagePos: 'afterText', buttonPos: 'beforeFooter', separators: true, accent: '', footer: '', hideNote: false };
export const layoutOf = (raw, defaults) => ({ ...LAYOUT_DEFAULT, ...(defaults ?? {}), ...(raw && typeof raw === 'object' ? raw : {}) });
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v ?? '');
const isUrl = (u) => /^https?:\/\/\S+$/.test(String(u ?? '').trim());

/** Cor padrão da barra de um sistema (a escolhida em Cores, senão a de destaque). */
export function useSystemAccent(system) {
  const { config } = useGuild();
  const a = config.appearance ?? {};
  const v = a.colors?.systems?.[system];
  if (isHex(v)) return v;
  return isHex(a.accentColor) ? a.accentColor : '#d4ff3f';
}

// ───────────────────────── texto do Discord (prévia) ─────────────────────────
const INLINE =
  /\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(?!\s)(.+?)\*|`([^`]+)`|<@&(\d+)>|<#(\d+)>|<@!?(\d+)>|<(a?):(\w+):(\d+)>|\{(bc:[\w-]+)\}|<t:(\d+)(?::\w)?>|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+)/g;
const mention = 'rounded-[3px] bg-[#5865f24d] px-0.5 font-medium text-[#c9cdfb]';

function inline(str, ctx, key = 'i') {
  const out = [];
  let last = 0;
  let n = 0;
  const s = String(str);
  // matchAll usa uma cópia da regex: a chamada de dentro (negrito com texto dentro) não mexe na de fora
  for (const m of s.matchAll(INLINE)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const k = `${key}-${n++}`;
    if (m[1] != null) out.push(<b key={k} className="font-bold">{inline(m[1], ctx, k)}</b>);
    else if (m[2] != null) out.push(<u key={k}>{inline(m[2], ctx, k)}</u>);
    else if (m[3] != null) out.push(<s key={k}>{inline(m[3], ctx, k)}</s>);
    else if (m[4] != null) out.push(<i key={k}>{inline(m[4], ctx, k)}</i>);
    else if (m[5] != null) out.push(<code key={k} className="rounded bg-[#1e1f22] px-1 py-0.5 font-mono text-[0.85em]">{m[5]}</code>);
    else if (m[6] != null) {
      const r = ctx.roles.find((x) => x.id === m[6]);
      const c = r?.color && r.color !== '#000000' ? r.color : null;
      out.push(
        <span key={k} className="rounded-[3px] px-0.5 font-medium" style={c ? { color: c, background: `${c}26` } : undefined}>
          <span className={c ? '' : mention}>@{r?.name ?? 'cargo'}</span>
        </span>,
      );
    } else if (m[7] != null) out.push(<span key={k} className={mention}>#{ctx.channels.find((x) => x.id === m[7])?.name ?? 'canal'}</span>);
    else if (m[8] != null) out.push(<span key={k} className={mention}>@membro</span>);
    else if (m[11] != null) out.push(<img key={k} src={`https://cdn.discordapp.com/emojis/${m[11]}.${m[9] ? 'gif' : 'png'}?size=48`} alt="" className="inline-block size-[1.3em] align-[-0.3em]" />);
    else if (m[12] != null) out.push(<EmojiGlyph key={k} value={m[12]} size={20} className="inline-block align-[-0.3em]" />);
    else if (m[13] != null) out.push(<span key={k} className="rounded bg-[#ffffff14] px-1">agora</span>);
    else if (m[14] != null) out.push(<span key={k} className="text-[#00a8fc]">{inline(m[14], ctx, k)}</span>);
    else if (m[16] != null) out.push(<span key={k} className="text-[#00a8fc]">{m[16]}</span>);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** Texto com o markdown do Discord: títulos, -# letra pequena, > citação, listas, negrito, cargos… */
export function DiscordMarkdown({ text, className, owner = true }) {
  const { roles = [], channels = [] } = useGuild();
  const ctx = { roles, channels };
  const lines = String(text ?? '').split('\n');
  return (
    <div className={cx('min-w-0 space-y-0.5 break-words text-sm leading-[1.4]', className)} translate={owner ? 'no' : undefined}>
      {lines.map((raw, i) => {
        let m;
        if ((m = /^### (.*)$/.exec(raw))) return <p key={i} className="pt-1 text-base font-bold text-white">{inline(m[1], ctx)}</p>;
        if ((m = /^## (.*)$/.exec(raw))) return <p key={i} className="pt-1 text-lg font-bold leading-snug text-white">{inline(m[1], ctx)}</p>;
        if ((m = /^# (.*)$/.exec(raw))) return <p key={i} className="pt-1 text-xl font-extrabold leading-snug text-white">{inline(m[1], ctx)}</p>;
        if ((m = /^-# (.*)$/.exec(raw))) return <p key={i} className="text-xs text-[#949ba4]">{inline(m[1], ctx)}</p>;
        if ((m = /^>>? ?(.*)$/.exec(raw)) && raw.startsWith('>')) return <p key={i} className="border-l-4 border-[#4e5058] pl-2.5">{inline(m[1], ctx)}</p>;
        if ((m = /^\s*[-*] (.*)$/.exec(raw)))
          return (
            <p key={i} className="flex gap-2 pl-1">
              <span className="text-[#dbdee1]">•</span>
              <span className="min-w-0">{inline(m[1], ctx)}</span>
            </p>
          );
        if (!raw.trim()) return <p key={i} className="h-[1.1em]" />;
        return <p key={i}>{inline(raw, ctx)}</p>;
      })}
    </div>
  );
}

// ───────────────────────── campo de texto com formatação ─────────────────────────
const HEADS = ['# ', '## ', '### ', '-# '];

function ToolBtn({ icon: Icon, label, onClick, children }) {
  return (
    <button type="button" title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="grid h-8 min-w-8 place-items-center rounded-sm border border-line-2 bg-bg px-1.5 text-muted transition-colors hover:border-paper hover:text-paper">
      {Icon ? <Icon className="size-3.5" strokeWidth={2.4} /> : children}
    </button>
  );
}

/** Lista para inserir cargo ou canal no texto. */
function MentionMenu({ kind, onPick }) {
  const { roles = [], channels = [] } = useGuild();
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  const items = kind === 'role' ? roles.filter((r) => !r.managed && r.name !== '@everyone') : channels.filter((c) => c.type !== 4);
  return (
    <div ref={anchor} className="relative">
      <ToolBtn icon={kind === 'role' ? AtSign : Hash} label={kind === 'role' ? 'Marcar um cargo (aparece sem notificar)' : 'Citar um canal'} onClick={() => setOpen((o) => !o)} />
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor}>
        <div className="w-64">
          <PickerList
            items={items}
            selected={[]}
            onPick={(id) => {
              onPick(kind === 'role' ? `<@&${id}>` : `<#${id}>`);
              setOpen(false);
            }}
            render={(x) => (kind === 'role' ? roleDot(x.color) : <Hash className="size-3.5 text-muted" />)}
            placeholder={kind === 'role' ? 'Buscar cargo…' : 'Buscar canal…'}
          />
        </div>
      </Popover>
    </div>
  );
}

/**
 * Textarea com barra: negrito, itálico, riscado, título, subtítulo, item ✦, citação, letra pequena,
 * emoji (do servidor, seus, Baicon ou comum), cargo e canal.
 */
export function RichTextarea({ value, onChange, rows = 5, maxLength = 2000, placeholder, compact = false }) {
  const ref = useRef(null);
  const v = value ?? '';
  const apply = (fn) => {
    const el = ref.current;
    const s = el?.selectionStart ?? v.length;
    const e = el?.selectionEnd ?? v.length;
    const r = fn(v, s, e);
    onChange(r.text.slice(0, maxLength));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(Math.min(r.a, maxLength), Math.min(r.b, maxLength));
    });
  };
  const wrap = (mark) =>
    apply((t, s, e) => {
      const sel = t.slice(s, e) || 'texto';
      return { text: t.slice(0, s) + mark + sel + mark + t.slice(e), a: s + mark.length, b: s + mark.length + sel.length };
    });
  // põe (ou tira) um começo de linha em todas as linhas escolhidas; títulos trocam entre si
  const prefix = (p) =>
    apply((t, s, e) => {
      const ls = t.lastIndexOf('\n', s - 1) + 1;
      const le = t.indexOf('\n', e);
      const end = le === -1 ? t.length : le;
      const lines = t.slice(ls, end).split('\n');
      const all = lines.every((l) => l.startsWith(p));
      const out = lines.map((l) => {
        if (all) return l.slice(p.length);
        let base = l;
        if (HEADS.includes(p)) for (const h of HEADS) if (base.startsWith(h)) base = base.slice(h.length);
        return base.startsWith(p) ? base : p + base;
      });
      const block = out.join('\n');
      return { text: t.slice(0, ls) + block + t.slice(end), a: ls, b: ls + block.length };
    });
  const insert = (str) => apply((t, s, e) => ({ text: t.slice(0, s) + str + t.slice(e), a: s + str.length, b: s + str.length }));
  const emojiToken = (x) => (x?.startsWith('bc:') ? `{${x}}` : (x ?? ''));

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <ToolBtn icon={Bold} label="Negrito" onClick={() => wrap('**')} />
        <ToolBtn icon={Italic} label="Itálico" onClick={() => wrap('*')} />
        {!compact && <ToolBtn icon={Strikethrough} label="Riscado" onClick={() => wrap('~~')} />}
        {!compact && (
          <>
            <span className="mx-0.5 h-5 w-px bg-line-2" />
            <ToolBtn icon={Heading2} label="Título grande" onClick={() => prefix('## ')} />
            <ToolBtn icon={Heading3} label="Subtítulo" onClick={() => prefix('### ')} />
            <ToolBtn label="Item de lista ✦" onClick={() => prefix('✦ ')}>
              <span className="text-xs font-bold">✦</span>
            </ToolBtn>
            <ToolBtn icon={List} label="Lista com ponto" onClick={() => prefix('- ')} />
            <ToolBtn icon={Quote} label="Citação" onClick={() => prefix('> ')} />
          </>
        )}
        <ToolBtn icon={Type} label="Letra pequena (cinza)" onClick={() => prefix('-# ')} />
        <span className="mx-0.5 h-5 w-px bg-line-2" />
        <EmojiPicker value="" onChange={(x) => insert(emojiToken(x))} size="sm" className="!h-8 !w-10" title="Inserir emoji no texto" />
        <MentionMenu kind="role" onPick={insert} />
        <MentionMenu kind="channel" onPick={insert} />
        <span className="ml-auto font-mono text-[10px] text-muted">
          {v.length}/{maxLength}
        </span>
      </div>
      <Textarea ref={ref} rows={rows} value={v} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="font-[450]" />
    </div>
  );
}

// ───────────────────────── organização (layout) ─────────────────────────
const IMAGE_OPTS = [
  ['top', 'Banner em cima', ['img', 'text', 'btn']],
  ['afterText', 'Depois do texto', ['text', 'img', 'btn']],
  ['end', 'No fim', ['text', 'line', 'img', 'btn']],
  ['thumb', 'Pequena ao lado', ['text+thumb', 'btn']],
];
const BUTTON_OPTS = [
  ['top', 'Em cima', ['btn', 'text', 'foot']],
  ['beside', 'Ao lado do título', ['text+btn', 'foot']],
  ['afterText', 'Logo após o texto', ['text', 'btn', 'line', 'foot']],
  ['beforeFooter', 'Antes do rodapé', ['text', 'line', 'btn', 'foot']],
  ['bottom', 'Bem no fim', ['text', 'line', 'foot', 'btn']],
];

/** Desenho pequeno do painel mostrando onde fica cada parte. */
function Mini({ parts, hot }) {
  const T = ({ w = 'w-full' }) => <span className={cx('block h-1 rounded-full bg-muted/50', w)} />;
  const Txt = () => (
    <span className="block space-y-0.5">
      <span className="block h-1.5 w-3/5 rounded-full bg-paper/70" />
      <T />
      <T w="w-4/5" />
    </span>
  );
  const Img = () => <span className={cx('block h-3.5 rounded-[2px]', hot === 'img' ? 'bg-brand' : 'bg-paper/30')} />;
  const Btn = () => <span className={cx('block h-2 w-7 rounded-[2px]', hot === 'btn' ? 'bg-brand' : 'bg-paper/30')} />;
  return (
    <span className="block w-full space-y-1 rounded-sm border-l-2 border-paper/40 bg-bg p-1.5">
      {parts.map((p, i) => {
        if (p === 'img') return <Img key={i} />;
        if (p === 'btn') return <Btn key={i} />;
        if (p === 'line') return <span key={i} className="block h-px bg-line-2" />;
        if (p === 'foot') return <T key={i} w="w-1/2" />;
        if (p === 'text+thumb' || p === 'text+btn')
          return (
            <span key={i} className="flex items-start gap-1">
              <span className="flex-1">
                <Txt />
              </span>
              {p === 'text+thumb' ? <span className={cx('block size-4 rounded-[2px]', hot === 'img' ? 'bg-brand' : 'bg-paper/30')} /> : <span className={cx('mt-0.5 block h-2 w-5 rounded-[2px]', hot === 'btn' ? 'bg-brand' : 'bg-paper/30')} />}
            </span>
          );
        return <Txt key={i} />;
      })}
    </span>
  );
}

function PosPicker({ id, options, value, onChange, hot, disabled = {} }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2" role="radiogroup">
      {options.map(([v, label, parts]) => {
        const on = value === v;
        const off = disabled[v];
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            title={off || undefined}
            onClick={() => onChange(v)}
            className={cx('relative rounded-md border p-2 text-left transition-colors', on ? 'border-brand' : 'border-line-2 hover:border-paper/60', off && !on && 'opacity-50')}
          >
            {on && <motion.span layoutId={`pos-${id}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
            <span className="relative block">
              <Mini parts={parts} hot={hot} />
              <span className="mt-1.5 block text-[11px] font-bold leading-tight">{label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const Label = ({ children, hint }) => (
  <p className="mb-2">
    <span className="label block text-muted">{children}</span>
    {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
  </p>
);

/**
 * Campos de organização do painel.
 * value: layout salvo · onChange(novoLayout)
 * buttons: quantos botões o painel tem (ao lado do título só com 1) · menu: o painel usa um menu (não botão)
 * image: o painel tem imagem? · note: aviso padrão do bot (null = não dá para esconder)
 * accent: 'full' (padrão / sem barra / cor) ou 'bar' (só liga/desliga; a cor fica em outro campo)
 */
export function LayoutFields({ value, onChange, defaults, buttons = 1, menu = false, image = true, note, accent = 'full', system = 'tickets', footerHint }) {
  const l = layoutOf(value, defaults);
  const set = (k, v) => onChange({ ...l, [k]: v });
  const def = useSystemAccent(system);
  const custom = isHex(l.accent);
  const besideOff = menu ? 'Com menu, ele fica logo após o texto' : buttons !== 1 ? 'Só funciona com 1 botão; com mais, ficam logo após o texto' : '';
  return (
    <div className="space-y-5">
      <div>
        <Label hint={besideOff && l.buttonPos === 'beside' ? besideOff : undefined}>{menu ? 'Onde fica o menu' : buttons > 1 ? 'Onde ficam os botões' : 'Onde fica o botão'}</Label>
        <PosPicker id={`btn-${system}`} options={menu ? BUTTON_OPTS.filter(([v]) => v !== 'beside') : BUTTON_OPTS} value={l.buttonPos} onChange={(v) => set('buttonPos', v)} hot="btn" disabled={{ beside: besideOff }} />
      </div>
      {image && (
        <div>
          <Label hint={l.imagePos === 'thumb' && l.buttonPos === 'beside' && !besideOff ? 'Ao lado do título só cabe uma coisa: com o botão ali, a imagem vai para depois do texto.' : 'Só aparece se tiver um link de imagem.'}>Onde fica a imagem</Label>
          <PosPicker id={`img-${system}`} options={IMAGE_OPTS} value={l.imagePos} onChange={(v) => set('imagePos', v)} hot="img" />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
          <span className="text-sm">
            <b className="block">Linhas entre as partes</b>
            <span className="text-xs text-muted">Desligado = só um espaço</span>
          </span>
          <Toggle checked={l.separators !== false} onChange={(v) => set('separators', v)} label="Linhas entre as partes" />
        </div>
        {accent === 'bar' && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
            <span className="text-sm">
              <b className="block">Barra colorida do lado</b>
              <span className="text-xs text-muted">A cor é a de cima</span>
            </span>
            <Toggle checked={l.accent !== 'none'} onChange={(v) => set('accent', v ? '' : 'none')} label="Barra colorida" />
          </div>
        )}
      </div>
      {accent === 'full' && (
        <div>
          <Label>Barra do lado</Label>
          <div className="flex flex-wrap items-center gap-2">
            {[
              ['', 'Padrão', def],
              ['none', 'Sem barra', null],
            ].map(([v, name, sw]) => (
              <button key={name} type="button" onClick={() => set('accent', v)} className={cx('flex h-10 items-center gap-2 rounded-md border px-3 text-xs font-bold transition-colors', l.accent === v ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
                {sw ? <span className="size-3.5 rounded-sm" style={{ background: sw }} /> : <span className="size-3.5 rounded-sm border border-dashed border-muted" />}
                {name}
              </button>
            ))}
            <button type="button" onClick={() => !custom && set('accent', def)} className={cx('flex h-10 items-center rounded-md border px-3 text-xs font-bold transition-colors', custom ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
              Escolher cor
            </button>
            {custom && <ColorInput value={l.accent} onChange={(v) => set('accent', v.slice(0, 7))} />}
          </div>
        </div>
      )}
      <div>
        <Label hint={footerHint ?? 'Letra pequena no fim do painel. Ex.: Entre em contato com: @Suporte (o cargo aparece sem notificar ninguém).'}>Rodapé</Label>
        <RichTextarea compact rows={2} maxLength={500} value={l.footer} onChange={(v) => set('footer', v)} placeholder="Opcional" />
      </div>
      {note != null && note !== '' && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
          <span className="min-w-0 text-sm">
            <b className="block">Aviso do bot</b>
            <span className="block truncate text-xs text-muted">
              “<span>{note}</span>”
            </span>
          </span>
          <Toggle checked={!l.hideNote} onChange={(v) => set('hideNote', !v)} label="Mostrar o aviso do bot" />
        </div>
      )}
    </div>
  );
}

/** Seletor da cor de um botão (azul, cinza, verde, vermelho). */
export const DC_BTN = { primary: 'bg-[#5865f2]', secondary: 'bg-[#4e5058]', success: 'bg-[#248046]', danger: 'bg-[#da373c]', link: 'bg-[#4e5058]' };
export function ButtonStyleField({ value, onChange }) {
  const opts = [
    ['primary', 'Azul'],
    ['secondary', 'Cinza'],
    ['success', 'Verde'],
    ['danger', 'Vermelho'],
  ];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cor do botão">
      {opts.map(([v, name]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cx('flex h-10 items-center gap-2 rounded-md border px-2.5 text-xs font-bold transition-colors', value === v ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
          <span className={cx('size-3.5 rounded-sm', DC_BTN[v])} />
          {name}
        </button>
      ))}
    </div>
  );
}

// ───────────────────────── prévia ─────────────────────────
export function DcBtn({ b }) {
  if (!b) return null;
  return (
    <span className={cx('flex items-center gap-1.5 rounded-[4px] px-3.5 py-1.5 text-[13px] font-semibold text-white', DC_BTN[b.style] ?? DC_BTN.secondary)}>
      {b.emoji && <EmojiGlyph value={b.emoji} size={16} />}
      {b.label && <span translate={b.owner ? 'no' : undefined}>{b.label}</span>}
      {b.style === 'link' && <ExternalLink className="size-3 opacity-70" />}
    </span>
  );
}

/**
 * Prévia do painel na ordem escolhida (a mesma regra do bot).
 * head: markdown do topo (string) ou elemento · image · body (elemento) · actions: [[botões]] ou elementos (menu)
 * note: aviso do bot · accent: cor padrão (null = sem barra)
 */
export function PanelPreview({ layout, defaults, head, image, body, actions = [], note, accent }) {
  const l = layoutOf(layout, defaults);
  const rows = actions.filter((r) => (Array.isArray(r) ? r.filter(Boolean).length : r));
  const single = rows.length === 1 && Array.isArray(rows[0]) && rows[0].filter(Boolean).length === 1 ? rows[0].filter(Boolean)[0] : null;
  let buttonPos = l.buttonPos;
  if (buttonPos === 'beside' && !single) buttonPos = 'afterText';
  const img = isUrl(image) ? String(image).trim() : null;
  let imagePos = img ? l.imagePos : null;
  if (imagePos === 'thumb' && buttonPos === 'beside') imagePos = 'afterText';
  const color = l.accent === 'none' ? null : isHex(l.accent) ? l.accent : accent;

  const Sep = () => (l.separators !== false ? <div className="my-3 h-px bg-[#3f4147]" /> : <div className="h-3" />);
  const Img = () => <img src={img} alt="" className="mt-2 max-h-56 w-full rounded-md object-cover" onError={(e) => (e.currentTarget.style.opacity = '0.2')} />;
  const Rows = () => (
    <div className="mt-2 space-y-2">
      {rows.map((r, i) =>
        Array.isArray(r) ? (
          <div key={i} className="flex flex-wrap gap-2">
            {r.filter(Boolean).map((b, j) => (
              <DcBtn key={j} b={b} />
            ))}
          </div>
        ) : (
          <div key={i}>{r}</div>
        ),
      )}
    </div>
  );
  const Head = () => (typeof head === 'string' ? <DiscordMarkdown text={head} /> : head);
  const footer = String(l.footer ?? '').trim();
  const showNote = !l.hideNote && String(note ?? '').trim();
  const small = (s) => s.split('\n').map((x) => (x.trim() && !x.startsWith('-# ') ? `-# ${x}` : x)).join('\n');
  const hasTail = imagePos === 'end' || (rows.length > 0 && (buttonPos === 'beforeFooter' || buttonPos === 'bottom')) || !!footer || !!showNote;

  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="overflow-hidden rounded-lg bg-[#393a41]/60 p-4" style={{ borderLeft: color ? `4px solid ${color}` : '1px solid #3f4147' }}>
        {imagePos === 'top' && <Img />}
        {buttonPos === 'top' && <Rows />}
        {buttonPos === 'beside' || imagePos === 'thumb' ? (
          <div className="mt-1 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Head />
            </div>
            {buttonPos === 'beside' ? (
              <div className="shrink-0 pt-1">
                <DcBtn b={single} />
              </div>
            ) : (
              <img src={img} alt="" className="size-[72px] shrink-0 rounded-md object-cover" />
            )}
          </div>
        ) : (
          <Head />
        )}
        {imagePos === 'afterText' && <Img />}
        {buttonPos === 'afterText' && <Rows />}
        {body && (
          <>
            <Sep />
            {body}
          </>
        )}
        {hasTail && (
          <>
            <Sep />
            {imagePos === 'end' && <Img />}
            {buttonPos === 'beforeFooter' && <Rows />}
            {(footer || showNote) && (
              <div className="mt-2 space-y-0.5">
                {footer && <DiscordMarkdown text={small(footer)} />}
                {showNote && <DiscordMarkdown text={small(String(note).trim())} owner={false} />}
              </div>
            )}
            {buttonPos === 'bottom' && <Rows />}
          </>
        )}
      </div>
    </div>
  );
}
