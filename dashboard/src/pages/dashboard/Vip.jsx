import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, CalendarPlus, Gem, Plus, Star, Trash2, UsersRound } from 'lucide-react';
import { useGuild, useSection, SaveBar } from './GuildContext.jsx';
import { ChannelPicker, MemberAvatar, MemberPicker, RolePicker, RoleSinglePicker } from '../../components/pickers.jsx';
import { Badge, Button, ColorInput, Empty, Field, Input, NumberInput, PageHeader, Section, Select, Textarea, Toggle, cx, ease, spring } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { EmojiGlyph, EmojiPicker, plainEmoji } from '../../components/EmojiPicker.jsx';
import { useToast } from '../../lib/context.jsx';

const DAY = 86_400_000;
const slug = (s) =>
  String(s || 'nivel')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20) || 'nivel';
const perksOf = (t) => String(t.perks ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

// permissões de cada nível (espelho de VIP_PERMS do bot)
const VIP_PERMS = {
  tagRename: true, tagColor: true, tagIcon: false,
  channelRename: true, channelLimit: true, channelStatus: true, channelPrivate: false,
  commands: [], workBonus: 0, storeDiscount: 0, repCooldownHours: 0,
  instaFeed: false, instaStories: false, instaVerified: false, firstLadies: 0, bypassAutomod: false,
};

/** Lista legível das permissões extras (igual ao /vip). */
export function permLines(t) {
  const out = [];
  if (t.workBonus > 0) out.push(`+${t.workBonus}% no /trabalhar`);
  if (t.storeDiscount > 0) out.push(`${t.storeDiscount}% de desconto na loja`);
  if (t.repCooldownHours > 0) out.push(`/rep a cada ${t.repCooldownHours} h`);
  if (t.firstLadies > 0) out.push(`${t.firstLadies} ${t.firstLadies === 1 ? 'vaga' : 'vagas'} de primeira dama`);
  if (t.instaFeed) out.push('Posta no Instagram');
  if (t.instaStories) out.push('Posta stories');
  if (t.instaVerified) out.push('Selo de verificado no Instagram');
  if (t.bypassAutomod) out.push('Os filtros de chat não pegam');
  if (t.channelPrivate && t.createChannel) out.push('Canal de voz escondido');
  if (t.commands?.length) out.push(`Libera ${t.commands.map((c) => `/${c}`).join(' ')}`);
  return out;
}

/** Escolhe comandos (busca + chips). */
function CommandPicker({ value = [], onChange }) {
  const { commands } = useGuild();
  const [q, setQ] = useState('');
  const options = commands.filter((c) => !c.context && c.level !== 'owner' && !value.includes(c.name) && (!q.trim() || c.name.includes(q.trim().toLowerCase().replace('/', ''))));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((name) => (
          <span key={name} className="inline-flex items-center gap-1 rounded-sm border border-brand/50 bg-brand/10 px-2 py-0.5 font-mono text-xs">
            /{name}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== name))} className="text-muted hover:text-paper" aria-label={`Tirar /${name}`}>
              ×
            </button>
          </span>
        ))}
        {!value.length && <span className="text-xs text-muted">Nenhum comando extra.</span>}
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar comando para liberar (ex.: tellonym, enquete)…" />
      {q.trim() && (
        <div className="flex flex-wrap gap-1.5">
          {options.slice(0, 14).map((c) => (
            <button key={c.name} type="button" onClick={() => (onChange([...value, c.name]), setQ(''))} className="rounded-sm border border-line-2 px-2 py-1 font-mono text-xs text-soft hover:border-brand hover:text-paper">
              + /{c.name}
            </button>
          ))}
          {!options.length && <span className="text-xs text-muted">Nada encontrado.</span>}
        </div>
      )}
    </div>
  );
}

const PERM_GROUPS = [
  ['tag', 'Tag'],
  ['channel', 'Canal'],
  ['economy', 'Economia'],
  ['social', 'Social'],
  ['commands', 'Comandos'],
];

