import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Crown, Plus, Trash2 } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Button, Field, Input, NumberInput, PageHeader, Section, Textarea, Toggle, Empty, spring } from '../../components/ui.jsx';
import { EmojiGlyph } from '../../components/EmojiPicker.jsx';

const VARS = ['{dama}', '{user}', '{damaname}', '{username}', '{server}'];
const fill = (t, v) => String(t ?? '').replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const mention = (name) => <span className="rounded bg-[#5865f2]/30 px-1 font-medium text-[#c9cdfb]">@{name}</span>;

/** Texto com as menções em destaque, igual ao Discord. */
function Filled({ text }) {
  const vars = { dama: '\u0000Ana\u0000', user: '\u0000Dan\u0000', damaname: 'Ana', username: 'Dan', server: 'Servidor' };
  return fill(text, vars)
    .split('\u0000')
    .map((part, i) => (i % 2 ? <span key={i}>{mention(part)}</span> : <span key={i}>{part}</span>));
}

/** Anúncio público no chat quando alguém ganha (ou perde) a primeira dama. */
function AnnounceSection({ s }) {
  const d = s.draft;
  return (
    <Section title="Anúncio no chat" description="O painel do /pd só aparece para quem usou o comando. Com o anúncio ligado, o bot posta no chat quem virou primeira dama, marcando as duas pessoas." action={<Toggle checked={d.announce} onChange={(v) => s.set('announce', v)} label="Anunciar no chat" />}>
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <Field label="Canal do anúncio" hint="Vazio = o canal onde a pessoa usou o /pd">
            <ChannelPicker value={d.announceChannelId} onChange={(v) => s.set('announceChannelId', v)} placeholder="Canal onde usou o /pd" />
          </Field>
          <Field label="Mensagem">
            <Textarea rows={2} value={d.announceMessage} maxLength={500} onChange={(e) => s.set('announceMessage', e.target.value)} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {VARS.map((v) => (
                <button key={v} type="button" onClick={() => s.set('announceMessage', `${d.announceMessage}${v}`)} className="rounded-sm border border-line-2 bg-surface-3 px-2 py-0.5 font-mono text-xs text-brand hover:border-brand">
                  {v}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Imagem ou GIF (URL, opcional)">
            <Input value={d.announceImage} onChange={(e) => s.set('announceImage', e.target.value)} placeholder="https://…/coroa.gif" />
          </Field>
          <Field inline label="Avisar também quando remover" hint="Posta quando alguém deixa de ser primeira dama">
            <Toggle checked={d.announceRemove} onChange={(v) => s.set('announceRemove', v)} />
          </Field>
          {d.announceRemove && (
            <Field label="Mensagem ao remover">
              <Textarea rows={2} value={d.removeMessage} maxLength={500} onChange={(e) => s.set('removeMessage', e.target.value)} />
            </Field>
          )}
        </div>
        <div>
          <p className="label mb-2 text-muted">Como fica no chat</p>
          <div className={`rounded-md bg-[#313338] p-4 text-[#dbdee1] transition-opacity ${d.announce ? '' : 'opacity-40'}`}>
            <div className="rounded-md border-l-4 border-[#eab308] bg-[#2b2d31] p-3.5">
              <div className="flex gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold text-white">👑 Nova primeira dama</p>
                  <p className="mt-1 text-sm">
                    <Filled text={d.announceMessage} />
                  </p>
                </div>
                <span className="size-14 shrink-0 rounded-md bg-[#f47fff]" />
              </div>
              {/^https?:\/\//.test(d.announceImage) && <img src={d.announceImage} alt="" className="mt-3 max-h-48 w-full rounded object-cover" />}
            </div>
          </div>
          {!d.announce && <p className="mt-2 text-xs text-muted">Desligado: só quem usou o /pd vê o resultado.</p>}
        </div>
      </div>
    </Section>
  );
}

export default function FirstLady() {
  const s = useSection('firstLady');
  const { config } = useGuild();
  const d = s.draft;
  const rows = d.allowedRoles;
  const setRows = (v) => s.set('allowedRoles', v);
  const vipTiers = config.vip.tiers.filter((t) => t.firstLadies > 0);
  return (
    <div className="space-y-5">
      <PageHeader icon={Crown} title="Primeira Dama" description="Quem pode ter primeira dama, quantas e qual cargo elas recebem (/pd).">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar primeira dama" />
      </PageHeader>
      <Section title="Cargo e registros">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Cargo de Primeira Dama">
            <RoleSinglePicker value={d.roleId} onChange={(v) => s.set('roleId', v)} onlyAssignable />
          </Field>
          <Field label="Canal de log" hint="Vazio = log de Staff">
            <ChannelPicker value={d.logChannelId} onChange={(v) => s.set('logChannelId', v)} />
          </Field>
        </div>
      </Section>
      <AnnounceSection s={s} />
      <Section
        title="Quem pode ter"
        description="O membro usa o maior limite entre os cargos que tem e o nível VIP dele."
        action={
          <Button size="sm" icon={Plus} onClick={() => setRows([...rows, { roleId: null, limit: 1 }])} disabled={rows.length >= 20}>
            Adicionar cargo
          </Button>
        }
      >
        {!rows.length && (
          <Empty icon={Crown} title="Nenhum cargo autorizado">
            {vipTiers.length ? 'Por enquanto só os níveis VIP abaixo podem ter. ' : 'Ninguém pode ter primeira dama ainda. '}
            Adicione cargos aqui (ex.: Dono → 3, Sub-dono → 2).
          </Empty>
        )}
        <AnimatePresence initial={false}>
          {rows.map((r, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }} transition={spring} className="grid grid-cols-[1fr_140px_auto] items-end gap-3 rounded-md border border-line bg-surface-2/60 p-3">
              <Field label="Cargo">
                <RoleSinglePicker value={r.roleId} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, roleId: v } : x)))} />
              </Field>
              <Field label="Limite">
                <NumberInput min={1} max={25} value={r.limit} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, limit: v } : x)))} />
              </Field>
              <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="mb-1 rounded-md p-2.5 text-muted hover:bg-bad/10 hover:text-bad" aria-label="Remover">
                <Trash2 className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        <div className="rounded-md border border-line bg-bg/60 px-4 py-3">
          <p className="label mb-2 text-muted">Pelos níveis VIP</p>
          {vipTiers.length ? (
            <div className="flex flex-wrap gap-2">
              {vipTiers.map((t) => (
                <span key={t.id} className="flex items-center gap-1.5 rounded-sm border border-line-2 px-2 py-1 text-sm">
                  <EmojiGlyph value={t.emoji} size={16} /> <b>{t.name}</b> <span className="text-muted">· {t.firstLadies} {t.firstLadies === 1 ? 'vaga' : 'vagas'}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">Nenhum nível VIP dá vagas.</p>
          )}
          <p className="mt-2 text-xs text-muted">
            Mude em <Link to="../vip" className="text-brand underline">VIP</Link> → Permissões → Social.
          </p>
        </div>
      </Section>
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
