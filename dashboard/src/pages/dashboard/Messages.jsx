// Mensagens e embeds V2: o dono monta mensagens no visual novo do Discord (Components V2) com blocos
// livres (texto, texto com imagem ou botão do lado, imagens, separador, botões e menu), escolhe a caixa
// e a cor, envia em qualquer canal e edita depois as que já foram enviadas.
// Espelha bot/src/modules/messages.js (limites, botões e o que aparece).
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Copy, ExternalLink, Eye, Images, LayoutTemplate, ListChecks, MousePointerClick, PanelRight,
  Pencil, Plus, RefreshCw, Reply, Save, Send, SeparatorHorizontal, Timer, Trash2, Type, UserCheck, X,
} from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { ChannelPicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, Button, ColorInput, Empty, Input, NumberInput, PageHeader, Section, Select, Spinner, Toggle, cx, spring } from '../../components/ui.jsx';
import { EmojiPicker } from '../../components/EmojiPicker.jsx';
import { ButtonStyleField, DcBtn, DiscordMarkdown, RichTextarea } from '../../components/PanelDesigner.jsx';
import { Chip, Choice, StayOrDelete, fmtTime } from '../../components/choices.jsx';
import { useToast } from '../../lib/context.jsx';
import { api } from '../../lib/api.js';
import { t } from '../../lib/i18n.jsx';

const MAX_BLOCKS = 30;
const MAX_PIECES = 40;
const MAX_TEXT = 4000;
const uid = () => Math.random().toString(16).slice(2, 10).padEnd(8, '0');
const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u ?? '').trim());
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v ?? '');

const BLOCKS = {
  text: { label: 'Texto', icon: Type, hint: 'Título, parágrafos e listas' },
  section: { label: 'Texto com algo do lado', icon: PanelRight, hint: 'Imagem pequena ou botão à direita' },
  gallery: { label: 'Imagens', icon: Images, hint: 'De 1 a 10 imagens' },
  separator: { label: 'Separador', icon: SeparatorHorizontal, hint: 'Linha ou espaço' },
  buttons: { label: 'Botões', icon: MousePointerClick, hint: 'Até 5 lado a lado' },
  menu: { label: 'Menu de opções', icon: ListChecks, hint: 'Escolher cargos ou ver respostas' },
};
const ACTIONS = [
  ['link', 'Abrir link', ExternalLink],
  ['role', 'Dar cargo', UserCheck],
  ['reply', 'Responder só para quem clicou', Reply],
  ['show', 'Mostrar outra mensagem', Eye],
];

const newButton = (patch = {}) => ({ id: uid(), label: '', emoji: '', style: 'secondary', action: 'link', url: '', channelId: null, roleId: null, roleMode: 'toggle', reply: '', showId: '', ...patch });
const newOption = (patch = {}) => ({ id: uid(), label: '', description: '', emoji: '', roleId: null, reply: '', ...patch });
function newBlock(type) {
  const id = uid();
  if (type === 'section') return { id, type, content: '', accessory: { kind: 'image', url: '', description: '' } };
  if (type === 'gallery') return { id, type, items: [{ url: '', description: '', spoiler: false }] };
  if (type === 'separator') return { id, type, divider: true, large: false };
  if (type === 'buttons') return { id, type, buttons: [newButton({ label: t('Botão') })] };
  if (type === 'menu') return { id, type, mode: 'roles', placeholder: '', max: 1, options: [newOption()] };
  return { id, type: 'text', content: '' };
}
/** Cópia de um bloco com ids novos (dois botões iguais seriam recusados pelo Discord). */
function cloneBlock(b) {
  const c = structuredClone(b);
  c.id = uid();
  if (c.buttons) c.buttons = c.buttons.map((x) => ({ ...x, id: uid() }));
  if (c.options) c.options = c.options.map((o) => ({ ...o, id: uid() }));
  if (c.accessory?.button) c.accessory.button.id = uid();
  return c;
}

// ───────────────────────── modelos para começar ─────────────────────────
// cada frase passa sozinha pelo t() (texto que começa com # não entra no dicionário)
const lines = (...xs) => xs.join('\n');
const TEMPLATES = [
  {
    key: 'blank',
    title: 'Em branco',
    hint: 'Começa só com um texto',
    make: () => ({ name: t('Nova mensagem'), blocks: [{ ...newBlock('text'), content: lines(`## ${t('Título')}`, t('Escreva sua mensagem aqui.')) }] }),
  },
  {
    key: 'rules',
    title: 'Regras',
    hint: 'Lista, separador e botão de link',
    make: () => ({
      name: t('Regras'),
      blocks: [
        {
          ...newBlock('text'),
          content: lines(
            `## 📜 ${t('Regras do {server}')}`,
            `✦ ${t('Respeite todos os membros.')}`,
            `✦ ${t('Nada de spam ou divulgação sem permissão.')}`,
            `✦ ${t('Use cada canal para o assunto dele.')}`,
            `✦ ${t('Siga os Termos de Serviço do Discord.')}`,
          ),
        },
        newBlock('separator'),
        { ...newBlock('text'), content: t('-# Ao ficar no servidor você concorda com as regras.') },
        { ...newBlock('buttons'), buttons: [newButton({ label: t('Termos do Discord'), url: 'https://discord.com/terms' })] },
      ],
    }),
  },
  {
    key: 'roles',
    title: 'Escolher cargos',
    hint: 'Menu para cada um pegar os cargos',
    make: () => ({
      name: t('Escolher cargos'),
      blocks: [
        { ...newBlock('text'), content: lines(`## ${t('Escolha seus cargos')}`, t('Selecione no menu abaixo o que você quer receber. Para tirar, é só desmarcar.')) },
        { ...newBlock('menu'), max: 2, options: [newOption({ label: t('Avisos'), emoji: '📢' }), newOption({ label: t('Eventos'), emoji: '🎉' })] },
      ],
    }),
  },
  {
    key: 'links',
    title: 'Links e redes',
    hint: 'Botões que abrem sites',
    make: () => ({
      name: t('Links e redes'),
      blocks: [
        { ...newBlock('section'), content: lines(`## ${t('Nossas redes')}`, t('Siga o {server} em todo lugar.')), accessory: { kind: 'image', url: '', description: '' } },
        { ...newBlock('buttons'), buttons: [newButton({ label: 'Instagram', emoji: '📸' }), newButton({ label: 'YouTube', emoji: '▶️' }), newButton({ label: 'TikTok', emoji: '🎵' })] },
      ],
    }),
  },
  {
    key: 'help',
    title: 'Central de ajuda',
    hint: 'Respostas que só quem clica vê',
    make: () => ({
      name: t('Central de ajuda'),
      blocks: [
        { ...newBlock('text'), content: lines(`## ${t('Precisa de ajuda?')}`, t('Clique no assunto abaixo. A resposta aparece só para você.')) },
        {
          ...newBlock('buttons'),
          buttons: [
            newButton({ label: t('Como entrar na staff'), emoji: '🛡️', action: 'reply', style: 'primary', reply: t('Fique de olho no canal de avisos: abrimos vagas de tempos em tempos.') }),
            newButton({ label: t('Como virar VIP'), emoji: '💎', action: 'reply', reply: t('Fale com a equipe para saber os planos de VIP do servidor.') }),
          ],
        },
      ],
    }),
  },
  {
    key: 'announce',
    title: 'Anúncio',
    hint: 'Imagem grande, texto e botão',
    make: () => ({
      name: t('Anúncio'),
      blocks: [
        { ...newBlock('gallery'), items: [{ url: '', description: '', spoiler: false }] },
        { ...newBlock('text'), content: lines(`# ${t('Novidade no servidor!')}`, t('Conte aqui o que mudou.')) },
        { ...newBlock('buttons'), buttons: [newButton({ label: t('Saiba mais'), style: 'primary' })] },
      ],
    }),
  },
];

