import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, ShoppingCart } from 'lucide-react';
import { brl } from '../components/Checkout.jsx';
import { Page } from '../components/Layout.jsx';
import { Button, MaskText, Reveal, Spinner, cx, ease, spring } from '../components/ui.jsx';
import { PlanCard } from '../components/plans.jsx';
import { useApp } from '../lib/context.jsx';
import { api } from '../lib/api.js';

export default function Plans() {
  const { info } = useApp();
  const [data, setData] = useState(null);
  const [faq, setFaq] = useState(0);

  useEffect(() => {
    api('/public/plans')
      .then(setData)
      .catch(() => setData({ plans: [], faq: [] }));
  }, []);

  const plans = data?.plans ?? [];
  const single = plans.length === 1 && !plans[0].price && !!data?.defaultPlan; // um plano grátis que todo servidor ganha
  return (
    <Page className="mx-auto max-w-6xl px-6 py-14">
      <p className="label mb-5 text-muted">{single ? 'Plano único' : 'Planos'}</p>
      <MaskText
        lines={single ? [`${plans[0].name}.`, 'Grátis.', 'Para sempre.'] : ['Planos', 'para o seu', 'servidor.']}
        className="display text-6xl sm:text-8xl"
        lineClassName={(i) => (i === 1 ? 'text-brand' : '')}
      />

      {!data && (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      )}

      {data && (
        <>
          <div className={cx('mt-16 grid gap-5', plans.length === 1 ? 'max-w-xl' : plans.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3')}>
            {plans.map((p, i) => (
              <Reveal key={p.id} delay={i * 0.06}>
                <PlanCard
                  plan={p}
                  footer={
                    <div className="grid gap-2 sm:grid-cols-2">
                      {p.buy && (
                        <p className="text-xs text-muted sm:col-span-2">
                          Compre pelo site: {p.buy.options.map((o) => `${o.days == null ? 'sem prazo' : `${o.days} dias`} por ${brl(o.price)}`).join(' · ')}. {p.buy.methods.some((m) => m !== 'pix') ? 'Libera na hora.' : ''}
                        </p>
                      )}
                      {p.buy ? (
                        <Button as={Link} to={`/servidores?comprar=${p.id}`} icon={ShoppingCart}>
                          Comprar
                        </Button>
                      ) : p.id === data.defaultPlan ? (
                        info?.invite && (
                          <Button as="a" href={info.invite}>
                            Adicionar ao Discord
                          </Button>
                        )
                      ) : data.contactUrl ? (
                        <Button as="a" href={data.contactUrl} target="_blank" rel="noreferrer">
                          Quero este
                        </Button>
                      ) : null}
                      <Button as={Link} to="/servidores" variant="secondary">
                        {info?.noFree ? 'Tenho uma chave' : 'Ir para o painel'}
                      </Button>
                    </div>
                  }
                />
              </Reveal>
            ))}
          </div>
          {!single && data.contactText && <p className="mt-6 text-sm text-muted">{data.contactText}</p>}

          {data.faq?.length > 0 && (
            <div className="mt-20 grid gap-10 lg:grid-cols-[1fr_1.4fr]">
              <MaskText inView lines={['Perguntas', 'frequentes']} className="display text-4xl sm:text-5xl" />
              <div className="border-t border-line">
                {data.faq.map((x, i) => (
                  <div key={x.q} className="border-b border-line">
                    <button onClick={() => setFaq(faq === i ? -1 : i)} className="flex w-full items-center justify-between gap-4 py-5 text-left font-bold">
                      <span className={cx('transition-colors', faq === i && 'text-brand')}>{x.q}</span>
                      <motion.span animate={{ rotate: faq === i ? 45 : 0 }} transition={spring}>
                        <Plus className="size-5 text-muted" />
                      </motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {faq === i && (
                        <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden whitespace-pre-line pb-5 text-sm text-soft">
                          {x.a}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