/** Tudo o que o nível pode fazer, em abas. */
function TierPerms({ tier, set }) {
  const [tab, setTab] = useState('tag');
  const t = { ...VIP_PERMS, ...tier };
  const sw = (key, label, hint, disabled = false) => (
    <Field inline label={label} hint={hint}>
      <Toggle checked={!!t[key]} onChange={(v) => set(key, v)} disabled={disabled} />
    </Field>
  );
  return (
    <div className="rounded-md border border-line-2 bg-bg/40">
      <div className="flex flex-wrap border-b border-line">
        {PERM_GROUPS.map(([id, name]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={cx('relative px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wide', tab === id ? 'text-paper' : 'text-muted hover:text-paper')}>
            {name}
            {id === 'commands' && t.commands.length > 0 && <span className="ml-1 font-mono text-brand">{t.commands.length}</span>}
            {tab === id && <motion.span layoutId="perm-tab" transition={spring} className="absolute inset-x-2 bottom-0 h-0.5 bg-brand" />}
          </button>
        ))}
      </div>
      <div className="space-y-2 p-3">
        {tab === 'tag' && (
          <>
            {!t.createTag && <p className="text-xs text-warn">Este nível não tem tag pessoal — ligue “Tag pessoal” acima.</p>}
            <div className="grid gap-2 md:grid-cols-2">
              {sw('tagRename', 'Mudar o nome da tag', 'No /vip → Editar tag', !t.createTag)}
              {sw('tagColor', 'Mudar a cor da tag', 'Cor sólida', !t.createTag)}
              {sw('allowGradient', 'Gradiente na tag', 'Duas cores (se o servidor tiver)', !t.createTag || !t.tagColor)}
              {sw('tagIcon', 'Ícone na tag', 'Servidor com nível 2 de impulso', !t.createTag)}
            </div>
          </>
        )}
        {tab === 'channel' && (
          <>
            {!t.createChannel && <p className="text-xs text-warn">Este nível não tem canal de voz — ligue “Canal de voz” acima.</p>}
            <div className="grid gap-2 md:grid-cols-2">
              {sw('channelRename', 'Renomear o canal', 'No /vip → Editar canal', !t.createChannel)}
              {sw('channelLimit', 'Mudar o limite de pessoas', 'Limite de quem entra ao mesmo tempo', !t.createChannel)}
              {sw('channelStatus', 'Mudar o status do canal', 'Texto que aparece embaixo do canal', !t.createChannel)}
              {sw('channelPrivate', 'Canal escondido', 'Só vê quem o VIP liberar com /addvipc', !t.createChannel)}
            </div>
          </>
        )}
        {tab === 'economy' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bônus no /daily (%)">
              <NumberInput min={0} max={500} value={t.dailyBonus} onChange={(v) => set('dailyBonus', v)} />
            </Field>
            <Field label="Bônus no /trabalhar (%)">
              <NumberInput min={0} max={500} value={t.workBonus} onChange={(v) => set('workBonus', v)} />
            </Field>
            <Field label="Desconto na loja (%)" hint="Até 90%">
              <NumberInput min={0} max={90} value={t.storeDiscount} onChange={(v) => set('storeDiscount', v)} />
            </Field>
            <Field label="Espera da /rep (horas)" hint="0 = a do servidor">
              <NumberInput min={0} max={168} value={t.repCooldownHours} onChange={(v) => set('repCooldownHours', v)} />
            </Field>
          </div>
        )}
        {tab === 'social' && (
          <div className="grid gap-2 md:grid-cols-2">
            {sw('instaFeed', 'Posta no Instagram', 'Mesmo se o feed for só para alguns cargos')}
            {sw('instaStories', 'Posta stories', 'Mesmo se os stories forem só para alguns cargos')}
            {sw('instaVerified', 'Selo de verificado', 'Aparece ao lado do nome no Instagram')}
            {sw('bypassAutomod', 'Filtros de chat não pegam', 'Links, maiúsculas, emojis… (proteção)')}
            <Field label="Vagas de primeira dama" hint="0 = não dá vaga (os cargos da página Primeira Dama continuam valendo)">
              <NumberInput min={0} max={10} value={t.firstLadies} onChange={(v) => set('firstLadies', v)} />
            </Field>
          </div>
        )}
        {tab === 'commands' && (
          <Field label="Comandos que este nível libera" hint="Funcionam para o VIP mesmo que o comando seja restrito a outros cargos (painel → Comandos).">
            <CommandPicker value={t.commands} onChange={(v) => set('commands', v)} />
          </Field>
        )}
      </div>
    </div>
  );
}