// ───────────────────────── contas (iguais às do bot) ─────────────────────────
const fillVars = (s, guild) => String(s ?? '').replace(/\{(server|members|user|username)\}/g, (m, k) => ({ server: guild.name, members: guild.memberCount, user: '', username: '' })[k]);

function buttonProblem(b, label) {
  if (!b.label && !b.emoji) return `${label}: falta o nome ou o emoji.`;
  if (b.action === 'link' && !b.channelId && !isUrl(b.url)) return `${label}: falta o link (comece com https://).`;
  if (b.action === 'role' && !b.roleId) return `${label}: escolha o cargo.`;
  if (b.action === 'show' && !b.showId) return `${label}: escolha a mensagem que ele mostra.`;
  return null;
}

/** O bloco aparece no Discord? (separador sozinho não conta) */
function blockShows(b) {
  if (b.type === 'text' || b.type === 'section') return !!String(b.content ?? '').trim();
  if (b.type === 'gallery') return b.items.some((x) => isUrl(x.url));
  if (b.type === 'buttons') return b.buttons.some((x) => !buttonProblem(x, ''));
  if (b.type === 'menu') return b.options.some((o) => o.label && (b.mode === 'reply' ? o.reply.trim() : o.roleId));
  return false;
}

/** Peças, letras e o que não vai aparecer. */
function stats(m, guild) {
  let pieces = 0;
  let chars = 0;
  const problems = [];
  const txt = (s) => {
    const c = fillVars(s, guild).trim();
    chars += c.length;
    return !!c;
  };
  m.blocks.forEach((b, i) => {
    const n = i + 1;
    if (b.type === 'text') {
      if (txt(b.content)) pieces += 1;
      else problems.push(`Bloco ${n}: o texto está vazio.`);
    } else if (b.type === 'section') {
      if (!txt(b.content)) return problems.push(`Bloco ${n}: o texto está vazio.`);
      const acc = b.accessory ?? {};
      const p = acc.kind === 'button' ? buttonProblem(acc.button ?? {}, `Bloco ${n}`) : null;
      if (p) problems.push(p);
      pieces += (acc.kind === 'button' ? !p : isUrl(acc.url)) ? 3 : 1;
    } else if (b.type === 'gallery') {
      if (b.items.some((x) => isUrl(x.url))) pieces += 1;
      else problems.push(`Bloco ${n}: cole o link de pelo menos uma imagem.`);
    } else if (b.type === 'separator') pieces += 1;
    else if (b.type === 'buttons') {
      let ok = 0;
      b.buttons.forEach((x, j) => {
        const p = buttonProblem(x, `Bloco ${n}, botão ${j + 1}`);
        if (p) problems.push(p);
        else ok += 1;
      });
      if (ok) pieces += 1 + ok;
    } else if (b.type === 'menu') {
      const ok = b.options.filter((o) => o.label && (b.mode === 'reply' ? o.reply.trim() : o.roleId)).length;
      if (ok < b.options.length) problems.push(b.mode === 'reply' ? `Bloco ${n}: cada opção do menu precisa de nome e resposta.` : `Bloco ${n}: cada opção do menu precisa de nome e cargo.`);
      if (ok) pieces += 2;
    }
  });
  if (m.ping) pieces += 1;
  if (m.container?.enabled !== false) pieces += 1;
  return { pieces, chars, problems };
}

// ───────────────────────── peças pequenas ─────────────────────────
const Label = ({ children, hint }) => (
  <div className="mb-1.5">
    <span className="label block text-muted">{children}</span>
    {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
  </div>
);

function IconBtn({ icon: Icon, label, onClick, disabled, danger }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={cx('grid size-8 place-items-center rounded-sm border border-line-2 text-muted transition-colors disabled:opacity-30', danger ? 'hover:border-bad hover:text-bad' : 'hover:border-paper hover:text-paper')}>
      <Icon className="size-3.5" strokeWidth={2.4} />
    </button>
  );
}

