import { AnimatePresence, motion, Reorder } from 'motion/react';
import { ClipboardList, Plus, Trash2, GripVertical, CircleDot, SquareCheck } from 'lucide-react';
import { useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Button, Field, Input, PageHeader, Section, Toggle, Empty, spring } from '../../components/ui.jsx';
import { uid } from '../../lib/api.js';

const MAX_GROUPS = 4;

function GroupEditor({ group, onChange, onRemove }) {
  const setOpt = (i, patch) => onChange({ ...group, options: group.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  return (
    <div className="rounded-2xl border border-line bg-surface-2/60 p-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <GripVertical className="size-4 cursor-grab text-muted" />
        <Input value={group.name} onChange={(e) => onChange({ ...group, name: e.target.value })} placeholder="Nome do grupo (ex.: Gênero)" maxLength={45} className="max-w-xs flex-1" />
        <label className="flex items-center gap-2 text-sm text-soft">
          <Toggle checked={group.multiple} onChange={(v) => onChange({ ...group, multiple: v })} label="Múltipla escolha" />
          {group.multiple ? <SquareCheck className="size-4" /> : <CircleDot className="size-4" />}
          {group.multiple ? 'Checkbox (vários)' : 'Radio (um)'}
        </label>
        <label className="flex items-center gap-2 text-sm text-soft">
          <Toggle checked={group.required} onChange={(v) => onChange({ ...group, required: v })} label="Obrigatório" />
          Obrigatório
        </label>
        <Button size="sm" variant="danger" icon={Trash2} onClick={onRemove} className="ml-auto">
          Remover
        </Button>
      </div>
      <div className="space-y-2">
        <AnimatePresence initial={false}>
          {group.options.map((o, i) => (
            <motion.div key={o.key ?? i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
              <Input value={o.label} maxLength={100} onChange={(e) => setOpt(i, { label: e.target.value })} placeholder="Texto da opção" />
              <RoleSinglePicker value={o.roleId} onChange={(v) => setOpt(i, { roleId: v })} onlyAssignable placeholder="Cargo dado" />
              <button onClick={() => onChange({ ...group, options: group.options.filter((_, j) => j !== i) })} className="rounded-lg p-2 text-muted hover:bg-bad/10 hover:text-red-300" aria-label="Remover opção">
                <Trash2 className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        <Button size="sm" variant="ghost" icon={Plus} disabled={group.options.length >= 10} onClick={() => onChange({ ...group, options: [...group.options, { label: '', roleId: null, emoji: '', key: uid() }] })}>
          Adicionar opção {group.options.length}/10
        </Button>
      </div>
    </div>
  );
}

export default function Register() {
  const s = useSection('staff');
  const r = s.draft.register;
  const groups = r.groups;
  const setGroups = (g) => s.set('register.groups', g);

  return (
    <div className="space-y-5">
      <PageHeader icon={ClipboardList} title="Registro" description="O /register abre um modal com estes grupos — radio (uma escolha) ou checkbox (várias), componentes novos do Discord." />

      <Section title="Cargos de registro">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Cargo de não registrado" hint="Dado ao entrar e removido ao registrar">
            <RoleSinglePicker value={r.unregisteredRoleId} onChange={(v) => s.set('register.unregisteredRoleId', v)} onlyAssignable />
          </Field>
          <Field label="Cargo de registrado" hint="Dado ao concluir o registro">
            <RoleSinglePicker value={r.registeredRoleId} onChange={(v) => s.set('register.registeredRoleId', v)} onlyAssignable />
          </Field>
          <Field label="Canal de log de registros" hint="Vazio = usa o log de Staff">
            <ChannelPicker value={r.logChannelId} onChange={(v) => s.set('register.logChannelId', v)} />
          </Field>
        </div>
      </Section>

      <Section
        title={`Grupos de cargos (${groups.length}/${MAX_GROUPS})`}
        description="Arraste para reordenar. Cada grupo vira um campo no modal de registro."
        action={
          <Button size="sm" icon={Plus} disabled={groups.length >= MAX_GROUPS} onClick={() => setGroups([...groups, { id: uid(), name: '', multiple: false, required: false, options: [] }])}>
            Novo grupo
          </Button>
        }
      >
        {groups.length === 0 ? (
          <Empty icon={ClipboardList} title="Nenhum grupo ainda">
            Ex.: “Gênero” (radio), “Idade” (radio), “Interesses” (checkbox). Sem grupos, o /register apenas troca os cargos de registrado.
          </Empty>
        ) : (
          <Reorder.Group axis="y" values={groups} onReorder={setGroups} className="space-y-3">
            {groups.map((g, i) => (
              <Reorder.Item key={g.id || i} value={g} transition={spring}>
                <GroupEditor group={g} onChange={(ng) => setGroups(groups.map((x, j) => (j === i ? ng : x)))} onRemove={() => setGroups(groups.filter((_, j) => j !== i))} />
              </Reorder.Item>
            ))}
          </Reorder.Group>
        )}
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
