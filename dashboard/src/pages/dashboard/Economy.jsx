import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Coins, Plus, Trash2, Briefcase, ShoppingBag, Send } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Button, Field, Input, NumberInput, PageHeader, Section, Textarea, Toggle, Empty, spring } from '../../components/ui.jsx';
import { api, uid } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';
import { LayoutFields, PanelPreview as V2Preview, RichTextarea, useSystemAccent } from '../../components/PanelDesigner.jsx';

function ListEditor({ items, onChange, empty, render, create, max = 25, addLabel }) {
  return (
    <div className="space-y-3">
      <AnimatePresence initial={false}>
        {items.map((item, i) => (
          <motion.div key={item.id || i} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }} transition={spring} className="relative rounded-md border border-line bg-surface-2/60 p-4 pr-14">
            {render(item, (patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x))))}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} className="absolute right-3 top-3 rounded-sm p-2 text-muted hover:bg-bad/10 hover:text-bad" aria-label="Remover">
              <Trash2 className="size-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      {!items.length && empty}
      <Button size="sm" variant="secondary" icon={Plus} disabled={items.length >= max} onClick={() => onChange([...items, create()])}>
        {addLabel} ({items.length}/{max})
      </Button>
    </div>
  );
}

const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');

/** Como a loja fixa aparece no canal (igual ao Discord). */
function ShopPreview({ d, guildName, roles, sold }) {
  const { config } = useGuild();
  const items = d.store.filter((i) => i.name && i.roleId);
  const role = (id) => roles.find((r) => r.id === id);
  const coin = config.appearance.buttonEmojis?.coin || 'bc:coin';
  const accent = useSystemAccent('economy');
  const list = (
    <div>
      {!items.length && <p className="text-sm">A loja está vazia.</p>}
      <div className="space-y-2">
          {items.map((i) => {
            const left = i.limit > 0 ? Math.max(0, i.limit - (sold[i.id] ?? 0)) : null;
            const r = role(i.roleId);
            return (
              <div key={i.id} className="text-sm">
                <p className="flex flex-wrap items-center gap-1.5">
                  <EmojiGlyph value={i.emoji || 'bc:store'} size={18} /> <b className="text-white">{i.name}</b> —
                  <EmojiGlyph value={coin} size={16} /> <b className="text-white">{fmt(i.price)}</b> {d.currencyName}
                </p>
                <p className="text-xs text-[#949ba4]">
                  <span className="rounded px-1" style={{ background: `${r?.color ?? '#5865f2'}33`, color: r?.color && r.color !== '#000000' ? r.color : '#c9cdfb' }}>
                    @{r?.name ?? 'cargo'}
                  </span>
                  {' • '}
                  {i.durationDays > 0 ? `${i.durationDays} dias` : 'permanente'}
                  {left !== null && (left > 0 ? ` • restam ${left}` : ' • esgotado')}
                  {i.requiredRoleId && ` • só para @${role(i.requiredRoleId)?.name ?? 'cargo'}`}
                  {i.description && ` • ${i.description}`}
                </p>
              </div>
            );
          })}
      </div>
    </div>
  );
  return (
    <V2Preview
      layout={d.storePanel.layout}
      head={`## {bc:store} ${d.storePanel.title || `Loja de ${guildName}`}${d.storePanel.description ? `\n${d.storePanel.description}` : ''}`}
      image={d.storePanel.image}
      body={list}
      actions={items.length ? [<div key="menu" className="rounded border border-[#1e1f22] bg-[#1e1f22] px-3 py-2 text-sm text-[#949ba4]">Comprar item…</div>] : []}
      note={SHOP_NOTE}
      accent={accent}
    />
  );
}

const SHOP_NOTE = 'Ao escolher um item você vê o preço, a sua carteira e confirma a compra.';