function VarChips({ onPick, list }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted">Variáveis:</span>
      {list.map((v) => (
        <button key={v} type="button" onClick={() => onPick(v)} className="rounded-sm border border-line-2 bg-surface-3 px-2 py-0.5 font-mono text-xs text-brand hover:border-brand">
          {v}
        </button>
      ))}
    </div>
  );
}

/** Botão que pede um segundo clique antes de apagar. */
function ConfirmButton({ onConfirm, children, label = 'Confirmar?', size = 'sm', icon = Trash2 }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const tm = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(tm);
  }, [armed]);
  return (
    <Button
      size={size}
      variant="danger"
      icon={icon}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? label : children}
    </Button>
  );
}

// ───────────────────────── editor de botão ─────────────────────────
function ButtonEditor({ b, onChange, onRemove, others, title }) {
  const [linkTo, setLinkTo] = useState(b.channelId ? 'channel' : 'url');
  const set = (patch) => onChange({ ...b, ...patch });
  return (
    <div className="space-y-3 rounded-md border border-line-2 bg-surface/60 p-3">
      <div className="flex items-center gap-2">
        {title && <span className="label shrink-0 text-muted">{title}</span>}
        <EmojiPicker value={b.emoji} onChange={(v) => set({ emoji: v ?? '' })} allowEmpty />
        <Input value={b.label} maxLength={80} placeholder="Nome do botão" onChange={(e) => set({ label: e.target.value })} />
        {onRemove && <IconBtn icon={X} label="Tirar este botão" onClick={onRemove} danger />}
      </div>
      <div>
        <Label>O que acontece ao clicar</Label>
        <div className="flex flex-wrap gap-1.5">
          {ACTIONS.map(([v, label, Icon]) => (
            <Chip key={v} on={b.action === v} onClick={() => set({ action: v })}>
              <Icon className="size-3.5" />
              {label}
            </Chip>
          ))}
        </div>
      </div>
      {b.action === 'link' && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <Chip on={linkTo === 'url'} onClick={() => (setLinkTo('url'), set({ channelId: null }))}>
              Site
            </Chip>
            <Chip on={linkTo === 'channel'} onClick={() => (setLinkTo('channel'), set({ url: '' }))}>
              Canal do servidor
            </Chip>
          </div>
          {linkTo === 'url' ? (
            <Input value={b.url} placeholder="https://…" onChange={(e) => set({ url: e.target.value.trim() })} />
          ) : (
            <ChannelPicker kind="any" value={b.channelId} onChange={(v) => set({ channelId: v })} placeholder="Canal que o botão abre" />
          )}
          <p className="text-xs text-muted">Botão de link fica sempre cinza com uma setinha: é o Discord que decide a cor.</p>
        </div>
      )}
      {b.action === 'role' && (
        <div className="space-y-2">
          <RoleSinglePicker value={b.roleId} onChange={(v) => set({ roleId: v })} onlyAssignable placeholder="Cargo que o botão dá" />
          <div className="flex flex-wrap gap-1.5">
            {[
              ['toggle', 'Dá e tira (clicar de novo tira)'],
              ['add', 'Só dá'],
              ['remove', 'Só tira'],
            ].map(([v, label]) => (
              <Chip key={v} on={b.roleMode === v} onClick={() => set({ roleMode: v })}>
                {label}
              </Chip>
            ))}
          </div>
          <p className="text-xs text-muted">O cargo do bot precisa estar acima desse cargo em Configurações do servidor → Cargos.</p>
        </div>
      )}
      {b.action === 'reply' && (
        <div className="space-y-2">
          <RichTextarea compact rows={3} maxLength={2000} value={b.reply} onChange={(v) => set({ reply: v })} placeholder="Resposta que só quem clicou vê" />
          <VarChips list={['{user}', '{username}', '{server}', '{members}']} onPick={(v) => set({ reply: `${b.reply}${v}` })} />
        </div>
      )}
      {b.action === 'show' && (
        <div className="space-y-1.5">
          {others.length ? (
            <Select value={b.showId} onChange={(v) => set({ showId: v })} options={[{ value: '', label: t('Escolha a mensagem') }, ...others.map((m) => ({ value: m.id, label: m.name }))]} />
          ) : (
            <p className="rounded-md border border-dashed border-line-2 px-3 py-2 text-xs text-muted">Crie outra mensagem nesta página para este botão mostrar.</p>
          )}
          <p className="text-xs text-muted">A mensagem escolhida aparece só para quem clicou, com os botões dela funcionando.</p>
        </div>
      )}
      {b.action !== 'link' && (
        <div>
          <Label>Cor</Label>
          <ButtonStyleField value={b.style} onChange={(v) => set({ style: v })} />
        </div>
      )}
    </div>
  );
}

// ───────────────────────── editores dos blocos ─────────────────────────
const TEXT_VARS = ['{server}', '{members}'];

