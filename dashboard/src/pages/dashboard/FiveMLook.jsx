// "Visual" da FiveM: cards V2 (emoji, título, texto, cor, imagem), botões (texto, emoji, cor) e emojis de status.
// Os padrões espelham bot/src/db/defaults.js → fivem.look. Outras páginas (Cidade RP) usam os mesmos editores com os
// padrões delas: <LookSection spec={...}> (ou useLook(s, spec) fora da seção).
import { createContext, useContext, useState } from 'react';
import { motion } from 'motion/react';
import { ExternalLink, RotateCcw } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { Button, ColorInput, Input, Section, Tabs, Textarea, cx, ease } from '../../components/ui.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { getIn } from '../../lib/api.js';
import { DiscordMarkdown, LAYOUT_DEFAULT, LayoutFields, PanelPreview } from '../../components/PanelDesigner.jsx';

export const LOOK_DEFAULT = {
  cards: {
    farm: { emoji: '📦', title: 'Farm da facção', text: '', color: '', image: '', layout: { ...LAYOUT_DEFAULT } },
    chest: { emoji: '🗄️', title: 'Baú da facção', text: '', color: '', image: '', layout: { ...LAYOUT_DEFAULT } },
    ponto: { emoji: '⏱️', title: 'Bate-ponto', text: '', color: '', image: '', layout: { ...LAYOUT_DEFAULT } },
    recruit: { emoji: '📝', title: 'Alistamento', color: '', image: '', layout: { ...LAYOUT_DEFAULT } },
    city: { emoji: '🌆', text: '', color: '', layout: { ...LAYOUT_DEFAULT, imagePos: 'end', buttonPos: 'bottom' } },
    farmReq: { emoji: '📦', title: 'Entrega de farm', color: '' },
    absence: { emoji: 'bc:time', title: 'Pedido de ausência', color: '' },
    recruitReq: { emoji: '📝', title: 'Pedido de alistamento', color: '' },
    ficha: { emoji: '🪪', title: 'Ficha de', color: '' },
    meta: { emoji: '📦', title: 'Meta de', color: '' },
    action: { emoji: '🎯', color: '' },
    order: { emoji: '🚚', title: 'Encomenda', color: '' },
  },
  buttons: {
    farmReg: { label: 'Registrar farm', emoji: 'bc:plus', style: 'success' },
    farmMeta: { label: 'Minha meta', emoji: 'bc:mov', style: 'secondary' },
    farmAus: { label: 'Justificar ausência', emoji: 'bc:time', style: 'secondary' },
    chestDep: { label: 'Depositar', emoji: '📥', style: 'success' },
    chestRet: { label: 'Retirar', emoji: '📤', style: 'danger' },
    chestHist: { label: 'Movimentações', emoji: 'bc:register', style: 'secondary' },
    pontoStart: { label: 'Iniciar', emoji: '🟢', style: 'success' },
    pontoPause: { label: 'Pausar / Retomar', emoji: '⏸️', style: 'secondary' },
    pontoEnd: { label: 'Encerrar', emoji: '🔴', style: 'danger' },
    pontoMe: { label: 'Minhas horas', emoji: 'bc:time', style: 'secondary' },
    recruit: { label: 'Fazer alistamento', emoji: 'bc:register', style: 'success' },
    approve: { label: 'Aprovar', emoji: 'bc:ok', style: 'success' },
    adjust: { label: 'Ajustar quantidade', emoji: 'bc:edit', style: 'secondary' },
    refuse: { label: 'Recusar', emoji: 'bc:cancel', style: 'danger' },
    advGive: { label: 'Dar advertência', emoji: 'bc:advertence', style: 'danger' },
    advRemove: { label: 'Tirar advertência', emoji: 'bc:ok', style: 'secondary' },
    actJoin: { label: 'Participar', emoji: 'bc:plus', style: 'success' },
    actLeave: { label: 'Sair', emoji: 'bc:cancel', style: 'secondary' },
    actWin: { label: 'Vitória', emoji: '✅', style: 'secondary' },
    actLoss: { label: 'Derrota', emoji: '❌', style: 'secondary' },
    actCancel: { label: 'Cancelar', emoji: '🗑️', style: 'danger' },
    ordMaking: { label: 'Em produção', emoji: '🔨', style: 'secondary' },
    ordReady: { label: 'Pronta', emoji: '📦', style: 'secondary' },
    ordDelivered: { label: 'Entregue', emoji: 'bc:ok', style: 'success' },
    ordCancel: { label: 'Cancelar', emoji: 'bc:cancel', style: 'danger' },
    cityConnect: { label: 'Conectar', emoji: '🎮', style: 'link' },
    cityRefresh: { label: 'Atualizar', emoji: '🔄', style: 'secondary' },
  },
  emojis: {
    trophy: '🏆', medal1: '🥇', medal2: '🥈', medal3: '🥉', goalOk: '✅', low: '⚠️',
    onDuty: '🟢', paused: '⏸️', farmIn: '📦', orderOut: '🚚', adjust: '🛠️', pending: '🕐',
    online: '🟢', offline: '🔴', actions: '🎯',
  },
};

