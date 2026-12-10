import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Crown, Plus, Star, Trash2, UserPlus, UsersRound, X } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, MemberAvatar, MemberPicker, RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, Button, ColorInput, Empty, Field, Input, NumberInput, PageHeader, Section, Toggle, cx, ease, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { useToast } from '../../lib/context.jsx';

const COMMANDS = [
  ['/familia painel', 'Painel da dona: convidar, tirar, dar sub-dona, editar e passar a família.'],
  ['/familia criar', 'Cria uma família. A staff escolhe a dona; VIPs com permissão criam a própria.'],
  ['/familia dona', 'Staff: troca a dona de uma família.'],
  ['/familia ver · lista', 'Mostra a família de alguém ou todas as famílias do servidor.'],
  ['/familia sair · apagar', 'Sai da família ou apaga (a dona ou a staff).'],
  ['/addfamily · /removefamily', 'Atalhos da dona e das sub-donas para convidar e tirar.'],
];

function CreateFamily({ onCreated, defaultMax }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', ownerId: null, emoji: '🏠', color: '#ec4899', max: defaultMax });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const create = async () => {
    setBusy(true);
    try {
      const { family } = await api(`/guilds/${guild.id}/families`, { method: 'POST', body: form });
      toast.ok(`${family.name} criada! ${family.owner.name} é a dona.`);
      setForm({ name: '', ownerId: null, emoji: '🏠', color: '#ec4899', max: defaultMax });
      onCreated(family.id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease }} className="overflow-hidden">
      <div className="space-y-4 rounded-md border border-brand/40 bg-brand/5 p-4">
        <div className="grid gap-3 sm:grid-cols-[80px_1fr]">
          <Field label="Emoji">
            <EmojiPicker value={form.emoji} onChange={(v) => set('emoji', v)} className="w-full" />
          </Field>
          <Field label="Nome da família">
            <Input value={form.name} onChange={(e) => set('name', e.target.value.slice(0, 40))} placeholder="Ex.: Família Silva" />
          </Field>
        </div>
        <div>
          <span className="label mb-2 block text-muted">Dona da família</span>
          <MemberPicker value={form.ownerId} onChange={(id) => set('ownerId', id)} placeholder="Busque quem vai ser a dona…" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cor">
            <ColorInput value={form.color} onChange={(v) => set('color', v)} />
          </Field>
          <Field label="Máximo de membros" hint="Fora a dona">
            <NumberInput min={1} max={100} value={form.max} onChange={(v) => set('max', v)} />
          </Field>
        </div>
        <Button icon={Plus} loading={busy} onClick={create} disabled={form.name.trim().length < 2 || !form.ownerId}>
          Criar família
        </Button>
      </div>
    </motion.div>
  );
}