function BlockBody({ b, set, others }) {
  if (b.type === 'text')
    return (
      <>
        <RichTextarea rows={5} maxLength={MAX_TEXT} value={b.content} onChange={(v) => set({ content: v })} placeholder="Escreva aqui. Use os botões acima para título, lista, emoji, cargo e canal." />
        <VarChips list={TEXT_VARS} onPick={(v) => set({ content: `${b.content}${v}` })} />
      </>
    );
  if (b.type === 'section') {
    const acc = b.accessory ?? { kind: 'image', url: '' };
    return (
      <>
        <RichTextarea rows={3} maxLength={MAX_TEXT} value={b.content} onChange={(v) => set({ content: v })} placeholder="Texto do lado esquerdo" />
        <VarChips list={TEXT_VARS} onPick={(v) => set({ content: `${b.content}${v}` })} />
        <div>
          <Label>Do lado direito</Label>
          <div className="flex flex-wrap gap-1.5">
            <Chip on={acc.kind === 'image'} onClick={() => set({ accessory: { kind: 'image', url: acc.url ?? '', description: acc.description ?? '' } })}>
              <Images className="size-3.5" /> Imagem pequena
            </Chip>
            <Chip on={acc.kind === 'button'} onClick={() => set({ accessory: { kind: 'button', button: acc.button ?? newButton({ label: t('Abrir') }) } })}>
              <MousePointerClick className="size-3.5" /> Botão
            </Chip>
          </div>
        </div>
        {acc.kind === 'button' ? (
          <ButtonEditor b={acc.button} others={others} onChange={(btn) => set({ accessory: { kind: 'button', button: btn } })} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-[1fr_200px]">
            <Input value={acc.url ?? ''} placeholder="Link da imagem (https://…)" onChange={(e) => set({ accessory: { ...acc, url: e.target.value.trim() } })} />
            <Input value={acc.description ?? ''} maxLength={200} placeholder="Descrição (opcional)" onChange={(e) => set({ accessory: { ...acc, description: e.target.value } })} />
          </div>
        )}
      </>
    );
  }
  if (b.type === 'gallery')
    return (
      <>
        {b.items.map((it, j) => (
          <div key={j} className="flex flex-wrap items-center gap-2 rounded-md border border-line-2 bg-surface/60 p-2">
            {isUrl(it.url) ? <img src={it.url} alt="" className="size-10 shrink-0 rounded-sm object-cover" /> : <span className="grid size-10 shrink-0 place-items-center rounded-sm border border-dashed border-line-2 text-muted"><Images className="size-4" /></span>}
            <Input className="min-w-40 flex-1" value={it.url} placeholder="Link da imagem ou GIF (https://…)" onChange={(e) => set({ items: b.items.map((x, k) => (k === j ? { ...x, url: e.target.value.trim() } : x)) })} />
            <Input className="w-44" value={it.description} maxLength={200} placeholder="Descrição (opcional)" onChange={(e) => set({ items: b.items.map((x, k) => (k === j ? { ...x, description: e.target.value } : x)) })} />
            <span className="flex items-center gap-2 text-xs text-muted">
              Spoiler
              <Toggle checked={it.spoiler} onChange={(v) => set({ items: b.items.map((x, k) => (k === j ? { ...x, spoiler: v } : x)) })} label="Esconder como spoiler" />
            </span>
            <IconBtn icon={X} label="Tirar esta imagem" danger disabled={b.items.length === 1} onClick={() => set({ items: b.items.filter((_, k) => k !== j) })} />
          </div>
        ))}
        <Button size="sm" variant="secondary" icon={Plus} disabled={b.items.length >= 10} onClick={() => set({ items: [...b.items, { url: '', description: '', spoiler: false }] })}>
          Imagem ({b.items.length}/10)
        </Button>
      </>
    );
  if (b.type === 'separator')
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
          <span className="text-sm font-bold">Linha visível</span>
          <Toggle checked={b.divider !== false} onChange={(v) => set({ divider: v })} label="Linha visível" />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
          <span className="text-sm font-bold">Espaço grande</span>
          <Toggle checked={!!b.large} onChange={(v) => set({ large: v })} label="Espaço grande" />
        </div>
      </div>
    );
  if (b.type === 'buttons')
    return (
      <>
        {b.buttons.map((x, j) => (
          <ButtonEditor
            key={x.id}
            b={x}
            title={`${j + 1}`}
            others={others}
            onChange={(nb) => set({ buttons: b.buttons.map((y, k) => (k === j ? nb : y)) })}
            onRemove={b.buttons.length > 1 ? () => set({ buttons: b.buttons.filter((_, k) => k !== j) }) : undefined}
          />
        ))}
        <Button size="sm" variant="secondary" icon={Plus} disabled={b.buttons.length >= 5} onClick={() => set({ buttons: [...b.buttons, newButton({ label: t('Botão') })] })}>
          Botão ({b.buttons.length}/5)
        </Button>
      </>
    );
  if (b.type === 'menu') {
    const roles = b.mode !== 'reply';
    return (
      <>
        <Choice
          id={`menu-${b.id}`}
          value={b.mode}
          onChange={(v) => set({ mode: v })}
          options={[
            ['roles', 'Escolher cargos', 'quem escolhe ganha o cargo; quem desmarca perde'],
            ['reply', 'Ver respostas', 'cada opção mostra um texto só para quem escolheu'],
          ]}
        />
        <div className={cx('grid gap-2', roles && 'sm:grid-cols-[1fr_160px]')}>
          <Input value={b.placeholder} maxLength={150} placeholder={roles ? t('Escolha seus cargos') : t('Escolha uma opção')} onChange={(e) => set({ placeholder: e.target.value })} />
          {roles && (
            <span className="flex items-center gap-2 text-xs text-muted">
              Até
              <NumberInput className="!py-2" min={1} max={25} value={b.max} onChange={(v) => set({ max: Math.max(1, Math.min(25, v)) })} />
              por vez
            </span>
          )}
        </div>
        {b.options.map((o, j) => (
          <div key={o.id} className="space-y-2 rounded-md border border-line-2 bg-surface/60 p-3">
            <div className="flex items-center gap-2">
              <span className="label shrink-0 text-muted">{j + 1}</span>
              <EmojiPicker value={o.emoji} onChange={(v) => set({ options: b.options.map((y, k) => (k === j ? { ...y, emoji: v ?? '' } : y)) })} allowEmpty />
              <Input value={o.label} maxLength={100} placeholder="Nome da opção" onChange={(e) => set({ options: b.options.map((y, k) => (k === j ? { ...y, label: e.target.value } : y)) })} />
              <IconBtn icon={X} label="Tirar esta opção" danger disabled={b.options.length === 1} onClick={() => set({ options: b.options.filter((_, k) => k !== j) })} />
            </div>
            <Input value={o.description} maxLength={100} placeholder="Descrição pequena (opcional)" onChange={(e) => set({ options: b.options.map((y, k) => (k === j ? { ...y, description: e.target.value } : y)) })} />
            {roles ? (
              <RoleSinglePicker value={o.roleId} onlyAssignable onChange={(v) => set({ options: b.options.map((y, k) => (k === j ? { ...y, roleId: v } : y)) })} placeholder="Cargo desta opção" />
            ) : (
              <RichTextarea compact rows={2} maxLength={2000} value={o.reply} onChange={(v) => set({ options: b.options.map((y, k) => (k === j ? { ...y, reply: v } : y)) })} placeholder="Resposta desta opção" />
            )}
          </div>
        ))}
        <Button size="sm" variant="secondary" icon={Plus} disabled={b.options.length >= 25} onClick={() => set({ options: [...b.options, newOption()] })}>
          Opção ({b.options.length}/25)
        </Button>
      </>
    );
  }
  return null;
}

