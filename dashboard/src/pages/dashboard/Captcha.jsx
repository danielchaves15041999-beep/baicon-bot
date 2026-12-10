import { useState } from 'react';
import { motion } from 'motion/react';
import { ScanFace, Send } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Button, Field, Input, NumberInput, PageHeader, Section, Toggle, cx, spring } from '../../components/ui.jsx';
import { EmojiPicker } from '../../components/EmojiPicker.jsx';
import { ButtonStyleField, LayoutFields, PanelPreview, RichTextarea, useSystemAccent } from '../../components/PanelDesigner.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

const DEMO = ['🍎', '🚀', '🐱', '🎸', '🌵'];

/** Mini simulação do desafio — dá para clicar. */
function Preview() {
  const [answer] = useState(2);
  const [state, setState] = useState(null);
  return (
    <div className="rounded-md border border-line bg-bg p-4">
      <p className="label mb-3 text-muted">Pré-visualização (clique!)</p>
      <div className="rounded-md border-l-[3px] border-brand bg-surface-2 p-4">
        <p className="font-extrabold">Clique em: gato</p>
        <div className="mt-3 flex gap-2">
          {DEMO.map((e, i) => (
            <motion.button
              key={e}
              whileTap={{ scale: 0.9 }}
              animate={state === 'wrong' && i !== answer ? { x: [0, -4, 4, -2, 0] } : {}}
              transition={spring}
              onClick={() => setState(i === answer ? 'ok' : 'wrong')}
              className={cx('grid size-11 place-items-center rounded-md border text-xl', state === 'ok' && i === answer ? 'border-brand bg-brand/20' : 'border-line-2 bg-surface-3 hover:border-paper')}
            >
              {e}
            </motion.button>
          ))}
        </div>
        <p className={cx('mt-3 text-sm', state === 'ok' ? 'text-brand' : state === 'wrong' ? 'text-bad' : 'text-muted')}>
          {state === 'ok' ? '✅ Verificado! O cargo foi liberado.' : state === 'wrong' ? '❌ Errado — um novo desafio aparece.' : 'O membro vê isto só para ele.'}
        </p>
      </div>
    </div>
  );
}

const PANEL_DEFAULT = {
  title: '🛡️ Verificação',
  text: 'Para liberar o servidor, prove que você não é um robô.\nClique no botão abaixo e escolha o emoji pedido.',
  image: '',
  buttonLabel: 'Verificar',
  buttonEmoji: '✅',
  buttonStyle: 'success',
};

/** Visual do painel com o botão "Verificar": título, texto, imagem, botão e organização. */
function PanelLook({ s }) {
  const p = { ...PANEL_DEFAULT, ...(s.draft.captcha.panel ?? {}) };
  const set = (k, v) => s.set('captcha.panel', { ...p, [k]: v });
  const accent = useSystemAccent('protection');
  return (
    <Section title="Painel “Verificar”" description="A mensagem fixa do canal de verificação: título, texto, imagem, o botão e onde cada coisa fica.">
      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <div className="space-y-4">
          <Field label="Título" hint="Pode começar com um emoji">
            <Input value={p.title} maxLength={80} onChange={(e) => set('title', e.target.value)} placeholder={PANEL_DEFAULT.title} />
          </Field>
          <div>
            <span className="label mb-2 block text-muted">Texto</span>
            <RichTextarea rows={6} maxLength={3000} value={p.text} onChange={(x) => set('text', x)} />
          </div>
          <Field label="Imagem (link)" hint="Opcional">
            <Input value={p.image} onChange={(e) => set('image', e.target.value.trim())} placeholder="https://…" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <Field label="Emoji do botão">
              <EmojiPicker value={p.buttonEmoji} onChange={(x) => set('buttonEmoji', x)} allowEmpty />
            </Field>
            <Field label="Texto do botão">
              <Input value={p.buttonLabel} maxLength={80} onChange={(e) => set('buttonLabel', e.target.value)} placeholder="Verificar" />
            </Field>
          </div>
          <div>
            <span className="label mb-2 block text-muted">Cor do botão</span>
            <ButtonStyleField value={p.buttonStyle} onChange={(x) => set('buttonStyle', x)} />
          </div>
          <div className="space-y-4 rounded-md border border-line p-4">
            <p className="label text-paper">Organização</p>
            <LayoutFields value={p.layout} onChange={(x) => set('layout', x)} system="protection" />
          </div>
        </div>
        <div className="xl:sticky xl:top-24 xl:self-start">
          <p className="label mb-2 text-muted">Pré-visualização</p>
          <PanelPreview
            layout={p.layout}
            head={`## ${p.title?.trim() || PANEL_DEFAULT.title}${p.text?.trim() ? `\n${p.text.trim()}` : ''}`}
            image={p.image}
            actions={[[{ label: p.buttonLabel?.trim() || 'Verificar', emoji: p.buttonEmoji, style: p.buttonStyle, owner: true }]]}
            accent={accent}
          />
        </div>
      </div>
    </Section>
  );
}

