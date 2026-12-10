import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Command, ChevronDown, Search, Check, X, Clock3, Hash, ShieldBan, ShieldCheck, UserRoundCog } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { RolePicker, RoleSinglePicker, ChannelMultiPicker } from '../../components/pickers.jsx';
import { Badge, Field, NumberInput, PageHeader, Section, Tabs, Toggle, cx, spring } from '../../components/ui.jsx';
import { CATEGORY_META, LEVEL_LABEL } from '../../lib/categories.js';
import { MOD_GROUPS } from './ModRoles.jsx';

// ── regra de acesso (igual ao bot: bot/src/lib/access.js) ──
const listOf = (dict, name) => (Array.isArray(dict?.[name]) ? dict[name] : []);
const isManager = (role) => !!role?.perms?.some((p) => p === 'Administrator' || p === 'ManageGuild');
// verificadores: os cargos escolhidos em Verificação por foto; sem ninguém escolhido, a staff
const verifierRolesOf = (c) => {
  const v = c.staff.verify ?? {};
  const own = v.verifierRoles ?? [];
  return own.length || (v.verifierUsers ?? []).length ? [...own, ...c.staff.adminRoles] : [...c.staff.staffRoles, ...c.staff.adminRoles, ...c.moderation.modRoles];
};

/** O nível padrão do comando inclui este cargo? */
function levelHas(config, role, cmd) {
  const s = config.staff;
  const mod = config.moderation.modRoles;
  const has = (ids) => ids.includes(role.id);
  if (isManager(role)) return true;
  switch (cmd.level) {
    case 'everyone':
      return true;
    case 'staff':
      return has([...s.staffRoles, ...s.adminRoles, ...mod]);
    case 'mod':
      return (cmd.perm && role.perms?.includes(cmd.perm)) || has([...mod, ...s.adminRoles]);
    case 'admin':
      return has(s.adminRoles);
    case 'vip':
      return has(config.vip.managerRoles);
    case 'partnership':
      return has(config.partnership.managerRoles);
    case 'announcer':
      return has(config.announcements.managerRoles);
    case 'verifier':
      return has(verifierRolesOf(config));
    default:
      return false;
  }
}

/** Regra da tabela de Moderação → Permissões por cargo que vale para este cargo e comando (ou null). */
const MOD_SET = new Set(MOD_GROUPS.flatMap(([, cmds]) => cmds.map(([k]) => k)));
function modRuleFor(config, role, cmd) {
  const name = cmd.name === 'bangif' ? 'ban' : cmd.name;
  if (!MOD_SET.has(name) || isManager(role)) return null;
  const m = config.moderation;
  if (m.modRoles.includes(role.id)) return { on: true, full: true }; // acesso total
  if (config.staff.adminRoles.includes(role.id)) return null;
  const rule = (m.roleRules ?? []).find((r) => r.roleId === role.id);
  return rule ? { on: rule.commands.includes(name) } : null;
}

/** Quem tem só este cargo pode usar o comando? */
function canRole(draft, config, role, cmd) {
  if (draft.disabled.includes(cmd.name)) return false;
  if (isManager(role)) return true;
  const only = listOf(draft.roles, cmd.name);
  if (only.includes(role.id) || listOf(draft.allow, cmd.name).includes(role.id)) return true;
  const rule = modRuleFor(config, role, cmd);
  if (rule) return rule.on;
  if (listOf(draft.deny, cmd.name).includes(role.id)) return false;
  if (only.length) return false;
  return levelHas(config, role, cmd);
}

