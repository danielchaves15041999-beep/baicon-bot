import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DoorOpen, ImageIcon, Link2, Plus, Send, Shuffle, Timer, Trash2 } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RolePicker } from '../../components/pickers.jsx';
import { Button, Field, Input, PageHeader, Section, Spinner, Textarea, Toggle, cx } from '../../components/ui.jsx';
import { EmojiPicker } from '../../components/EmojiPicker.jsx';
import { Chip, Choice, StayOrDelete, fmtTime } from '../../components/choices.jsx';
import { DcBtn, DiscordMarkdown, useSystemAccent } from '../../components/PanelDesigner.jsx';
import { useApp, useToast } from '../../lib/context.jsx';
import { api } from '../../lib/api.js';

const VARS = ['{user}', '{username}', '{displayname}', '{server}', '{count}', '{id}'];
const CARD_VARS = ['{displayname}', '{username}', '{server}', '{count}'];
const CARD_DEFAULT = { enabled: false, title: 'BEM-VINDO(A)', subtitle: 'Você é o membro #{count}', background: '', color: '', shape: 'round', position: 'top' };
const GREET_DEFAULT = { enabled: false, label: 'Dar boas-vindas', emoji: '👋' };
const CARD_COLORS = ['#d4ff3f', '#efe9dc', '#ff7ab6', '#ffc53d', '#5aa9ff', '#b18cff', '#22c55e', '#ff5a4e'];

function fill(text, vars) {
  return String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

function VarChips({ onPick, list = VARS }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {list.map((v) => (
        <button key={v} type="button" onClick={() => onPick(v)} className="rounded-sm border border-line-2 bg-surface-3 px-2 py-0.5 font-mono text-xs text-brand hover:border-brand">
          {v}
        </button>
      ))}
    </div>
  );
}

/** Imagem de boas-vindas gerada pelo bot (prévia de verdade, com a sua foto). */
function useCardPreview(guildId, card) {
  const [img, setImg] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify([card.enabled, card.title, card.subtitle, card.background, card.color, card.shape]);
  useEffect(() => {
    if (!card.enabled) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await api(`/guilds/${guildId}/welcome/card`, { method: 'POST', body: { card } });
        if (alive) setImg(r.image);
      } catch {
        /* a prévia some, o resto continua */
      } finally {
        if (alive) setBusy(false);
      }
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guildId, key]);
  return { img, busy };
}

