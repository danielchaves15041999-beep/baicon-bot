// Painel do dono → Atualizações: cada melhoria nova do bot vira um post no canal escolhido.
// As novidades do bot chegam sozinhas (bot/updates.json); o dono escreve as dele, edita (o post no
// Discord muda junto), envia e reenvia. Espelha bot/src/modules/updates.js.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ExternalLink, Eye, ImageIcon, Pencil, Plus, Rocket, Send, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useApp, useToast } from '../../lib/context.jsx';
import { Badge, Button, Empty, Field, Input, PageHeader, Section, Select, Textarea, Toggle, cx } from '../../components/ui.jsx';
import { DcBtn, DiscordMarkdown } from '../../components/PanelDesigner.jsx';
import { GuildProvider, SaveBar } from '../dashboard/GuildContext.jsx';
import { useAdminData, Loading, LoadError, Avatar, ConfirmButton, ago } from './AdminLayout.jsx';

// tipos de item: emoji, título no post, nome curto no editor
const KINDS = [
  ['novo', '✨', 'Novidades', 'Novidade'],
  ['melhoria', '⚡', 'Melhorias', 'Melhoria'],
  ['correcao', '🐛', 'Correções', 'Correção'],
];
const pad = (n) => String(n).padStart(2, '0');
const toDay = (ms) => {
  const d = new Date(ms ?? Date.now());
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const fmtDay = (ms) => new Date(ms ?? Date.now()).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
const isUrl = (u) => /^https:\/\/\S+$/i.test(String(u ?? '').trim());
const blank = () => ({ title: '', version: '', date: Date.now(), intro: '', items: [{ type: 'novo', text: '' }], image: '' });
const editable = (u) => ({ id: u.id, title: u.title, version: u.version ?? '', date: u.date, intro: u.intro ?? '', items: u.items.length ? u.items.map((i) => ({ ...i })) : [{ type: 'novo', text: '' }], image: u.image ?? '' });
const settingsOf = (s) => ({ guildId: s.guildId, channelId: s.channelId, roleId: s.roleId, auto: s.auto, crosspost: s.crosspost, siteButton: s.siteButton, inviteButton: s.inviteButton });

/** Texto do post como o bot monta (títulos das seções no idioma do site). */
function postParts(u) {
  const meta = [u.version?.trim() ? `v${u.version.trim().replace(/^v/i, '')}` : null, fmtDay(u.date)].filter(Boolean).join(' • ');
  const parts = [`## 🚀 ${u.title.trim() || 'Título da atualização'}\n-# ${meta}`];
  if (u.intro?.trim()) parts.push(u.intro.trim());
  for (const [type, emoji, label] of KINDS) {
    const items = u.items.filter((i) => i.type === type && i.text.trim());
    if (items.length) parts.push(`### ${emoji} ${label}\n${items.map((i) => `- ${i.text.trim()}`).join('\n')}`);
  }
  return parts;
}

/** Como o post aparece no Discord. */
function Preview({ u, settings, roles, botName }) {
  const role = roles.find((r) => r.id === settings.roleId);
  const ping = settings.roleId === 'everyone' || settings.roleId === 'here' ? `@${settings.roleId}` : role ? `@${role.name}` : null;
  const buttons = [settings.siteButton && { label: 'Abrir o site', emoji: '🌐', style: 'link', owner: true }, settings.inviteButton && { label: 'Adicionar o bot', emoji: '➕', style: 'link', owner: true }].filter(Boolean);
  return (
    <GuildProvider value={{ roles, channels: [] }}>
      <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
        <div className="flex gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-brand font-black text-ink">{(botName ?? 'B')[0]}</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white">
              <span translate="no">{botName ?? 'Baicon'}</span> <span className="ml-1 rounded-[3px] bg-[#5865f2] px-1 text-[10px] font-bold text-white">APP</span>
              <span className="ml-2 text-xs font-normal text-[#949ba4]">Hoje às 12:00</span>
            </p>
            {ping && (
              <p className="mt-1 text-sm">
                <span className="rounded-[3px] bg-[#5865f24d] px-0.5 font-medium text-[#c9cdfb]" translate="no">
                  {ping}
                </span>
              </p>
            )}
            <div className="mt-1.5 space-y-2 overflow-hidden rounded-lg bg-[#393a41]/60 p-4" style={{ borderLeft: '4px solid #d4ff3f' }}>
              {postParts(u).map((p, i) => (
                <DiscordMarkdown key={i} text={p} />
              ))}
              {isUrl(u.image) && <img src={u.image} alt="" className="max-h-72 w-full rounded-md object-cover" onError={(e) => (e.currentTarget.style.opacity = '0.2')} />}
              {buttons.length > 0 && (
                <>
                  <div className="my-1 h-px bg-[#3f4147]" />
                  <div className="flex flex-wrap gap-2">
                    {buttons.map((b) => (
                      <DcBtn key={b.label} b={b} />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </GuildProvider>
  );
}

/** Escrever ou editar uma atualização. */
function Editor({ draft, setDraft, limits, sent, busy, onSave, onCancel }) {
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const setItem = (i, k, v) => set('items', draft.items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const filled = draft.items.filter((i) => i.text.trim()).length;
  const ready = draft.title.trim() && (filled || draft.intro.trim());
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 rounded-md border border-brand/60 bg-bg/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="label font-bold text-brand">{draft.id ? 'Editando atualização' : 'Nova atualização'}</p>
        <button type="button" onClick={onCancel} className="rounded-sm p-1.5 text-muted hover:text-paper" aria-label="Fechar">
          <X className="size-4" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_10rem]">
        <Field label="Título">
          <Input value={draft.title} maxLength={limits.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Sorteios mais completos" />
        </Field>
        <Field label="Versão (opcional)">
          <Input value={draft.version} maxLength={20} onChange={(e) => set('version', e.target.value)} placeholder="1.4" className="font-mono" />
        </Field>
        <Field label="Data">
          <Input type="date" value={toDay(draft.date)} onChange={(e) => e.target.value && set('date', Date.parse(`${e.target.value}T12:00:00`))} className="font-mono" />
        </Field>
      </div>
      <Field label="Texto de abertura (opcional)" hint={`${draft.intro.length}/${limits.intro}`}>
        <Textarea rows={2} value={draft.intro} maxLength={limits.intro} onChange={(e) => set('intro', e.target.value)} placeholder="Uma frase curta contando o que mudou." />
      </Field>
      <div className="space-y-2">
        <span className="label block text-muted">
          O que mudou ({filled}/{limits.items})
        </span>
        <AnimatePresence initial={false}>
          {draft.items.map((it, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <div className="flex shrink-0 gap-1">
                {KINDS.map(([type, emoji, , short]) => (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={it.type === type}
                    onClick={() => setItem(i, 'type', type)}
                    className={cx('inline-flex h-10 items-center gap-1 rounded-sm border px-2 text-xs font-bold transition-colors', it.type === type ? 'border-brand bg-brand/10 text-paper' : 'border-line-2 text-muted hover:border-paper hover:text-paper')}
                  >
                    {emoji} <span className="hidden md:inline">{short}</span>
                  </button>
                ))}
              </div>
              <Input value={it.text} maxLength={limits.item} onChange={(e) => setItem(i, 'text', e.target.value)} placeholder="Ex.: /sorteio agora aceita vários ganhadores" />
              <button type="button" onClick={() => set('items', draft.items.filter((_, j) => j !== i))} disabled={draft.items.length === 1} className="shrink-0 rounded-sm p-2 text-muted hover:bg-bad/15 hover:text-bad disabled:opacity-30" aria-label="Tirar item">
                <Trash2 className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        <Button size="sm" variant="secondary" icon={Plus} disabled={draft.items.length >= limits.items} onClick={() => set('items', [...draft.items, { type: draft.items.at(-1)?.type ?? 'novo', text: '' }])}>
          Adicionar item
        </Button>
      </div>
      <Field label="Imagem (opcional)" hint="Link https de uma imagem (print da novidade, banner…)">
        <div className="flex items-center gap-2">
          <ImageIcon className="size-4 shrink-0 text-muted" />
          <Input value={draft.image} onChange={(e) => set('image', e.target.value.trim())} placeholder="https://…" />
        </div>
      </Field>
      {sent > 0 && <p className="text-xs text-soft">Já foi enviada: ao salvar, o post no Discord é atualizado junto (sem marcar ninguém de novo).</p>}
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <Button icon={Send} loading={busy === 'send'} disabled={!ready || !!busy} onClick={() => onSave(true)}>
          {draft.id && sent ? 'Salvar e enviar de novo' : 'Salvar e enviar'}
        </Button>
        <Button variant="secondary" loading={busy === 'save'} disabled={!ready || !!busy} onClick={() => onSave(false)}>
          Só salvar
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </motion.div>
  );
}

/** Uma atualização na lista. */
function UpdateRow({ u, active, onPreview, onEdit, onSend, onDelete, onRemoveCopy, sending, canSend }) {
  const last = u.sent?.at(-1);
  const count = (type) => u.items.filter((i) => i.type === type).length;
  return (
    <div className={cx('rounded-md border bg-bg/60 p-4 transition-colors', active ? 'border-paper' : 'border-line')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button type="button" onClick={onPreview} className="min-w-0 flex-1 text-left">
          <p className="flex flex-wrap items-center gap-2 font-bold">
            <span translate="no">{u.title}</span>
            {u.version && <Badge tone="muted">v{u.version}</Badge>}
            <Badge tone={u.source === 'bot' ? 'brand' : 'muted'}>{u.source === 'bot' ? 'do bot' : 'sua'}</Badge>
          </p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-muted">
            <span>{fmtDay(u.date)}</span>
            {KINDS.map(([type, emoji]) => (count(type) ? <span key={type}>{emoji} {count(type)}</span> : null))}
          </p>
        </button>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" icon={Eye} onClick={onPreview} aria-label="Ver prévia" />
          <Button size="sm" variant="secondary" icon={Pencil} onClick={onEdit}>
            Editar
          </Button>
          <Button size="sm" variant={last ? 'secondary' : 'primary'} icon={Send} loading={sending} disabled={!canSend} onClick={onSend}>
            {last ? 'Enviar de novo' : 'Enviar'}
          </Button>
          <ConfirmButton icon={Trash2} onConfirm={onDelete} confirm="Apagar da lista?">
            Apagar
          </ConfirmButton>
        </div>
      </div>
      <div className="mt-3 border-t border-line pt-3 text-xs">
        {last ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Badge tone="ok">enviada</Badge>
            <span className="text-soft">
              {ago(last.at)} em <b translate="no">#{last.channelName ?? 'canal apagado'}</b>
              {last.guildName && (
                <>
                  {' '}
                  (<span translate="no">{last.guildName}</span>)
                </>
              )}
              {last.crossposted && ' · publicada para quem segue'}
              {u.sent.length > 1 && ` · ${u.sent.length} envios`}
            </span>
            <a href={last.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-brand hover:underline">
              Ver no Discord <ExternalLink className="size-3" />
            </a>
            <ConfirmButton variant="ghost" onConfirm={() => onRemoveCopy(last.messageId)} confirm="Apagar o post?">
              Apagar do Discord
            </ConfirmButton>
          </div>
        ) : (
          <span className="inline-flex items-center gap-2 text-muted">
            <Badge tone="warn">não enviada</Badge> Ainda não foi para o canal.
          </span>
        )}
      </div>
    </div>
  );
}

export default function AdminUpdates() {
  const toast = useToast();
  const { info } = useApp();
  const { data, setData, error, reload } = useAdminData('/updates');
  const [draft, setDraft] = useState(null); // configurações "Onde mandar"
  const [opts, setOpts] = useState({ channels: [], roles: [] });
  const [edit, setEdit] = useState(null); // atualização sendo escrita/editada
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setDraft(settingsOf(data.settings));
    setOpts({ channels: data.channels, roles: data.roles });
  }, [data]);

  // trocou o servidor: busca os canais e cargos dele
  const guildId = draft?.guildId;
  useEffect(() => {
    if (!data || !guildId || guildId === data.settings.guildId) {
      if (data && guildId === data.settings.guildId) setOpts({ channels: data.channels, roles: data.roles });
      return;
    }
    let live = true;
    api(`/admin/updates/guild/${guildId}`)
      .then((r) => live && setOpts(r))
      .catch((err) => toast.error(err.message));
    return () => {
      live = false;
    };
  }, [guildId, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data || !draft) return <Loading />;

  const saved = settingsOf(data.settings);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const channel = opts.channels.find((c) => c.id === draft.channelId);
  const ready = !!(data.settings.guildId && data.settings.channelId);
  const guild = data.guilds.find((g) => g.id === data.settings.guildId);
  const savedChannel = data.channels.find((c) => c.id === data.settings.channelId);
  const shown = edit ?? data.updates.find((u) => u.id === selected) ?? data.updates[0] ?? null;

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const res = await fn();
      if (res) setData(res);
      if (ok) toast.ok(typeof ok === 'function' ? ok(res) : ok);
      return res;
    } catch (err) {
      toast.error(err.message);
      return null;
    } finally {
      setBusy(null);
    }
  };
  const saveSettings = async () => {
    setSaving(true);
    try {
      setData(await api('/admin/updates/settings', { method: 'PUT', body: draft }));
      toast.ok('Salvo! As próximas novidades vão para esse canal.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const saveUpdate = async (andSend) => {
    if (andSend && !ready) return toast.error('Escolha o servidor e o canal em "Onde mandar" e salve antes de enviar.');
    const res = await run(andSend ? 'send' : 'save', () => api('/admin/updates', { method: 'POST', body: { update: edit } }));
    if (!res) return;
    const up = res.updated;
    if (andSend) {
      const ok = await run('send', () => api(`/admin/updates/${res.saved}/send`, { method: 'POST' }), 'Enviada! Já está no canal.');
      if (!ok) return;
    } else if (up?.updated) toast.ok(`Salvo! O post no Discord foi atualizado (${up.updated}).`);
    else toast.ok('Atualização salva.');
    if (up?.failed?.length) toast.error(`Não consegui atualizar o post no Discord: ${up.failed[0]}`);
    setSelected(res.saved);
    setEdit(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Rocket}
        index="Painel do dono do bot"
        title="Atualizações"
        description="Toda melhoria nova do bot vira um post no canal que você escolher. As novidades do bot chegam aqui sozinhas e você também pode escrever as suas."
      />

      {data.error && (
        <div className="flex items-start gap-3 rounded-md border border-bad/50 bg-bad/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-bad" />
          <p>
            <b>Não consegui postar a última novidade</b> ({ago(data.error.at)}): {data.error.message}
          </p>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-5">
          <Section title="Onde mandar" description="O servidor e o canal que recebem as novidades.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Servidor">
                <Select
                  value={draft.guildId}
                  onChange={(v) => setDraft((d) => ({ ...d, guildId: v, channelId: '', roleId: '' }))}
                  options={[{ value: '', label: 'Escolha um servidor' }, ...data.guilds.map((g) => ({ value: g.id, label: g.name }))]}
                />
              </Field>
              <Field label="Canal">
                <Select
                  value={draft.channelId}
                  disabled={!draft.guildId}
                  onChange={(v) => set('channelId', v)}
                  options={[
                    { value: '', label: draft.guildId ? 'Escolha um canal' : 'Escolha o servidor primeiro' },
                    ...opts.channels.map((c) => ({ value: c.id, label: `#${c.name}${c.announcement ? ' 📣' : ''}${c.parent ? ` — ${c.parent}` : ''}${c.canSend ? '' : ' (sem permissão)'}` })),
                  ]}
                />
              </Field>
            </div>
            <Field label="Marcar no post" hint="Dica: crie um cargo tipo “Avisos de novidades” para quem quiser ser avisado.">
              <Select
                value={draft.roleId}
                disabled={!draft.guildId}
                onChange={(v) => set('roleId', v)}
                options={[{ value: '', label: 'Ninguém' }, { value: 'everyone', label: '@everyone' }, { value: 'here', label: '@here' }, ...opts.roles.map((r) => ({ value: r.id, label: `@${r.name}` }))]}
              />
            </Field>
            {channel && !channel.canSend && <p className="text-xs text-bad">O bot não tem permissão para mandar mensagens nesse canal.</p>}
            <div className="space-y-2">
              <Field inline label="Mandar sozinho quando tiver novidade" hint="Quando o bot recebe uma melhoria nova, posta no canal assim que liga (até 3 de uma vez).">
                <Toggle checked={draft.auto} onChange={(v) => set('auto', v)} label="Mandar sozinho" />
              </Field>
              <Field inline label="Publicar para quem segue o canal" hint={channel?.announcement ? 'Canal de anúncios: o post também chega nos servidores que seguem esse canal.' : 'Só funciona em canal de anúncios (📣).'}>
                <Toggle checked={draft.crosspost} disabled={!channel?.announcement} onChange={(v) => set('crosspost', v)} label="Publicar para quem segue" />
              </Field>
              <Field inline label="Botão “Abrir o site”">
                <Toggle checked={draft.siteButton} onChange={(v) => set('siteButton', v)} label="Botão do site" />
              </Field>
              <Field inline label="Botão “Adicionar o bot”">
                <Toggle checked={draft.inviteButton} onChange={(v) => set('inviteButton', v)} label="Botão de adicionar" />
              </Field>
            </div>
            {ready && !dirty && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-soft">
                <Avatar src={guild?.icon} name={guild?.name ?? ''} size={22} />
                Mandando em <b translate="no">#{savedChannel?.name ?? '?'}</b> de <b translate="no">{guild?.name ?? '?'}</b>
                {data.settings.auto ? <Badge tone="ok">automático</Badge> : <Badge tone="muted">só quando você enviar</Badge>}
              </p>
            )}
          </Section>

          <Section
            title="Atualizações"
            description="As do bot chegam sozinhas. Clique em uma para ver a prévia."
            action={
              !edit && (
                <Button size="sm" icon={Plus} disabled={data.updates.length >= data.limits.updates} onClick={() => setEdit(blank())}>
                  Escrever novidade
                </Button>
              )
            }
          >
            <AnimatePresence>
              {edit && (
                <Editor
                  draft={edit}
                  setDraft={setEdit}
                  limits={data.limits}
                  sent={data.updates.find((u) => u.id === edit.id)?.sent?.length ?? 0}
                  busy={busy === 'send' || busy === 'save' ? busy : null}
                  onSave={saveUpdate}
                  onCancel={() => setEdit(null)}
                />
              )}
            </AnimatePresence>
            {!ready && <p className="text-sm text-warn">Escolha o servidor e o canal em “Onde mandar” para poder enviar.</p>}
            {!data.updates.length && !edit && (
              <Empty icon={Rocket} title="Nenhuma atualização ainda">
                As melhorias do bot aparecem aqui sozinhas. Você também pode escrever uma.
              </Empty>
            )}
            <div className="space-y-3">
              {data.updates.map((u) => (
                <UpdateRow
                  key={u.id}
                  u={u}
                  active={!edit && shown?.id === u.id}
                  canSend={ready && !dirty}
                  sending={busy === `send:${u.id}`}
                  onPreview={() => setSelected(u.id)}
                  onEdit={() => {
                    setSelected(u.id);
                    setEdit(editable(u));
                  }}
                  onSend={() => run(`send:${u.id}`, () => api(`/admin/updates/${u.id}/send`, { method: 'POST' }), 'Enviada! Já está no canal.')}
                  onDelete={() => run(`del:${u.id}`, () => api(`/admin/updates/${u.id}`, { method: 'DELETE' }), 'Atualização apagada da lista.')}
                  onRemoveCopy={(mid) => run(`copy:${u.id}`, () => api(`/admin/updates/${u.id}/copies/${mid}`, { method: 'DELETE' }), 'Post apagado do Discord.')}
                />
              ))}
            </div>
          </Section>
        </div>

        <div className="space-y-2 xl:sticky xl:top-24 xl:self-start">
          <p className="label text-muted">{edit ? 'Prévia do que você está escrevendo' : 'Prévia no Discord'}</p>
          {shown ? <Preview u={shown} settings={draft} roles={opts.roles} botName={info?.name} /> : <Empty icon={Eye} title="Sem prévia">Escreva uma novidade para ver como fica.</Empty>}
        </div>
      </div>

      <SaveBar dirty={dirty} saving={saving} onSave={saveSettings} onReset={() => setDraft(saved)} />
    </div>
  );
}
