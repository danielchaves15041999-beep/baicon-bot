import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { ArrowRight, ArrowUpRight, KeyRound, Plus, ShoppingCart } from 'lucide-react';
import { Page } from '../components/Layout.jsx';
import { Button, Counter, MaskText, Reveal, cx, ease, spring } from '../components/ui.jsx';
import { useApp } from '../lib/context.jsx';
import { loginUrl } from '../lib/api.js';
import { formatPrice } from '../components/plans.jsx';

// ───────── console ao vivo: o bot "trabalhando" ─────────
const SCENES = [
  { who: 'lys', cmd: '/register @dan', icon: 'register', title: 'Registro concluído', body: '@dan recebeu Menino • +18 • Registrado', tone: 'ok' },
  { who: 'sistema', event: true, icon: 'raid', title: 'Anti-raid', body: '9 entradas em 10s — servidor trancado por 10 min', tone: 'bad' },
  { who: 'lys+', cmd: '/castigar @poderosa 10m', icon: 'timeout', title: 'Castigo aplicado', body: '@poderosa • 10 minutos • motivo: flood', tone: 'warn' },
  { who: 'poderosa', cmd: '/vip', icon: 'vip', title: 'Painel VIP', body: 'Tag ✦ poderosa em gradiente • canal com status ao vivo', tone: 'brand' },
  { who: 'sistema', event: true, icon: 'antinuke', title: 'Anti-nuke', body: '@lys apagou 3 canais — cargos removidos, dono avisado', tone: 'bad' },
  { who: 'dan', cmd: '/daily', icon: 'daily', title: 'Prêmio diário', body: '+420 moedas • sequência de 6 dias', tone: 'ok' },
];
const TONE = { ok: 'border-ok', bad: 'border-bad', warn: 'border-warn', brand: 'border-brand' };

function LiveConsole() {
  const [feed, setFeed] = useState([]);
  const [typing, setTyping] = useState('');
  const [step, setStep] = useState(0);

  useEffect(() => {
    const scene = SCENES[step % SCENES.length];
    let i = 0;
    let t;
    const finish = () => {
      setTyping('');
      setFeed((f) => [...f.slice(-2), { ...scene, id: step }]);
      t = setTimeout(() => setStep((s) => s + 1), 2300);
    };
    if (scene.event) t = setTimeout(finish, 500);
    else {
      const type = () => {
        i++;
        setTyping(scene.cmd.slice(0, i));
        if (i < scene.cmd.length) t = setTimeout(type, 45);
        else t = setTimeout(finish, 380);
      };
      t = setTimeout(type, 300);
    }
    return () => clearTimeout(t);
  }, [step]);

  return (
    <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.4 }} className="relative w-full rounded-lg border border-line-2 bg-surface shadow-hard">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="label text-muted"># geral</span>
        <span className="label flex items-center gap-2 text-brand">
          <motion.span animate={{ opacity: [1, 0.2, 1] }} transition={{ duration: 1.2, repeat: Infinity }} className="size-1.5 rounded-full bg-brand" />
          ao vivo
        </span>
      </div>
      <div className="flex h-[330px] flex-col justify-end gap-3 overflow-hidden p-4">
        <AnimatePresence initial={false} mode="popLayout">
          {feed.map((s) => (
            <motion.div key={s.id} layout initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -24 }} transition={{ duration: 0.45, ease }} className="space-y-1.5">
              {!s.event && (
                <p className="font-mono text-xs text-muted">
                  <span className="text-soft">{s.who}</span> <span>usou o comando</span>{' '}<span className="text-brand">{s.cmd.split(' ')[0]}</span>
                </p>
              )}
              <div className={cx('rounded-md border-l-[3px] bg-surface-2 px-3.5 py-2.5', TONE[s.tone])}>
                <p className="flex items-center gap-2 text-sm font-extrabold">
                  <img src={`/emojis/bc_${s.icon}.png`} alt="" className="size-5" />
                  {s.title}
                </p>
                <p className="text-sm text-soft">{s.body}</p>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="flex items-center gap-2 border-t border-line px-4 py-3 font-mono text-sm">
        <span className="text-brand">›</span>
        <span className="text-paper">{typing}</span>
        <motion.span animate={{ opacity: [1, 0] }} transition={{ duration: 0.6, repeat: Infinity }} className="h-4 w-2 bg-brand" />
      </div>
    </motion.div>
  );
}