/** Liga/desliga o comando para um cargo mexendo em roles/allow/deny do jeito mais simples. */
function toggleFor(draft, config, role, cmd, on) {
  const name = cmd.name;
  const without = (arr) => arr.filter((x) => x !== role.id);
  const next = { roles: { ...draft.roles }, allow: { ...draft.allow }, deny: { ...draft.deny } };
  const put = (key, arr) => {
    if (arr.length) next[key][name] = arr;
    else delete next[key][name];
  };
  if (on) {
    put('deny', without(listOf(draft.deny, name)));
    const tmp = { ...draft, ...next };
    if (!canRole(tmp, config, role, cmd)) {
      const only = listOf(draft.roles, name);
      if (only.length) put('roles', [...only, role.id]);
      else put('allow', [...listOf(draft.allow, name), role.id]);
    }
  } else {
    put('roles', without(listOf(draft.roles, name)));
    put('allow', without(listOf(draft.allow, name)));
    const tmp = { ...draft, ...next };
    if (canRole(tmp, config, role, cmd)) put('deny', [...listOf(draft.deny, name), role.id]);
  }
  return next;
}

const LEVEL_SOURCES = [
  ['staff', 'Staff', 'staff', (c) => [...c.staff.staffRoles, ...c.staff.adminRoles, ...c.moderation.modRoles]],
  ['mod', 'Moderação', 'moderacao', (c) => [...c.moderation.modRoles, ...c.staff.adminRoles]],
  ['admin', 'Administração', 'staff', (c) => c.staff.adminRoles],
  ['vip', 'Gerente de VIP', 'vip', (c) => c.vip.managerRoles],
  ['partnership', 'Parcerias', 'parcerias', (c) => c.partnership.managerRoles],
  ['announcer', 'Anunciante', 'anuncios', (c) => c.announcements.managerRoles],
  ['verifier', 'Verificador', 'verificacao-foto', verifierRolesOf],
];