const NEW_TIER = () => ({
  ...VIP_PERMS,
  id: `${slug('novo')}-${Math.random().toString(36).slice(2, 6)}`,
  name: 'Novo nível',
  emoji: '⭐',
  color: '#9b87f5',
  roleId: null,
  days: 30,
  createTag: true,
  createChannel: false,
  allowGradient: false,
  maxTagMembers: 3,
  maxChannelMembers: 0,
  familyCreate: false,
  familyMax: 0,
  dailyBonus: 0,
  perks: '',
});

function TierChip({ tier, className }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-0.5 text-xs font-bold', className)} style={{ borderColor: `${tier.color}88`, color: tier.color }}>
      <EmojiGlyph value={tier.emoji} size={14} />
      {tier.name}
    </span>
  );
}

/** Como o /vip aparece no Discord para esse nível. */
function TierPreview({ tier }) {
  const perks = perksOf(tier);
  const extras = permLines({ ...VIP_PERMS, ...tier });
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="flex rounded-md bg-[#2b2d31]" style={{ borderLeft: `4px solid ${tier.color}` }}>
        <div className="min-w-0 flex-1 p-3.5">
          <p className="flex items-center gap-1.5 text-lg font-bold text-white">
            <EmojiGlyph value={tier.emoji || '💎'} size={20} /> VIP {tier.name || '—'}
          </p>
          <p className="mt-1 text-sm">
            <b className="text-white">Expira:</b> daqui a {tier.days} dias
          </p>
          {(perks.length > 0 || extras.length > 0) && (
            <div className="mt-2.5 text-sm">
              <b className="text-white">Seus benefícios</b>
              {[...perks, ...extras.filter((x) => !perks.some((p) => p.toLowerCase() === x.toLowerCase()))].map((p) => (
                <p key={p}>› {p}</p>
              ))}
            </div>
          )}
          <div className="mt-2.5 space-y-0.5 text-sm">
            {tier.createTag && (
              <p>
                🏷️ <b className="text-white">Na sua tag (0/{tier.maxTagMembers})</b>
              </p>
            )}
            {tier.createChannel && (
              <p>
                🔊 <b className="text-white">No seu canal (0/{tier.maxChannelMembers})</b>
              </p>
            )}
          </div>
          {(tier.createTag || tier.createChannel) && (
            <div className="mt-3 flex gap-1.5">
              {tier.createTag && (
                <span className="flex items-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white">
                  <img src="/emojis/bc_roles.png" alt="" className="size-4" /> Editar tag
                </span>
              )}
              {tier.createChannel && (
                <span className="flex items-center gap-1.5 rounded bg-[#4e5058] px-3 py-1.5 text-xs font-semibold text-white">
                  <img src="/emojis/bc_channel.png" alt="" className="size-4" /> Editar canal
                </span>
              )}
            </div>
          )}
          {tier.familyCreate && <p className="mt-2 text-xs text-[#949ba4]">/familia criar cria a sua família (até {tier.familyMax || 'o padrão de'} membros)</p>}
        </div>
        <div className="p-3.5">
          <span className="block size-14 rounded-full bg-[#4e5058]" />
        </div>
      </div>
    </div>
  );
}