// para que serve cada botão (aparece ao lado do campo)
const BTN_INFO = {
  approve: 'Aprovar (farm, ausência e alistamento)',
  refuse: 'Recusar (farm, ausência e alistamento)',
  adjust: 'Ajustar a quantidade do farm',
  actWin: 'Marcar vitória',
  actLoss: 'Marcar derrota',
  actCancel: 'Cancelar a ação',
  ordCancel: 'Cancelar a encomenda',
  cityConnect: 'Link para entrar na cidade',
};
const EMOJI_INFO = {
  trophy: ['Troféu', 'Títulos de ranking (farm e ponto)'],
  medal1: ['1º lugar', 'Vazio = mostra “1.”'],
  medal2: ['2º lugar', 'Vazio = mostra “2.”'],
  medal3: ['3º lugar', 'Vazio = mostra “3.”'],
  goalOk: ['Meta batida', 'Ao lado de quem bateu a meta'],
  low: ['Estoque baixo', 'No painel e no aviso do log'],
  onDuty: ['Em serviço', 'Lista de quem está com ponto aberto'],
  paused: ['Ponto pausado', 'Lista de quem está com ponto aberto'],
  farmIn: ['Farm entrou no baú', 'Histórico do baú'],
  orderOut: ['Encomenda saiu do baú', 'Histórico do baú'],
  adjust: ['Ajuste do baú', 'Quando mudam o número pelo site'],
  pending: ['Encomenda pendente', 'Os outros status usam o emoji do botão'],
  online: ['Cidade online', 'Painel e aviso de quando volta'],
  offline: ['Cidade offline', 'Painel e aviso de quando cai'],
  actions: ['Ações', 'Linha de ações na ficha'],
};
export const DC = { success: 'bg-[#248046]', secondary: 'bg-[#4e5058]', danger: 'bg-[#da373c]', primary: 'bg-[#5865f2]', link: 'bg-[#4e5058]' };
const STYLE_OPTS = [
  ['primary', 'Azul'],
  ['secondary', 'Cinza'],
  ['success', 'Verde'],
  ['danger', 'Vermelho'],
];
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v ?? '');

/** Padrões e textos de ajuda do editor (FiveM por padrão). */
export const FIVEM_SPEC = { defaults: LOOK_DEFAULT, btnInfo: BTN_INFO, emojiInfo: EMOJI_INFO, system: 'fivem' };
export const LookSpec = createContext(FIVEM_SPEC);

/** Cor padrão dos cards da FiveM (a do sistema em Cores, senão a de destaque). */
export function useAccent() {
  const { config } = useGuild();
  const a = config.appearance ?? {};
  const sys = a.colors?.systems?.fivem;
  return isHex(sys) ? sys : isHex(a.accentColor) ? a.accentColor : '#d4ff3f';
}

