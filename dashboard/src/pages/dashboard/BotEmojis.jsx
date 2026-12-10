import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, Search } from 'lucide-react';
import { Button, Tabs, cx, spring } from '../../components/ui.jsx';
import { EmojiGlyph, EmojiPicker } from '../../components/EmojiPicker.jsx';

// Onde cada emoji do pacote aparece (os mais vistos). Os outros mostram a categoria.
const USED_IN = {
  coin: 'Moedas: /perfil, /loja, /daily, /saldo',
  rep: 'Reputação no /perfil e botão Dar reputação',
  voice: 'Tempo em call: /perfil, /mov, ranking',
  chat: 'Mensagens, Ver comentários, Instagram',
  points: 'Pontos de movimentação no /perfil e /mov',
  store: 'Título e itens da loja',
  recruit: 'Recrutamento (/recrutar) e ranking Rec/Mig',
  migrate: 'Migração (/migrar)',
  register: 'Registro (/register)',
  verify: 'Verificação e selo do Instagram',
  wallet: 'Carteira (/saldo)',
  bank: 'Banco',
  daily: 'Prêmio diário',
  work: 'Trabalho e empregos',
  rank: 'Rankings (🏆 nos títulos)',
  mov: 'Movimentação e metas da staff',
  crown: 'Primeira dama',
  vip: 'VIP',
  family: 'Família',
  camera: 'Stories',
  like: 'Curtir (Instagram, stories e influencer)',
  reply: 'Responder (tellonym e stories)',
  flag: 'Denunciar (tellonym)',
  ok: 'Sucesso e botões Confirmar/Aceitar',
  error: 'Erros',
  cancel: 'Cancelar / Recusar',
  prev: 'Página anterior',
  next: 'Próxima página',
  avatar: 'Botão Avatar',
  edit: 'Editar (sobre mim, família)',
  roles: 'Editar tag VIP',
  channel: 'Editar canal VIP',
  clear: 'Apagar e resetar',
  time: 'Tempo, prazos e ausência',
  link: 'Redes sociais no /perfil',
  profile: 'Perfil do Instagram',
  support: 'Tickets e suporte',
  lock: 'Fechar ticket e trancar canal',
  plus: 'Adicionar (ticket, bot)',
  ban: 'Banimento',
  partner: 'Parcerias',
};

