import { useState } from 'react';
import { BadgeCheck, Send, UserCheck, ImageOff, Inbox, Terminal } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, ChannelMultiPicker, RolePicker, RoleSinglePicker, MemberMultiPicker } from '../../components/pickers.jsx';
import { Button, Field, Input, NumberInput, PageHeader, Section, Textarea, Toggle } from '../../components/ui.jsx';
import { EmojiPicker } from '../../components/EmojiPicker.jsx';
import { ButtonStyleField, LayoutFields, PanelPreview, RichTextarea, useSystemAccent } from '../../components/PanelDesigner.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';

/** Como o painel e um pedido aparecem no Discord. */
function Preview({ v }) {
  const p = v.panel;
  const accent = useSystemAccent('staff');
  return (
    <div className="space-y-3 xl:sticky xl:top-24 xl:self-start">
      <p className="label text-muted">Painel no canal</p>
      <PanelPreview
        layout={p.layout}
        head={`## ${p.title || 'Verificação'}${p.text ? `\n${p.text}` : ''}`}
        image={p.image}
        actions={[[{ label: p.buttonLabel || 'Pedir verificação', emoji: p.buttonEmoji, style: p.buttonStyle || 'success', owner: true }]]}
        accent={accent}
      />
      <p className="label pt-2 text-muted">Pedido no canal dos verificadores</p>
      <div className="rounded-md border-l-[3px] border-warn bg-surface-2 p-4 text-sm">
        <p className="font-extrabold">Pedido de verificação</p>
        <p className="mt-1 text-soft">
          <b>Membro:</b> @ana · <b>Conta criada:</b> há 2 anos
        </p>
        {v.panel.question?.trim() && (
          <p className="mt-1 text-soft">
            <b>{v.panel.question}</b> — resposta da pessoa
          </p>
        )}
        {p.askPhoto && <div className="mt-3 grid h-24 place-items-center rounded-md border border-dashed border-line-2 text-xs text-muted">foto que a pessoa mandou</div>}
        <div className="mt-3 flex gap-2">
          <span className="rounded-sm bg-ok px-3 py-1.5 font-semibold text-ink">Aprovar</span>
          <span className="rounded-sm bg-bad px-3 py-1.5 font-semibold text-ink">Recusar</span>
        </div>
      </div>
    </div>
  );
}

