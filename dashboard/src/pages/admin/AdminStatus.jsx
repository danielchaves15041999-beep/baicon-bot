// Painel do dono → Status do bot: bolinha (online, ausente…), atividades que se revezam e aviso temporário.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, Plus, Trash2, ArrowUp, ArrowDown, Megaphone, X, Clock } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useApp, useToast } from '../../lib/context.jsx';
import { Button, Field, Input, NumberInput, PageHeader, Section, Select, Toggle, cx, spring } from '../../components/ui.jsx';
import { SaveBar } from '../dashboard/GuildContext.jsx';
import { useAdminData, Loading, LoadError, Avatar } from './AdminLayout.jsx';

const STATUS = [
  ['online', 'Online', '#23a55a', 'Bolinha verde'],
  ['idle', 'Ausente', '#f0b232', 'Lua amarela'],
  ['dnd', 'Não perturbe', '#f23f43', 'Bolinha vermelha'],
  ['invisible', 'Invisível', '#80848e', 'Parece offline'],
];
const COLOR = Object.fromEntries(STATUS.map(([k, , c]) => [k, c]));
const TYPES = [
  ['custom', 'Status personalizado'],
  ['playing', 'Jogando'],
  ['watching', 'Assistindo'],
  ['listening', 'Ouvindo'],
  ['competing', 'Competindo em'],
  ['streaming', 'Transmitindo'],
];
const PREFIX = { playing: 'Jogando', watching: 'Assistindo', listening: 'Ouvindo', competing: 'Competindo em', streaming: 'Transmitindo' };
const VARS = ['servidores', 'membros', 'comandos', 'site', 'nome'];
const INTERVALS = [20, 30, 60, 300, 900, 3600];
const TEMP_TIMES = [30, 60, 120, 360, 720, 1440, 4320];
const fmtSecs = (s) => (s % 3600 === 0 ? `${s / 3600} h` : s % 60 === 0 ? `${s / 60} min` : `${s} s`);
const fmtMins = (m) => (m % 1440 === 0 ? `${m / 1440} dia${m > 1440 ? 's' : ''}` : m % 60 === 0 ? `${m / 60} h` : `${m} min`);
const fill = (text, vars) => String(text ?? '').replace(/\{(servidores|membros|comandos|site|nome)\}/g, (_, k) => vars?.[k] ?? '');