function TierEditor({ tier, onChange, isDefault, onDefault, onRemove, onMove, index, total }) {
  const set = (k, v) => onChange({ ...tier, [k]: v });
  const familyMode = useGuild().config.family.createMode;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }} className="grid gap-6 xl:grid-cols-[1fr_0.9fr]">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[90px_1fr]">
          <Field label="Emoji" hint={tier.emoji && !plainEmoji(tier.emoji) ? 'No nome da tag usa ✦' : undefined}>
            <EmojiPicker value={tier.emoji} onChange={(v) => set('emoji', v)} className="w-full" />
          </Field>
          <Field label="Nome do nível">
            <Input value={tier.name} onChange={(e) => set('name', e.target.value.slice(0, 32))} placeholder="Ex.: Premium" />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cor">
            <ColorInput value={tier.color} onChange={(v) => set('color', v)} />
          </Field>
          <Field label="Dias padrão" hint="Usado quando o /setvip não diz os dias">
            <NumberInput min={1} max={3650} value={tier.days} onChange={(v) => set('days', v)} />
          </Field>
        </div>
        <Field label="Cargo do nível" hint="Quem tiver este nível ganha o cargo (e perde o dos outros níveis)">
          <RoleSinglePicker value={tier.roleId} onChange={(v) => set('roleId', v)} onlyAssignable />
        </Field>

        <p className="label pt-1 text-muted">O que este nível libera</p>
        <div className="grid gap-2 md:grid-cols-2">
          <Field inline label="Tag pessoal" hint="Cargo com o nome do VIP">
            <Toggle checked={tier.createTag} onChange={(v) => set('createTag', v)} />
          </Field>
          <Field inline label="Canal de voz" hint="Canal privado do VIP">
            <Toggle checked={tier.createChannel} onChange={(v) => set('createChannel', v)} />
          </Field>
          <Field
            inline
            label="Pode criar família"
            hint={
              familyMode === 'staff' ? (
                <span className="text-warn">
                  Não vale agora: em <Link to="../familia" className="underline">Família</Link>, só a staff cria. Mude para “Staff + VIPs”.
                </span>
              ) : familyMode === 'everyone' ? (
                'Em Família, qualquer membro já pode criar. Aqui só muda o limite de membros.'
              ) : (
                '/familia criar, com a pessoa como dona'
              )
            }
          >
            <Toggle checked={tier.familyCreate} onChange={(v) => set('familyCreate', v)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Pessoas na tag">
            <NumberInput min={0} max={50} value={tier.maxTagMembers} onChange={(v) => set('maxTagMembers', v)} disabled={!tier.createTag} />
          </Field>
          <Field label="Pessoas no canal">
            <NumberInput min={0} max={99} value={tier.maxChannelMembers} onChange={(v) => set('maxChannelMembers', v)} disabled={!tier.createChannel} />
          </Field>
          <Field label="Membros na família">
            <NumberInput min={0} max={100} value={tier.familyMax} onChange={(v) => set('familyMax', v)} disabled={!tier.familyCreate} />
          </Field>
        </div>
        <p className="label pt-1 text-muted">Permissões deste nível</p>
        <TierPerms tier={tier} set={set} />
        <Field label="Benefícios" hint="Um por linha. Aparecem no /vip, no /vips e quando alguém ganha o nível.">
          <Textarea value={tier.perks} onChange={(e) => set('perks', e.target.value.slice(0, 600))} placeholder={'Tag com gradiente\nCanal de voz próprio'} />
        </Field>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {isDefault ? (
            <Badge tone="solid">
              <Star className="size-3" /> Nível padrão
            </Badge>
          ) : (
            <Button size="sm" variant="secondary" icon={Star} onClick={onDefault}>
              Tornar padrão
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => onMove(-1)} disabled={index === 0}>
            Antes
          </Button>
          <Button size="sm" variant="ghost" icon={ArrowRight} onClick={() => onMove(1)} disabled={index === total - 1}>
            Depois
          </Button>
          <Button size="sm" variant="danger" icon={Trash2} onClick={onRemove} disabled={total <= 1} className="ml-auto">
            Apagar nível
          </Button>
        </div>
      </div>
      <div>
        <p className="label mb-2 text-muted">Como aparece no /vip</p>
        <TierPreview tier={tier} />
        <p className="mt-3 text-xs text-muted">
          Para dar este nível: <code className="text-paper">/setvip membro: nivel:{tier.name}</code> ou pela lista de VIPs abaixo.
        </p>
      </div>
    </motion.div>
  );
}

