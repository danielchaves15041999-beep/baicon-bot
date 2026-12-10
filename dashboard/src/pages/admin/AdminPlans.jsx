import { useCallback, useEffect, useState } from 'react';
import { Reorder, motion } from 'motion/react';
import { Link } from 'react-router';
import { BadgePercent, Plus, Trash2, Star, Settings2, ArrowUp, ArrowDown, ExternalLink, Wallet, Check, ShoppingCart } from 'lucide-react';
import { api, setIn, uid } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Badge, Button, ColorInput, Field, Input, NumberInput, PageHeader, Section, Select, TagInput, Textarea, Toggle, cx } from '../../components/ui.jsx';
import { SaveBar } from '../dashboard/GuildContext.jsx';
import { PlanCard, formatPrice, fmtDate } from '../../components/plans.jsx';
import { useAdminData, Loading, LoadError, ConfirmButton, num } from './AdminLayout.jsx';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SWATCHES = ['#d4ff3f', '#f4efe3', '#5fd38d', '#4da3ff', '#b78cff', '#ff8a3d', '#ff5c7a', '#f1c40f'];
const OFF_MODES = [
  { value: 'keep', label: 'Continuam até o prazo acabar', hint: 'Quem já tem segue com o plano até o fim do prazo (ou para sempre, se não tiver prazo). Ninguém novo consegue ativar.' },
  { value: 'stop', label: 'Voltam para o plano padrão agora', hint: 'O plano fica pausado nesses servidores. Se você ligar de novo, ele volta com o prazo que sobrar (o prazo continua contando).' },
];