// ───────── faixa de comandos ─────────
const MARQUEE = ['/ban', '/castigar', '/lockdown', '/raid', '/captcha', '/quarentena', '/register', '/mov', '/vip', '/pd', '/daily', '/loja', '/perfil', '/tellonym', '/anunciar', '/enquete', '/setavatar', '/scan'];

function Marquee() {
  const row = [...MARQUEE, ...MARQUEE];
  return (
    <div className="relative -rotate-1 overflow-hidden border-y-2 border-ink bg-brand py-4">
      <div className="flex w-max animate-marquee gap-10">
        {row.map((c, i) => (
          <span key={i} className="display flex items-center gap-10 text-4xl text-ink sm:text-5xl">
            {c}
            <Plus className="size-6" strokeWidth={3} />
          </span>
        ))}
      </div>
    </div>
  );
}

// ───────── módulos (linhas numeradas que expandem) ─────────
const MODULES = [
  { t: 'Moderação', d: 'Ban com GIF, castigo, mute com tempo, advertências que punem sozinhas ao bater o limite, lock, nuke e limpeza com filtros.', c: ['/ban', '/castigar', '/mute', '/advertence', '/lock', '/clear'] },
  { t: 'Proteção', d: 'Anti-raid, anti-nuke, captcha, barreira para contas novas, lockdown do servidor inteiro, quarentena e AutoMod nativo do Discord.', c: ['/lockdown', '/raid', '/captcha', '/quarentena', '/scan', '/automod'] },
  { t: 'Staff', d: 'Registro por formulário, recrutamento escolhendo os cargos, metas em % com pesos (call, chat, rec/mig) e relatório, ausências com aprovação, hierarquia para upar/rebaixar e ranking em imagem que se atualiza sozinho.', c: ['/register', '/recrutar', '/mov metas', '/mov ausencia', '/mov upar', '/mov ranking'] },
  { t: 'Tickets', d: 'Painel com tipos, formulário com perguntas, canal privado, equipe por tipo, botões com emojis do servidor, transcrição em HTML e nota de 1 a 5 no final.', c: ['/ticket painel', '/ticket assumir', '/ticket fechar'] },
  { t: 'VIP', d: 'Níveis que você cria (Bronze, Prata, Premium…), cada um com permissões próprias: tag, canal, comandos liberados, bônus, desconto na loja, stories, selo e primeira dama. Avisa antes de acabar.', c: ['/setvip', '/vip', '/vips', '/addvip', '/addvipc'] },
  { t: 'Família', d: 'A staff cria a família e escolhe a dona; a dona convida, dá sub-dona e edita. Cada família pode ter cargo e canal de voz próprios.', c: ['/familia painel', '/familia criar', '/familia dona', '/addfamily'] },
  { t: 'Economia', d: 'Carteira, banco, daily com sequência, empregos que evoluem, transferências e loja de cargos fixa num canal, com estoque, itens temporários e desconto VIP.', c: ['/daily', '/trabalhar', '/loja', '/rank', '/transferir'] },
  { t: 'Instagram', d: 'Foto ou vídeo mandado no canal vira post com o nome e a foto de quem postou: curtir, comentar, perfil com seguidores e selo de verificado. Stories somem sozinhos em 24 h.', c: ['/instagram perfil', '/instagram postar', '/instagram story'] },
  { t: 'Social', d: 'Perfil, reputação, sobre mim, tellonym em cartão e postagens de influencer com foto ou vídeo, curtidas e botões das redes.', c: ['/perfil', '/rep', '/tellonym', '/influencer'] },
  { t: 'Primeira dama', d: 'Painel com seletor de membro e limite por cargo — tudo definido no painel.', c: ['/pd'] },
  { t: 'Utilitários', d: 'Anúncios por DM com fila e progresso, parcerias com formulário, enquetes nativas e limpeza.', c: ['/anunciar', '/parceria', '/enquete', '/membersrole'] },
  { t: 'Aparência', d: 'Avatar, banner, nome e bio do bot diferentes no seu servidor. Grátis.', c: ['/setavatar', '/setbanner', '/setbio'] },
];