export default function Verification() {
  const { guild } = useGuild();
  const toast = useToast();
  const s = useSection('staff');
  const v = s.draft.verify;
  const set = (path, value) => s.set(`verify.${path}`, value);
  const [sending, setSending] = useState(false);

  const sendPanel = async () => {
    setSending(true);
    try {
      await api(`/guilds/${guild.id}/staff/verify-panel`, { method: 'POST' });
      toast.ok('Painel de verificação enviado!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  const nobody = !v.verifierRoles.length && !v.verifierUsers.length;
  return (
    <div className="space-y-5">
      <PageHeader
        icon={BadgeCheck}
        title="Verificação por foto"
        description="A pessoa pede a verificação mandando uma foto, um verificador aprova ou recusa, e quem for verificado pode postar foto nos canais que você escolher. A staff também verifica direto com /verificar."
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Cargos">
          <Field label="Cargo de verificado" hint="Quem for verificado recebe este cargo">
            <RoleSinglePicker value={v.roleId} onChange={(x) => set('roleId', x)} onlyAssignable />
          </Field>
          <Field label="Tirar este cargo ao verificar" hint="Ex.: não verificado. Volta se a verificação for tirada.">
            <RoleSinglePicker value={v.removeRoleId} onChange={(x) => set('removeRoleId', x)} onlyAssignable placeholder="Nenhum" />
          </Field>
        </Section>

        <Section title="Quem pode verificar" description={nobody ? 'Ninguém escolhido: a staff verifica.' : 'Só estes cargos e pessoas verificam (e a administração).'}>
          <Field label="Cargos verificadores">
            <RolePicker value={v.verifierRoles} onChange={(x) => set('verifierRoles', x)} placeholder="Adicionar cargos" />
          </Field>
          <Field label="Pessoas verificadoras" hint="Mesmo sem ter um dos cargos acima">
            <MemberMultiPicker value={v.verifierUsers} onChange={(x) => set('verifierUsers', x)} />
          </Field>
          <p className="flex items-start gap-2 text-xs text-muted">
            <UserCheck className="mt-0.5 size-3.5 shrink-0" /> A administração e quem tem Gerenciar servidor sempre podem verificar.
          </p>
        </Section>
      </div>

      <Section title="Painel “Pedir verificação”" description="Um botão no canal. A pessoa clica, manda a foto e o pedido vai para os verificadores com Aprovar e Recusar.">
        <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Canal do painel">
                <ChannelPicker value={v.panel.channelId} onChange={(x) => set('panel.channelId', x)} />
              </Field>
              <Field label="Canal dos pedidos" hint="Onde os verificadores respondem">
                <ChannelPicker value={v.panel.requestsChannelId} onChange={(x) => set('panel.requestsChannelId', x)} placeholder="Canal dos comprovantes" />
              </Field>
            </div>
            <Field label="Título" hint="Pode começar com um emoji. Ex.: ✅ VERIFIQUE-SE">
              <Input value={v.panel.title} maxLength={80} onChange={(e) => set('panel.title', e.target.value)} />
            </Field>
            <div>
              <span className="label mb-2 block text-muted">Texto</span>
              <RichTextarea rows={7} maxLength={3000} value={v.panel.text} onChange={(x) => set('panel.text', x)} />
            </div>
            <Field label="Imagem (link)" hint="Opcional. Banner, logo… escolha onde ela fica em “Organização”.">
              <Input value={v.panel.image} onChange={(e) => set('panel.image', e.target.value.trim())} placeholder="https://…" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <Field label="Emoji do botão">
                <EmojiPicker value={v.panel.buttonEmoji} onChange={(x) => set('panel.buttonEmoji', x)} allowEmpty />
              </Field>
              <Field label="Texto do botão">
                <Input value={v.panel.buttonLabel} maxLength={80} onChange={(e) => set('panel.buttonLabel', e.target.value)} />
              </Field>
            </div>
            <div>
              <span className="label mb-2 block text-muted">Cor do botão</span>
              <ButtonStyleField value={v.panel.buttonStyle || 'success'} onChange={(x) => set('panel.buttonStyle', x)} />
            </div>
            <div className="space-y-4 rounded-md border border-line p-4">
              <p className="label text-paper">Organização</p>
              <LayoutFields value={v.panel.layout} onChange={(x) => set('panel.layout', x)} system="staff" />
            </div>
            <Field inline label="Pedir foto">
              <Toggle checked={v.panel.askPhoto} onChange={(x) => set('panel.askPhoto', x)} />
            </Field>
            {v.panel.askPhoto && (
              <Field label="Dica da foto" hint="Aparece embaixo do campo da foto">
                <Input value={v.panel.photoHint} maxLength={100} onChange={(e) => set('panel.photoHint', e.target.value)} />
              </Field>
            )}
            <Field label="Pergunta extra" hint="Opcional. Ex.: Qual o seu Instagram?">
              <Input value={v.panel.question} maxLength={45} onChange={(e) => set('panel.question', e.target.value)} placeholder="Sem pergunta" />
            </Field>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Pedir de novo depois de recusado (min)" hint="0 = na hora">
                <NumberInput min={0} max={10080} value={v.panel.cooldownMinutes} onChange={(x) => set('panel.cooldownMinutes', x)} />
              </Field>
              <div className="space-y-3 pt-1">
                <Field inline label="Marcar os cargos verificadores em cada pedido">
                  <Toggle checked={v.panel.pingVerifiers} onChange={(x) => set('panel.pingVerifiers', x)} />
                </Field>
                <Field inline label="Avisar a pessoa no privado">
                  <Toggle checked={v.panel.dmResult} onChange={(x) => set('panel.dmResult', x)} />
                </Field>
              </div>
            </div>
            <Button icon={Send} variant="secondary" loading={sending} disabled={s.dirty || !v.panel.channelId || !v.roleId} onClick={sendPanel}>
              {s.dirty ? 'Salve antes de enviar o painel' : !v.roleId ? 'Escolha o cargo de verificado' : 'Enviar painel no canal'}
            </Button>
            <p className="text-xs text-muted">Enviar de novo troca a mensagem antiga. O painel já enviado se atualiza sozinho quando você salva.</p>
          </div>
          <Preview v={v} />
        </div>
      </Section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Só verificado posta foto" description="Nestes canais, foto e vídeo de quem não é verificado são apagados e a pessoa recebe um aviso que some sozinho.">
          <Field label="Canais">
            <ChannelMultiPicker value={v.photoOnly.channels} onChange={(x) => set('photoOnly.channels', x)} placeholder="Adicionar canais" />
          </Field>
          <Field label="Outros cargos que também podem postar foto" hint="Verificadores e administração sempre podem">
            <RolePicker value={v.photoOnly.allowRoles} onChange={(x) => set('photoOnly.allowRoles', x)} placeholder="Nenhum" />
          </Field>
          <Field inline label="Também apagar links de imagem e GIF">
            <Toggle checked={v.photoOnly.links} onChange={(x) => set('photoOnly.links', x)} />
          </Field>
          <Field label="Aviso" hint="{user} = a pessoa · {canal} = canal do painel. Vazio = aviso padrão.">
            <Textarea rows={2} value={v.photoOnly.warnText} maxLength={500} onChange={(e) => set('photoOnly.warnText', e.target.value)} placeholder="{user}, só quem é verificado(a) pode mandar foto aqui. Peça a sua verificação em {canal}." />
          </Field>
          <p className="flex items-start gap-2 text-xs text-muted">
            <ImageOff className="mt-0.5 size-3.5 shrink-0" /> O bot precisa da permissão Gerenciar mensagens nesses canais.
          </p>
        </Section>

        <Section title="Comando /verificar" description="Para a staff verificar direto, sem pedido. /verificar membro tirar:True tira a verificação.">
          <Field label="Canal dos comprovantes" hint="Também recebe os pedidos se o canal dos pedidos ficar vazio">
            <ChannelPicker value={v.logChannelId} onChange={(x) => set('logChannelId', x)} placeholder="Log de Staff" />
          </Field>
          <Field inline label="Exigir anexo no /verificar">
            <Toggle checked={v.requireAttachment} onChange={(x) => set('requireAttachment', x)} />
          </Field>
          <p className="flex items-start gap-2 text-xs text-muted">
            <Inbox className="mt-0.5 size-3.5 shrink-0" /> Cada verificação conta pontos para quem verificou (Staff e movimentação → Pontuação).
          </p>
          <p className="flex items-start gap-2 text-xs text-muted">
            <Terminal className="mt-0.5 size-3.5 shrink-0" /> Quem pode usar o /verificar segue “Quem pode verificar”, mais o que estiver em Comandos.
          </p>
        </Section>
      </div>

      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