export default function Captcha() {
  const { guild } = useGuild();
  const toast = useToast();
  const s = useSection('protection');
  const c = s.draft.captcha;
  const [sending, setSending] = useState(false);

  const sendPanel = async () => {
    setSending(true);
    try {
      await api(`/guilds/${guild.id}/protection/captcha-panel`, { method: 'POST' });
      toast.ok('Painel de verificação enviado!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={ScanFace} title="Captcha" description="Quem entra recebe o cargo “não verificado” e só libera o servidor depois de clicar no emoji certo.">
        <div className="flex items-center gap-3">
          <span className="label text-muted">{c.enabled ? 'Ligado' : 'Desligado'}</span>
          <Toggle checked={c.enabled} onChange={(v) => s.set('captcha.enabled', v)} label="Ativar captcha" />
        </div>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Section title="Configuração">
          <Field label="Canal de verificação" hint="Onde fica o botão “Verificar”">
            <ChannelPicker value={c.channelId} onChange={(v) => s.set('captcha.channelId', v)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cargo “não verificado”" hint="Dado ao entrar. Deixe os canais invisíveis para ele.">
              <RoleSinglePicker value={c.unverifiedRoleId} onChange={(v) => s.set('captcha.unverifiedRoleId', v)} onlyAssignable />
            </Field>
            <Field label="Cargo “verificado”" hint="Opcional — dado ao passar">
              <RoleSinglePicker value={c.verifiedRoleId} onChange={(v) => s.set('captcha.verifiedRoleId', v)} onlyAssignable />
            </Field>
            <Field label="Prazo para verificar (min)" hint="0 = sem prazo">
              <NumberInput min={0} max={1440} value={c.timeoutMinutes} onChange={(v) => s.set('captcha.timeoutMinutes', v)} />
            </Field>
            <Field label="Tentativas">
              <NumberInput min={1} max={10} value={c.maxAttempts} onChange={(v) => s.set('captcha.maxAttempts', v)} />
            </Field>
          </div>
          <Field inline label="Expulsar quem errar todas / perder o prazo" hint="A pessoa pode entrar de novo e tentar outra vez.">
            <Toggle checked={c.kickOnFail} onChange={(v) => s.set('captcha.kickOnFail', v)} />
          </Field>
          <Button icon={Send} variant="secondary" loading={sending} disabled={s.dirty} onClick={sendPanel}>
            {s.dirty ? 'Salve antes de enviar o painel' : 'Enviar painel no canal'}
          </Button>
          <p className="text-xs text-muted">Enviar de novo troca a mensagem antiga. O painel já enviado se atualiza sozinho quando você salva.</p>
        </Section>
        <Section title="Como fica">
          <Preview />
        </Section>
      </div>
      <PanelLook s={s} />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
