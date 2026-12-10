// Draft LoL: recurso extra que só aparece quando o dono do bot libera (painel do dono → Servidores).
import { useEffect, useState } from 'react';
import { Swords, Plus, X, ExternalLink, Trophy } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RolePicker, MemberPicker } from '../../components/pickers.jsx';
import { Choice } from '../../components/choices.jsx';
import { Field, PageHeader, Section, Toggle, Badge, Empty } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';

const TIMERS = [
  [0, 'Sem tempo'],
  [20, '20 s'],
  [30, '30 s'],
  [45, '45 s'],
  [60, '60 s'],
  [90, '90 s'],
];
const FORMAT_LABEL = { bo1: 'MD1', bo3: 'MD3', bo5: 'MD5' };
const STATUS = { live: ['rolando', 'brand'], finished: ['terminou', 'ok'], cancelled: ['encerrado', 'muted'], expired: ['parado', 'muted'] };

export default function DraftConfig() {
  const { guild } = useGuild();
  const s = useSection('draft');
  const d = s.draft;
  const pairs = d.pairs ?? [];
  const setPair = (i, key, v) => s.set('pairs', pairs.map((p, j) => (j === i ? { ...p, [key]: v } : p)));

  const [drafts, setDrafts] = useState(null);
  useEffect(() => {
    api(`/guilds/${guild.id}/draft`)
      .then((r) => setDrafts(r.drafts))
      .catch(() => setDrafts([]));
  }, [guild.id]);

  return (
    <div className="space-y-5">
      <PageHeader icon={Swords} title="Draft LoL" description="/draft pega as 10 pessoas da sua call, sorteia dois times de 5 e manda o link de um draft de League of Legends: banimentos, escolhas e série MD1, MD3 ou MD5.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar o draft" />
      </PageHeader>

      <Section title="Como funciona">
        <ol className="grid gap-3 text-sm text-soft md:grid-cols-4">
          {[
            ['Entre na call', 'Com as 10 pessoas e use /draft. Faltou gente? O bot avisa e pede para escolher quem falta.'],
            ['Times sorteados', 'O bot divide em Time 1 e Time 2. As duplas abaixo ficam sempre em times opostos.'],
            ['Draft no site', 'Com oposto1 e oposto2 no /draft, os dois viram capitães e só eles abrem o link do time. Sem eles, cada jogador pega o link em Meu link. Ordem de torneio: 6 bans, 6 picks, 4 bans e 4 picks.'],
            ['Resultado', 'Só quem começou o draft diz quem venceu, mexe nos times e encerra. A série segue até alguém fechar.'],
          ].map(([title, text], i) => (
            <li key={title} className="rounded-md border border-line bg-bg/60 p-3.5">
              <span className="font-mono text-xs text-brand">{String(i + 1).padStart(2, '0')}</span>
              <p className="mt-1 font-bold text-paper">{title}</p>
              <p className="mt-1 text-xs text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Quem pode usar /draft">
          <Field label="Cargos" hint="Sem nenhum cargo, todo mundo pode. A administração sempre pode.">
            <RolePicker value={d.roles} onChange={(v) => s.set('roles', v)} />
          </Field>
          <Field label="Canal de resultados" hint="Quando uma série termina, o bot manda o placar aqui (opcional).">
            <ChannelPicker value={d.logChannelId} onChange={(v) => s.set('logChannelId', v)} placeholder="Sem canal de resultados" />
          </Field>
        </Section>

        <Section title="Padrão do draft">
          <Field label="Série" hint="Quem usa /draft pode trocar na hora (opção formato).">
            <Choice
              id="draft-format"
              cols={3}
              value={d.format}
              onChange={(v) => s.set('format', v)}
              options={[
                ['bo1', 'MD1', '1 jogo'],
                ['bo3', 'MD3', 'quem ganhar 2'],
                ['bo5', 'MD5', 'quem ganhar 3'],
              ]}
            />
          </Field>
          <Field label="Tempo para cada banimento e escolha" hint="Acabou o tempo: trava o campeão marcado; sem nada marcado, o banimento passa e a escolha é sorteada.">
            <div className="flex flex-wrap gap-1.5">
              {TIMERS.map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => s.set('timer', v)}
                  className={`h-9 rounded-md border px-3 text-xs font-bold transition-colors ${d.timer === v ? 'border-brand bg-brand text-ink' : 'border-line-2 text-soft hover:border-paper'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
          <Field inline label="Fearless" hint="Campeão escolhido num jogo não pode ser usado de novo na mesma série (como no CBLOL e no mundial).">
            <Toggle checked={d.fearless} onChange={(v) => s.set('fearless', v)} label="Fearless" />
          </Field>
          <Field inline label="Trocar de lado a cada jogo" hint="Quem foi lado azul no jogo 1 vai para o vermelho no jogo 2.">
            <Toggle checked={d.swapSides} onChange={(v) => s.set('swapSides', v)} label="Trocar de lado" />
          </Field>
        </Section>
      </div>

      <Section
        title="Sempre em times opostos"
        description="Duplas que nunca caem no mesmo time quando as duas estão no draft. Na hora, as opções oposto1 e oposto2 do /draft também ficam em times opostos e viram os capitães (só os dois banem e escolhem)."
        action={
          <button
            type="button"
            disabled={pairs.length >= 10}
            onClick={() => s.set('pairs', [...pairs, { a: null, b: null }])}
            className="label inline-flex items-center gap-1.5 rounded-md border border-line-2 px-3 py-2 font-bold text-soft hover:border-paper disabled:opacity-40"
          >
            <Plus className="size-3.5" /> Nova dupla
          </button>
        }
      >
        {pairs.length ? (
          <div className="space-y-2.5">
            {pairs.map((p, i) => (
              <div key={i} className="grid items-center gap-2 rounded-md border border-line bg-bg/60 p-2.5 md:grid-cols-[1fr_auto_1fr_auto]">
                <MemberPicker value={p.a} onChange={(v) => setPair(i, 'a', v)} exclude={[p.b].filter(Boolean)} placeholder="Primeira pessoa…" />
                <span className="label text-center !text-[10px] text-muted">contra</span>
                <MemberPicker value={p.b} onChange={(v) => setPair(i, 'b', v)} exclude={[p.a].filter(Boolean)} placeholder="Segunda pessoa…" />
                <button type="button" onClick={() => s.set('pairs', pairs.filter((_, j) => j !== i))} className="justify-self-end rounded-sm p-2 text-muted hover:bg-surface-3 hover:text-bad" aria-label="Tirar dupla">
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Nenhuma dupla. Os times saem 100% no sorteio.</p>
        )}
      </Section>

      <Section title="Últimos drafts">
        {drafts === null ? (
          <p className="text-sm text-muted">Carregando…</p>
        ) : drafts.length ? (
          <div className="divide-y divide-line">
            {drafts.map((x) => {
              const [label, tone] = STATUS[x.status] ?? ['—', 'muted'];
              return (
                <div key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3">
                  <Badge tone={tone}>{label}</Badge>
                  <span className="font-mono text-sm">
                    {FORMAT_LABEL[x.format]} · <b className={x.winner === 'a' ? 'text-brand' : ''}>{x.score.a}</b> × <b className={x.winner === 'b' ? 'text-brand' : ''}>{x.score.b}</b>
                  </span>
                  {x.winner && (
                    <span className="inline-flex items-center gap-1 text-xs text-brand">
                      <Trophy className="size-3.5" /> {x.winner === 'a' ? 'Time 1' : 'Time 2'}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">
                    por <span translate="no">{x.host}</span> · {new Date(x.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <a href={x.url} target="_blank" rel="noreferrer" className="label inline-flex items-center gap-1 text-soft hover:text-brand">
                    ver <ExternalLink className="size-3.5" />
                  </a>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty icon={Swords} title="Nenhum draft ainda">
            <p>Entre numa call com 10 pessoas e use /draft no Discord.</p>
          </Empty>
        )}
      </Section>

      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