/** Leitura do visual atual (rascunho), já com os padrões. */
export function useLook(s, spec) {
  const ctx = useContext(LookSpec);
  const D = (spec ?? ctx).defaults;
  const look = s.draft.look ?? D;
  const accent = useAccent();
  const card = (k, paths = {}) => {
    const v = { ...D.cards[k], ...(look.cards?.[k] ?? {}) };
    for (const [f, p] of Object.entries(paths)) v[f] = getIn(s.draft, p) ?? '';
    return v;
  };
  return {
    card,
    btn: (k) => ({ ...D.buttons[k], ...(look.buttons?.[k] ?? {}) }),
    emo: (k) => look.emojis?.[k] ?? D.emojis[k],
    color: (k, auto) => (isHex(card(k).color) ? card(k).color : (auto ?? accent)),
    title: (k) => card(k).title?.trim() || D.cards[k].title || '',
  };
}

// ── prévia no estilo do Discord ──
export function DcButton({ b }) {
  if (!b) return null;
  return (
    <span className={cx('flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold text-white', DC[b.style] ?? DC.secondary)}>
      {b.emoji && <EmojiGlyph value={b.emoji} size={15} />}
      {b.label}
      {b.style === 'link' && <ExternalLink className="size-3 opacity-70" />}
    </span>
  );
}

/**
 * Card V2: barra colorida, título com emoji, texto, imagem e botões.
 * Com `layout` (painéis fixos), segue a organização escolhida: onde vai a imagem e os botões, rodapé…
 */