/** Como a mensagem aparece no Discord. */
function Preview({ d, vars, cardImg, cardBusy, variant }) {
  const { user } = useApp();
  const { channels } = useGuild();
  const accent = useSystemAccent('welcome');
  const card = { ...CARD_DEFAULT, ...(d.card ?? {}) };
  const greet = { ...GREET_DEFAULT, ...(d.greet ?? {}) };
  const messages = [d.message, ...(d.variants ?? []).map((v) => v.text)];
  const msg = messages[variant] ?? d.message;
  const head = [d.title ? `## ${fill(d.title, vars)}` : null, msg ? fill(msg, vars) : null].filter(Boolean).join('\n');
  const btns = [
    greet.enabled && { label: greet.label || 'Dar boas-vindas', emoji: greet.emoji, style: 'secondary', owner: true },
    ...(d.buttons ?? []).filter((b) => (b.label || b.emoji) && (b.channelId || /^https?:\/\//.test(b.url ?? ''))).map((b) => ({ label: b.label || (b.channelId ? `#${channels.find((c) => c.id === b.channelId)?.name ?? 'canal'}` : ''), emoji: b.emoji, style: 'link', owner: true })),
  ]
    .filter(Boolean)
    .slice(0, 5);
  const Card = () =>
    card.enabled ? (
      <div className="relative mt-2 overflow-hidden rounded-md bg-[#2b2d31]" style={{ aspectRatio: '1000 / 360' }}>
        {cardImg && <img src={cardImg} alt="" className="size-full object-cover" />}
        {(cardBusy || !cardImg) && (
          <span className="absolute inset-0 grid place-items-center">
            <Spinner />
          </span>
        )}
      </div>
    ) : null;
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-brand font-black text-ink">B</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">
            Baicon <span className="ml-1 rounded-[3px] bg-[#5865f2] px-1 text-[10px] font-bold text-white">APP</span>
            <span className="ml-2 text-xs font-normal text-[#949ba4]">Hoje às 12:00</span>
          </p>
          <AnimatePresence mode="wait">
            <motion.div key={d.enabled ? 'on' : 'off'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: d.enabled ? 1 : 0.4, y: 0 }} className="mt-1.5 overflow-hidden rounded-lg bg-[#393a41]/60 p-4" style={{ borderLeft: `4px solid ${accent}` }}>
              {card.position !== 'bottom' && <Card />}
              <div className="mt-1 flex items-start gap-3">
                <div className="min-w-0 flex-1 text-sm">
                  <DiscordMarkdown text={head} />
                </div>
                {d.showAvatar !== false && (user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="size-[72px] shrink-0 rounded-md" /> : <span className="size-[72px] shrink-0 rounded-md bg-[#4e5058]" />)}
              </div>
              {card.position === 'bottom' && <Card />}
              {/^https?:\/\//.test(d.imageUrl ?? '') && <img src={d.imageUrl} alt="" className="mt-2 max-h-48 w-full rounded-md object-cover" />}
              {d.showFooter !== false && (
                <>
                  <div className="my-3 h-px bg-[#3f4147]" />
                  <p className="text-xs text-[#949ba4]">{vars.username} • conta criada há 2 anos</p>
                </>
              )}
              {btns.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {btns.map((b, i) => (
                    <DcBtn key={i} b={b} />
                  ))}
                </div>
              )}
              {greet.enabled && <p className="mt-2 text-xs text-[#949ba4]">👋 Boas-vindas de @Ana, @Leo e mais 3</p>}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      {d.deleteAfter > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-[#949ba4]">
          <Timer className="size-3.5" /> Some do chat depois de {fmtTime(d.deleteAfter)}.
        </p>
      )}
    </div>
  );
}