/** Como o /perfil fica com os emojis atuais (igual ao Discord). */
function ProfilePreview({ e }) {
  return (
    <div className="rounded-md bg-[#313338] p-4 text-[#dbdee1]">
      <div className="rounded-md border-l-4 border-[#d4ff3f] bg-[#2b2d31] p-3.5">
        <div className="flex justify-between gap-3">
          <div>
            <p className="text-lg font-bold text-white">storedan</p>
            <p className="text-xs text-[#949ba4]">Sem “sobre mim” — use /sobremim.</p>
          </div>
          <span className="size-14 shrink-0 rounded-md bg-[#4e5058]" />
        </div>
        <div className="my-2.5 h-px bg-[#3f4147]" />
        <div className="space-y-1 text-sm">
          <p className="flex items-center gap-1.5">
            <EmojiGlyph value={e('coin')} size={18} /> <b className="text-white">0</b> moedas
          </p>
          <p className="flex items-center gap-1.5">
            <EmojiGlyph value={e('rep')} size={18} /> <b className="text-white">0</b> reputações
          </p>
          <p className="flex items-center gap-1.5">
            <EmojiGlyph value={e('voice')} size={18} /> <b className="text-white">6m</b> em call •
            <EmojiGlyph value={e('chat')} size={18} /> <b className="text-white">0</b> mensagens
          </p>
          <p className="flex items-center gap-1.5">
            <EmojiGlyph value={e('points')} size={18} /> <b className="text-white">6</b> pontos de movimentação
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[
            ['rep', 'Dar reputação'],
            ['avatar', 'Avatar'],
            ['edit', 'Editar sobre mim'],
          ].map(([k, l]) => (
            <span key={k} className="flex items-center gap-1.5 rounded bg-[#4e5058] px-3 py-1.5 text-xs font-semibold text-white">
              <EmojiGlyph value={e(k)} size={16} /> {l}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1.5 rounded-md border-l-4 border-[#248046] bg-[#2b2d31] px-3.5 py-2.5 text-sm">
        <EmojiGlyph value={e('recruit')} size={20} /> <b className="text-white">Novo recrutamento</b>
        <span className="mx-1 text-[#949ba4]">·</span>
        <EmojiGlyph value={e('store')} size={20} /> <b className="text-white">Loja</b>
      </div>
    </div>
  );
}

/**
 * Troca de qualquer emoji que o bot usa (mensagens e botões) por um emoji do servidor, um
 * criado no painel, outro do pacote ou um emoji comum. Salvo em appearance.buttonEmojis.
 */
export function BotEmojiEditor({ pack, value, onChange }) {
  const [cat, setCat] = useState('Mais vistos');
  const [q, setQ] = useState('');
  const current = (key) => value[key] || `bc:${key}`;
  const set = (key, v) => {
    const next = { ...value };
    if (!v || v === `bc:${key}`) delete next[key];
    else next[key] = v;
    onChange(next);
  };
  const changed = Object.keys(value).length;
  const categories = useMemo(() => ['Mais vistos', 'Trocados', ...new Set((pack ?? []).map((p) => p.category))], [pack]);
  const list = (pack ?? []).filter((p) => {
    if (q.trim()) return `${p.label} ${p.key} ${USED_IN[p.key] ?? ''}`.toLowerCase().includes(q.trim().toLowerCase());
    if (cat === 'Mais vistos') return p.key in USED_IN;
    if (cat === 'Trocados') return p.key in value;
    return p.category === cat;
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-10 min-w-56 flex-1 items-center gap-2 rounded-md border border-line-2 bg-bg px-3 focus-within:border-brand">
              <Search className="size-4 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: moeda, call, loja…" className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60" />
            </div>
            {changed > 0 && (
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onChange({})}>
                Voltar todos ao padrão
              </Button>
            )}
          </div>
          {!q.trim() && <Tabs id="botemoji-cat" value={cat} onChange={setCat} tabs={categories.map((c) => ({ value: c, label: c === 'Trocados' ? `Trocados (${changed})` : c }))} />}
          <motion.div layout className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            <AnimatePresence initial={false} mode="popLayout">
              {list.map((p) => {
                const isChanged = p.key in value;
                return (
                  <motion.div
                    key={p.key}
                    layout
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={spring}
                    className={cx('flex items-center gap-3 rounded-md border bg-bg/60 p-2.5', isChanged ? 'border-brand/60' : 'border-line')}
                  >
                    <EmojiPicker value={current(p.key)} onChange={(v) => set(p.key, v)} title={`Trocar o emoji ${p.label}`} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-sm font-bold">
                        {p.label}
                        {isChanged && <span className="label rounded-sm bg-brand px-1 !text-[9px] text-ink">trocado</span>}
                      </p>
                      <p className="truncate text-xs text-muted">{USED_IN[p.key] ?? p.category}</p>
                    </div>
                    {isChanged && (
                      <button type="button" title="Voltar ao padrão" onClick={() => set(p.key, null)} className="flex items-center gap-1 rounded-sm p-1 text-muted hover:text-paper">
                        <img src={`/emojis/${p.name}.png`} alt="" className="size-5 opacity-60" />
                        <RotateCcw className="size-3.5" />
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
          {!list.length && <p className="py-6 text-center text-sm text-muted">{cat === 'Trocados' ? 'Nenhum emoji trocado ainda.' : 'Nada encontrado.'}</p>}
        </div>
        <div>
          <p className="label mb-2 text-muted">Como fica no Discord</p>
          <ProfilePreview e={current} />
          <p className="mt-2 text-xs text-muted">Vale para as mensagens e os botões do bot neste servidor. Emojis do servidor e os que você criou funcionam em qualquer canal.</p>
        </div>
      </div>
    </div>
  );
}