function Modules() {
  const [open, setOpen] = useState(0);
  return (
    <div className="border-t border-line">
      {MODULES.map((m, i) => {
        const active = open === i;
        return (
          <div key={m.t} onMouseEnter={() => setOpen(i)} onClick={() => setOpen(i)} className="group cursor-default border-b border-line">
            <div className="flex items-center gap-6 py-5 sm:py-6">
              <span className={cx('font-mono text-sm transition-colors', active ? 'text-brand' : 'text-muted')}>{String(i + 1).padStart(2, '0')}</span>
              <motion.h3 animate={{ x: active ? 12 : 0 }} transition={spring} className={cx('display flex-1 text-3xl transition-colors sm:text-5xl', active ? 'text-paper' : 'text-muted/45 group-hover:text-soft')}>
                {m.t}
              </motion.h3>
              <motion.span animate={{ rotate: active ? 45 : 0 }} transition={spring}>
                <ArrowUpRight className={cx('size-7', active ? 'text-brand' : 'text-line-2')} />
              </motion.span>
            </div>
            <AnimatePresence initial={false}>
              {active && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
                  <div className="grid gap-5 pb-7 pl-12 sm:grid-cols-[1.3fr_1fr] sm:pl-14">
                    <p className="text-lg text-soft">{m.d}</p>
                    <div className="flex flex-wrap content-start gap-2">
                      {m.c.map((c, j) => (
                        <motion.code key={c} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * j }} className="rounded-sm border border-line-2 px-2 py-1 font-mono text-sm text-brand">
                          {c}
                        </motion.code>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

// ───────── proteção (bloco creme) ─────────
const SHIELDS = [
  ['Anti-raid', 'Muita gente entrando de uma vez? Tranca o servidor e barra quem chegar.'],
  ['Anti-nuke', 'Admin apagando canais em série perde os cargos na hora — e o dono é avisado.'],
  ['Captcha', 'Novato só fala depois de clicar no emoji certo. Robô não passa.'],
  ['Contas novas', 'Conta criada ontem? Expulsa, castiga ou manda para a quarentena.'],
  ['Filtros', 'Spam, convites, links, CAPS, flood de emoji, mensagens repetidas e palavrões.'],
  ['AutoMod nativo', 'Cria as regras do próprio Discord: a mensagem é bloqueada antes de aparecer.'],
];

function Shields() {
  return (
    <section className="bg-paper text-ink">
      <div className="mx-auto max-w-7xl px-6 py-24">
        <div className="mb-14 flex flex-wrap items-end justify-between gap-6">
          <MaskText inView lines={['Proteção', 'em camadas.']} className="display text-5xl sm:text-7xl" />
          <p className="max-w-sm text-base">Cada camada liga e desliga no painel — e tem comando para agir na hora: <b>/lockdown</b>, <b>/raid</b>, <b>/quarentena</b>, <b>/scan</b>.</p>
        </div>
        <div className="grid gap-px border border-ink bg-ink sm:grid-cols-2 lg:grid-cols-3">
          {SHIELDS.map(([t, d], i) => (
            <motion.div
              key={t}
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.07 }}
              className="group relative overflow-hidden bg-paper p-7 transition-colors duration-300 hover:bg-ink hover:text-paper"
            >
              <span className="font-mono text-xs transition-colors group-hover:text-brand">{String(i + 1).padStart(2, '0')} / 06</span>
              <h3 className="display mt-6 text-2xl transition-colors group-hover:text-brand">{t}</h3>
              <p className="mt-2 text-sm opacity-70">{d}</p>
              <motion.span className="absolute bottom-0 left-0 h-1 bg-ink group-hover:bg-brand" initial={{ width: '0%' }} whileInView={{ width: '100%' }} viewport={{ once: true }} transition={{ duration: 1.2, ease, delay: 0.3 + i * 0.1 }} />
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ───────── plano em formato de ingresso ─────────
function Ticket() {
  const { info } = useApp();
  const plan = info?.plan ?? { name: 'Beta', price: 0, features: [] };
  const free = !plan.price && !info?.noFree;
  const perks = plan.features?.length ? plan.features.slice(0, 5) : ['Todos os comandos', 'Painel completo', 'Proteção completa', 'Aparência por servidor', 'Servidores ilimitados'];
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [7, -7]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-9, 9]), { stiffness: 200, damping: 18 });
  return (
    <motion.div
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width - 0.5);
        y.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onMouseLeave={() => {
        x.set(0);
        y.set(0);
      }}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 1000 }}
      className="mx-auto w-full max-w-md"
    >
      <div className="relative rounded-lg bg-brand p-7 text-ink">
        <div className="flex items-start justify-between">
          <span className="label font-bold">Ingresso nº 0001</span>
          <span className="label font-bold">{plan.name}</span>
        </div>
        <p className="display mt-8 text-6xl sm:text-7xl">{free ? 'R$ 0' : formatPrice(plan.price, plan.period).replace(/\/.*| \(.*/, '')}</p>
        <p className="label mt-2 font-bold">{free ? 'por mês • para sempre' : plan.period === 'once' ? 'pagamento único' : `por ${plan.period === 'year' ? 'ano' : 'mês'}`}</p>
        <div className="relative my-7">
          <div className="h-px w-full border-t-2 border-dashed border-ink/40" />
          <span className="absolute -left-10 -top-4 size-8 rounded-full bg-bg" />
          <span className="absolute -right-10 -top-4 size-8 rounded-full bg-bg" />
        </div>
        <ul className="space-y-1.5 font-mono text-sm">
          {perks.map((p) => (
            <li key={p} className="flex justify-between">
              <span>{p}</span>
              <span>incluso</span>
            </li>
          ))}
        </ul>
        <p className="label mt-6 border-t-2 border-ink pt-3 font-bold">{info?.noFree ? (info.shop ? 'Pix, cartão ou chave de plano' : 'Ativado com chave de plano') : free ? 'Válido até: sem data de expiração' : 'Plano padrão de todo servidor'}</p>
      </div>
    </motion.div>
  );
}

export default function Home() {
  const { info, user } = useApp();
  return (
    <Page>
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-6 pb-20 pt-14 lg:grid-cols-[1.15fr_1fr] lg:pt-20">
        <div>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="label mb-6 text-muted">
            Bot de Discord <span className="text-brand">●</span> {info?.plansCount > 1 || info?.noFree ? 'planos para todo servidor' : `plano ${(info?.plan?.name ?? 'beta').toLowerCase()} grátis, sem prazo`}
          </motion.p>
          <MaskText lines={['Seu servidor,', 'sob controle.']} className="display text-[13vw] sm:text-7xl lg:text-[5.6rem]" lineClassName={(i) => (i === 1 ? 'text-brand' : '')} />
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.6, ease }} className="mt-7 max-w-lg text-lg text-soft">
            Moderação, proteção contra raid e nuke, staff, VIP, economia e muito mais. Tudo ajustado num painel — você nunca precisa decorar comando de configuração.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65, duration: 0.6, ease }} className="mt-9 flex flex-wrap gap-3">
            {info?.invite ? (
              <Button as="a" href={info.invite} size="lg">
                Adicionar ao Discord <ArrowRight className="size-4" strokeWidth={2.6} />
              </Button>
            ) : info?.noFree && info?.shop ? (
              // sem plano grátis e com loja: escolhe o plano, paga e depois adiciona o bot
              <Button as={Link} to="/planos" size="lg">
                Comprar plano <ShoppingCart className="size-4" strokeWidth={2.6} />
              </Button>
            ) : info?.noFree ? (
              // sem plano grátis: primeiro ativa a chave no servidor, depois adiciona o bot
              <Button {...(user ? { as: Link, to: '/servidores' } : { as: 'a', href: loginUrl('/servidores') })} size="lg">
                Ativar chave <KeyRound className="size-4" strokeWidth={2.6} />
              </Button>
            ) : null}
            {user ? (
              <Button as={Link} to="/servidores" size="lg" variant="secondary">
                Abrir painel
              </Button>
            ) : (
              <Button as="a" href={loginUrl()} size="lg" variant="secondary">
                Abrir painel
              </Button>
            )}
          </motion.div>
        </div>
        <LiveConsole />
      </section>

      <Marquee />

      <section className="mx-auto grid max-w-7xl grid-cols-2 gap-px bg-line px-0 sm:grid-cols-4">
        {[
          ['Servidores', info?.guilds ?? 0],
          ['Usuários', info?.users ?? 0],
          ['Comandos usados', info?.commandsRun ?? 0],
          ['Comandos', info?.commands ?? 0],
        ].map(([label, value]) => (
          <div key={label} className="bg-bg px-6 py-10">
            <Counter value={value} className="display block text-5xl" />
            <p className="label mt-3 text-muted">{label}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-7xl px-6 py-24">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <MaskText inView lines={['O que ele faz']} className="display text-4xl sm:text-6xl" />
          <Link to="/comandos" className="label flex items-center gap-1 font-bold text-brand hover:underline">
            Ver {info?.commands ? `os ${info.commands}` : 'todos os'} comandos <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
        <Modules />
      </section>

      <Shields />

      <section className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-28 lg:grid-cols-2">
        <div>
          {info?.noFree ? (
            <>
              <MaskText inView lines={['Escolha', 'seu plano.']} className="display text-5xl sm:text-7xl" lineClassName={(i) => (i === 1 ? 'text-brand' : '')} />
              <p className="mt-6 max-w-md text-lg text-soft">
                {info.shop ? 'Compre pelo site com Pix ou cartão e o plano entra na hora no seu servidor. Também dá para ativar com uma chave de plano.' : 'Os planos são ativados no seu servidor com uma chave de plano.'} Veja o que cada um libera.
              </p>
            </>
          ) : info?.plansCount > 1 ? (
            <>
              <MaskText inView lines={['Comece', 'de graça.']} className="display text-5xl sm:text-7xl" lineClassName={(i) => (i === 1 ? 'text-brand' : '')} />
              <p className="mt-6 max-w-md text-lg text-soft">Todo servidor começa no plano {info.plan?.name}. Quando precisar de mais, é só escolher outro plano.</p>
            </>
          ) : (
            <>
              <MaskText inView lines={['Um plano.', 'Zero reais.']} className="display text-5xl sm:text-7xl" lineClassName={(i) => (i === 1 ? 'text-brand' : '')} />
              <p className="mt-6 max-w-md text-lg text-soft">Durante o Beta não existe Premium. O que outros bots cobram — como trocar o avatar do bot — aqui é de graça, e não expira.</p>
            </>
          )}
          <Button as={Link} to="/planos" variant="secondary" className="mt-8">
            {info?.plansCount > 1 || info?.noFree ? 'Ver os planos' : 'Detalhes do plano'}
          </Button>
        </div>
        <Reveal>
          <Ticket />
        </Reveal>
      </section>
    </Page>
  );
}
