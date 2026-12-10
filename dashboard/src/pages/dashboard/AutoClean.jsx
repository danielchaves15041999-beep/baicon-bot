import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Eraser, Timer, ListOrdered, CalendarClock, Plus, Trash2, Send, Bot, AlertTriangle, Zap, Check, X, UserRound, Info } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelMultiPicker, RolePicker, MemberMultiPicker } from '../../components/pickers.jsx';
import { Button, Empty, Field, Input, NumberInput, PageHeader, Section, Select, Toggle, cx, ease, spring } from '../../components/ui.jsx';
import { EmojiPicker } from '../../components/EmojiPicker.jsx';
import { LAYOUT_DEFAULT, LayoutFields, PanelPreview, RichTextarea, useSystemAccent } from '../../components/PanelDesigner.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const MAX_RULES = 15;
const DAY = 86_400;
const BRT = -3 * 3_600_000;

// mesmo modelo do bot (ARRAY_ITEM_TEMPLATES['autoclean.rules'])
const NEW_RULE = (over = {}) => ({
  id: `regra-${Math.random().toString(36).slice(2, 7)}`,
  name: 'Nova limpeza',
  enabled: true,
  channels: [],
  mode: 'timer',
  after: 300,
  keep: 50,
  scheduleKind: 'every',
  every: 360,
  times: ['04:00'],
  days: [],
  target: 'all',
  keepPinned: true,
  keepPanels: true,
  keepMedia: false,
  keepBots: [],
  keepRoles: [],
  keepUsers: [],
  history: true,
  doneMsg: false,
  doneSeconds: 10,
  ...over,
  notice: {
    enabled: false,
    title: '🧹 Limpeza automática',
    text: 'Este canal é limpo automaticamente.\nMensagens fixadas não são apagadas.',
    image: '',
    buttonClear: true,
    clearLabel: 'Limpar agora',
    clearEmoji: '🧹',
    buttonMine: true,
    mineLabel: 'Apagar minhas mensagens',
    mineEmoji: '🗑️',
    layout: { ...LAYOUT_DEFAULT },
    ...(over.notice ?? {}),
  },
});

const PRESETS = [
  { icon: Zap, title: 'Canal de comandos', hint: 'Tudo some 1 minuto depois', rule: { name: 'Comandos', mode: 'timer', after: 60 } },
  { icon: CalendarClock, title: 'Chat que zera todo dia', hint: 'Limpa tudo às 04:00', rule: { name: 'Limpeza diária', mode: 'schedule', scheduleKind: 'daily', times: ['04:00'], doneMsg: true } },
  { icon: ListOrdered, title: 'Só as últimas 50', hint: 'O canal nunca passa de 50 mensagens', rule: { name: 'Últimas 50', mode: 'limit', keep: 50 } },
  { icon: Bot, title: 'Respostas de bots', hint: 'Mensagens de bots somem em 5 minutos', rule: { name: 'Bots', mode: 'timer', after: 300, target: 'bots' } },
];

const MODES = [
  ['timer', Timer, 'Depois de um tempo', 'Cada mensagem some sozinha'],
  ['limit', ListOrdered, 'Só as últimas', 'Ficam só as mais novas'],
  ['schedule', CalendarClock, 'De tempos em tempos', 'Limpa tudo na hora marcada'],
];
const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const UNITS = [
  [1, 'segundos'],
  [60, 'minutos'],
  [3600, 'horas'],
  [DAY, 'dias'],
];

