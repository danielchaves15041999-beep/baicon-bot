import { Check, Minus } from 'lucide-react';
import { cx } from './ui.jsx';

// áreas que um plano pode liberar ou não (as mesmas do bot; "Geral" é sempre liberada)
export const GATED_AREAS = ['moderacao', 'protecao', 'comunidade', 'staff', 'recompensas', 'fivem'];
export const AREA_NAMES = { moderacao: 'Moderação, limpeza e logs', protecao: 'Proteção', comunidade: 'Comunidade', staff: 'Staff e registro', recompensas: 'Economia, VIP e primeira dama', fivem: 'FiveM' };
export const PERIOD_NAMES = { month: 'mês', year: 'ano', once: 'pagamento único' };
export const LIMIT_NAMES = { access: 'Pessoas no painel', emojis: 'Emojis próprios' };

/** O plano libera essa área? (área nula ou "geral" sempre) */
export const inPlan = (plan, area) => !plan || !area || !GATED_AREAS.includes(area) || (plan.areas ?? []).includes(area);

const brl = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
/** "Grátis" · "R$ 19,90/mês" · "R$ 50 (pagamento único)" */
export function formatPrice(price, period) {
  if (!price) return 'Grátis';
  if (period === 'once') return `R$ ${brl(price)} (único)`;
  return `R$ ${brl(price)}/${PERIOD_NAMES[period] ?? 'mês'}`;
}

/** "abcd efgh1234…" → "ABCD-EFGH-1234-…" enquanto digita (ou cola) a chave de plano */
export const formatKey = (v) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16)
    .replace(/(.{4})(?=.)/g, '$1-');

export const fmtDate =(ms) => (ms ? new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
export const daysLeft = (until) => (until ? Math.max(0, Math.ceil((until - Date.now()) / 86_400_000)) : null);

/** Frase curta sobre o plano do servidor. */
export function planLine(plan) {
  if (!plan) return 'plano Beta';
  if (plan.none) return 'sem plano (ative uma chave em Plano)';
  if (!plan.assigned) return `plano ${plan.name} (padrão${plan.price ? '' : ', grátis'})`;
  if (!plan.until) return `plano ${plan.name} ativo, sem prazo`;
  return `plano ${plan.name} ativo até ${fmtDate(plan.until)}`;
}

/** Quadradinho com a cor do plano + nome. */
export function PlanBadge({ plan, className, muted }) {
  if (!plan) return null;
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-sm border border-line-2 px-1.5 py-0.5 text-[11px] font-bold', muted ? 'text-muted' : 'text-paper', className)}>
      <span className="size-2 rounded-[2px]" style={{ background: plan.color ?? 'var(--color-brand)' }} />
      {plan.name}
    </span>
  );
}

/** Cartão de um plano (site, painel do servidor e pré-visualização no painel do dono). */
export function PlanCard({ plan, current = false, footer, compact = false }) {
  const color = plan.color ?? 'var(--color-brand)';
  return (
    <div className={cx('flex h-full flex-col rounded-lg border bg-surface', plan.highlight || current ? 'border-2' : 'border-line')} style={plan.highlight || current ? { borderColor: color } : undefined}>
      <div className="border-b border-line p-5">
        <p className="label flex items-center gap-2 text-muted">
          <span className="size-2.5 rounded-[2px]" style={{ background: color }} />
          {current ? 'Seu plano' : plan.highlight ? 'Destaque' : 'Plano'}
        </p>
        <p className="display mt-2 break-words text-3xl">{plan.name}</p>
        <p className="display mt-1 text-xl" style={{ color }}>
          {formatPrice(plan.price, plan.period)}
        </p>
      </div>
      {plan.description && <p className="border-b border-line px-5 py-3 text-sm text-soft">{plan.description}</p>}
      {!compact && plan.features?.length > 0 && (
        <ul className="space-y-1.5 border-b border-line px-5 py-4 text-sm">
          {plan.features.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0" style={{ color }} strokeWidth={2.6} /> {f}
            </li>
          ))}
        </ul>
      )}
      <ul className="flex-1 divide-y divide-line px-5 text-sm">
        {GATED_AREAS.map((a) => {
          const on = (plan.areas ?? []).includes(a);
          return (
            <li key={a} className={cx('flex items-center justify-between gap-3 py-2', !on && 'text-muted')}>
              <span>{AREA_NAMES[a]}</span>
              {on ? <Check className="size-4 text-ok" strokeWidth={2.6} /> : <Minus className="size-4" />}
            </li>
          );
        })}
        <li className={cx('flex items-center justify-between gap-3 py-2', !plan.appearance && 'text-muted')}>
          <span>Perfil do bot por servidor</span>
          {plan.appearance ? <Check className="size-4 text-ok" strokeWidth={2.6} /> : <Minus className="size-4" />}
        </li>
        {Object.entries(LIMIT_NAMES).map(([k, label]) => (
          <li key={k} className="flex items-center justify-between gap-3 py-2">
            <span>{label}</span>
            <span className="font-mono text-xs">{plan.limits?.[k] ?? '—'}</span>
          </li>
        ))}
      </ul>
      {footer && <div className="border-t border-line p-5">{footer}</div>}
    </div>
  );
}
