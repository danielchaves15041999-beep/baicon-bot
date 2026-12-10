import { Fragment, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, NumberInput, Section, cx } from '../../components/ui.jsx';

// Mesmos comandos de bot/src/lib/moderation.js (MOD_COMMANDS), em grupos.
export const MOD_GROUPS = [
  ['Punições', [
    ['ban', 'Banir', 'bc_ban'],
    ['unban', 'Desbanir', 'bc_unban'],
    ['kick', 'Expulsar', 'bc_kick'],
    ['castigar', 'Castigar', 'bc_timeout'],
    ['removecastigo', 'Tirar castigo', 'bc_untimeout'],
    ['mute', 'Mutar', 'bc_mute'],
    ['unmute', 'Desmutar', 'bc_unmute'],
    ['quarentena', 'Quarentena', 'bc_quarantine'],
    ['removequarentena', 'Tirar quarentena', 'bc_quarantine'],
  ]],
  ['Call', [
    ['mutecall', 'Mutar na call', 'bc_mutecall'],
    ['unmutecall', 'Desmutar na call', 'bc_unmute'],
  ]],
  ['Avisos', [
    ['warn', 'Alertar', 'bc_warn'],
    ['advertence', 'Advertir', 'bc_advertence'],
    ['removeadvertence', 'Tirar advertência', 'bc_ok'],
    ['advertencias', 'Ver histórico', 'bc_info'],
  ]],
  ['Canais', [
    ['clear', 'Apagar mensagens', 'bc_clear'],
    ['lock', 'Trancar canal', 'bc_lock'],
    ['unlock', 'Destrancar canal', 'bc_unlock'],
    ['slowmode', 'Modo lento', 'bc_time'],
    ['nuke', 'Nuke (recriar canal)', 'bc_nuke'],
  ]],
  ['Cargos', [
    ['addrole', 'Dar cargo', 'bc_roles'],
    ['removerole', 'Tirar cargo', 'bc_roles'],
    ['grole', 'Gerenciar cargos', 'bc_roles'],
  ]],
  ['Proteção', [
    ['lockdown', 'Lockdown do servidor', 'bc_lockdown'],
    ['limparraid', 'Limpar raid', 'bc_raid'],
    ['scan', 'Scan de contas', 'bc_scan'],
    ['unbanall', 'Desbanir todos', 'bc_unban'],
  ]],
];
const ALL = MOD_GROUPS.flatMap(([, cmds]) => cmds.map(([k]) => k));
const LABEL = Object.fromEntries(MOD_GROUPS.flatMap(([, cmds]) => cmds.map(([k, l]) => [k, l])));

const LIMITS = [
  ['banPerDay', 'Bans por dia', 'ban', 100],
  ['kickPerDay', 'Expulsões por dia', 'kick', 100],
  ['maxTimeoutMinutes', 'Castigo máximo (min)', 'castigar', 40320],
  ['maxMuteMinutes', 'Mute máximo (min)', 'mute', 40320],
  ['maxClear', 'Apagar no máximo', 'clear', 1000],
];
const NO_LIMITS = { banPerDay: 0, kickPerDay: 0, maxTimeoutMinutes: 0, maxMuteMinutes: 0, maxClear: 0 };
const HELPER = ['warn', 'advertence', 'advertencias', 'castigar', 'removecastigo', 'mute', 'unmute', 'mutecall', 'unmutecall', 'clear'];
const MOD = [...HELPER, 'removeadvertence', 'kick', 'ban', 'unban', 'quarentena', 'removequarentena', 'lock', 'unlock', 'slowmode'];
const PRESETS = [
  { id: 'ajudante', label: 'Ajudante', commands: HELPER, limits: { ...NO_LIMITS, maxTimeoutMinutes: 60, maxMuteMinutes: 60, maxClear: 50 } },
  { id: 'moderador', label: 'Moderador', commands: MOD, limits: { ...NO_LIMITS, banPerDay: 5, kickPerDay: 10, maxTimeoutMinutes: 1440, maxMuteMinutes: 1440, maxClear: 200 } },
  { id: 'tudo', label: 'Tudo, sem limite', commands: ALL, limits: NO_LIMITS },
  { id: 'nada', label: 'Nada', commands: [], limits: NO_LIMITS },
];

