// Página do draft de League of Legends (/draft/:id). Aberta pelo link que o bot manda no Discord:
// ?t= do Time 1, do Time 2 ou de quem organizou (sem t = só assiste). O link do time fica guardado
// neste navegador e sai da barra de endereço, assim quem compartilha a tela não entrega o link.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { motion, AnimatePresence } from 'motion/react';
import { Search, Lock, Check, Copy, Crown, Eye, RotateCcw, Shuffle, Trophy, Undo2, X, ArrowLeftRight, Ban, Play, Flag, Star } from 'lucide-react';
import { api } from '../lib/api.js';
import { cx, Spinner } from '../components/ui.jsx';
import { LangPicker, currentLang, t as tr } from '../lib/i18n.jsx';

const DD = 'https://ddragon.leagueoflegends.com/cdn';
const iconUrl = (v, id) => `${DD}/${v}/img/champion/${id}.png`;
const splashUrl = (id) => `${DD}/img/champion/centered/${id}_0.jpg`;
const SIDE = {
  blue: { color: '#4f8cff', label: 'Lado azul' },
  red: { color: '#ff5a4e', label: 'Lado vermelho' },
};
const TAGS = [
  ['all', 'Todos'],
  ['Fighter', 'Lutador'],
  ['Tank', 'Tanque'],
  ['Mage', 'Mago'],
  ['Assassin', 'Assassino'],
  ['Marksman', 'Atirador'],
  ['Support', 'Suporte'],
];
const FORMATS = ['bo1', 'bo3', 'bo5'];
// Em inglês a série se chama BO3 (best of 3); nos outros idiomas, MD3 (melhor de 3).
const fmtLabel = (k) => (currentLang().startsWith('en') ? 'BO' : 'MD') + String(k ?? '').replace(/\D/g, '');
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const phaseName = (step) => (step < 6 ? '1ª fase de banimentos' : step < 12 ? '1ª fase de escolhas' : step < 16 ? '2ª fase de banimentos' : '2ª fase de escolhas');
const other = (s) => (s === 'blue' ? 'red' : 'blue');

function readToken(id) {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('t');
  const key = `baicon:draft:${id}`;
  try {
    if (fromUrl) {
      localStorage.setItem(key, fromUrl);
      url.searchParams.delete('t');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      return fromUrl;
    }
    return localStorage.getItem(key);
  } catch {
    return fromUrl;
  }
}

export default function Draft() {
  const { id } = useParams();
  const [token, setToken] = useState(() => readToken(id));
  const [data, setData] = useState(null);
  const [champs, setChamps] = useState(null);
  const [error, setError] = useState(null);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState(null);
  const [, setTick] = useState(0);
  const vRef = useRef(0);
  const offRef = useRef(0);
  const statusRef = useRef('live');

  useEffect(() => {
    document.title = `${tr('Draft de LoL')} · Baicon`;
  }, []);

  useEffect(() => {
    api('/draft/champions')
      .then(setChamps)
      .catch(() => setError('Não consegui carregar os campeões. Recarregue a página.'));
  }, []);

  const take = useCallback((r) => {
    offRef.current = r.now - Date.now();
    vRef.current = r.v;
    statusRef.current = r.status;
    setData(r);
  }, []);

  // estado do draft a cada segundo (só vem tudo quando algo mudou)
  useEffect(() => {
    let stop = false;
    let timer;
    const load = async () => {
      try {
        const q = new URLSearchParams();
        if (token) q.set('t', token);
        if (vRef.current) q.set('v', vRef.current);
        const r = await api(`/draft/${id}?${q}`);
        if (r.same) offRef.current = r.now - Date.now();
        else take(r);
        setOffline(false);
      } catch (e) {
        if (e.status === 404) {
          setError(e.message);
          return;
        }
        setOffline(true);
      }
      if (!stop) timer = setTimeout(load, document.hidden || statusRef.current !== 'live' ? 4000 : 1000);
    };
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, token, take]);

  // relógio da tela
  useEffect(() => {
    const i = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(i);
  }, []);

  const flash = useCallback((text, tone = 'bad') => {
    setNotice({ text, tone, at: Date.now() });
  }, []);
  useEffect(() => {
    if (!notice) return;
    const i = setTimeout(() => setNotice(null), 3800);
    return () => clearTimeout(i);
  }, [notice]);

  const send = useCallback(
    async (kind, action, body = {}) => {
      try {
        const r = await api(`/draft/${id}/${kind}`, { method: 'POST', body: { t: token, action, ...body } });
        take(r);
        if (r.msg) flash(r.msg, 'ok');
        return r;
      } catch (e) {
        flash(e.message);
        return null;
      }
    },
    [id, token, take, flash],
  );

  if (error)
    return (
      <Shell>
        <div className="mx-auto mt-24 max-w-md rounded-lg border border-line bg-surface p-8 text-center">
          <p className="label text-bad">Draft</p>
          <p className="mt-3 text-lg font-bold">{error}</p>
          <Link to="/" className="label mt-6 inline-block text-muted hover:text-paper">
            Voltar ao início
          </Link>
        </div>
      </Shell>
    );
  if (!data || !champs)
    return (
      <Shell>
        <div className="grid h-[70vh] place-items-center">
          <Spinner className="size-7 text-brand" />
        </div>
      </Shell>
    );

  return (
    <Shell data={data} offline={offline} token={token} onLeave={() => setToken(null)}>
      <Board data={data} champs={champs} send={send} flash={flash} now={Date.now() + offRef.current} />
      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice.at}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className={cx(
              'fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-md border-2 px-4 py-2.5 text-sm font-bold shadow-[4px_4px_0_0_var(--color-ink)] lg:bottom-6',
              notice.tone === 'ok' ? 'border-brand bg-brand text-ink' : 'border-bad bg-surface text-bad',
            )}
          >
            {notice.text}
          </motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}