function Tiers({ s }) {
  const d = s.draft;
  const [sel, setSel] = useState(d.tiers[0]?.id);
  const index = Math.max(0, d.tiers.findIndex((t) => t.id === sel));
  const tier = d.tiers[index];
  const update = (t) => s.set('tiers', d.tiers.map((x, i) => (i === index ? t : x)));
  const add = () => {
    const t = NEW_TIER();
    s.set('tiers', [...d.tiers, t]);
    setSel(t.id);
  };
  const remove = () => {
    const next = d.tiers.filter((_, i) => i !== index);
    s.set('tiers', next);
    if (d.defaultTierId === tier.id) s.set('defaultTierId', next[0]?.id ?? '');
    setSel(next[Math.max(0, index - 1)]?.id);
  };
  const move = (dir) => {
    const next = [...d.tiers];
    const [t] = next.splice(index, 1);
    next.splice(index + dir, 0, t);
    s.set('tiers', next);
  };
  return (
    <Section
      title="Níveis VIP"
      description="Crie quantos quiser (Bronze, Prata, Premium…). Cada nível tem cargo, limites e benefícios próprios."
      action={
        <Button size="sm" icon={Plus} onClick={add} disabled={d.tiers.length >= 15}>
          Novo nível
        </Button>
      }
    >
      <div className="flex flex-wrap gap-2">
        {d.tiers.map((t) => (
          <button key={t.id} type="button" onClick={() => setSel(t.id)} className={cx('relative rounded-md border px-3 py-2 text-left transition-colors', t.id === tier?.id ? 'border-paper' : 'border-line-2 hover:border-paper/60')}>
            {t.id === tier?.id && <motion.span layoutId="tier-sel" transition={spring} className="absolute inset-0 rounded-md bg-surface-3" />}
            <span className="relative flex items-center gap-2 text-sm font-bold">
              <span className="size-2.5 rounded-full" style={{ background: t.color }} />
              <EmojiGlyph value={t.emoji} size={16} /> {t.name || 'Sem nome'}
              {d.defaultTierId === t.id && <Star className="size-3 text-brand" />}
            </span>
            <span className="relative mt-0.5 block font-mono text-[10px] text-muted">
              {[t.createTag && 'tag', t.createChannel && 'canal', t.familyCreate && 'família', t.dailyBonus > 0 && `+${t.dailyBonus}%`].filter(Boolean).join(' · ') || 'só o cargo'}
            </span>
          </button>
        ))}
      </div>
      {/* troca por key: entra animado, sem esperar a saída (o modo "wait" travava a troca) */}
      {tier && (
        <TierEditor
          key={tier.id}
          tier={tier}
          index={index}
          total={d.tiers.length}
          isDefault={d.defaultTierId === tier.id}
          onDefault={() => s.set('defaultTierId', tier.id)}
          onChange={update}
          onRemove={remove}
          onMove={move}
        />
      )}
    </Section>
  );
}

