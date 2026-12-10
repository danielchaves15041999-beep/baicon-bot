import { useState } from 'react';
import { motion } from 'motion/react';
import { BadgeCheck, Camera, Clock3, Eraser } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelMultiPicker, ChannelPicker, RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Button, Field, NumberInput, PageHeader, Section, Toggle, cx, ease } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';

const STEPS = [
  ['Manda a foto', 'O membro manda uma foto ou vídeo no canal do feed. O texto da mensagem vira a legenda.'],
  ['Vira um post', 'O bot apaga a mensagem e reposta por webhook, com o nome e a foto de quem postou.'],
  ['Curtir e comentar', 'Qualquer um curte, comenta e vê os comentários. Quem postou recebe aviso por DM.'],
  ['Stories somem', 'O canal de stories é limpo inteiro todo dia no horário que você escolher (ou cada story some X horas depois).'],
];

/** Botão "Limpar agora" do canal de stories. */
function ClearNow({ disabled }) {
  const { guild } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const run = async () => {
    if (!sure) return setSure(true);
    setBusy(true);
    try {
      const r = await api(`/guilds/${guild.id}/instagram/stories/clear`, { method: 'POST' });
      toast.ok(`Canal limpo: ${r.removed} mensagem(ns) apagada(s).`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      setSure(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" variant={sure ? 'danger' : 'secondary'} icon={Eraser} loading={busy} disabled={disabled} onClick={run}>
        {sure ? 'Confirmar: apagar tudo do canal' : 'Limpar o canal agora'}
      </Button>
      <span className="text-xs text-muted">{disabled ? 'Escolha o canal e salve antes.' : 'Apaga todas as mensagens do canal de stories.'}</span>
    </div>
  );
}

const COMMANDS = [
  ['/instagram perfil', 'Perfil com posts, seguidores, curtidas recebidas, stories no ar e botão Seguir.'],
  ['/instagram postar', 'Posta pelo comando (upload no modal), sem precisar ir até o canal.'],
  ['/instagram story', 'Posta um story pelo comando.'],
  ['/influencer postar', 'Postagem de influencer no canal escolhido abaixo, com curtir e os botões das redes.'],
  ['/influencer redes', 'A pessoa salva o Instagram, TikTok, X, YouTube e Twitch dela (aparecem no /perfil e nas postagens de influencer).'],
];

/** Como a postagem do /influencer aparece no Discord. */
function InfluencerPreview() {
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#d4ff3f] font-black text-[#141413]">B</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm">
            <b className="text-white">Baicon</b>
            <span className="rounded bg-[#5865f2] px-1 text-[10px] font-bold text-white">APP</span>
            <span className="text-xs text-[#949ba4]">hoje às 14:32</span>
          </p>
          <div className="mt-1.5 max-w-[420px] rounded-md border-l-4 border-[#d4ff3f] bg-[#2b2d31] p-3">
            <p className="text-sm">
              <b className="text-white">Influencer:</b> <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">@Ana</span>
            </p>
            <p className="text-sm">look de hoje ✨</p>
            <div className="mt-2 grid aspect-[4/3] place-items-center rounded border border-dashed border-[#4e5058] bg-[#1e1f22] text-[#949ba4]">
              <Camera className="size-8 opacity-50" />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <DcButton emoji="bc:like">12</DcButton>
              <DcButton emoji="bc:discord">Discord ↗</DcButton>
              <DcButton emoji="bc:instagram">Instagram ↗</DcButton>
              <DcButton emoji="bc:tiktok">TikTok ↗</DcButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Influencer: sistema próprio (/influencer), configurado aqui na mesma página do Instagram. */
function InfluencerSection({ s }) {
  const inf = s.draft.influencer;
  return (
    <Section
      title="Influencer"
      description="Postagem pelo /influencer postar, com foto ou vídeo, curtidas e os botões das redes da pessoa. É separado do feed: não apaga mensagens nem usa webhook."
      action={<Toggle checked={inf.enabled} onChange={(v) => s.set('influencer.enabled', v)} label="Ativar influencer" />}
    >
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <Field label="Canal das postagens">
            <ChannelPicker value={inf.channelId} onChange={(v) => s.set('influencer.channelId', v)} />
          </Field>
          <Field label="Cargo de influencer" hint="Vazio = qualquer membro pode postar">
            <RoleSinglePicker value={inf.roleId} onChange={(v) => s.set('influencer.roleId', v)} placeholder="Qualquer membro" />
          </Field>
          <ul className="space-y-2 rounded-md border border-line bg-bg/60 p-3 text-sm">
            <li>
              <code className="font-bold text-brand">/influencer postar</code> <span className="text-muted">abre o formulário com até 4 fotos ou vídeos, legenda e a rede em destaque.</span>
            </li>
            <li>
              <code className="font-bold text-brand">/influencer redes</code> <span className="text-muted">salva Instagram, TikTok, X, YouTube e Twitch. Viram botões na postagem e aparecem no /perfil.</span>
            </li>
          </ul>
        </div>
        <div>
          <p className="label mb-2 text-muted">Pré-visualização</p>
          <InfluencerPreview />
        </div>
      </div>
    </Section>
  );
}

/** Botão no visual do Discord. */
function DcButton({ emoji, children }) {
  return (
    <span className="flex items-center gap-1.5 rounded bg-[#4e5058] px-3 py-1.5 text-xs font-semibold text-white">
      {emoji && <EmojiGlyph value={emoji} size={16} />}
      {children}
    </span>
  );
}

/** Como o post (ou story) aparece no Discord. */
function Preview({ d, story }) {
  const { guild } = useGuild();
  const st = d.stories;
  const webhook = story ? st.webhook : d.webhook;
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f47fff] font-bold text-white">{webhook ? 'A' : 'B'}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm">
            <b className="text-white">{webhook ? 'Ana' : 'Baicon'}</b>
            <span className="rounded bg-[#5865f2] px-1 text-[10px] font-bold text-white">APP</span>
            <span className="text-xs text-[#949ba4]">hoje às 14:32</span>
          </p>
          <div className="mt-1.5 max-w-[420px] rounded-md border-l-4 border-[#d4ff3f] bg-[#2b2d31] p-3">
            {!webhook && (
              <div className="mb-2 flex items-center gap-2">
                <span className="size-8 rounded-full bg-[#f47fff]" />
                <div>
                  <p className="flex items-center gap-1 text-sm font-bold text-white">
                    Ana {d.verifiedRoles.length > 0 && <img src="/emojis/bc_verify.png" alt="" className="size-4" />}
                  </p>
                  <p className="text-xs text-[#949ba4]">@ana{story ? ' · story' : ''}</p>
                </div>
              </div>
            )}
            {story && (
              <p className="mb-2 flex items-center gap-1 text-xs text-[#949ba4]">
                <img src="/emojis/bc_camera.png" alt="" className="size-3.5" /> <b>Story</b> · {st.mode === 'each' ? `some em ${st.hours} horas` : `some às ${String(st.clearHour).padStart(2, '0')}h`}
              </p>
            )}
            <div className={cx('grid place-items-center rounded border border-dashed border-[#4e5058] bg-[#1e1f22] text-[#949ba4]', story ? 'aspect-[9/12] max-w-[220px]' : 'aspect-[4/3]')}>
              <Camera className="size-8 opacity-50" />
            </div>
            {story ? (
              <p className="mt-2 text-sm">fim de tarde 🌅</p>
            ) : (
              <>
                <p className="mt-2 text-sm">
                  <b className="text-white">Ana</b> {d.verifiedRoles.length > 0 && <img src="/emojis/bc_verify.png" alt="" className="inline size-4 align-text-bottom" />} fim de tarde no {guild.name} 🌅
                </p>
                {d.comments && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-[#949ba4]">
                    <img src="/emojis/bc_chat.png" alt="" className="size-3.5" /> <b className="text-[#dbdee1]">Kai</b> que foto linda
                  </p>
                )}
                <p className="mt-0.5 text-xs text-[#949ba4]">há 2 minutos</p>
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <DcButton emoji={(story ? st.likeEmoji : d.likeEmoji) || 'bc:like'}>12</DcButton>
              {story ? st.replies && <DcButton emoji={st.replyEmoji || 'bc:reply'}>Responder</DcButton> : d.comments && (
                <>
                  <DcButton emoji={d.commentEmoji || 'bc:chat'}>Comentar</DcButton>
                  <DcButton>1 comentário</DcButton>
                </>
              )}
              <DcButton emoji="bc:profile">Perfil</DcButton>
              <DcButton emoji="bc:clear" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Instagram() {
  const s = useSection('instagram');
  const d = s.draft;
  const st = d.stories;
  return (
    <div className="space-y-5">
      <PageHeader icon={Camera} title="Instagram, stories e influencer" description="Fotos e vídeos viram posts no estilo do Instagram, com o nome e a foto de quem postou. Stories somem sozinhos. O Influencer (/influencer) fica no fim da página.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar Instagram" />
      </PageHeader>

      <Section title="Como funciona">
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map(([title, body], i) => (
            <motion.li key={title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease, delay: 0.06 * i }} className="rounded-md border border-line-2 bg-surface-2 p-4">
              <span className="font-mono text-xs font-bold text-brand">{String(i + 1).padStart(2, '0')}</span>
              <p className="mt-2 text-sm font-extrabold uppercase tracking-wide">{title}</p>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </motion.li>
          ))}
        </ol>
        <p className="text-xs text-muted">O bot precisa das permissões Gerenciar webhooks e Gerenciar mensagens nesses canais.</p>
      </Section>

      <Section title="Feed" description="Os canais onde cada foto ou vídeo vira um post.">
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <Field label="Canais do feed" hint="Pode ser mais de um (ex.: #instagram e #fotos)">
              <ChannelMultiPicker value={d.channels} onChange={(v) => s.set('channels', v)} placeholder="Escolha os canais" />
            </Field>
            <Field label="Quem pode postar" hint="Vazio = qualquer membro. A moderação e os níveis VIP com “Posta no Instagram” sempre podem.">
              <RolePicker value={d.roles} onChange={(v) => s.set('roles', v)} placeholder="Todos podem postar" />
            </Field>
            <Field label="Selo de verificado" hint="Quem tem um desses cargos ganha o selo ao lado do nome">
              <RolePicker value={d.verifiedRoles} onChange={(v) => s.set('verifiedRoles', v)} placeholder="Ninguém tem selo" />
            </Field>
            <Field inline label="Postar com o nome e a foto da pessoa" hint="Usa webhook. Desligado, o bot posta e mostra a pessoa dentro do post.">
              <Toggle checked={d.webhook} onChange={(v) => s.set('webhook', v)} />
            </Field>
            <Field inline label="Comentários" hint="Botões Comentar e Ver comentários. O autor e a moderação apagam comentários.">
              <Toggle checked={d.comments} onChange={(v) => s.set('comments', v)} />
            </Field>
            <Field inline label="Avisar o autor por DM" hint="Quando alguém comenta no post">
              <Toggle checked={d.notifyComments} onChange={(v) => s.set('notifyComments', v)} />
            </Field>
            <Field inline label="Só foto e vídeo no canal" hint="Mensagem sem foto/vídeo é apagada (a moderação pode conversar)">
              <Toggle checked={d.onlyMedia} onChange={(v) => s.set('onlyMedia', v)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Intervalo entre posts (min)" hint="0 = sem limite">
                <NumberInput min={0} max={1440} value={d.cooldownMinutes} onChange={(v) => s.set('cooldownMinutes', v)} />
              </Field>
              <Field label="Log de posts apagados" hint="Vazio = log de mensagens">
                <ChannelPicker value={d.logChannelId} onChange={(v) => s.set('logChannelId', v)} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-6 border-t border-line pt-4">
              <div className="flex items-center gap-3">
                <EmojiPicker value={d.likeEmoji} onChange={(v) => s.set('likeEmoji', v || 'bc:like')} />
                <p className="text-sm font-bold">Emoji de curtir</p>
              </div>
              <div className="flex items-center gap-3">
                <EmojiPicker value={d.commentEmoji} onChange={(v) => s.set('commentEmoji', v || 'bc:chat')} />
                <p className="text-sm font-bold">Emoji de comentar</p>
              </div>
            </div>
          </div>
          <div>
            <p className="label mb-2 text-muted">Pré-visualização</p>
            <Preview d={d} />
            <p className="mt-3 flex items-start gap-2 text-xs text-muted">
              <BadgeCheck className="mt-0.5 size-3.5 shrink-0 text-brand" /> O selo aparece para quem tem um dos cargos de verificado.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Stories" description="Foto ou vídeo que fica no ar por algumas horas e some sozinho." action={<Toggle checked={st.enabled} onChange={(v) => s.set('stories.enabled', v)} label="Ativar stories" />}>
        <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <Field label="Canal dos stories">
              <ChannelPicker value={st.channelId} onChange={(v) => s.set('stories.channelId', v)} />
            </Field>
            <Field label="Quem pode postar story" hint="Vazio = qualquer membro. A moderação e os níveis VIP com “Posta stories” sempre podem.">
              <RolePicker value={st.roles} onChange={(v) => s.set('stories.roles', v)} placeholder="Todos podem postar" />
            </Field>
            <Field label="Como os stories somem">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['clear', 'Limpa o canal todo dia', 'tudo some no mesmo horário'],
                  ['each', 'Cada story no seu tempo', 'some X horas depois de postado'],
                ].map(([value, title, hint]) => (
                  <button key={value} type="button" onClick={() => s.set('stories.mode', value)} className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', st.mode === value ? 'border-brand' : 'border-line-2 hover:border-paper')}>
                    {st.mode === value && <motion.span layoutId="story-mode" transition={{ type: 'spring', stiffness: 420, damping: 32 }} className="absolute inset-0 rounded-md bg-brand/10" />}
                    <span className="relative block text-sm font-bold">{title}</span>
                    <span className="relative block text-xs text-muted">{hint}</span>
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {st.mode === 'each' ? (
                <Field label="Some depois de (horas)" hint="De 1 a 168 (7 dias)">
                  <NumberInput min={1} max={168} value={st.hours} onChange={(v) => s.set('stories.hours', v)} />
                </Field>
              ) : (
                <Field label="Horário da limpeza" hint="Horário de Brasília. 0 = meia-noite.">
                  <NumberInput min={0} max={23} value={st.clearHour} onChange={(v) => s.set('stories.clearHour', v)} />
                </Field>
              )}
              <Field label="Stories no ar por pessoa">
                <NumberInput min={1} max={20} value={st.maxActive} onChange={(v) => s.set('stories.maxActive', v)} />
              </Field>
            </div>
            <Field inline label="Transformar em story com botões" hint="Repostar com curtir/responder. Desligado: a mensagem fica como a pessoa mandou e só some na limpeza.">
              <Toggle checked={st.repost} onChange={(v) => s.set('stories.repost', v)} />
            </Field>
            {st.mode !== 'each' && <ClearNow disabled={!st.channelId || s.dirty} />}
            <Field inline label="Responder story" hint="A resposta chega por DM para quem postou">
              <Toggle checked={st.replies} onChange={(v) => s.set('stories.replies', v)} />
            </Field>
            <Field inline label="Postar com o nome e a foto da pessoa" hint="Usa webhook, igual ao feed">
              <Toggle checked={st.webhook} onChange={(v) => s.set('stories.webhook', v)} />
            </Field>
            <div className="flex flex-wrap gap-6 border-t border-line pt-4">
              <div className="flex items-center gap-3">
                <EmojiPicker value={st.likeEmoji} onChange={(v) => s.set('stories.likeEmoji', v || 'bc:like')} />
                <p className="text-sm font-bold">Emoji de curtir</p>
              </div>
              <div className="flex items-center gap-3">
                <EmojiPicker value={st.replyEmoji} onChange={(v) => s.set('stories.replyEmoji', v || 'bc:reply')} />
                <p className="text-sm font-bold">Emoji de responder</p>
              </div>
            </div>
          </div>
          <div>
            <p className="label mb-2 text-muted">Pré-visualização</p>
            <Preview d={d} story />
            <p className="mt-3 flex items-start gap-2 text-xs text-muted">
              <Clock3 className="mt-0.5 size-3.5 shrink-0 text-brand" /> {st.mode === 'each' ? 'Cada story some sozinho quando o tempo dele acaba, mesmo se o bot reiniciar.' : `Todo dia às ${String(st.clearHour).padStart(2, '0')}h o canal inteiro é limpo.`}
            </p>
          </div>
        </div>
      </Section>

      <InfluencerSection s={s} />

      <Section title="Comandos">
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
