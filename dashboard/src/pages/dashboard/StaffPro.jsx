import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, Plus, Trash2, Target, Palmtree } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { ChannelPicker, MemberAvatar, RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, Field, NumberInput, Section, Textarea, Toggle, cx, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';

const roleDot = (r) => <span className="size-2.5 shrink-0 rounded-full" style={{ background: r?.color && r.color !== '#000000' ? r.color : '#99aab5' }} />;

// ── recrutamento ──
export function RecruitSection({ s }) {
  const { roles } = useGuild();
  const r = s.draft.recruit;
  const choosable = r.choosableRoles.map((id) => roles.find((x) => x.id === id)).filter(Boolean);
  return (
    <Section title="Recrutamento" description="Na hora do /recrutar o staff escolhe quais cargos a pessoa recebe (além dos fixos). Cada pessoa pode contar um recrutamento só.">
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-4">
          <Field label="Cargos que o staff escolhe" hint="Aparecem num menu no /recrutar. Vazio = recruta direto, só com os fixos.">
            <RolePicker value={r.choosableRoles} onChange={(v) => s.set('recruit.choosableRoles', v)} onlyAssignable placeholder="Nenhum (recruta direto)" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Até quantos pode escolher">
              <NumberInput min={1} max={25} value={r.maxChoices} onChange={(v) => s.set('recruit.maxChoices', v)} />
            </Field>
            <Field label="Tirar este cargo ao recrutar" hint="Ex.: Visitante">
              <RoleSinglePicker value={r.removeRoleId} onChange={(v) => s.set('recruit.removeRoleId', v)} onlyAssignable placeholder="Nenhum" />
            </Field>
          </div>
          <Field label="Cargos dados sempre" hint="Todo recrutado recebe">
            <RolePicker value={r.roles} onChange={(v) => s.set('recruit.roles', v)} onlyAssignable placeholder="Nenhum" />
          </Field>
          <Field inline label="Um recrutamento por pessoa" hint="Se alguém já recrutou a pessoa, não conta de novo (anti-farm)">
            <Toggle checked={r.uniqueTarget} onChange={(v) => s.set('recruit.uniqueTarget', v)} />
          </Field>
          <Field label="DM de boas-vindas para o recrutado" hint="Vazio = não manda. Use {user}, {username}, {server} e {staff}.">
            <Textarea rows={3} value={r.dmMessage} onChange={(e) => s.set('recruit.dmMessage', e.target.value.slice(0, 1000))} placeholder={'Bem-vindo(a) ao {server}, {user}! Quem te trouxe foi {staff}.'} />
          </Field>
          <Field label="Canal de log">
            <ChannelPicker value={r.logChannelId} onChange={(v) => s.set('recruit.logChannelId', v)} placeholder="Log de Staff" />
          </Field>
        </div>
        <div>
          <p className="label mb-2 text-muted">Como o staff escolhe (só ele vê)</p>
          <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
            <div className="rounded-md border-l-4 border-[#d4ff3f] bg-[#2b2d31] p-3.5">
              <p className="flex items-center gap-1.5 font-bold text-white">
                <img src="/emojis/bc_recruit.png" alt="" className="size-5" /> Recrutar Marcos
              </p>
              <p className="mt-1 text-sm">Escolha quais cargos @Marcos vai receber{r.maxChoices > 1 ? ` (até ${r.maxChoices})` : ''}.</p>
              {choosable.length ? (
                <div className="mt-3 rounded border border-[#1e1f22] bg-[#1e1f22] text-sm">
                  <p className="px-3 py-2 text-[#949ba4]">Cargos do recrutamento…</p>
                  {choosable.slice(0, 5).map((x) => (
                    <p key={x.id} className="flex items-center gap-2 border-t border-[#2b2d31] px-3 py-1.5 text-white">
                      {roleDot(x)} {x.name}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#949ba4]">Escolha “Cargos que o staff escolhe” para aparecer o menu.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="flex items-center gap-1.5 rounded bg-[#4e5058] px-3 py-1.5 text-xs font-semibold text-white">
                  <img src="/emojis/bc_recruit.png" alt="" className="size-4" /> Recrutar sem cargos extras
                </span>
                <span className="flex items-center gap-1.5 rounded bg-[#4e5058] px-3 py-1.5 text-xs font-semibold text-white">
                  <img src="/emojis/bc_cancel.png" alt="" className="size-4" /> Cancelar
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ── bônus em % (200% = conta em dobro) ──
const BOOSTS = [
  ['call', 'Mov. Call', 'bc_voice', (p) => `1h em call vira ${fmtHours(p)}`],
  ['chat', 'Mov. Chat', 'bc_chat', (p) => `10 mensagens viram ${fmtCount(10, p)}`],
  ['recruit', 'Recrutamento', 'bc_recruit', (p) => `10 recrutamentos viram ${fmtCount(10, p)}`],
  ['migrate', 'Migração', 'bc_migrate', (p) => `10 migrações viram ${fmtCount(10, p)}`],
];
const QUICK = [100, 150, 200, 300];
function fmtHours(p) {
  const min = Math.round((60 * p) / 100);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m}min`;
}
const fmtCount = (n, p) => String(Math.floor((n * p) / 100 + 1e-9));

function PctInput({ value, onChange }) {
  return (
    <div className="relative">
      <NumberInput min={0} max={1000} value={value} onChange={onChange} className="!pr-8" />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-sm text-muted">%</span>
    </div>
  );
}

export function BoostSection({ s }) {
  const { roles } = useGuild();
  const b = s.draft.movement.boost;
  const [adding, setAdding] = useState(null);
  const setRole = (i, key, v) => s.set('movement.boost.roles', b.roles.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <Section
      title="Bônus da movimentação (%)"
      description="100% é o normal. Com 200%, 1h em call conta como 2h e 1 mensagem conta como 2. O bônus vale para o /perfil, o /mov, o ranking e os pontos a partir de agora; o que já foi contado não muda."
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {BOOSTS.map(([k, name, icon, example]) => {
          const v = b[k];
          return (
            <div key={k} className={cx('space-y-3 rounded-md border bg-bg/60 p-3', v !== 100 ? 'border-brand/60' : 'border-line')}>
              <p className="flex items-center gap-2 text-sm font-bold">
                <img src={`/emojis/${icon}.png`} alt="" className="size-5" /> {name}
                {v !== 100 && <Badge tone="solid">{v > 100 ? `+${v - 100}%` : `${v - 100}%`}</Badge>}
              </p>
              <PctInput value={v} onChange={(x) => s.set(`movement.boost.${k}`, x)} />
              <div className="flex gap-1">
                {QUICK.map((q) => (
                  <button key={q} type="button" onClick={() => s.set(`movement.boost.${k}`, q)} className={cx('flex-1 rounded-sm border py-1 font-mono text-[11px] font-bold transition-colors', v === q ? 'border-brand bg-brand text-ink' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}>
                    {q}%
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted">{v === 0 ? 'Não conta nada.' : example(v)}</p>
            </div>
          );
        })}
      </div>

      <div className="space-y-2">
        <p className="label text-muted">Bônus por cargo</p>
        <p className="text-xs text-muted">Quem tem o cargo usa o maior valor entre o geral e o do cargo. Ex.: cargo Booster com Call 150%.</p>
        <AnimatePresence initial={false}>
          {b.roles.map((r, i) => {
            const role = roles.find((x) => x.id === r.roleId);
            return (
              <motion.div key={r.roleId ?? i} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 10 }} transition={spring} className="grid items-end gap-3 rounded-md border border-line bg-bg/60 p-3 sm:grid-cols-[minmax(0,1.2fr)_repeat(4,minmax(0,1fr))_auto]">
                <p className="flex h-11 min-w-0 items-center gap-2 text-sm font-bold">
                  {roleDot(role)}
                  <span className="truncate">{role?.name ?? 'Cargo apagado'}</span>
                </p>
                {BOOSTS.map(([k, name]) => (
                  <Field key={k} label={name}>
                    <PctInput value={r[k]} onChange={(x) => setRole(i, k, x)} />
                  </Field>
                ))}
                <button type="button" onClick={() => s.set('movement.boost.roles', b.roles.filter((_, j) => j !== i))} className="grid size-11 place-items-center rounded-md text-muted hover:text-bad" aria-label="Tirar">
                  <Trash2 className="size-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
        <div className="flex max-w-md items-center gap-2">
          <div className="flex-1">
            <RoleSinglePicker value={adding} onChange={setAdding} placeholder="Adicionar cargo com bônus…" />
          </div>
          <button
            type="button"
            disabled={!adding || b.roles.some((r) => r.roleId === adding)}
            onClick={() => (s.set('movement.boost.roles', [...b.roles, { roleId: adding, call: 150, chat: 150, recruit: 100, migrate: 100 }]), setAdding(null))}
            className="grid size-11 place-items-center rounded-md bg-brand text-ink disabled:opacity-30"
            aria-label="Adicionar"
          >
            <Plus className="size-4" />
          </button>
        </div>
      </div>
    </Section>
  );
}

// ── metas ──
const AREAS = [
  ['call', 'Mov. Call', 'bc_voice'],
  ['chat', 'Mov. Chat', 'bc_chat'],
  ['recmig', 'Rec + Mig', 'bc_recruit'],
];
const PERIODS = [
  ['weekly', 'Semanal', 'segunda a domingo'],
  ['biweekly', 'Quinzenal', 'de 2 em 2 semanas'],
  ['monthly', 'Mensal', 'do dia 1 ao fim do mês'],
];
const fmtDate = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

function TeamTable() {
  const { guild } = useGuild();
  const [data, setData] = useState(null);
  useEffect(() => {
    api(`/guilds/${guild.id}/staff/goals`).then(setData).catch(() => setData({ rows: [] }));
  }, [guild.id]);
  if (!data) return null;
  return (
    <div className="space-y-2">
      <p className="label text-muted">
        Equipe agora{data.period ? ` · ${fmtDate(data.period.start)} a ${fmtDate(data.period.end - 1)}` : ''} (salve para recalcular)
      </p>
      {!data.rows.length && <p className="text-sm text-muted">Ninguém com cargo de staff ainda.</p>}
      {data.rows.slice(0, 15).map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
          <MemberAvatar member={r} />
          <span className="w-28 truncate text-sm font-bold">{r.name}</span>
          <div className="hidden flex-1 gap-3 md:flex">
            {AREAS.map(([k, name]) =>
              r.areas[k] ? (
                <span key={k} className="flex-1">
                  <span className="flex justify-between text-[10px] text-muted">
                    <span>{name}</span>
                    <span>{r.areas[k].pct}%</span>
                  </span>
                  <span className="mt-0.5 block h-1.5 overflow-hidden rounded-sm bg-surface-3">
                    <span className="block h-full bg-brand" style={{ width: `${Math.min(100, r.areas[k].pct)}%` }} />
                  </span>
                </span>
              ) : null,
            )}
          </div>
          {r.absent ? (
            <Badge tone="muted">ausente</Badge>
          ) : r.exempt ? (
            <Badge tone="muted">isento</Badge>
          ) : (
            <span className={cx('w-14 text-right font-mono text-sm font-bold', r.pass ? 'text-ok' : 'text-warn')}>{r.overall}%</span>
          )}
        </div>
      ))}
    </div>
  );
}

export function GoalsSection({ s }) {
  const g = s.draft.goals;
  const w = g.weights;
  const total = (w.call || 0) + (w.chat || 0) + (w.recmig || 0);
  return (
    <Section
      title="Metas do período (opcional)"
      description="Desligado por padrão. Se quiser cobrar uma meta da equipe: defina quanto cada um precisa fazer na semana, quinzena ou mês, e no fim do período o bot manda o relatório de quem bateu."
      action={<Toggle checked={g.enabled} onChange={(v) => s.set('goals.enabled', v)} label="Ativar metas" />}
    >
      <Field label="Período">
        <div className="grid gap-2 sm:grid-cols-3">
          {PERIODS.map(([value, title, hint]) => (
            <button key={value} type="button" onClick={() => s.set('goals.period', value)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', g.period === value ? 'border-brand' : 'border-line-2 hover:border-paper')}>
              {g.period === value && <motion.span layoutId="goal-period" transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
              <span className="relative block text-sm font-bold">{title}</span>
              <span className="relative block text-xs text-muted">{hint}</span>
            </button>
          ))}
        </div>
      </Field>
      <div className="grid gap-3 lg:grid-cols-3">
        {AREAS.map(([k, name, icon]) => (
          <div key={k} className="space-y-3 rounded-md border border-line bg-bg/60 p-3">
            <p className="flex items-center gap-2 text-sm font-bold">
              <img src={`/emojis/${icon}.png`} alt="" className="size-5" /> {name}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {k === 'call' && (
                <Field label="Meta · horas">
                  <NumberInput min={0} max={500} value={g.callHours} onChange={(v) => s.set('goals.callHours', v)} />
                </Field>
              )}
              {k === 'chat' && (
                <Field label="Meta · msgs">
                  <NumberInput min={0} max={100000} value={g.messages} onChange={(v) => s.set('goals.messages', v)} />
                </Field>
              )}
              {k === 'recmig' && (
                <Field label="Meta · pessoas">
                  <NumberInput min={0} max={1000} value={g.recmig} onChange={(v) => s.set('goals.recmig', v)} />
                </Field>
              )}
              <Field label="Peso %">
                <NumberInput min={0} max={100} value={w[k]} onChange={(v) => s.set(`goals.weights.${k}`, v)} />
              </Field>
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="flex h-3 overflow-hidden rounded-sm border border-line-2">
          {AREAS.map(([k], i) => (
            <motion.span key={k} layout transition={spring} className={['bg-[#ff7ab6]', 'bg-brand', 'bg-[#ffc53d]'][i]} style={{ width: total ? `${((w[k] || 0) / total) * 100}%` : '0%' }} />
          ))}
        </div>
        <p className={cx('mt-1.5 text-xs', total === 100 ? 'text-muted' : 'text-warn')}>
          Pesos somam {total}%{total !== 100 ? ' — tudo bem: o bot usa a proporção, mas 100% fica mais fácil de entender.' : '.'} Meta em 0 tira a área da nota.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Nota para bater a meta (%)">
          <NumberInput min={1} max={100} value={g.passPercent} onChange={(v) => s.set('goals.passPercent', v)} />
        </Field>
        <Field label="Canal do relatório" hint="Vazio = log de Staff">
          <ChannelPicker value={g.reportChannelId} onChange={(v) => s.set('goals.reportChannelId', v)} placeholder="Log de Staff" />
        </Field>
        <Field label="Cargos fora das metas" hint="Ex.: Dono, Diretoria">
          <RolePicker value={g.exemptRoles} onChange={(v) => s.set('goals.exemptRoles', v)} placeholder="Nenhum" />
        </Field>
      </div>
      {g.enabled && <TeamTable />}
      <p className="flex items-center gap-2 text-xs text-muted">
        <Target className="size-3.5 text-brand" /> No Discord: <code className="text-paper">/mov metas</code> mostra as barras de cada um; o ranking ganha o botão “Metas %”.
      </p>
    </Section>
  );
}

// ── hierarquia ──
export function HierarchySection({ s }) {
  const { roles } = useGuild();
  const h = s.draft.hierarchy;
  const [adding, setAdding] = useState(null);
  const move = (i, dir) => {
    const next = [...h];
    const [x] = next.splice(i, 1);
    next.splice(i + dir, 0, x);
    s.set('hierarchy', next);
  };
  return (
    <Section title="Hierarquia da staff" description="Do cargo mais baixo para o mais alto. /mov upar sobe um degrau e /mov rebaixar desce (o cargo antigo sai sozinho).">
      <div className="space-y-1.5">
        <AnimatePresence initial={false}>
          {[...h].reverse().map((id) => {
            const i = h.indexOf(id);
            const r = roles.find((x) => x.id === id);
            return (
              <motion.div key={id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={spring} className="flex items-center gap-3 rounded-md border border-line bg-bg/60 px-3 py-2">
                <span className="w-6 font-mono text-xs font-bold text-brand">{String(i + 1).padStart(2, '0')}</span>
                {roleDot(r)}
                <span className="flex-1 truncate text-sm font-bold">{r?.name ?? 'Cargo apagado'}</span>
                {i === h.length - 1 && <Badge tone="solid">topo</Badge>}
                {i === 0 && h.length > 1 && <Badge tone="muted">entrada</Badge>}
                <button type="button" disabled={i === h.length - 1} onClick={() => move(i, 1)} className="rounded-sm p-1 text-muted hover:text-paper disabled:opacity-30" aria-label="Subir">
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded-sm p-1 text-muted hover:text-paper disabled:opacity-30" aria-label="Descer">
                  <ArrowDown className="size-4" />
                </button>
                <button type="button" onClick={() => s.set('hierarchy', h.filter((x) => x !== id))} className="rounded-sm p-1 text-muted hover:text-bad" aria-label="Tirar">
                  <Trash2 className="size-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {!h.length && <p className="text-sm text-muted">Nenhum cargo ainda. Adicione do mais baixo (ex.: Ajudante) para o mais alto (ex.: Gerente).</p>}
      </div>
      <div className="flex max-w-md items-center gap-2">
        <div className="flex-1">
          <RoleSinglePicker value={adding} onChange={setAdding} onlyAssignable placeholder="Adicionar cargo no topo…" />
        </div>
        <button
          type="button"
          disabled={!adding || h.includes(adding)}
          onClick={() => (s.set('hierarchy', [...h, adding]), setAdding(null))}
          className="grid size-11 place-items-center rounded-md bg-brand text-ink disabled:opacity-30"
          aria-label="Adicionar"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </Section>
  );
}

// ── ausência ──
export function AbsenceSection({ s }) {
  const a = s.draft.absence;
  return (
    <Section title="Ausência" description="O staff pede com /mov ausencia; a administração aprova ou recusa por botão. Quem está ausente fica fora das metas." action={<Toggle checked={a.enabled} onChange={(v) => s.set('absence.enabled', v)} label="Ativar ausências" />}>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Canal dos pedidos" hint="Vazio = log de Staff">
          <ChannelPicker value={a.channelId} onChange={(v) => s.set('absence.channelId', v)} placeholder="Log de Staff" />
        </Field>
        <Field label="Cargo de ausente" hint="Dado enquanto durar (opcional)">
          <RoleSinglePicker value={a.roleId} onChange={(v) => s.set('absence.roleId', v)} onlyAssignable placeholder="Nenhum" />
        </Field>
        <Field label="Máximo de dias">
          <NumberInput min={1} max={365} value={a.maxDays} onChange={(v) => s.set('absence.maxDays', v)} />
        </Field>
      </div>
      <p className="flex items-center gap-2 text-xs text-muted">
        <Palmtree className="size-3.5 text-brand" /> Acabou o prazo, o bot tira o cargo e avisa por DM. Dá para voltar antes pelo botão “Voltar agora”.
      </p>
    </Section>
  );
}