function ShopPanel({ s }) {
  const { guild, roles, channels } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState({ sold: {}, panel: null });
  const d = s.draft;
  useEffect(() => {
    api(`/guilds/${guild.id}/shop`).then(setInfo).catch(() => null);
  }, [guild.id]);
  const publish = async () => {
    setBusy(true);
    try {
      await api(`/guilds/${guild.id}/shop/panel`, { method: 'POST' });
      toast.ok('Loja publicada no canal! Ela se atualiza sozinha quando você salvar mudanças.');
      setInfo(await api(`/guilds/${guild.id}/shop`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Loja fixa no canal" description="Como o ranking: a loja fica publicada num canal e se atualiza sozinha quando você muda os itens ou o estoque acaba. A compra é confirmada só para quem escolheu.">
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-4">
          <Field label="Canal da loja">
            <ChannelPicker value={d.storePanel.channelId} onChange={(v) => s.set('storePanel.channelId', v)} />
          </Field>
          <Field label="Título" hint={`Vazio = “Loja de ${guild.name}”`}>
            <Input value={d.storePanel.title} maxLength={80} onChange={(e) => s.set('storePanel.title', e.target.value)} placeholder={`Loja de ${guild.name}`} />
          </Field>
          <div>
            <span className="label mb-2 block text-muted">Texto</span>
            <RichTextarea rows={4} maxLength={2000} value={d.storePanel.description} onChange={(x) => s.set('storePanel.description', x)} />
          </div>
          <Field label="Imagem (URL, opcional)" hint="Escolha onde ela fica em “Organização”.">
            <Input value={d.storePanel.image} onChange={(e) => s.set('storePanel.image', e.target.value.trim())} placeholder="https://…/banner-loja.png" />
          </Field>
          <div className="space-y-4 rounded-md border border-line p-4">
            <p className="label text-paper">Organização</p>
            <LayoutFields value={d.storePanel.layout} onChange={(x) => s.set('storePanel.layout', x)} system="economy" menu note={SHOP_NOTE} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={Send} loading={busy} onClick={publish} disabled={!d.storePanel.channelId || s.dirty}>
              {info.panel ? 'Publicar de novo' : 'Publicar loja'}
            </Button>
            <span className="text-xs text-muted">
              {s.dirty ? 'Salve antes de publicar.' : info.panel ? `Publicada em #${channels.find((c) => c.id === info.panel.channelId)?.name ?? 'canal'} — publicar de novo troca a mensagem.` : 'O /loja continua funcionando em qualquer canal.'}
            </span>
          </div>
        </div>
        <div className="xl:sticky xl:top-24 xl:self-start">
          <p className="label mb-2 text-muted">Pré-visualização</p>
          <ShopPreview d={d} guildName={guild.name} roles={roles} sold={info.sold} />
        </div>
      </div>
    </Section>
  );
}

export default function Economy() {
  const s = useSection('economy');
  const { config } = useGuild();
  const d = s.draft;
  return (
    <div className="space-y-5">
      <PageHeader icon={Coins} title="Economia" description="Moeda, prêmios, empregos e loja de cargos — com loja fixa num canal.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar economia" />
      </PageHeader>

      <Section title="Moeda e recompensas">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Nome da moeda">
            <Input value={d.currencyName} maxLength={30} onChange={(e) => s.set('currencyName', e.target.value)} />
          </Field>
          <Field label="Emoji da moeda" hint="É o mesmo em todo o bot.">
            <span className="flex h-[42px] items-center gap-3 rounded-md border border-line-2 bg-bg px-3">
              <EmojiGlyph value={config.appearance.buttonEmojis?.coin || 'bc:coin'} size={22} />
              <Link to="../emojis" className="text-sm font-bold text-brand underline">
                Trocar em Emojis
              </Link>
            </span>
          </Field>
          <Field label="Pausa entre trabalhos (min)">
            <NumberInput min={1} max={1440} value={d.workCooldownMinutes} onChange={(v) => s.set('workCooldownMinutes', v)} />
          </Field>
          <Field label="Daily mínimo">
            <NumberInput min={0} value={d.dailyMin} onChange={(v) => s.set('dailyMin', v)} />
          </Field>
          <Field label="Daily máximo">
            <NumberInput min={0} value={d.dailyMax} onChange={(v) => s.set('dailyMax', v)} />
          </Field>
          <Field label="Bônus por dia de sequência (%)" hint="Até 10 dias seguidos">
            <NumberInput min={0} max={100} value={d.dailyStreakBonus} onChange={(v) => s.set('dailyStreakBonus', v)} />
          </Field>
        </div>
        <p className="text-xs text-muted">Níveis VIP podem dar bônus no /daily e no /trabalhar e desconto na loja (painel → VIP → Permissões).</p>
      </Section>

      <Section title="Empregos" description="Desbloqueados conforme o número de trabalhos concluídos.">
        <ListEditor
          items={d.jobs}
          onChange={(v) => s.set('jobs', v)}
          addLabel="Novo emprego"
          max={25}
          empty={<Empty icon={Briefcase} title="Nenhum emprego" />}
          create={() => ({ id: uid(), name: 'Novo emprego', emoji: '💼', salaryMin: 50, salaryMax: 100, requiredWorks: 0 })}
          render={(job, patch) => (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[80px_1fr_1fr_1fr_1fr]">
              <Field label="Emoji">
                <EmojiPicker value={job.emoji} onChange={(v) => patch({ emoji: v })} allowEmpty />
              </Field>
              <Field label="Nome">
                <Input value={job.name} maxLength={50} onChange={(e) => patch({ name: e.target.value })} />
              </Field>
              <Field label="Salário mín.">
                <NumberInput min={0} value={job.salaryMin} onChange={(v) => patch({ salaryMin: v })} />
              </Field>
              <Field label="Salário máx.">
                <NumberInput min={0} value={job.salaryMax} onChange={(v) => patch({ salaryMax: v })} />
              </Field>
              <Field label="Trabalhos p/ liberar">
                <NumberInput min={0} value={job.requiredWorks} onChange={(v) => patch({ requiredWorks: v })} />
              </Field>
            </div>
          )}
        />
      </Section>

      <Section title="Itens da loja" description="Cada item entrega um cargo. Pode ter estoque, prazo (cargo temporário) e cargo exigido para comprar.">
        <ListEditor
          items={d.store}
          onChange={(v) => s.set('store', v)}
          addLabel="Novo item"
          max={25}
          empty={<Empty icon={ShoppingBag} title="Loja vazia">Adicione cargos para os membros comprarem.</Empty>}
          create={() => ({ id: uid(), name: 'Novo item', description: '', roleId: null, price: 1000, emoji: '🛍️', limit: 0, durationDays: 0, requiredRoleId: null })}
          render={(item, patch) => (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[80px_1fr_1fr_140px]">
              <Field label="Emoji">
                <EmojiPicker value={item.emoji} onChange={(v) => patch({ emoji: v })} allowEmpty />
              </Field>
              <Field label="Nome">
                <Input value={item.name} maxLength={60} onChange={(e) => patch({ name: e.target.value })} />
              </Field>
              <Field label="Cargo entregue">
                <RoleSinglePicker value={item.roleId} onChange={(v) => patch({ roleId: v })} onlyAssignable />
              </Field>
              <Field label="Preço">
                <NumberInput min={0} value={item.price} onChange={(v) => patch({ price: v })} />
              </Field>
              <Field label="Descrição" className="sm:col-span-2 xl:col-span-4">
                <Input value={item.description} maxLength={100} onChange={(e) => patch({ description: e.target.value })} />
              </Field>
              <Field label="Estoque" hint="0 = sem limite">
                <NumberInput min={0} max={100000} value={item.limit ?? 0} onChange={(v) => patch({ limit: v })} />
              </Field>
              <Field label="Dura (dias)" hint="0 = para sempre">
                <NumberInput min={0} max={3650} value={item.durationDays ?? 0} onChange={(v) => patch({ durationDays: v })} />
              </Field>
              <Field label="Só quem tem o cargo" hint="Vazio = qualquer membro" className="sm:col-span-2">
                <RoleSinglePicker value={item.requiredRoleId ?? null} onChange={(v) => patch({ requiredRoleId: v })} placeholder="Qualquer membro" />
              </Field>
            </div>
          )}
        />
      </Section>

      <ShopPanel s={s} />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