// ───────────────────────── moldura ─────────────────────────
function Shell({ children, data, offline, token, onLeave }) {
  const [copied, setCopied] = useState(false);
  const role = data?.role;
  const copy = () => {
    navigator.clipboard?.writeText(`${window.location.origin}/draft/${data.id}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };
  return (
    <div className="min-h-screen bg-bg text-paper">
      <header className="sticky top-0 z-40 border-b border-line bg-bg">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-3 sm:px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-md bg-brand text-base font-black text-ink" style={{ fontStretch: '125%' }}>
              B
            </span>
            <span className="display hidden text-base sm:block">Baicon</span>
          </Link>
          <span className="hidden h-5 w-px bg-line-2 sm:block" />
          <span className="label hidden whitespace-nowrap text-brand sm:inline">Draft de LoL</span>
          {data?.guild && (
            <span className="label hidden truncate text-muted md:block" translate="no">
              {data.guild}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2 whitespace-nowrap">
            {offline && <span className="label rounded-sm border border-warn/60 px-1.5 py-0.5 !text-[10px] text-warn">reconectando…</span>}
            {role && <RoleBadge data={data} />}
            {data && (
              <button onClick={copy} className="label hidden items-center gap-1.5 rounded-md border border-line-2 px-2.5 py-1.5 !text-[10px] text-soft hover:border-paper sm:inline-flex" title="Copiar o link para assistir">
                {copied ? <Check className="size-3.5 text-brand" /> : <Copy className="size-3.5" />}
                {copied ? 'Copiado' : 'Link para assistir'}
              </button>
            )}
            {token && role && !role.team && !role.host && (
              <button onClick={onLeave} className="label hidden text-muted hover:text-paper sm:block">
                limpar link
              </button>
            )}
            <LangPicker />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}

function RoleBadge({ data }) {
  const { role } = data;
  const g = data.games.at(-1);
  if (!role.team && !role.host)
    return (
      <span className="label inline-flex items-center gap-1.5 rounded-sm border border-line-2 px-2 py-1 !text-[10px] text-muted">
        <Eye className="size-3.5" /> Assistindo
      </span>
    );
  const side = role.team ? (g.sides.blue === role.team ? 'blue' : 'red') : null;
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      {role.host && (
        <span className="label inline-flex items-center gap-1 rounded-sm border border-brand bg-brand px-2 py-1 !text-[10px] font-bold text-ink" title="Organizador">
          <Crown className="size-3.5" /> <span className="hidden sm:inline">Organizador</span>
        </span>
      )}
      {side && (
        <span className="label inline-flex items-center gap-1.5 rounded-sm border-2 px-2 py-1 !text-[10px] font-bold" style={{ borderColor: SIDE[side].color, color: SIDE[side].color }}>
          {data.captains ? <Star className="size-3" /> : null}
          <span className="hidden sm:inline">{data.captains ? 'Capitão:' : 'você:'}</span> <span>{data.teams[role.team].name}</span>
        </span>
      )}
    </span>
  );
}

// ───────────────────────── tabuleiro ─────────────────────────
function Board({ data, champs, send, now }) {
  const [viewIdx, setViewIdx] = useState(null);
  const [sel, setSel] = useState(null);
  const [swapFrom, setSwapFrom] = useState(null);
  const lastIdx = data.games.length - 1;
  const idx = viewIdx != null && viewIdx < lastIdx ? viewIdx : lastIdx;
  const g = data.games[idx];
  const isCurrent = idx === lastIdx;
  const live = data.status === 'live';
  const turn = isCurrent && live && g.phase === 'drafting' ? { side: data.seq[g.step][0], type: data.seq[g.step][1] } : null;
  const mySide = data.role.team ? (g.sides.blue === data.role.team ? 'blue' : 'red') : null;
  const myTurn = !!turn && turn.side === mySide;
  const byId = useMemo(() => new Map(champs.list.map((c) => [c.id, c])), [champs]);
  const name = (cid) => byId.get(cid)?.name ?? cid;
  const ver = champs.version ?? data.version;

  const taken = useMemo(() => {
    const s = new Set();
    for (const side of ['blue', 'red']) for (const c of [...g.bans[side], ...g.picks[side]]) if (c) s.add(c);
    return s;
  }, [g]);
  const fearless = useMemo(() => new Set(isCurrent ? data.fearlessLocked : []), [data.fearlessLocked, isCurrent]);

  // a vez mudou: tira a seleção
  const turnKey = `${idx}:${g.step}:${g.phase}`;
  useEffect(() => {
    setSel(null);
    setSwapFrom(null);
  }, [turnKey]);

  const hoverTimer = useRef(null);
  const choose = (cid) => {
    if (!myTurn || taken.has(cid) || fearless.has(cid)) return;
    setSel(cid);
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => send('team', 'hover', { champ: cid }), 120);
  };
  const lock = async (champ = sel) => {
    if (!myTurn) return;
    const r = await send('team', 'lock', { champ });
    if (r) setSel(null);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Enter' && sel && myTurn && !e.target.closest?.('input,textarea,select')) lock();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const remaining = g.deadline ? Math.max(0, Math.ceil((g.deadline - now) / 1000)) : null;
  const canSwapPicks = isCurrent && live && g.phase === 'done' && !g.winner && !!mySide;
  const onSlot = (side, i) => {
    if (!canSwapPicks || side !== mySide || !g.picks[side][i]) return;
    if (swapFrom == null) return setSwapFrom(i);
    if (swapFrom === i) return setSwapFrom(null);
    send('team', 'swap', { i: swapFrom, j: i });
    setSwapFrom(null);
  };

  const pending = (side) => (myTurn && turn.side === side ? sel : g.hover[side]);

  return (
    <main className="mx-auto max-w-[1500px] px-3 pb-28 pt-4 sm:px-5 lg:pb-10">
      <SeriesStrip data={data} idx={idx} setIdx={(i) => setViewIdx(i === lastIdx ? null : i)} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(230px,300px)_1fr_minmax(230px,300px)]">
        {/* lado azul */}
        <SideColumn
          side="blue"
          data={data}
          g={g}
          turn={turn}
          name={name}
          pending={pending('blue')}
          swapFrom={mySide === 'blue' ? swapFrom : null}
          canSwap={canSwapPicks && mySide === 'blue'}
          onSlot={(i) => onSlot('blue', i)}
          ver={ver}
        />

        <section className="order-first min-w-0 lg:order-none">
          <PhasePanel data={data} g={g} turn={turn} remaining={remaining} isCurrent={isCurrent} mySide={mySide} send={send} />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <BanRow side="blue" g={g} turn={turn} name={name} ver={ver} pending={pending('blue')} />
            <BanRow side="red" g={g} turn={turn} name={name} ver={ver} pending={pending('red')} align="right" />
          </div>
          {/* celular e tablet: escolhas dos dois lados, lado a lado */}
          <div className="mt-3 grid grid-cols-2 gap-3 lg:hidden">
            {['blue', 'red'].map((side) => (
              <CompactPicks
                key={side}
                side={side}
                data={data}
                g={g}
                turn={turn}
                name={name}
                ver={ver}
                pending={pending(side)}
                swapFrom={mySide === side ? swapFrom : null}
                canSwap={canSwapPicks && mySide === side}
                onSlot={(i) => onSlot(side, i)}
              />
            ))}
          </div>
          {isCurrent && live && <ActionBar data={data} g={g} turn={turn} myTurn={myTurn} mySide={mySide} sel={sel} name={name} ver={ver} lock={lock} send={send} />}
          {isCurrent && live && g.phase !== 'done' ? (
            <ChampionGrid champs={champs.list} ver={ver} taken={taken} fearless={fearless} sel={sel} onPick={choose} enabled={myTurn} lockedMsg={lockedMsg(data)} />
          ) : (
            <Recap data={data} g={g} name={name} isCurrent={isCurrent} canSwap={canSwapPicks} />
          )}
        </section>

        {/* lado vermelho */}
        <SideColumn
          side="red"
          data={data}
          g={g}
          turn={turn}
          name={name}
          pending={pending('red')}
          swapFrom={mySide === 'red' ? swapFrom : null}
          canSwap={canSwapPicks && mySide === 'red'}
          onSlot={(i) => onSlot('red', i)}
          ver={ver}
        />
      </div>

      {data.role.host && <HostPanel data={data} send={send} />}
    </main>
  );
}

// ───────────────────────── série ─────────────────────────
function SeriesStrip({ data, idx, setIdx }) {
  const done = data.status !== 'live';
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <TeamScore data={data} team="a" />
        <span className="label text-muted">×</span>
        <TeamScore data={data} team="b" />
      </div>
      <span className="label rounded-sm border border-line-2 px-1.5 py-0.5 !text-[10px] text-soft">série {fmtLabel(data.format)}</span>
      {data.fearless && <span className="label rounded-sm border border-warn/60 px-1.5 py-0.5 !text-[10px] text-warn">fearless</span>}
      <span className="label hidden !text-[10px] text-muted sm:inline">{data.timer ? `${data.timer}s por ação` : 'sem tempo'}</span>
      <div className="ml-auto flex flex-wrap gap-1.5">
        {data.games.map((x, i) => (
          <button
            key={x.n}
            onClick={() => setIdx(i)}
            className={cx('label flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 !text-[10px] transition-colors', i === idx ? 'border-paper bg-paper text-ink' : 'border-line-2 text-soft hover:border-paper')}
          >
            Jogo {x.n}
            {x.winner ? <Trophy className="size-3" /> : i === data.games.length - 1 && !done ? <span className="size-1.5 rounded-full bg-brand" /> : null}
            {x.winner && <span translate="no">{data.teams[x.winner].name.replace('Time ', 'T')}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function TeamScore({ data, team }) {
  const win = data.winner === team;
  return (
    <span className="flex items-center gap-2">
      <span className={cx('display text-lg', win && 'text-brand')}>{data.teams[team].name}</span>
      <span className={cx('grid h-8 min-w-8 place-items-center rounded-md px-2 font-mono text-lg font-bold', win ? 'bg-brand text-ink' : 'bg-surface-3 text-paper')}>{data.score[team]}</span>
      {win && <Trophy className="size-4 text-brand" />}
    </span>
  );
}

// ───────────────────────── fase e tempo ─────────────────────────
function PhasePanel({ data, g, turn, remaining, isCurrent, mySide, send }) {
  const teamOn = (side) => data.teams[g.sides[side]].name;
  let big;
  let small;
  let color = 'var(--color-paper)';
  if (data.status === 'finished' && isCurrent) {
    big = `${data.teams[data.winner].name} venceu a série`;
    small = `Placar final ${data.score[data.winner]} × ${data.score[data.winner === 'a' ? 'b' : 'a']}`;
    color = 'var(--color-brand)';
  } else if (!isCurrent || g.winner) {
    big = g.winner ? `${data.teams[g.winner].name} venceu o jogo ${g.n}` : `Jogo ${g.n}`;
    small = 'Draft deste jogo';
  } else if (data.status === 'cancelled' || data.status === 'expired') {
    big = 'Draft encerrado';
    small = data.status === 'expired' ? 'Ficou parado por muito tempo e encerrou sozinho.' : 'Quem organizou encerrou o draft.';
    color = 'var(--color-muted)';
  } else if (g.phase === 'waiting') {
    big = 'Esperando os times';
    small = data.captains ? 'Os dois capitães clicam em Pronto para começar.' : 'Os dois times clicam em Pronto para começar.';
  } else if (g.phase === 'drafting') {
    big = `${turn.type === 'ban' ? 'Banimento' : 'Escolha'} · ${teamOn(turn.side)}`;
    small = `${phaseName(g.step)} · ${g.step + 1}/20`;
    color = SIDE[turn.side].color;
  } else {
    big = 'Draft pronto';
    small = data.role.host ? 'Depois da partida, diga quem venceu aqui embaixo.' : 'Boa partida! Quem organizou diz quem venceu.';
    color = 'var(--color-brand)';
  }
  const urgent = remaining != null && remaining <= 10;
  return (
    <div className="relative overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-stretch">
        <SideTag side="blue" label={teamOn('blue')} active={turn?.side === 'blue'} ready={g.phase === 'waiting' && isCurrent ? g.ready.blue : null} me={mySide === 'blue'} />
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-3 py-4 text-center">
          <p className="label text-muted">{small}</p>
          <motion.p key={big} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="display mt-1.5 text-2xl sm:text-3xl" style={{ color }}>
            {big}
          </motion.p>
          {g.phase === 'drafting' && isCurrent && data.status === 'live' && (
            <p className={cx('mt-2 font-mono text-4xl font-bold tabular-nums sm:text-5xl', urgent ? 'text-bad' : 'text-paper')}>
              {remaining == null ? <span className="label text-muted">sem tempo</span> : String(remaining).padStart(2, '0')}
            </p>
          )}
        </div>
        <SideTag side="red" label={teamOn('red')} active={turn?.side === 'red'} ready={g.phase === 'waiting' && isCurrent ? g.ready.red : null} me={mySide === 'red'} right />
      </div>
      <StepTrack data={data} g={g} />
      {data.role.host && isCurrent && data.status === 'live' && g.phase === 'waiting' && (
        <div className="flex justify-center border-t border-line px-3 py-2.5">
          <button onClick={() => send('host', 'start')} className="label inline-flex items-center gap-1.5 text-muted hover:text-brand">
            <Play className="size-3.5" /> começar sem esperar o Pronto
          </button>
        </div>
      )}
    </div>
  );
}

function SideTag({ side, label, active, ready, me, right }) {
  const c = SIDE[side].color;
  return (
    <div className={cx('flex w-24 shrink-0 flex-col justify-center gap-1 px-3 py-3 sm:w-36', right ? 'items-end text-right' : 'items-start')} style={{ background: active ? c : 'transparent', color: active ? '#0d0d0c' : c }}>
      <span className="label !text-[9px] opacity-80">{SIDE[side].label}</span>
      <span className="display text-sm sm:text-base">
        {label}
      </span>
      {me && <span className="label !text-[9px] opacity-80">Seu time</span>}
      {ready != null && (
        <span className={cx('label inline-flex items-center gap-1 !text-[9px]', ready ? 'text-ok' : 'text-muted')}>
          {ready ? <Check className="size-3" /> : null}
          {ready ? 'Pronto' : 'Não pronto'}
        </span>
      )}
    </div>
  );
}

/** As 20 ações em fila: banimentos (B) e escolhas (E), na cor do lado. */
function StepTrack({ data, g }) {
  return (
    <div className="flex gap-[3px] border-t border-line px-3 py-2.5">
      {data.seq.map(([side, type], i) => {
        const done = g.phase === 'done' || i < g.step;
        const now = g.phase === 'drafting' && i === g.step;
        return (
          <span
            key={i}
            title={`${i + 1}. ${type === 'ban' ? 'banimento' : 'escolha'} · ${SIDE[side].label}`}
            className={cx('h-2 flex-1 rounded-[2px]', type === 'pick' ? '' : 'opacity-60', (i === 6 || i === 12 || i === 16) && 'ml-2')}
            style={{ background: done || now ? SIDE[side].color : 'var(--color-surface-3)', outline: now ? '2px solid var(--color-paper)' : 'none', outlineOffset: 1 }}
          />
        );
      })}
    </div>
  );
}

// ───────────────────────── banimentos ─────────────────────────
function BanRow({ side, g, turn, name, ver, pending, align }) {
  const list = g.bans[side];
  const activeIdx = turn?.side === side && turn.type === 'ban' ? list.length : -1;
  const slots = [0, 1, 2, 3, 4];
  const slot = (i) => {
    const has = i < list.length;
    const cid = list[i];
    const active = i === activeIdx;
    const preview = active ? pending : null;
    return (
      <div
        key={i}
        title={cid ? name(cid) : has ? 'Banimento em branco' : undefined}
        className="relative aspect-square w-full max-w-12 overflow-hidden rounded-md border-2 bg-bg"
        style={{ borderColor: active ? SIDE[side].color : 'var(--color-line)' }}
      >
        {cid && <img src={iconUrl(ver, cid)} alt={name(cid)} className="size-full object-cover grayscale" loading="lazy" />}
        {preview && !cid && <img src={iconUrl(ver, preview)} alt="" className="size-full object-cover opacity-40" />}
        {cid && <span className="absolute left-1/2 top-[-20%] h-[140%] w-[2px] -translate-x-1/2 rotate-45 bg-bad" />}
        {has && !cid && <span className="absolute inset-0 grid place-items-center font-mono text-xs text-muted">—</span>}
        {active && <motion.span className="absolute inset-0" animate={{ opacity: [0.15, 0.4, 0.15] }} transition={{ duration: 1.4, repeat: Infinity }} style={{ background: SIDE[side].color }} />}
      </div>
    );
  };
  return (
    <div className={cx('rounded-lg border border-line bg-surface px-3 py-2.5', align === 'right' && 'text-right')}>
      <p className="label mb-2 flex items-center gap-1.5 !text-[10px]" style={{ color: SIDE[side].color, justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
        <Ban className="size-3" /> Banimentos
      </p>
      <div className={cx('flex gap-1.5', align === 'right' && 'flex-row-reverse')}>
        {slots.slice(0, 3).map(slot)}
        <span className="w-1.5 shrink-0" />
        {slots.slice(3).map(slot)}
      </div>
    </div>
  );
}

// ───────────────────────── escolhas ─────────────────────────
function SideColumn({ side, data, g, turn, name, pending, swapFrom, canSwap, onSlot }) {
  const team = g.sides[side];
  const players = data.teams[team].players;
  const picks = g.picks[side];
  const activeIdx = turn?.side === side && turn.type === 'pick' ? picks.length : -1;
  const c = SIDE[side].color;
  const right = side === 'red';
  return (
    <aside className="hidden min-w-0 lg:block">
      <div className={cx('mb-2 flex items-center gap-2', right && 'flex-row-reverse')}>
        <span className="h-4 w-1.5 rounded-sm" style={{ background: c }} />
        <span className="display text-base">
          {data.teams[team].name}
        </span>
        <span className="label !text-[10px] text-muted">{SIDE[side].label}</span>
      </div>
      <div className="grid grid-cols-1 gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <PickSlot
            key={i}
            side={side}
            champ={picks[i]}
            preview={i === activeIdx ? pending : null}
            active={i === activeIdx}
            player={players[i]}
            name={name}
            right={right}
            selected={swapFrom === i}
            clickable={canSwap && !!picks[i]}
            onClick={() => onSlot(i)}
          />
        ))}
      </div>
    </aside>
  );
}

/** Escolhas de um lado em formato compacto (celular e tablet). */
function CompactPicks({ side, data, g, turn, name, ver, pending, swapFrom, canSwap, onSlot }) {
  const team = g.sides[side];
  const players = data.teams[team].players;
  const picks = g.picks[side];
  const activeIdx = turn?.side === side && turn.type === 'pick' ? picks.length : -1;
  const c = SIDE[side].color;
  const right = side === 'red';
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-2">
      <p className={cx('label mb-1.5 flex items-center gap-1.5 !text-[10px]', right && 'flex-row-reverse')} style={{ color: c }}>
        <span className="h-3 w-1 rounded-sm" style={{ background: c }} />
        <span>{data.teams[team].name}</span>
      </p>
      <div className="space-y-1">
        {[0, 1, 2, 3, 4].map((i) => {
          const champ = picks[i];
          const active = i === activeIdx;
          const shown = champ || (active ? pending : null);
          const clickable = canSwap && !!champ;
          return (
            <button
              key={i}
              type="button"
              disabled={!clickable}
              onClick={() => onSlot(i)}
              className={cx('flex w-full items-center gap-2 rounded-md border p-1 text-left disabled:cursor-default', right && 'flex-row-reverse text-right')}
              style={{ borderColor: swapFrom === i ? 'var(--color-brand)' : active ? c : 'transparent', background: active ? `${c}22` : 'transparent' }}
            >
              <span className="relative size-9 shrink-0 overflow-hidden rounded-sm bg-bg">
                {shown ? (
                  <img src={iconUrl(ver, shown)} alt="" className={cx('size-full object-cover', !champ && 'opacity-45')} />
                ) : players[i]?.avatar ? (
                  <img src={players[i].avatar} alt="" className="size-full object-cover opacity-60" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cx('flex min-w-0 items-center gap-1', right && 'flex-row-reverse')}>
                  <span className="label block min-w-0 truncate !text-[9px] text-muted" translate="no">
                    {players[i]?.name ?? '—'}
                  </span>
                  {players[i]?.captain && <CaptainTag />}
                </span>
                <span className="block truncate text-xs font-bold" translate="no">
                  {champ ? name(champ) : active ? <span style={{ color: c }}>{tr('Escolhendo')}</span> : '—'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PickSlot({ side, champ, preview, active, player, name, right, selected, clickable, onClick }) {
  const c = SIDE[side].color;
  const shown = champ || preview;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={!clickable}
      layout
      className={cx('relative h-[76px] w-full overflow-hidden rounded-md border-2 bg-surface text-left disabled:cursor-default sm:h-[92px] lg:h-[88px]', clickable && 'cursor-pointer hover:border-paper')}
      style={{ borderColor: selected ? 'var(--color-brand)' : active ? c : 'var(--color-line)', boxShadow: selected ? '4px 4px 0 0 var(--color-brand)' : 'none' }}
    >
      <AnimatePresence mode="popLayout">
        {shown && (
          <motion.img
            key={shown}
            src={splashUrl(shown)}
            alt=""
            initial={{ opacity: 0, scale: 1.08 }}
            animate={{ opacity: champ ? 1 : 0.45, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 size-full object-cover"
            style={{ objectPosition: '50% 22%' }}
          />
        )}
      </AnimatePresence>
      {active && <motion.span className="absolute inset-0" animate={{ opacity: [0.08, 0.28, 0.08] }} transition={{ duration: 1.4, repeat: Infinity }} style={{ background: c }} />}
      <span className={cx('absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-bg/80 px-2.5 py-1.5', right && 'flex-row-reverse text-right')}>
        <span className="min-w-0">
          <span className={cx('flex min-w-0 items-center gap-1.5', right && 'flex-row-reverse')}>
            <span className="label block min-w-0 truncate !text-[9px] text-soft" translate="no">
              {player?.name ?? '—'}
            </span>
            {player?.captain && <CaptainTag />}
          </span>
          <span className="block truncate text-sm font-bold" translate="no">
            {champ ? name(champ) : active ? (preview ? name(preview) : '') : ''}
          </span>
        </span>
        {active && !champ && <span className="label shrink-0 !text-[9px]" style={{ color: c }}>Escolhendo</span>}
      </span>
      {player?.avatar && !shown && (
        <img src={player.avatar} alt="" className={cx('absolute top-2 size-8 rounded-full border border-line-2', right ? 'right-2' : 'left-2')} loading="lazy" />
      )}
    </motion.button>
  );
}

// ───────────────────────── campeões ─────────────────────────
/** Aviso em cima dos campeões para quem não escolhe (quem assiste ou organiza sem ser capitão). */
function lockedMsg(data) {
  if (data.role.team) return null;
  if (data.captains) return data.role.host ? 'Você organiza este draft. Só os capitães escolhem.' : 'Você está assistindo. Só os capitães escolhem.';
  return data.role.host ? 'Você organiza este draft. Só os times escolhem.' : 'Você está assistindo. Só os times escolhem.';
}

/** Marca de capitão ao lado do nome. */
function CaptainTag() {
  return (
    <span className="label inline-flex shrink-0 items-center gap-0.5 rounded-sm bg-paper px-1 py-px !text-[8px] font-bold leading-none text-ink" title="Capitão">
      <Star className="size-2.5" /> Capitão
    </span>
  );
}

function ChampionGrid({ champs, ver, taken, fearless, sel, onPick, enabled, lockedMsg }) {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('all');
  const list = useMemo(() => {
    const nq = norm(q);
    return champs.filter((c) => (tag === 'all' || c.tags.includes(tag)) && (!nq || norm(c.name).includes(nq) || norm(c.id).includes(nq)));
  }, [champs, q, tag]);
  return (
    <div className="mt-4 rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <label className="relative min-w-44 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Procurar campeão…"
            className="w-full rounded-md border border-line-2 bg-bg py-2 pl-9 pr-3 text-sm outline-none placeholder:text-muted/60 focus:border-brand"
          />
        </label>
        <div className="no-scrollbar flex gap-1 overflow-x-auto">
          {TAGS.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTag(k)}
              className={cx('label shrink-0 rounded-md border px-2 py-1.5 !text-[10px] transition-colors', tag === k ? 'border-brand bg-brand text-ink' : 'border-line-2 text-soft hover:border-paper')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {lockedMsg && <p className="label border-b border-line px-3 py-2 !text-[10px] text-muted">{lockedMsg}</p>}
      <div className="grid max-h-[52vh] grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2 overflow-y-auto p-3 lg:max-h-[calc(100vh-430px)] lg:min-h-[300px]">
        {list.map((c) => {
          const off = taken.has(c.id);
          const used = !off && fearless.has(c.id);
          const isSel = sel === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c.id)}
              disabled={!enabled || off || used}
              title={used ? `${c.name} · já usado na série (fearless)` : c.name}
              className={cx('group relative flex flex-col items-center gap-1 rounded-md p-1 text-center transition-transform disabled:cursor-not-allowed', enabled && !off && !used && 'hover:-translate-y-0.5')}
            >
              <span
                className={cx('relative block aspect-square w-full overflow-hidden rounded-md border-2', isSel ? 'border-brand' : 'border-transparent', enabled && !off && !used && !isSel && 'group-hover:border-paper')}
                style={{ boxShadow: isSel ? '3px 3px 0 0 var(--color-brand)' : 'none' }}
              >
                <img src={iconUrl(ver, c.id)} alt="" loading="lazy" className={cx('size-full scale-[1.08] object-cover', (off || used) && 'opacity-25 grayscale')} />
                {used && <span className="label absolute inset-x-0 bottom-0 bg-bg/85 py-0.5 !text-[8px] text-warn">Usado</span>}
              </span>
              <span className={cx('w-full truncate text-[11px] leading-tight', off || used ? 'text-muted/60' : isSel ? 'font-bold text-brand' : 'text-soft')} translate="no">
                {c.name}
              </span>
            </button>
          );
        })}
        {!list.length && <p className="col-span-full py-10 text-center text-sm text-muted">Nenhum campeão com esse nome.</p>}
      </div>
    </div>
  );
}

// ───────────────────────── resumo do jogo (fora do draft) ─────────────────────────
function Recap({ data, g, name, isCurrent, canSwap }) {
  const ended = data.status !== 'live';
  return (
    <div className="mt-4 rounded-lg border border-line bg-surface p-4">
      {canSwap && (
        <p className="mb-3 flex items-center gap-2 rounded-md border border-brand/50 px-3 py-2 text-sm text-brand">
          <ArrowLeftRight className="size-4 shrink-0" /> Clique em dois campeões do seu time para trocar quem fica com qual.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {['blue', 'red'].map((side) => (
          <div key={side}>
            <p className="label mb-2 !text-[10px]" style={{ color: SIDE[side].color }}>
              {SIDE[side].label} · <span>{data.teams[g.sides[side]].name}</span>
              {g.winner === g.sides[side] && ' · venceu'}
            </p>
            <ul className="space-y-1 text-sm">
              {data.teams[g.sides[side]].players.map((p, i) => (
                <li key={p.id} className="flex justify-between gap-3 border-b border-dashed border-line py-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-soft" translate="no">
                      {p.name}
                    </span>
                    {p.captain && <CaptainTag />}
                  </span>
                  <span className="truncate font-bold" translate="no">
                    {g.picks[side][i] ? name(g.picks[side][i]) : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {!isCurrent && <p className="label mt-4 !text-[10px] text-muted">{`Jogo ${g.n} da série. Clique no jogo atual lá em cima para voltar.`}</p>}
      {ended && isCurrent && g.phase !== 'done' && !g.winner && <p className="label mt-4 !text-[10px] text-muted">Este jogo não terminou o draft.</p>}
    </div>
  );
}

// ───────────────────────── barra de ação ─────────────────────────
function ActionBar({ data, g, turn, myTurn, mySide, sel, name, ver, lock, send }) {
  if (!mySide) return null;
  let content;
  if (g.phase === 'waiting') {
    const ready = g.ready[mySide];
    content = (
      <>
        <p className="min-w-0 flex-1 text-sm text-soft">{ready ? `Pronto! Esperando o ${data.teams[g.sides[other(mySide)]].name}.` : 'Combinem na call e cliquem em Pronto.'}</p>
        <BarButton onClick={() => send('team', 'ready')} tone={ready ? 'ghost' : 'brand'} icon={ready ? X : Check}>
          {ready ? 'Cancelar pronto' : 'Pronto'}
        </BarButton>
      </>
    );
  } else if (g.phase === 'drafting' && myTurn) {
    content = (
      <>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border-2 bg-bg" style={{ borderColor: SIDE[mySide].color }}>
            {sel ? <img src={iconUrl(ver, sel)} alt="" className="size-full object-cover" /> : <span className="font-mono text-muted">?</span>}
          </span>
          <div className="min-w-0">
            <p className="label !text-[10px]" style={{ color: SIDE[mySide].color }}>
              {turn.type === 'ban' ? 'sua vez · banir' : 'sua vez · escolher'}
            </p>
            <p className="truncate font-bold" translate={sel ? 'no' : undefined}>
              {sel ? name(sel) : 'Clique num campeão'}
            </p>
          </div>
        </div>
        {turn.type === 'ban' && (
          <BarButton onClick={() => lock(null)} tone="ghost">
            Pular banimento
          </BarButton>
        )}
        <BarButton onClick={() => lock()} disabled={!sel} tone="brand" icon={turn.type === 'ban' ? Ban : Lock}>
          {turn.type === 'ban' ? 'Banir' : 'Escolher'}
        </BarButton>
      </>
    );
  } else if (g.phase === 'drafting') {
    content = <p className="flex-1 text-sm text-soft">{`Vez do ${data.teams[g.sides[turn.side]].name}. Espere a sua vez.`}</p>;
  } else return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg px-3 py-3 lg:static lg:mt-4 lg:rounded-lg lg:border lg:bg-surface lg:px-4">
      <div className="mx-auto flex max-w-[1500px] items-center gap-3">{content}</div>
    </div>
  );
}

function BarButton({ children, onClick, disabled, tone = 'brand', icon: Icon }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={!disabled && tone === 'brand' ? { x: -2, y: -2, boxShadow: '4px 4px 0 0 var(--color-paper)' } : undefined}
      whileTap={{ x: 0, y: 0, scale: 0.98 }}
      className={cx(
        'inline-flex h-11 shrink-0 items-center gap-2 rounded-md px-4 text-xs font-bold uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-40 sm:px-6',
        tone === 'brand' ? 'bg-brand text-ink' : 'border border-line-2 text-soft hover:border-paper',
      )}
    >
      {Icon && <Icon className="size-4" strokeWidth={2.4} />}
      {children}
    </motion.button>
  );
}

// ───────────────────────── organizador ─────────────────────────
function HostPanel({ data, send }) {
  const g = data.games.at(-1);
  const live = data.status === 'live';
  const [x, setX] = useState('');
  const [y, setY] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const hasResult = data.games.some((k) => k.winner);
  const Btn = ({ children, onClick, icon: Icon, tone, disabled }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'inline-flex h-10 items-center gap-2 rounded-md border px-3.5 text-xs font-bold uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        tone === 'ok' ? 'border-brand bg-brand text-ink hover:shadow-[3px_3px_0_0_var(--color-paper)]' : tone === 'bad' ? 'border-bad/60 text-bad hover:bg-bad/10' : 'border-line-2 text-soft hover:border-paper',
      )}
    >
      {Icon && <Icon className="size-4" />}
      {children}
    </button>
  );
  const sel = 'rounded-md border border-line-2 bg-bg px-3 py-2 text-sm outline-none focus:border-brand';
  return (
    <section className="mt-6 rounded-lg border border-brand/40 bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Crown className="size-4 text-brand" />
        <h2 className="display text-base">Controles do organizador</h2>
        <span className="label ml-auto hidden !text-[10px] text-muted sm:block">só você vê isto</span>
      </div>
      <div className="grid gap-5 p-4 lg:grid-cols-3">
        <div>
          <p className="label mb-2 !text-[10px] text-muted">Resultado do jogo {g.n}</p>
          <div className="flex flex-wrap gap-2">
            <Btn tone="ok" icon={Trophy} disabled={!live} onClick={() => send('host', 'winner', { team: 'a' })}>
              {`${data.teams.a.name} venceu`}
            </Btn>
            <Btn tone="ok" icon={Trophy} disabled={!live} onClick={() => send('host', 'winner', { team: 'b' })}>
              {`${data.teams.b.name} venceu`}
            </Btn>
            <Btn icon={Undo2} disabled={!hasResult} onClick={() => send('host', 'undo')}>
              Desfazer resultado
            </Btn>
          </div>
          <p className="mt-2 text-xs text-muted">{data.need > 1 ? `Quem ganhar ${data.need} jogos leva a série.` : 'Quem ganhar 1 jogo leva a série.'}</p>
        </div>
        <div>
          <p className="label mb-2 !text-[10px] text-muted">Série e draft</p>
          <div className="flex flex-wrap gap-2">
            <div className="flex overflow-hidden rounded-md border border-line-2">
              {FORMATS.map((k) => (
                <button
                  key={k}
                  disabled={!live}
                  onClick={() => k !== data.format && send('host', 'format', { format: k })}
                  className={cx('label h-10 px-3 !text-[11px] font-bold disabled:opacity-40', data.format === k ? 'bg-paper text-ink' : 'text-soft hover:bg-surface-3')}
                >
                  {fmtLabel(k)}
                </button>
              ))}
            </div>
            <Btn icon={RotateCcw} disabled={!live} onClick={() => send('host', 'reset')}>
              Recomeçar draft
            </Btn>
            <Btn icon={Shuffle} disabled={!live || hasResult} onClick={() => send('host', 'reshuffle')}>
              Sortear times
            </Btn>
          </div>
        </div>
        <div>
          <p className="label mb-2 !text-[10px] text-muted">Trocar duas pessoas de time</p>
          <div className="flex flex-wrap gap-2">
            <select value={x} onChange={(e) => setX(e.target.value)} className={sel} aria-label={data.teams.a.name}>
              <option value="">{data.teams.a.name}…</option>
              {data.teams.a.players.map((p) => (
                <option key={p.id} value={p.id} translate="no">
                  {p.captain ? `⭐ ${p.name}` : p.name}
                </option>
              ))}
            </select>
            <select value={y} onChange={(e) => setY(e.target.value)} className={sel} aria-label={data.teams.b.name}>
              <option value="">{data.teams.b.name}…</option>
              {data.teams.b.players.map((p) => (
                <option key={p.id} value={p.id} translate="no">
                  {p.captain ? `⭐ ${p.name}` : p.name}
                </option>
              ))}
            </select>
            <Btn
              icon={ArrowLeftRight}
              disabled={!live || !x || !y}
              onClick={async () => {
                if (await send('host', 'swap', { x, y })) {
                  setX('');
                  setY('');
                }
              }}
            >
              Trocar
            </Btn>
          </div>
          <p className="mt-2 text-xs text-muted">Para colocar alguém de fora, use o botão Editar na mensagem do draft no Discord.</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
        {live ? (
          confirmEnd ? (
            <>
              <span className="text-sm text-soft">Encerrar o draft? Ninguém mais mexe nele.</span>
              <Btn tone="bad" icon={Flag} onClick={() => send('host', 'end').then(() => setConfirmEnd(false))}>
                Sim, encerrar
              </Btn>
              <Btn onClick={() => setConfirmEnd(false)}>Cancelar</Btn>
            </>
          ) : (
            <Btn tone="bad" icon={Flag} onClick={() => setConfirmEnd(true)}>
              Encerrar draft
            </Btn>
          )
        ) : (
          <span className="text-sm text-muted">Este draft já terminou.{hasResult && data.status === 'finished' ? ' Errou o último resultado? Use Desfazer resultado.' : ''}</span>
        )}
      </div>
    </section>
  );
}
