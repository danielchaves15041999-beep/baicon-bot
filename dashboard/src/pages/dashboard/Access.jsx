import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { useGuild } from './GuildContext.jsx';
import { MemberAvatar, MemberPicker } from '../../components/pickers.jsx';
import { Badge, Button, Empty, Field, PageHeader, Section, cx, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const fmtDate = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const short = (label) => label.split(' (')[0];

/** Escolhe as áreas: "Tudo" ou só algumas (as mesmas do menu lateral). */
function AreaPicker({ areas, value, onChange, disabled }) {
  const all = !value.length;
  const keys = Object.keys(areas);
  const toggle = (k) => {
    // com "Tudo" marcado, clicar numa área deixa só ela; depois cada clique liga/desliga
    if (all) return onChange([k]);
    const next = value.includes(k) ? value.filter((x) => x !== k) : [...value, k];
    if (!next.length) return; // pelo menos uma área
    onChange(next.length === keys.length ? [] : next);
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange([])}
        aria-pressed={all}
        className={cx('rounded-sm border px-2 py-1 text-xs font-bold transition-colors disabled:opacity-50', all ? 'border-brand bg-brand text-ink' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
      >
        Tudo
      </button>
      {keys.map((k) => {
        const on = all || value.includes(k);
        return (
          <button
            key={k}
            type="button"
            disabled={disabled}
            title={areas[k]}
            onClick={() => toggle(k)}
            aria-pressed={!all && on}
            className={cx(
              'rounded-sm border px-2 py-1 text-xs font-bold transition-colors disabled:opacity-50',
              all ? 'border-line-2 text-soft' : on ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper',
            )}
          >
            {short(areas[k])}
          </button>
        );
      })}
    </div>
  );
}

export default function Access() {
  const { guild, areas } = useGuild();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [pick, setPick] = useState(null);
  const [newAreas, setNewAreas] = useState([]);
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    api(`/guilds/${guild.id}/access`).then(setData).catch((err) => toast.error(err.message));
  }, [guild.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const r = await fn();
      setData((d) => ({ ...d, users: r.users }));
      if (ok) toast.ok(ok);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(null);
    }
  };
  const add = async () => {
    if (await run('add', () => api(`/guilds/${guild.id}/access`, { method: 'POST', body: { userId: pick, areas: newAreas } }), 'Acesso liberado! A pessoa entra com a conta do Discord dela.')) {
      setPick(null);
      setNewAreas([]);
    }
  };
  const users = data?.users ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={KeyRound}
        title="Acesso ao painel"
        description="Só você, dono do servidor, e as pessoas que você liberar aqui abrem o painel deste servidor. Ter “Gerenciar servidor” no Discord não dá mais acesso sozinho."
      />

      <Section title="Liberar uma pessoa" description="Ela entra em baicon.pages.dev com a conta do Discord dela e o servidor aparece na lista. Você escolhe se ela mexe em tudo ou só em algumas áreas.">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-end">
          <Field label="Pessoa">
            <MemberPicker value={pick} onChange={(id) => setPick(id)} exclude={[...users.map((u) => u.userId), guild.ownerId]} placeholder="Buscar pelo nome…" />
          </Field>
          <Field label="Pode mexer em">
            <AreaPicker areas={areas ?? {}} value={newAreas} onChange={setNewAreas} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={UserPlus} loading={busy === 'add'} disabled={!pick || users.length >= (data?.max ?? 25)} onClick={add}>
            Liberar acesso
          </Button>
          <span className="text-xs text-muted">
            {users.length}/{data?.max ?? 25} pessoas. Tirar o acesso vale na hora.
          </span>
        </div>
      </Section>

      <Section title="Quem abre o painel">
        {!data ? null : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-brand/40 bg-brand/5 px-3 py-2.5">
              <MemberAvatar member={data.owner} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{data.owner?.name}</p>
                <p className="text-xs text-muted">Dono do servidor · mexe em tudo, inclusive aqui</p>
              </div>
              <Badge tone="solid">dono</Badge>
            </div>
            <AnimatePresence initial={false}>
              {users.map((u) => (
                <motion.div
                  key={u.userId}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={spring}
                  className="grid gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] md:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <MemberAvatar member={u.user} size={34} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{u.user?.name}</p>
                      <p className="truncate text-xs text-muted">
                        desde {fmtDate(u.addedAt)}
                        {u.addedByUser ? ` · por ${u.addedByUser.name}` : ''}
                      </p>
                    </div>
                  </div>
                  <AreaPicker
                    areas={areas ?? {}}
                    value={u.areas ?? []}
                    disabled={busy === u.userId}
                    onChange={(next) => run(u.userId, () => api(`/guilds/${guild.id}/access/${u.userId}`, { method: 'PATCH', body: { areas: next } }))}
                  />
                  <Button
                    size="sm"
                    variant={confirm === u.userId ? 'danger' : 'ghost'}
                    icon={Trash2}
                    loading={busy === `del:${u.userId}`}
                    onClick={() => {
                      if (confirm !== u.userId) return setConfirm(u.userId);
                      setConfirm(null);
                      run(`del:${u.userId}`, () => api(`/guilds/${guild.id}/access/${u.userId}`, { method: 'DELETE' }), 'Acesso retirado.');
                    }}
                  >
                    {confirm === u.userId ? 'Confirmar' : 'Tirar'}
                  </Button>
                </motion.div>
              ))}
            </AnimatePresence>
            {!users.length && (
              <Empty icon={KeyRound} title="Só você por enquanto">
                Libere alguém acima para ajudar a configurar o servidor.
              </Empty>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}