function Chip({ on, onClick, children, disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={on}
      onClick={onClick}
      className={cx('inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-xs font-bold transition-colors disabled:opacity-40', on ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
    >
      {children}
    </button>
  );
}

/** Linha da atividade como aparece no Discord. */
function ActivityLine({ a, vars }) {
  if (!a) return <span className="text-[#949ba4]">sem atividade</span>;
  const text = fill(a.text, vars);
  if (a.type === 'custom') return <span>{text}</span>;
  return (
    <span>
      {PREFIX[a.type]} <b className="font-semibold text-[#f2f3f5]">{text}</b>
    </span>
  );
}

/** Como o bot aparece na lista de membros e no perfil (revezando, se estiver ligado). */
function Preview({ draft, temp, vars }) {
  const { info } = useApp();
  const [i, setI] = useState(0);
  const list = temp ? [temp] : draft.activities.filter((a) => a.text.trim());
  const rotating = !temp && draft.rotate && list.length > 1;
  useEffect(() => {
    setI(0);
    if (!rotating) return undefined;
    const t = setInterval(() => setI((x) => x + 1), 2500);
    return () => clearInterval(t);
  }, [rotating, list.length]);
  const a = list.length ? list[i % list.length] : null;
  const status = temp?.status || draft.status;
  const name = info?.name ?? 'Baicon';
  // bolinha no canto do avatar (roxa quando está transmitindo, como no Discord)
  const dot = (size, ring) => (
    <span className="absolute -bottom-0.5 -right-0.5 rounded-full border-[3px]" style={{ width: size + 6, height: size + 6, borderColor: ring, background: a?.type === 'streaming' && a.url ? '#593695' : COLOR[status] }} />
  );
  return (
    <div className="space-y-4 xl:sticky xl:top-24 xl:self-start">
      <div>
        <p className="label mb-2 text-muted">Na lista de membros</p>
        <div className="rounded-md bg-[#2b2d31] p-3">
          <div className="flex items-center gap-3 rounded-[4px] px-2 py-1.5 hover:bg-[#35373c]">
            <span className="relative shrink-0">
              <Avatar src={info?.avatar} name={name} size={32} round />
              {dot(8, '#2b2d31')}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-[15px] font-medium text-[#f2f3f5]" translate="no">
                {name}
                <span className="rounded-[3px] bg-[#5865f2] px-1 text-[10px] font-semibold leading-4 text-white">APP</span>
              </span>
              <AnimatePresence mode="wait">
                <motion.span key={`${i}-${a?.text}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }} className="block truncate text-xs text-[#b5bac1]" translate="no">
                  <ActivityLine a={a} vars={vars} />
                </motion.span>
              </AnimatePresence>
            </span>
          </div>
        </div>
      </div>
      <div>
        <p className="label mb-2 text-muted">No perfil</p>
        <div className="overflow-hidden rounded-lg bg-[#232428]">
          <div className="h-16 bg-brand" />
          <div className="px-4 pb-4">
            <span className="relative -mt-9 inline-block rounded-full border-[6px] border-[#232428]">
              <Avatar src={info?.avatar} name={name} size={72} round />
              {dot(14, '#232428')}
            </span>
            <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-[#f2f3f5]" translate="no">
              {name} <span className="rounded-[3px] bg-[#5865f2] px-1 text-[10px] font-semibold leading-4 text-white">APP</span>
            </p>
            {a && (
              <div className="mt-3 rounded-md bg-[#2b2d31] px-3 py-2 text-sm text-[#dbdee1]" translate="no">
                <ActivityLine a={a} vars={vars} />
              </div>
            )}
          </div>
        </div>
      </div>
      {rotating && <p className="text-xs text-muted">A prévia troca a cada 2,5 s. No Discord, a cada {fmtSecs(draft.interval)}.</p>}
      {temp && <p className="text-xs text-warn">O aviso temporário está no lugar das atividades até acabar.</p>}
    </div>
  );
}

/** Aviso temporário: aparece no lugar das atividades e some sozinho. */
function TempBox({ temp, vars, onChange }) {
  const toast = useToast();
  const [form, setForm] = useState({ type: 'custom', text: '🔧 Em manutenção, volto já!', status: '', minutes: 60 });
  const [busy, setBusy] = useState(false);
  const run = async (method, body) => {
    setBusy(true);
    try {
      const res = await api('/admin/presence/temp', { method, body });
      onChange(res);
      toast.ok(method === 'POST' ? 'Aviso no ar!' : 'Aviso tirado. Voltou o status normal.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (temp)
    return (
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-warn/50 bg-warn/10 p-4">
        <Megaphone className="size-5 text-warn" />
        <div className="min-w-0 flex-1">
          <p className="font-bold" translate="no">
            <ActivityLine a={temp} vars={vars} />
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Clock className="size-3.5" /> Até {new Date(temp.until).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
        <Button size="sm" variant="secondary" icon={X} loading={busy} onClick={() => run('DELETE')}>
          Tirar agora
        </Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[13rem_1fr]">
        <Select value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={TYPES.filter(([k]) => k !== 'streaming').map(([value, label]) => ({ value, label }))} />
        <Input value={form.text} maxLength={128} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Ex.: 🔧 Em manutenção, volto já!" />
      </div>
      <div>
        <span className="label mb-2 block text-muted">Bolinha durante o aviso</span>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={!form.status} onClick={() => setForm({ ...form, status: '' })}>
            A mesma de sempre
          </Chip>
          {STATUS.map(([k, label, color]) => (
            <Chip key={k} on={form.status === k} onClick={() => setForm({ ...form, status: k })}>
              <span className="size-2.5 rounded-full" style={{ background: color }} /> {label}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <span className="label mb-2 block text-muted">Por quanto tempo</span>
        <div className="flex flex-wrap gap-1.5">
          {TEMP_TIMES.map((m) => (
            <Chip key={m} on={form.minutes === m} onClick={() => setForm({ ...form, minutes: m })}>
              {fmtMins(m)}
            </Chip>
          ))}
        </div>
      </div>
      <Button icon={Megaphone} loading={busy} disabled={!form.text.trim()} onClick={() => run('POST', form)}>
        Mostrar agora
      </Button>
    </div>
  );
}

export default function AdminStatus() {
  const toast = useToast();
  const { data, setData, error, reload } = useAdminData('/presence');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const focus = useRef(0);
  useEffect(() => {
    if (data) setDraft(structuredClone(data.settings));
  }, [data]);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data || !draft) return <Loading />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const max = data.limits?.maxActivities ?? 10;
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const setAct = (i, k, v) => set('activities', draft.activities.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  const move = (i, dir) => {
    const list = [...draft.activities];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set('activities', list);
  };
  const addVar = (k) => {
    const i = Math.min(focus.current, draft.activities.length - 1);
    if (i < 0) return;
    setAct(i, 'text', `${draft.activities[i].text}{${k}}`.slice(0, 128));
  };
  const save = async () => {
    setSaving(true);
    try {
      setData(await api('/admin/presence', { method: 'PUT', body: draft }));
      toast.ok('Status salvo! Já está aparecendo no Discord.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Activity} index="Painel do dono do bot" title="Status do bot" description="O que aparece embaixo do nome do bot na lista de membros e no perfil, em todos os servidores. Dá para revezar várias frases e colocar um aviso por algumas horas." />

      {data.current && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-soft">
          <span className="size-2.5 rounded-full" style={{ background: COLOR[data.current.status] }} />
          Aparecendo agora:{' '}
          <b translate="no">{data.current.text ? <ActivityLine a={{ type: data.current.type, text: data.current.text }} vars={data.vars} /> : 'só a bolinha'}</b>
          {data.current.temp && <span className="rounded-sm bg-warn/15 px-1.5 py-0.5 text-xs font-bold text-warn">aviso temporário</span>}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Section title="Bolinha de status">
            <div className="grid gap-2 sm:grid-cols-4">
              {STATUS.map(([k, label, color, hint]) => (
                <button key={k} type="button" onClick={() => set('status', k)} className={cx('relative rounded-md border px-3 py-3 text-left transition-colors', draft.status === k ? 'border-brand' : 'border-line-2 hover:border-paper')}>
                  {draft.status === k && <motion.span layoutId="st-status" transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                  <span className="relative block size-3.5 rounded-full" style={{ background: color }} />
                  <span className="relative mt-2 block text-sm font-bold">{label}</span>
                  <span className="relative block text-xs text-muted">{hint}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section
            title="Atividades"
            description="A frase embaixo do nome. Com mais de uma, o bot reveza sozinho."
            action={
              <Button size="sm" icon={Plus} disabled={draft.activities.length >= max} onClick={() => set('activities', [...draft.activities, { type: 'custom', text: '', url: '' }])}>
                Adicionar ({draft.activities.length}/{max})
              </Button>
            }
          >
            {!draft.activities.length && <p className="text-sm text-muted">Sem atividade: só a bolinha aparece.</p>}
            <div className="space-y-3">
              {draft.activities.map((a, i) => (
                <div key={i} className="space-y-2 rounded-md border border-line bg-bg/60 p-3">
                  <div className="grid gap-2 sm:grid-cols-[12rem_1fr_auto]">
                    <Select value={a.type} onChange={(v) => setAct(i, 'type', v)} options={TYPES.map(([value, label]) => ({ value, label }))} />
                    <Input value={a.text} maxLength={128} onFocus={() => (focus.current = i)} onChange={(e) => setAct(i, 'text', e.target.value)} placeholder={a.type === 'custom' ? 'Ex.: ✨ /ajuda • {site}' : 'Ex.: {servidores} servidores'} />
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-sm p-2 text-muted hover:bg-surface-3 hover:text-paper disabled:opacity-30" aria-label="Subir">
                        <ArrowUp className="size-4" />
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === draft.activities.length - 1} className="rounded-sm p-2 text-muted hover:bg-surface-3 hover:text-paper disabled:opacity-30" aria-label="Descer">
                        <ArrowDown className="size-4" />
                      </button>
                      <button type="button" onClick={() => set('activities', draft.activities.filter((_, j) => j !== i))} className="rounded-sm p-2 text-muted hover:bg-bad/15 hover:text-bad" aria-label="Apagar">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                  {a.type === 'streaming' && (
                    <Input value={a.url} onChange={(e) => setAct(i, 'url', e.target.value.trim())} placeholder="Link da live na Twitch ou no YouTube (sem link, aparece como Jogando)" />
                  )}
                  <p className="flex justify-between gap-3 text-xs text-muted">
                    <span className="truncate" translate="no">
                      Fica: <ActivityLine a={a.text.trim() ? a : null} vars={data.vars} />
                    </span>
                    <span className="font-mono">{a.text.length}/128</span>
                  </p>
                </div>
              ))}
            </div>
            <div>
              <span className="label mb-2 block text-muted">Variáveis (clique para pôr no texto que você está editando)</span>
              <div className="flex flex-wrap gap-1.5">
                {VARS.map((k) => (
                  <Chip key={k} disabled={!draft.activities.length} onClick={() => addVar(k)}>
                    <span className="font-mono">{`{${k}}`}</span>
                    <span className="font-normal text-muted" translate="no">
                      = {data.vars?.[k]}
                    </span>
                  </Chip>
                ))}
              </div>
            </div>
            <div className="space-y-3 border-t border-line pt-4">
              <Field inline label="Revezar as atividades" hint={draft.activities.length > 1 ? 'Troca de uma para a outra sozinho' : 'Adicione mais de uma atividade para revezar'}>
                <Toggle checked={draft.rotate} disabled={draft.activities.length < 2} onChange={(v) => set('rotate', v)} label="Revezar as atividades" />
              </Field>
              {draft.rotate && draft.activities.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-muted">Trocar a cada</span>
                  {INTERVALS.map((s) => (
                    <Chip key={s} on={draft.interval === s} onClick={() => set('interval', s)}>
                      {fmtSecs(s)}
                    </Chip>
                  ))}
                  <span className="ml-1 inline-flex items-center gap-2">
                    <span className="w-24">
                      <NumberInput className="!py-1.5" min={20} max={3600} value={draft.interval} onChange={(v) => set('interval', v)} aria-label="Segundos" />
                    </span>
                    <span className="text-xs text-muted">segundos (mínimo 20)</span>
                  </span>
                </div>
              )}
            </div>
          </Section>

          <Section title="Aviso temporário" description="Uma frase por algumas horas no lugar das atividades (manutenção, novidade, evento). Depois volta ao normal sozinho.">
            <TempBox temp={data.temp} vars={data.vars} onChange={setData} />
          </Section>
        </div>

        <Preview draft={draft} temp={data.temp} vars={data.vars} />
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => setDraft(structuredClone(data.settings))} />
    </div>
  );
}