/** Planos + configurações como rascunho (as duas páginas salvam juntas). */
function usePlansDraft() {
  const toast = useToast();
  const { data, setData, error, reload } = useAdminData('/plans');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data) setDraft({ plans: structuredClone(data.plans), settings: structuredClone(data.settings) });
  }, [data]);
  const set = useCallback((path, value) => setDraft((d) => setIn(d, path, value)), []);
  const dirty = !!data && !!draft && !same(draft, { plans: data.plans, settings: data.settings });
  const save = async () => {
    setSaving(true);
    try {
      const res = await api('/admin/plans', { method: 'PUT', body: draft });
      setData({ ...data, ...res });
      toast.ok('Planos salvos! Já valem para todos os servidores.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const reset = () => setDraft({ plans: structuredClone(data.plans), settings: structuredClone(data.settings) });
  return { data, draft, setDraft, set, dirty, save, reset, saving, error, reload };
}

// ───────── venda pelo site ─────────
const SALE_METHODS = [
  { id: 'syncpay', label: 'SyncPay', hint: 'Pix. A SyncPay avisa o bot quando cai e o plano é liberado sozinho na hora.', auto: true },
  { id: 'mercadopago', label: 'Mercado Pago', hint: 'Pix e cartão. O plano é liberado sozinho assim que o pagamento é aprovado.', auto: true },
  { id: 'pix', label: 'Pix direto na sua chave', hint: 'Sem taxa. A pessoa avisa que pagou e você libera com um clique (no seu privado ou em Pagamentos).', auto: false },
];
const DAY_CHOICES = [7, 15, 30, 60, 90, 180, 365];
const daysLabel = (d) => (d == null ? 'Sem prazo' : d === 365 ? '1 ano' : d === 180 ? '6 meses' : `${d} dias`);
const defaultDays = (period) => (period === 'year' ? 365 : period === 'once' ? null : 30);

function SaleSection({ plan, at, s, pay }) {
  const sale = plan.sale ?? { on: false, methods: SALE_METHODS.map((m) => m.id), options: [] };
  const setSale = (patch) => s.set(at('sale'), { ...sale, ...patch });
  const setOpt = (i, patch) => setSale({ options: sale.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  const newOpt = () => ({ id: uid().slice(0, 6), days: defaultDays(plan.period), price: Math.max(1, plan.price || 19.9) });
  const ready = sale.methods.filter((m) => pay?.[m]);
  return (
    <Section
      title="Venda pelo site"
      description="A pessoa compra no site (página Planos, lista de servidores ou página Plano do painel) e o plano é ativado no servidor dela. Dá para comprar antes de adicionar o bot."
      action={
        <Button as={Link} to="/admin/pagamentos" size="sm" variant="secondary" icon={Wallet}>
          Pagamentos
        </Button>
      }
    >
      <Field inline label="Vender este plano pelo site" hint={sale.on ? `${sale.options.length} opç${sale.options.length === 1 ? 'ão' : 'ões'} de compra.` : 'Desligado: só por chave ou ativando à mão.'}>
        <Toggle checked={sale.on} onChange={(v) => setSale({ on: v, options: v && !sale.options.length ? [newOpt()] : sale.options })} label="Vender este plano pelo site" />
      </Field>
      {sale.on && (
        <>
          <div>
            <p className="label mb-2 text-muted">Formas de pagamento</p>
            <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {SALE_METHODS.map((m) => {
                const on = sale.methods.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSale({ methods: on ? sale.methods.filter((x) => x !== m.id) : [...sale.methods, m.id] })}
                    className={cx('rounded-md border p-3 text-left transition-colors', on ? 'border-brand bg-brand/10' : 'border-line-2 hover:border-paper')}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-bold">
                        <span className={cx('grid size-4 place-items-center rounded-[3px] border-2', on ? 'border-brand bg-brand' : 'border-line-2')}>{on && <Check className="size-3 text-ink" strokeWidth={3.5} />}</span>
                        {m.label}
                      </span>
                      {pay?.[m.id] ? <Badge tone="ok">pronto</Badge> : <Badge tone="warn">configurar</Badge>}
                    </span>
                    <span className="mt-1 block text-xs text-muted">{m.hint}</span>
                  </button>
                );
              })}
            </div>
            {!ready.length && (
              <p className="mt-2 rounded-md border border-warn/50 bg-warn/10 px-3 py-2 text-xs text-warn">
                {sale.methods.length ? 'Nenhuma das formas marcadas está configurada ainda. ' : 'Marque pelo menos uma forma de pagamento. '}
                O plano só aparece para compra depois que você configurar em{' '}
                <Link to="/admin/pagamentos" className="font-bold underline">
                  Pagamentos
                </Link>
                .
              </p>
            )}
          </div>

          <div className="space-y-2">
            <p className="label text-muted">Opções de compra</p>
            {sale.options.map((o, i) => {
              const custom = o.days != null && !DAY_CHOICES.includes(o.days);
              return (
                <div key={o.id} className="grid items-end gap-2 rounded-md border border-line bg-bg/60 p-3 sm:grid-cols-[1fr_1fr_auto]">
                  <Field label="Duração">
                    <div className="flex gap-2">
                      <Select
                        value={o.days == null ? 'none' : custom ? 'custom' : String(o.days)}
                        onChange={(v) => setOpt(i, { days: v === 'none' ? null : v === 'custom' ? (custom ? o.days : 45) : Number(v) })}
                        options={[...DAY_CHOICES.map((d) => ({ value: String(d), label: daysLabel(d) })), { value: 'none', label: 'Sem prazo' }, { value: 'custom', label: 'Outro número de dias' }]}
                      />
                      {custom && <NumberInput value={o.days} min={1} max={3650} onChange={(v) => setOpt(i, { days: Math.max(1, Math.min(3650, Math.floor(v))) })} className="w-24" aria-label="Dias" />}
                    </div>
                  </Field>
                  <Field label="Preço (R$)">
                    <NumberInput value={o.price} min={1} max={100000} step={0.01} onChange={(v) => setOpt(i, { price: Math.max(0, v) })} />
                  </Field>
                  <Button size="sm" variant="ghost" icon={Trash2} disabled={sale.options.length === 1} onClick={() => setSale({ options: sale.options.filter((_, j) => j !== i) })} aria-label="Tirar opção" />
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button size="sm" variant="secondary" icon={Plus} disabled={sale.options.length >= 6} onClick={() => setSale({ options: [...sale.options, { ...newOpt(), days: 90, price: Math.round(Math.max(1, plan.price || 19.9) * 2.7 * 100) / 100 }] })}>
                Opção
              </Button>
              <p className="text-xs text-muted">Mínimo R$ 1,00. Comprar o mesmo plano de novo soma os dias no prazo atual.</p>
            </div>
          </div>
        </>
      )}
    </Section>
  );
}

function PlanEditor({ plan, index, meta, s, isDefault, servers, holders, keys, onDelete, canDelete }) {
  const at = (k) => `plans.${index}.${k}`;
  return (
    <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
      <div className="space-y-5">
        <Section title="Ligado ou desligado" description="Desligado, o plano some do site e da página Plano dos servidores, não dá para ativar (nem com chave) e ninguém renova. Nada é apagado: ligue de novo quando quiser.">
          <Field inline label="Plano ligado" hint={plan.active ? 'Aparece no site e pode ser ativado.' : plan.offAt ? `Desligado desde ${fmtDate(plan.offAt)}.` : 'Desligado (salve para valer).'}>
            <Toggle checked={plan.active} onChange={(v) => s.set(at('active'), v)} label="Plano ligado" />
          </Field>
          {isDefault && (
            <p className={cx('rounded-md border px-3 py-2 text-sm', plan.active ? 'border-line-2 text-soft' : 'border-warn/50 bg-warn/10 text-warn')}>
              {plan.active
                ? 'Este é o plano padrão: todo servidor sem plano ativado usa ele. Se desligar, o bot passa a exigir plano: para adicionar o bot, a pessoa ativa uma chave antes no site (se adicionarem sem chave, o bot sai). Quem já tem o bot e fica sem plano só usa a página Plano do painel e os comandos informativos até ativar uma chave.'
                : 'O plano padrão está desligado: o bot exige plano. Para adicionar o bot, a pessoa ativa uma chave antes no site (se adicionarem sem chave, o bot sai). Quem já tem o bot e está sem plano só usa a página Plano do painel e os comandos informativos. Para ter um plano grátis de novo, ligue este ou escolha outro plano como padrão.'}
            </p>
          )}
          {!plan.active && (
            <div className="space-y-3">
              <p className="label text-muted">
                Servidores que já têm este plano: {num(holders)}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {OFF_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => s.set(at('offMode'), m.value)}
                    className={cx('rounded-md border p-3 text-left transition-colors', plan.offMode === m.value ? 'border-brand bg-brand/10' : 'border-line-2 hover:border-paper')}
                  >
                    <span className="flex items-center gap-2 text-sm font-bold">
                      <span className={cx('grid size-4 place-items-center rounded-full border-2', plan.offMode === m.value ? 'border-brand' : 'border-line-2')}>{plan.offMode === m.value && <span className="size-1.5 rounded-full bg-brand" />}</span>
                      {m.value === 'stop' && isDefault ? 'Ficam sem plano agora' : m.label}
                    </span>
                    <span className="mt-1 block text-xs text-muted">{m.hint}</span>
                  </button>
                ))}
              </div>
              {keys > 0 && (
                <p className="text-xs text-muted">
                  {num(keys)} chave{keys === 1 ? '' : 's'} deste plano fica{keys === 1 ? '' : 'm'} travada{keys === 1 ? '' : 's'} até você ligar de novo.
                </p>
              )}
            </div>
          )}
        </Section>

        <Section
          title="Plano"
          action={
            <ConfirmButton icon={Trash2} disabled={!canDelete} onConfirm={onDelete} confirm={servers ? `Apagar (${servers} servidor${servers === 1 ? '' : 'es'} volta${servers === 1 ? '' : 'm'} ao padrão)` : 'Confirmar: apagar'}>
              Apagar plano
            </ConfirmButton>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome">
              <Input value={plan.name} maxLength={32} onChange={(e) => s.set(at('name'), e.target.value)} />
            </Field>
            <Field label="Código" hint="Fica fixo depois de salvar (usado por dentro).">
              <Input value={plan.id} disabled className="font-mono" />
            </Field>
            <Field label="Preço (R$)" hint="0 = grátis. É o preço do cartão do plano; quem compra paga o das opções em “Venda pelo site”.">
              <NumberInput value={plan.price} min={0} max={100000} step={0.01} onChange={(v) => s.set(at('price'), Math.max(0, v))} />
            </Field>
            <Field label="Cobrança">
              <Select value={plan.period} onChange={(v) => s.set(at('period'), v)} options={Object.entries(meta.periods).map(([value, label]) => ({ value, label: value === 'once' ? 'Pagamento único' : `Por ${label}` }))} />
            </Field>
          </div>
          <Field label="Descrição" hint="Uma frase que aparece embaixo do nome.">
            <Input value={plan.description} maxLength={200} onChange={(e) => s.set(at('description'), e.target.value)} />
          </Field>
          <Field label="Cor">
            <div className="flex flex-wrap items-center gap-3">
              {SWATCHES.map((c) => (
                <button key={c} type="button" title={c} onClick={() => s.set(at('color'), c)} className={cx('size-8 rounded-md border-2', plan.color === c ? 'border-paper' : 'border-transparent')} style={{ background: c }} />
              ))}
              <ColorInput value={plan.color} onChange={(v) => s.set(at('color'), v)} />
            </div>
          </Field>
          <Field label="Destaques" hint="Lista com ✓ no cartão do plano. Enter adiciona.">
            <TagInput lower={false} value={plan.features} onChange={(v) => s.set(at('features'), v.slice(0, 12))} placeholder="Ex.: FiveM completo" />
          </Field>
        </Section>

        <Section title="O que o plano libera" description="Geral (visão geral, cores, emojis e comandos) é sempre liberada. Fora do plano, a área fica travada no painel, os comandos dela respondem que não estão no plano e os sistemas automáticos dela param. Nada é apagado.">
          {meta.gated.map((a) => (
            <Field key={a.id} inline label={a.label}>
              <Toggle checked={plan.areas.includes(a.id)} onChange={(on) => s.set(at('areas'), on ? [...plan.areas, a.id] : plan.areas.filter((x) => x !== a.id))} label={a.label} />
            </Field>
          ))}
          <Field inline label="Perfil do bot por servidor" hint="Avatar, banner, nome e bio do bot só naquele servidor (/setavatar, /setbanner…).">
            <Toggle checked={plan.appearance} onChange={(v) => s.set(at('appearance'), v)} label="Perfil do bot por servidor" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {meta.limits.map((l) => (
              <Field key={l.id} label={l.label} hint={`${l.hint} Máximo ${l.max}.`}>
                <NumberInput value={plan.limits[l.id]} min={0} max={l.max} onChange={(v) => s.set(at(`limits.${l.id}`), Math.max(0, Math.min(l.max, v)))} />
              </Field>
            ))}
          </div>
        </Section>

        <SaleSection plan={plan} at={at} s={s} pay={meta.pay} />

        <Section title="No site">
          <Field inline label="Plano padrão" hint="Todo servidor sem plano ativado (ou com o prazo vencido) fica nele.">
            <Toggle checked={isDefault} onChange={(v) => v && s.set('settings.defaultPlan', plan.id)} label="Plano padrão" disabled={isDefault || !plan.active} />
          </Field>
          <Field inline label="Mostrar na página de planos" hint={plan.active ? 'O plano padrão sempre aparece.' : 'Desligado: não aparece no site, mesmo com isto ligado.'}>
            <Toggle checked={plan.public || isDefault} onChange={(v) => s.set(at('public'), v)} label="Mostrar na página de planos" disabled={isDefault} />
          </Field>
          <Field inline label="Destacar" hint="Borda na cor do plano e o selo “Destaque”.">
            <Toggle checked={plan.highlight} onChange={(v) => s.set(at('highlight'), v)} label="Destacar" />
          </Field>
        </Section>
      </div>
      <div>
        <div className="sticky top-24 space-y-3">
          <p className="label text-muted">Pré-visualização{plan.active ? '' : ' · desligado'}</p>
          <PlanCard plan={plan} />
        </div>
      </div>
    </div>
  );
}

export default function AdminPlans() {
  const s = usePlansDraft();
  const [sel, setSel] = useState(0);
  if (s.error) return <LoadError error={s.error} onRetry={s.reload} />;
  if (!s.draft) return <Loading />;
  const { plans, settings } = s.draft;
  const idx = Math.min(sel, plans.length - 1);
  const plan = plans[idx];

  const add = () => {
    const base = plans[idx];
    const id = `plano-${uid().slice(0, 5)}`;
    s.set('plans', [...plans, { ...structuredClone(base), id, name: 'Novo plano', price: 19.9, highlight: false, public: true, features: [], active: true, offMode: 'keep', offAt: null, sale: { on: false, methods: SALE_METHODS.map((m) => m.id), options: [] } }]);
    setSel(plans.length);
  };
  const remove = () => {
    const next = plans.filter((_, i) => i !== idx);
    s.set('plans', next);
    setSel(Math.max(0, idx - 1));
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={BadgePercent} index="Painel do dono do bot" title="Planos" description="Crie os planos, escolha o que cada um libera e qual é o padrão. Para ativar um plano num servidor, abra o servidor em Servidores.">
        <Button icon={Plus} onClick={add} disabled={plans.length >= 12}>
          Novo plano
        </Button>
      </PageHeader>

      <Reorder.Group axis="x" values={plans} onReorder={(v) => s.set('plans', v)} className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
        {plans.map((p, i) => (
          <Reorder.Item key={p.id} value={p} className="shrink-0">
            <div className={cx('w-52 overflow-hidden rounded-lg border bg-surface transition-colors', i === idx ? 'border-2 border-paper' : 'border-line hover:border-line-2')}>
              <button onClick={() => setSel(i)} className={cx('block w-full p-4 text-left transition-opacity', !p.active && 'opacity-50')}>
                <span className="flex items-center justify-between gap-2">
                  <span className="size-3 rounded-[3px]" style={{ background: p.color }} />
                  <span className="flex gap-1">
                    {settings.defaultPlan === p.id && <Badge tone="solid">padrão</Badge>}
                    {!p.active && <Badge tone="muted">desligado</Badge>}
                    {p.sale?.on && <ShoppingCart className="size-3.5 text-ok" aria-label="à venda" />}
                    {p.highlight && <Star className="size-3.5 text-brand" />}
                  </span>
                </span>
                <span className="mt-3 block truncate font-extrabold">{p.name || 'Sem nome'}</span>
                <span className="block font-mono text-xs text-muted">{formatPrice(p.price, p.period)}</span>
                <span className="label mt-2 block text-muted">
                  {(() => {
                    const paused = !p.active && p.offMode === 'stop';
                    const n = (paused ? s.data.holders : s.data.counts)?.[p.id] ?? 0;
                    return paused ? `${num(n)} pausado${n === 1 ? '' : 's'}` : `${num(n)} servidor${n === 1 ? '' : 'es'}`;
                  })()}
                </span>
              </button>
              <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2">
                <span className={cx('label', p.active ? 'text-ok' : 'text-muted')}>{p.active ? 'Ligado' : 'Desligado'}</span>
                <Toggle checked={p.active} onChange={(v) => s.set(`plans.${i}.active`, v)} label={`Plano ${p.name} ligado`} />
              </div>
            </div>
          </Reorder.Item>
        ))}
      </Reorder.Group>
      <p className="-mt-2 text-xs text-muted">
        Arraste para mudar a ordem (é a ordem do site).
        {s.data.counts?._none > 0 && (
          <span className="text-warn">
            {' '}
            {num(s.data.counts._none)} servidor{s.data.counts._none === 1 ? '' : 'es'} sem plano agora.
          </span>
        )}
      </p>

      <motion.div key={plan.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
        <PlanEditor
          plan={plan}
          index={idx}
          meta={s.data}
          s={s}
          isDefault={settings.defaultPlan === plan.id}
          servers={s.data.counts?.[plan.id] ?? 0}
          holders={s.data.holders?.[plan.id] ?? 0}
          keys={s.data.keys?.[plan.id] ?? 0}
          canDelete={plans.length > 1 && settings.defaultPlan !== plan.id}
          onDelete={remove}
        />
      </motion.div>

      <SaveBar dirty={s.dirty} onSave={s.save} onReset={s.reset} saving={s.saving} />
    </div>
  );
}

export function AdminSettings() {
  const s = usePlansDraft();
  if (s.error) return <LoadError error={s.error} onRetry={s.reload} />;
  if (!s.draft) return <Loading />;
  const st = s.draft.settings;
  const faq = st.faq;
  const move = (i, d) => {
    const next = [...faq];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    s.set('settings.faq', next);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Settings2} index="Painel do dono do bot" title="Página e avisos" description="Como as pessoas falam com você para assinar, os avisos automáticos e as perguntas da página de planos.">
        <Button as="a" href="/planos" target="_blank" variant="secondary" icon={ExternalLink}>
          Ver página de planos
        </Button>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Contato para assinar" description="Aparece na página de planos, no painel do servidor (página Plano e áreas travadas) e na resposta dos comandos fora do plano.">
          <Field label="Link" hint="https:// — seu servidor de suporte, WhatsApp, loja…">
            <Input value={st.contactUrl} maxLength={300} onChange={(e) => s.set('settings.contactUrl', e.target.value.trim())} placeholder="https://discord.gg/seu-suporte" />
          </Field>
          <Field label="Texto">
            <Textarea rows={2} maxLength={200} value={st.contactText} onChange={(e) => s.set('settings.contactText', e.target.value)} />
          </Field>
          {st.contactUrl && !/^https:\/\/\S{3,}$/i.test(st.contactUrl) && <p className="text-xs text-warn">O link precisa começar com https:// (senão não é salvo).</p>}
        </Section>

        <Section title="Avisos automáticos">
          <Field inline label="Avisar o dono do servidor" hint="No privado: quando o plano está acabando e quando acaba.">
            <Toggle checked={st.warnOwner} onChange={(v) => s.set('settings.warnOwner', v)} label="Avisar o dono do servidor" />
          </Field>
          <Field label="Quantos dias antes de acabar" hint="0 = só avisa quando acabar.">
            <NumberInput value={st.warnDays} min={0} max={30} onChange={(v) => s.set('settings.warnDays', Math.max(0, Math.min(30, v)))} />
          </Field>
          <Field inline label="Me avisar quando o bot entrar ou sair de um servidor" hint="Chega no seu privado (dono do bot).">
            <Toggle checked={st.notifyJoin} onChange={(v) => s.set('settings.notifyJoin', v)} label="Avisar entrada e saída" />
          </Field>
          <Field inline label="Me avisar quando alguém ativar uma chave de plano" hint="Diz qual servidor, quem ativou e até quando vale.">
            <Toggle checked={st.notifyKeys !== false} onChange={(v) => s.set('settings.notifyKeys', v)} label="Avisar chave ativada" />
          </Field>
        </Section>
      </div>

      <Section
        title="Perguntas frequentes"
        description="Aparecem embaixo dos planos no site."
        action={
          <Button size="sm" variant="secondary" icon={Plus} disabled={faq.length >= 12} onClick={() => s.set('settings.faq', [...faq, { q: '', a: '' }])}>
            Pergunta
          </Button>
        }
      >
        {faq.map((x, i) => (
          <div key={i} className="grid gap-3 rounded-md border border-line bg-bg/60 p-4 md:grid-cols-[1fr_1.4fr_auto]">
            <Input value={x.q} maxLength={120} placeholder="Pergunta" onChange={(e) => s.set(`settings.faq.${i}.q`, e.target.value)} />
            <Textarea rows={2} maxLength={600} value={x.a} placeholder="Resposta" onChange={(e) => s.set(`settings.faq.${i}.a`, e.target.value)} />
            <div className="flex gap-1 md:flex-col">
              <Button size="sm" variant="ghost" icon={ArrowUp} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir" />
              <Button size="sm" variant="ghost" icon={ArrowDown} disabled={i === faq.length - 1} onClick={() => move(i, 1)} aria-label="Descer" />
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => s.set('settings.faq', faq.filter((_, j) => j !== i))} aria-label="Apagar" />
            </div>
          </div>
        ))}
        {!faq.length && <p className="text-sm text-muted">Sem perguntas. A página de planos mostra só os planos.</p>}
        <p className="text-xs text-muted">Pergunta ou resposta vazia não é salva.</p>
      </Section>

      <SaveBar dirty={s.dirty} onSave={s.save} onReset={s.reset} saving={s.saving} />
    </div>
  );
}
