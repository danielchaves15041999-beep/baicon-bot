// Páginas da aba FiveM: facção e metas, baú, bate-ponto, alistamento e advertências, ações e
// encomendas, status da cidade. Todas editam a seção `fivem` da configuração.
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUp, Archive, Clock, Crosshair, Gamepad2, IdCard, Package, Plus, RefreshCw, Send, Server, Trash2, Trophy, Wifi, WifiOff } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, MemberAvatar, RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, Button, Empty, Field, Input, NumberInput, PageHeader, Section, Textarea, Toggle, cx, spring } from '../../components/ui.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { DiscordCard, LookSection, useLook } from './FiveMLook.jsx';

// ── utilidades ──
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtH = (sec) => `${Math.floor((sec || 0) / 3600)}h ${String(Math.floor(((sec || 0) % 3600) / 60)).padStart(2, '0')}m`;
const dm = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const dmh = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const until = (ms) => {
  const m = Math.round((ms - Date.now()) / 60_000);
  if (m < 60) return `${Math.max(0, m)} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} dias`;
};
const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} d`;
};
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const PERIOD_NAME = { weekly: 'Semana', biweekly: 'Quinzena', monthly: 'Mês' };

/** Números ao vivo da facção (período, baú, ponto, pendências, painéis publicados). */
function useFivem() {
  const { guild } = useGuild();
  const [data, setData] = useState(null);
  const reload = useCallback(() => api(`/guilds/${guild.id}/fivem`).then(setData).catch(() => setData(false)), [guild.id]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, setData, reload };
}

/** Cartões de escolha (um por opção). */
function Choice({ id, value, onChange, options }) {
  return (
    <div className={cx('grid gap-2', options.length >= 3 ? 'sm:grid-cols-3' : 'grid-cols-2')}>
      {options.map(([v, title, hint]) => {
        const active = value === v;
        return (
          <button key={String(v)} type="button" onClick={() => onChange(v)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', active ? 'border-brand' : 'border-line-2 hover:border-paper')}>
            {active && <motion.span layoutId={`fv-${id}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
            <span className="relative block text-sm font-bold">{title}</span>
            {hint && <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Stat({ label, value, hint, tone }) {
  return (
    <div className="rounded-md border border-line bg-bg/60 p-4">
      <p className="label text-muted">{label}</p>
      <p className={cx('display mt-2 text-3xl', tone)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** Botão "Publicar painel" (o canal vem da configuração salva). */
function PublishPanel({ kind, channelId, dirty, panels, onPublished, cmd }) {
  const { guild, channels } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pub = panels?.[kind];
  const chName = (id) => channels.find((c) => c.id === id)?.name;
  const publish = async () => {
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/fivem/panel`, { method: 'POST', body: { kind } });
      onPublished?.(r.panels);
      toast.ok(`Painel publicado em #${chName(channelId) ?? 'canal'}!`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
      <Button icon={Send} size="sm" loading={busy} onClick={publish} disabled={!channelId || dirty}>
        {pub ? 'Publicar de novo' : 'Publicar painel'}
      </Button>
      <span className="flex-1 text-xs text-muted">
        {dirty ? 'Salve antes de publicar.' : !channelId ? 'Escolha o canal e salve.' : pub ? `No ar em #${chName(pub.channelId) ?? 'canal'}. Ele se atualiza sozinho.` : `Ou use ${cmd} no canal que quiser.`}
      </span>
    </div>
  );
}

const itemsOf = (d) => (d.items ?? []).filter((i) => i.id && i.name);

// ── Facção e metas ──
function rowPct(r) {
  if (r.exempt || r.away) return null;
  const parts = [...(r.goal ?? []).map((g) => Math.min(100, g.pct)), ...(r.hours ? [Math.min(100, Math.round((r.hours.done / Math.max(1, r.hours.target)) * 100))] : [])];
  return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null;
}
function statusOf(r) {
  if (r.exempt) return ['Isento', 'muted'];
  if (r.away) return ['Ausente', 'warn'];
  if (!r.hasGoal) return ['Sem meta', 'muted'];
  return r.pass ? ['Bateu', 'ok'] : ['Faltando', 'bad'];
}

function PeriodBoard({ live, d }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data } = live;
  if (data === null) return null;
  if (data === false) return <Section title="Período atual"><p className="text-sm text-muted">Não consegui carregar os números agora.</p></Section>;
  const items = itemsOf(d);
  const rows = data.rows ?? [];
  const counted = rows.filter((r) => r.hasGoal && !r.exempt && !r.away);
  const passed = counted.filter((r) => r.pass).length;
  const total = rows.reduce((a, r) => a + r.total, 0);
  const onDuty = rows.filter((r) => r.onDuty).length;
  const per = data.period;
  const close = async () => {
    if (!confirm) return setConfirm(true);
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/fivem/close`, { method: 'POST' });
      toast.ok(r.result?.empty ? 'Período fechado (não tinha nada para relatar).' : `Fechado! Bateram: ${r.result?.passed ?? 0} • não bateram: ${r.result?.failed ?? 0}.`);
      setConfirm(false);
      live.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section
      title="Período atual"
      description={`${PERIOD_NAME[per.period] ?? 'Período'} de ${dm(per.start)} a ${dm(per.end - 1)} — fecha em ${until(per.end)} (${dmh(per.end)}).`}
      action={
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={live.reload}>
            Atualizar
          </Button>
          <Button size="sm" variant={confirm ? 'danger' : 'secondary'} loading={busy} onClick={close} onBlur={() => setConfirm(false)}>
            {confirm ? 'Confirmar: fechar agora' : 'Fechar período agora'}
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Farm no período" value={num(total)} hint={items.length ? `${items.length} item(ns) cadastrados` : 'Cadastre os itens abaixo'} />
        <Stat label="Bateram a meta" value={counted.length ? `${passed}/${counted.length}` : '—'} hint={counted.length ? `${Math.round((passed / counted.length) * 100)}% da facção` : 'Defina a meta e os cargos da facção'} tone={counted.length && passed === counted.length ? 'text-ok' : undefined} />
        <Stat label="Em serviço agora" value={onDuty} hint="Bate-ponto aberto" />
        <Stat label="Esperando a liderança" value={data.pending.farm + data.pending.recruits} hint={`${data.pending.farm} farm • ${data.pending.recruits} alistamento`} tone={data.pending.farm + data.pending.recruits ? 'text-warn' : undefined} />
      </div>
      {confirm && <p className="text-xs text-warn">Fechar agora manda o relatório, dá advertência para quem não bateu a meta (se ligado) e começa um período novo a partir de agora.</p>}
      {!rows.length ? (
        <Empty icon={Trophy} title="Ninguém no período ainda">Escolha os cargos da facção abaixo. Quem farmar, bater ponto ou levar advertência aparece aqui.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="label border-b border-line text-left text-muted">
                <th className="py-2 pr-3 font-bold">Membro</th>
                {items.slice(0, 4).map((i) => (
                  <th key={i.id} className="px-2 py-2 text-right font-bold">
                    <span className="inline-flex items-center gap-1">
                      <EmojiGlyph value={i.emoji} size={14} /> {i.name}
                    </span>
                  </th>
                ))}
                <th className="px-2 py-2 text-right font-bold">Meta</th>
                <th className="px-2 py-2 text-right font-bold">Ponto</th>
                <th className="px-2 py-2 text-right font-bold">ADV</th>
                <th className="py-2 pl-2 text-right font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 120).map((r) => {
                const pct = rowPct(r);
                const [st, tone] = statusOf(r);
                return (
                  <tr key={r.id} className="border-b border-line/60">
                    <td className="py-2 pr-3">
                      <span className="flex items-center gap-2">
                        <MemberAvatar member={r} size={24} />
                        <span className="min-w-0">
                          <b className="block truncate">{r.name}</b>
                          {(r.rpName || r.passport) && <span className="block truncate text-[11px] text-muted">{[r.rpName, r.passport && `ID ${r.passport}`].filter(Boolean).join(' · ')}</span>}
                        </span>
                        {r.onDuty && <span className={cx('size-2 rounded-full', r.onDuty.paused ? 'bg-warn' : 'bg-ok')} title={r.onDuty.paused ? 'Ponto pausado' : 'Em serviço'} />}
                      </span>
                    </td>
                    {items.slice(0, 4).map((i) => (
                      <td key={i.id} className="px-2 py-2 text-right font-mono text-xs">
                        {r.farm?.[i.id] ? num(r.farm[i.id]) : <span className="text-line-2">0</span>}
                      </td>
                    ))}
                    <td className="px-2 py-2 text-right">
                      {pct === null ? (
                        <span className="text-xs text-muted">—</span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-3">
                            <span className={cx('block h-full', pct >= 100 ? 'bg-ok' : 'bg-brand')} style={{ width: `${pct}%` }} />
                          </span>
                          <span className="w-9 font-mono text-xs">{pct}%</span>
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-xs">{r.ponto ? fmtH(r.ponto) : <span className="text-line-2">—</span>}</td>
                    <td className="px-2 py-2 text-right">{r.advs ? <Badge tone="warn">{r.advs}</Badge> : <span className="text-xs text-line-2">0</span>}</td>
                    <td className="py-2 pl-2 text-right">
                      <Badge tone={tone}>{st}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length > 120 && <p className="mt-2 text-xs text-muted">Mostrando 120 de {rows.length}.</p>}
        </div>
      )}
      {data.history?.length > 0 && (
        <div className="space-y-1.5">
          <p className="label text-muted">Fechamentos anteriores</p>
          {data.history.slice(0, 6).map((h) => (
            <div key={h.start} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line px-3 py-2 text-sm">
              <span className="font-mono text-xs text-muted">
                {dm(h.start)}–{dm(h.end - 1)}
              </span>
              <span>
                <b className="text-ok">{h.passed}</b> bateram · <b className="text-bad">{h.failed}</b> não · {h.away} ausente(s)
              </span>
              <span className="text-xs text-muted">farm {num(Object.values(h.totals ?? {}).reduce((a, v) => a + v, 0))}{h.hours ? ` · ${fmtH(h.hours)} de ponto` : ''}{h.sales?.count ? ` · ${h.sales.count} encomenda(s)` : ''}</span>
              {h.manual && <Badge tone="muted">fechado na mão</Badge>}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function ItemsSection({ s }) {
  const items = s.draft.items ?? [];
  const set = (i, k, v) => s.set('items', items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <Section
      title="Itens do farm e do baú"
      description="Tudo que a facção farma e guarda (pólvora, cápsula, dinheiro sujo, peças…). O valor no jogo é opcional e serve para somar o valor do baú."
      action={
        <Button size="sm" icon={Plus} disabled={items.length >= 25} onClick={() => s.set('items', [...items, { id: `item-${Math.random().toString(36).slice(2, 7)}`, name: 'Novo item', emoji: '📦', price: 0, alertBelow: 0 }])}>
          Novo item ({items.length}/25)
        </Button>
      }
    >
      {!items.length && <Empty icon={Package} title="Nenhum item ainda">Crie os itens que a facção farma.</Empty>}
      <div className="space-y-2">
        {items.length > 0 && (
          <div className="label hidden grid-cols-[64px_1fr_140px_140px_40px] gap-3 px-1 text-muted sm:grid">
            <span>Emoji</span>
            <span>Nome</span>
            <span>Valor no jogo</span>
            <span>Avisar abaixo de</span>
            <span />
          </div>
        )}
        {items.map((it, i) => (
          <div key={it.id} className="grid grid-cols-[64px_1fr] items-center gap-3 rounded-md border border-line p-2 sm:grid-cols-[64px_1fr_140px_140px_40px] sm:border-0 sm:p-0">
            <EmojiPicker value={it.emoji} onChange={(v) => set(i, 'emoji', v)} className="w-full" />
            <Input value={it.name} onChange={(e) => set(i, 'name', e.target.value.slice(0, 40))} placeholder="Nome do item" />
            <NumberInput min={0} value={it.price} onChange={(v) => set(i, 'price', Math.max(0, v))} title="Valor de cada unidade no jogo (opcional)" />
            <NumberInput min={0} value={it.alertBelow} onChange={(v) => set(i, 'alertBelow', Math.max(0, v))} title="Avisa no log quando o baú ficar abaixo disso (0 = não avisa)" />
            <Button size="sm" variant="ghost" icon={Trash2} aria-label="Apagar item" onClick={() => s.set('items', items.filter((_, j) => j !== i))} />
          </div>
        ))}
      </div>
      {items.length > 0 && <p className="text-xs text-muted">“Avisar abaixo de” manda um alerta no log quando o estoque do baú cair abaixo do número (0 = não avisa).</p>}
    </Section>
  );
}

/** Meta: um número por item e um "total" (qualquer item soma). 0 = sem meta. */
function GoalEditor({ goal = {}, items, onChange }) {
  const set = (k, v) => onChange({ ...goal, [k]: Math.max(0, Math.floor(v || 0)) });
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((i) => (
        <label key={i.id} className="flex items-center gap-2 rounded-md border border-line bg-bg/60 px-3 py-2">
          <EmojiGlyph value={i.emoji} size={18} />
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{i.name}</span>
          <NumberInput min={0} value={goal[i.id] ?? 0} onChange={(v) => set(i.id, v)} className="!w-24 !py-1.5" />
        </label>
      ))}
      <label className="flex items-center gap-2 rounded-md border border-dashed border-line-2 px-3 py-2">
        <span className="min-w-0 flex-1 text-sm font-bold">
          Total <span className="block text-[11px] font-normal text-muted">qualquer item soma</span>
        </span>
        <NumberInput min={0} value={goal.total ?? 0} onChange={(v) => set('total', v)} className="!w-24 !py-1.5" />
      </label>
    </div>
  );
}

function GoalsSection({ s }) {
  const d = s.draft;
  const f = d.farm;
  const items = itemsOf(d);
  const rules = f.roleGoals ?? [];
  const setRule = (i, k, v) => s.set('farm.roleGoals', rules.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <Section title="Metas" description="Quanto cada pessoa precisa entregar no período. Deixe 0 no que não tem meta. Quem tem um cargo da lista abaixo usa a meta dele no lugar da padrão.">
      {!items.length ? (
        <p className="text-sm text-muted">Cadastre os itens primeiro.</p>
      ) : (
        <>
          <Field label="Meta padrão (todos da facção)">
            <GoalEditor goal={f.goal} items={items} onChange={(v) => s.set('farm.goal', v)} />
          </Field>
          <div className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="label text-muted">Meta por cargo {rules.length > 1 && <span className="normal-case">— vale a primeira da lista que a pessoa tiver</span>}</p>
              <Button size="sm" variant="secondary" icon={Plus} disabled={rules.length >= 15} onClick={() => s.set('farm.roleGoals', [...rules, { roleId: null, goal: Object.fromEntries(items.map((i) => [i.id, 0])) }])}>
                Meta para um cargo
              </Button>
            </div>
            {rules.map((r, i) => (
              <div key={i} className="space-y-3 rounded-md border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-[220px] flex-1">
                    <RoleSinglePicker value={r.roleId} onChange={(v) => setRule(i, 'roleId', v)} placeholder="Escolha o cargo" />
                  </div>
                  <Button size="sm" variant="ghost" icon={ArrowUp} disabled={i === 0} onClick={() => s.set('farm.roleGoals', rules.map((x, j) => (j === i - 1 ? rules[i] : j === i ? rules[i - 1] : x)))}>
                    Subir
                  </Button>
                  <Button size="sm" variant="ghost" icon={Trash2} onClick={() => s.set('farm.roleGoals', rules.filter((_, j) => j !== i))}>
                    Tirar
                  </Button>
                </div>
                <GoalEditor goal={r.goal} items={items} onChange={(v) => setRule(i, 'goal', v)} />
                <p className="text-xs text-muted">Tudo em 0 = esse cargo não tem meta (ex.: gerência).</p>
              </div>
            ))}
          </div>
          <Field label="Fora das metas" hint="Esses cargos nunca levam advertência por meta">
            <RolePicker value={f.exemptRoles} onChange={(v) => s.set('farm.exemptRoles', v)} />
          </Field>
        </>
      )}
    </Section>
  );
}

/** Emoji pequeno dentro do texto da prévia (vazio = nada). */
const G = ({ v, size = 15 }) => (v ? <EmojiGlyph value={v} size={size} /> : null);
const Muted = ({ children }) => <p className="text-xs text-[#949ba4]">{children}</p>;
/** Emoji salvo → texto da prévia ('bc:x' vira {bc:x}, que a prévia desenha). */
const emoTok = (v) => (v?.startsWith('bc:') ? `{${v}}` : (v ?? ''));
const SAMPLE = ['Kai', 'Mia', 'Theo', 'Bia'];

function FarmPreview({ s, rows, period }) {
  const d = s.draft;
  const L = useLook(s);
  const c = L.card('farm');
  const items = itemsOf(d);
  const goal = Object.entries(d.farm.goal ?? {}).filter(([k, v]) => v > 0 && (k === 'total' || items.some((i) => i.id === k)));
  const real = (rows ?? []).filter((r) => r.total > 0).slice(0, 4);
  const top = real.length ? real.map((r) => [r.name, r.total, r.pass]) : SAMPLE.map((n, i) => [n, 420 - i * 110, i < 2]);
  return (
    <DiscordCard
      emoji={c.emoji}
      title={L.title('farm')}
      accent={L.color('farm')}
      text={c.text}
      image={c.image}
      buttons={[L.btn('farmReg'), L.btn('farmMeta'), d.farm.absence ? L.btn('farmAus') : null]}
      layout={c.layout}
      note={`${d.farm.approval ? 'Cada entrega passa pela liderança antes de contar.' : 'A entrega conta na hora.'}${d.farm.proof === 'required' ? ' Mande o print junto.' : ''}`}
    >
      {period && (
        <Muted>
          {PERIOD_NAME[period.period] ?? 'Período'} de {dm(period.start)} a {dm(period.end - 1)} • fecha em {until(period.end)}
        </Muted>
      )}
      <p>
        <b className="text-white">Meta:</b> {goal.length ? goal.map(([k, v]) => `${num(v)} ${k === 'total' ? 'no total' : items.find((i) => i.id === k)?.name}`).join(' · ') : 'sem meta'}
      </p>
      <p className="flex items-center gap-1.5 pt-2 font-bold text-white">
        <G v={L.emo('trophy')} /> Ranking
      </p>
      {top.map(([name, total, pass], i) => (
        <p key={name} className="flex items-center gap-1.5">
          {(i < 3 && L.emo(`medal${i + 1}`) && <G v={L.emo(`medal${i + 1}`)} />) || <b>{i + 1}.</b>} @{name} — <b className="text-white">{num(total)}</b> {pass && <G v={L.emo('goalOk')} size={13} />}
        </p>
      ))}
    </DiscordCard>
  );
}

function FarmReqPreview({ s }) {
  const L = useLook(s);
  const items = itemsOf(s.draft);
  return (
    <DiscordCard emoji={L.card('farmReq').emoji} title={`${L.title('farmReq')} #12`} accent={L.color('farmReq')} buttons={[L.btn('approve'), L.btn('adjust'), L.btn('refuse')]}>
      <p>
        <b className="text-white">Membro:</b> @Kai
      </p>
      <p className="flex items-center gap-1.5">
        <b className="text-white">Item:</b> <G v={items[0]?.emoji} /> {items[0]?.name ?? 'Pólvora'} • <b className="text-white">Quantidade:</b> 300
      </p>
      <div className="mt-2 grid h-20 place-items-center rounded bg-[#1e1f22] text-xs text-[#949ba4]">print da entrega</div>
    </DiscordCard>
  );
}

function AbsencePreview({ s }) {
  const L = useLook(s);
  return (
    <DiscordCard emoji={L.card('absence').emoji} title={L.title('absence')} accent={L.color('absence', '#f59e0b')} buttons={[L.btn('approve'), L.btn('refuse')]}>
      <p>
        <b className="text-white">Membro:</b> @Mia • <b className="text-white">Dias:</b> 3
      </p>
      <p>
        <b className="text-white">Motivo:</b> viagem
      </p>
      <Muted>A meta diminui pelos dias ausentes no período.</Muted>
    </DiscordCard>
  );
}

function MetaPreview({ s }) {
  const L = useLook(s);
  const items = itemsOf(s.draft).slice(0, 2);
  return (
    <DiscordCard emoji={L.card('meta').emoji} title={`${L.title('meta')} Kai`} accent={L.color('meta')}>
      {items.map((i, n) => (
        <p key={i.id} className="flex items-center gap-1.5">
          <G v={i.emoji} /> {i.name} <span className="font-mono text-xs">{n ? '█████░░░░░ 50%' : '██████████ 100%'}</span>
        </p>
      ))}
      <p className="flex items-center gap-1.5 pt-1">
        <G v={L.emo('goalOk')} /> <b className="text-white">Meta batida!</b>
      </p>
    </DiscordCard>
  );
}

export function FivemFarm() {
  const s = useSection('fivem');
  const d = s.draft;
  const live = useFivem();
  const set = (k, v) => s.set(k, v);
  const panels = live.data?.panels;
  return (
    <div className="space-y-5">
      <PageHeader icon={Gamepad2} title="FiveM: facção e metas" description="Farm com meta por semana, quinzena ou mês, ranking ao vivo, aprovação com print, ausência que diminui a meta e advertência para quem não bater.">
        <Toggle checked={d.enabled} onChange={(v) => set('enabled', v)} label="Ativar FiveM" />
      </PageHeader>

      <PeriodBoard live={live} d={d} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Facção" description="Quem manda e quem faz parte.">
          <Field label="Liderança" hint="Aprova farm, alistamento e ausência, mexe no baú, dá advertência e fecha o período. Quem administra o servidor já é liderança.">
            <RolePicker value={d.leaderRoles} onChange={(v) => set('leaderRoles', v)} />
          </Field>
          <Field label="Membros da facção" hint="Entram nas metas e usam os painéis. Sem cargos aqui, só quem farmar entra no relatório (ninguém leva advertência por não farmar nada).">
            <RolePicker value={d.memberRoles} onChange={(v) => set('memberRoles', v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Log da FiveM" hint="Vazio = log de staff">
              <ChannelPicker value={d.logChannelId} onChange={(v) => set('logChannelId', v)} />
            </Field>
            <Field label="Relatório do fechamento" hint="Vazio = log da FiveM">
              <ChannelPicker value={d.reportChannelId} onChange={(v) => set('reportChannelId', v)} />
            </Field>
          </div>
        </Section>
        <Section title="Fechamento" description="Quando o período acaba: sai o relatório, quem não bateu leva advertência e tudo começa do zero.">
          <Choice id="period" value={d.period} onChange={(v) => set('period', v)} options={[['weekly', 'Semanal', 'toda semana'], ['biweekly', 'Quinzenal', 'a cada 2 semanas'], ['monthly', 'Mensal', 'no último dia']]} />
          <div className="grid gap-4 sm:grid-cols-2">
            {d.period !== 'monthly' && (
              <Field label="Dia do fechamento">
                <select value={d.closeWeekday} onChange={(e) => set('closeWeekday', Number(e.target.value))} className="w-full rounded-md border border-line-2 bg-bg px-3.5 py-2.5 text-sm text-paper outline-none focus:border-brand">
                  {WEEKDAYS.map((w, i) => (
                    <option key={w} value={i} className="bg-surface-2">
                      {w}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Hora (Brasília)" hint="0 a 23">
              <NumberInput min={0} max={23} value={d.closeHour} onChange={(v) => set('closeHour', Math.min(23, Math.max(0, v)))} />
            </Field>
          </div>
          <p className="text-xs text-muted">
            {d.period === 'monthly' ? `Fecha no último dia de cada mês às ${d.closeHour}h.` : `Fecha ${d.period === 'biweekly' ? 'a cada duas semanas, ' : 'toda '}${WEEKDAYS[d.closeWeekday]?.toLowerCase()} às ${d.closeHour}h.`} Mudar isto no meio do período não apaga o que já foi farmado.
          </p>
        </Section>
      </div>

      <ItemsSection s={s} />
      <GoalsSection s={s} />

      <Section title="Entregas de farm" description="Como as pessoas registram o farm e como a liderança confere.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <Field inline label="Liderança aprova cada entrega" hint="Desligado: conta na hora (fica só o registro no canal)">
              <Toggle checked={d.farm.approval} onChange={(v) => set('farm.approval', v)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Canal de aprovação" hint="Entregas e ausências chegam aqui (vazio = log)">
                <ChannelPicker value={d.farm.approvalChannelId} onChange={(v) => set('farm.approvalChannelId', v)} />
              </Field>
              <Field label="Também aprovam" hint="Além da liderança">
                <RolePicker value={d.farm.approverRoles} onChange={(v) => set('farm.approverRoles', v)} />
              </Field>
            </div>
            <Field label="Print da entrega">
              <Choice id="proof" value={d.farm.proof} onChange={(v) => set('farm.proof', v)} options={[['required', 'Obrigatório', 'sem print não envia'], ['optional', 'Opcional', 'manda se quiser'], ['off', 'Sem print', 'só item e quantidade']]} />
            </Field>
          </div>
          <div className="space-y-4">
            <Field inline label="Farm aprovado entra no baú" hint="Soma no estoque automaticamente">
              <Toggle checked={d.farm.toChest} onChange={(v) => set('farm.toChest', v)} />
            </Field>
            <Field inline label="Avisar por DM" hint="Quando aprovam ou recusam a entrega">
              <Toggle checked={d.farm.dm} onChange={(v) => set('farm.dm', v)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Canal do painel de farm" hint="Botões e ranking ao vivo">
                <ChannelPicker value={d.farm.panelChannelId} onChange={(v) => set('farm.panelChannelId', v)} />
              </Field>
              <Field label="Pessoas no ranking do painel">
                <NumberInput min={3} max={25} value={d.farm.rankingSize} onChange={(v) => set('farm.rankingSize', Math.min(25, Math.max(3, v)))} />
              </Field>
            </div>
            <PublishPanel kind="farm" channelId={d.farm.panelChannelId} dirty={s.dirty} panels={panels} onPublished={(p) => live.setData((x) => ({ ...x, panels: p }))} cmd="/rp painel qual:Farm e metas" />
          </div>
        </div>
      </Section>

      <Section title="Ausência e punição">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <Field inline label="Justificar ausência pelo painel" hint="A liderança aprova; a meta diminui pelos dias fora (ausente o período todo = fora da meta)">
              <Toggle checked={d.farm.absence} onChange={(v) => set('farm.absence', v)} />
            </Field>
            {d.farm.absence && (
              <Field label="Máximo de dias por pedido">
                <NumberInput min={1} max={90} value={d.farm.absenceMaxDays} onChange={(v) => set('farm.absenceMaxDays', Math.min(90, Math.max(1, v)))} />
              </Field>
            )}
          </div>
          <div className="space-y-3">
            <Field inline label="Advertência para quem não bater" hint="No fechamento. Cargos de ADV e punição em Alistamento e ADV.">
              <Toggle checked={d.farm.penalty} onChange={(v) => set('farm.penalty', v)} />
            </Field>
            <Field inline label="Bater a meta tira uma advertência" hint="Quem se recupera vai limpando a ficha">
              <Toggle checked={d.farm.redeem} onChange={(v) => set('farm.redeem', v)} />
            </Field>
          </div>
        </div>
      </Section>

      <LookSection
        s={s}
        tabs={[
          {
            id: 'farm',
            label: 'Painel de farm',
            cards: [{ k: 'farm', fields: ['emoji', 'title', 'text', 'color', 'image'] }],
            layout: { k: 'farm', buttons: d.farm.absence ? 3 : 2, note: d.farm.approval ? 'Cada entrega passa pela liderança antes de contar.' : 'A entrega conta na hora.' },
            buttons: ['farmReg', 'farmMeta', 'farmAus'],
            emojis: ['trophy', 'medal1', 'medal2', 'medal3', 'goalOk'],
            preview: <FarmPreview s={s} rows={live.data?.rows} period={live.data?.period} />,
          },
          {
            id: 'farmReq',
            label: 'Entrega para aprovar',
            cards: [{ k: 'farmReq', titleHint: 'O número da entrega vem depois. Aprovado/recusado fica verde/vermelho.' }],
            buttons: ['approve', 'adjust', 'refuse'],
            preview: <FarmReqPreview s={s} />,
          },
          {
            id: 'absence',
            label: 'Pedido de ausência',
            cards: [{ k: 'absence', colorHint: 'Padrão: laranja (aviso).' }],
            buttons: ['approve', 'refuse'],
            note: 'Aprovar e Recusar são os mesmos botões da entrega de farm e do alistamento.',
            preview: <AbsencePreview s={s} />,
          },
          {
            id: 'meta',
            label: 'Minha meta',
            cards: [{ k: 'meta', titleHint: 'O nome da pessoa vem depois.' }],
            emojis: ['goalOk'],
            preview: <MetaPreview s={s} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

// ── Baú ──
function StockTable({ d, live }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [edit, setEdit] = useState({});
  const items = itemsOf(d);
  const stock = live.data?.stock ?? {};
  const save = async (id) => {
    try {
      const r = await api(`/guilds/${guild.id}/fivem/stock`, { method: 'POST', body: { itemId: id, qty: edit[id] } });
      live.setData((x) => ({ ...x, stock: r.stock, chestLog: r.chestLog }));
      setEdit((e) => ({ ...e, [id]: undefined }));
      toast.ok('Estoque ajustado.');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const value = items.reduce((a, i) => a + (stock[i.id] || 0) * (i.price || 0), 0);
  return (
    <Section title="Estoque agora" description="O que tem no baú. Dá para ajustar o número na mão (fica no histórico como ajuste do painel).">
      {!items.length ? (
        <Empty icon={Archive} title="Nenhum item">Cadastre os itens em Facção e metas.</Empty>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => {
            const n = stock[i.id] || 0;
            const low = i.alertBelow > 0 && n < i.alertBelow;
            const editing = edit[i.id] !== undefined;
            return (
              <div key={i.id} className={cx('rounded-md border p-3', low ? 'border-bad/60 bg-bad/5' : 'border-line bg-bg/60')}>
                <div className="flex items-center gap-2">
                  <EmojiGlyph value={i.emoji} size={20} />
                  <span className="min-w-0 flex-1 truncate font-bold">{i.name}</span>
                  {low && <Badge tone="bad">baixo</Badge>}
                </div>
                {editing ? (
                  <div className="mt-2 flex gap-2">
                    <NumberInput min={0} value={edit[i.id]} onChange={(v) => setEdit((e) => ({ ...e, [i.id]: Math.max(0, v) }))} autoFocus />
                    <Button size="sm" onClick={() => save(i.id)}>
                      Salvar
                    </Button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setEdit((e) => ({ ...e, [i.id]: n }))} className="display mt-2 block text-3xl hover:text-brand" title="Clique para ajustar">
                    {num(n)}
                  </button>
                )}
                {i.price > 0 && <p className="mt-1 text-xs text-muted">≈ R$ {num(n * i.price)}</p>}
              </div>
            );
          })}
        </div>
      )}
      {value > 0 && <p className="text-sm text-muted">Valor estimado do baú: <b className="text-paper">R$ {num(value)}</b></p>}
    </Section>
  );
}

const KIND = { dep: 'Depósito', ret: 'Retirada', farm: 'Farm', order: 'Encomenda', set: 'Ajuste' };
/** Emoji de cada movimentação, igual ao do Discord (botões do baú e emojis de status). */
const kindEmoji = (L, kind) => ({ dep: L.btn('chestDep').emoji, ret: L.btn('chestRet').emoji, farm: L.emo('farmIn'), order: L.emo('orderOut'), set: L.emo('adjust') })[kind] ?? '';

function ChestPreview({ s, stock }) {
  const L = useLook(s);
  const c = L.card('chest');
  const items = itemsOf(s.draft);
  return (
    <DiscordCard
      emoji={c.emoji}
      title={L.title('chest')}
      accent={L.color('chest')}
      text={c.text}
      image={c.image}
      buttons={[L.btn('chestDep'), L.btn('chestRet'), L.btn('chestHist')]}
      layout={c.layout}
      note={`Última: ${emoTok(L.emo('farmIn'))} +300 ${items[0]?.name ?? 'Pólvora'} por <@1> há 5 min`}
    >
      {items.slice(0, 6).map((i) => {
        const n = stock?.[i.id] ?? 0;
        return (
          <p key={i.id} className="flex items-center gap-1.5">
            <G v={i.emoji} size={16} /> <b className="text-white">{i.name}</b> — {num(n)}
            {i.alertBelow > 0 && n < i.alertBelow && (
              <span className="flex items-center gap-1">
                <G v={L.emo('low')} size={13} /> baixo
              </span>
            )}
          </p>
        );
      })}
      {!items.length && <Muted>Nenhum item cadastrado.</Muted>}
    </DiscordCard>
  );
}

export function FivemChest() {
  const s = useSection('fivem');
  const d = s.draft;
  const c = d.chest;
  const live = useFivem();
  const L = useLook(s);
  const items = itemsOf(d);
  const name = (id) => items.find((i) => i.id === id);
  const log = live.data?.chestLog ?? [];
  return (
    <div className="space-y-5">
      <PageHeader icon={Archive} title="Baú da facção" description="Estoque ao vivo, depósito e retirada pelo painel do Discord, histórico de quem mexeu e alerta de estoque baixo.">
        <Toggle checked={c.enabled} onChange={(v) => s.set('chest.enabled', v)} label="Ativar baú" />
      </PageHeader>
      <StockTable d={d} live={live} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Quem mexe">
          <Field label="Depositam" hint="Vazio = qualquer membro da facção">
            <RolePicker value={c.depositRoles} onChange={(v) => s.set('chest.depositRoles', v)} />
          </Field>
          <Field label="Retiram" hint="Além da liderança">
            <RolePicker value={c.withdrawRoles} onChange={(v) => s.set('chest.withdrawRoles', v)} />
          </Field>
          <Field inline label="Retirada precisa de motivo" hint="Ex.: ação de sábado, venda para a facção X">
            <Toggle checked={c.requireReason} onChange={(v) => s.set('chest.requireReason', v)} />
          </Field>
          <Field label="Log do baú" hint="Vazio = log da FiveM">
            <ChannelPicker value={c.logChannelId} onChange={(v) => s.set('chest.logChannelId', v)} />
          </Field>
        </Section>
        <Section title="Painel do baú" description="Mensagem fixa com o estoque e os botões Depositar, Retirar e Movimentações. O visual fica logo abaixo.">
          <Field label="Canal do painel">
            <ChannelPicker value={c.panelChannelId} onChange={(v) => s.set('chest.panelChannelId', v)} />
          </Field>
          <PublishPanel kind="chest" channelId={c.panelChannelId} dirty={s.dirty} panels={live.data?.panels} onPublished={(p) => live.setData((x) => ({ ...x, panels: p }))} cmd="/rp painel qual:Baú" />
        </Section>
      </div>
      <LookSection
        s={s}
        tabs={[
          {
            id: 'chest',
            label: 'Painel do baú',
            cards: [{ k: 'chest', fields: ['emoji', 'title', 'text', 'color', 'image'] }],
            layout: { k: 'chest', buttons: 3, note: 'Última: +20 Pólvora por @membro há 5 min' },
            buttons: ['chestDep', 'chestRet', 'chestHist'],
            emojis: ['low', 'farmIn', 'orderOut', 'adjust'],
            note: 'Depósito e retirada usam o emoji dos botões no histórico.',
            preview: <ChestPreview s={s} stock={live.data?.stock} />,
          },
        ]}
      />
      <Section title="Movimentações" description="Os últimos depósitos, retiradas, farms aprovados, encomendas e ajustes.">
        {!log.length && <p className="text-sm text-muted">Nada ainda.</p>}
        <div className="space-y-1.5">
          {log.slice(0, 25).map((x, idx) => {
            const it = name(x.itemId);
            return (
              <div key={`${x.at}-${idx}`} className="flex items-center gap-3 rounded-md border border-line px-3 py-2 text-sm">
                <span title={KIND[x.kind]} className="grid w-5 place-items-center">
                  <G v={kindEmoji(L, x.kind)} size={16} />
                </span>
                <span className={cx('w-20 text-right font-mono text-xs font-bold', x.qty >= 0 ? 'text-ok' : 'text-bad')}>
                  {x.qty >= 0 ? '+' : ''}
                  {num(x.qty)}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
                  <EmojiGlyph value={it?.emoji} size={14} /> {it?.name ?? x.itemId}
                  {x.reason && <span className="truncate text-muted">· {x.reason}</span>}
                </span>
                {x.user && <span className="hidden text-xs text-muted sm:inline">{x.user.name}</span>}
                <span className="font-mono text-xs text-muted">{ago(x.at)}</span>
              </div>
            );
          })}
        </div>
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

// ── Bate-ponto ──
// mesmo aviso que o bot põe embaixo dos botões
const pontoNote = (c = {}) =>
  [c.requireVoice ? 'Só abre em call; sair da call pausa sozinho.' : null, c.maxHours > 0 ? `Fecha sozinho depois de ${c.maxHours}h.` : null, c.goalHours > 0 ? `Meta: ${c.goalHours}h no período.` : null].filter(Boolean).join(' ') ||
  'Abra ao entrar em serviço e encerre ao sair.';
function PontoPreview({ s, duty }) {
  const L = useLook(s);
  const c = L.card('ponto');
  const list = duty.length ? duty.slice(0, 4).map((r) => [r.name, r.onDuty.paused]) : [['Kai', false], ['Theo', true]];
  return (
    <DiscordCard
      emoji={c.emoji}
      title={L.title('ponto')}
      accent={L.color('ponto')}
      text={c.text}
      image={c.image}
      rows={[[L.btn('pontoStart'), L.btn('pontoPause'), L.btn('pontoEnd'), L.btn('pontoMe')]]}
      layout={c.layout}
      note={pontoNote(s.draft.ponto)}
    >
      <p className="font-bold text-white">Em serviço agora ({list.length})</p>
      {list.map(([name, paused]) => (
        <p key={name} className="flex items-center gap-1.5">
          <G v={L.emo(paused ? 'paused' : 'onDuty')} /> @{name} — {paused ? 'pausado' : 'desde 21:04'}
        </p>
      ))}
      <p className="flex items-center gap-1.5 pt-1 font-bold text-white">
        <G v={L.emo('trophy')} /> Mais horas no período
      </p>
      <p className="flex items-center gap-1.5">
        {(L.emo('medal1') && <G v={L.emo('medal1')} />) || <b>1.</b>} @Kai 14h 00m
      </p>
    </DiscordCard>
  );
}

export function FivemPonto() {
  const s = useSection('fivem');
  const d = s.draft;
  const p = d.ponto;
  const live = useFivem();
  const rows = live.data?.rows ?? [];
  const duty = rows.filter((r) => r.onDuty).sort((a, b) => a.onDuty.start - b.onDuty.start);
  const top = rows.filter((r) => r.ponto > 0).sort((a, b) => b.ponto - a.ponto).slice(0, 10);
  return (
    <div className="space-y-5">
      <PageHeader icon={Clock} title="Bate-ponto" description="Iniciar, pausar, retomar e encerrar pelo painel. Cargo de “Em serviço”, ranking de horas, meta de horas e ponto que fecha sozinho.">
        <Toggle checked={p.enabled} onChange={(v) => s.set('ponto.enabled', v)} label="Ativar bate-ponto" />
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title={`Em serviço agora (${duty.length})`} action={<Button size="sm" variant="ghost" icon={RefreshCw} onClick={live.reload}>Atualizar</Button>}>
          {!duty.length && <p className="text-sm text-muted">Ninguém com o ponto aberto.</p>}
          {duty.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
              <span className={cx('size-2 rounded-full', r.onDuty.paused ? 'bg-warn' : 'bg-ok')} />
              <MemberAvatar member={r} />
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{r.name}</span>
              <span className="text-xs text-muted">{r.onDuty.paused ? 'pausado' : `desde ${dmh(r.onDuty.start).split(' ').pop()}`}</span>
            </div>
          ))}
        </Section>
        <Section title="Mais horas no período">
          {!top.length && <p className="text-sm text-muted">Ninguém bateu ponto ainda neste período.</p>}
          {top.map((r, i) => (
            <div key={r.id} className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
              <span className="w-6 font-mono text-xs text-muted">{i + 1}º</span>
              <MemberAvatar member={r} />
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{r.name}</span>
              <span className="font-mono text-xs">{fmtH(r.ponto)}</span>
              {p.goalHours > 0 && <Badge tone={r.ponto >= p.goalHours * 3600 ? 'ok' : 'muted'}>{Math.min(100, Math.round((r.ponto / (p.goalHours * 3600)) * 100))}%</Badge>}
            </div>
          ))}
        </Section>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Regras">
          <Field label="Quem bate ponto" hint="Vazio = membros da facção">
            <RolePicker value={p.roles} onChange={(v) => s.set('ponto.roles', v)} />
          </Field>
          <Field label="Cargo “Em serviço”" hint="Dado ao abrir e tirado ao pausar/encerrar (opcional)">
            <RoleSinglePicker value={p.onDutyRoleId} onChange={(v) => s.set('ponto.onDutyRoleId', v)} onlyAssignable placeholder="Sem cargo" />
          </Field>
          <Field inline label="Só abre em call" hint="Sair da call pausa sozinho; voltar retoma">
            <Toggle checked={p.requireVoice} onChange={(v) => s.set('ponto.requireVoice', v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fecha sozinho depois de (horas)" hint="0 = nunca. Conta só até o limite.">
              <NumberInput min={0} max={48} value={p.maxHours} onChange={(v) => s.set('ponto.maxHours', Math.min(48, Math.max(0, v)))} />
            </Field>
            <Field label="Meta de horas no período" hint="0 = sem meta. Entra no fechamento.">
              <NumberInput min={0} max={300} value={p.goalHours} onChange={(v) => s.set('ponto.goalHours', Math.min(300, Math.max(0, v)))} />
            </Field>
          </div>
          <Field label="Log do ponto" hint="Vazio = log da FiveM">
            <ChannelPicker value={p.logChannelId} onChange={(v) => s.set('ponto.logChannelId', v)} />
          </Field>
        </Section>
        <Section title="Painel do ponto" description="Mensagem fixa com quem está em serviço e os botões. O visual fica logo abaixo.">
          <Field label="Canal do painel">
            <ChannelPicker value={p.panelChannelId} onChange={(v) => s.set('ponto.panelChannelId', v)} />
          </Field>
          <PublishPanel kind="ponto" channelId={p.panelChannelId} dirty={s.dirty} panels={live.data?.panels} onPublished={(x) => live.setData((y) => ({ ...y, panels: x }))} cmd="/rp painel qual:Bate-ponto" />
        </Section>
      </div>
      <LookSection
        s={s}
        tabs={[
          {
            id: 'ponto',
            label: 'Painel do ponto',
            cards: [{ k: 'ponto', fields: ['emoji', 'title', 'text', 'color', 'image'] }],
            layout: { k: 'ponto', buttons: 4, note: 'Abra ao entrar em serviço e encerre ao sair.' },
            buttons: ['pontoStart', 'pontoPause', 'pontoEnd', 'pontoMe'],
            emojis: ['onDuty', 'paused'],
            note: 'Troféu e medalhas do ranking de horas são os mesmos do farm (Facção e metas → Visual).',
            preview: <PontoPreview s={s} duty={duty} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

// ── Alistamento e advertências ──
const fill = (tpl, vars) => String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

function RecruitPreview({ s }) {
  const L = useLook(s);
  const c = L.card('recruit', { text: 'recruit.panelText' });
  return <DiscordCard emoji={c.emoji} title={L.title('recruit')} accent={L.color('recruit')} text={c.text} image={c.image} buttons={[L.btn('recruit')]} layout={c.layout} />;
}

function RecruitReqPreview({ s }) {
  const L = useLook(s);
  return (
    <DiscordCard emoji={L.card('recruitReq').emoji} title={L.title('recruitReq')} accent={L.color('recruitReq')} buttons={[L.btn('approve'), L.btn('refuse')]}>
      <p>
        <b className="text-white">Membro:</b> @joao
      </p>
      <p>
        <b className="text-white">Nome:</b> João Silva • <b className="text-white">ID:</b> 1234
      </p>
      {s.draft.recruit.askRecruiter && (
        <p>
          <b className="text-white">Recrutado por:</b> @Kai
        </p>
      )}
    </DiscordCard>
  );
}

function FichaPreview({ s }) {
  const L = useLook(s);
  const farm = L.card('farm').emoji;
  const ponto = L.card('ponto').emoji;
  return (
    <DiscordCard emoji={L.card('ficha').emoji} title={`${L.title('ficha')} Kai`} accent={L.color('ficha')} buttons={[L.btn('advGive'), L.btn('advRemove')]}>
      <p>
        <b className="text-white">Nome:</b> Kai Souza • <b className="text-white">ID:</b> 1037
      </p>
      <p className="pt-1 font-bold text-white">Neste período</p>
      <p className="flex items-center gap-1.5">
        <G v={farm} /> <b className="text-white">Farm:</b> 730 • meta batida <G v={L.emo('goalOk')} size={13} />
      </p>
      <p className="flex items-center gap-1.5">
        <G v={ponto} /> <b className="text-white">Ponto:</b> 14h 00m
      </p>
      <p className="flex items-center gap-1.5">
        <G v={L.emo('actions')} /> <b className="text-white">Ações:</b> 2
      </p>
    </DiscordCard>
  );
}

export function FivemRecruit() {
  const s = useSection('fivem');
  const d = s.draft;
  const r = d.recruit;
  const a = d.adv;
  const live = useFivem();
  const { roles } = useGuild();
  const sample = { nome: 'João Silva', id: '1234', telefone: '555-0101', user: 'joao', server: 'Servidor' };
  const nick = r.nickname?.trim() ? fill(r.nickname, sample).slice(0, 32) : null;
  const fields = ['Nome no jogo', 'Passaporte / ID', ...(r.askPhone ? ['Telefone no jogo'] : []), ...(r.askRecruiter ? ['Quem te recrutou? (escolhe a pessoa)'] : []), ...(r.question?.trim() ? [r.question.trim()] : [])];
  const ladder = a.roles.map((id) => roles.find((x) => x.id === id)?.name ?? 'cargo removido');
  return (
    <div className="space-y-5">
      <PageHeader icon={IdCard} title="Alistamento e advertências" description="Formulário de entrada (nome, passaporte, telefone e recrutador) com aprovação da liderança, apelido e cargos automáticos. Advertências em escada com punição.">
        <Toggle checked={r.enabled} onChange={(v) => s.set('recruit.enabled', v)} label="Ativar alistamento" />
      </PageHeader>
      {live.data?.pending?.recruits > 0 && (
        <div className="rounded-md border border-warn/50 bg-warn/5 px-4 py-3 text-sm">
          <b className="text-warn">{live.data.pending.recruits}</b> alistamento(s) esperando a liderança no canal de pedidos.
        </div>
      )}
      <Section title="Alistamento" description="A pessoa clica em “Fazer alistamento”, preenche a ficha e a liderança aprova ou recusa (com motivo por DM).">
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Canal dos pedidos" hint="Vazio = log da FiveM">
                <ChannelPicker value={r.channelId} onChange={(v) => s.set('recruit.channelId', v)} />
              </Field>
              <Field label="Também aprovam" hint="Além da liderança">
                <RolePicker value={r.approverRoles} onChange={(v) => s.set('recruit.approverRoles', v)} />
              </Field>
            </div>
            <Field inline label="Perguntar o telefone">
              <Toggle checked={r.askPhone} onChange={(v) => s.set('recruit.askPhone', v)} />
            </Field>
            <Field inline label="Perguntar quem recrutou" hint="A pessoa escolhe o membro na lista">
              <Toggle checked={r.askRecruiter} onChange={(v) => s.set('recruit.askRecruiter', v)} />
            </Field>
            <Field label="Pergunta extra (opcional)" hint="Ex.: Por que quer entrar? Já foi de outra facção?">
              <Input value={r.question} onChange={(e) => s.set('recruit.question', e.target.value.slice(0, 100))} placeholder="Deixe vazio para não perguntar" />
            </Field>
            <Field label="Apelido ao aprovar" hint={`{nome} {id} {telefone} — vazio não muda. Fica: ${nick ?? '(não muda)'}`}>
              <Input value={r.nickname} onChange={(e) => s.set('recruit.nickname', e.target.value.slice(0, 60))} placeholder="{nome} | {id}" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cargos que ganha">
                <RolePicker value={r.giveRoles} onChange={(v) => s.set('recruit.giveRoles', v)} onlyAssignable />
              </Field>
              <Field label="Cargos que perde" hint="Ex.: Visitante">
                <RolePicker value={r.removeRoles} onChange={(v) => s.set('recruit.removeRoles', v)} onlyAssignable />
              </Field>
            </div>
            <Field label="DM ao aprovar" hint="{nome} {id} {user} {server} — vazio não manda">
              <Textarea rows={3} value={r.dmMessage} onChange={(e) => s.set('recruit.dmMessage', e.target.value.slice(0, 500))} />
            </Field>
            <Field inline label="Conta para o ranking da staff" hint="Quem recrutou ganha um recrutamento (com o bônus de %)">
              <Toggle checked={r.creditStaff} onChange={(v) => s.set('recruit.creditStaff', v)} />
            </Field>
          </div>
          <div className="space-y-4">
            <div>
              <p className="label mb-2 text-muted">Formulário</p>
              <div className="rounded-md bg-[#313338] p-4">
                <p className="mb-3 text-sm font-bold text-white">Alistamento</p>
                {fields.map((q) => (
                  <div key={q} className="mb-2.5">
                    <p className="text-xs font-semibold text-[#dbdee1]">{q.slice(0, 45)}</p>
                    <div className="mt-1 h-8 rounded bg-[#1e1f22]" />
                  </div>
                ))}
                <span className="inline-block rounded bg-[#5865f2] px-4 py-1.5 text-xs font-semibold text-white">Enviar</span>
              </div>
            </div>
            <Field label="Canal do painel" hint="Texto, cor e botão do painel em Visual, lá embaixo.">
              <ChannelPicker value={r.panelChannelId} onChange={(v) => s.set('recruit.panelChannelId', v)} />
            </Field>
            <PublishPanel kind="recruit" channelId={r.panelChannelId} dirty={s.dirty} panels={live.data?.panels} onPublished={(x) => live.setData((y) => ({ ...y, panels: x }))} cmd="/rp painel qual:Alistamento" />
          </div>
        </div>
      </Section>
      <Section title="Advertências (ADV)" description="Dadas pela liderança (/rp adv ou na ficha) e pelo fechamento para quem não bateu a meta. A pessoa fica só com o cargo do nível atual.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <Field label="Cargos de ADV, na ordem" hint="O primeiro é a 1ª advertência, o segundo a 2ª…">
              <RolePicker value={a.roles} onChange={(v) => s.set('adv.roles', v)} onlyAssignable max={10} />
            </Field>
            {ladder.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {ladder.map((n, i) => (
                  <span key={i} className="rounded-sm border border-line-2 px-2 py-1">
                    {i + 1}ª → <b>{n}</b>
                  </span>
                ))}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Punição ao chegar em" hint="0 = sem punição">
                <NumberInput min={0} max={20} value={a.max} onChange={(v) => s.set('adv.max', Math.min(20, Math.max(0, v)))} />
              </Field>
              <Field label="Cada ADV some depois de (dias)" hint="0 = nunca some">
                <NumberInput min={0} max={365} value={a.expireDays} onChange={(v) => s.set('adv.expireDays', Math.min(365, Math.max(0, v)))} />
              </Field>
            </div>
          </div>
          <div className="space-y-4">
            <Field label={`Ao chegar em ${a.max || '—'} advertências`}>
              <Choice id="onmax" value={a.onMax} onChange={(v) => s.set('adv.onMax', v)} options={[['none', 'Só avisar', 'nada automático'], ['strip', 'Sai da facção', 'tira os cargos'], ['kick', 'Expulsar', 'do servidor']]} />
            </Field>
            <Field label="Canal dos avisos de ADV" hint="Vazio = log da FiveM">
              <ChannelPicker value={a.announceChannelId} onChange={(v) => s.set('adv.announceChannelId', v)} />
            </Field>
            <p className="text-xs text-muted">Depois da punição as advertências zeram. A pessoa recebe DM a cada advertência.</p>
          </div>
        </div>
      </Section>
      <LookSection
        s={s}
        tabs={[
          {
            id: 'recruit',
            label: 'Painel de alistamento',
            cards: [{ k: 'recruit', fields: ['emoji', 'title', 'text', 'color', 'image'], paths: { text: 'recruit.panelText' }, textHint: 'O convite que aparece no painel.' }],
            layout: { k: 'recruit', buttons: 1 },
            buttons: ['recruit'],
            preview: <RecruitPreview s={s} />,
          },
          {
            id: 'recruitReq',
            label: 'Pedido para aprovar',
            cards: [{ k: 'recruitReq', titleHint: 'Aprovado/recusado fica verde/vermelho.' }],
            buttons: ['approve', 'refuse'],
            note: 'Aprovar e Recusar são os mesmos botões da entrega de farm e da ausência.',
            preview: <RecruitReqPreview s={s} />,
          },
          {
            id: 'ficha',
            label: 'Ficha (/rp ficha)',
            cards: [{ k: 'ficha', titleHint: 'O nome da pessoa vem depois.' }],
            buttons: ['advGive', 'advRemove'],
            emojis: ['actions'],
            note: 'Farm e ponto na ficha usam o emoji do card de cada painel.',
            preview: <FichaPreview s={s} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

// ── Ações e encomendas ──
const ORDER = { pending: ['Pendente', 'muted'], making: ['Em produção', 'warn'], ready: ['Pronta', 'brand'], delivered: ['Entregue', 'ok'], cancelled: ['Cancelada', 'bad'] };
/** Emoji do status, igual ao do Discord (pendente = emoji de status; os outros = emoji do botão). */
const orderEmoji = (L, st) => (st === 'pending' ? L.emo('pending') : L.btn({ making: 'ordMaking', ready: 'ordReady', delivered: 'ordDelivered', cancelled: 'ordCancel' }[st] ?? 'ordMaking').emoji);

function ActionPreview({ s }) {
  const L = useLook(s);
  const c = L.card('action');
  return (
    <DiscordCard emoji={c.emoji} title="Assalto ao banco" accent={L.color('action')} rows={[[L.btn('actJoin'), L.btn('actLeave')], [L.btn('actWin'), L.btn('actLoss'), L.btn('actCancel')]]}>
      <p>
        <b className="text-white">Horário:</b> 21h • <b className="text-white">Rádio:</b> 190 • <b className="text-white">Vagas:</b> 3/{s.draft.actions.defaultSlots}
      </p>
      <p className="font-mono text-xs">01 @Ana · 02 @Bia · 03 @Caio</p>
      <Muted>Criada por @Kai há 5 minutos</Muted>
    </DiscordCard>
  );
}

function OrderPreview({ s }) {
  const L = useLook(s);
  const c = L.card('order');
  const items = itemsOf(s.draft);
  return (
    <DiscordCard emoji={c.emoji} title={`${L.title('order')} #004`} accent={L.color('order')} rows={[[{ ...L.btn('ordMaking') }, L.btn('ordReady'), L.btn('ordDelivered'), L.btn('ordCancel')]]}>
      <p className="flex items-center gap-1.5 text-base font-bold text-white">
        <G v={orderEmoji(L, 'pending')} size={16} /> Pendente
      </p>
      <p>
        <b className="text-white">Cliente:</b> Facção Vermelha • <b className="text-white">Valor:</b> R$ 90.000
      </p>
      <p className="flex items-center gap-1.5">
        <G v={items[0]?.emoji} /> <b className="text-white">500</b> {items[0]?.name ?? 'Pólvora'}
      </p>
    </DiscordCard>
  );
}

export function FivemActions() {
  const s = useSection('fivem');
  const d = s.draft;
  const ac = d.actions;
  const o = d.orders;
  const live = useFivem();
  const items = itemsOf(d);
  const orders = live.data?.orders ?? [];
  const sales = live.data?.sales;
  const L = useLook(s);
  return (
    <div className="space-y-5">
      <PageHeader icon={Crosshair} title="Ações e encomendas" description="Lista de escalação ao vivo para ações (vagas, reserva, rádio e resultado) e encomendas com status e baixa automática no baú." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Ações" description="/rp acao titulo:Banco vagas:10 horario:21h radio:190 — as pessoas clicam em Participar; quem criou marca vitória ou derrota.">
          <Field inline label="Ativar ações">
            <Toggle checked={ac.enabled} onChange={(v) => s.set('actions.enabled', v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Canal das ações" hint="Vazio = onde usar o comando">
              <ChannelPicker value={ac.channelId} onChange={(v) => s.set('actions.channelId', v)} />
            </Field>
            <Field label="Cargo avisado" hint="Marcado quando abre uma ação">
              <RoleSinglePicker value={ac.pingRoleId} onChange={(v) => s.set('actions.pingRoleId', v)} placeholder="Ninguém" />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vagas padrão">
              <NumberInput min={1} max={50} value={ac.defaultSlots} onChange={(v) => s.set('actions.defaultSlots', Math.min(50, Math.max(1, v)))} />
            </Field>
            <Field label="Criam ações" hint="Além da liderança">
              <RolePicker value={ac.creatorRoles} onChange={(v) => s.set('actions.creatorRoles', v)} />
            </Field>
          </div>
          <Field inline label="Lista de reserva" hint="Quando enche, entra na reserva e sobe se alguém sair">
            <Toggle checked={ac.reserve} onChange={(v) => s.set('actions.reserve', v)} />
          </Field>
          <p className="text-xs text-muted">Vitória e derrota contam uma ação na ficha de quem participou.</p>
        </Section>
        <Section title="Encomendas" description="/rp encomenda abre um formulário: cliente, itens (um por linha, ex.: 100 pólvora), valor e prazo. Os botões mudam o status.">
          <Field inline label="Ativar encomendas">
            <Toggle checked={o.enabled} onChange={(v) => s.set('orders.enabled', v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Canal das encomendas" hint="Vazio = onde usar o comando">
              <ChannelPicker value={o.channelId} onChange={(v) => s.set('orders.channelId', v)} />
            </Field>
            <Field label="Registram encomendas" hint="Além da liderança">
              <RolePicker value={o.creatorRoles} onChange={(v) => s.set('orders.creatorRoles', v)} />
            </Field>
          </div>
          <Field inline label="Entregue = tira do baú" hint={items.length ? `Os itens escritos com o nome certo (${items.slice(0, 3).map((i) => i.name).join(', ')}…) saem do estoque. Sem estoque, não deixa entregar.` : 'Cadastre os itens em Facção e metas'}>
            <Toggle checked={o.deductStock} onChange={(v) => s.set('orders.deductStock', v)} />
          </Field>
          {sales && (
            <p className="text-sm">
              Neste período: <b>{sales.count}</b> encomenda(s) entregue(s){sales.value ? <> • <b>R$ {num(sales.value)}</b></> : null}
            </p>
          )}
          <div className="space-y-1.5">
            <p className="label text-muted">Últimas encomendas</p>
            {!orders.length && <p className="text-sm text-muted">Nenhuma ainda.</p>}
            {orders.slice(0, 10).map((x) => {
              const [label, tone] = ORDER[x.status] ?? ORDER.pending;
              const icon = <G v={orderEmoji(L, ORDER[x.status] ? x.status : 'pending')} size={12} />;
              return (
                <div key={x.num} className="flex items-center gap-3 rounded-md border border-line px-3 py-2 text-sm">
                  <span className="font-mono text-xs text-muted">#{String(x.num).padStart(3, '0')}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <b>{x.client}</b>
                    <span className="text-muted"> · {[...x.items.map((it) => `${num(it.qty)} ${items.find((i) => i.id === it.itemId)?.name ?? it.itemId}`), ...x.loose].join(', ')}</span>
                  </span>
                  {x.value > 0 && <span className="hidden font-mono text-xs sm:inline">R$ {num(x.value)}</span>}
                  <Badge tone={tone}>
                    {icon} {label}
                  </Badge>
                </div>
              );
            })}
          </div>
        </Section>
      </div>
      <LookSection
        s={s}
        tabs={[
          {
            id: 'action',
            label: 'Ação',
            cards: [{ k: 'action', fields: ['emoji', 'color'], titlePlaceholder: 'O título é o nome da ação (do comando).', colorHint: 'Ao encerrar fica verde (vitória), vermelho (derrota) ou laranja (cancelada).' }],
            buttons: ['actJoin', 'actLeave', 'actWin', 'actLoss', 'actCancel'],
            emojis: ['actions'],
            note: 'O resultado da ação aparece com o emoji do botão (Vitória, Derrota, Cancelar).',
            preview: <ActionPreview s={s} />,
          },
          {
            id: 'order',
            label: 'Encomenda',
            cards: [{ k: 'order', titleHint: 'O número da encomenda vem depois.', colorHint: 'Entregue fica verde e cancelada vermelho.' }],
            buttons: ['ordMaking', 'ordReady', 'ordDelivered', 'ordCancel'],
            emojis: ['pending'],
            note: 'Cada status usa o emoji do botão dele (Em produção, Pronta, Entregue, Cancelar).',
            preview: <OrderPreview s={s} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

// ── Status da cidade ──
function CityStatus({ st }) {
  if (!st) return <p className="text-sm text-muted">Ainda não consultei a cidade.</p>;
  return (
    <div className={cx('rounded-md border p-4', st.online ? 'border-ok/50 bg-ok/5' : 'border-bad/50 bg-bad/5')}>
      <div className="flex items-center gap-2">
        {st.online ? <Wifi className="size-5 text-ok" /> : <WifiOff className="size-5 text-bad" />}
        <p className="font-bold">{st.online ? 'Online' : 'Offline'}</p>
        {st.online && (
          <span className="ml-auto font-mono text-sm">
            <b>{num(st.players)}</b>
            {st.max ? `/${num(st.max)}` : ''} jogadores
          </span>
        )}
      </div>
      {st.name && <p className="mt-1 truncate text-sm text-soft">{st.name}</p>}
      {st.error && <p className="mt-1 text-xs text-muted">{st.error}</p>}
      {st.online && st.max > 0 && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full bg-ok" style={{ width: `${Math.min(100, (st.players / st.max) * 100)}%` }} />
        </div>
      )}
      {st.list?.length > 0 && <p className="mt-3 line-clamp-3 text-xs text-muted">{st.list.slice(0, 30).join(' · ')}</p>}
      {st.at && <p className="mt-2 text-[11px] text-muted">Consultado há {ago(st.at)}</p>}
    </div>
  );
}

function CityPreview({ s, st }) {
  const L = useLook(s);
  const c = L.card('city', { title: 'city.title', image: 'city.image' });
  const on = st ? st.online : true;
  const players = st?.players ?? 87;
  const max = st?.max ?? 128;
  return (
    <DiscordCard
      emoji={c.emoji}
      title={c.title?.trim() || st?.name || 'Cidade'}
      accent={L.color('city', on ? '#22c55e' : '#ef4444')}
      text={c.text}
      image={c.image}
      buttons={[L.btn('cityConnect'), L.btn('cityRefresh')]}
      layout={L.card('city').layout}
      layoutDefaults={{ imagePos: 'end', buttonPos: 'bottom' }}
      note={`Atualizado agora • a cada ${Math.max(1, s.draft.city.intervalMinutes)} min`}
    >
      <p className="flex items-center gap-1.5">
        <G v={L.emo(on ? 'online' : 'offline')} /> <b className="text-white">{on ? 'Online' : 'Offline'}</b>
        {on && (
          <>
            — <b className="text-white">{num(players)}</b>
            {max ? `/${num(max)}` : ''} jogadores
          </>
        )}
      </p>
    </DiscordCard>
  );
}

export function FivemCity() {
  const s = useSection('fivem');
  const d = s.draft;
  const c = d.city;
  const live = useFivem();
  const { guild } = useGuild();
  const toast = useToast();
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/fivem/city/test`, { method: 'POST', body: { address: c.address } });
      setTest(r.status);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <PageHeader icon={Server} title="Status da cidade" description="Painel que se atualiza sozinho com online/offline, jogadores e botão Conectar. Avisa no canal quando a cidade cai ou volta.">
        <Toggle checked={c.enabled} onChange={(v) => s.set('city.enabled', v)} label="Ativar status da cidade" />
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Servidor FiveM">
          <Field label="Endereço" hint="O código do cfx.re (ex.: cfx.re/join/abc123 ou só abc123) ou IP:porta">
            <div className="flex gap-2">
              <Input value={c.address} onChange={(e) => s.set('city.address', e.target.value.trim().slice(0, 120))} placeholder="cfx.re/join/abc123" />
              <Button variant="secondary" icon={RefreshCw} loading={busy} disabled={!c.address} onClick={run}>
                Testar
              </Button>
            </div>
          </Field>
          {test && <CityStatus st={test} />}
          <Field label="Link do botão Conectar" hint="Vazio = usa o link do cfx.re. Com IP:porta, o painel mostra o comando do F8.">
            <Input value={c.connectUrl} onChange={(e) => s.set('city.connectUrl', e.target.value.trim().slice(0, 200))} placeholder="https://cfx.re/join/abc123" />
          </Field>
          <Field label="Atualizar a cada (min)">
            <NumberInput min={1} max={60} value={c.intervalMinutes} onChange={(v) => s.set('city.intervalMinutes', Math.min(60, Math.max(1, v)))} />
          </Field>
          <Field inline label="Mostrar quem está jogando" hint="Lista os nomes no painel">
            <Toggle checked={c.showPlayers} onChange={(v) => s.set('city.showPlayers', v)} />
          </Field>
        </Section>
        <Section title="Painel e avisos">
          <p className="label text-muted">Agora</p>
          <CityStatus st={live.data?.city} />
          <Field label="Canal do painel">
            <ChannelPicker value={c.channelId} onChange={(v) => s.set('city.channelId', v)} />
          </Field>
          <PublishPanel kind="city" channelId={c.channelId} dirty={s.dirty || !c.address} panels={live.data?.panels} onPublished={(x) => live.setData((y) => ({ ...y, panels: x }))} cmd="/rp painel qual:Status da cidade" />
          <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
            <Field label="Avisar quando cai/volta" hint="Vazio = não avisa">
              <ChannelPicker value={c.notifyChannelId} onChange={(v) => s.set('city.notifyChannelId', v)} />
            </Field>
            <Field label="Cargo marcado no aviso">
              <RoleSinglePicker value={c.pingRoleId} onChange={(v) => s.set('city.pingRoleId', v)} placeholder="Ninguém" />
            </Field>
          </div>
          <p className="text-xs text-muted">A cidade só é dada como caída depois de 2 consultas seguidas sem resposta, para não avisar à toa.</p>
        </Section>
      </div>
      <LookSection
        s={s}
        tabs={[
          {
            id: 'city',
            label: 'Painel da cidade',
            cards: [{ k: 'city', fields: ['emoji', 'title', 'text', 'color', 'image'], paths: { title: 'city.title', image: 'city.image' }, titlePlaceholder: 'Vazio = nome do servidor', colorHint: 'Padrão: verde quando online e vermelho quando cai.' }],
            layout: { k: 'city', buttons: 2, note: 'Atualizado agora • a cada 3 min' },
            buttons: ['cityConnect', 'cityRefresh'],
            emojis: ['online', 'offline'],
            note: 'Os emojis de online e offline também vão no aviso de quando a cidade cai ou volta.',
            preview: <CityPreview s={s} st={test ?? live.data?.city} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
