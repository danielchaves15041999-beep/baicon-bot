// Cidade RP: para quem é dono de cidade FiveM. O servidor conversa com o bot pelo recurso "baicon" (baixado aqui):
// quem pode entrar, whitelist com perguntas, banimentos, status ao vivo, horas, logs do servidor e cargos que viram
// grupos no jogo. Só aparece quando o dono do bot libera o recurso "cidade" para o servidor (painel do dono).
// Os padrões do visual espelham bot/src/db/defaults.js → cidade.look.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Building2, Download, KeyRound, Copy, Eye, EyeOff, RefreshCw, Send, Wifi, WifiOff, Wrench, Megaphone, UserX, Plus, Trash2, ArrowUp, ArrowDown, Check, X,
  ChevronDown, Gavel, Users, ShieldCheck, ClipboardCheck, RadioTower, Terminal, Search, Trophy, Server, Clock, CircleAlert, UserCheck,
} from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RolePicker, RoleSinglePicker, MemberPicker, MemberAvatar } from '../../components/pickers.jsx';
import { Choice, Chip } from '../../components/choices.jsx';
import { Badge, Button, ColorInput, Empty, Field, Input, NumberInput, PageHeader, Section, Tabs, Textarea, Toggle, cx } from '../../components/ui.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { DiscordMarkdown, LAYOUT_DEFAULT } from '../../components/PanelDesigner.jsx';
import { DiscordCard, LookSection, useLook } from './FiveMLook.jsx';
import { useToast } from '../../lib/context.jsx';
import { api } from '../../lib/api.js';

// ── visual (cards V2, botões e emojis) ──
const CIDADE_LOOK = {
  cards: {
    status: { emoji: '🌆', title: '', text: '', color: '', image: '', layout: { ...LAYOUT_DEFAULT, imagePos: 'end', buttonPos: 'bottom' } },
    whitelist: { emoji: '📝', title: 'Whitelist', text: 'Quer morar na cidade? Clique em **Fazer whitelist** e responda as perguntas. A equipe analisa e te avisa por DM.', color: '', image: '', layout: { ...LAYOUT_DEFAULT } },
    wlReview: { emoji: '📝', title: 'Nova whitelist', text: '', color: '' },
    wlApproved: { emoji: '✅', title: 'Whitelist aprovada', text: '', color: '' },
    wlRefused: { emoji: '❌', title: 'Whitelist recusada', text: '', color: '' },
    online: { emoji: '🟢', title: 'A cidade está online!', text: 'Pode entrar.', color: '' },
    offline: { emoji: '🔴', title: 'A cidade caiu', text: 'Avisamos quando voltar.', color: '' },
    maintenance: { emoji: '🛠️', title: 'Cidade em manutenção', text: '', color: '' },
    restart: { emoji: '🔄', title: 'Reinício da cidade', text: 'A cidade reinicia {quando}. Guarde o carro e saia em segurança.', color: '' },
    announce: { emoji: '📢', title: 'Aviso da cidade', text: '', color: '' },
    ban: { emoji: '🔨', title: 'Banimento', text: '', color: '' },
    player: { emoji: '🪪', title: 'Jogador', text: '', color: '' },
    ranking: { emoji: '🏆', title: 'Mais horas na cidade', text: '', color: '' },
    join: { emoji: '📥', title: 'Entrou na cidade', text: '', color: '' },
    leave: { emoji: '📤', title: 'Saiu da cidade', text: '', color: '' },
    denied: { emoji: '⛔', title: 'Entrada barrada', text: '', color: '' },
  },
  buttons: {
    connect: { label: 'Conectar', emoji: '🎮', style: 'link' },
    refresh: { label: 'Atualizar', emoji: '🔄', style: 'secondary' },
    players: { label: 'Quem está online', emoji: '👥', style: 'secondary' },
    wlStart: { label: 'Fazer whitelist', emoji: '📝', style: 'success' },
    wlStatus: { label: 'Minha whitelist', emoji: '🔎', style: 'secondary' },
    wlNext: { label: 'Continuar', emoji: '➡️', style: 'primary' },
    approve: { label: 'Aprovar', emoji: 'bc:ok', style: 'success' },
    refuse: { label: 'Recusar', emoji: 'bc:cancel', style: 'danger' },
  },
  emojis: {
    online: '🟢', offline: '🔴', maintenance: '🛠️', players: '👥', hours: '⏱️',
    correct: '✅', wrong: '❌', pending: '🕐', medal1: '🥇', medal2: '🥈', medal3: '🥉',
  },
};
const CIDADE_SPEC = {
  defaults: CIDADE_LOOK,
  system: 'fivem',
  btnInfo: {
    connect: 'Link para entrar na cidade (painel de status)',
    refresh: 'Atualizar o painel de status',
    players: 'Lista de quem está na cidade (só quem clicou vê)',
    wlStart: 'Começar a whitelist (painel)',
    wlStatus: 'Ver como está a própria whitelist (painel)',
    wlNext: 'Ir para a próxima parte das perguntas',
    approve: 'Aprovar a whitelist (ficha da equipe)',
    refuse: 'Recusar a whitelist (pede o motivo)',
  },
  emojiInfo: {
    online: ['Cidade online', 'Painel de status e aviso de quando abre'],
    offline: ['Cidade offline', 'Painel de status e aviso de quando cai'],
    maintenance: ['Manutenção', 'Painel de status durante a manutenção'],
    players: ['Jogadores', 'Lista de quem está na cidade'],
    hours: ['Horas', 'Ficha do jogador e ranking'],
    correct: ['Resposta certa / aprovada', 'Ficha da whitelist e /cidade jogador'],
    wrong: ['Resposta errada / recusada', 'Ficha da whitelist e /cidade jogador'],
    pending: ['Em análise', 'Whitelist esperando a equipe'],
    medal1: ['1º lugar', 'Vazio = mostra “1.”'],
    medal2: ['2º lugar', 'Vazio = mostra “2.”'],
    medal3: ['3º lugar', 'Vazio = mostra “3.”'],
  },
};
const LOOK_NOTE = 'Salve e o bot atualiza os painéis publicados sozinho. Avisos e fichas já mandados mudam só nas próximas mensagens.';

// ── utilidades ──
const OK = '#22c55e';
const BAD = '#ef4444';
const WARN = '#f59e0b';
const num = (n) => Number(n || 0).toLocaleString('pt-BR');
const fmtH = (sec) => `${Math.floor((sec || 0) / 3600)}h ${String(Math.floor(((sec || 0) % 3600) / 60)).padStart(2, '0')}m`;
const dmh = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const hm = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const ago = (ms) => {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} d`;
};
const inTime = (ms) => {
  const m = Math.max(0, Math.round((ms - Date.now()) / 60_000));
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
  return `${Math.round(m / 1440)} dias`;
};
const fill = (t, vars) => String(t ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const bar = (v, max, size = 14) => {
  const f = max > 0 ? Math.round(Math.min(1, Math.max(0, v / max)) * size) : 0;
  return '▰'.repeat(f) + '▱'.repeat(size - f);
};
const G = ({ v, size = 16 }) => (v ? <EmojiGlyph value={v} size={size} /> : null);
const cleanKey = (v, max = 20) => String(v ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, max);
const groupName = (v) => String(v ?? '').trim().replace(/^group\./i, '');
const validGroup = (v) => /^[A-Za-z0-9_.-]{1,40}$/.test(groupName(v));
const DEMO_NAMES = ['Caio Prado', 'Lia Moreira', 'Rafa Tanaka', 'Duda Lins', 'Beto Silva', 'Nina Rocha'];

/** Perguntas do jeito que o bot usa (mesma regra de bot/src/modules/rpcity.js → questionsOf). */
function normQuestions(list) {
  const seen = new Set();
  return (list ?? [])
    .filter((q) => String(q.label ?? '').trim())
    .slice(0, 25)
    .map((q, i) => {
      let id = cleanKey(q.id) || `q${i + 1}`;
      while (seen.has(id)) id = `${id}_${i + 1}`;
      seen.add(id);
      const kept = (q.options ?? []).map((o, j) => [String(o).trim(), j]).filter(([o]) => o).slice(0, 10);
      const options = kept.map(([o]) => o);
      const type = q.type === 'choice' && options.length >= 2 ? 'choice' : q.type === 'long' ? 'long' : 'short';
      return { ...q, id, type, options, label: String(q.label).trim(), correct: type === 'choice' && q.correct >= 0 ? kept.findIndex(([, j]) => j === Math.floor(q.correct)) : -1 };
    });
}

/** Números ao vivo da cidade (status, recurso, fichas, banimentos, ranking). poll = recarrega a cada X ms. */
function useCity(poll = 0) {
  const { guild } = useGuild();
  const [data, setData] = useState(null);
  const reload = useCallback(
    () =>
      api(`/guilds/${guild.id}/cidade`)
        .then(setData)
        .catch((err) => setData((d) => (d && !d.error ? d : { error: err.message }))),
    [guild.id],
  );
  useEffect(() => {
    reload();
    if (!poll) return undefined;
    const t = setInterval(() => document.visibilityState === 'visible' && reload(), poll);
    return () => clearInterval(t);
  }, [reload, poll]);
  return { data: data && !data.error ? data : null, error: data?.error ?? null, loading: data === null, reload };
}

/** Chama uma rota da cidade com aviso de sucesso/erro e recarrega os números. */
function useCall(reload) {
  const { guild } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const call = useCallback(
    async (key, path, { method = 'POST', body, ok } = {}) => {
      setBusy(key);
      try {
        const r = await api(`/guilds/${guild.id}/cidade${path}`, { method, body });
        if (ok) toast.ok(typeof ok === 'function' ? ok(r) : ok);
        for (const w of r?.warn ?? []) toast.error(w);
        reload?.();
        return r ?? {};
      } catch (err) {
        toast.error(err.message);
        return null;
      } finally {
        setBusy(null);
      }
    },
    [guild.id, toast, reload],
  );
  return { busy, call };
}

// ── peças ──
function Stat({ label, value, hint, tone }) {
  return (
    <div className="rounded-md border border-line bg-bg/60 p-4">
      <p className="label text-muted">{label}</p>
      <p className={cx('display mt-2 truncate text-3xl', tone)}>{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Sub({ children, className }) {
  return <p className={cx('label border-t border-line pt-4 text-muted', className)}>{children}</p>;
}

function Vars({ list }) {
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {list.map(([v, what]) => (
        <span key={v} title={what} className="rounded-sm border border-line-2 px-1.5 py-0.5 font-mono text-[11px] text-soft">
          <span translate="no">{`{${v}}`}</span>
          <span className="ml-1 font-sans text-muted">{what}</span>
        </span>
      ))}
    </span>
  );
}

function IconBtn({ icon: Icon, label, onClick, disabled, danger }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cx('grid size-8 shrink-0 place-items-center rounded-sm border border-line-2 text-muted transition-colors disabled:opacity-30', danger ? 'hover:border-bad hover:text-bad' : 'hover:border-paper hover:text-paper')}
    >
      <Icon className="size-4" />
    </button>
  );
}

/** Botão que pede um segundo clique para confirmar. */
function Confirm({ children, confirm = 'Clique de novo para confirmar', onConfirm, icon, variant = 'danger', size = 'sm', disabled, loading }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      size={size}
      variant={armed ? 'danger' : variant}
      icon={icon}
      loading={loading}
      disabled={disabled}
      onClick={async () => {
        if (!armed) return setArmed(true);
        setArmed(false);
        await onConfirm();
      }}
    >
      {armed ? confirm : children}
    </Button>
  );
}

function UserChip({ id, users, name, size = 24 }) {
  const u = id ? users?.[id] : null;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <MemberAvatar member={u ?? { name: name || '?' }} size={size} />
      <span className="min-w-0 truncate text-sm font-bold">{u?.name ?? name ?? (id ? `Usuário ${id.slice(-4)}` : 'Sem Discord')}</span>
    </span>
  );
}

function LoadState({ live }) {
  if (live.error)
    return (
      <Empty icon={CircleAlert} title="Não consegui carregar a cidade">
        <p>{live.error}</p>
        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={live.reload} className="mt-4">
          Tentar de novo
        </Button>
      </Empty>
    );
  return <p className="py-6 text-center text-sm text-muted">Carregando a cidade…</p>;
}

/** "Publicar painel" (o canal vem da configuração salva). */
function CityPublish({ kind, channelId, dirty, live, cmd }) {
  const { channels } = useGuild();
  const { busy, call } = useCall(live.reload);
  const pub = live.data?.panels?.[kind];
  const chName = (id) => channels.find((c) => c.id === id)?.name;
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
      <Button icon={Send} size="sm" loading={busy === 'pub'} disabled={!channelId || dirty} onClick={() => call('pub', '/panel', { body: { kind }, ok: `Painel publicado em #${chName(channelId) ?? 'canal'}!` })}>
        {pub ? 'Publicar de novo' : 'Publicar painel'}
      </Button>
      <span className="flex-1 text-xs text-muted">
        {dirty ? 'Salve antes de publicar.' : !channelId ? 'Escolha o canal e salve.' : pub ? `No ar em #${chName(pub.channelId) ?? 'canal'}. Ele se atualiza sozinho.` : `Ou use ${cmd} no canal que quiser.`}
      </span>
    </div>
  );
}