export default function Welcome() {
  const { guild } = useGuild();
  const { user } = useApp();
  const toast = useToast();
  const s = useSection('welcome');
  const d = s.draft;
  const card = { ...CARD_DEFAULT, ...(d.card ?? {}) };
  const greet = { ...GREET_DEFAULT, ...(d.greet ?? {}) };
  const variants = d.variants ?? [];
  const links = d.buttons ?? [];
  const [testing, setTesting] = useState(false);
  const [variant, setVariant] = useState(0);
  const vars = { user: `@${user?.globalName ?? user?.username ?? 'membro'}`, username: user?.username ?? 'membro', displayname: user?.globalName ?? 'Membro', server: guild.name, count: guild.memberCount, id: user?.id ?? '0' };
  const { img: cardImg, busy: cardBusy } = useCardPreview(guild.id, card);
  const setCard = (k, v) => s.set('card', { ...card, [k]: v });
  const setGreet = (k, v) => s.set('greet', { ...greet, [k]: v });
  const setLink = (i, patch) => s.set('buttons', links.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const totalButtons = links.length + (greet.enabled ? 1 : 0);

  const test = async () => {
    setTesting(true);
    try {
      await api(`/guilds/${guild.id}/welcome/test`, { method: 'POST' });
      toast.ok('Mensagem de teste enviada no canal de boas-vindas!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={DoorOpen} title="Boas-vindas" description="Mensagem de entrada com imagem gerada, botões e variações sorteadas; fica no chat ou some sozinha. Também DM, cargos automáticos e mensagem de saída." />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Section title="Mensagem de entrada" action={<Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar boas-vindas" />}>
            <Field label="Canal">
              <ChannelPicker value={d.channelId} onChange={(v) => s.set('channelId', v)} />
            </Field>
            <Field label="Título">
              <Input value={d.title} maxLength={100} onChange={(e) => s.set('title', e.target.value)} />
            </Field>
            <Field label="Mensagem">
              <Textarea value={d.message} maxLength={2000} rows={5} onChange={(e) => s.set('message', e.target.value)} />
            </Field>
            <VarChips onPick={(v) => s.set('message', `${d.message}${v}`)} />
            <div className="space-y-3 rounded-md border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-bold">
                  <Shuffle className="size-4 text-brand" /> Variações
                  <span className="font-normal text-muted">o bot sorteia uma mensagem a cada pessoa que entra</span>
                </p>
                <Button size="sm" variant="secondary" icon={Plus} disabled={variants.length >= 10} onClick={() => s.set('variants', [...variants, { text: '' }])}>
                  Adicionar ({variants.length}/10)
                </Button>
              </div>
              {variants.map((v, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-2.5 w-6 shrink-0 font-mono text-xs text-muted">{String(i + 2).padStart(2, '0')}</span>
                  <Textarea rows={2} maxLength={2000} value={v.text} onChange={(e) => s.set('variants', variants.map((x, j) => (j === i ? { text: e.target.value } : x)))} placeholder="Ex.: Chegou mais um(a)! Bem-vindo(a), {user} 🎉" />
                  <button type="button" onClick={() => s.set('variants', variants.filter((_, j) => j !== i))} className="mt-1.5 rounded-sm p-2 text-muted hover:bg-bad/15 hover:text-bad" aria-label="Apagar variação">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
            <Field label="Imagem (URL)" hint="GIF ou imagem exibida abaixo da mensagem — opcional">
              <Input value={d.imageUrl} onChange={(e) => s.set('imageUrl', e.target.value)} placeholder="https://…" />
            </Field>
            <div className="grid gap-2 md:grid-cols-2">
              <Field inline label="Foto de quem entrou" hint="O ícone à direita da mensagem">
                <Toggle checked={d.showAvatar !== false} onChange={(v) => s.set('showAvatar', v)} />
              </Field>
              <Field inline label="Linha da conta" hint="Nome e idade da conta, embaixo">
                <Toggle checked={d.showFooter !== false} onChange={(v) => s.set('showFooter', v)} />
              </Field>
              <Field inline label="Ignorar bots" hint="Bots que entram não recebem boas-vindas">
                <Toggle checked={d.ignoreBots !== false} onChange={(v) => s.set('ignoreBots', v)} />
              </Field>
            </div>
            <Button variant="secondary" icon={Send} loading={testing} onClick={test} disabled={s.dirty}>
              {s.dirty ? 'Salve antes de testar' : 'Enviar teste'}
            </Button>
          </Section>

          <Section title="Ficar no chat ou apagar" description="A mensagem de boas-vindas pode ficar para sempre ou sumir sozinha (bom para canais movimentados).">
            <StayOrDelete id="wl-del" value={d.deleteAfter} onChange={(v) => s.set('deleteAfter', v)} what="a mensagem" />
            <Field inline label="Apagar se a pessoa sair" hint="Se quem entrou sair do servidor, a mensagem de boas-vindas dela some (vale por 7 dias)">
              <Toggle checked={!!d.deleteOnLeave} onChange={(v) => s.set('deleteOnLeave', v)} label="Apagar se a pessoa sair" />
            </Field>
          </Section>

          <Section title="Imagem de boas-vindas" description="O bot gera uma imagem com a foto e o nome de quem entrou." action={<Toggle checked={card.enabled} onChange={(v) => setCard('enabled', v)} label="Ativar imagem" />}>
            <div className={cx('space-y-4', !card.enabled && 'pointer-events-none opacity-40')}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Título grande">
                  <Input value={card.title} maxLength={60} onChange={(e) => setCard('title', e.target.value)} placeholder="BEM-VINDO(A)" />
                </Field>
                <div>
                  <Field label="Frase de baixo">
                    <Input value={card.subtitle} maxLength={120} onChange={(e) => setCard('subtitle', e.target.value)} placeholder="Você é o membro #{count}" />
                  </Field>
                  <VarChips list={CARD_VARS} onPick={(v) => setCard('subtitle', `${card.subtitle}${v}`.slice(0, 120))} />
                </div>
              </div>
              <Field label="Fundo (URL de imagem, opcional)" hint="Vazio usa o fundo liso. A imagem fica escurecida para o texto aparecer.">
                <Input value={card.background} onChange={(e) => setCard('background', e.target.value.trim())} placeholder="https://…/fundo.png" />
              </Field>
              <div>
                <span className="label mb-2 block text-muted">Cor</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Chip on={!card.color} onClick={() => setCard('color', '')}>
                    A das boas-vindas
                  </Chip>
                  {CARD_COLORS.map((c) => (
                    <button key={c} type="button" aria-label={c} aria-pressed={card.color === c} onClick={() => setCard('color', c)} className={cx('size-8 rounded-sm border-2 transition-transform', card.color === c ? 'scale-110 border-paper' : 'border-transparent')} style={{ background: c }} />
                  ))}
                  <span className="ml-1 inline-flex items-center gap-1.5">
                    <input type="color" value={/^#[0-9a-f]{6}$/i.test(card.color) ? card.color : '#d4ff3f'} onChange={(e) => setCard('color', e.target.value)} className="size-8 cursor-pointer rounded-sm border border-line-2 bg-transparent" aria-label="Outra cor" />
                  </span>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="label mb-2 block text-muted">Foto</span>
                  <Choice
                    id="wl-shape"
                    value={card.shape}
                    onChange={(v) => setCard('shape', v)}
                    options={[
                      ['round', 'Redonda'],
                      ['square', 'Quadrada'],
                    ]}
                  />
                </div>
                <div>
                  <span className="label mb-2 block text-muted">Onde fica</span>
                  <Choice
                    id="wl-pos"
                    value={card.position}
                    onChange={(v) => setCard('position', v)}
                    options={[
                      ['top', 'Antes do texto'],
                      ['bottom', 'Depois do texto'],
                    ]}
                  />
                </div>
              </div>
              {card.enabled && d.showAvatar !== false && <p className="text-xs text-muted">Dica: a imagem já mostra a foto. Se achar repetido, desligue “Foto de quem entrou” lá em cima.</p>}
            </div>
          </Section>

          <Section title="Botões" description={`Até 5 botões embaixo da mensagem (${totalButtons}/5).`}>
            <div className="space-y-3 rounded-md border border-line p-4">
              <Field inline label="Botão “Dar boas-vindas”" hint="Os membros clicam para dar oi; a mensagem mostra quem deu">
                <Toggle checked={greet.enabled} onChange={(v) => setGreet('enabled', v)} label="Botão Dar boas-vindas" />
              </Field>
              {greet.enabled && (
                <div className="grid grid-cols-[auto_1fr] items-end gap-3">
                  <Field label="Emoji">
                    <EmojiPicker value={greet.emoji} onChange={(v) => setGreet('emoji', v)} allowEmpty />
                  </Field>
                  <Field label="Texto do botão">
                    <Input value={greet.label} maxLength={40} onChange={(e) => setGreet('label', e.target.value)} placeholder="Dar boas-vindas" />
                  </Field>
                </div>
              )}
            </div>
            {links.map((b, i) => {
              const toChannel = b.channelId != null;
              return (
                <div key={i} className="space-y-3 rounded-md border border-line p-4">
                  <div className="grid grid-cols-[auto_1fr_auto] items-end gap-3">
                    <Field label="Emoji">
                      <EmojiPicker value={b.emoji} onChange={(v) => setLink(i, { emoji: v })} allowEmpty />
                    </Field>
                    <Field label="Texto do botão">
                      <Input value={b.label} maxLength={80} onChange={(e) => setLink(i, { label: e.target.value })} placeholder="Ex.: Regras" />
                    </Field>
                    <button type="button" onClick={() => s.set('buttons', links.filter((_, j) => j !== i))} className="mb-1 rounded-sm p-2 text-muted hover:bg-bad/15 hover:text-bad" aria-label="Apagar botão">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Chip on={toChannel} onClick={() => setLink(i, { channelId: b.channelId ?? '', url: '' })}>
                      Abre um canal
                    </Chip>
                    <Chip on={!toChannel} onClick={() => setLink(i, { channelId: null })}>
                      <Link2 className="size-3.5" /> Abre um link
                    </Chip>
                  </div>
                  {toChannel ? <ChannelPicker value={b.channelId || null} onChange={(v) => setLink(i, { channelId: v ?? '' })} /> : <Input value={b.url} onChange={(e) => setLink(i, { url: e.target.value.trim() })} placeholder="https://…" />}
                </div>
              );
            })}
            <Button size="sm" variant="secondary" icon={Plus} disabled={totalButtons >= 5} onClick={() => s.set('buttons', [...links, { label: '', emoji: '', url: '', channelId: '' }])}>
              Adicionar botão de link
            </Button>
          </Section>

          <Section title="Cargos automáticos" description="Dados a todo membro que entra (o cargo de “não registrado” da aba Registro também é aplicado).">
            <RolePicker value={d.autoRoles} onChange={(v) => s.set('autoRoles', v)} onlyAssignable placeholder="Nenhum" />
          </Section>

          <Section title="Mensagem no privado" action={<Toggle checked={d.dmEnabled} onChange={(v) => s.set('dmEnabled', v)} label="Ativar DM" />}>
            <Textarea value={d.dmMessage} maxLength={1500} rows={3} onChange={(e) => s.set('dmMessage', e.target.value)} />
            <Field inline label="Ícone do servidor" hint="A foto do servidor ao lado da mensagem">
              <Toggle checked={d.dmIcon !== false} onChange={(v) => s.set('dmIcon', v)} />
            </Field>
          </Section>

          <Section title="Mensagem de saída" action={<Toggle checked={d.leaveEnabled} onChange={(v) => s.set('leaveEnabled', v)} label="Ativar saída" />}>
            <Field label="Canal">
              <ChannelPicker value={d.leaveChannelId} onChange={(v) => s.set('leaveChannelId', v)} />
            </Field>
            <Field label="Mensagem">
              <Textarea value={d.leaveMessage} maxLength={1000} rows={2} onChange={(e) => s.set('leaveMessage', e.target.value)} />
            </Field>
            <Field inline label="Foto de quem saiu" hint="O ícone à direita da mensagem">
              <Toggle checked={d.leaveAvatar !== false} onChange={(v) => s.set('leaveAvatar', v)} />
            </Field>
            <div>
              <span className="label mb-2 block text-muted">Ficar no chat ou apagar</span>
              <StayOrDelete id="wl-leave-del" value={d.leaveDeleteAfter} onChange={(v) => s.set('leaveDeleteAfter', v)} what="a mensagem de saída" />
            </div>
          </Section>
        </div>

        <div className="xl:sticky xl:top-22 xl:self-start">
          <Section title="Pré-visualização">
            {variants.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-muted">Ver mensagem</span>
                {[d.message, ...variants.map((v) => v.text)].map((_, i) => (
                  <Chip key={i} on={variant === i} onClick={() => setVariant(i)}>
                    {String(i + 1).padStart(2, '0')}
                  </Chip>
                ))}
              </div>
            )}
            <Preview d={d} vars={vars} cardImg={cardImg} cardBusy={cardBusy} variant={variant} />
            {card.enabled && (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <ImageIcon className="size-3.5" /> A imagem acima é gerada de verdade, com a sua foto.
              </p>
            )}
          </Section>
        </div>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
