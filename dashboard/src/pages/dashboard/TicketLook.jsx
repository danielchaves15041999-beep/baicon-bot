// "Mensagens do ticket": emoji, título, texto extra e cor dos logs, da call, do fechamento, da DM e da nota.
// Os padrões espelham bot/src/db/defaults.js → tickets.look.
import { useState } from 'react';
import { motion } from 'motion/react';
import { ExternalLink, FileText, RotateCcw } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { Button, ColorInput, Input, Section, Tabs, cx, ease } from '../../components/ui.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { DiscordMarkdown, RichTextarea, useSystemAccent } from '../../components/PanelDesigner.jsx';

export const TICKET_LOOK_DEFAULT = {
  openLog: { emoji: '🎫', title: 'Ticket aberto', text: '', color: '' },
  callCard: { emoji: '🔊', title: 'Call do ticket', text: '', color: '', joinLabel: 'Entrar na call', endLabel: 'Encerrar call', endEmoji: 'bc:mute' },
  callLog: { emoji: '🔊', title: 'Call de ticket criada', text: '', color: '' },
  callEnded: { emoji: '🔇', text: '', color: '' },
  closedChannel: { emoji: '🔒', title: 'Ticket fechado', text: '', color: '' },
  closedLog: { emoji: '🎫', title: 'Ticket fechado', text: '', color: '' },
  dm: { emoji: '🎫', title: 'Seu ticket foi fechado', text: '', color: '', image: '', rateText: 'Como foi o atendimento?', transcriptText: 'Transcrição da conversa:' },
  ratingLog: { emoji: '⭐', title: 'Avaliação de ticket', text: '', color: '' },
};

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v ?? '');
const VARS = [
  ['num', 'número'],
  ['tipo', 'tipo do ticket'],
  ['usuario', 'quem abriu'],
  ['servidor', 'nome do servidor'],
  ['motivo', 'motivo do fechamento'],
  ['por', 'quem fez a ação'],
];
// exemplos da prévia: no título vai texto simples, no texto vai a menção (aparece como no Discord)
const fill = (s, v) => String(s ?? '').replace(/\{(num|tipo|usuario|servidor|motivo|por)\}/g, (_, k) => v[k] ?? '');