/** Estado da cidade agora (badge). */
function cityState(st) {
  if (!st || st.source === 'none') return ['Sem conexão', 'muted', 'text-muted'];
  if (!st.online) return ['Offline', 'bad', 'text-bad'];
  if (st.maintenance) return ['Manutenção', 'warn', 'text-warn'];
  return ['Online', 'ok', 'text-ok'];
}

function NeedsMode({ mode, want, children }) {
  const { guild } = useGuild();
  if (mode === want) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-warn/50 bg-warn/5 px-4 py-3 text-sm">
      <CircleAlert className="size-4 shrink-0 text-warn" />
      <span className="min-w-0 flex-1">{children}</span>
      <Button as={Link} to={`/dashboard/${guild.id}/cidade-entrada`} size="sm" variant="secondary">
        Quem pode entrar
      </Button>
    </div>
  );
}

// ════════════════════════ 1. Conexão e ao vivo ════════════════════════
export function CidadeConexao() {
  const s = useSection('cidade');
  const d = s.draft;
  const live = useCity(15_000);
  const o = live.data;
  const st = o?.status;
  const [label, , tone] = cityState(st);
  return (
    <div className="space-y-5">
      <PageHeader icon={Building2} title="Cidade RP" description="Liga o seu servidor FiveM ao bot: quem pode entrar, whitelist, banimentos, status ao vivo, horas, logs e cargos que viram grupos no jogo. Tudo passa pelo recurso baicon, que você baixa aqui.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar a Cidade RP" />
      </PageHeader>
      {!d.enabled && (
        <p className="rounded-md border border-line-2 px-4 py-3 text-sm text-muted">
          Desligada: o recurso deixa todo mundo entrar e o bot para de mexer na cidade (nada é apagado). Ligue e salve para voltar.
        </p>
      )}

      {o ? (
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Stat label="Cidade" value={label} tone={tone} hint={st.source === 'resource' ? `pelo recurso · ${o.resource.lastBeat ? `há ${ago(o.resource.lastBeat)}` : ''}` : st.source === 'public' ? 'pela lista pública do FiveM' : 'instale o recurso abaixo'} />
          <Stat label="Na cidade" value={st.online ? `${num(st.players)}${st.max ? `/${num(st.max)}` : ''}` : '—'} hint={st.online && st.max ? bar(st.players, st.max, 12) : 'jogadores agora'} />
          <Stat label="Entraram hoje" value={num(o.today.joins)} hint={`pico de ${num(o.today.peak)} ao mesmo tempo`} />
          <Stat label="Barrados hoje" value={num(o.today.denied)} hint="sem acesso, banidos ou cidade cheia" tone={o.today.denied ? 'text-warn' : undefined} />
          <Stat label="Próximo reinício" value={o.nextRestart ? hm(o.nextRestart) : '—'} hint={o.nextRestart ? `em ${inTime(o.nextRestart)}` : 'nenhum horário (Status e avisos)'} />
        </div>
      ) : (
        <LoadState live={live} />
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <ResourceSection o={o} live={live} />
        <Section title="Dados da cidade">
          <Field label="Nome da cidade" hint="Vazio = o nome que o servidor FiveM manda. Vai nos painéis e mensagens como {cidade}.">
            <Input value={d.name} maxLength={80} onChange={(e) => s.set('name', e.target.value)} placeholder={st?.name || 'Ex.: Cidade Alta RP'} />
          </Field>
          <AddressField s={s} />
          <Field label="Link do botão Conectar" hint="Vazio = usa o link do cfx.re do endereço acima.">
            <Input value={d.connectUrl} onChange={(e) => s.set('connectUrl', e.target.value.trim().slice(0, 200))} placeholder="https://cfx.re/join/abc123" />
          </Field>
          <Field label="Equipe da cidade" hint="Analisa whitelist, bane, expulsa, manda avisos e liga a manutenção (pelo Discord). A administração do servidor sempre pode.">
            <RolePicker value={d.staffRoles} onChange={(v) => s.set('staffRoles', v)} />
          </Field>
          <Field label="Log da cidade" hint="Whitelist, banimentos, expulsões, manutenção e entradas barradas (quando não tiverem canal próprio).">
            <ChannelPicker value={d.logChannelId} onChange={(v) => s.set('logChannelId', v)} placeholder="Sem log" />
          </Field>
        </Section>
      </div>

      <OnlinePlayers o={o} live={live} />

      <div className="grid gap-5 lg:grid-cols-2">
        <MaintenanceBox s={s} live={live} />
        <AnnounceBox o={o} live={live} />
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

function AddressField({ s }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/cidade/test`, { method: 'POST', body: { address: s.draft.address } });
      setTest(r.status);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Field label="Endereço da cidade" hint="Código do cfx.re (ex.: cfx.re/join/abc123 ou abc123) ou IP:porta. Faz o botão Conectar e mostra o status mesmo sem o recurso.">
      <div className="flex gap-2">
        <Input value={s.draft.address} onChange={(e) => s.set('address', e.target.value.trim().slice(0, 120))} placeholder="cfx.re/join/abc123" />
        <Button variant="secondary" icon={RefreshCw} loading={busy} disabled={!s.draft.address} onClick={run}>
          Testar
        </Button>
      </div>
      {test && (
        <span className={cx('mt-2 flex items-center gap-2 rounded-md border px-3 py-2 text-sm', test.online ? 'border-ok/50 bg-ok/5' : 'border-bad/50 bg-bad/5')}>
          {test.online ? <Wifi className="size-4 text-ok" /> : <WifiOff className="size-4 text-bad" />}
          <b>{test.online ? 'Encontrei a cidade' : 'Não encontrei'}</b>
          <span className="min-w-0 flex-1 truncate text-muted">{test.online ? `${test.name || ''} · ${num(test.players)}${test.max ? `/${num(test.max)}` : ''} jogadores` : test.error}</span>
        </span>
      )}
    </Field>
  );
}

function ResourceSection({ o, live }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [token, setToken] = useState(null);
  const [busy, setBusy] = useState(null);
  const r = o?.resource;
  const can = o?.canToken;
  const state = !r ? null : r.online ? 'on' : r.installed ? 'lost' : 'none';
  const wrap = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };
  const reveal = () =>
    token
      ? setToken(null)
      : wrap('show', async () => {
          const x = await api(`/guilds/${guild.id}/cidade/token`);
          setToken(x.token);
          live.reload();
        });
  const rotate = () =>
    wrap('rotate', async () => {
      const x = await api(`/guilds/${guild.id}/cidade/token`, { method: 'POST' });
      setToken(x.token);
      live.reload();
      toast.ok('Chave nova gerada. Baixe o recurso de novo (ou troque a chave no config.lua) e reinicie o recurso.');
    });
  const download = () =>
    wrap('zip', async () => {
      const res = await fetch(`/api/guilds/${guild.id}/cidade/resource.zip`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Erro ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'baicon.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      live.reload();
    });
  const copy = (text, what) => navigator.clipboard?.writeText(text).then(() => toast.ok(`${what} copiado!`), () => toast.error('Não consegui copiar.'));
  const cfg = 'ensure baicon\nadd_ace resource.baicon command.add_principal allow\nadd_ace resource.baicon command.remove_principal allow';

  return (
    <Section title="Conexão com o servidor" description="O recurso baicon roda no seu servidor e conversa com o bot a cada 15 segundos.">
      {r && (
        <div className={cx('flex items-center gap-3 rounded-md border p-3.5', state === 'on' ? 'border-ok/50 bg-ok/5' : state === 'lost' ? 'border-bad/50 bg-bad/5' : 'border-line-2')}>
          {state === 'on' ? <Wifi className="size-5 shrink-0 text-ok" /> : state === 'lost' ? <WifiOff className="size-5 shrink-0 text-bad" /> : <Server className="size-5 shrink-0 text-muted" />}
          <div className="min-w-0 flex-1">
            <p className="font-bold">{state === 'on' ? 'Recurso conectado' : state === 'lost' ? 'O servidor parou de responder' : 'Recurso ainda não instalado'}</p>
            <p className="truncate text-xs text-muted">
              {state === 'on'
                ? `Último sinal há ${ago(r.lastBeat)}${r.version ? ` · versão ${r.version}` : ''}${r.startedAt ? ` · servidor ligado há ${ago(r.startedAt)}` : ''}`
                : state === 'lost'
                  ? `Último sinal há ${ago(r.lastBeat)}. A cidade caiu ou o recurso foi parado.`
                  : 'Siga os passos abaixo. Assim que o servidor ligar com o recurso, aparece aqui.'}
            </p>
          </div>
          {r.queued > 0 && <Badge tone="warn">{r.queued} na fila</Badge>}
        </div>
      )}

      <ol className="space-y-3 text-sm">
        <li className="flex gap-3">
          <span className="font-mono text-xs text-brand">01</span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">Baixe o recurso</p>
            <p className="text-xs text-muted">Já vem com o endereço e a chave da sua cidade no config.lua.</p>
            {can ? (
              <Button size="sm" icon={Download} loading={busy === 'zip'} onClick={download} className="mt-2">
                Baixar baicon.zip
              </Button>
            ) : (
              <p className="mt-1 text-xs text-warn">Só o dono do servidor (ou quem tem acesso a tudo no painel) baixa o recurso, porque ele leva a chave.</p>
            )}
          </div>
        </li>
        <li className="flex gap-3">
          <span className="font-mono text-xs text-brand">02</span>
          <div>
            <p className="font-bold">Coloque a pasta baicon em resources</p>
            <p className="text-xs text-muted">Descompacte e copie a pasta inteira para a pasta resources do servidor.</p>
          </div>
        </li>
        <li className="flex gap-3">
          <span className="font-mono text-xs text-brand">03</span>
          <div className="min-w-0 flex-1">
            <p className="font-bold">Adicione no server.cfg</p>
            <div className="mt-2 flex items-start gap-2 rounded-md border border-line bg-bg p-2.5">
              <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-soft" translate="no">{cfg}</pre>
              <IconBtn icon={Copy} label="Copiar" onClick={() => copy(cfg, 'Texto')} />
            </div>
            <p className="mt-1 text-xs text-muted">As linhas add_ace deixam o recurso dar os grupos dos cargos (Quem pode entrar → Cargos viram grupos).</p>
          </div>
        </li>
        <li className="flex gap-3">
          <span className="font-mono text-xs text-brand">04</span>
          <div>
            <p className="font-bold">Reinicie o servidor</p>
            <p className="text-xs text-muted">O console mostra “[baicon] Conectado ao Baicon” e esta página fica verde. Digite baicon no console para ver o estado.</p>
          </div>
        </li>
      </ol>

      {can && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="label flex items-center gap-2 text-muted">
            <KeyRound className="size-3.5" /> Chave da cidade
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-bg px-3 py-2 font-mono text-xs" translate="no">
              {token ?? o?.token?.preview ?? 'Ainda não gerada (sai junto com o recurso)'}
            </code>
            <IconBtn icon={token ? EyeOff : Eye} label={token ? 'Esconder' : 'Mostrar a chave inteira'} onClick={reveal} />
            {token && <IconBtn icon={Copy} label="Copiar chave" onClick={() => copy(token, 'Chave')} />}
            <Confirm icon={RefreshCw} variant="secondary" loading={busy === 'rotate'} confirm="Confirmar: a atual para na hora" onConfirm={rotate}>
              Gerar nova
            </Confirm>
          </div>
          <p className="text-xs text-muted">
            Não mostre a chave para ninguém. Vazou? Gere uma nova: a antiga para de funcionar na hora e o servidor só volta com a chave nova.
            {o?.token?.at ? ` Criada em ${dmh(o.token.at)}.` : ''}
          </p>
          <p className="text-xs text-muted">
            Endereço que o recurso chama: <span className="font-mono text-soft" translate="no">{o?.endpoint}</span>
          </p>
        </div>
      )}
    </Section>
  );
}

function OnlinePlayers({ o, live }) {
  const { busy, call } = useCall(live.reload);
  const [q, setQ] = useState('');
  const [kick, setKick] = useState(null); // { src, reason }
  const st = o?.status;
  const list = st?.list ?? [];
  const shown = q.trim() ? list.filter((p) => `${p.src ?? ''} ${p.name} ${o.users?.[p.discord]?.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : list;
  const resource = st?.source === 'resource';
  return (
    <Section
      title="Na cidade agora"
      description={resource ? 'Atualiza sozinho a cada 15 segundos. Expulsar tira a pessoa do jogo na hora (ela pode voltar).' : 'Com o recurso instalado aparece o ID, o Discord, o ping e quanto tempo cada um está na cidade.'}
      action={
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={live.reload}>
          Atualizar
        </Button>
      }
    >
      {!o ? null : !st.online ? (
        <p className="text-sm text-muted">{st.source === 'none' ? 'Sem conexão com a cidade ainda.' : 'A cidade está offline.'}</p>
      ) : !list.length ? (
        <p className="text-sm text-muted">Ninguém na cidade agora.</p>
      ) : (
        <>
          {list.length > 8 && (
            <div className="flex h-10 items-center gap-2 rounded-md border border-line-2 bg-bg px-3">
              <Search className="size-4 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por ID, nome ou Discord…" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60" />
            </div>
          )}
          <div className="max-h-[420px] divide-y divide-line overflow-y-auto rounded-md border border-line">
            {shown.map((p, i) => (
              <div key={p.src ?? `${p.name}-${i}`} className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  {p.src != null && <span className="w-10 font-mono text-xs text-brand">#{p.src}</span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold" translate="no">
                      {p.name}
                    </span>
                    {p.discord && <span className="block truncate text-xs text-muted">{o.users?.[p.discord]?.name ?? p.discord}</span>}
                  </span>
                  {p.groups?.length > 0 && (
                    <span className="hidden gap-1 sm:flex">
                      {p.groups.slice(0, 3).map((g) => (
                        <Badge key={g} tone="muted">
                          {g.replace(/^group\./, '')}
                        </Badge>
                      ))}
                    </span>
                  )}
                  {p.joinedAt && <span className="font-mono text-xs text-muted">{fmtH(Math.floor((Date.now() - p.joinedAt) / 1000))}</span>}
                  {p.ping != null && <span className="w-14 text-right font-mono text-xs text-muted">{p.ping}ms</span>}
                  {resource && p.src != null && <IconBtn icon={UserX} label="Expulsar" danger onClick={() => setKick(kick?.src === p.src ? null : { src: p.src, reason: '' })} />}
                </div>
                {kick?.src === p.src && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input value={kick.reason} maxLength={200} onChange={(e) => setKick({ ...kick, reason: e.target.value })} placeholder="Motivo (aparece para a pessoa)" className="!h-9 !py-1.5 min-w-0 flex-1" />
                    <Button
                      size="sm"
                      variant="danger"
                      icon={UserX}
                      loading={busy === 'kick'}
                      onClick={async () => {
                        if (await call('kick', '/kick', { body: { src: p.src, reason: kick.reason }, ok: `${p.name} vai ser expulso em até 15 segundos.` })) setKick(null);
                      }}
                    >
                      Expulsar
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {st.source === 'public' && <p className="text-xs text-muted">Sem o recurso, a lista vem do FiveM (só nomes, a cada {Math.max(1, 3)} min).</p>}
        </>
      )}
    </Section>
  );
}

function MaintenanceBox({ s, live }) {
  const { config, setConfig } = useGuild();
  const toast = useToast();
  const { busy, call } = useCall(live.reload);
  const on = !!config.cidade?.access?.maintenance;
  const [reason, setReason] = useState('');
  const [kick, setKick] = useState(true);
  const toggle = async () => {
    const r = await call('mnt', '/maintenance', { body: { on: !on, kick, reason } });
    if (!r) return;
    setConfig({ ...config, cidade: r.config });
    toast.ok(on ? 'Manutenção desligada. A cidade está aberta.' : `Manutenção ligada${r.kicked ? ` · ${r.kicked} pessoa(s) saindo da cidade` : ''}.`);
    setReason('');
  };
  return (
    <Section title="Manutenção" description="Fecha a cidade para todo mundo menos a equipe (se a equipe puder entrar, em Quem pode entrar). Avisa no Discord e dentro do jogo.">
      <div className={cx('flex items-center gap-3 rounded-md border p-3.5', on ? 'border-warn/50 bg-warn/5' : 'border-line')}>
        <Wrench className={cx('size-5', on ? 'text-warn' : 'text-muted')} />
        <p className="flex-1 font-bold">{on ? 'Cidade em manutenção' : 'Cidade aberta'}</p>
        <Badge tone={on ? 'warn' : 'ok'}>{on ? 'fechada' : 'aberta'}</Badge>
      </div>
      {!on && (
        <>
          <Field label="Motivo (opcional)" hint="Vai no aviso do Discord.">
            <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: atualização da cidade, volta às 20h" />
          </Field>
          <Field inline label="Tirar quem está na cidade" hint="Expulsa todo mundo menos a equipe, com o texto de manutenção.">
            <Toggle checked={kick} onChange={setKick} />
          </Field>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button icon={Wrench} variant={on ? 'primary' : 'secondary'} loading={busy === 'mnt'} disabled={s.dirty} onClick={toggle}>
          {on ? 'Abrir a cidade' : 'Ligar manutenção'}
        </Button>
        {s.dirty && <span className="text-xs text-muted">Salve ou descarte as alterações antes.</span>}
      </div>
      <p className="text-xs text-muted">Também dá pelo Discord: /cidade manutencao. O texto de quem tenta entrar fica em Quem pode entrar.</p>
    </Section>
  );
}

function AnnounceBox({ o, live }) {
  const { busy, call } = useCall(live.reload);
  const [a, setA] = useState({ title: '', text: '', channelId: null, game: true });
  const online = o?.resource?.online;
  const send = async () => {
    const r = await call('ann', '/announce', { body: a, ok: 'Aviso mandado!' });
    if (r) setA({ ...a, title: '', text: '' });
  };
  return (
    <Section title="Aviso para a cidade" description="Manda no canal escolhido e aparece na tela de quem está jogando (chat e notificação).">
      <Field label="Título (opcional)">
        <Input value={a.title} maxLength={80} onChange={(e) => setA({ ...a, title: e.target.value })} placeholder="Aviso da cidade" />
      </Field>
      <Field label="Mensagem">
        <Textarea rows={3} value={a.text} maxLength={1500} onChange={(e) => setA({ ...a, text: e.target.value })} placeholder="Ex.: Evento na praça às 21h! Todo mundo convidado." />
      </Field>
      <Field label="Canal" hint="Vazio = canal de avisos da cidade (Status e avisos).">
        <ChannelPicker value={a.channelId} onChange={(v) => setA({ ...a, channelId: v })} placeholder="Canal de avisos" />
      </Field>
      <Field inline label="Mostrar dentro do jogo" hint={online ? 'Aparece para todo mundo na cidade.' : 'Precisa do recurso conectado.'}>
        <Toggle checked={a.game} onChange={(v) => setA({ ...a, game: v })} />
      </Field>
      <Button icon={Megaphone} loading={busy === 'ann'} disabled={!a.text.trim()} onClick={send}>
        Mandar aviso
      </Button>
    </Section>
  );
}

// ════════════════════════ 2. Quem pode entrar ════════════════════════
const MODES = [
  ['open', 'Todo mundo', 'só barra banidos'],
  ['member', 'Quem está no Discord', 'precisa ser membro'],
  ['whitelist', 'Whitelist aprovada', 'perguntas no Discord'],
  ['roles', 'Quem tem um cargo', 'você escolhe os cargos'],
];
const DENY_TEXTS = [
  ['deniedText', 'Sem acesso', 'Quem não passou na regra (sem whitelist ou sem o cargo).', [['cidade', 'Nome'], ['convite', 'Convite']]],
  ['notMemberText', 'Fora do Discord', 'Quem não está no Discord do servidor.', [['cidade', 'Nome'], ['convite', 'Convite']]],
  ['noDiscordText', 'Discord fechado', 'O FiveM não mandou o Discord (app fechado no PC).', [['cidade', 'Nome'], ['convite', 'Convite']]],
  ['bannedText', 'Banido', 'Quem está banido da cidade.', [['cidade', 'Nome'], ['motivo', 'do banimento'], ['ate', 'data ou “sempre”']]],
  ['maintenanceText', 'Manutenção', 'Durante a manutenção.', [['cidade', 'Nome']]],
];

export function CidadeEntrada() {
  const s = useSection('cidade');
  const a = s.draft.access;
  const set = (k, v) => s.set(`access.${k}`, v);
  const [msg, setMsg] = useState('deniedText');
  const { guild } = useGuild();
  const cur = DENY_TEXTS.find((x) => x[0] === msg) ?? DENY_TEXTS[0];
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP', convite: a.invite || 'o Discord da cidade', motivo: 'RDM na praça', ate: '25/12 às 18:30', servidor: guild.name };
  const groups = a.groups ?? [];
  const setGroup = (i, k, v) => set('groups', groups.map((g, j) => (j === i ? { ...g, [k]: v } : g)));
  return (
    <div className="space-y-5">
      <PageHeader icon={ShieldCheck} title="Quem pode entrar" description="O recurso pergunta ao bot toda vez que alguém tenta entrar na cidade. Aqui você escolhe a regra, as vagas da equipe, o que aparece para quem é barrado e os grupos que cada cargo ganha no jogo." />

      <Section title="Regra de entrada">
        <Choice id="cd-mode" cols={4} value={a.mode} onChange={(v) => set('mode', v)} options={MODES} />
        {a.mode === 'roles' && (
          <Field label="Cargos que entram" hint="Quem tiver pelo menos um deles.">
            <RolePicker value={a.roles} onChange={(v) => set('roles', v)} />
          </Field>
        )}
        {a.mode === 'whitelist' && <p className="text-xs text-muted">Quem foi aprovado na whitelist (ou tem um dos cargos de aprovado) entra. Configure as perguntas em Whitelist.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          <Field inline label="Exigir o Discord aberto" hint="Sem o Discord aberto no PC, o FiveM não manda quem é a pessoa. Desligado: no modo Todo mundo ela entra mesmo assim.">
            <Toggle checked={a.requireDiscord} onChange={(v) => set('requireDiscord', v)} />
          </Field>
          <Field inline label="Expulsar quem perder o acesso" hint="Tirou o cargo, saiu do Discord ou perdeu a whitelist com a pessoa na cidade: ela sai na hora.">
            <Toggle checked={a.kickOnLose} onChange={(v) => set('kickOnLose', v)} />
          </Field>
          <Field inline label="A equipe sempre entra" hint="Na manutenção e nas vagas reservadas.">
            <Toggle checked={a.staffBypass} onChange={(v) => set('staffBypass', v)} />
          </Field>
          <Field label="Se o bot não responder" hint="Em até 10 segundos na hora da entrada.">
            <Choice
              id="cd-off"
              value={a.whenOffline}
              onChange={(v) => set('whenOffline', v)}
              options={[
                ['allow', 'Deixa entrar', 'a cidade não para'],
                ['deny', 'Barra', 'mais seguro'],
              ]}
            />
          </Field>
        </div>
        <Field label="Convite do Discord" hint="Aparece para quem é barrado ({convite}).">
          <Input value={a.invite} onChange={(e) => set('invite', e.target.value.trim().slice(0, 120))} placeholder="discord.gg/suacidade" />
        </Field>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Vagas reservadas" description="As últimas vagas da cidade ficam só para a equipe e os cargos abaixo (VIPs, polícia, etc.).">
          <Field label="Quantas vagas" hint="0 = sem vagas reservadas.">
            <NumberInput min={0} max={64} value={a.reservedSlots} onChange={(v) => set('reservedSlots', Math.max(0, Math.min(64, v)))} />
          </Field>
          <Field label="Cargos que usam as vagas">
            <RolePicker value={a.reservedRoles} onChange={(v) => set('reservedRoles', v)} />
          </Field>
        </Section>

        <Section title="Texto para quem é barrado" description="Aparece na tela de conexão do FiveM.">
          <div className="flex flex-wrap gap-1.5">
            {DENY_TEXTS.map(([k, name]) => (
              <Chip key={k} on={msg === k} onClick={() => setMsg(k)}>
                {name}
              </Chip>
            ))}
          </div>
          <Field label={cur[1]} hint={cur[2]}>
            <Textarea rows={3} value={a[cur[0]]} maxLength={500} onChange={(e) => set(cur[0], e.target.value)} />
            <Vars list={cur[3]} />
          </Field>
          <div className="rounded-md border border-line bg-[#0b0b0c] p-4">
            <p className="label text-muted">Na tela do FiveM</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-paper">{fill(a[cur[0]], vars)}</p>
          </div>
        </Section>
      </div>

      <Section
        title="Cargos viram grupos no jogo"
        description="Quem tem o cargo no Discord ganha o grupo no servidor (add_principal) ao entrar, e perde quando sai ou quando o cargo é tirado. Use os grupos nas permissões do servidor (add_ace group.x …), no txAdmin ou nos seus scripts."
        action={
          <Button size="sm" variant="secondary" icon={Plus} disabled={groups.length >= 25} onClick={() => set('groups', [...groups, { roleId: null, group: '' }])}>
            Cargo
          </Button>
        }
      >
        {!groups.length ? (
          <p className="text-sm text-muted">Nenhum cargo ainda. Ex.: Polícia → group.policia, Staff → group.admin.</p>
        ) : (
          <div className="space-y-2">
            {groups.map((g, i) => (
              <div key={i} className="grid items-start gap-2 rounded-md border border-line bg-bg/60 p-2.5 sm:grid-cols-[1fr_1fr_auto]">
                <RoleSinglePicker value={g.roleId} onChange={(v) => setGroup(i, 'roleId', v)} placeholder="Cargo do Discord" />
                <div>
                  <div className="flex items-center rounded-md border border-line-2 bg-bg focus-within:border-brand">
                    <span className="pl-3 font-mono text-xs text-muted">group.</span>
                    <input value={groupName(g.group)} maxLength={40} onChange={(e) => setGroup(i, 'group', e.target.value.replace(/\s+/g, ''))} placeholder="policia" className="h-11 min-w-0 flex-1 bg-transparent pr-3 font-mono text-sm outline-none" translate="no" />
                  </div>
                  {g.group && !validGroup(g.group) && <p className="mt-1 text-xs text-bad">Use só letras, números, ponto, traço e _ (até 40).</p>}
                </div>
                <IconBtn icon={Trash2} label="Tirar" danger onClick={() => set('groups', groups.filter((_, j) => j !== i))} />
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted">
          Precisa das duas linhas add_ace no server.cfg (Cidade RP → Conexão, passo 3). Não repita no server.cfg o mesmo grupo para as mesmas pessoas: o Baicon tira o grupo quando a pessoa perde o cargo.
        </p>
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

// ════════════════════════ 3. Whitelist ════════════════════════
const Q_TYPES = [
  ['short', 'Curta'],
  ['long', 'Longa'],
  ['choice', 'Escolha'],
];
const WL_MODES = [
  ['review', 'A equipe decide', 'toda ficha vai para a equipe'],
  ['auto', 'Automático', 'aprova quem tirar a nota mínima'],
  ['autoReview', 'Nota + equipe', 'nota mínima vai para a equipe; abaixo é recusado'],
];
const STATUS_WL = { approved: ['aprovada', 'ok'], refused: ['recusada', 'bad'], removed: ['removida', 'muted'], pending: ['em análise', 'warn'] };

function newId(list) {
  const used = new Set(list.map((q) => q.id));
  let n = list.length + 1;
  while (used.has(`p${n}`)) n++;
  return `p${n}`;
}

function QuestionCard({ q, i, total, onChange, onMove, onRemove }) {
  const set = (k, v) => onChange({ ...q, [k]: v });
  const opts = q.options ?? [];
  const setType = (type) => onChange({ ...q, type, ...(type === 'choice' && opts.length < 2 ? { options: [...opts, '', ''].slice(0, Math.max(2, opts.length)), correct: -1 } : {}) });
  const removeOpt = (j) => onChange({ ...q, options: opts.filter((_, k) => k !== j), correct: q.correct === j ? -1 : q.correct > j ? q.correct - 1 : q.correct });
  return (
    <div className="rounded-md border border-line bg-bg/60 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-brand">{String(i + 1).padStart(2, '0')}</span>
        <div className="flex gap-1">
          {Q_TYPES.map(([v, name]) => (
            <Chip key={v} on={q.type === v} onClick={() => setType(v)}>
              {name}
            </Chip>
          ))}
        </div>
        <label className="ml-2 flex items-center gap-2 text-xs text-muted">
          <Toggle checked={q.required !== false} onChange={(v) => set('required', v)} label="Obrigatória" /> obrigatória
        </label>
        <span className="ml-auto flex gap-1">
          <IconBtn icon={ArrowUp} label="Subir" disabled={i === 0} onClick={() => onMove(-1)} />
          <IconBtn icon={ArrowDown} label="Descer" disabled={i === total - 1} onClick={() => onMove(1)} />
          <IconBtn icon={Trash2} label="Apagar pergunta" danger onClick={onRemove} />
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_140px]">
        <Field label="Pergunta" hint={q.label.length > 45 ? 'Mais de 45 letras: o começo vai no título do campo e a pergunta inteira logo abaixo.' : undefined}>
          <Input value={q.label} maxLength={100} onChange={(e) => set('label', e.target.value)} placeholder="Ex.: Qual o nome do seu personagem?" />
        </Field>
        <Field label="Código" hint={`No apelido: {${cleanKey(q.id) || 'codigo'}}`}>
          <Input className="font-mono" value={q.id} maxLength={20} onChange={(e) => set('id', cleanKey(e.target.value))} translate="no" />
        </Field>
      </div>
      {q.type === 'choice' ? (
        <div className="mt-3 space-y-1.5">
          <span className="label block text-muted">Opções · marque a certa</span>
          {opts.map((o, j) => (
            <div key={j} className="flex items-center gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={q.correct === j}
                title={q.correct === j ? 'Resposta certa (clique para tirar)' : 'Marcar como a certa'}
                onClick={() => set('correct', q.correct === j ? -1 : j)}
                className={cx('grid size-8 shrink-0 place-items-center rounded-sm border-2 transition-colors', q.correct === j ? 'border-ok bg-ok/15 text-ok' : 'border-line-2 text-transparent hover:border-paper hover:text-muted')}
              >
                <Check className="size-4" />
              </button>
              <Input value={o} maxLength={100} onChange={(e) => set('options', opts.map((x, k) => (k === j ? e.target.value : x)))} placeholder={`Opção ${j + 1}`} className="!h-9 !py-1.5" />
              <IconBtn icon={X} label="Tirar opção" disabled={opts.length <= 2} onClick={() => removeOpt(j)} />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {opts.length < 10 && (
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => set('options', [...opts, ''])}>
                Opção
              </Button>
            )}
            <span className="text-xs text-muted">{q.correct >= 0 ? 'Conta na nota. As opções aparecem embaralhadas para cada pessoa.' : 'Sem resposta certa: não conta na nota (só a equipe lê).'}</span>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_110px_110px]">
          <Field label="Exemplo dentro do campo">
            <Input value={q.placeholder ?? ''} maxLength={100} onChange={(e) => set('placeholder', e.target.value)} placeholder="Opcional" />
          </Field>
          <Field label="Mín. letras">
            <NumberInput min={0} max={4000} value={q.min} onChange={(v) => set('min', Math.max(0, Math.min(4000, v)))} />
          </Field>
          <Field label="Máx. letras" hint="0 = padrão">
            <NumberInput min={0} max={4000} value={q.max} onChange={(v) => set('max', Math.max(0, Math.min(4000, v)))} />
          </Field>
        </div>
      )}
    </div>
  );
}

function Answers({ answers, questions, emo }) {
  const known = questions.filter((q) => answers?.[q.id] !== undefined && answers[q.id] !== '');
  const extra = Object.entries(answers ?? {}).filter(([k, v]) => v !== '' && !questions.some((q) => q.id === k));
  if (!known.length && !extra.length) return <p className="text-sm text-muted">Sem respostas (liberada pelo painel ou pelo /cidade whitelist liberar).</p>;
  return (
    <dl className="space-y-2.5">
      {known.map((q) => {
        const v = answers[q.id];
        if (q.type === 'choice') {
          const idx = Number(v);
          const graded = q.correct >= 0;
          const right = graded && idx === q.correct;
          return (
            <div key={q.id}>
              <dt className="text-xs text-muted">{q.label}</dt>
              <dd className="flex flex-wrap items-center gap-1.5 text-sm">
                {graded && <G v={emo(right ? 'correct' : 'wrong')} size={14} />}
                <span>{q.options[idx] ?? `Opção ${idx + 1}`}</span>
                {graded && !right && <span className="text-xs text-muted">· certa: {q.options[q.correct]}</span>}
              </dd>
            </div>
          );
        }
        return (
          <div key={q.id}>
            <dt className="text-xs text-muted">{q.label}</dt>
            <dd className="whitespace-pre-wrap break-words text-sm">{v}</dd>
          </div>
        );
      })}
      {extra.map(([k, v]) => (
        <div key={k}>
          <dt className="font-mono text-xs text-muted">{k}</dt>
          <dd className="whitespace-pre-wrap break-words text-sm">{String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function PendingCard({ x, users, questions, emo, call, busy }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState(null);
  const key = `wl:${x.userId}`;
  return (
    <div className="rounded-md border border-line bg-bg/60">
      <div className="flex flex-wrap items-center gap-3 p-3">
        <UserChip id={x.userId} users={users} name={x.user} size={28} />
        <span className="font-mono text-xs text-muted">{`há ${ago(x.at)}`}</span>
        {x.score && <Badge tone={x.score.pct >= 70 ? 'ok' : 'warn'}>{`${x.score.right}/${x.score.total} · ${x.score.pct}%`}</Badge>}
        {x.attempts > 1 && <Badge tone="muted">{`${x.attempts}ª tentativa`}</Badge>}
        <span className="ml-auto flex gap-1.5">
          <Button size="sm" variant="ghost" icon={ChevronDown} onClick={() => setOpen(!open)} className={open ? '[&>svg]:rotate-180' : ''}>
            Respostas
          </Button>
          <Button size="sm" icon={Check} loading={busy === `${key}:ok`} onClick={() => call(`${key}:ok`, `/whitelist/${x.userId}`, { body: { action: 'approve' }, ok: 'Whitelist aprovada!' })}>
            Aprovar
          </Button>
          <Button size="sm" variant="danger" icon={X} onClick={() => setWhy(why === null ? '' : null)}>
            Recusar
          </Button>
        </span>
      </div>
      {why !== null && (
        <div className="flex flex-wrap gap-2 border-t border-line p-3">
          <Input value={why} maxLength={500} onChange={(e) => setWhy(e.target.value)} placeholder="Motivo (vai por DM para a pessoa)" className="!h-9 !py-1.5 min-w-0 flex-1" autoFocus />
          <Button size="sm" variant="danger" loading={busy === `${key}:no`} onClick={() => call(`${key}:no`, `/whitelist/${x.userId}`, { body: { action: 'refuse', reason: why }, ok: 'Whitelist recusada.' })}>
            Confirmar recusa
          </Button>
        </div>
      )}
      {open && (
        <div className="border-t border-line p-3.5">
          <Answers answers={x.answers} questions={questions} emo={emo} />
        </div>
      )}
    </div>
  );
}

export function CidadeWhitelist() {
  const s = useSection('cidade');
  const w = s.draft.whitelist;
  const set = (k, v) => s.set(`whitelist.${k}`, v);
  const { config } = useGuild();
  const live = useCity(30_000);
  const { busy, call } = useCall(live.reload);
  const L = useLook(s, CIDADE_SPEC);
  const saved = useMemo(() => normQuestions(config.cidade?.whitelist?.questions), [config.cidade?.whitelist?.questions]);
  const qs = w.questions ?? [];
  const setQ = (i, q) => set('questions', qs.map((x, j) => (j === i ? q : x)));
  const moveQ = (i, dir) => {
    const next = [...qs];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    set('questions', next);
  };
  const valid = normQuestions(qs);
  const graded = valid.filter((q) => q.type === 'choice' && q.correct >= 0).length;
  const parts = Math.max(1, Math.ceil(valid.length / 5));
  const [grantId, setGrantId] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const o = live.data;
  const recent = o?.recent ?? [];
  const nickVars = [['usuario', 'nome no Discord'], ...valid.filter((q) => q.type !== 'choice').map((q) => [q.id, q.label.slice(0, 24)])];

  return (
    <div className="space-y-5">
      <PageHeader icon={ClipboardCheck} title="Whitelist" description="A pessoa clica em Fazer whitelist no Discord, responde as perguntas (em partes de até 5) e a ficha chega para a equipe. Aprovou: ganha os cargos, o apelido e já pode entrar na cidade.">
        <Toggle checked={w.enabled} onChange={(v) => set('enabled', v)} label="Ativar a whitelist" />
      </PageHeader>
      <NeedsMode mode={s.draft.access.mode} want="whitelist">
        A entrada na cidade não está em <b>Whitelist aprovada</b>, então a whitelist ainda não barra ninguém no jogo (ela só dá os cargos).
      </NeedsMode>

      <Section title="Fichas esperando a equipe" description="Também dá para analisar pelo Discord, nos botões da ficha.">
        {!o ? (
          <LoadState live={live} />
        ) : !o.pending.length ? (
          <p className="text-sm text-muted">Nenhuma ficha esperando. 🎉</p>
        ) : (
          <div className="space-y-2">
            {o.pending.map((x) => (
              <PendingCard key={x.userId} x={x} users={o.users} questions={saved} emo={L.emo} call={call} busy={busy} />
            ))}
          </div>
        )}
        <Sub>Liberar sem perguntas</Sub>
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <MemberPicker value={grantId} onChange={(id) => setGrantId(id)} />
          </div>
          <Button
            icon={UserCheck}
            disabled={!grantId}
            loading={busy === 'grant'}
            onClick={async () => {
              if (await call('grant', `/whitelist/${grantId}`, { body: { action: 'grant' }, ok: 'Whitelist liberada!' })) setGrantId(null);
            }}
          >
            Liberar
          </Button>
        </div>
      </Section>

      {o && recent.length > 0 && (
        <Section title="Decididas por último">
          <div className="divide-y divide-line rounded-md border border-line">
            {(showAll ? recent : recent.slice(0, 8)).map((x) => {
              const [name, tone] = STATUS_WL[x.status] ?? ['—', 'muted'];
              return (
                <div key={x.userId} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <UserChip id={x.userId} users={o.users} name={x.user} />
                  <Badge tone={tone}>{name}</Badge>
                  {x.auto && <Badge tone="muted">automática</Badge>}
                  {x.manual && <Badge tone="muted">sem perguntas</Badge>}
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">
                    {x.decidedAt ? dmh(x.decidedAt) : ''}
                    {x.by ? ` · por ${o.users?.[x.by]?.name ?? 'equipe'}` : ''}
                    {x.reason ? ` · ${x.reason}` : ''}
                  </span>
                  {x.status === 'approved' && (
                    <Confirm icon={X} variant="secondary" confirm="Tirar mesmo?" loading={busy === `rm:${x.userId}`} onConfirm={() => call(`rm:${x.userId}`, `/whitelist/${x.userId}`, { body: { action: 'remove' }, ok: 'Whitelist removida.' })}>
                      Tirar
                    </Confirm>
                  )}
                </div>
              );
            })}
          </div>
          {recent.length > 8 && (
            <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Mostrar menos' : `Ver todas (${recent.length})`}
            </Button>
          )}
        </Section>
      )}

      <Section
        title="Perguntas"
        description={`${valid.length} pergunta(s) · ${parts} parte(s) no Discord · ${graded} conta(m) na nota. O Discord mostra no máximo 5 campos por vez, então a pessoa responde em partes.`}
        action={
          <Button size="sm" variant="secondary" icon={Plus} disabled={qs.length >= 25} onClick={() => set('questions', [...qs, { id: newId(qs), label: '', type: 'short', placeholder: '', required: true, min: 0, max: 0, options: [], correct: -1 }])}>
            Pergunta
          </Button>
        }
      >
        {!qs.length ? (
          <p className="text-sm text-muted">Sem perguntas a whitelist não abre. Adicione pelo menos uma.</p>
        ) : (
          <div className="space-y-3">
            {qs.map((q, i) => (
              <QuestionCard key={i} q={q} i={i} total={qs.length} onChange={(x) => setQ(i, x)} onMove={(dir) => moveQ(i, dir)} onRemove={() => set('questions', qs.filter((_, j) => j !== i))} />
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Como decidir">
          <Choice id="cd-wlmode" cols={3} value={w.mode} onChange={(v) => set('mode', v)} options={WL_MODES} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nota mínima (%)" hint={graded ? `${graded} pergunta(s) valem nota` : 'Marque respostas certas'}>
              <NumberInput min={0} max={100} value={w.minScore} onChange={(v) => set('minScore', Math.max(0, Math.min(100, v)))} />
            </Field>
            <Field label="Espera (horas)" hint="Recusado tenta de novo depois">
              <NumberInput min={0} max={720} value={w.cooldownHours} onChange={(v) => set('cooldownHours', Math.max(0, Math.min(720, v)))} />
            </Field>
            <Field label="Tentativas" hint="0 = sem limite">
              <NumberInput min={0} max={20} value={w.maxAttempts} onChange={(v) => set('maxAttempts', Math.max(0, Math.min(20, v)))} />
            </Field>
          </div>
          <Field label="Canal das fichas" hint="Onde a equipe analisa. Vazio = log da cidade.">
            <ChannelPicker value={w.reviewChannelId} onChange={(v) => set('reviewChannelId', v)} placeholder="Log da cidade" />
          </Field>
          <Field label="Quem mais analisa" hint="Além da equipe da cidade e da administração.">
            <RolePicker value={w.reviewerRoles} onChange={(v) => set('reviewerRoles', v)} />
          </Field>
        </Section>

        <Section title="Quando aprovar ou recusar">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cargos que ganha" hint="Quem tiver um deles já conta como aprovado.">
              <RolePicker value={w.giveRoles} onChange={(v) => set('giveRoles', v)} />
            </Field>
            <Field label="Cargos que perde" hint="Ex.: Visitante, Não verificado.">
              <RolePicker value={w.removeRoles} onChange={(v) => set('removeRoles', v)} />
            </Field>
          </div>
          <Field label="Apelido" hint="Vazio = não muda o apelido.">
            <Input value={w.nickname} maxLength={64} onChange={(e) => set('nickname', e.target.value)} placeholder="{nome} | {idade}" />
            <Vars list={nickVars} />
          </Field>
          <Field inline label="Avisar por DM" hint="Manda o resultado no privado da pessoa.">
            <Toggle checked={w.dm} onChange={(v) => set('dm', v)} />
          </Field>
          <Field label="Texto de aprovada">
            <Textarea rows={2} value={w.approvedText} maxLength={1000} onChange={(e) => set('approvedText', e.target.value)} />
            <Vars list={[['cidade', 'Nome'], ['usuario', 'Pessoa']]} />
          </Field>
          <Field label="Texto de recusada">
            <Textarea rows={3} value={w.refusedText} maxLength={1000} onChange={(e) => set('refusedText', e.target.value)} />
            <Vars list={[['cidade', 'Nome'], ['motivo', 'da equipe'], ['quando', 'quando pode tentar de novo']]} />
          </Field>
        </Section>
      </div>

      <Section title="Painel da whitelist" description="Mensagem com o botão Fazer whitelist. Ela mostra quantas perguntas e partes são, a nota mínima e a espera.">
        <Field label="Canal do painel">
          <ChannelPicker value={w.panelChannelId} onChange={(v) => set('panelChannelId', v)} />
        </Field>
        <CityPublish kind="whitelist" channelId={w.panelChannelId} dirty={s.dirty} live={live} cmd="/cidade painel qual:Whitelist" />
      </Section>

      <LookSection
        s={s}
        spec={CIDADE_SPEC}
        note={LOOK_NOTE}
        tabs={[
          {
            id: 'wl-panel',
            label: 'Painel',
            cards: [{ k: 'whitelist', fields: ['emoji', 'title', 'text', 'color', 'image'], textHint: 'Embaixo do título. Use {cidade}.' }],
            layout: { k: 'whitelist', buttons: 2, note: '8 perguntas em 2 partes · nota mínima 70%' },
            buttons: ['wlStart', 'wlStatus', 'wlNext'],
            preview: <WlPanelPreview s={s} />,
          },
          {
            id: 'wl-review',
            label: 'Ficha da equipe',
            cards: [{ k: 'wlReview', fields: ['emoji', 'title', 'text', 'color'], textHint: 'Embaixo das respostas (ex.: regras para a equipe). Use {cidade}.' }],
            buttons: ['approve', 'refuse'],
            emojis: ['correct', 'wrong', 'pending'],
            preview: <WlReviewPreview s={s} questions={valid} />,
          },
          {
            id: 'wl-result',
            label: 'Resultado',
            cards: [
              { k: 'wlApproved', name: 'Aprovada', fields: ['emoji', 'title', 'text', 'color'], colorHint: 'Padrão: verde.' },
              { k: 'wlRefused', name: 'Recusada', fields: ['emoji', 'title', 'text', 'color'], colorHint: 'Padrão: vermelho.' },
            ],
            note: 'O texto principal (DM) é o de aprovada/recusada, logo acima. Este texto vai embaixo dele e no log.',
            preview: <WlResultPreview s={s} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

function WlPanelPreview({ s }) {
  const L = useLook(s, CIDADE_SPEC);
  const c = L.card('whitelist');
  const w = s.draft.whitelist;
  const valid = normQuestions(w.questions);
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP' };
  const graded = valid.some((q) => q.type === 'choice' && q.correct >= 0);
  return (
    <DiscordCard
      emoji={c.emoji}
      title={fill(L.title('whitelist'), vars)}
      accent={L.color('whitelist')}
      text={fill(c.text, vars)}
      image={c.image}
      buttons={[L.btn('wlStart'), L.btn('wlStatus')]}
      layout={c.layout}
      note={`${valid.length} pergunta(s) em ${Math.max(1, Math.ceil(valid.length / 5))} parte(s)${graded && w.mode !== 'review' ? ` · nota mínima ${w.minScore}%` : ''}${w.cooldownHours ? ` · recusado espera ${w.cooldownHours}h` : ''}`}
    />
  );
}

function WlReviewPreview({ s, questions }) {
  const L = useLook(s, CIDADE_SPEC);
  const c = L.card('wlReview');
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP' };
  const sample = { nome: 'Caio Prado', idade: '21', historia: 'Veio do interior para trabalhar de mecânico…' };
  const shown = questions.slice(0, 5);
  return (
    <DiscordCard emoji={c.emoji} title={fill(L.title('wlReview'), vars)} accent={L.color('wlReview')} buttons={[L.btn('approve'), L.btn('refuse')]}>
      <p>
        <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">@Caio</span> · 1ª tentativa · nota <b className="text-white">4/5 (80%)</b>
      </p>
      {shown.map((q, i) => (
        <p key={q.id}>
          <b className="text-white">{q.label}</b>
          <br />
          {q.type === 'choice' ? (
            <span className="inline-flex items-center gap-1">
              <G v={L.emo(i === 4 ? 'wrong' : 'correct')} size={14} /> {q.options[i === 4 && q.options.length > 1 ? 1 : Math.max(0, q.correct)] ?? q.options[0]}
            </span>
          ) : (
            (sample[q.id] ?? 'Resposta da pessoa')
          )}
        </p>
      ))}
      {questions.length > 5 && <p className="text-xs text-[#949ba4]">… e mais {questions.length - 5} resposta(s)</p>}
      {c.text && <DiscordMarkdown text={fill(c.text, vars)} />}
    </DiscordCard>
  );
}

function WlResultPreview({ s }) {
  const L = useLook(s, CIDADE_SPEC);
  const w = s.draft.whitelist;
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP', motivo: 'História muito curta.', quando: `daqui a ${w.cooldownHours || 0}h`, usuario: 'Caio' };
  const one = (k, body, auto) => {
    const c = L.card(k);
    return (
      <DiscordCard emoji={c.emoji} title={fill(L.title(k), vars)} accent={L.color(k, auto)}>
        <DiscordMarkdown text={fill(body, vars)} />
        {c.text && <DiscordMarkdown text={fill(c.text, vars)} />}
      </DiscordCard>
    );
  };
  return (
    <div className="space-y-3">
      {one('wlApproved', w.approvedText, OK)}
      {one('wlRefused', w.refusedText, BAD)}
    </div>
  );
}

// ════════════════════════ 4. Status e avisos ════════════════════════
export function CidadeStatus() {
  const s = useSection('cidade');
  const st = s.draft.status;
  const set = (k, v) => s.set(`status.${k}`, v);
  const live = useCity(30_000);
  const o = live.data;
  const [time, setTime] = useState('06:00');
  const restarts = st.restarts ?? [];
  const addRestart = () => {
    if (!/^\d{2}:\d{2}$/.test(time) || restarts.includes(time)) return;
    set('restarts', [...restarts, time].sort());
  };
  const voiceVars = { online: o?.status?.online ? o.status.players : 87, max: o?.status?.max || 128, cidade: s.draft.name?.trim() || o?.status?.name || 'Cidade' };
  return (
    <div className="space-y-5">
      <PageHeader icon={RadioTower} title="Status e avisos" description="Painel que se atualiza sozinho, aviso quando a cidade abre ou cai, contador no canal de voz e aviso antes de cada reinício (no Discord e dentro do jogo)." />

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Painel de status">
          <Field label="Canal do painel">
            <ChannelPicker value={st.channelId} onChange={(v) => set('channelId', v)} />
          </Field>
          <Field inline label="Mostrar quem está jogando" hint="Lista os nomes (e o ID com o recurso) no painel.">
            <Toggle checked={st.showPlayers} onChange={(v) => set('showPlayers', v)} />
          </Field>
          <Field label="Sem o recurso: consultar a cada (min)" hint="Com o recurso o painel é ao vivo (atualiza no máximo a cada 30 s).">
            <NumberInput min={1} max={60} value={st.intervalMinutes} onChange={(v) => set('intervalMinutes', Math.max(1, Math.min(60, v)))} />
          </Field>
          <CityPublish kind="status" channelId={st.channelId} dirty={s.dirty} live={live} cmd="/cidade painel qual:Status" />
        </Section>

        <Section title="Aviso de abriu, caiu e manutenção">
          <Field label="Canal de avisos" hint="Vazio = não avisa. Também recebe os avisos de /cidade anunciar.">
            <ChannelPicker value={st.notifyChannelId} onChange={(v) => set('notifyChannelId', v)} placeholder="Não avisar" />
          </Field>
          <Field label="Cargo marcado no aviso">
            <RoleSinglePicker value={st.pingRoleId} onChange={(v) => set('pingRoleId', v)} placeholder="Ninguém" />
          </Field>
          <p className="text-xs text-muted">Com o recurso, a cidade é dada como caída depois de 1 minuto sem sinal. Sem ele, depois de 2 consultas seguidas sem resposta. Assim não avisa à toa.</p>
        </Section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Contador no canal de voz" description="O nome do canal mostra quantos estão na cidade.">
          <Field label="Canal de voz" hint="O bot precisa de permissão para gerenciar o canal.">
            <ChannelPicker kind="voice" value={st.voiceChannelId} onChange={(v) => set('voiceChannelId', v)} placeholder="Sem contador" />
          </Field>
          <Field label="Nome com a cidade online">
            <Input value={st.voiceName} maxLength={90} onChange={(e) => set('voiceName', e.target.value)} />
            <Vars list={[['online', 'na cidade'], ['max', 'Vagas'], ['cidade', 'Nome']]} />
          </Field>
          <Field label="Nome com a cidade offline">
            <Input value={st.voiceOffline} maxLength={90} onChange={(e) => set('voiceOffline', e.target.value)} />
          </Field>
          <div className="rounded-md bg-[#2b2d31] p-3">
            <p className="flex items-center gap-2 text-sm text-[#949ba4]">
              <span aria-hidden>🔊</span> <span translate="no">{fill(st.voiceName, voiceVars)}</span>
            </p>
            <p className="mt-1.5 flex items-center gap-2 text-sm text-[#949ba4]">
              <span aria-hidden>🔊</span> <span translate="no">{fill(st.voiceOffline, voiceVars)}</span>
            </p>
          </div>
          <p className="text-xs text-muted">O Discord deixa renomear um canal só 2 vezes a cada 10 minutos, então o contador muda no máximo a cada 10 minutos.</p>
        </Section>

        <Section title="Reinícios" description="Horários de Brasília. O bot avisa antes no Discord e na tela de quem está jogando.">
          <div className="flex flex-wrap items-center gap-1.5">
            {restarts.map((t) => (
              <span key={t} className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-line-2 pl-2.5 pr-1 font-mono text-sm">
                {t}
                <button type="button" aria-label={`Tirar ${t}`} onClick={() => set('restarts', restarts.filter((x) => x !== t))} className="rounded-sm p-1 text-muted hover:bg-surface-3 hover:text-paper">
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            {!restarts.length && <span className="text-sm text-muted">Nenhum horário.</span>}
          </div>
          <div className="flex gap-2">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="!w-36 font-mono" />
            <Button variant="secondary" icon={Plus} onClick={addRestart} disabled={restarts.length >= 12 || restarts.includes(time)}>
              Adicionar
            </Button>
          </div>
          {o?.nextRestart && (
            <p className="flex items-center gap-2 text-sm">
              <Clock className="size-4 text-brand" /> Próximo: <b>{hm(o.nextRestart)}</b> <span className="text-muted">(em {inTime(o.nextRestart)})</span>
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Avisar antes (min)" hint="0 = não avisa">
              <NumberInput min={0} max={120} value={st.restartWarn} onChange={(v) => set('restartWarn', Math.max(0, Math.min(120, v)))} />
            </Field>
            <Field label="Canal do aviso" hint="Vazio = canal de avisos">
              <ChannelPicker value={st.restartChannelId} onChange={(v) => set('restartChannelId', v)} placeholder="Canal de avisos" />
            </Field>
          </div>
          <Field inline label="Marcar o cargo dos avisos" hint="O mesmo cargo de quando a cidade abre ou cai.">
            <Toggle checked={st.restartPing} onChange={(v) => set('restartPing', v)} />
          </Field>
          <Field inline label="Avisar dentro do jogo" hint="Aparece na tela de quem está na cidade (precisa do recurso).">
            <Toggle checked={st.restartGame} onChange={(v) => set('restartGame', v)} />
          </Field>
        </Section>
      </div>

      <LookSection
        s={s}
        spec={CIDADE_SPEC}
        note={LOOK_NOTE}
        tabs={[
          {
            id: 'st-panel',
            label: 'Painel de status',
            cards: [{ k: 'status', fields: ['emoji', 'title', 'text', 'color', 'image'], titlePlaceholder: 'Vazio = nome da cidade', textHint: 'Embaixo do status. Use {cidade}, {online} e {max}.', colorHint: 'Padrão: verde online, amarelo em manutenção e vermelho quando cai.' }],
            layout: { k: 'status', buttons: 3, note: 'Atualizado agora' },
            buttons: ['connect', 'refresh', 'players'],
            emojis: ['online', 'offline', 'maintenance', 'players'],
            preview: <StatusPreview s={s} o={o} />,
          },
          {
            id: 'st-notices',
            label: 'Abriu / caiu',
            cards: [
              { k: 'online', name: 'Abriu', fields: ['emoji', 'title', 'text', 'color'], colorHint: 'Padrão: verde.' },
              { k: 'offline', name: 'Caiu', fields: ['emoji', 'title', 'text', 'color'], colorHint: 'Padrão: vermelho.' },
              { k: 'maintenance', name: 'Manutenção', fields: ['emoji', 'title', 'text', 'color'], colorHint: 'Padrão: amarelo.' },
            ],
            preview: <NoticesPreview s={s} />,
          },
          {
            id: 'st-restart',
            label: 'Reinício',
            cards: [{ k: 'restart', fields: ['emoji', 'title', 'text', 'color'], textHint: 'Use {quando} (ex.: “em 10 minutos, às 18:00”) e {cidade}.', colorHint: 'Padrão: amarelo.' }],
            preview: <SimplePreview s={s} k="restart" vars={{ quando: `em ${st.restartWarn || 10} minutos (${restarts[0] ?? '18:00'})` }} auto={WARN} />,
          },
          {
            id: 'st-announce',
            label: 'Aviso',
            cards: [{ k: 'announce', fields: ['emoji', 'title', 'text', 'color'], titleHint: 'Quando o aviso não tem título próprio.', textHint: 'Vai embaixo de todo aviso (ex.: assinatura da equipe).' }],
            preview: <SimplePreview s={s} k="announce" body="Evento na praça às **21h**! Todo mundo convidado." />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

function StatusPreview({ s, o }) {
  const L = useLook(s, CIDADE_SPEC);
  const c = L.card('status');
  const st = o?.status;
  const { guild } = useGuild();
  const demo = !st || st.source === 'none';
  const online = demo || st.online;
  const maint = !demo && st.maintenance;
  const players = demo ? 87 : st.players;
  const max = demo ? 128 : st.max;
  const name = s.draft.name?.trim() || st?.name || guild.name;
  const vars = { cidade: name, online: players, max: max || '?' };
  const names = demo ? DEMO_NAMES.map((n, i) => `\`${i + 1}\` ${n}`) : st.list.slice(0, 30).map((p) => (p.src ? `\`${p.src}\` ${p.name}` : p.name));
  const nr = o?.nextRestart;
  return (
    <DiscordCard
      emoji={c.emoji}
      title={fill(c.title?.trim() || name, vars)}
      accent={L.color('status', online ? (maint ? WARN : OK) : BAD)}
      text={fill(c.text, vars)}
      image={c.image}
      rows={[[L.btn('connect'), L.btn('refresh'), L.btn('players')]]}
      layout={c.layout}
      layoutDefaults={CIDADE_LOOK.cards.status.layout}
      note="Atualizado agora"
    >
      <p className="flex flex-wrap items-center gap-1.5">
        <G v={L.emo(online ? (maint ? 'maintenance' : 'online') : 'offline')} /> <b className="text-white">{online ? (maint ? 'Em manutenção' : 'Online') : 'Offline'}</b>
        {online && (
          <>
            — <b className="text-white">{num(players)}</b>
            {max ? `/${num(max)}` : ''} na cidade
          </>
        )}
      </p>
      {online && max > 0 && <p className="font-mono tracking-tight">{bar(players, max)}</p>}
      {nr && <p>🔄 Próximo reinício {hm(nr)}</p>}
      {s.draft.status.showPlayers && online && (
        <p>
          <span className="inline-flex items-center gap-1.5">
            <G v={L.emo('players')} /> <b className="text-white">Na cidade agora</b>
          </span>
          <br />
          <span translate="no">{names.join(' · ')}</span>
        </p>
      )}
    </DiscordCard>
  );
}

function SimplePreview({ s, k, vars = {}, body, auto }) {
  const L = useLook(s, CIDADE_SPEC);
  const c = L.card(k);
  const v = { cidade: s.draft.name?.trim() || 'Cidade Alta RP', ...vars };
  return (
    <DiscordCard emoji={c.emoji} title={fill(L.title(k), v)} accent={L.color(k, auto)}>
      {body && <DiscordMarkdown text={fill(body, v)} />}
      {c.text && <DiscordMarkdown text={fill(c.text, v)} />}
    </DiscordCard>
  );
}

function NoticesPreview({ s }) {
  return (
    <div className="space-y-3">
      <SimplePreview s={s} k="online" auto={OK} />
      <SimplePreview s={s} k="offline" auto={BAD} />
      <SimplePreview s={s} k="maintenance" auto={WARN} body={s.draft.access.maintenanceText} />
    </div>
  );
}

// ════════════════════════ 5. Jogadores e banimentos ════════════════════════
export function CidadeJogadores() {
  const s = useSection('cidade');
  const p = s.draft.players;
  const set = (k, v) => s.set(`players.${k}`, v);
  const live = useCity(30_000);
  const o = live.data;
  const L = useLook(s, CIDADE_SPEC);
  const [period, setPeriod] = useState('week');
  const rows = (period === 'week' ? o?.ranking : o?.rankingTotal) ?? [];
  const medal = (i) => [L.emo('medal1'), L.emo('medal2'), L.emo('medal3')][i];
  return (
    <div className="space-y-5">
      <PageHeader icon={Users} title="Jogadores e banimentos" description="Horas de cada pessoa na cidade, ranking, cargo de quem está jogando, quem entrou e saiu, e banimentos que valem para o Discord e para a licença do FiveM (pega até conta alternativa)." />

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Section
          title="Mais horas na cidade"
          description={o ? (period === 'week' ? `Semana desde ${new Date(o.weekStart).toLocaleDateString('pt-BR')} (segunda, 00:00).` : 'Desde que o recurso foi instalado.') : undefined}
          action={
            <span className="flex gap-1">
              <Chip on={period === 'week'} onClick={() => setPeriod('week')}>
                Semana
              </Chip>
              <Chip on={period === 'total'} onClick={() => setPeriod('total')}>
                Total
              </Chip>
            </span>
          }
        >
          {!o ? (
            <LoadState live={live} />
          ) : !p.hours ? (
            <p className="text-sm text-muted">A contagem de horas está desligada.</p>
          ) : !rows.length ? (
            <p className="text-sm text-muted">Ninguém jogou ainda (as horas contam para quem entra com o Discord aberto).</p>
          ) : (
            <div className="divide-y divide-line rounded-md border border-line">
              {rows.map((r, i) => (
                <div key={r.userId} className="flex items-center gap-3 px-3 py-2">
                  <span className="grid w-7 place-items-center font-mono text-xs text-muted">{medal(i) ? <G v={medal(i)} /> : `${i + 1}.`}</span>
                  <UserChip id={r.userId} users={o.users} />
                  {r.name && (
                    <span className="hidden truncate text-xs text-muted sm:block" translate="no">
                      {r.name}
                    </span>
                  )}
                  <span className="ml-auto font-mono text-sm font-bold">{fmtH(r.secs)}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted">No Discord: /cidade ranking e /cidade jogador.</p>
        </Section>

        <Section title="Horas e cargos">
          <Field inline label="Contar as horas" hint="De quem entra na cidade com o Discord aberto.">
            <Toggle checked={p.hours} onChange={(v) => set('hours', v)} />
          </Field>
          <Field label="Tamanho do ranking" hint="No /cidade ranking (3 a 25).">
            <NumberInput min={3} max={25} value={p.rankingSize} onChange={(v) => set('rankingSize', Math.max(3, Math.min(25, v)))} />
          </Field>
          <Field label="Cargo “Na cidade”" hint="O bot dá enquanto a pessoa está jogando e tira quando ela sai.">
            <RoleSinglePicker value={p.onlineRoleId} onChange={(v) => set('onlineRoleId', v)} placeholder="Sem cargo" onlyAssignable />
          </Field>
          <Field label="Entrou e saiu" hint="Log de quem entrou e saiu da cidade.">
            <ChannelPicker value={p.joinLeaveChannelId} onChange={(v) => set('joinLeaveChannelId', v)} placeholder="Sem log" />
          </Field>
          <Field label="Entradas barradas" hint="Vazio = log da cidade.">
            <ChannelPicker value={p.deniedChannelId} onChange={(v) => set('deniedChannelId', v)} placeholder="Log da cidade" />
          </Field>
        </Section>
      </div>

      <Bans o={o} live={live} />

      <LookSection
        s={s}
        spec={CIDADE_SPEC}
        note={LOOK_NOTE}
        tabs={[
          {
            id: 'pl-player',
            label: 'Ficha do jogador',
            cards: [{ k: 'player', fields: ['emoji', 'title', 'text', 'color'], textHint: 'Embaixo da ficha (/cidade jogador).' }],
            emojis: ['hours', 'online'],
            preview: <PlayerPreview s={s} />,
          },
          {
            id: 'pl-ranking',
            label: 'Ranking',
            cards: [{ k: 'ranking', fields: ['emoji', 'title', 'text', 'color'] }],
            emojis: ['medal1', 'medal2', 'medal3', 'hours'],
            preview: <RankingPreview s={s} />,
          },
          {
            id: 'pl-logs',
            label: 'Entradas e saídas',
            cards: [
              { k: 'join', name: 'Entrou', fields: ['emoji', 'title', 'color'], colorHint: 'Padrão: verde.' },
              { k: 'leave', name: 'Saiu', fields: ['emoji', 'title', 'color'], colorHint: 'Padrão: cinza.' },
              { k: 'denied', name: 'Barrado', fields: ['emoji', 'title', 'color'], colorHint: 'Padrão: vermelho.' },
              { k: 'ban', name: 'Banimento', fields: ['emoji', 'title', 'text', 'color'], colorHint: 'Padrão: vermelho.' },
            ],
            preview: <LogsPreview s={s} />,
          },
        ]}
      />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

function Bans({ o, live }) {
  const { busy, call } = useCall(live.reload);
  const empty = { userId: null, license: '', name: '', reason: '', days: 0 };
  const [b, setB] = useState(empty);
  const [q, setQ] = useState('');
  const bans = o?.bans ?? [];
  const now = Date.now();
  const shown = q.trim() ? bans.filter((x) => `${x.name} ${x.license ?? ''} ${x.reason} ${o.users?.[x.discord]?.name ?? ''} ${x.discord ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : bans;
  const add = async () => {
    const r = await call('ban', '/ban', { body: b, ok: (x) => `Banido!${x.kicked ? ' A pessoa está saindo da cidade.' : ''}` });
    if (r) setB(empty);
  };
  return (
    <Section title="Banimentos" description="Barra na entrada pelo Discord e pela licença do FiveM. Se a pessoa estiver na cidade, sai na hora. Também dá pelo Discord: /cidade banir.">
      <div className="grid gap-3 rounded-md border border-line bg-bg/60 p-3.5 md:grid-cols-2">
        <Field label="Pessoa do Discord">
          <MemberPicker value={b.userId} onChange={(id) => setB({ ...b, userId: id })} />
        </Field>
        <Field label="Ou licença do FiveM" hint="O código depois de license: (aparece no /cidade jogador).">
          <Input value={b.license} maxLength={80} onChange={(e) => setB({ ...b, license: e.target.value.trim() })} placeholder="license:1a2b3c…" className="font-mono" translate="no" />
        </Field>
        <Field label="Motivo">
          <Input value={b.reason} maxLength={300} onChange={(e) => setB({ ...b, reason: e.target.value })} placeholder="Ex.: RDM e anti-RP" />
        </Field>
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Field label="Dias" hint="0 = para sempre">
            <NumberInput min={0} max={3650} value={b.days} onChange={(v) => setB({ ...b, days: Math.max(0, Math.min(3650, v)) })} />
          </Field>
          <Button variant="danger" icon={Gavel} loading={busy === 'ban'} disabled={!b.userId && !b.license} onClick={add} className="mb-[1.6rem]">
            Banir
          </Button>
        </div>
      </div>
      {bans.length > 6 && (
        <div className="flex h-10 items-center gap-2 rounded-md border border-line-2 bg-bg px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, licença ou motivo…" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60" />
        </div>
      )}
      {!o ? null : !bans.length ? (
        <p className="text-sm text-muted">Ninguém banido.</p>
      ) : (
        <div className="divide-y divide-line rounded-md border border-line">
          {shown.map((x) => {
            const over = x.until && x.until < now;
            return (
              <div key={x.id} className={cx('flex flex-wrap items-center gap-3 px-3 py-2.5', over && 'opacity-50')}>
                {x.discord ? (
                  <UserChip id={x.discord} users={o.users} name={x.name} />
                ) : (
                  <span className="min-w-0 truncate text-sm font-bold" translate="no">
                    {x.name || 'Sem nome'}
                  </span>
                )}
                {x.license && (
                  <span className="font-mono text-[11px] text-muted" translate="no">
                    license:{x.license.slice(0, 8)}…
                  </span>
                )}
                <Badge tone={over ? 'muted' : x.until ? 'warn' : 'bad'}>{over ? 'venceu' : x.until ? `até ${dmh(x.until)}` : 'para sempre'}</Badge>
                <span className="min-w-0 flex-1 truncate text-xs text-muted">
                  {x.reason}
                  {x.by ? ` · por ${o.users?.[x.by]?.name ?? 'equipe'}` : ''} · {dmh(x.at)}
                </span>
                <Confirm icon={Trash2} variant="secondary" confirm="Desbanir?" loading={busy === `unban:${x.id}`} onConfirm={() => call(`unban:${x.id}`, `/ban/${x.id}`, { method: 'DELETE', ok: 'Banimento tirado.' })}>
                  Desbanir
                </Confirm>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function PlayerPreview({ s }) {
  const L = useLook(s, CIDADE_SPEC);
  const c = L.card('player');
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP' };
  return (
    <DiscordCard emoji={c.emoji} title={fill(L.title('player'), vars)} accent={L.color('player')}>
      <p>
        <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">@Caio</span> · personagem <b className="text-white">Caio Prado</b>
      </p>
      <p className="flex items-center gap-1.5">
        <G v={L.emo('online')} /> Na cidade agora · ID <b className="text-white">12</b> · há 1h 20m
      </p>
      <p className="flex items-center gap-1.5">
        <G v={L.emo('hours')} /> <b className="text-white">14h 05m</b> nesta semana · <b className="text-white">212h 40m</b> no total · 96 entrada(s)
      </p>
      <p className="flex items-center gap-1.5">
        <b className="text-white">Whitelist:</b> <G v={L.emo('correct')} size={14} /> aprovada há 3 meses
      </p>
      {c.text && <DiscordMarkdown text={fill(c.text, vars)} />}
    </DiscordCard>
  );
}

function RankingPreview({ s }) {
  const L = useLook(s, CIDADE_SPEC);
  const c = L.card('ranking');
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP' };
  const hours = [52, 47, 39, 31, 28];
  return (
    <DiscordCard emoji={c.emoji} title={fill(L.title('ranking'), vars)} accent={L.color('ranking')}>
      <p>Semana desde segunda</p>
      {DEMO_NAMES.slice(0, 5).map((n, i) => {
        const m = [L.emo('medal1'), L.emo('medal2'), L.emo('medal3')][i];
        return (
          <p key={n} className="flex items-center gap-1.5">
            {m ? <G v={m} /> : <b className="text-white">{i + 1}.</b>}
            <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">@{n.split(' ')[0]}</span> — <G v={L.emo('hours')} size={14} /> {hours[i]}h 10m
          </p>
        );
      })}
      {c.text && <DiscordMarkdown text={fill(c.text, vars)} />}
    </DiscordCard>
  );
}

function LogsPreview({ s }) {
  const L = useLook(s, CIDADE_SPEC);
  const vars = { cidade: s.draft.name?.trim() || 'Cidade Alta RP' };
  const line = (k, auto, body) => {
    const c = L.card(k);
    return (
      <DiscordCard emoji={c.emoji} title={fill(L.title(k), vars)} accent={L.color(k, auto)}>
        <DiscordMarkdown text={body} />
        {k === 'ban' && c.text && <DiscordMarkdown text={fill(c.text, vars)} />}
      </DiscordCard>
    );
  };
  return (
    <div className="space-y-3">
      {line('join', OK, '**Caio Prado** · ID 12 · @Caio')}
      {line('leave', '#6b7280', '**Caio Prado** · ficou 1h 20m')}
      {line('denied', BAD, '**Zé Ninguém** · sem whitelist')}
      {line('ban', BAD, '**Zé Ninguém** banido para sempre\n**Motivo:** RDM')}
    </div>
  );
}

// ════════════════════════ 6. Logs do servidor ════════════════════════
export function CidadeLogs() {
  const s = useSection('cidade');
  const l = s.draft.serverLogs;
  const types = l.types ?? [];
  const setType = (i, k, v) => s.set('serverLogs.types', types.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  const toast = useToast();
  const lua = [
    "-- em qualquer script do servidor (lado do servidor)",
    "exports.baicon:Log('mortes', 'Caio matou Beto', { arma = 'Pistola', lugar = 'Praça' })",
    "",
    "-- ou por evento",
    "TriggerEvent('baicon:log', 'dinheiro', 'Caio sacou R$ 5.000', { banco = 'Central' })",
    "",
    "-- outras funções",
    'local discord = exports.baicon:GetDiscord(source)  -- ID do Discord do jogador (ou nil)',
    'local ok = exports.baicon:IsConnected()            -- o bot está respondendo?',
    "AddEventHandler('baicon:action', function(action) end) -- ações vindas do Discord",
  ].join('\n');
  const keys = types.map((t) => cleanKey(t.key, 40)).filter(Boolean);
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  return (
    <div className="space-y-5">
      <PageHeader icon={Terminal} title="Logs do servidor" description="Os scripts da sua cidade mandam logs pelo recurso baicon e o bot posta cada tipo no canal escolhido: mortes, dinheiro, admin, prisão… Vários logs juntos viram uma mensagem só para não lotar o canal." />

      <Section
        title="Tipos de log"
        action={
          <Button size="sm" variant="secondary" icon={Plus} disabled={types.length >= 25} onClick={() => s.set('serverLogs.types', [...types, { key: '', name: '', channelId: null, emoji: '', color: '' }])}>
            Tipo
          </Button>
        }
      >
        <Field label="Canal padrão" hint="Tipos sem canal próprio (e tipos que não estão na lista) vão para cá. Vazio = ignora.">
          <ChannelPicker value={l.channelId} onChange={(v) => s.set('serverLogs.channelId', v)} placeholder="Ignorar" />
        </Field>
        {!types.length ? (
          <p className="text-sm text-muted">Nenhum tipo. Tudo vai para o canal padrão.</p>
        ) : (
          <div className="space-y-2">
            {types.map((t, i) => (
              <div key={i} className="grid items-start gap-2 rounded-md border border-line bg-bg/60 p-2.5 md:grid-cols-[auto_140px_1fr_1fr_auto]">
                <EmojiPicker value={t.emoji} onChange={(v) => setType(i, 'emoji', v)} allowEmpty />
                <Input value={t.key} maxLength={40} onChange={(e) => setType(i, 'key', e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))} placeholder="codigo" className="font-mono" translate="no" />
                <Input value={t.name} maxLength={40} onChange={(e) => setType(i, 'name', e.target.value)} placeholder="Nome (ex.: Mortes)" />
                <ChannelPicker value={t.channelId} onChange={(v) => setType(i, 'channelId', v)} placeholder="Canal padrão" />
                <div className="flex gap-1">
                  <ColorDot value={t.color} onChange={(v) => setType(i, 'color', v)} />
                  <IconBtn icon={Trash2} label="Tirar" danger onClick={() => s.set('serverLogs.types', types.filter((_, j) => j !== i))} />
                </div>
              </div>
            ))}
          </div>
        )}
        {dup && <p className="text-xs text-bad">O código “{dup}” está repetido: só o primeiro vale.</p>}
        <p className="text-xs text-muted">O código é o primeiro valor do Log no script (ex.: mortes). Maiúsculas não importam.</p>
      </Section>

      <Section
        title="Como mandar logs dos seus scripts"
        action={
          <Button size="sm" variant="ghost" icon={Copy} onClick={() => navigator.clipboard?.writeText(lua).then(() => toast.ok('Exemplo copiado!'))}>
            Copiar
          </Button>
        }
      >
        <pre className="overflow-x-auto rounded-md border border-line bg-bg p-3.5 font-mono text-xs leading-relaxed text-soft" translate="no">
          {lua}
        </pre>
        <p className="text-xs text-muted">Os campos (a tabela do fim) viram linhas do log: “arma: Pistola”. Até 25 campos por log.</p>
        <LogPreview s={s} />
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}

function ColorDot({ value, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" title="Cor da barra (vazio = cor do sistema)" aria-label="Cor da barra" onClick={() => setOpen(!open)} className="grid size-8 place-items-center rounded-sm border border-line-2 hover:border-paper">
        <span className="size-4 rounded-sm border border-line-2" style={{ background: /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : 'transparent' }} />
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-20 w-64 space-y-2 rounded-md border border-line-2 bg-surface p-3 shadow-hard">
          <ColorInput value={value} onChange={onChange} />
          <div className="flex justify-between">
            <Button size="sm" variant="ghost" onClick={() => onChange('')}>
              Cor do sistema
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Ok
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function LogPreview({ s }) {
  const t = s.draft.serverLogs.types?.[0];
  const accent = /^#[0-9a-f]{6}$/i.test(t?.color ?? '') ? t.color : undefined;
  return (
    <div>
      <p className="label mb-2 text-muted">Como chega no Discord</p>
      <DiscordCard emoji={t?.emoji} title={t?.name || t?.key || 'Mortes'} accent={accent}>
        <p>Caio matou Beto</p>
        <p className="text-[#949ba4]">
          <b className="text-[#dbdee1]">arma:</b> Pistola · <b className="text-[#dbdee1]">lugar:</b> Praça
        </p>
        <p className="text-xs text-[#949ba4]">18:42:07</p>
      </DiscordCard>
    </div>
  );
}
