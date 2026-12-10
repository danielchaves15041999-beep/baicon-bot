import { motion } from 'motion/react';
import { Paintbrush, RotateCcw } from 'lucide-react';
import { useSection, SaveBar } from './GuildContext.jsx';
import { Badge, Button, ColorInput, Field, PageHeader, Section, cx, spring } from '../../components/ui.jsx';

// mesmas cores e sistemas do bot (bot/src/lib/ui.js e bot/src/lib/systems.js)
const DEFAULTS = { success: '#22c55e', danger: '#ef4444', warning: '#f59e0b', info: '#3b82f6', pink: '#ec4899', gold: '#eab308' };
const NOTICES = [
  ['success', 'Deu certo', 'Confirmações e ações desfeitas (desban, desmute)'],
  ['danger', 'Erro e punições graves', 'Erros, ban e proteção automática'],
  ['warning', 'Alertas e castigos', 'Expulsão, castigo, mute, advertência'],
  ['info', 'Informações', 'Alertas leves e avisos'],
];
const SYSTEMS = [
  ['firstLady', 'Primeira dama', 'gold', '👑 Nova primeira dama'],
  ['vip', 'VIP', null, '💎 Seu VIP'],
  ['family', 'Família', null, '👪 Família Silva'],
  ['moderation', 'Moderação', null, '🛡️ Painel de cargos'],
  ['protection', 'Proteção', null, '🚨 Raid detectado'],
  ['tickets', 'Tickets', null, '🎫 Atendimento'],
  ['instagram', 'Instagram e influencer', 'pink', '📸 Post da Ana'],
  ['tellonym', 'Tellonym', 'pink', '💌 Novo tellonym'],
  ['social', 'Perfil e reputação', null, '👤 Perfil de Dan'],
  ['economy', 'Economia e loja', null, '🛒 Loja do servidor'],
  ['staff', 'Staff e ranking', null, '📈 Movimentação'],
  ['welcome', 'Boas-vindas', null, '👋 Bem-vindo(a)!'],
  ['leave', 'Saída de membro', 'danger', '🚪 Fulano saiu'],
];

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v ?? '');

/** Um card no visual do Discord, com a barra na cor. */
function Swatch({ color, title, body }) {
  return (
    <div className="rounded-md border-l-4 bg-[#2b2d31] px-3 py-2" style={{ borderLeftColor: color }}>
      <p className="truncate text-sm font-bold text-white">{title}</p>
      {body && <p className="truncate text-xs text-[#b5bac1]">{body}</p>}
    </div>
  );
}