const roleDot = (r) => <span className="size-2.5 shrink-0 rounded-full" style={{ background: r?.color && r.color !== '#000000' ? r.color : '#99aab5' }} />;

function Cell({ on, partial, onClick, label }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.85 }}
      onClick={onClick}
      aria-pressed={!!on}
      aria-label={label}
      title={label}
      className={cx(
        'mx-auto grid size-7 place-items-center rounded-sm border-2 transition-colors',
        on ? 'border-brand bg-brand text-ink' : partial ? 'border-brand/60 text-brand' : 'border-line-2 hover:border-paper',
      )}
    >
      {on ? <Check className="size-4" strokeWidth={3} /> : partial ? <Minus className="size-4" strokeWidth={3} /> : null}
    </motion.button>
  );
}

/** Tabela "comando × cargo": o que cada cargo da staff pode usar, com limites contra abuso. */
export function ModPermissionTable({ s }) {
  const { roles } = useGuild();
  const rules = s.draft.roleRules;
  const full = s.draft.modRoles;
  const [adding, setAdding] = useState(null);
  const update = (i, patch) => s.set('roleRules', rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggle = (i, cmd) => {
    const c = rules[i].commands;
    update(i, { commands: c.includes(cmd) ? c.filter((x) => x !== cmd) : [...c, cmd] });
  };
  const setMany = (i, cmds, on) => {
    const c = new Set(rules[i].commands);
    cmds.forEach((k) => (on ? c.add(k) : c.delete(k)));
    update(i, { commands: ALL.filter((k) => c.has(k)) });
  };
  const preset = (i, id) => {
    const p = PRESETS.find((x) => x.id === id);
    if (p) update(i, { commands: [...p.commands], ...p.limits });
  };
  const add = () => {
    s.set('roleRules', [...rules, { roleId: adding, commands: [...PRESETS[0].commands], ...PRESETS[0].limits }]);
    setAdding(null);
  };
  const nameOf = (r) => roles.find((x) => x.id === r.roleId)?.name ?? 'Cargo apagado';
  const stickyCell = 'sticky left-0 z-10 px-3';

  return (
    <Section
      title="Permissões por cargo"
      description="Marque o que cada cargo da staff pode usar: ban, castigo, mute, nuke e o resto. Quem tem um cargo desta tabela só usa o que estiver marcado, mesmo que tenha a permissão no Discord. Os limites seguram abuso."
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full max-w-sm">
          <RoleSinglePicker value={adding} onChange={setAdding} placeholder="Adicionar cargo na tabela…" />
        </div>
        <button type="button" disabled={!adding || rules.some((r) => r.roleId === adding)} onClick={add} className="grid size-11 place-items-center rounded-md bg-brand text-ink disabled:opacity-30" aria-label="Adicionar cargo">
          <Plus className="size-4" />
        </button>
        <p className="text-xs text-muted">Entra com o modelo Ajudante. Troque o modelo no topo da coluna ou marque um por um.</p>
      </div>

      {rules.length ? (
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className={cx(stickyCell, 'bg-surface py-3 text-left align-bottom')}>
                  <span className="label text-muted">Comando</span>
                </th>
                {rules.map((r, i) => {
                  const role = roles.find((x) => x.id === r.roleId);
                  return (
                    <th key={r.roleId ?? i} className="min-w-36 border-l border-line px-2 py-2.5 align-top font-normal">
                      <div className="flex items-center justify-center gap-1.5">
                        {roleDot(role)}
                        <span className="max-w-28 truncate text-sm font-bold">{nameOf(r)}</span>
                        <button type="button" onClick={() => s.set('roleRules', rules.filter((_, j) => j !== i))} className="rounded-sm p-0.5 text-muted hover:text-bad" aria-label={`Tirar ${nameOf(r)} da tabela`}>
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        {r.commands.length}/{ALL.length} comandos
                      </p>
                      {full.includes(r.roleId) && (
                        <Badge tone="warn" className="mt-1">
                          acesso total
                        </Badge>
                      )}
                      <select
                        value=""
                        onChange={(e) => preset(i, e.target.value)}
                        className="mt-1.5 w-full rounded-sm border border-line-2 bg-bg px-1.5 py-1 text-[11px] font-semibold text-soft outline-none focus:border-brand"
                        aria-label={`Modelo para ${nameOf(r)}`}
                      >
                        <option value="">Usar modelo…</option>
                        {PRESETS.map((p) => (
                          <option key={p.id} value={p.id} className="bg-surface-2">
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {MOD_GROUPS.map(([group, cmds]) => (
                <Fragment key={group}>
                  <tr className="border-b border-line bg-bg/70">
                    <td className={cx(stickyCell, 'bg-bg py-1.5')}>
                      <span className="label text-muted">{group}</span>
                    </td>
                    {rules.map((r, i) => {
                      const n = cmds.filter(([k]) => r.commands.includes(k)).length;
                      return (
                        <td key={r.roleId ?? i} className="border-l border-line py-1.5 text-center">
                          <Cell on={n === cmds.length} partial={n > 0 && n < cmds.length} onClick={() => setMany(i, cmds.map(([k]) => k), n !== cmds.length)} label={`${group}: marcar tudo para ${nameOf(r)}`} />
                        </td>
                      );
                    })}
                  </tr>
                  {cmds.map(([k, label, icon]) => (
                    <tr key={k} className="group border-b border-line/50">
                      <td className={cx(stickyCell, 'bg-surface py-1.5 group-hover:bg-surface-2')}>
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <img src={`/emojis/${icon}.png`} alt="" className="size-4" />
                          <span className="font-semibold">{label}</span>
                          <code className="text-[11px] text-muted">/{k}</code>
                        </span>
                      </td>
                      {rules.map((r, i) => (
                        <td key={r.roleId ?? i} className="border-l border-line py-1.5 text-center group-hover:bg-surface-2/60">
                          <Cell on={r.commands.includes(k)} onClick={() => toggle(i, k)} label={`${label} para ${nameOf(r)}`} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr className="border-b border-line bg-bg/70">
                <td className={cx(stickyCell, 'bg-bg py-1.5')}>
                  <span className="label text-muted">Limites · 0 = sem limite</span>
                </td>
                {rules.map((r, i) => (
                  <td key={r.roleId ?? i} className="border-l border-line" />
                ))}
              </tr>
              {LIMITS.map(([key, label, cmd, max]) => (
                <tr key={key} className="border-b border-line/50 last:border-0">
                  <td className={cx(stickyCell, 'bg-surface py-1.5')}>
                    <span className="whitespace-nowrap font-semibold">{label}</span>
                    {key === 'maxClear' && <span className="block text-[11px] text-muted">mensagens por /clear</span>}
                  </td>
                  {rules.map((r, i) => {
                    const off = !r.commands.includes(cmd);
                    return (
                      <td key={r.roleId ?? i} className="border-l border-line px-2 py-1.5">
                        <NumberInput
                          min={0}
                          max={max}
                          value={r[key]}
                          onChange={(v) => update(i, { [key]: v })}
                          disabled={off}
                          title={off ? `Marque “${LABEL[cmd]}” para usar este limite` : undefined}
                          className="!py-1.5 text-center disabled:opacity-30"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-md border border-dashed border-line-2 px-4 py-8 text-center">
          <p className="text-sm font-bold">Nenhum cargo na tabela ainda</p>
          <p className="mx-auto mt-1 max-w-lg text-sm text-muted">
            Sem tabela, quem está em “Acesso total” ou tem a permissão do Discord usa os comandos. Adicione o Ajudante, o Moderador e os outros cargos para escolher um por um.
          </p>
        </div>
      )}
      <p className="text-xs text-muted">
        Quem tem Gerenciar servidor ou um cargo em “Acesso total” pode tudo, sem limites. Bans e expulsões por dia contam as últimas 24h. Castigo e mute com limite precisam de tempo.
      </p>
    </Section>
  );
}