/** Igual ao bot: "5 minutos", "1 hora e 30 minutos", "2 dias". */
export function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec));
  const d = Math.floor(sec / DAY);
  const h = Math.floor((sec % DAY) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (d) parts.push(`${d} dia${d > 1 ? 's' : ''}`);
  if (h) parts.push(`${h} hora${h > 1 ? 's' : ''}`);
  if (m) parts.push(`${m} minuto${m > 1 ? 's' : ''}`);
  if (!parts.length) parts.push(`${s} segundo${s !== 1 ? 's' : ''}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0];
}
const shortDur = (sec) => (sec % DAY === 0 ? `${sec / DAY} d` : sec % 3600 === 0 ? `${sec / 3600} h` : sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`);

/** Resumo curto da regra (lista). */
function ruleLine(r) {
  if (r.mode === 'timer') return `Some ${shortDur(r.after)} depois`;
  if (r.mode === 'limit') return `Só as últimas ${r.keep}`;
  if (r.scheduleKind === 'daily') return r.times.length ? `Às ${r.times.join(', ')}` : 'Sem horário';
  return `A cada ${shortDur(r.every * 60)}`;
}

/** Próximo horário fixo (horário de Brasília), igual ao bot. */
function nextDaily(r, now = Date.now()) {
  const mins = r.times.map((t) => /^(\d{1,2}):(\d{2})$/.exec(t)).filter(Boolean).map((m) => Number(m[1]) * 60 + Number(m[2]));
  if (!mins.length) return null;
  const days = r.days.length ? r.days.map(Number) : [0, 1, 2, 3, 4, 5, 6];
  for (let f = 0; f <= 7; f++) {
    const local = new Date(now + BRT + f * DAY * 1000);
    if (!days.includes(local.getUTCDay())) continue;
    const base = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BRT;
    const next = mins.map((m) => base + m * 60_000).filter((at) => at > now);
    if (next.length) return Math.min(...next);
  }
  return null;
}
const when = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function ago(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'agora mesmo';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < DAY) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / DAY)} dias`;
}

/** Aviso do bot embaixo do painel (o mesmo texto que o bot manda). */
function summary(r, next) {
  if (r.mode === 'timer') return `-# As mensagens são apagadas ${fmtDur(r.after)} depois de enviadas.`;
  if (r.mode === 'limit') return `-# Só as últimas ${r.keep} mensagens ficam no canal.`;
  const lines = [];
  if (r.scheduleKind === 'every') lines.push(`-# O canal é limpo a cada ${fmtDur(r.every * 60)}.`);
  const at = r.scheduleKind === 'daily' ? nextDaily(r) : next ?? Date.now() + r.every * 60_000;
  if (at) lines.push(`-# Próxima limpeza: ${when(at)}`);
  return lines.join('\n');
}