export default function Colors() {
  const s = useSection('appearance');
  const d = s.draft;
  const c = d.colors ?? { systems: {} };
  const sys = c.systems ?? {};
  const accent = isHex(d.accentColor) ? d.accentColor : '#d4ff3f';
  const notice = (k) => (isHex(c[k]) ? c[k] : DEFAULTS[k]);
  // cor final de um sistema: própria > principal > padrão dele
  const baseOf = (base) => (base === 'danger' ? notice('danger') : base ? DEFAULTS[base] : accent);
  const finalOf = (key, base) => (sys[key] === 'accent' ? accent : isHex(sys[key]) ? sys[key] : baseOf(base));
  const setSys = (key, v) => {
    const next = { ...sys };
    if (v) next[key] = v;
    else delete next[key];
    s.set('colors.systems', next);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Paintbrush} title="Cores" description="A cor da barra lateral das mensagens do bot: a principal, a dos avisos e a de cada sistema. Vale só neste servidor." />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Section title="Cor principal" description="Usada na maioria dos painéis e cards (perfil, loja, ranking, VIP, tickets…) e em todo sistema que estiver em “Principal”.">
            <ColorInput value={d.accentColor} onChange={(v) => s.set('accentColor', v)} />
            <div className="flex flex-wrap gap-1.5">
              {['#d4ff3f', '#ffffff', '#ff7ab6', '#5aa9ff', '#b18cff', '#ffc53d', '#22c55e', '#ef4444'].map((h) => (
                <button key={h} type="button" onClick={() => s.set('accentColor', h)} title={h} aria-label={`Usar ${h}`} className={cx('size-7 rounded-sm border-2 transition-transform hover:scale-110', d.accentColor === h ? 'border-paper' : 'border-line-2')} style={{ background: h }} />
              ))}
            </div>
          </Section>

          <Section
            title="Avisos"
            description="Cores que dizem o que aconteceu. Valem em todos os sistemas."
            action={
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => NOTICES.forEach(([k]) => s.set(`colors.${k}`, ''))}>
                Padrão
              </Button>
            }
          >
            <div className="grid gap-3 md:grid-cols-2">
              {NOTICES.map(([k, label, hint]) => (
                <div key={k} className="space-y-2 rounded-md border border-line bg-bg/60 p-3">
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <span className="size-3 rounded-sm" style={{ background: notice(k) }} />
                    {label}
                    {!isHex(c[k]) && <Badge tone="muted">padrão</Badge>}
                  </p>
                  <p className="text-xs text-muted">{hint}</p>
                  <div className="flex items-center gap-2">
                    <ColorInput value={notice(k)} onChange={(v) => s.set(`colors.${k}`, v)} />
                    {isHex(c[k]) && (
                      <button type="button" onClick={() => s.set(`colors.${k}`, '')} className="rounded-sm p-1.5 text-muted hover:text-paper" title="Voltar ao padrão" aria-label="Voltar ao padrão">
                        <RotateCcw className="size-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section
            title="Cor de cada sistema"
            description="Padrão: a cor de sempre do sistema. Principal: segue a cor principal. Própria: a cor que você escolher. Erros continuam na cor de erro."
            action={
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => s.set('colors.systems', Object.fromEntries(SYSTEMS.map(([k]) => [k, 'accent'])))}>
                  Tudo na principal
                </Button>
                <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => s.set('colors.systems', {})}>
                  Padrão
                </Button>
              </div>
            }
          >
            <div className="grid gap-3 lg:grid-cols-2">
              {SYSTEMS.map(([k, label, base, sample]) => {
                const mode = sys[k] === 'accent' ? 'accent' : isHex(sys[k]) ? 'own' : 'default';
                const modes = base ? [['default', 'Padrão'], ['accent', 'Principal'], ['own', 'Própria']] : [['default', 'Principal'], ['own', 'Própria']];
                const shown = base ? mode : mode === 'accent' ? 'default' : mode;
                return (
                  <div key={k} className={cx('space-y-2.5 rounded-md border bg-bg/60 p-3', mode === 'own' ? 'border-brand/60' : 'border-line')}>
                    <div className="flex items-center gap-2">
                      <span className="size-3 rounded-sm" style={{ background: finalOf(k, base) }} />
                      <p className="flex-1 text-sm font-bold">{label}</p>
                      <div className="flex rounded-sm border border-line-2 p-0.5">
                        {modes.map(([m, name]) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSys(k, m === 'default' ? null : m === 'accent' ? 'accent' : isHex(sys[k]) ? sys[k] : finalOf(k, base))}
                            className={cx('relative rounded-[3px] px-2 py-0.5 text-[11px] font-bold', shown === m ? 'text-ink' : 'text-muted hover:text-paper')}
                          >
                            {shown === m && <motion.span layoutId={`mode-${k}`} transition={spring} className="absolute inset-0 rounded-[3px] bg-brand" />}
                            <span className="relative">{name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    {mode === 'own' && <ColorInput value={sys[k]} onChange={(v) => setSys(k, v)} />}
                    <Swatch color={finalOf(k, base)} title={sample} />
                  </div>
                );
              })}
            </div>
          </Section>
        </div>

        <div className="xl:sticky xl:top-24 xl:self-start">
          <Section title="Como fica">
            <div className="space-y-2 rounded-md bg-[#313338] p-3">
              <Swatch color={accent} title="✨ Painel do bot" body="Cor principal" />
              <Swatch color={finalOf('firstLady', 'gold')} title="👑 Nova primeira dama" body="Primeira dama" />
              <Swatch color={finalOf('tickets', null)} title="🎫 Ticket aberto" body="Tickets" />
              <Swatch color={notice('success')} title="✅ Cargo adicionado" body="Deu certo" />
              <Swatch color={notice('warning')} title="⏳ Castigo" body="Alertas e castigos" />
              <Swatch color={notice('danger')} title="🔨 Banimento" body="Erro e punições graves" />
            </div>
            <p className="text-xs text-muted">Salve e as próximas mensagens já saem com as cores novas. Painéis fixos (loja, ranking, tickets) mudam na próxima atualização.</p>
          </Section>
        </div>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