function BlockCard({ b, i, n, onChange, onMove, onDup, onRemove, others, canDup }) {
  const [open, setOpen] = useState(true);
  const meta = BLOCKS[b.type] ?? BLOCKS.text;
  const set = (patch) => onChange({ ...b, ...patch });
  return (
    <motion.div layout="position" transition={spring} className="rounded-md border border-line bg-bg/40">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={open}>
          <span className="font-mono text-[10px] text-line-2">{String(i + 1).padStart(2, '0')}</span>
          <meta.icon className="size-4 shrink-0 text-brand" />
          <span className="truncate text-sm font-bold">{meta.label}</span>
          <ChevronDown className={cx('size-4 shrink-0 text-muted transition-transform', !open && '-rotate-90')} />
        </button>
        <IconBtn icon={ArrowUp} label="Subir" disabled={i === 0} onClick={() => onMove(-1)} />
        <IconBtn icon={ArrowDown} label="Descer" disabled={i === n - 1} onClick={() => onMove(1)} />
        <IconBtn icon={Copy} label="Duplicar bloco" disabled={!canDup} onClick={onDup} />
        <IconBtn icon={Trash2} label="Apagar bloco" danger onClick={onRemove} />
      </div>
      {open && (
        <div className="space-y-3 border-t border-line p-3">
          <BlockBody b={b} set={set} others={others} />
        </div>
      )}
    </motion.div>
  );
}

// ───────────────────────── prévia ─────────────────────────
function PreviewBlock({ b, guild }) {
  const f = (s) => fillVars(s, guild);
  if (b.type === 'text') return b.content.trim() ? <DiscordMarkdown text={f(b.content)} /> : null;
  if (b.type === 'section') {
    if (!b.content.trim()) return null;
    const acc = b.accessory ?? {};
    const btn = acc.kind === 'button' && acc.button && !buttonProblem(acc.button, '') ? acc.button : null;
    return (
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <DiscordMarkdown text={f(b.content)} />
        </div>
        {btn ? (
          <div className="shrink-0 pt-0.5">
            <DcBtn b={{ label: btn.label, emoji: btn.emoji, style: btn.action === 'link' ? 'link' : btn.style, owner: true }} />
          </div>
        ) : acc.kind !== 'button' && isUrl(acc.url) ? (
          <img src={acc.url} alt="" className="size-[72px] shrink-0 rounded-md object-cover" />
        ) : null}
      </div>
    );
  }
  if (b.type === 'gallery') {
    const items = b.items.filter((x) => isUrl(x.url));
    if (!items.length) return null;
    const cols = items.length === 1 ? 'grid-cols-1' : items.length === 2 || items.length === 4 ? 'grid-cols-2' : 'grid-cols-3';
    return (
      <div className={cx('grid gap-1 overflow-hidden rounded-md', cols)}>
        {items.map((x, j) => (
          <div key={j} className="relative overflow-hidden bg-[#2b2d31]">
            <img src={x.url} alt="" className={cx('w-full object-cover', items.length === 1 ? 'max-h-72' : 'h-28', x.spoiler && 'blur-xl')} onError={(e) => (e.currentTarget.style.opacity = '0.2')} />
            {x.spoiler && <span className="absolute inset-0 grid place-items-center"><span className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-bold text-white">SPOILER</span></span>}
          </div>
        ))}
      </div>
    );
  }
  if (b.type === 'separator') return b.divider !== false ? <div className={cx('h-px bg-[#3f4147]', b.large ? 'my-3' : 'my-1')} /> : <div className={b.large ? 'h-5' : 'h-1'} />;
  if (b.type === 'buttons') {
    const ok = b.buttons.filter((x) => !buttonProblem(x, ''));
    if (!ok.length) return null;
    return (
      <div className="flex flex-wrap gap-2">
        {ok.map((x) => (
          <DcBtn key={x.id} b={{ label: x.label, emoji: x.emoji, style: x.action === 'link' ? 'link' : x.style, owner: true }} />
        ))}
      </div>
    );
  }
  if (b.type === 'menu') {
    const ok = b.options.filter((o) => o.label && (b.mode === 'reply' ? o.reply.trim() : o.roleId));
    if (!ok.length) return null;
    return (
      <div className="flex items-center justify-between rounded-[4px] border border-[#1e1f22] bg-[#1e1f22] px-3 py-2.5 text-sm text-[#949ba4]">
        <span translate={b.placeholder ? 'no' : undefined}>{b.placeholder || (b.mode === 'reply' ? 'Escolha uma opção' : 'Escolha seus cargos')}</span>
        <ChevronDown className="size-4" />
      </div>
    );
  }
  return null;
}

function Preview({ m }) {
  const { guild, roles, config } = useGuild();
  const def = isHex(config.appearance?.accentColor) ? config.appearance.accentColor : '#d4ff3f';
  const c = m.container ?? {};
  const color = c.accent === 'none' ? null : isHex(c.accent) ? c.accent : def;
  const pingRole = m.ping && !['everyone', 'here'].includes(m.ping) ? roles.find((r) => r.id === m.ping) : null;
  const ping = m.ping === 'everyone' || m.ping === 'here' ? `@${m.ping}` : pingRole ? `@${pingRole.name}` : null;
  const body = m.blocks.map((b) => <PreviewBlock key={b.id} b={b} guild={guild} />);
  const empty = !m.blocks.some(blockShows);
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-brand font-black text-ink">B</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">
            Baicon <span className="ml-1 rounded-[3px] bg-[#5865f2] px-1 text-[10px] font-bold text-white">APP</span>
            <span className="ml-2 text-xs font-normal text-[#949ba4]">Hoje às 12:00</span>
          </p>
          {ping && (
            <p className="mt-1 text-sm">
              <span className="rounded-[3px] bg-[#5865f24d] px-0.5 font-medium text-[#c9cdfb]" translate="no">
                {ping}
              </span>
            </p>
          )}
          {empty ? (
            <p className="mt-2 rounded-md border border-dashed border-[#4e5058] px-3 py-6 text-center text-xs text-[#949ba4]">A mensagem está vazia: escreva um texto ou coloque uma imagem.</p>
          ) : c.enabled !== false ? (
            <div className={cx('mt-1.5 space-y-2 overflow-hidden rounded-lg bg-[#393a41]/60 p-4', c.spoiler && 'blur-sm')} style={{ borderLeft: color ? `4px solid ${color}` : '1px solid #3f4147' }}>
              {body}
            </div>
          ) : (
            <div className="mt-1.5 space-y-2">{body}</div>
          )}
        </div>
      </div>
      {m.deleteAfter > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-[#949ba4]">
          <Timer className="size-3.5" /> Some do chat depois de {fmtTime(m.deleteAfter)}.
        </p>
      )}
    </div>
  );
}