function Chip({ on, onClick, children, title }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={cx('inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-bold transition-colors', on ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
    >
      {children}
    </button>
  );
}

/** Tempo em segundos: atalhos + número e unidade. */
function DurationField({ value, onChange, presets, min, max }) {
  const unit = [...UNITS].reverse().find(([u]) => value >= u && value % u === 0)?.[0] ?? 1;
  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {presets.map((sec) => (
          <Chip key={sec} on={value === sec} onClick={() => onChange(sec)}>
            {shortDur(sec)}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">Ou escolha:</span>
        <NumberInput className="w-24" min={1} max={Math.floor(max / unit)} value={Math.round(value / unit)} onChange={(n) => onChange(clamp(n * unit))} />
        <Select
          value={String(unit)}
          onChange={(u) => onChange(clamp(Math.round(value / unit) * Number(u)))}
          options={UNITS.filter(([u]) => u >= min || u === 60).map(([u, label]) => ({ value: String(u), label }))}
          className="w-36"
        />
        <span className="text-xs text-muted">= {fmtDur(value)}</span>
      </div>
    </div>
  );
}

/** Horários fixos (HH:MM). */
function TimesField({ value, onChange }) {
  const [t, setT] = useState('12:00');
  const add = () => {
    if (!/^\d{2}:\d{2}$/.test(t) || value.includes(t) || value.length >= 12) return;
    onChange([...value, t].sort());
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((x) => (
          <span key={x} className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-brand bg-brand/10 pl-2.5 pr-1.5 font-mono text-xs font-bold">
            {x}
            <X className="size-3.5 cursor-pointer text-muted hover:text-paper" onClick={() => onChange(value.filter((y) => y !== x))} />
          </span>
        ))}
        {!value.length && <span className="text-xs text-bad">Adicione pelo menos um horário.</span>}
      </div>
      <div className="flex items-center gap-2">
        <Input type="time" value={t} onChange={(e) => setT(e.target.value)} className="w-32 font-mono" />
        <Button size="sm" variant="secondary" icon={Plus} onClick={add} disabled={value.length >= 12}>
          Adicionar horário
        </Button>
      </div>
    </div>
  );
}

/** Bots do servidor: clique para marcar os que nunca são apagados. */
function BotPicker({ bots, value, onChange }) {
  const [id, setId] = useState('');
  const toggle = (x) => onChange(value.includes(x) ? value.filter((y) => y !== x) : [...value, x]);
  const extra = value.filter((x) => !bots?.some((b) => b.id === x));
  const add = () => {
    const clean = id.replace(/\D/g, '');
    if (clean.length >= 17 && !value.includes(clean)) onChange([...value, clean]);
    setId('');
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {bots == null && <span className="text-xs text-muted">Carregando os bots do servidor…</span>}
        {bots?.map((b) => {
          const on = value.includes(b.id);
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(b.id)}
              className={cx('inline-flex h-9 items-center gap-2 rounded-sm border py-1 pl-1 pr-2.5 text-xs font-bold transition-colors', on ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
            >
              {b.avatar ? <img src={b.avatar} alt="" className="size-6 rounded-sm" /> : <span className="grid size-6 place-items-center rounded-sm bg-surface-3"><Bot className="size-3.5" /></span>}
              <span translate="no">{b.name}</span>
              {b.self && <span className="font-normal text-muted">(este bot)</span>}
              {on && <Check className="size-3.5 text-brand" />}
            </button>
          );
        })}
        {extra.map((x) => (
          <span key={x} className="inline-flex h-9 items-center gap-2 rounded-sm border border-brand bg-brand/10 px-2.5 font-mono text-xs">
            <UserRound className="size-3.5 text-muted" /> {x}
            <X className="size-3.5 cursor-pointer text-muted hover:text-paper" onClick={() => toggle(x)} />
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={id} onChange={(e) => setId(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} placeholder="ID de um bot que não está na lista" className="font-mono" />
        <Button variant="secondary" icon={Plus} onClick={add}>
          Adicionar
        </Button>
      </div>
    </div>
  );
}

/** Como o Field, mas sem <label> (clicar no título não aperta o primeiro botão de dentro). */
function Group({ label, hint, children }) {
  return (
    <div>
      <span className="label mb-2 block text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
    </div>
  );
}

function SwitchRow({ title, hint, checked, onChange, icon: Icon }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5">
      <span className="flex min-w-0 items-start gap-2.5 text-sm">
        {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-muted" />}
        <span className="min-w-0">
          <b className="block">{title}</b>
          {hint && <span className="block text-xs text-muted">{hint}</span>}
        </span>
      </span>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

/** Editor de uma regra. */
function RuleEditor({ r, set, info, rules, dirty, onRun, onNotice, onDelete, busy }) {
  const { channels } = useGuild();
  const accent = useSystemAccent('moderation');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(t);
  }, [confirm]);
  const chName = (id) => channels.find((c) => c.id === id)?.name ?? 'canal';
  const n = r.notice;
  const setN = (k, v) => set('notice', { ...n, [k]: v });
  const stats = info?.stats?.[r.id];
  const covered = info?.channels?.[r.id] ?? [];
  const missing = covered.filter((id) => info?.perms?.[id]);
  const taken = r.channels
    .map((id) => ({ id, other: rules.find((x) => x.id !== r.id && x.enabled && x.channels.includes(id) && rules.indexOf(x) < rules.indexOf(r)) }))
    .filter((x) => x.other);
  const note = summary(r, info?.next?.[r.id]);
  const buttons = [n.buttonClear ? { label: n.clearLabel || 'Limpar agora', emoji: n.clearEmoji, style: 'secondary', owner: true } : null, n.buttonMine ? { label: n.mineLabel || 'Apagar minhas mensagens', emoji: n.mineEmoji, style: 'secondary', owner: true } : null].filter(Boolean);

  return (
    <motion.div key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Nome da regra" hint="Só para você se achar aqui">
          <Input value={r.name} maxLength={40} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field inline label="Regra ligada">
          <Toggle checked={r.enabled} onChange={(v) => set('enabled', v)} label="Regra ligada" />
        </Field>
      </div>

      <Field label="Canais" hint="Escolher uma categoria vale para todos os canais dela. O canal escolhido direto vence a categoria.">
        <ChannelMultiPicker kind="any" value={r.channels} onChange={(v) => set('channels', v)} placeholder="Escolha os canais que vão ser limpos" />
      </Field>
      {taken.map(({ id, other }) => (
        <p key={id} className="-mt-3 flex items-start gap-2 text-xs text-warn">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> #{chName(id)} também está na regra “{other.name}”, que vem antes e é a que vale.
        </p>
      ))}
      {missing.length > 0 && (
        <div className="-mt-3 space-y-1 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-xs">
          {missing.map((id) => (
            <p key={id} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-bad" /> #{chName(id)}: o bot precisa de {info.perms[id].join(', ')}.
            </p>
          ))}
        </div>
      )}

      <div>
        <span className="label mb-2 block text-muted">Como apagar</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODES.map(([value, Icon, title, hint]) => (
            <button key={value} type="button" onClick={() => set('mode', value)} className={cx('relative rounded-md border px-3 py-3 text-left transition-colors', r.mode === value ? 'border-brand' : 'border-line-2 hover:border-paper')}>
              {r.mode === value && <motion.span layoutId={`ac-mode-${r.id}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
              <Icon className="relative size-5 text-brand" />
              <span className="relative mt-2 block text-sm font-bold">{title}</span>
              <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-md border border-line p-4">
        {r.mode === 'timer' && (
          <Group label="Cada mensagem some depois de">
            <DurationField value={r.after} onChange={(v) => set('after', v)} presets={[10, 30, 60, 300, 900, 1800, 3600, 21600, 43200, DAY, 3 * DAY, 7 * DAY]} min={5} max={14 * DAY} />
          </Group>
        )}
        {r.mode === 'limit' && (
          <Field label="Quantas mensagens ficam" hint="Quando chega uma nova, a mais velha sai (as que ficam pelas exceções não contam)">
            <NumberInput min={1} max={1000} value={r.keep} onChange={(v) => set('keep', v)} className="max-w-40" />
          </Field>
        )}
        {r.mode === 'schedule' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                ['every', 'A cada…', 'ex.: a cada 6 horas'],
                ['daily', 'Em horários fixos', 'ex.: todo dia às 04:00'],
              ].map(([v, title, hint]) => (
                <button key={v} type="button" onClick={() => set('scheduleKind', v)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', r.scheduleKind === v ? 'border-brand' : 'border-line-2 hover:border-paper')}>
                  {r.scheduleKind === v && <motion.span layoutId={`ac-kind-${r.id}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                  <span className="relative block text-sm font-bold">{title}</span>
                  <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
                </button>
              ))}
            </div>
            {r.scheduleKind === 'every' ? (
              <Group label="Limpar a cada">
                <DurationField value={r.every * 60} onChange={(v) => set('every', Math.round(v / 60))} presets={[1800, 3600, 3 * 3600, 6 * 3600, 12 * 3600, DAY, 7 * DAY]} min={300} max={30 * DAY} />
              </Group>
            ) : (
              <>
                <Group label="Horários" hint="Horário de Brasília">
                  <TimesField value={r.times} onChange={(v) => set('times', v)} />
                </Group>
                <Group label="Dias" hint="Nenhum marcado = todo dia">
                  <div className="flex flex-wrap gap-1.5">
                    {/* o servidor guarda os dias como texto ('0' = domingo) */}
                    {DAYS.map((d, i) => {
                      const k = String(i);
                      const on = r.days.map(String).includes(k);
                      return (
                        <Chip key={d} on={on} onClick={() => set('days', on ? r.days.map(String).filter((x) => x !== k) : [...r.days.map(String), k].sort())}>
                          {d}
                        </Chip>
                      );
                    })}
                  </div>
                </Group>
              </>
            )}
            {r.scheduleKind === 'daily' && nextDaily(r) && <p className="text-xs text-muted">Próxima limpeza: {when(nextDaily(r))}</p>}
            {r.scheduleKind === 'every' && <p className="text-xs text-muted">A contagem começa quando você salva a regra ligada.</p>}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <span className="label block text-muted">O que não é apagado</span>
        <Group label="Apagar mensagens de">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['all', 'Todo mundo'],
              ['members', 'Só membros'],
              ['bots', 'Só bots'],
            ].map(([v, label]) => (
              <Chip key={v} on={r.target === v} onClick={() => set('target', v)}>
                {label}
              </Chip>
            ))}
          </div>
        </Group>
        <div className="grid gap-2 md:grid-cols-2">
          <SwitchRow title="Fixadas ficam" hint="Mensagens fixadas nunca são apagadas" checked={r.keepPinned} onChange={(v) => set('keepPinned', v)} />
          <SwitchRow title="Painéis ficam" hint="Mensagens de bots com botões ou menus" checked={r.keepPanels} onChange={(v) => set('keepPanels', v)} />
          <SwitchRow title="Fotos e arquivos ficam" hint="Imagens, vídeos, GIFs, figurinhas e anexos" checked={r.keepMedia} onChange={(v) => set('keepMedia', v)} />
          <SwitchRow title="Apagar o que já estava" hint="Desligado = só mensagens enviadas depois de ligar a regra" checked={r.history} onChange={(v) => set('history', v)} />
        </div>
        <Group label="Bots que nunca são apagados" hint="Clique para marcar">
          <BotPicker bots={info?.bots} value={r.keepBots} onChange={(v) => set('keepBots', v)} />
        </Group>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cargos que nunca são apagados" hint="Ex.: a staff">
            <RolePicker value={r.keepRoles} onChange={(v) => set('keepRoles', v)} placeholder="Nenhum" />
          </Field>
          <Field label="Pessoas que nunca são apagadas">
            <MemberMultiPicker value={r.keepUsers} onChange={(v) => set('keepUsers', v)} empty="Ninguém." />
          </Field>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
        <SwitchRow
          title="Avisar “Canal limpo”"
          hint={r.mode === 'schedule' ? 'Depois de cada limpeza, mostra quantas mensagens saíram' : 'Depois do “Limpar agora”, mostra quantas mensagens saíram'}
          checked={r.doneMsg}
          onChange={(v) => set('doneMsg', v)}
        />
        {r.doneMsg && (
          <Field label="Some depois de (segundos)" hint="0 = fica até a próxima limpeza">
            <NumberInput min={0} max={3600} value={r.doneSeconds} onChange={(v) => set('doneSeconds', v)} className="w-32" />
          </Field>
        )}
      </div>

      <div className="space-y-4 rounded-md border border-line p-4">
        <SwitchRow title="Aviso no canal" hint="Um painel explicando a limpeza, com botões. Ele nunca é apagado." checked={n.enabled} onChange={(v) => setN('enabled', v)} />
        {n.enabled && (
          <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <div className="space-y-4">
              <Field label="Título">
                <Input value={n.title} maxLength={80} onChange={(e) => setN('title', e.target.value)} />
              </Field>
              <div>
                <span className="label mb-2 block text-muted">Texto</span>
                <RichTextarea rows={4} maxLength={2000} value={n.text} onChange={(v) => setN('text', v)} />
              </div>
              <Field label="Imagem (link)" hint="Opcional">
                <Input value={n.image} onChange={(e) => setN('image', e.target.value.trim())} placeholder="https://…" />
              </Field>
              <div className="space-y-3 rounded-md border border-line bg-bg/40 p-3">
                <SwitchRow title="Botão “Limpar agora”" hint="Só a staff (Gerenciar mensagens ou os cargos de baixo) consegue usar" checked={n.buttonClear} onChange={(v) => setN('buttonClear', v)} />
                {n.buttonClear && (
                  <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
                    <EmojiPicker value={n.clearEmoji} onChange={(v) => setN('clearEmoji', v)} allowEmpty />
                    <Input value={n.clearLabel} maxLength={80} onChange={(e) => setN('clearLabel', e.target.value)} />
                  </div>
                )}
                <SwitchRow title="Botão “Apagar minhas mensagens”" hint="Qualquer um apaga as próprias mensagens do canal" checked={n.buttonMine} onChange={(v) => setN('buttonMine', v)} />
                {n.buttonMine && (
                  <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
                    <EmojiPicker value={n.mineEmoji} onChange={(v) => setN('mineEmoji', v)} allowEmpty />
                    <Input value={n.mineLabel} maxLength={80} onChange={(e) => setN('mineLabel', e.target.value)} />
                  </div>
                )}
              </div>
              <div className="space-y-4 rounded-md border border-line p-4">
                <p className="label text-paper">Organização</p>
                <LayoutFields value={n.layout} onChange={(v) => setN('layout', v)} system="moderation" buttons={buttons.length} note={note.replace(/^-# /gm, '').split('\n')[0]} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button icon={Send} variant="secondary" loading={busy === 'notice'} disabled={dirty || !r.channels.length} onClick={onNotice}>
                  {dirty ? 'Salve antes de enviar' : 'Enviar aviso nos canais'}
                </Button>
                <span className="flex-1 text-xs text-muted">Enviar de novo troca o aviso antigo. Ao salvar, os avisos já enviados se atualizam sozinhos.</span>
              </div>
            </div>
            <div className="xl:sticky xl:top-24 xl:self-start">
              <p className="label mb-2 text-muted">Pré-visualização</p>
              <PanelPreview layout={n.layout} head={`## ${n.title || 'Limpeza automática'}${n.text ? `\n${n.text}` : ''}`} image={n.image} actions={buttons.length ? [buttons] : []} note={note} accent={accent} />
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button
          icon={Eraser}
          variant={confirm ? 'danger' : 'secondary'}
          loading={busy === 'run'}
          disabled={dirty || !r.channels.length}
          onClick={() => (confirm ? (setConfirm(false), onRun()) : setConfirm(true))}
        >
          {dirty ? 'Salve antes de limpar' : confirm ? 'Confirmar: apagar agora' : 'Limpar agora'}
        </Button>
        <span className="flex-1 text-xs text-muted">
          {confirm
            ? 'Apaga agora tudo nesses canais, menos o que fica pelas exceções acima.'
            : stats?.deleted
              ? `Já apagou ${stats.deleted.toLocaleString()} mensagens · última vez ${ago(stats.lastAt)}`
              : 'Ainda não apagou nada.'}
        </span>
        <Button size="sm" variant="danger" icon={Trash2} onClick={onDelete}>
          Apagar regra
        </Button>
      </div>
    </motion.div>
  );
}

export default function AutoClean() {
  const { guild } = useGuild();
  const toast = useToast();
  const s = useSection('autoclean');
  const d = s.draft;
  const rules = d.rules ?? [];
  const [sel, setSel] = useState(rules[0]?.id);
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    api(`/guilds/${guild.id}/autoclean`).then(setInfo).catch(() => setInfo({ bots: [] }));
  }, [guild.id, s.saving]);

  const index = Math.max(0, rules.findIndex((r) => r.id === sel));
  const r = rules[index];
  const setRule = (k, v) => s.set('rules', rules.map((x, i) => (i === index ? { ...x, [k]: v } : x)));
  const addRule = (over) => {
    if (rules.length >= MAX_RULES) return;
    const n = NEW_RULE(over);
    s.set('rules', [...rules, n]);
    setSel(n.id);
    if (!d.enabled) s.set('enabled', true);
  };
  const act = async (kind, path, okText) => {
    setBusy(kind);
    try {
      const res = await api(`/guilds/${guild.id}/autoclean/${path}`, { method: 'POST', body: { ruleId: r.id } });
      if (res.info) setInfo(res.info);
      toast.ok(okText(res));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Eraser}
        title="Limpeza automática"
        description="Canais que se limpam sozinhos: cada mensagem some depois de um tempo, só as últimas ficam, ou o canal é zerado na hora marcada. Fixadas, painéis, bots, cargos e pessoas que você escolher não são apagados."
      >
        <div className="flex items-center gap-3">
          <span className="label text-muted">{d.enabled ? 'Ligada' : 'Desligada'}</span>
          <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ligar a limpeza automática" />
        </div>
      </PageHeader>

      <motion.div animate={{ opacity: d.enabled ? 1 : 0.5 }} className="space-y-5">
        <Section
          title="Regras"
          description="Cada regra vale para os canais dela. Crie quantas precisar: um jeito para o canal de comandos, outro para o chat geral…"
          action={
            <Button size="sm" icon={Plus} disabled={rules.length >= MAX_RULES} onClick={() => addRule()}>
              Nova regra ({rules.length}/{MAX_RULES})
            </Button>
          }
        >
          <div>
            <span className="label mb-2 block text-muted">{rules.length ? 'Começar de um modelo' : 'Comece por um modelo'}</span>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {PRESETS.map((p) => (
                <button key={p.title} type="button" disabled={rules.length >= MAX_RULES} onClick={() => addRule(p.rule)} className="group rounded-md border border-line-2 px-3 py-3 text-left transition-colors hover:border-brand disabled:opacity-40">
                  <p.icon className="size-5 text-muted transition-colors group-hover:text-brand" />
                  <span className="mt-2 block text-sm font-bold">{p.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{p.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {!rules.length && <Empty icon={Eraser} title="Nenhuma regra ainda">Escolha um modelo acima ou crie uma regra do zero.</Empty>}
          {rules.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              {rules.map((x) => (
                <button key={x.id} type="button" onClick={() => setSel(x.id)} className={cx('relative rounded-md border px-3 py-2 text-left transition-colors', x.id === r?.id ? 'border-paper' : 'border-line-2 hover:border-paper/60')}>
                  {x.id === r?.id && <motion.span layoutId="ac-rule" transition={spring} className="absolute inset-0 rounded-md bg-surface-3" />}
                  <span className="relative block text-sm font-bold" translate="no">
                    {x.name || 'Sem nome'}
                  </span>
                  <span className="relative flex items-center gap-1.5 text-[11px] text-muted">
                    <span className={cx('size-1.5 rounded-full', x.enabled && x.channels.length ? 'bg-ok' : 'bg-line-2')} />
                    {ruleLine(x)} · {x.channels.length} canal(is)
                  </span>
                </button>
              ))}
            </div>
          )}
          {r && (
            <RuleEditor
              r={r}
              set={setRule}
              info={info}
              rules={rules}
              dirty={s.dirty}
              busy={busy}
              onRun={() => act('run', 'run', (res) => `🧹 ${res.deleted} mensagens apagadas${res.more ? ' (o resto continua sozinho)' : ''}.`)}
              onNotice={() => act('notice', 'notice', (res) => `Aviso enviado em ${res.sent} canal(is)!`)}
              onDelete={() => {
                const next = rules.filter((_, i) => i !== index);
                s.set('rules', next);
                setSel(next[Math.max(0, index - 1)]?.id);
              }}
            />
          )}
        </Section>

        <Section title="Geral">
          <Field label="Quem também usa “Limpar agora”" hint="Além de quem tem Gerenciar mensagens no canal">
            <RolePicker value={d.managers} onChange={(v) => s.set('managers', v)} placeholder="Ninguém a mais" />
          </Field>
          <SwitchRow
            icon={Info}
            title="Registrar no log de mensagens"
            hint="Limpezas programadas e o “Limpar agora” vão para Logs → Mensagens (as do dia a dia não, para não lotar o log)"
            checked={d.log}
            onChange={(v) => s.set('log', v)}
          />
          <p className="flex items-start gap-2 text-xs text-muted">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> O bot precisa de Ver canal, Ler histórico e Gerenciar mensagens nesses canais. Mensagens com mais de 14 dias saem uma por uma, mais devagar (limite do Discord).
          </p>
        </Section>
      </motion.div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