function FamilyCard({ f, open, onToggle, onChanged }) {
  const { guild, roles } = useGuild();
  const toast = useToast();
  const [edit, setEdit] = useState({ name: f.name, emoji: f.emoji, color: f.color, max: f.max, description: f.description ?? '' });
  const [newOwner, setNewOwner] = useState(null);
  const [newMember, setNewMember] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => setEdit({ name: f.name, emoji: f.emoji, color: f.color, max: f.max, description: f.description ?? '' }), [f]);
  const role = roles.find((r) => r.id === f.roleId);

  const call = async (path, opts, msg) => {
    try {
      const res = await api(`/guilds/${guild.id}/families/${f.id}${path}`, opts);
      toast.ok(msg);
      onChanged(res.family ?? null);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    }
  };
  const changed = edit.name !== f.name || edit.emoji !== f.emoji || edit.color !== f.color || edit.max !== f.max || edit.description !== (f.description ?? '');

  return (
    <motion.div layout transition={spring} className="overflow-hidden rounded-md border border-line bg-bg/60" style={{ borderLeft: `4px solid ${f.color}` }}>
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <EmojiGlyph value={f.emoji || '🏠'} size={26} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">{f.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Crown className="size-3 text-brand" /> {f.owner.name} · {f.members.length}/{f.max} membros{f.coOwners.length ? ` · ${f.coOwners.length} sub-dona(s)` : ''}
          </p>
        </div>
        {role && (
          <span className="hidden items-center gap-1.5 rounded-sm border border-line-2 px-2 py-0.5 text-xs sm:flex">
            <span className="size-2 rounded-full" style={{ background: role.color }} />
            {role.name}
          </span>
        )}
        <ChevronDown className={cx('size-4 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease }} className="overflow-hidden">
            <div className="grid gap-6 border-t border-line p-4 2xl:grid-cols-2">
              <div className="space-y-4">
                <p className="label text-muted">Dados</p>
                <div className="grid gap-3 sm:grid-cols-[80px_1fr]">
                  <Field label="Emoji">
                    <EmojiPicker value={edit.emoji} onChange={(v) => setEdit({ ...edit, emoji: v })} className="w-full" />
                  </Field>
                  <Field label="Nome">
                    <Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value.slice(0, 40) })} />
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Cor">
                    <ColorInput value={edit.color} onChange={(v) => setEdit({ ...edit, color: v })} />
                  </Field>
                  <Field label="Máximo de membros">
                    <NumberInput min={1} max={100} value={edit.max} onChange={(v) => setEdit({ ...edit, max: v })} />
                  </Field>
                </div>
                <Field label="Descrição">
                  <Input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value.slice(0, 200) })} placeholder="Uma frase sobre a família" />
                </Field>
                <Button size="sm" disabled={!changed} onClick={() => call('', { method: 'PATCH', body: edit }, 'Família atualizada.')}>
                  Salvar dados
                </Button>

                <p className="label border-t border-line pt-4 text-muted">Dona</p>
                <div className="flex items-center gap-2.5">
                  <MemberAvatar member={f.owner} size={32} />
                  <span className="flex-1 font-bold">{f.owner.name}</span>
                  <Badge tone="solid">
                    <Crown className="size-3" /> Dona
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <MemberPicker value={newOwner} onChange={(id) => setNewOwner(id)} placeholder="Trocar a dona: buscar membro…" exclude={[f.ownerId]} />
                  </div>
                  <Button
                    variant="secondary"
                    icon={Crown}
                    disabled={!newOwner}
                    onClick={async () => (await call('', { method: 'PATCH', body: { ownerId: newOwner } }, 'Nova dona definida! A antiga continua como membro.')) && setNewOwner(null)}
                  >
                    Setar dona
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <p className="label text-muted">
                  Membros ({f.members.length}/{f.max})
                </p>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <MemberPicker value={newMember} onChange={(id) => setNewMember(id)} placeholder="Colocar alguém direto…" exclude={[f.ownerId, ...f.members]} />
                  </div>
                  <Button
                    variant="secondary"
                    icon={UserPlus}
                    disabled={!newMember || f.members.length >= f.max}
                    onClick={async () => (await call('/members', { method: 'POST', body: { userId: newMember } }, 'Membro adicionado.')) && setNewMember(null)}
                  >
                    Colocar
                  </Button>
                </div>
                {!f.members.length && <p className="text-sm text-muted">Ninguém ainda. A dona convida com /familia painel, ou coloque alguém aqui.</p>}
                <div className="space-y-1.5">
                  <AnimatePresence initial={false}>
                    {f.people.map((p) => {
                      const co = f.coOwners.includes(p.id);
                      return (
                        <motion.div key={p.id} layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }} className="flex items-center gap-2.5 rounded-md border border-line px-2.5 py-1.5">
                          <MemberAvatar member={p} />
                          <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.name}</span>
                          <button
                            type="button"
                            onClick={() => call(`/co/${p.id}`, { method: 'POST' }, co ? `${p.name} não é mais sub-dona.` : `${p.name} agora é sub-dona.`)}
                            className={cx('flex items-center gap-1 rounded-sm px-1.5 py-1 text-xs font-bold', co ? 'bg-brand/15 text-brand' : 'text-muted hover:text-paper')}
                            title="Sub-dona pode convidar e tirar membros"
                          >
                            <Star className="size-3.5" /> {co ? 'Sub-dona' : 'Sub-dona?'}
                          </button>
                          <button type="button" onClick={() => call(`/members/${p.id}`, { method: 'DELETE' }, `${p.name} saiu da família.`)} className="rounded-sm p-1 text-muted hover:bg-bad/10 hover:text-bad" aria-label="Tirar da família">
                            <X className="size-4" />
                          </button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
                <div className="border-t border-line pt-4">
                  {confirmDel ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-bad">Apagar {f.name}? Todos saem{f.roleId ? ' e o cargo é apagado' : ''}.</span>
                      <Button size="sm" variant="danger" icon={Trash2} onClick={() => call('', { method: 'DELETE' }, 'Família apagada.')}>
                        Confirmar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="danger" icon={Trash2} onClick={() => setConfirmDel(true)}>
                      Apagar família
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Families({ defaultMax }) {
  const { guild } = useGuild();
  const [list, setList] = useState(null);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const load = useCallback(() => api(`/guilds/${guild.id}/families`).then((d) => setList(d.families)).catch(() => setList([])), [guild.id]);
  useEffect(() => {
    load();
  }, [load]);
  const shown = (list ?? []).filter((f) => !q || f.name.toLowerCase().includes(q.toLowerCase()) || f.owner.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <Section
      title="Famílias do servidor"
      description="Crie uma família e escolha a dona. Depois ela mesma convida as pessoas."
      action={
        <Button size="sm" icon={creating ? X : Plus} variant={creating ? 'secondary' : 'primary'} onClick={() => setCreating((c) => !c)}>
          {creating ? 'Fechar' : 'Nova família'}
        </Button>
      }
    >
      <AnimatePresence initial={false}>
        {creating && (
          <CreateFamily
            key="create"
            defaultMax={defaultMax}
            onCreated={(id) => {
              setCreating(false);
              setOpen(id);
              load();
            }}
          />
        )}
      </AnimatePresence>
      {list && list.length > 4 && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar família ou dona…" />}
      {list && !list.length && !creating && (
        <Empty icon={UsersRound} title="Nenhuma família ainda">
          Clique em “Nova família”, dê um nome e escolha a dona.
        </Empty>
      )}
      <div className="space-y-2">
        {shown.map((f) => (
          <FamilyCard key={f.id} f={f} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} onChanged={() => load()} />
        ))}
      </div>
    </Section>
  );
}

const MODES = [
  ['staff', 'Só a staff', 'a staff cria e escolhe a dona'],
  ['vip', 'Staff + VIPs', 'níveis VIP com “pode criar família”'],
  ['everyone', 'Qualquer membro', 'cada um cria a sua'],
];

export default function Family() {
  const s = useSection('family');
  const d = s.draft;
  const steps = [
    ['Cria a família', `${d.createMode === 'everyone' ? 'Qualquer membro' : d.createMode === 'vip' ? 'A staff (ou um VIP com permissão)' : 'A staff'} cria a família e escolhe a dona — aqui no painel ou com /familia criar.`],
    ['A dona convida', 'Pelo /familia painel ela escolhe quem chamar. Sub-donas também podem convidar e tirar.'],
    d.requireAccept ? ['A pessoa aceita', 'Chega um convite com Aceitar e Recusar. Só quem foi convidado responde.'] : ['Entra na hora', 'Sem convite: a pessoa entra assim que é escolhida.'],
    ['Cargo e canal', `Todos ganham ${d.createRole ? 'o cargo da família' : 'a família no /perfil'}${d.createChannel ? ' e acesso ao canal de voz dela' : ''}.`],
  ];

  return (
    <div className="space-y-5">
      <PageHeader icon={UsersRound} title="Família" description="Famílias com nome, dona, sub-donas, membros, cargo e canal próprios. A staff cria e escolhe a dona; a dona cuida do resto.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar família" />
      </PageHeader>

      <Section title="Como funciona">
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {steps.map(([title, body], i) => (
            <motion.li key={title} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease, delay: 0.06 * i }} className="rounded-md border border-line-2 bg-surface-2 p-4">
              <span className="font-mono text-xs font-bold text-brand">{String(i + 1).padStart(2, '0')}</span>
              <p className="mt-2 text-sm font-extrabold uppercase tracking-wide">{title}</p>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </motion.li>
          ))}
        </ol>
      </Section>

      <Families defaultMax={d.max} />

      <Section title="Regras">
        <Field label="Quem pode criar família">
          <div className="grid gap-2 sm:grid-cols-3">
            {MODES.map(([value, title, hint]) => (
              <button
                key={value}
                type="button"
                onClick={() => s.set('createMode', value)}
                className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', d.createMode === value ? 'border-brand' : 'border-line-2 hover:border-paper')}
              >
                {d.createMode === value && <motion.span layoutId="family-mode" transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                <span className="relative block text-sm font-bold">{title}</span>
                <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
              </button>
            ))}
          </div>
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Staff de famílias" hint="Podem criar, apagar e trocar a dona pelo Discord (além de quem tem Gerenciar servidor)">
            <RolePicker value={d.managerRoles} onChange={(v) => s.set('managerRoles', v)} />
          </Field>
          <Field label="Membros por família (padrão)" hint="Fora a dona. Dá para mudar em cada família.">
            <NumberInput min={1} max={100} value={d.max} onChange={(v) => s.set('max', v)} />
          </Field>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <Field inline label="Pedir para aceitar" hint="Convite com Aceitar e Recusar (vale 24 h)">
            <Toggle checked={d.requireAccept} onChange={(v) => s.set('requireAccept', v)} />
          </Field>
          <Field inline label="Cargo para cada família" hint="Criado com o nome e a cor da família">
            <Toggle checked={d.createRole} onChange={(v) => s.set('createRole', v)} />
          </Field>
          <Field inline label="Canal de voz para cada família" hint="Privado: só quem é da família entra">
            <Toggle checked={d.createChannel} onChange={(v) => s.set('createChannel', v)} />
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Cargos das famílias abaixo de">
            <RoleSinglePicker value={d.roleAnchorId} onChange={(v) => s.set('roleAnchorId', v)} />
          </Field>
          <Field label="Categoria dos canais">
            <ChannelPicker kind="category" value={d.categoryId} onChange={(v) => s.set('categoryId', v)} placeholder="Selecione uma categoria" />
          </Field>
          <Field label="Canal de log" hint="Vazio = log de VIP">
            <ChannelPicker value={d.logChannelId} onChange={(v) => s.set('logChannelId', v)} />
          </Field>
        </div>
      </Section>

      <Section title="Comandos da família">
        <ul className="divide-y divide-line">
          {COMMANDS.map(([cmd, desc]) => (
            <li key={cmd} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-4">
              <code className="w-56 shrink-0 font-mono text-sm font-bold text-brand">{cmd}</code>
              <span className="text-sm text-muted">{desc}</span>
            </li>
          ))}
        </ul>
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