// ───────────────────────── editor ─────────────────────────
const comparable = (m) => JSON.stringify({ ...m, sent: undefined, updatedAt: undefined, createdAt: undefined });

function Editor({ saved, all, onSaved, onBack }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [d, setD] = useState(() => structuredClone(saved));
  const [busy, setBusy] = useState('');
  const [leaving, setLeaving] = useState(false);
  const dirty = comparable(d) !== comparable(saved);
  const st = stats(d, guild);
  const tooBig = st.pieces > MAX_PIECES || st.chars > MAX_TEXT;
  const others = all.filter((m) => m.id !== d.id);
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const setC = (k, v) => setD((x) => ({ ...x, container: { ...(x.container ?? {}), [k]: v } }));
  const setBlocks = (fn) => setD((x) => ({ ...x, blocks: fn(x.blocks) }));
  const c = d.container ?? { enabled: true, accent: '', spoiler: false };
  const pingKind = !d.ping ? '' : d.ping === 'everyone' || d.ping === 'here' ? d.ping : 'role';

  useEffect(() => {
    if (!leaving) return undefined;
    const tm = setTimeout(() => setLeaving(false), 3500);
    return () => clearTimeout(tm);
  }, [leaving]);

  const save = async () => {
    const r = await api(`/guilds/${guild.id}/messages`, { method: 'POST', body: { message: d } });
    onSaved(r.message);
    setD(structuredClone(r.message));
    const u = r.updated;
    if (u?.failed?.length) toast.error(`Salvo, mas não consegui atualizar no Discord: ${u.failed[0]}`);
    else if (u?.updated === 1) toast.ok('Salvo e 1 mensagem atualizada no Discord.');
    else if (u?.updated > 1) toast.ok(`Salvo e ${u.updated} mensagens atualizadas no Discord.`);
    else toast.ok('Mensagem salva.');
    return r.message;
  };
  const run = (what, fn) => async () => {
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };
  const afterSent = (r) => {
    onSaved(r.message);
    setD((x) => ({ ...x, sent: r.message.sent }));
  };
  const send = run('send', async () => {
    const cur = dirty ? await save() : d;
    const r = await api(`/guilds/${guild.id}/messages/${cur.id}/send`, { method: 'POST', body: { channelId: cur.channelId } });
    afterSent(r);
    toast.ok('Mensagem enviada!');
  });
  const updateAll = run('update', async () => {
    const r = await api(`/guilds/${guild.id}/messages/${d.id}/update`, { method: 'POST' });
    afterSent(r);
    if (r.failed?.length) toast.error(`Não consegui atualizar ${r.failed.length}: ${r.failed[0]}`);
    else if (r.gone && !r.updated) toast.ok('As mensagens enviadas tinham sido apagadas no Discord. A lista foi limpa.');
    else toast.ok(r.updated === 1 ? '1 mensagem atualizada no Discord.' : `${r.updated} mensagens atualizadas no Discord.`);
  });
  const removeCopy = (messageId) =>
    run('copy', async () => {
      const r = await api(`/guilds/${guild.id}/messages/${d.id}/copies/${messageId}`, { method: 'DELETE' });
      afterSent(r);
      toast.ok('Apagada do Discord.');
    })();

  const move = (i, dir) =>
    setBlocks((bs) => {
      const j = i + dir;
      if (j < 0 || j >= bs.length) return bs;
      const out = [...bs];
      [out[i], out[j]] = [out[j], out[i]];
      return out;
    });

  return (
    <div className="space-y-5">
      {/* barra do topo */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3">
        <Button
          size="sm"
          variant={leaving ? 'danger' : 'secondary'}
          icon={ArrowLeft}
          onClick={() => {
            if (!dirty || leaving) onBack();
            else setLeaving(true);
          }}
        >
          {leaving ? 'Sair sem salvar?' : 'Voltar'}
        </Button>
        <Input className="min-w-48 flex-1 !py-2 font-bold" value={d.name} maxLength={60} onChange={(e) => set('name', e.target.value)} aria-label="Nome da mensagem (só aparece aqui no painel)" placeholder="Nome (só aparece aqui no painel)" />
        <span className={cx('font-mono text-[11px]', st.pieces > MAX_PIECES ? 'text-bad' : 'text-muted')} title="O Discord aceita até 40 peças por mensagem, contando textos, botões e imagens">
          {st.pieces}/{MAX_PIECES} peças
        </span>
        <span className={cx('font-mono text-[11px]', st.chars > MAX_TEXT ? 'text-bad' : 'text-muted')} title="Soma das letras de todos os textos">
          {st.chars}/{MAX_TEXT} letras
        </span>
        {dirty && <Badge tone="warn">Não salvo</Badge>}
        <Button size="sm" icon={Save} loading={busy === 'save'} disabled={!dirty} onClick={run('save', save)}>
          Salvar
        </Button>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-5">
          <Section title="Blocos" description="Monte a mensagem de cima para baixo. Use as setas para mudar a ordem.">
            <AnimatePresence initial={false}>
              {d.blocks.map((b, i) => (
                <BlockCard
                  key={b.id}
                  b={b}
                  i={i}
                  n={d.blocks.length}
                  others={others}
                  canDup={d.blocks.length < MAX_BLOCKS}
                  onChange={(nb) => setBlocks((bs) => bs.map((x, j) => (j === i ? nb : x)))}
                  onMove={(dir) => move(i, dir)}
                  onDup={() => setBlocks((bs) => [...bs.slice(0, i + 1), cloneBlock(b), ...bs.slice(i + 1)])}
                  onRemove={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}
                />
              ))}
            </AnimatePresence>
            {!d.blocks.length && <Empty icon={LayoutTemplate} title="Nenhum bloco ainda">Escolha abaixo o primeiro bloco da mensagem.</Empty>}
            <div>
              <Label hint={d.blocks.length >= MAX_BLOCKS ? `Chegou no limite de ${MAX_BLOCKS} blocos.` : undefined}>Adicionar bloco</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(BLOCKS).map(([type, meta]) => (
                  <button
                    key={type}
                    type="button"
                    disabled={d.blocks.length >= MAX_BLOCKS}
                    onClick={() => setBlocks((bs) => [...bs, newBlock(type)])}
                    className="flex items-start gap-2.5 rounded-md border border-line-2 px-3 py-2.5 text-left transition-colors hover:border-brand disabled:opacity-40"
                  >
                    <meta.icon className="mt-0.5 size-4 shrink-0 text-brand" />
                    <span>
                      <span className="block text-sm font-bold">{meta.label}</span>
                      <span className="block text-xs text-muted">{meta.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </Section>

          <Section title="Visual" description="A caixa é o fundo cinza com a barra colorida do lado.">
            <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
              <span className="text-sm">
                <b className="block">Dentro de uma caixa</b>
                <span className="text-xs text-muted">Desligado = os blocos ficam soltos no chat</span>
              </span>
              <Toggle checked={c.enabled !== false} onChange={(v) => setC('enabled', v)} label="Dentro de uma caixa" />
            </div>
            {c.enabled !== false && (
              <>
                <div>
                  <Label>Barra do lado</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip on={!c.accent} onClick={() => setC('accent', '')}>
                      Cor do servidor
                    </Chip>
                    <Chip on={c.accent === 'none'} onClick={() => setC('accent', 'none')}>
                      Sem barra
                    </Chip>
                    <Chip on={isHex(c.accent)} onClick={() => !isHex(c.accent) && setC('accent', '#d4ff3f')}>
                      Escolher cor
                    </Chip>
                    {isHex(c.accent) && <ColorInput value={c.accent} onChange={(v) => setC('accent', v.slice(0, 7))} />}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
                  <span className="text-sm">
                    <b className="block">Caixa com spoiler</b>
                    <span className="text-xs text-muted">Fica embaçada até a pessoa clicar</span>
                  </span>
                  <Toggle checked={!!c.spoiler} onChange={(v) => setC('spoiler', v)} label="Caixa com spoiler" />
                </div>
              </>
            )}
          </Section>

          <Section title="Enviar" description="Mande no canal que quiser. Pode enviar a mesma mensagem em vários canais.">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <Label>Canal</Label>
                <ChannelPicker value={d.channelId} onChange={(v) => set('channelId', v)} />
              </div>
              <div>
                <Label hint="A marcação só acontece no envio, nunca ao editar.">Marcar ao enviar</Label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['', 'Ninguém'],
                    ['everyone', '@everyone'],
                    ['here', '@here'],
                    ['role', 'Um cargo'],
                  ].map(([v, label]) => (
                    <Chip key={v} on={pingKind === v} onClick={() => set('ping', v === 'role' ? (pingKind === 'role' ? d.ping : '') || 'role' : v)}>
                      {label}
                    </Chip>
                  ))}
                </div>
                {pingKind === 'role' && (
                  <div className="mt-2">
                    <RoleSinglePicker value={/^\d+$/.test(d.ping) ? d.ping : null} onChange={(v) => set('ping', v ?? 'role')} placeholder="Cargo para marcar" />
                  </div>
                )}
              </div>
            </div>
            <div>
              <Label>Depois de enviar</Label>
              <StayOrDelete id={`del-${d.id}`} value={d.deleteAfter} onChange={(v) => set('deleteAfter', v)} what="a mensagem" />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
              <span className="text-sm">
                <b className="block">Atualizar as já enviadas ao salvar</b>
                <span className="text-xs text-muted">Mudou algo aqui? As mensagens no Discord mudam junto.</span>
              </span>
              <Toggle checked={d.autoUpdate !== false} onChange={(v) => set('autoUpdate', v)} label="Atualizar as já enviadas ao salvar" />
            </div>
            {st.problems.length > 0 && (
              <div className="rounded-md border border-warn/40 bg-warn/5 p-3 text-xs text-soft">
                <p className="mb-1 font-bold text-warn">Isso não vai aparecer no Discord:</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {st.problems.slice(0, 8).map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            {tooBig && <p className="rounded-md border border-bad/40 bg-bad/5 p-3 text-xs text-bad">A mensagem passou do limite do Discord. Tire alguns blocos, botões ou letras para conseguir enviar.</p>}
            <div className="flex flex-wrap gap-2">
              <Button icon={Send} loading={busy === 'send'} disabled={!d.channelId || tooBig || (d.ping === 'role')} onClick={send}>
                {dirty ? 'Salvar e enviar' : 'Enviar agora'}
              </Button>
              {d.sent?.length > 0 && (
                <Button variant="secondary" icon={RefreshCw} loading={busy === 'update'} disabled={dirty || tooBig} onClick={updateAll}>
                  Atualizar as enviadas
                </Button>
              )}
            </div>
            {d.ping === 'role' && <p className="text-xs text-warn">Escolha o cargo que vai ser marcado.</p>}

            <div>
              <Label>Onde já foi enviada</Label>
              {!d.sent?.length ? (
                <p className="text-sm text-muted">Ainda não foi enviada.</p>
              ) : (
                <div className="space-y-1.5">
                  {[...d.sent].reverse().map((s) => (
                    <div key={s.messageId} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-bg/60 px-3 py-2 text-sm">
                      <span className="font-bold" translate="no">#{s.channelName ?? '?'}</span>
                      <span className="text-xs text-muted">{new Date(s.at).toLocaleString('pt-BR')}</span>
                      {s.deleteAt && <Badge tone="muted">some {new Date(s.deleteAt).toLocaleString('pt-BR')}</Badge>}
                      <span className="ml-auto flex gap-1.5">
                        <Button as="a" href={s.url} target="_blank" rel="noreferrer" size="sm" variant="secondary" icon={ExternalLink}>
                          Abrir
                        </Button>
                        <ConfirmButton onConfirm={() => removeCopy(s.messageId)} label="Apagar do Discord?">
                          Apagar
                        </ConfirmButton>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Section>
        </div>

        <div className="space-y-3 xl:sticky xl:top-24">
          <p className="label text-muted">Prévia no Discord</p>
          <Preview m={d} />
          <p className="text-xs text-muted">
            {'{server}'} vira o nome do servidor e {'{members}'} o número de membros. Nas respostas dos botões, {'{user}'} marca quem clicou.
          </p>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── lista ─────────────────────────
function ListView({ list, max, onOpen, onCreate, onDuplicate, onDelete, creating }) {
  return (
    <div className="space-y-5">
      <Section title={`Suas mensagens (${list.length}/${max})`} description="Clique para editar, enviar de novo ou atualizar as que já estão no Discord.">
        {!list.length ? (
          <Empty icon={LayoutTemplate} title="Nenhuma mensagem ainda">
            Comece por um dos modelos abaixo.
          </Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {list.map((m) => {
              const chans = [...new Set((m.sent ?? []).map((s) => s.channelName).filter(Boolean))];
              return (
                <motion.div key={m.id} layout transition={spring} className="flex flex-col gap-3 rounded-md border border-line bg-bg/40 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-extrabold" translate="no">
                      {m.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {m.blocks.length === 1 ? '1 bloco' : `${m.blocks.length} blocos`} ·{' '}
                      {chans.length ? (
                        <span>
                          enviada em <span translate="no">{chans.map((x) => `#${x}`).join(', ')}</span>
                        </span>
                      ) : (
                        'ainda não enviada'
                      )}
                    </p>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-1.5">
                    <Button size="sm" icon={Pencil} onClick={() => onOpen(m.id)}>
                      Editar
                    </Button>
                    <Button size="sm" variant="secondary" icon={Copy} disabled={list.length >= max} onClick={() => onDuplicate(m)}>
                      Duplicar
                    </Button>
                    <ConfirmButton onConfirm={() => onDelete(m.id)} label="Apagar do painel?">
                      Apagar
                    </ConfirmButton>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
        {list.length > 0 && <p className="text-xs text-muted">Apagar aqui não apaga o que já foi enviado; só os botões dessas mensagens param de funcionar.</p>}
      </Section>

      <Section title="Criar nova" description="Escolha um modelo para começar. Dá para mudar tudo depois.">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {TEMPLATES.map((tp) => (
            <button
              key={tp.key}
              type="button"
              disabled={list.length >= max || !!creating}
              onClick={() => onCreate(tp)}
              className="group relative rounded-md border border-line-2 p-4 text-left transition-colors hover:border-brand disabled:opacity-40"
            >
              <span className="flex items-center gap-2">
                {creating === tp.key ? <Spinner className="!size-4" /> : <Plus className="size-4 text-brand" />}
                <span className="font-extrabold">{tp.title}</span>
              </span>
              <span className="mt-1 block text-xs text-muted">{tp.hint}</span>
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

export default function Messages() {
  const { guild } = useGuild();
  const toast = useToast();
  const [list, setList] = useState(null);
  const [max, setMax] = useState(50);
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState('');

  useEffect(() => {
    api(`/guilds/${guild.id}/messages`)
      .then((r) => {
        setList(r.messages);
        setMax(r.max);
      })
      .catch((e) => {
        toast.error(e.message);
        setList([]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guild.id]);

  const upsert = (m) => setList((l) => (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]));
  const create = async (input, key) => {
    setCreating(key);
    try {
      const r = await api(`/guilds/${guild.id}/messages`, { method: 'POST', body: { message: input } });
      upsert(r.message);
      setOpenId(r.message.id);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setCreating('');
    }
  };
  const remove = async (id) => {
    try {
      await api(`/guilds/${guild.id}/messages/${id}`, { method: 'DELETE' });
      setList((l) => l.filter((x) => x.id !== id));
      toast.ok('Mensagem apagada do painel.');
    } catch (e) {
      toast.error(e.message);
    }
  };

  const open = list?.find((m) => m.id === openId) ?? null;
  return (
    <div className="space-y-5">
      <PageHeader
        icon={LayoutTemplate}
        title="Mensagens e embeds"
        description="Monte mensagens no visual novo do Discord com textos, imagens, botões de link, botões de cargo e menus. Envie em qualquer canal e edite depois."
      />
      {list === null ? (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      ) : open ? (
        <Editor key={open.id} saved={open} all={list} onSaved={upsert} onBack={() => setOpenId(null)} />
      ) : (
        <ListView
          list={list}
          max={max}
          creating={creating}
          onOpen={setOpenId}
          onCreate={(tp) => create(tp.make(), tp.key)}
          onDuplicate={(m) => create({ ...m, id: undefined, sent: undefined, name: `${m.name} (cópia)`.slice(0, 60) }, 'dup')}
          onDelete={remove}
        />
      )}
    </div>
  );
}