export function DiscordCard({ emoji, title, accent, text, image, children, buttons = [], rows, layout, layoutDefaults, note }) {
  const lines = rows ?? [buttons];
  if (layout)
    return (
      <PanelPreview
        layout={layout}
        defaults={layoutDefaults}
        head={
          <div className="mt-1">
            <p className="flex items-center gap-1.5 text-lg font-bold leading-snug text-white">
              {emoji && <EmojiGlyph value={emoji} size={20} />}
              <span className="min-w-0 break-words" translate="no">{title}</span>
            </p>
            {text && <DiscordMarkdown text={text} className="mt-1" />}
          </div>
        }
        image={image}
        body={children ? <div className="space-y-1 text-sm">{children}</div> : null}
        actions={lines.filter((r) => r?.filter(Boolean).length)}
        note={note}
        accent={accent}
      />
    );
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="rounded-md border-l-4 bg-[#2b2d31] p-3.5" style={{ borderLeftColor: accent || '#d4ff3f' }}>
        <p className="flex items-center gap-1.5 text-lg font-bold leading-snug text-white">
          {emoji && <EmojiGlyph value={emoji} size={20} />}
          <span className="min-w-0 break-words">{title}</span>
        </p>
        {text && <p className="mt-1 whitespace-pre-wrap text-sm">{text}</p>}
        {children && <div className="mt-1 space-y-1 text-sm">{children}</div>}
        {/^https?:\/\/\S+$/.test(image ?? '') && <img src={image} alt="" className="mt-2.5 max-h-44 w-full rounded object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        {lines.map((r, i) =>
          r?.filter(Boolean).length ? (
            <div key={i} className="mt-2.5 flex flex-wrap gap-1.5">
              {r.filter(Boolean).map((b, j) => (
                <DcButton key={j} b={b} />
              ))}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

// ── campos ──
function Block({ label, hint, children }) {
  return (
    <div>
      {label && <span className="label mb-2 block text-muted">{label}</span>}
      {children}
      {hint && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
    </div>
  );
}

function ColorPick({ value, onChange, autoHint }) {
  const accent = useAccent();
  const custom = isHex(value);
  return (
    <Block label="Cor da barra" hint={autoHint}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onChange('')} className={cx('flex h-11 items-center gap-2 rounded-md border px-3 text-xs font-bold transition-colors', !custom ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
          <span className="size-3.5 rounded-sm" style={{ background: accent }} /> Padrão
        </button>
        <button type="button" onClick={() => !custom && onChange(accent)} className={cx('flex h-11 items-center rounded-md border px-3 text-xs font-bold transition-colors', custom ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
          Escolher cor
        </button>
        {custom && <ColorInput value={value} onChange={(v) => onChange(v.slice(0, 7))} />}
      </div>
    </Block>
  );
}

/**
 * Editor de um card. fields: emoji, title, text, color, image.
 * paths: campos que moram em outro lugar da configuração (ex.: { text: 'recruit.panelText' }).
 */
export function CardFields({ s, k, fields = ['emoji', 'title', 'color'], paths = {}, titleHint, textHint, colorHint, titlePlaceholder }) {
  const { card } = useLook(s);
  const { defaults: D } = useContext(LookSpec);
  const v = card(k, paths);
  const def = D.cards[k];
  const set = (f, val) => s.set(paths[f] ?? `look.cards.${k}.${f}`, val);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[auto_1fr] items-start gap-3">
        <Block label="Emoji">
          <EmojiPicker value={v.emoji} onChange={(x) => set('emoji', x)} allowEmpty />
        </Block>
        {fields.includes('title') ? (
          <Block label="Título" hint={titleHint}>
            <Input value={v.title ?? ''} onChange={(e) => set('title', e.target.value.slice(0, 80))} placeholder={titlePlaceholder ?? def.title} />
          </Block>
        ) : (
          <Block label="Título" hint={titleHint}>
            <p className="flex h-11 items-center text-sm text-muted">{titlePlaceholder}</p>
          </Block>
        )}
      </div>
      {fields.includes('text') && (
        <Block label="Texto" hint={textHint ?? 'Embaixo do título. Aceita **negrito**, *itálico*, emojis e links.'}>
          <Textarea rows={3} value={v.text ?? ''} onChange={(e) => set('text', e.target.value.slice(0, 1000))} placeholder="Opcional" />
        </Block>
      )}
      {fields.includes('image') && (
        <Block label="Imagem (opcional)" hint="Link https de uma imagem (banner). Aparece dentro do card.">
          <Input value={v.image ?? ''} onChange={(e) => set('image', e.target.value.trim().slice(0, 400))} placeholder="https://…/banner.png" />
        </Block>
      )}
      {fields.includes('color') && <ColorPick value={v.color} onChange={(x) => set('color', x)} autoHint={colorHint} />}
    </div>
  );
}

/** Uma linha por botão: emoji, texto e cor. */
export function ButtonFields({ s, keys }) {
  const { btn } = useLook(s);
  const { defaults: D, btnInfo } = useContext(LookSpec);
  return (
    <div className="space-y-2">
      {keys.map((k) => {
        const b = btn(k);
        const def = D.buttons[k];
        const set = (f, v) => s.set(`look.buttons.${k}.${f}`, v);
        return (
          <div key={k} className="rounded-md border border-line bg-bg/60 p-2.5">
            <p className="mb-2 text-xs text-muted">{btnInfo?.[k] ?? `Botão “${def.label}”`}</p>
            <div className="flex flex-wrap items-center gap-2">
              <EmojiPicker value={b.emoji} onChange={(v) => set('emoji', v)} allowEmpty />
              <Input value={b.label} onChange={(e) => set('label', e.target.value.slice(0, 40))} placeholder={def.label} className="!w-auto min-w-0 flex-1" />
              {def.style !== 'link' ? (
                <div className="flex gap-1" role="radiogroup" aria-label="Cor do botão">
                  {STYLE_OPTS.map(([st, name]) => (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      aria-checked={b.style === st}
                      title={name}
                      aria-label={name}
                      onClick={() => set('style', st)}
                      className={cx('size-8 rounded-sm border-2 transition', DC[st], b.style === st ? 'border-paper' : 'border-transparent opacity-50 hover:opacity-100')}
                    />
                  ))}
                </div>
              ) : (
                <span className="px-1 text-xs text-muted">botão de link (cinza)</span>
              )}
            </div>
          </div>
        );
      })}
      <p className="text-xs text-muted">Texto vazio volta ao padrão. Emoji vazio = botão sem emoji.</p>
    </div>
  );
}

/** Emojis de status. */
export function EmojiFields({ s, keys }) {
  const { emo } = useLook(s);
  const { emojiInfo } = useContext(LookSpec);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {keys.map((k) => (
        <div key={k} className="flex items-center gap-3 rounded-md border border-line bg-bg/60 px-3 py-2">
          <EmojiPicker value={emo(k)} onChange={(v) => s.set(`look.emojis.${k}`, v)} allowEmpty />
          <span className="min-w-0 text-sm">
            <b className="block truncate">{emojiInfo?.[k]?.[0] ?? k}</b>
            <span className="block text-xs text-muted">{emojiInfo?.[k]?.[1] ?? ''}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

const Sub = ({ children }) => <p className="label border-t border-line pt-4 text-muted first:border-0 first:pt-0">{children}</p>;

/**
 * Seção "Visual": abas (uma por mensagem), editores à esquerda e prévia à direita.
 * tabs: [{ id, label, cards: [{ k, ...props do CardFields }], buttons: [...], emojis: [...], preview }]
 */
export function LookSection({ s, tabs, spec: specProp, note: footNote, title = 'Visual no Discord', description = 'Emoji, título, texto, cor e imagem de cada mensagem, onde ficam a imagem, os botões e o rodapé nos painéis, e o texto, emoji e cor de cada botão. O emoji pode ser do servidor, um seu, do pacote Baicon ou um comum.' }) {
  const [tab, setTab] = useState(tabs[0].id);
  const t = tabs.find((x) => x.id === tab) ?? tabs[0];
  const ctx = useContext(LookSpec);
  const spec = specProp ?? ctx;
  const D = spec.defaults;
  const L = useLook(s, spec);
  const reset = () => {
    for (const c of t.cards ?? []) s.set(`look.cards.${c.k}`, { ...D.cards[c.k] });
    for (const k of t.buttons ?? []) s.set(`look.buttons.${k}`, { ...D.buttons[k] });
    for (const k of t.emojis ?? []) s.set(`look.emojis.${k}`, D.emojis[k]);
  };
  return (
    <LookSpec.Provider value={spec}>
    <Section
      title={title}
      description={description}
      action={
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reset} title="Volta só esta aba ao padrão (salve para aplicar)">
          Padrão
        </Button>
      }
    >
      {tabs.length > 1 && <Tabs id={`look-${tabs[0].id}`} tabs={tabs.map((x) => ({ value: x.id, label: x.label }))} value={tab} onChange={setTab} />}
      <motion.div key={t.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }} className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          {(t.cards ?? []).map((c) => (
            <div key={c.k} className="space-y-4">
              <Sub>{c.name ?? 'Mensagem'}</Sub>
              <CardFields s={s} {...c} />
            </div>
          ))}
          {t.layout && (
            <>
              <Sub>Organização</Sub>
              <LayoutFields
                value={L.card(t.layout.k).layout}
                defaults={D.cards[t.layout.k].layout}
                onChange={(x) => s.set(`look.cards.${t.layout.k}.layout`, x)}
                system={spec.system}
                accent="bar"
                buttons={t.layout.buttons}
                note={t.layout.note}
              />
            </>
          )}
          {t.buttons?.length > 0 && (
            <>
              <Sub>Botões</Sub>
              <ButtonFields s={s} keys={t.buttons} />
            </>
          )}
          {t.emojis?.length > 0 && (
            <>
              <Sub>Emojis</Sub>
              <EmojiFields s={s} keys={t.emojis} />
            </>
          )}
          {t.note && <p className="text-xs text-muted">{t.note}</p>}
        </div>
        <div className="xl:sticky xl:top-24 xl:self-start">
          <p className="label mb-2 text-muted">Pré-visualização</p>
          {t.preview}
          <p className="mt-2 text-xs text-muted">{footNote ?? 'Salve e o bot atualiza os painéis publicados sozinho. Mensagens antigas (pedidos, ações, encomendas) mudam na próxima vez que alguém mexer nelas.'}</p>
        </div>
      </motion.div>
    </Section>
    </LookSpec.Provider>
  );
}