/** Cor padrão de cada mensagem (a mesma que o bot usa quando a cor fica vazia). */
function useDefaults() {
  const { config } = useGuild();
  const accent = useSystemAccent('tickets');
  const c = config.appearance?.colors ?? {};
  const sys = config.appearance?.colors?.systems?.tickets;
  const pick = (k, def) => (isHex(c[k]) ? c[k] : def);
  const gold = isHex(sys) ? sys : pick('gold', '#eab308');
  return { openLog: accent, callCard: accent, callLog: accent, callEnded: pick('warning', '#f59e0b'), closedChannel: pick('danger', '#ef4444'), closedLog: accent, dm: accent, ratingLog: gold };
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

function ColorPick({ value, def, onChange }) {
  const custom = isHex(value);
  return (
    <Block label="Cor da barra">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onChange('')} className={cx('flex h-11 items-center gap-2 rounded-md border px-3 text-xs font-bold transition-colors', !custom ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
          <span className="size-3.5 rounded-sm" style={{ background: def }} /> Padrão
        </button>
        <button type="button" onClick={() => !custom && onChange(def)} className={cx('flex h-11 items-center rounded-md border px-3 text-xs font-bold transition-colors', custom ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}>
          Escolher cor
        </button>
        {custom && <ColorInput value={value} onChange={(v) => onChange(v.slice(0, 7))} />}
      </div>
    </Block>
  );
}

/** Editor de uma mensagem: emoji + título, texto extra, cor e os campos próprios dela. */
function CardFields({ s, k, look, defColor, noTitle, textHint, children }) {
  const v = look(k);
  const def = TICKET_LOOK_DEFAULT[k];
  const set = (f, x) => s.set(`look.${k}.${f}`, x);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[auto_1fr] items-start gap-3">
        <Block label="Emoji">
          <EmojiPicker value={v.emoji} onChange={(x) => set('emoji', x)} allowEmpty />
        </Block>
        {noTitle ? (
          <Block label="Título">
            <p className="flex h-11 items-center text-sm text-muted">{noTitle}</p>
          </Block>
        ) : (
          <Block label="Título" hint="Vazio volta ao padrão.">
            <Input value={v.title ?? ''} onChange={(e) => set('title', e.target.value.slice(0, 80))} placeholder={def.title} />
          </Block>
        )}
      </div>
      <Block label="Texto extra (opcional)" hint={textHint ?? 'Aparece embaixo das informações. Aceita **negrito**, emojis, cargos e as variáveis acima.'}>
        <RichTextarea compact rows={2} maxLength={1000} value={v.text ?? ''} onChange={(x) => set('text', x)} placeholder="Vazio = nada a mais" />
      </Block>
      {children}
      <ColorPick value={v.color} def={defColor} onChange={(x) => set('color', x)} />
    </div>
  );
}

// ── prévia no estilo do Discord (a mesma ordem que o bot monta) ──
function DcBtn({ label, emoji, style = 'secondary' }) {
  const bg = { success: 'bg-[#248046]', secondary: 'bg-[#4e5058]', danger: 'bg-[#da373c]', link: 'bg-[#4e5058]' }[style];
  return (
    <span className={cx('flex items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-[13px] font-semibold text-white', bg)}>
      {emoji && <EmojiGlyph value={emoji} size={15} />}
      {label && <span translate="no">{label}</span>}
      {style === 'link' && <ExternalLink className="size-3 opacity-70" />}
    </span>
  );
}

function Preview({ accent, emoji, title, body, extra, image, footer, buttons, children }) {
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="overflow-hidden rounded-lg bg-[#393a41]/60 p-4" style={{ borderLeft: `4px solid ${accent}` }}>
        {title != null && (
          <p className="flex items-center gap-1.5 text-lg font-bold leading-snug text-white">
            {emoji && <EmojiGlyph value={emoji} size={20} />}
            <span className="min-w-0 break-words" translate="no">{title}</span>
          </p>
        )}
        {body && <DiscordMarkdown owner={false} text={body} className={title != null ? 'mt-0.5' : ''} />}
        {extra && <DiscordMarkdown text={extra} className="mt-0.5" />}
        {/^https?:\/\/\S+$/.test(image ?? '') && <img src={image} alt="" className="mt-2 max-h-44 w-full rounded-md object-cover" onError={(e) => (e.currentTarget.style.opacity = '0.2')} />}
        {children}
        {footer && (
          <>
            <div className="my-3 h-px bg-[#3f4147]" />
            <p className="text-xs text-[#949ba4]">{footer}</p>
          </>
        )}
        {buttons?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {buttons.map((b, i) => (
              <DcBtn key={i} {...b} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const FileMock = ({ name }) => (
  <div className="mt-2 flex items-center gap-3 rounded-md border border-[#2b2d31] bg-[#2b2d31] px-3 py-2.5">
    <FileText className="size-7 shrink-0 text-[#949ba4]" />
    <span className="min-w-0">
      <span className="block truncate text-sm text-[#00a8fc]">{name}</span>
      <span className="block text-[11px] text-[#949ba4]">12.4 KB</span>
    </span>
  </div>
);

const Sub = ({ children }) => <p className="label border-t border-line pt-4 text-muted first:border-0 first:pt-0">{children}</p>;

/** Seção "Mensagens do ticket": abas, editores à esquerda e prévias à direita. */
export function TicketLookSection({ s }) {
  const { guild } = useGuild();
  const [tab, setTab] = useState('abertura');
  const colors = useDefaults();
  const look = (k) => ({ ...TICKET_LOOK_DEFAULT[k], ...(s.draft.look?.[k] ?? {}) });
  const buttons = s.draft.buttons ?? {};
  const rateEmoji = buttons.rateEmoji || '⭐';
  // emoji da nota dentro do texto (o do pacote vai como {bc:nome})
  const starText = rateEmoji.startsWith('bc:') ? `{${rateEmoji}}` : rateEmoji;
  const callEmoji = buttons.callEmoji ?? 'bc:voice';
  // exemplos: título com texto simples, texto com menções
  const plain = { num: '0001', tipo: 'Suporte', usuario: '@joao', servidor: guild?.name ?? 'Servidor', motivo: 'Resolvido', por: '@ana' };
  const rich = { ...plain, usuario: '<@1>', por: '<@2>' };
  const head = (k) => fill(String(look(k).title ?? '').trim() || TICKET_LOOK_DEFAULT[k].title, plain).trim();
  const extra = (k) => fill(look(k).text, rich).trim();
  const color = (k) => (isHex(look(k).color) ? look(k).color : colors[k]);
  const reg = 'Registro • hoje às 14:32';
  const P = (k, props) => <Preview accent={color(k)} emoji={look(k).emoji} title={head(k)} extra={extra(k)} {...props} />;
  const cc = look('callCard');
  const emptyMins = Number(s.draft.voice?.emptyMinutes ?? 5) || 0;
  const dm = look('dm');
  const rateAsk = fill(String(dm.rateText ?? '').trim(), plain).trim();

  const tabs = [
    {
      id: 'abertura',
      label: 'Abertura',
      cards: [{ k: 'openLog', name: 'Log “Ticket aberto”' }],
      preview: (
        <>
          {P('openLog', { body: '**#0001** · Suporte\n**Por:** <@1>\n**Canal:** <#0>', footer: reg })}
          <p className="mt-2 text-xs text-muted">
            Quando o ticket fecha, a linha do canal vira <code className="text-paper">#suporte-0001 · fechado</code>, em vez de “# desconhecido”.
          </p>
        </>
      ),
    },
    {
      id: 'call',
      label: 'Call',
      cards: [
        {
          k: 'callCard',
          name: 'Aviso da call no ticket',
          extraFields: (
            <div className="space-y-2">
              <span className="label block text-muted">Botões</span>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-bg/60 p-2.5">
                <EmojiGlyph value={callEmoji} size={20} />
                <Input value={cc.joinLabel ?? ''} onChange={(e) => s.set('look.callCard.joinLabel', e.target.value.slice(0, 40))} placeholder={TICKET_LOOK_DEFAULT.callCard.joinLabel} className="!w-auto min-w-0 flex-1" />
                <span className="text-xs text-muted">botão de link (emoji de “Criar call”)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-bg/60 p-2.5">
                <EmojiPicker value={cc.endEmoji} onChange={(x) => s.set('look.callCard.endEmoji', x)} allowEmpty />
                <Input value={cc.endLabel ?? ''} onChange={(e) => s.set('look.callCard.endLabel', e.target.value.slice(0, 40))} placeholder={TICKET_LOOK_DEFAULT.callCard.endLabel} className="!w-auto min-w-0 flex-1" />
              </div>
            </div>
          ),
        },
        { k: 'callEnded', name: 'Aviso de call encerrada', noTitle: 'Sem título: só o emoji antes da frase' },
        { k: 'callLog', name: 'Log “Call de ticket criada”' },
      ],
      preview: (
        <div className="space-y-3">
          {P('callCard', {
            body: 'Call criada por <@2> para este atendimento: <#0>\nÉ só clicar para entrar, <@1>.',
            footer: emptyMins ? `A call é apagada se ficar vazia por ${emptyMins} min e quando o ticket fechar.` : 'A call é apagada quando o ticket fechar.',
            buttons: [
              { label: String(cc.joinLabel ?? '').trim() || TICKET_LOOK_DEFAULT.callCard.joinLabel, emoji: callEmoji, style: 'link' },
              { label: String(cc.endLabel ?? '').trim() || TICKET_LOOK_DEFAULT.callCard.endLabel, emoji: cc.endEmoji, style: 'danger' },
            ],
          })}
          <Preview accent={color('callEnded')} extra={extra('callEnded')}>
            <div className="flex items-center gap-1.5 text-sm">
              {look('callEnded').emoji && <EmojiGlyph value={look('callEnded').emoji} size={18} />}
              <DiscordMarkdown owner={false} text="A call foi encerrada por <@2>. Durou 12 min." />
            </div>
          </Preview>
          {P('callLog', { body: '**#0001** · Suporte\n**Por:** <@2>\n**Call:** <#0>', footer: reg })}
          <p className="text-xs text-muted">Quando a call acaba, o aviso e o log mostram o nome dela e quanto durou, em vez de “# desconhecido”.</p>
        </div>
      ),
    },
    {
      id: 'fechamento',
      label: 'Fechamento',
      cards: [
        { k: 'closedChannel', name: 'Aviso no canal do ticket' },
        { k: 'closedLog', name: 'Log “Ticket fechado” (resumo)' },
      ],
      preview: (
        <div className="space-y-3">
          {P('closedChannel', { body: 'Fechado por <@2>\n**Motivo:** Resolvido\nEste canal será apagado em 10 segundos.' })}
          {P('closedLog', {
            body: '**#0001** · Suporte\n**Aberto por:** <@1>\n**Assumido por:** <@2>\n**Fechado por:** <@2>\n**Motivo:** Resolvido\n**Duração:** 24 min • **Mensagens:** 18',
            footer: reg,
            children: <FileMock name="ticket-0001.html" />,
          })}
        </div>
      ),
    },
    {
      id: 'dm',
      label: 'DM e nota',
      cards: [
        {
          k: 'dm',
          name: 'DM para quem abriu',
          textHint: 'Aparece embaixo do nome do servidor. Ex.: um agradecimento ou um link.',
          extraFields: (
            <div className="space-y-4">
              <Block label="Imagem (opcional)" hint="Link https de uma imagem (banner). Aparece dentro da DM.">
                <Input value={dm.image ?? ''} onChange={(e) => s.set('look.dm.image', e.target.value.trim().slice(0, 400))} placeholder="https://…/banner.png" />
              </Block>
              <div className="grid gap-4 sm:grid-cols-2">
                <Block label="Pergunta da nota" hint="Em cima dos 5 botões. O emoji deles fica em “Mensagem do ticket”.">
                  <Input value={dm.rateText ?? ''} onChange={(e) => s.set('look.dm.rateText', e.target.value.slice(0, 120))} placeholder={TICKET_LOOK_DEFAULT.dm.rateText} />
                </Block>
                <Block label="Texto da transcrição" hint="Em cima do arquivo da conversa.">
                  <Input value={dm.transcriptText ?? ''} onChange={(e) => s.set('look.dm.transcriptText', e.target.value.slice(0, 120))} placeholder={TICKET_LOOK_DEFAULT.dm.transcriptText} />
                </Block>
              </div>
            </div>
          ),
        },
        { k: 'ratingLog', name: 'Log da nota' },
      ],
      preview: (
        <div className="space-y-3">
          <Preview accent={color('dm')} emoji={dm.emoji} title={head('dm')} body={`**${plain.servidor}** · Ticket #0001 (Suporte)\n**Motivo:** Resolvido`} extra={extra('dm')} image={dm.image}>
            {s.draft.rating !== false && (
              <>
                <div className="my-3 h-px bg-[#3f4147]" />
                {!rateAsk || rateAsk === TICKET_LOOK_DEFAULT.dm.rateText ? (
                  <DiscordMarkdown owner={false} text="**Como foi o atendimento?** Toque numa nota:" />
                ) : (
                  <DiscordMarkdown text={`**${rateAsk.replace(/\*\*/g, '')}**`} />
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <DcBtn key={n} label={String(n)} emoji={rateEmoji} style={n >= 4 ? 'success' : 'secondary'} />
                  ))}
                </div>
              </>
            )}
            {s.draft.dmTranscript !== false && (
              <>
                <div className="my-3 h-px bg-[#3f4147]" />
                <p className="text-xs text-[#949ba4]" translate="no">
                  {fill(String(dm.transcriptText ?? '').trim(), plain).trim() || TICKET_LOOK_DEFAULT.dm.transcriptText}
                </p>
                <FileMock name="ticket-0001.html" />
              </>
            )}
          </Preview>
          {(s.draft.rating === false || s.draft.dmTranscript === false) && <p className="text-xs text-muted">Partes desligadas em “Fechamento” (abaixo) não aparecem na DM.</p>}
          {P('ratingLog', {
            body: `**#0001** · Suporte\n${starText.repeat(4)}☆ (4/5) por <@1>\n**Atendido por:** <@2>`,
            footer: reg,
          })}
        </div>
      ),
    },
  ];
  const t = tabs.find((x) => x.id === tab) ?? tabs[0];
  const reset = () => {
    for (const c of t.cards) s.set(`look.${c.k}`, { ...TICKET_LOOK_DEFAULT[c.k] });
  };

  return (
    <Section
      title="Mensagens do ticket"
      description="Emoji, título, um texto a mais e a cor de cada mensagem que o bot manda: os logs, a call, o fechamento, a DM e a nota. O emoji pode ser do servidor, um seu, do pacote Baicon ou um comum."
      action={
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reset} title="Volta só esta aba ao padrão (salve para aplicar)">
          Padrão
        </Button>
      }
    >
      <Tabs id="tk-look" tabs={tabs.map((x) => ({ value: x.id, label: x.label }))} value={t.id} onChange={setTab} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label mr-1 text-muted">Variáveis</span>
        {VARS.map(([k, hint]) => (
          <span key={k} className="inline-flex items-center gap-1.5 rounded-sm border border-line-2 px-2 py-1 text-xs text-muted">
            <span className="font-mono font-bold text-paper">{`{${k}}`}</span>
            {hint}
          </span>
        ))}
      </div>
      <motion.div key={t.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }} className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          {t.cards.map((c) => (
            <div key={c.k} className="space-y-4">
              <Sub>{c.name}</Sub>
              <CardFields s={s} k={c.k} look={look} defColor={colors[c.k]} noTitle={c.noTitle} textHint={c.textHint}>
                {c.extraFields}
              </CardFields>
            </div>
          ))}
        </div>
        <div className="xl:sticky xl:top-24 xl:self-start">
          <p className="label mb-2 text-muted">Pré-visualização</p>
          {t.preview}
          <p className="mt-2 text-xs text-muted">Vale para as próximas mensagens. O que você escrever aqui não é traduzido.</p>
        </div>
      </motion.div>
    </Section>
  );
}