function LevelsOverview() {
  const { config, roles } = useGuild();
  const chip = (id) => {
    const r = roles.find((x) => x.id === id);
    return (
      <span key={id} className="inline-flex items-center gap-1.5 rounded-sm bg-surface-3 px-2 py-0.5 text-xs">
        <span className="size-2 rounded-full" style={{ background: r?.color && r.color !== '#000000' ? r.color : '#99aab5' }} />
        {r?.name ?? 'removido'}
      </span>
    );
  };
  return (
    <Section title="Níveis de acesso" description="Cada comando tem um nível padrão. Os cargos de cada nível são escolhidos nas páginas de cada módulo. Quem tem Gerenciar servidor sempre pode tudo.">
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {LEVEL_SOURCES.map(([key, name, to, get]) => {
          const ids = [...new Set(get(config))];
          return (
            <div key={key} className="rounded-md border border-line bg-bg/60 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-bold">{name}</p>
                <Link to={`../${to}`} className="text-xs text-muted underline decoration-line-2 hover:text-paper">
                  editar
                </Link>
              </div>
              <div className="flex flex-wrap gap-1.5">{ids.length ? ids.map(chip) : <span className="text-xs text-muted">Só quem tem Gerenciar servidor{key === 'mod' ? ' ou a permissão do Discord do comando' : ''}</span>}</div>
              {key === 'mod' && (config.moderation.roleRules ?? []).length > 0 && (
                <p className="mt-1.5 text-xs text-muted">
                  + {config.moderation.roleRules.length} {config.moderation.roleRules.length === 1 ? 'cargo' : 'cargos'} na tabela de Moderação (só o que estiver marcado)
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/** Regras de um comando (abre ao clicar). */
function CommandRules({ c, s }) {
  const d = s.draft;
  const only = listOf(d.roles, c.name);
  const [mode, setMode] = useState(only.length ? 'only' : 'level');
  const setDict = (key, arr) => {
    const next = { ...d[key] };
    if (arr?.length) next[key === 'cooldowns' ? c.name : c.name] = arr;
    else delete next[c.name];
    s.set(key, next);
  };
  return (
    <div className="grid gap-4 border-t border-line px-4 py-4 lg:grid-cols-2">
      <div className="space-y-3">
        <Field label="Quem pode usar">
          <div className="grid grid-cols-2 gap-2">
            {[
              ['level', `Nível padrão (${LEVEL_LABEL[c.level] ?? c.level})`, 'mais os cargos liberados abaixo'],
              ['only', 'Só cargos escolhidos', 'substitui o nível padrão'],
            ].map(([value, title, hint]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMode(value);
                  if (value === 'level') setDict('roles', []);
                }}
                className={cx('relative rounded-md border px-3 py-2 text-left transition-colors', mode === value ? 'border-brand' : 'border-line-2 hover:border-paper')}
              >
                {mode === value && <motion.span layoutId={`mode-${c.name}`} transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                <span className="relative block text-xs font-bold">{title}</span>
                <span className="relative block text-[11px] text-muted">{hint}</span>
              </button>
            ))}
          </div>
        </Field>
        {mode === 'only' ? (
          <Field label="Só estes cargos podem usar">
            <RolePicker value={only} onChange={(v) => setDict('roles', v)} placeholder="Escolha os cargos" />
          </Field>
        ) : (
          <Field label="Liberar também para" hint="Além do nível padrão">
            <RolePicker value={listOf(d.allow, c.name)} onChange={(v) => setDict('allow', v)} placeholder="Nenhum cargo extra" />
          </Field>
        )}
        <Field label="Bloquear para" hint="Quem tem um destes não usa (a não ser que tenha um cargo liberado)">
          <RolePicker value={listOf(d.deny, c.name)} onChange={(v) => setDict('deny', v)} placeholder="Ninguém bloqueado" />
        </Field>
      </div>
      <div className="space-y-3">
        <Field label="Só funciona nestes canais" hint="Vazio = segue a regra geral de canais">
          <ChannelMultiPicker kind="any" value={listOf(d.channels, c.name)} onChange={(v) => setDict('channels', v)} placeholder="Regra geral" />
        </Field>
        <Field label="Tempo de espera entre usos (segundos)" hint="0 = sem espera. Cargos livres não esperam.">
          <NumberInput
            min={0}
            max={86400}
            value={Number(d.cooldowns?.[c.name]) || 0}
            onChange={(v) => {
              const next = { ...d.cooldowns };
              if (v > 0) next[c.name] = v;
              else delete next[c.name];
              s.set('cooldowns', next);
            }}
          />
        </Field>
      </div>
    </div>
  );
}

function ByCommand({ s, list }) {
  const [open, setOpen] = useState(null);
  const d = s.draft;
  const toggle = (name, on) => s.set('disabled', on ? d.disabled.filter((n) => n !== name) : [...d.disabled, name]);
  return (
    <div className="space-y-2">
      <AnimatePresence initial={false} mode="popLayout">
        {list.map((c) => {
          const on = !d.disabled.includes(c.name);
          const meta = CATEGORY_META[c.category];
          const only = listOf(d.roles, c.name).length;
          const allow = listOf(d.allow, c.name).length;
          const deny = listOf(d.deny, c.name).length;
          const chans = listOf(d.channels, c.name).length;
          const cd = Number(d.cooldowns?.[c.name]) || 0;
          return (
            <motion.div key={c.name} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className={cx('rounded-md border bg-surface-2/50', on ? 'border-line' : 'border-line opacity-60')}>
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="grid size-8 shrink-0 place-items-center rounded-sm" style={{ background: `${meta?.color}1f`, color: meta?.color }}>
                  {meta && <meta.icon className="size-4" />}
                </div>
                <button type="button" onClick={() => setOpen(open === c.name ? null : c.name)} className="min-w-0 flex-1 text-left">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                    /{c.name}
                    <Badge tone="muted">{only ? 'só cargos escolhidos' : (LEVEL_LABEL[c.level] ?? c.level)}</Badge>
                    {allow > 0 && <Badge tone="ok">+{allow} liberado(s)</Badge>}
                    {deny > 0 && <Badge tone="bad">{deny} bloqueado(s)</Badge>}
                    {chans > 0 && <Badge tone="warn">{chans} canal(is)</Badge>}
                    {cd > 0 && <Badge tone="warn">{cd}s</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted">{c.description}</p>
                </button>
                <motion.button type="button" animate={{ rotate: open === c.name ? 180 : 0 }} onClick={() => setOpen(open === c.name ? null : c.name)} className="text-muted" aria-label="Abrir regras">
                  <ChevronDown className="size-4" />
                </motion.button>
                <Toggle checked={on} onChange={(v) => toggle(c.name, v)} label={`Ativar /${c.name}`} />
              </div>
              <AnimatePresence initial={false}>
                {open === c.name && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <CommandRules c={c} s={s} />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/** Escolhe um cargo e vê/edita tudo o que ele pode usar. */
function ByRole({ s, commands, categories }) {
  const { config, roles } = useGuild();
  const [roleId, setRoleId] = useState(null);
  const role = roles.find((r) => r.id === roleId);
  const d = s.draft;
  const apply = (cmds, on) => {
    let draft = d;
    // comandos da tabela de Moderação para este cargo são mudados lá
    for (const c of cmds) if (!modRuleFor(config, role, c)) draft = { ...draft, ...toggleFor(draft, config, role, c, on) };
    s.set('roles', draft.roles);
    s.set('allow', draft.allow);
    s.set('deny', draft.deny);
  };
  const usable = commands.filter((c) => c.level !== 'owner');
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,360px)_1fr] md:items-end">
        <Field label="Cargo">
          <RoleSinglePicker value={roleId} onChange={setRoleId} placeholder="Escolha um cargo para ver o que ele pode usar" />
        </Field>
        {role && (
          <p className="text-sm text-muted">
            {isManager(role) ? (
              <span className="text-warn">Este cargo tem Gerenciar servidor: pode usar tudo, sempre.</span>
            ) : (
              <>
                Pode usar <b className="text-paper">{usable.filter((c) => canRole(d, config, role, c)).length}</b> de {usable.length} comandos. Clique para liberar ou bloquear.
              </>
            )}
          </p>
        )}
      </div>
      {!role ? (
        <div className="grid place-items-center rounded-md border border-dashed border-line-2 py-10 text-center text-sm text-muted">
          <UserRoundCog className="mb-2 size-6" />
          Escolha um cargo acima.
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {categories
            .filter((cat) => cat.id !== 'contexto')
            .map((cat) => {
              const cmds = usable.filter((c) => c.category === cat.id);
              if (!cmds.length) return null;
              const meta = CATEGORY_META[cat.id];
              const n = cmds.filter((c) => canRole(d, config, role, c)).length;
              return (
                <div key={cat.id} className="rounded-md border border-line bg-bg/60 p-3">
                  <div className="mb-2 flex items-center gap-2">
                    {meta && <meta.icon className="size-4" style={{ color: meta.color }} />}
                    <p className="flex-1 text-sm font-bold">
                      {cat.name} <span className="font-mono text-xs text-muted">{n}/{cmds.length}</span>
                    </p>
                    {!isManager(role) && (
                      <>
                        <button type="button" onClick={() => apply(cmds, true)} className="rounded-sm px-2 py-1 text-[11px] font-bold uppercase text-ok hover:bg-ok/10">
                          Liberar tudo
                        </button>
                        <button type="button" onClick={() => apply(cmds, false)} className="rounded-sm px-2 py-1 text-[11px] font-bold uppercase text-bad hover:bg-bad/10">
                          Bloquear tudo
                        </button>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {cmds.map((c) => {
                      const ok = canRole(d, config, role, c);
                      const off = d.disabled.includes(c.name);
                      const rule = modRuleFor(config, role, c);
                      const ruled = !!rule;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          disabled={off || isManager(role) || ruled}
                          title={off ? 'Comando desligado' : rule?.full ? 'Acesso total em Moderação' : ruled ? 'Definido em Moderação → Permissões por cargo' : ok ? 'Pode usar — clique para bloquear' : 'Não pode — clique para liberar'}
                          onClick={() => apply([c], !ok)}
                          className={cx(
                            'inline-flex items-center gap-1 rounded-sm border px-2 py-1 font-mono text-xs transition-colors disabled:cursor-not-allowed',
                            off ? 'border-line text-muted line-through' : ok ? 'border-ok/50 bg-ok/10 text-ok hover:bg-ok/20' : 'border-line-2 text-muted hover:border-paper hover:text-paper',
                          )}
                        >
                          {ok && !off ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" />}/{c.name}
                        </button>
                      );
                    })}
                  </div>
                  {cmds.some((c) => modRuleFor(config, role, c)) && (
                    <p className="mt-2 text-xs text-muted">
                      {cmds.some((c) => modRuleFor(config, role, c)?.full) ? 'Este cargo tem acesso total à moderação.' : 'Este cargo está na tabela de moderação.'}{' '}
                      <Link to="../moderacao" className="text-brand underline">
                        Mudar em Moderação
                      </Link>
                    </p>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}

export default function CommandsConfig() {
  const { commands, categories } = useGuild();
  const s = useSection('commands');
  const [view, setView] = useState('command');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const slash = useMemo(() => commands.filter((c) => !c.context), [commands]);
  const list = useMemo(() => slash.filter((c) => (tab === 'all' || c.category === tab) && (!q || c.name.includes(q.toLowerCase()))), [slash, tab, q]);
  const disabled = s.draft.disabled;

  return (
    <div className="space-y-5">
      <PageHeader icon={Command} title="Comandos" description="Ligue e desligue comandos e decida, cargo por cargo, quem usa o quê, onde e com que frequência." />

      <LevelsOverview />

      <Section title="Canais e cargos livres" description="Quem tem Gerenciar servidor ignora estas regras.">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Permitir comandos apenas em" hint="Vazio = todos os canais. Pode escolher categorias.">
            <ChannelMultiPicker kind="any" value={s.draft.allowedChannels} onChange={(v) => s.set('allowedChannels', v)} placeholder="Todos os canais" />
          </Field>
          <Field label="Bloquear comandos em">
            <ChannelMultiPicker kind="any" value={s.draft.blockedChannels} onChange={(v) => s.set('blockedChannels', v)} placeholder="Nenhum" />
          </Field>
          <Field label="Cargos livres" hint="Usam comandos em qualquer canal e sem tempo de espera">
            <RolePicker value={s.draft.bypassRoles ?? []} onChange={(v) => s.set('bypassRoles', v)} placeholder="Nenhum" />
          </Field>
        </div>
      </Section>

      <Section
        title={`Permissões (${slash.length - disabled.length} de ${slash.length} comandos ligados)`}
        description="Por comando: quem usa, quem fica bloqueado, em quais canais e o tempo de espera. Por cargo: tudo o que um cargo pode usar, num lugar só."
        action={
          <div className="flex rounded-md border border-line-2 p-0.5">
            {[
              ['command', 'Por comando', ShieldCheck],
              ['role', 'Por cargo', ShieldBan],
            ].map(([v, l, Icon]) => (
              <button key={v} type="button" onClick={() => setView(v)} className={cx('relative flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-bold uppercase', view === v ? 'text-ink' : 'text-muted hover:text-paper')}>
                {view === v && <motion.span layoutId="perm-view" transition={spring} className="absolute inset-0 rounded-sm bg-brand" />}
                <Icon className="relative size-3.5" />
                <span className="relative">{l}</span>
              </button>
            ))}
          </div>
        }
      >
        {view === 'command' ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-10 min-w-56 flex-1 items-center gap-2 rounded-md border border-line-2 bg-bg px-3 focus-within:border-brand">
                <Search className="size-4 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar comando…" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60" />
              </div>
              <span className="flex items-center gap-3 text-xs text-muted">
                <Hash className="size-3.5" /> canal próprio <Clock3 className="size-3.5" /> espera
              </span>
            </div>
            <Tabs id="cmdcfg" value={tab} onChange={setTab} tabs={[{ value: 'all', label: 'Todos' }, ...categories.filter((c) => c.id !== 'contexto').map((c) => ({ value: c.id, label: c.name }))]} />
            <ByCommand s={s} list={list} />
          </>
        ) : (
          <ByRole s={s} commands={slash} categories={categories} />
        )}
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