function VipList({ dirty }) {
  const { guild, config } = useGuild();
  const tiers = config.vip.tiers;
  const toast = useToast();
  const [vips, setVips] = useState(null);
  const [userId, setUserId] = useState(null);
  const [tierId, setTierId] = useState(config.vip.defaultTierId || tiers[0]?.id || '');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const tierOf = (id) => tiers.find((t) => t.id === id) ?? { id, name: 'Nível apagado', emoji: '❔', color: '#888888' };

  const load = useCallback(() => api(`/guilds/${guild.id}/vips`).then((d) => setVips(d.vips)).catch(() => setVips([])), [guild.id]);
  useEffect(() => {
    load();
  }, [load]);

  const call = async (fn, msg) => {
    try {
      await fn();
      toast.ok(msg);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };
  const grant = async () => {
    setBusy(true);
    await call(() => api(`/guilds/${guild.id}/vips`, { method: 'POST', body: { userId, tierId, days: days === '' ? null : Number(days) } }), `VIP ${tierOf(tierId).name} concedido!`);
    setUserId(null);
    setBusy(false);
  };
  const active = vips?.filter((v) => v.active) ?? [];

  return (
    <Section title="VIPs do servidor" description="Dê, mude o nível, some dias ou remova — o mesmo que o /setvip.">
      {dirty && <p className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">Salve os níveis antes de usar níveis novos aqui.</p>}
      <div className="grid gap-2 lg:grid-cols-[1fr_200px_120px_auto]">
        <MemberPicker value={userId} onChange={(id) => setUserId(id)} placeholder="Quem vai ganhar o VIP?" />
        <Select value={tierId} onChange={setTierId} options={tiers.map((t) => ({ value: t.id, label: `${plainEmoji(t.emoji)} ${t.name}`.trim() }))} />
        <Input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} placeholder={`${tierOf(tierId).days ?? 30} dias`} className="font-mono" />
        <Button icon={Plus} loading={busy} onClick={grant} disabled={!userId || !tierId}>
          Dar VIP
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {tiers.map((t) => (
          <span key={t.id} className="flex items-center gap-1.5 text-xs text-muted">
            <TierChip tier={t} /> {active.filter((v) => v.tierId === t.id).length}
          </span>
        ))}
      </div>
      {vips && !vips.length && <Empty icon={Gem} title="Nenhum VIP ainda" />}
      <div className="space-y-2">
        <AnimatePresence initial={false}>
          {vips?.map((v) => {
            const t = tierOf(v.tierId);
            const left = Math.ceil((v.expiresAt - Date.now()) / DAY);
            return (
              <motion.div
                key={v.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 30 }}
                transition={spring}
                className="grid items-center gap-3 rounded-md border border-line bg-bg/60 px-3 py-2.5 sm:grid-cols-[auto_1fr_170px_auto_auto]"
                style={{ borderLeft: `3px solid ${v.active ? t.color : 'var(--color-line-2)'}` }}
              >
                <MemberAvatar member={v} size={36} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{v.name}</p>
                  <p className="text-xs text-muted">{v.active ? `${left} dia(s) • até ${new Date(v.expiresAt).toLocaleDateString('pt-BR')}` : 'Expirado'}</p>
                </div>
                {v.active ? (
                  <Select value={v.tierId} onChange={(id) => call(() => api(`/guilds/${guild.id}/vips/${v.id}`, { method: 'PATCH', body: { tierId: id } }), `Agora é ${tierOf(id).name}.`)} options={tiers.map((x) => ({ value: x.id, label: `${plainEmoji(x.emoji)} ${x.name}`.trim() }))} className="!py-2" />
                ) : (
                  <Badge tone="muted">Expirado</Badge>
                )}
                <Button size="sm" variant="secondary" icon={CalendarPlus} disabled={!v.active} onClick={() => call(() => api(`/guilds/${guild.id}/vips/${v.id}`, { method: 'PATCH', body: { addDays: 30 } }), '+30 dias.')}>
                  +30d
                </Button>
                <button onClick={() => call(() => api(`/guilds/${guild.id}/vips/${v.id}`, { method: 'DELETE' }), 'VIP removido.')} className="justify-self-end rounded-md p-2 text-muted hover:bg-bad/10 hover:text-bad" aria-label="Remover VIP">
                  <Trash2 className="size-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Section>
  );
}

export default function Vip() {
  const s = useSection('vip');
  const d = s.draft;
  return (
    <div className="space-y-5">
      <PageHeader icon={Gem} title="VIP" description="Níveis com cargo, tag, canal de voz, família e bônus próprios. Expira sozinho e avisa antes.">
        <Toggle checked={d.enabled} onChange={(v) => s.set('enabled', v)} label="Ativar VIP" />
      </PageHeader>

      <Tiers s={s} />

      <Section title="Configuração geral" description="Vale para todos os níveis.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Gerentes de VIP" hint="Podem usar /setvip">
            <RolePicker value={d.managerRoles} onChange={(v) => s.set('managerRoles', v)} />
          </Field>
          <Field label="Cargo VIP geral" hint="Dado a todo VIP, de qualquer nível (opcional)">
            <RoleSinglePicker value={d.vipRoleId} onChange={(v) => s.set('vipRoleId', v)} onlyAssignable />
          </Field>
          <Field label="Criar tags abaixo do cargo" hint="As tags pessoais são criadas nesta posição">
            <RoleSinglePicker value={d.tagAnchorRoleId} onChange={(v) => s.set('tagAnchorRoleId', v)} />
          </Field>
          <Field label="Categoria dos canais VIP">
            <ChannelPicker kind="category" value={d.channelsCategoryId} onChange={(v) => s.set('channelsCategoryId', v)} placeholder="Selecione uma categoria" />
          </Field>
          <Field label="Anunciar novos VIPs em" hint="Vazio = não anuncia">
            <ChannelPicker value={d.announceChannelId} onChange={(v) => s.set('announceChannelId', v)} />
          </Field>
          <Field label="Avisar por DM antes de acabar (dias)" hint="0 = não avisa">
            <NumberInput min={0} max={30} value={d.warnDays} onChange={(v) => s.set('warnDays', v)} />
          </Field>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <Field inline label="Status automático no canal" hint="Usa o status de canal de voz">
            <Toggle checked={d.voiceStatus} onChange={(v) => s.set('voiceStatus', v)} />
          </Field>
          <Field inline label="Apagar tag e canal ao expirar" hint="Desligado, só tira o cargo">
            <Toggle checked={d.deleteOnExpire} onChange={(v) => s.set('deleteOnExpire', v)} />
          </Field>
        </div>
        <p className="flex items-center gap-2 border-t border-line pt-4 text-sm text-muted">
          <UsersRound className="size-4 text-brand" />
          As famílias têm página própria:
          <Link to="../familia" relative="path" className="font-bold text-paper underline decoration-brand underline-offset-4 hover:text-brand">
            Família
          </Link>
        </p>
      </Section>

      <VipList dirty={s.dirty} />
      <SaveBar {...s} onSave={s.save} onReset={s.reset} />
    </div>
  );
}
