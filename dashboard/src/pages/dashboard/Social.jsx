import { useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { MessageCircle } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker } from '../../components/pickers.jsx';
import { Field, Input, NumberInput, PageHeader, Section, Toggle, cx, ease, spring } from '../../components/ui.jsx';

/** Prévia de como o post aparece no canal (o cartão é gerado pelo próprio bot). */
function TellPreview({ tell }) {
  const { guild } = useGuild();
  const [loaded, setLoaded] = useState(false);
  const src = `/api/guilds/${guild.id}/tellonym/preview?theme=${tell.theme}&anon=${tell.allowAnonymous ? 1 : 0}`;
  return (
    <div className="rounded-md bg-[#313338] p-4">
      {/^https?:\/\//.test(tell.bannerUrl) && <img src={tell.bannerUrl} alt="" className="mx-auto mb-3 max-h-24 object-contain" />}
      <p className="mb-2 border-l-4 border-[#4e5058] pl-2.5 text-sm text-[#dbdee1]">
        <b>Para:</b> <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">@usuario_marcado</span>
      </p>
      <div className="relative min-h-24 overflow-hidden rounded-lg">
        <AnimatePresence mode="wait">
          <motion.img
            key={src}
            src={src}
            alt="Prévia do cartão"
            onLoad={() => setLoaded(true)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: loaded ? 1 : 0.3, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease }}
            className="w-full max-w-[420px] rounded-lg"
          />
        </AnimatePresence>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {tell.allowReplies && (
          <>
            <span className="flex items-center gap-1.5 rounded bg-[#4e5058] px-3 py-1.5 text-xs font-semibold text-white">
              <img src="/emojis/bc_chat.png" alt="" className="size-4" /> Ver comentários
            </span>
            <span className="flex items-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white">
              <img src="/emojis/bc_reply.png" alt="" className="size-4" /> Responder
            </span>
          </>
        )}
        <span className="flex items-center rounded bg-[#4e5058] px-2.5 py-1.5">
          <img src="/emojis/bc_flag.png" alt="" className="size-4" />
        </span>
      </div>
      {tell.reactions && <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#5865f2] bg-[#5865f2]/20 px-2 py-0.5 text-xs text-white">❤️ 1</span>}
    </div>
  );
}

export default function Social() {
  const s = useSection('social');
  const d = s.draft;
  const t = d.tellonym;
  return (
    <div className="space-y-5">
      <PageHeader icon={MessageCircle} title="Social" description="Tellonym com cartão no estilo do app e reputação. Instagram, stories e influencer têm página própria." />

      <Section
        title="Tellonym"
        description="Cada mensagem vira um cartão em imagem, com os botões Ver comentários e Responder (sem criar tópico)."
        action={<Toggle checked={t.enabled} onChange={(v) => s.set('tellonym.enabled', v)} label="Ativar tellonym" />}
      >
        <div className="grid gap-6 xl:grid-cols-[1fr_1.05fr]">
          <div className="space-y-4">
            <Field label="Canal das mensagens">
              <ChannelPicker value={t.channelId} onChange={(v) => s.set('tellonym.channelId', v)} />
            </Field>
            <Field label="Estilo do cartão">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['claro', 'Claro', 'igual ao app'],
                  ['escuro', 'Escuro', 'identidade Baicon'],
                ].map(([value, title, hint]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => s.set('tellonym.theme', value)}
                    className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', t.theme === value ? 'border-brand' : 'border-line-2 hover:border-paper')}
                  >
                    {t.theme === value && <motion.span layoutId="tell-theme" transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                    <span className="relative flex items-center gap-2 text-sm font-bold">
                      <span className={cx('size-3.5 rounded-sm border', value === 'claro' ? 'border-line-2 bg-white' : 'border-brand bg-[#141413]')} />
                      {title}
                    </span>
                    <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Banner acima de cada post (URL)" hint="Opcional — PNG/GIF, como uma arte “TELLONYM” do servidor">
              <Input value={t.bannerUrl} onChange={(e) => s.set('tellonym.bannerUrl', e.target.value)} placeholder="https://…/banner.png" />
            </Field>
            <Field inline label="Permitir anônimo" hint="Mostra a caixa “enviar anonimamente” (vem marcada)">
              <Toggle checked={t.allowAnonymous} onChange={(v) => s.set('tellonym.allowAnonymous', v)} />
            </Field>
            <Field inline label="Comentários" hint="Botões “Ver comentários” e “Responder”. As respostas aparecem só para quem clica — sem criar tópico.">
              <Toggle checked={t.allowReplies} onChange={(v) => s.set('tellonym.allowReplies', v)} />
            </Field>
            <AnimatePresence initial={false}>
              {t.allowReplies && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease }} className="overflow-hidden">
                  <Field label="Quem pode responder">
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        ['target', 'Só quem foi marcado', 'como no app Tellonym'],
                        ['everyone', 'Qualquer membro', 'vira uma conversa'],
                      ].map(([value, title, hint]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => s.set('tellonym.replyMode', value)}
                          className={cx('relative rounded-md border px-3 py-2.5 text-left transition-colors', t.replyMode === value ? 'border-brand' : 'border-line-2 hover:border-paper')}
                        >
                          {t.replyMode === value && <motion.span layoutId="tell-reply" transition={spring} className="absolute inset-0 rounded-md bg-brand/10" />}
                          <span className="relative block text-sm font-bold">{title}</span>
                          <span className="relative mt-0.5 block text-xs text-muted">{hint}</span>
                        </button>
                      ))}
                    </div>
                  </Field>
                </motion.div>
              )}
            </AnimatePresence>
            <Field inline label="Marcar a pessoa" hint="Notifica quem recebeu o tellonym">
              <Toggle checked={t.mentionTarget} onChange={(v) => s.set('tellonym.mentionTarget', v)} />
            </Field>
            <Field inline label="Reação ❤️ automática" hint="O bot reage para o pessoal curtir">
              <Toggle checked={t.reactions} onChange={(v) => s.set('tellonym.reactions', v)} />
            </Field>
            <Field label="Log dos autores reais" hint="Para a moderação identificar abusos (anônimos e denúncias). Vazio usa o log de Mensagens.">
              <ChannelPicker value={t.logChannelId} onChange={(v) => s.set('tellonym.logChannelId', v)} />
            </Field>
          </div>
          <div>
            <p className="label mb-2 text-muted">Pré-visualização</p>
            <TellPreview tell={t} />
          </div>
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Reputação">
          <Field label="Intervalo entre reputações (horas)" hint="Níveis VIP podem ter um intervalo menor (VIP → Permissões → Economia)." className="max-w-xs">
            <NumberInput min={1} max={168} value={d.repCooldownHours} onChange={(v) => s.set('repCooldownHours', v)} />
          </Field>
        </Section>
        <Section title="Influencers">
          <p className="text-sm text-muted">
            O canal e o cargo do <code className="text-paper">/influencer</code> ficam na página{' '}
            <Link to="../instagram" className="font-bold text-brand underline">
              Instagram e influencer
            </Link>
            , junto com o feed e os stories.
          </p>
        </Section>
      </div>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
