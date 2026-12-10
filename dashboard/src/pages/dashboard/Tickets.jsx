import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, ChevronDown, LifeBuoy, Lock, Plus, Send, Star, Trash2, Volume2 } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, MemberAvatar, RolePicker } from '../../components/pickers.jsx';
import { Badge, Button, Empty, Field, Input, NumberInput, PageHeader, Section, Textarea, Toggle, cx, ease, spring } from '../../components/ui.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { DiscordMarkdown, LAYOUT_DEFAULT, LayoutFields, PanelPreview as V2Preview, RichTextarea, useSystemAccent } from '../../components/PanelDesigner.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { TICKET_LOOK_DEFAULT, TicketLookSection } from './TicketLook.jsx';

const pad = (n) => String(n).padStart(4, '0');
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} d`;
};
const questions = (t) => String(t.questions ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
// cores dos botões do Discord
const DC_STYLE = { primary: 'bg-[#5865f2]', secondary: 'bg-[#4e5058]', success: 'bg-[#248046]', danger: 'bg-[#da373c]' };
const COLOR_OPTS = [
  ['secondary', 'Cinza'],
  ['primary', 'Azul'],
  ['success', 'Verde'],
  ['danger', 'Vermelho'],
];
const BUTTONS_DEFAULT = { claimLabel: 'Assumir', claimEmoji: 'bc:verify', addLabel: 'Adicionar pessoa', addEmoji: 'bc:plus', closeLabel: 'Fechar', closeEmoji: 'bc:lock', callLabel: 'Criar call', callEmoji: 'bc:voice', rateEmoji: '⭐' };
const VOICE_DEFAULT = { enabled: true, who: 'staff', categoryId: null, name: '🔊 Ticket #{num}', emptyMinutes: 5, pullMembers: false, userLimit: 0 };
const EMPTY_TIMES = [0, 2, 5, 10, 30, 60];
const callNameOf = (v, num = 1, user = 'joao', type = 'Suporte') =>
  (String(v.name || '🔊 Ticket #{num}').replace(/\{num\}/g, pad(num)).replace(/\{usuario\}/g, user).replace(/\{tipo\}/g, type).trim() || `Ticket #${pad(num)}`).slice(0, 100);

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-md border border-line bg-bg/60 p-4">
      <p className="label text-muted">{label}</p>
      <p className="display mt-2 text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Activity() {
  const { guild } = useGuild();
  const [data, setData] = useState(null);
  useEffect(() => {
    api(`/guilds/${guild.id}/tickets`).then(setData).catch(() => setData({ open: [], history: [], stats: {} }));
  }, [guild.id]);
  if (!data) return null;
  const { stats } = data;
  return (
    <Section title="Atendimentos" description="Tickets abertos agora e os últimos fechados, com a nota de quem foi atendido.">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Abertos agora" value={stats.open ?? 0} />
        <Stat label="Fechados em 7 dias" value={stats.closedWeek ?? 0} />
        <Stat label="Nota média" value={stats.avgRating ? stats.avgRating.toFixed(1) : '—'} hint={stats.rated ? `${stats.rated} avaliação(ões)` : 'Ainda sem notas'} />
      </div>
      {data.open.length > 0 && (
        <div className="space-y-1.5">
          <p className="label text-muted">Abertos</p>
          {data.open.map((t) => (
            <div key={t.num} className="flex items-center gap-3 rounded-md border border-brand/40 bg-brand/5 px-3 py-2">
              <span className="font-mono text-xs font-bold text-brand">#{pad(t.num)}</span>
              <MemberAvatar member={t.owner} />
              <span className="min-w-0 flex-1 truncate text-sm">
                <b>{t.owner.name}</b> <span className="text-muted">· {t.typeName}</span>
              </span>
              <span className="hidden text-xs text-muted sm:inline">{t.claimer ? `com ${t.claimer.name}` : 'sem responsável'}</span>
              <span className="font-mono text-xs text-muted">{ago(t.openedAt)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <p className="label text-muted">Últimos fechados</p>
        {!data.history.length && <p className="text-sm text-muted">Nenhum ticket fechado ainda.</p>}
        {data.history.slice(0, 12).map((t) => (
          <div key={t.num} className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
            <span className="font-mono text-xs text-muted">#{pad(t.num)}</span>
            <MemberAvatar member={t.owner} />
            <span className="min-w-0 flex-1 truncate text-sm">
              <b>{t.owner.name}</b> <span className="text-muted">· {t.typeName}{t.reason ? ` · ${t.reason}` : ''}</span>
            </span>
            <span className="hidden text-xs text-muted md:inline">{t.claimer ? t.claimer.name : '—'}</span>
            <span className="w-20 text-right text-xs">{t.rating ? <span className="text-warn">{'★'.repeat(t.rating)}<span className="text-line-2">{'★'.repeat(5 - t.rating)}</span></span> : <span className="text-muted">sem nota</span>}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Tipos que o painel mostra (vazio = todos). */
const panelTypes = (d, p) => {
  const all = d.types.filter((t) => t.name);
  return p.types?.length ? all.filter((t) => p.types.includes(t.id)) : all;
};

const PANEL_NOTE = 'Um canal privado é criado só para você e a equipe.';

/** Menu do Discord aberto (prévia). */
function SelectMock({ types, placeholder }) {
  return (
    <div className="rounded border border-[#1e1f22] bg-[#1e1f22] text-sm">
      <p className="px-3 py-2 text-[#949ba4]">{placeholder || 'Escolha o motivo do ticket…'}</p>
      {types.slice(0, 4).map((t) => (
        <div key={t.id} className="flex items-start gap-2 border-t border-[#2b2d31] px-3 py-1.5">
          <EmojiGlyph value={t.emoji} size={18} className="mt-0.5" />
          <div>
            <p className="font-semibold text-white">{t.name}</p>
            {t.description && <p className="text-xs text-[#949ba4]">{t.description}</p>}
          </div>
        </div>
      ))}
      {types.length > 4 && <p className="border-t border-[#2b2d31] px-3 py-1.5 text-xs text-[#949ba4]">+ {types.length - 4} no menu</p>}
    </div>
  );
}

/** Como o painel aparece no Discord (na ordem escolhida em Organização). */
function PanelPreview({ d, p }) {
  const types = panelTypes(d, p);
  const accent = useSystemAccent('tickets');
  const actions = !types.length
    ? []
    : p.style === 'buttons'
      ? Array.from({ length: Math.ceil(types.length / 5) }, (_, i) => types.slice(i * 5, i * 5 + 5).map((t) => ({ label: t.name, emoji: t.emoji, style: t.color || 'secondary', owner: true })))
      : [<SelectMock key="menu" types={types} placeholder={p.placeholder} />];
  return (
    <V2Preview
      layout={p.layout}
      head={`## ${p.title || 'Atendimento'}${p.description ? `\n${p.description}` : ''}`}
      image={p.image}
      body={types.length ? null : <p className="text-xs text-[#949ba4]">Nenhum tipo de ticket configurado ainda.</p>}
      actions={actions}
      note={PANEL_NOTE}
      accent={accent}
    />
  );
}

const NEW_PANEL = () => ({
  id: `painel-${Math.random().toString(36).slice(2, 7)}`,
  name: 'Novo painel',
  channelId: null,
  title: 'Atendimento',
  description: 'Escolha abaixo o motivo do seu ticket. Um canal privado é criado só para você e a equipe.',
  image: '',
  style: 'select',
  placeholder: 'Escolha o motivo do ticket…',
  types: [],
  layout: { ...LAYOUT_DEFAULT },
});

/** Painéis de abertura: um por canal, cada um com todos os tipos ou só os escolhidos. */
function PanelsSection({ s }) {
  const { guild, channels } = useGuild();
  const toast = useToast();
  const d = s.draft;
  const panels = d.panels ?? [];
  const [sel, setSel] = useState(panels[0]?.id);
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState({});
  useEffect(() => {
    api(`/guilds/${guild.id}/tickets`).then((r) => setPublished(r.panels ?? {})).catch(() => null);
  }, [guild.id]);
  const index = Math.max(0, panels.findIndex((p) => p.id === sel));
  const p = panels[index];
  const set = (k, v) => s.set('panels', panels.map((x, i) => (i === index ? { ...x, [k]: v } : x)));
  const allTypes = d.types.filter((t) => t.name);
  const chName = (id) => channels.find((c) => c.id === id)?.name;
  const pub = p ? published[p.id] : null;

  const publish = async () => {
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/tickets/panel`, { method: 'POST', body: { panelId: p.id } });
      setPublished(r.panels ?? {});
      toast.ok(`Painel “${p.name}” publicado em #${chName(p.channelId) ?? 'canal'}!`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  const toggleType = (id) => {
    const cur = p.types?.length ? p.types : allTypes.map((t) => t.id);
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    if (!next.length) return; // pelo menos um tipo
    set('types', next.length === allTypes.length ? [] : next);
  };

  return (
    <Section
      title="Painéis de abertura"
      description="A mensagem onde as pessoas escolhem o motivo e abrem o ticket. Dá para ter vários painéis, cada um no seu canal e com os tipos que você escolher (ex.: #suporte com Suporte e Denúncia, #loja só com Comprar VIP)."
      action={
        <Button
          size="sm"
          icon={Plus}
          disabled={panels.length >= 10}
          onClick={() => {
            const n = NEW_PANEL();
            s.set('panels', [...panels, n]);
            setSel(n.id);
          }}
        >
          Novo painel ({panels.length}/10)
        </Button>
      }
    >
      {!panels.length && <Empty icon={LifeBuoy} title="Nenhum painel ainda">Crie um painel e escolha o canal dele.</Empty>}
      <div className="flex flex-wrap gap-2">
        {panels.map((x) => {
          const on = published[x.id];
          return (
            <button key={x.id} type="button" onClick={() => setSel(x.id)} className={cx('relative rounded-md border px-3 py-2 text-left transition-colors', x.id === p?.id ? 'border-paper' : 'border-line-2 hover:border-paper/60')}>
              {x.id === p?.id && <motion.span layoutId="tk-panel" transition={spring} className="absolute inset-0 rounded-md bg-surface-3" />}
              <span className="relative block text-sm font-bold">{x.name || 'Sem nome'}</span>
              <span className="relative flex items-center gap-1.5 text-[11px] text-muted">
                <span className={cx('size-1.5 rounded-full', on ? 'bg-ok' : 'bg-line-2')} />
                {on ? `#${chName(on.channelId) ?? 'canal'}` : 'não publicado'} · {panelTypes(d, x).length} tipo(s)
              </span>
            </button>
          );
        })}
      </div>
      {p && (
        <motion.div key={p.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }} className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome do painel" hint="Só para você se achar aqui e no /ticket painel">
                <Input value={p.name} onChange={(e) => set('name', e.target.value.slice(0, 40))} />
              </Field>
              <Field label="Canal do painel">
                <ChannelPicker value={p.channelId} onChange={(v) => set('channelId', v)} />
              </Field>
            </div>
            <Field label="Tipos neste painel">
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    [true, 'Todos os tipos', 'novos tipos entram sozinhos'],
                    [false, 'Só os escolhidos', 'marque abaixo'],
                  ].map(([all, title, hint]) => {
                    const active = all === !p.types?.length;
                    return (
                      <button
                        key={title}
                        type="button"
                        onClick={() => set('types', all ? [] : allTypes.map((t) => t.id).slice(0, Math.max(1, allTypes.length - 1)))}
                        className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', active ? 'border-brand' : 'border-line-2 hover:border-paper')}
                      >
                        {active && <motion.span layoutId={`tk-ptypes-${p.id}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                        <span className="relative block text-sm font-bold">{title}</span>
                        <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
                      </button>
                    );
                  })}
                </div>
                {p.types?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {allTypes.map((t) => {
                      const on = p.types.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleType(t.id)}
                          aria-pressed={on}
                          className={cx('inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs font-bold transition-colors', on ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
                        >
                          <EmojiGlyph value={t.emoji} size={14} /> {t.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Field>
            <Field label="Título" hint="Pode começar com um emoji. Ex.: 🎫 ATENDIMENTO">
              <Input value={p.title} onChange={(e) => set('title', e.target.value.slice(0, 80))} />
            </Field>
            <div>
              <span className="label mb-2 block text-muted">Texto</span>
              <RichTextarea rows={7} maxLength={3000} value={p.description} onChange={(x) => set('description', x)} />
            </div>
            <Field label="Imagem (URL, opcional)" hint="Banner, logo… escolha onde ela fica em “Organização”.">
              <Input value={p.image} onChange={(e) => set('image', e.target.value.trim())} placeholder="https://…/banner.png" />
            </Field>
            <Field label="Como escolher o tipo">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['select', 'Menu', 'uma lista com descrição'],
                  ['buttons', 'Botões', 'um botão por tipo'],
                ].map(([value, title, hint]) => (
                  <button key={value} type="button" onClick={() => set('style', value)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', p.style === value ? 'border-brand' : 'border-line-2 hover:border-paper')}>
                    {p.style === value && <motion.span layoutId={`tk-style-${p.id}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                    <span className="relative block text-sm font-bold">{title}</span>
                    <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
                  </button>
                ))}
              </div>
            </Field>
            {p.style !== 'buttons' && (
              <Field label="Texto do menu (antes de escolher)">
                <Input value={p.placeholder} onChange={(e) => set('placeholder', e.target.value.slice(0, 100))} placeholder="Escolha o motivo do ticket…" />
              </Field>
            )}
            <div className="space-y-4 rounded-md border border-line p-4">
              <p className="label text-paper">Organização</p>
              <LayoutFields value={p.layout} onChange={(x) => set('layout', x)} system="tickets" menu={p.style !== 'buttons'} buttons={panelTypes(d, p).length} note={PANEL_NOTE} />
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
              <Button icon={Send} loading={busy} onClick={publish} disabled={!p.channelId || s.dirty}>
                {pub ? 'Publicar de novo' : 'Publicar painel'}
              </Button>
              <span className="flex-1 text-xs text-muted">
                {s.dirty
                  ? 'Salve antes de publicar.'
                  : pub
                    ? `No ar em #${chName(pub.channelId) ?? 'canal'}. Ao salvar, ele se atualiza sozinho; publicar de novo troca a mensagem.`
                    : `Ou use /ticket painel qual:${p.name} no canal que quiser.`}
              </span>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                disabled={panels.length <= 1}
                title={panels.length <= 1 ? 'Precisa ter pelo menos um painel' : undefined}
                onClick={() => {
                  const next = panels.filter((_, i) => i !== index);
                  s.set('panels', next);
                  setSel(next[Math.max(0, index - 1)]?.id);
                }}
              >
                Apagar painel
              </Button>
            </div>
            {pub && <p className="text-xs text-muted">Se você apagar um painel publicado, a mensagem dele sai do canal quando você salvar.</p>}
          </div>
          <div className="xl:sticky xl:top-24 xl:self-start">
            <p className="label mb-2 text-muted">Pré-visualização</p>
            <PanelPreview d={d} p={p} />
          </div>
        </motion.div>
      )}
    </Section>
  );
}

const NEW_TYPE = () => ({ id: `tipo-${Math.random().toString(36).slice(2, 7)}`, name: 'Novo tipo', emoji: '🎫', description: '', color: 'secondary', staffRoles: [], categoryId: null, questions: '', welcome: '' });

function TypesSection({ s }) {
  const d = s.draft;
  const [sel, setSel] = useState(d.types[0]?.id);
  const index = Math.max(0, d.types.findIndex((t) => t.id === sel));
  const t = d.types[index];
  const set = (k, v) => s.set('types', d.types.map((x, i) => (i === index ? { ...x, [k]: v } : x)));
  const move = (dir) => {
    const next = [...d.types];
    const [x] = next.splice(index, 1);
    next.splice(index + dir, 0, x);
    s.set('types', next);
  };
  const ask = d.askReason !== false;
  const qs = t && ask ? questions(t) : [];
  return (
    <Section
      title="Tipos de ticket"
      description="Cada tipo tem perguntas próprias (viram um formulário), equipe e categoria."
      action={
        <Button
          size="sm"
          icon={Plus}
          disabled={d.types.length >= 25}
          onClick={() => {
            const n = NEW_TYPE();
            s.set('types', [...d.types, n]);
            setSel(n.id);
          }}
        >
          Novo tipo
        </Button>
      }
    >
      <Field
        inline
        label="Pedir o motivo ao abrir"
        hint={ask ? 'Quem abre responde as perguntas do tipo antes do ticket ser criado.' : 'Desligado: o ticket abre direto, sem perguntar nada.'}
      >
        <Toggle checked={ask} onChange={(v) => s.set('askReason', v)} />
      </Field>
      {!d.types.length && <Empty icon={LifeBuoy} title="Nenhum tipo ainda" />}
      <div className="flex flex-wrap gap-2">
        {d.types.map((x) => (
          <button key={x.id} type="button" onClick={() => setSel(x.id)} className={cx('relative rounded-md border px-3 py-2 text-sm font-bold transition-colors', x.id === t?.id ? 'border-paper' : 'border-line-2 hover:border-paper/60')}>
            {x.id === t?.id && <motion.span layoutId="tk-type" transition={spring} className="absolute inset-0 rounded-md bg-surface-3" />}
            <span className="relative">
              <span className="inline-flex items-center gap-1.5"><EmojiGlyph value={x.emoji} size={16} /> {x.name || 'Sem nome'}</span>
            </span>
          </button>
        ))}
      </div>
      {t && (
        <motion.div key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }} className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[80px_1fr]">
              <Field label="Emoji">
                <EmojiPicker value={t.emoji} onChange={(v) => set('emoji', v)} className="w-full" />
              </Field>
              <Field label="Nome">
                <Input value={t.name} onChange={(e) => set('name', e.target.value.slice(0, 40))} />
              </Field>
            </div>
            <Field label="Descrição no menu">
              <Input value={t.description} onChange={(e) => set('description', e.target.value.slice(0, 100))} placeholder="Ex.: Dúvidas e ajuda em geral" />
            </Field>
            <Field label="Cor do botão" hint={(d.panels ?? []).some((p) => p.style === 'buttons') ? 'Cor deste tipo nos painéis de botões' : 'Usada quando um painel está no modo “Botões”'}>
              <div className="flex flex-wrap gap-2">
                {COLOR_OPTS.map(([value, name]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => set('color', value)}
                    className={cx('flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-bold transition-colors', (t.color || 'secondary') === value ? 'border-paper' : 'border-line-2 text-muted hover:border-paper/60')}
                  >
                    <span className={cx('size-3.5 rounded-sm', DC_STYLE[value])} />
                    {name}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Mensagem de boas-vindas no ticket" hint="Vazio usa uma mensagem padrão">
              <Input value={t.welcome} onChange={(e) => set('welcome', e.target.value.slice(0, 300))} />
            </Field>
            <Field label="Equipe deste tipo" hint="Somada à equipe geral (abaixo)">
              <RolePicker value={t.staffRoles} onChange={(v) => set('staffRoles', v)} />
            </Field>
            <Field label="Categoria dos canais deste tipo" hint="Vazio usa a categoria geral">
              <ChannelPicker kind="category" value={t.categoryId} onChange={(v) => set('categoryId', v)} placeholder="Categoria geral" />
            </Field>
          </div>
          <div className="space-y-4">
            {ask ? (
              <Field label="Perguntas do formulário" hint="Uma por linha, até 5. Vazio abre o ticket direto, sem formulário.">
                <Textarea rows={6} value={t.questions} onChange={(e) => set('questions', e.target.value.split('\n').slice(0, 5).join('\n'))} placeholder={'Qual é a sua dúvida?\nJá tentou alguma coisa?'} />
              </Field>
            ) : (
              <div className="rounded-md border border-dashed border-line-2 px-4 py-5 text-sm text-muted">
                <p className="font-bold text-soft">Este tipo abre direto</p>
                <p className="mt-1">“Pedir o motivo ao abrir” está desligado, então ninguém responde perguntas. As perguntas ficam guardadas e voltam quando você ligar de novo.</p>
              </div>
            )}
            {qs.length > 0 && (
              <div className="rounded-md bg-[#313338] p-4">
                <p className="mb-3 text-sm font-bold text-white">{t.name}</p>
                {qs.map((q) => (
                  <div key={q} className="mb-2.5">
                    <p className="text-xs font-semibold text-[#dbdee1]">{q.slice(0, 45)}</p>
                    <div className="mt-1 h-12 rounded bg-[#1e1f22]" />
                  </div>
                ))}
                <span className="inline-block rounded bg-[#5865f2] px-4 py-1.5 text-xs font-semibold text-white">Enviar</span>
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Button size="sm" variant="ghost" icon={ArrowLeft} disabled={index === 0} onClick={() => move(-1)}>
                Antes
              </Button>
              <Button size="sm" variant="ghost" icon={ArrowRight} disabled={index === d.types.length - 1} onClick={() => move(1)}>
                Depois
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                className="ml-auto"
                onClick={() => {
                  const next = d.types.filter((_, i) => i !== index);
                  s.set('types', next);
                  setSel(next[Math.max(0, index - 1)]?.id);
                }}
              >
                Apagar tipo
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </Section>
  );
}

/** Mensagem de dentro do ticket: botões (texto e emoji), imagem e organização. */
function ButtonsSection({ s }) {
  const b = { ...BUTTONS_DEFAULT, ...(s.draft.buttons ?? {}) };
  const set = (k, v) => s.set(`buttons.${k}`, v);
  const look = { image: '', layout: { ...LAYOUT_DEFAULT, buttonPos: 'bottom' }, ...(s.draft.welcomeLook ?? {}) };
  const setLook = (k, v) => s.set('welcomeLook', { ...look, [k]: v });
  const accent = useSystemAccent('tickets');
  const staffNames = (s.draft.staffRoles ?? []).map((id) => `<@&${id}>`).join(' ') || 'administração';
  const callOn = { ...VOICE_DEFAULT, ...(s.draft.voice ?? {}) }.enabled;
  const items = [
    ['claim', 'Assumir', 'primary', 'A equipe pega o ticket para si'],
    ['add', 'Adicionar pessoa', 'secondary', 'Coloca mais alguém no ticket'],
    callOn && ['call', 'Criar call', 'secondary', 'Cria uma call de voz só para o ticket (veja “Call do ticket” abaixo)'],
    ['close', 'Fechar', 'danger', 'Fecha com motivo e gera a transcrição'],
  ].filter(Boolean);
  return (
    <Section title="Mensagem do ticket" description="A primeira mensagem de cada ticket: os botões (texto e emoji), uma imagem e onde cada coisa fica. O emoji pode ser do servidor, um que você criou, do pacote Baicon ou um emoji comum.">
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="space-y-3">
          {items.map(([key, def, , hint]) => (
            <div key={key} className="grid grid-cols-[auto_1fr] items-start gap-3">
              <Field label="Emoji">
                <EmojiPicker value={b[`${key}Emoji`]} onChange={(v) => set(`${key}Emoji`, v)} allowEmpty />
              </Field>
              <Field label={`Botão “${def}”`} hint={hint}>
                <Input value={b[`${key}Label`]} onChange={(e) => set(`${key}Label`, e.target.value.slice(0, 40))} placeholder={def} />
              </Field>
            </div>
          ))}
          <div className="grid grid-cols-[auto_1fr] items-center gap-3 border-t border-line pt-3">
            <EmojiPicker value={b.rateEmoji} onChange={(v) => set('rateEmoji', v)} />
            <p className="text-sm">
              <b>Emoji da nota</b>
              <span className="block text-xs text-muted">Aparece nos 5 botões de avaliação enviados por DM ao fechar.</span>
            </p>
          </div>
          <Field label="Imagem (URL, opcional)" hint="Aparece em todo ticket aberto">
            <Input value={look.image} onChange={(e) => setLook('image', e.target.value.trim())} placeholder="https://…/banner.png" />
          </Field>
          <div className="space-y-4 rounded-md border border-line p-4">
            <p className="label text-paper">Organização</p>
            <LayoutFields
              value={look.layout}
              defaults={{ buttonPos: 'bottom' }}
              onChange={(x) => setLook('layout', x)}
              system="tickets"
              buttons={items.length}
              footerHint="Letra pequena no fim. A linha “Aberto há… • Atendimento: @equipe” continua sempre (é ela que avisa a equipe)."
            />
          </div>
        </div>
        <div className="xl:sticky xl:top-24 xl:self-start">
          <p className="label mb-2 text-muted">Pré-visualização</p>
          <V2Preview
            layout={look.layout}
            defaults={{ buttonPos: 'bottom' }}
            head={'## 🛟 Ticket #0001 · Suporte\nOlá <@1>! Conte com calma o que você precisa — a equipe já foi avisada.'}
            image={look.image}
            body={<DiscordMarkdown owner={false} text={'**Como podemos ajudar?**\n> Resposta de quem abriu o ticket'} />}
            actions={[items.map(([key, def, style]) => ({ label: b[`${key}Label`] || def, emoji: b[`${key}Emoji`], style, owner: true }))]}
            note={`Aberto <t:0:R> • Atendimento: ${staffNames}`}
            accent={accent}
          />
          <div className="mt-3 rounded-md bg-[#313338] p-4 text-[#dbdee1]">
            <p className="mb-1.5 text-xs text-[#949ba4]">Na DM, ao fechar:</p>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className={cx('flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-semibold text-white', n >= 4 ? DC_STYLE.success : DC_STYLE.secondary)}>
                  <EmojiGlyph value={b.rateEmoji || '⭐'} size={14} /> {n}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

/** Escolha em cartões (dois ou mais), no estilo do resto da página. */
function Choice({ value, onChange, options, id }) {
  return (
    <div className={cx('grid gap-2', options.length > 2 ? 'sm:grid-cols-3' : 'grid-cols-2')}>
      {options.map(([v, title, hint]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', value === v ? 'border-brand' : 'border-line-2 hover:border-paper')}>
          {value === v && <motion.span layoutId={id} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
          <span className="relative block text-sm font-bold">{title}</span>
          {hint && <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>}
        </button>
      ))}
    </div>
  );
}

/** Call de voz do ticket: a equipe cria uma call privada para quem abriu. */
function VoiceSection({ s }) {
  const { channels } = useGuild();
  const v = { ...VOICE_DEFAULT, ...(s.draft.voice ?? {}) };
  const b = { ...BUTTONS_DEFAULT, ...(s.draft.buttons ?? {}) };
  const cc = { ...TICKET_LOOK_DEFAULT.callCard, ...(s.draft.look?.callCard ?? {}) };
  const set = (k, x) => s.set('voice', { ...v, [k]: x });
  const accent = useSystemAccent('tickets');
  const catName = channels.find((c) => c.id === (v.categoryId || s.draft.categoryId))?.name ?? 'Tickets';
  const mins = Number(v.emptyMinutes) || 0;
  const note = mins ? `A call é apagada se ficar vazia por ${mins} min e quando o ticket fechar.` : 'A call é apagada quando o ticket fechar.';
  const addVar = (k) => set('name', `${v.name}${v.name && !/\s$/.test(v.name) ? ' ' : ''}{${k}}`.slice(0, 100));
  return (
    <Section
      title="Call do ticket"
      description="Botão “Criar call” na mensagem do ticket: a equipe cria uma call de voz que só quem abriu, quem foi adicionado e a equipe veem. Também dá para usar /ticket call dentro do ticket."
      action={<Toggle checked={v.enabled} onChange={(x) => set('enabled', x)} label="Ativar call do ticket" />}
    >
      <div className={cx('grid gap-6 xl:grid-cols-[1fr_1fr]', !v.enabled && 'pointer-events-none opacity-40')}>
        <div className="space-y-4">
          <div>
            <span className="label mb-2 block text-muted">Quem pode criar e encerrar a call</span>
            <Choice
              id="tk-voice-who"
              value={v.who}
              onChange={(x) => set('who', x)}
              options={[
                ['staff', 'Só a equipe', 'quem atende o ticket'],
                ['both', 'A equipe e quem abriu', 'a pessoa também pode pedir a call'],
              ]}
            />
          </div>
          <Field label="Categoria da call" hint="Vazio: fica na mesma categoria do canal do ticket">
            <ChannelPicker kind="category" value={v.categoryId} onChange={(x) => set('categoryId', x)} placeholder="A mesma do ticket" />
          </Field>
          <div>
            <Field label="Nome da call">
              <Input value={v.name} onChange={(e) => set('name', e.target.value.slice(0, 100))} placeholder="🔊 Ticket #{num}" />
            </Field>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {[
                ['num', 'número do ticket'],
                ['usuario', 'quem abriu'],
                ['tipo', 'tipo do ticket'],
              ].map(([k, hint]) => (
                <button key={k} type="button" onClick={() => addVar(k)} className="inline-flex items-center gap-1.5 rounded-sm border border-line-2 px-2 py-1 text-xs font-bold text-muted transition-colors hover:border-paper hover:text-paper">
                  <span className="font-mono">{`{${k}}`}</span>
                  <span className="font-normal">{hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label mb-2 block text-muted">Apagar a call quando ficar vazia</span>
            <div className="flex flex-wrap gap-1.5">
              {EMPTY_TIMES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mins === m}
                  onClick={() => set('emptyMinutes', m)}
                  className={cx('inline-flex h-8 items-center rounded-sm border px-2.5 text-xs font-bold transition-colors', mins === m ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
                >
                  {m ? `depois de ${m} min` : 'Não, só quando o ticket fechar'}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">Se ninguém entrar ou todo mundo sair, a call some sozinha depois desse tempo. Fechar o ticket sempre apaga a call.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Limite de pessoas" hint="0 = sem limite">
              <NumberInput min={0} max={99} value={v.userLimit} onChange={(x) => set('userLimit', Math.max(0, Math.min(99, x)))} />
            </Field>
          </div>
          <Field inline label="Puxar quem já está em call" hint="Se quem abriu (ou quem criou) estiver em outra call, o bot move direto para a do ticket">
            <Toggle checked={v.pullMembers} onChange={(x) => set('pullMembers', x)} label="Puxar quem já está em call" />
          </Field>
        </div>
        <div className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <div>
            <p className="label mb-2 text-muted">Na lista de canais</p>
            <div className="rounded-md bg-[#2b2d31] p-3 text-[#949ba4]">
              <p className="flex items-center gap-1 px-1 text-[11px] font-bold uppercase tracking-wide" translate="no">
                <ChevronDown className="size-3" /> {catName}
              </p>
              <div className="mt-1 flex items-center gap-1.5 rounded-[4px] bg-[#404249] px-2 py-1.5 text-[15px] text-white">
                <Volume2 className="size-4 shrink-0 text-[#949ba4]" />
                <span className="min-w-0 flex-1 truncate" translate="no">
                  {callNameOf(v)}
                </span>
                <Lock className="size-3 shrink-0 text-[#949ba4]" />
                {v.userLimit > 0 && <span className="rounded bg-[#1e1f22] px-1 font-mono text-[10px]">0/{v.userLimit}</span>}
              </div>
            </div>
          </div>
          <div>
            <p className="label mb-2 text-muted">Aviso no ticket</p>
            <V2Preview
              layout={{ ...LAYOUT_DEFAULT, buttonPos: 'bottom' }}
              defaults={{ buttonPos: 'bottom' }}
              head={
                <div className="mt-1">
                  <p className="flex items-center gap-1.5 text-lg font-bold leading-snug text-white">
                    {cc.emoji && <EmojiGlyph value={cc.emoji} size={20} />}
                    <span translate="no">{String(cc.title ?? '').trim().replace(/\{num\}/g, '0001') || TICKET_LOOK_DEFAULT.callCard.title}</span>
                  </p>
                  <DiscordMarkdown owner={false} text={`Call criada por <@2> para este atendimento: #${callNameOf(v)}\nÉ só clicar para entrar, <@1>.`} />
                </div>
              }
              actions={[
                [
                  { label: String(cc.joinLabel ?? '').trim() || TICKET_LOOK_DEFAULT.callCard.joinLabel, emoji: b.callEmoji, style: 'link', owner: true },
                  { label: String(cc.endLabel ?? '').trim() || TICKET_LOOK_DEFAULT.callCard.endLabel, emoji: cc.endEmoji, style: 'danger', owner: true },
                ],
              ]}
              note={note}
              accent={/^#[0-9a-f]{6}$/i.test(cc.color ?? '') ? cc.color : accent}
            />
            <p className="mt-2 text-xs text-muted">Título, emoji, botões e cor deste aviso ficam em “Mensagens do ticket” → Call.</p>
          </div>
        </div>
      </div>
    </Section>
  );
}

export default function Tickets() {
  const s = useSection('tickets');
  const d = s.draft;
  return (
    <div className="space-y-5">
      <PageHeader icon={LifeBuoy} title="Tickets" description="Atendimento por canal privado: painel com tipos, formulário, equipe por tipo, transcrição e nota de 1 a 5.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar tickets" />
      </PageHeader>

      <Activity />
      <PanelsSection s={s} />
      <TypesSection s={s} />
      <ButtonsSection s={s} />
      <VoiceSection s={s} />
      <TicketLookSection s={s} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Atendimento">
          <Field label="Equipe geral" hint="Vê e responde todos os tickets">
            <RolePicker value={d.staffRoles} onChange={(v) => s.set('staffRoles', v)} />
          </Field>
          <Field label="Categoria dos canais">
            <ChannelPicker kind="category" value={d.categoryId} onChange={(v) => s.set('categoryId', v)} placeholder="Selecione uma categoria" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tickets abertos por pessoa">
              <NumberInput min={1} max={5} value={d.maxOpen} onChange={(v) => s.set('maxOpen', v)} />
            </Field>
            <Field label="Fechar parado após (horas)" hint="0 = nunca">
              <NumberInput min={0} max={720} value={d.autoCloseHours} onChange={(v) => s.set('autoCloseHours', v)} />
            </Field>
          </div>
          <Field inline label="Marcar a equipe ao abrir" hint="Menciona os cargos da equipe no ticket">
            <Toggle checked={d.pingStaff} onChange={(v) => s.set('pingStaff', v)} />
          </Field>
        </Section>
        <Section title="Fechamento">
          <Field label="Canal de log dos tickets" hint="Resumo, transcrição (arquivo .html que abre no navegador) e notas. Vazio usa o log de Staff. O bot precisa de Anexar arquivos nesse canal.">
            <ChannelPicker value={d.logChannelId} onChange={(v) => s.set('logChannelId', v)} />
          </Field>
          <Field inline label="Transcrição no log" hint="Arquivo HTML com a conversa inteira">
            <Toggle checked={d.transcripts} onChange={(v) => s.set('transcripts', v)} />
          </Field>
          <Field inline label="Transcrição por DM" hint="Quem abriu recebe uma cópia">
            <Toggle checked={d.dmTranscript} onChange={(v) => s.set('dmTranscript', v)} />
          </Field>
          <Field inline label="Pedir nota de 1 a 5" hint="Por DM, ao fechar. A nota vai para o log.">
            <Toggle checked={d.rating} onChange={(v) => s.set('rating', v)} />
          </Field>
          <p className="flex items-center gap-2 text-xs text-muted">
            <Star className="size-3.5 text-warn" /> A média das notas aparece em Atendimentos, no topo desta página.
          </p>
        </Section>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
