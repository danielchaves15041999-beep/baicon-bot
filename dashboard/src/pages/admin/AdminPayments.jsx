// Pagamentos dos planos: SyncPay e Mercado Pago (liberam sozinhos), Pix direto (o dono confirma) e a lista de pedidos.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { Wallet, PlugZap, Trash2, QrCode, Search, Copy, RefreshCw, Check, X, ExternalLink, BadgePercent, Globe, Webhook, AlertTriangle, Plus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/context.jsx';
import { Badge, Button, Field, Input, NumberInput, PageHeader, Section, Select, Tabs, Toggle, cx, ease } from '../../components/ui.jsx';
import { SaveBar } from '../dashboard/GuildContext.jsx';
import { useAdminData, Loading, LoadError, ConfirmButton, num, ago } from './AdminLayout.jsx';

export const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const daysText = (d) => (d == null ? 'sem prazo' : `${d} dia${d === 1 ? '' : 's'}`);
const STATUS = {
  review: { label: 'Para conferir', tone: 'warn' },
  pending: { label: 'Aguardando', tone: 'muted' },
  paid: { label: 'Pago', tone: 'ok' },
  expired: { label: 'Expirou', tone: 'muted' },
  canceled: { label: 'Cancelado', tone: 'muted' },
  refused: { label: 'Recusado', tone: 'bad' },
  error: { label: 'Problema', tone: 'bad' },
};
const KEY_TYPES = [
  { value: 'aleatoria', label: 'Chave aleatória' },
  { value: 'email', label: 'E-mail' },
  { value: 'phone', label: 'Telefone' },
  { value: 'cpf', label: 'CPF' },
  { value: 'cnpj', label: 'CNPJ' },
];
const KEY_HINT = { aleatoria: '123e4567-e89b-12d3-a456-426614174000', email: 'voce@email.com', phone: '(11) 91234-5678', cpf: '000.000.000-00', cnpj: '00.000.000/0000-00' };
const EDITABLE = ['spPix', 'spBuyerData', 'mpPix', 'mpCard', 'pixKeyType', 'pixKey', 'pixName', 'pixCity', 'expireMin', 'notify', 'dmBuyer'];
const pick = (s) => Object.fromEntries(EDITABLE.map((k) => [k, s[k]]));

function Stat({ label, value, tone }) {
  return (
    <div className="bg-surface p-5">
      <p className="label text-muted">{label}</p>
      <p className={cx('display mt-2 text-3xl', tone)}>{value}</p>
    </div>
  );
}

function copy(text, toast, msg = 'Copiado.') {
  navigator.clipboard?.writeText(text).then(
    () => toast.ok(msg),
    () => toast.error('O navegador não deixou copiar.'),
  );
}

/** Um passo numerado da configuração do webhook. */
function Step({ n, children }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-5 shrink-0 place-items-center rounded-[3px] bg-surface-3 font-mono text-[11px] font-bold text-soft">{n}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

const HOOK_LABEL = { 'transaction.updated': 'transação atualizada', 'transaction.created': 'transação criada', 'cashin.updated': 'cash-in atualizado', 'cashin.old': 'aviso da cobrança', cashin: 'aviso da cobrança' };

function SyncPay({ st, draft, set, onData, selling }) {
  const toast = useToast();
  const [cid, setCid] = useState('');
  const [secret, setSecret] = useState('');
  const [hook, setHook] = useState('');
  const [busy, setBusy] = useState(null);
  const [balance, setBalance] = useState(null);
  const [ip, setIp] = useState(null);
  const [test, setTest] = useState(null);
  const [live, setLive] = useState(null); // último aviso e Pix de teste, atualizados sem mexer no rascunho
  const info = live ?? st;
  const last = info.spLastHook;
  const testPaid = test && info.spTest?.paidAt && info.spTest.paidAt >= test.at;
  const testSeen = test && info.spTest?.untrustedAt && info.spTest.untrustedAt >= test.at;

  // enquanto espera o Pix de teste, olha o último aviso a cada 5 s
  useEffect(() => {
    if (!test || testPaid) return undefined;
    const t = setInterval(() => api('/admin/payments').then((d) => setLive(d.settings)).catch(() => null), 5000);
    return () => clearInterval(t);
  }, [test, testPaid]);
  useEffect(() => setLive(null), [st]);

  const run = async (what, fn) => {
    setBusy(what);
    try {
      await fn();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };
  const put = async (body) => onData(await api('/admin/payments/settings', { method: 'PUT', body }));
  const saveKeys = () =>
    run('keys', async () => {
      await put({ spClientId: cid.trim(), spClientSecret: secret.trim() });
      setCid('');
      setSecret('');
      setBalance(null);
      toast.ok('Chaves salvas. Clique em “Testar conexão” para conferir.');
    });
  const saveHook = () =>
    run('hook', async () => {
      await put({ spHookSecret: hook.trim() });
      setHook('');
      toast.ok('Token do webhook salvo. Agora os avisos da SyncPay liberam o plano na hora.');
    });
  const testConn = () =>
    run('test', async () => {
      const r = await api('/admin/payments/syncpay/test', { method: 'POST' });
      setBalance(r.balance);
      toast.ok('Conectado na SyncPay.');
    });
  const removeKeys = () =>
    run('remove', async () => {
      await put({ clearSyncPay: true });
      setBalance(null);
      toast.ok('Chaves removidas. A SyncPay parou de aparecer na compra.');
    });
  const getIp = () => run('ip', async () => setIp((await api('/admin/payments/server-ip', { method: 'POST' })).ip));
  const testCharge = () =>
    run('charge', async () => {
      const r = await api('/admin/payments/syncpay/test-charge', { method: 'POST' });
      setTest({ ...r, at: Date.now() - 2000 });
    });
  const enableAll = () =>
    run('enable', async () => {
      const r = await api('/admin/payments/enable-method', { method: 'POST', body: { method: 'syncpay' } });
      onData(r);
      toast.ok(r.changed ? `SyncPay ligada em ${r.changed} plano${r.changed === 1 ? '' : 's'}.` : 'Todos os planos à venda já aceitam SyncPay.');
    });
  const missing = selling.filter((p) => !p.sale?.methods?.includes('syncpay'));

  return (
    <Section
      title="SyncPay"
      description="Pix pela SyncPay. Quando o Pix cai, a SyncPay avisa o bot e o plano é liberado sozinho na hora. O dinheiro cai na sua conta da SyncPay."
      action={st.spReady ? <Badge tone={st.spHookSet ? 'ok' : 'warn'}>{st.spHookSet ? 'pronto' : 'falta o webhook'}</Badge> : <Badge tone="muted">desligado</Badge>}
    >
      {/* 1. chaves */}
      {st.spReady && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-4 py-3">
          <div className="min-w-0 text-sm">
            <p className="font-bold">
              Client ID <span className="font-mono">{st.spClientId}</span>
            </p>
            {balance !== null && (
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ok">
                <Check className="size-3.5" /> Conectado · saldo {brl(balance)}
              </p>
            )}
            {st.spFromEnv && <p className="mt-0.5 text-xs text-muted">Vem do arquivo .env (SYNCPAY_CLIENT_ID) e vale mais que o salvo aqui.</p>}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon={PlugZap} loading={busy === 'test'} onClick={testConn}>
              Testar conexão
            </Button>
            {!st.spFromEnv && (
              <ConfirmButton icon={Trash2} confirm="Confirmar: remover" onConfirm={removeKeys}>
                Remover
              </ConfirmButton>
            )}
          </div>
        </div>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (cid.trim() && secret.trim()) saveKeys();
        }}
      >
        <p className="text-xs text-muted">
          {st.spReady ? 'Trocar as chaves: ' : ''}Na SyncPay: <b className="text-soft">Developer → API → Chaves API → Cadastrar API</b>. Marque as permissões <b className="text-soft">Consulta</b> e <b className="text-soft">Venda</b>. O Client Secret aparece uma vez só.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input value={cid} onChange={(e) => setCid(e.target.value)} placeholder="Client ID" autoComplete="off" spellCheck={false} className="font-mono" aria-label="Client ID da SyncPay" />
          <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Client Secret" autoComplete="off" spellCheck={false} className="font-mono" aria-label="Client Secret da SyncPay" />
        </div>
        <Button type="submit" size="sm" loading={busy === 'keys'} disabled={!cid.trim() || !secret.trim()}>
          Salvar chaves
        </Button>
      </form>

      {/* 2. IP autorizado */}
      <div className="rounded-md border border-line-2 px-4 py-3 text-xs text-muted">
        <p>
          <b className="text-soft">A SyncPay só aceita pedidos de IPs autorizados.</b> Cadastre o IP deste servidor em <b className="text-soft">Developer → API → IPs Autorizados</b>, senão o Pix não é gerado.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {ip ? (
            <button type="button" onClick={() => copy(ip, toast, 'IP copiado.')} className="flex items-center gap-1.5 font-mono text-sm text-paper hover:text-brand">
              <Copy className="size-3.5" /> {ip}
            </button>
          ) : (
            <Button size="sm" variant="secondary" icon={Globe} loading={busy === 'ip'} onClick={getIp}>
              Ver IP do servidor
            </Button>
          )}
        </div>
      </div>

      {/* 3. webhook */}
      <div className="space-y-3 rounded-md border border-line-2 px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-bold">
          <Webhook className="size-4 text-brand" /> Aviso de pagamento (webhook)
          {st.spHookSet ? <Badge tone="ok">token salvo</Badge> : <Badge tone="warn">falta o token</Badge>}
        </p>
        <ol className="space-y-2 text-xs text-muted">
          <Step n={1}>
            Na SyncPay, abra <b className="text-soft">Webhooks</b> e clique em <b className="text-soft">Criar webhook</b>. Título: o que quiser (ex.: Baicon).
          </Step>
          <Step n={2}>
            Endpoint:
            {st.spHookUrl ? (
              <button type="button" onClick={() => copy(st.spHookUrl, toast, 'Endereço copiado.')} className="mt-1 flex max-w-full items-center gap-1.5 font-mono text-soft hover:text-brand">
                <Copy className="size-3.5 shrink-0" /> <span className="truncate">{st.spHookUrl}</span>
              </button>
            ) : (
              <span className="text-warn"> o site precisa estar em https (DASHBOARD_URL).</span>
            )}
          </Step>
          <Step n={3}>
            Eventos: escolha <b className="text-soft">Transação</b> (transaction). Ligue <b className="text-soft">Disparar para todos os produtos</b> e salve.
          </Step>
          <Step n={4}>Copie o token que a SyncPay mostra (aparece uma vez só) e cole aqui:</Step>
        </ol>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (hook.trim()) saveHook();
          }}
        >
          <Input type="password" value={hook} onChange={(e) => setHook(e.target.value)} placeholder={st.spHookSet ? 'Trocar o token do webhook' : 'Token do webhook'} autoComplete="off" spellCheck={false} className="font-mono" aria-label="Token do webhook da SyncPay" />
          <Button type="submit" loading={busy === 'hook'} disabled={!hook.trim()}>
            Salvar
          </Button>
          {st.spHookSet && !st.spHookFromEnv && (
            <ConfirmButton icon={Trash2} confirm="Confirmar" onConfirm={() => run('hookdel', () => put({ clearHookSecret: true }))}>
              Apagar
            </ConfirmButton>
          )}
        </form>
        <p className={cx('text-xs', !last ? 'text-muted' : last.ok === false ? 'text-bad' : 'text-ok')}>
          {!last
            ? 'Nenhum aviso recebido ainda.'
            : last.ok === false
              ? `Último aviso ${ago(last.at)}: recusado — ${last.why}.`
              : `Último aviso ${ago(last.at)}: ${HOOK_LABEL[last.event] ?? last.event}${last.status ? ` (${last.status})` : ''} · ${last.trusted ? 'assinatura conferida' : last.why ?? 'conferido na SyncPay'}${last.test ? ' · Pix de teste' : last.matched ? '' : ' · nenhum pedido com esse Pix'}.`}
        </p>
        {!st.spHookSet && <p className="text-xs text-muted">Sem o token ainda funciona: cada Pix manda um aviso e o bot confere na SyncPay. Com o token é mais rápido e mais seguro.</p>}
      </div>

      {/* 4. opções */}
      <Field inline label="Pix pela SyncPay" hint="QR Code e copia e cola na tela. Libera sozinho quando cai.">
        <Toggle checked={draft.spPix} onChange={(v) => set('spPix', v)} label="Pix pela SyncPay" />
      </Field>
      <Field inline label="Pedir dados de quem compra" hint="Nome, CPF ou CNPJ, e-mail e telefone vão junto para a SyncPay (não ficam guardados no bot). Ligue só se a SyncPay pedir.">
        <Toggle checked={draft.spBuyerData} onChange={(v) => set('spBuyerData', v)} label="Pedir dados de quem compra" />
      </Field>
      {st.spReady && missing.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-warn/50 bg-warn/10 px-3 py-2 text-xs text-warn">
          <AlertTriangle className="size-3.5 shrink-0" />
          <span className="flex-1">
            {missing.length === selling.length ? 'Nenhum plano à venda aceita SyncPay ainda' : `${missing.map((p) => p.name).join(', ')} não ${missing.length === 1 ? 'aceita' : 'aceitam'} SyncPay`}.
          </span>
          <Button size="sm" variant="secondary" icon={Plus} loading={busy === 'enable'} onClick={enableAll}>
            Ligar em todos
          </Button>
        </p>
      )}

      {/* 5. teste de ponta a ponta */}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" icon={QrCode} loading={busy === 'charge'} disabled={!st.spReady} onClick={testCharge}>
          Pix de teste (R$ 1,00)
        </Button>
        <p className="text-xs text-muted">Pague para ver o aviso chegando. O R$ 1,00 cai na sua própria conta da SyncPay.</p>
      </div>
      <AnimatePresence>
        {test && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }} className="flex flex-wrap items-start gap-4 rounded-md border border-line bg-bg/60 p-4">
            <img src={test.image} alt="QR Code do Pix de teste" className="size-36 rounded-md bg-white p-1.5" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className={cx('flex items-center gap-1.5 text-sm font-bold', testPaid ? 'text-ok' : testSeen ? 'text-warn' : 'text-soft')}>
                {testPaid ? <Check className="size-4" /> : testSeen ? <AlertTriangle className="size-4" /> : <RefreshCw className="size-4 animate-spin [animation-duration:2.5s]" />}
                {testPaid
                  ? 'Aviso recebido e assinatura conferida. Está tudo funcionando!'
                  : testSeen
                    ? info.spHookSet
                      ? 'Um aviso chegou, mas sem assinatura válida. Confira se o token do webhook é o certo e se o evento é Transação.'
                      : 'Um aviso chegou! Agora salve o token do webhook (passo 4) para o bot conferir a assinatura.'
                    : 'Esperando o pagamento…'}
              </p>
              <p className="break-all font-mono text-[11px] text-muted">{test.code}</p>
              <Button size="sm" variant="secondary" icon={Copy} onClick={() => copy(test.code, toast, 'Pix copia e cola copiado.')}>
                Copiar
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Section>
  );
}

function MercadoPago({ st, draft, set, onData }) {
  const toast = useToast();
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(null);
  const [account, setAccount] = useState(null);
  const run = async (what, fn) => {
    setBusy(what);
    try {
      await fn();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };
  const saveToken = () =>
    run('save', async () => {
      onData(await api('/admin/payments/settings', { method: 'PUT', body: { mpToken: token } }));
      setToken('');
      setAccount(null);
      toast.ok('Token salvo. Clique em “Testar conexão” para conferir.');
    });
  const test = () =>
    run('test', async () => {
      const r = await api('/admin/payments/test', { method: 'POST' });
      setAccount(r);
      toast.ok(`Conectado na conta ${r.nickname ?? r.id}.`);
    });
  const remove = () =>
    run('remove', async () => {
      onData(await api('/admin/payments/settings', { method: 'PUT', body: { clearToken: true } }));
      setAccount(null);
      toast.ok('Token removido. O Mercado Pago parou de aparecer na compra.');
    });

  return (
    <Section
      title="Mercado Pago"
      description="Libera o plano sozinho na hora em que o pagamento é aprovado. O dinheiro cai na sua conta do Mercado Pago."
      action={st.mpReady ? <Badge tone={st.mpTest ? 'warn' : 'ok'}>{st.mpTest ? 'modo teste' : 'pronto'}</Badge> : <Badge tone="muted">desligado</Badge>}
    >
      {st.mpReady && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-bg/60 px-4 py-3">
          <div className="min-w-0 text-sm">
            <p className="font-bold">
              Token <span className="font-mono">••••{st.mpTokenEnd}</span> {st.mpTest ? '(teste: nenhum dinheiro de verdade)' : '(produção)'}
            </p>
            {account && (
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ok">
                <Check className="size-3.5" /> Conta {account.nickname ?? account.id} {account.site ? `· ${account.site}` : ''}
              </p>
            )}
            {st.mpFromEnv && <p className="mt-0.5 text-xs text-muted">Vem do arquivo .env (MP_ACCESS_TOKEN) e vale mais que o salvo aqui.</p>}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon={PlugZap} loading={busy === 'test'} onClick={test}>
              Testar conexão
            </Button>
            {!st.mpFromEnv && (
              <ConfirmButton icon={Trash2} confirm="Confirmar: remover" onConfirm={remove}>
                Remover
              </ConfirmButton>
            )}
          </div>
        </div>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) saveToken();
        }}
      >
        <Field label={st.mpReady ? 'Trocar o Access Token' : 'Access Token'} hint="No Mercado Pago: Seu negócio → Configurações → Credenciais (ou developers.mercadopago.com → Suas integrações). Use o de produção (APP_USR-…) para vender de verdade, ou o de teste (TEST-…) para testar.">
          <div className="flex gap-2">
            <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="APP_USR-…" autoComplete="off" spellCheck={false} className="font-mono" />
            <Button type="submit" loading={busy === 'save'} disabled={!token.trim()}>
              Salvar
            </Button>
          </div>
        </Field>
      </form>
      <Field inline label="Pix" hint="QR Code e copia e cola na tela. Libera em segundos.">
        <Toggle checked={draft.mpPix} onChange={(v) => set('mpPix', v)} label="Pix pelo Mercado Pago" />
      </Field>
      <Field inline label="Cartão de crédito e débito" hint="Abre a página de pagamento do Mercado Pago (parcelamento lá). Boleto fica de fora porque demora dias.">
        <Toggle checked={draft.mpCard} onChange={(v) => set('mpCard', v)} label="Cartão pelo Mercado Pago" />
      </Field>
      <div className="rounded-md border border-line-2 px-4 py-3 text-xs text-muted">
        <p>
          <b className="text-soft">Não precisa configurar aviso (webhook) no Mercado Pago.</b> O bot manda o endereço em cada pagamento e ainda confere sozinho a cada 30 segundos.
        </p>
        {st.webhookUrl && (
          <button type="button" onClick={() => copy(st.webhookUrl, toast, 'Endereço copiado.')} className="mt-2 flex max-w-full items-center gap-1.5 font-mono text-soft hover:text-brand">
            <Copy className="size-3.5 shrink-0" /> <span className="truncate">{st.webhookUrl}</span>
          </button>
        )}
      </div>
    </Section>
  );
}

function PixDireto({ st, draft, set, dirty }) {
  const toast = useToast();
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      setPreview(await api('/admin/payments/pix-preview', { method: 'POST' }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Pix direto na sua chave" description="Sem taxa. O Pix já sai com o valor certo e o número do pedido. Como o banco não avisa o bot, a pessoa clica em “Já paguei” e você libera com um clique." action={st.pixReady ? <Badge tone="ok">pronto</Badge> : <Badge tone="muted">desligado</Badge>}>
      <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <Field label="Tipo de chave">
          <Select value={draft.pixKeyType} onChange={(v) => set('pixKeyType', v)} options={KEY_TYPES} />
        </Field>
        <Field label="Chave Pix">
          <Input value={draft.pixKey} onChange={(e) => set('pixKey', e.target.value)} placeholder={KEY_HINT[draft.pixKeyType]} spellCheck={false} autoComplete="off" />
        </Field>
        <Field label="Nome de quem recebe" hint="Como aparece no app do banco (até 25 letras, sem acento).">
          <Input value={draft.pixName} maxLength={40} onChange={(e) => set('pixName', e.target.value)} placeholder="Seu nome" />
        </Field>
        <Field label="Cidade" hint="Até 15 letras.">
          <Input value={draft.pixCity} maxLength={40} onChange={(e) => set('pixCity', e.target.value)} placeholder="Sao Paulo" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" icon={QrCode} loading={busy} disabled={dirty || !st.pixReady} onClick={make}>
          Pix de teste (R$ 1,00)
        </Button>
        <p className="text-xs text-muted">{dirty ? 'Salve antes de gerar o teste.' : 'Abra no app do banco e confira o nome. Não precisa pagar.'}</p>
      </div>
      <AnimatePresence>
        {preview && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }} className="flex flex-wrap items-start gap-4 rounded-md border border-line bg-bg/60 p-4">
            <img src={preview.image} alt="QR Code do Pix de teste" className="size-36 rounded-md bg-white p-1.5" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="break-all font-mono text-[11px] text-soft">{preview.code}</p>
              <Button size="sm" variant="secondary" icon={Copy} onClick={() => copy(preview.code, toast, 'Pix copia e cola copiado.')}>
                Copiar
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Section>
  );
}

function OrderRow({ o, onAction, busy }) {
  const s = STATUS[o.status] ?? STATUS.pending;
  const auto = o.method !== 'pix'; // SyncPay e Mercado Pago conferem sozinhos
  const spLeft = o.method === 'sp_pix' ? 5 - (o.spChecks ?? 0) : null;
  return (
    <div className={cx('grid gap-3 border-b border-line px-5 py-4 last:border-0 md:grid-cols-[1fr_auto] md:items-center', o.status === 'review' && 'bg-warn/5')}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <Badge tone={s.tone}>{s.label}</Badge>
          {o.refund && <Badge tone="bad">{{ refunded: 'devolvido', refunding: 'devolvendo', chargeback: 'contestado', med: 'MED' }[o.refund] ?? o.refund}</Badge>}
          <span className="truncate font-bold">{o.guildName || o.guildId}</span>
          <span className="font-mono text-sm">{brl(o.price)}</span>
        </p>
        <p className="mt-1 text-xs text-muted">
          Plano <b className="text-soft">{o.planName}</b> · {daysText(o.days)} · {o.methodLabel} · {o.userName || o.userId} · {o.status === 'paid' ? `pago ${ago(o.paidAt)}${o.paidBy && !['mercadopago', 'syncpay'].includes(o.paidBy) ? ' (você liberou)' : ''}` : o.status === 'review' ? `avisou que pagou ${ago(o.sentAt)}` : `pedido ${ago(o.createdAt)}`}
          {o.replace && ' · troca de plano'}
          {spLeft !== null && o.status !== 'paid' && ` · ${spLeft} consulta${spLeft === 1 ? '' : 's'} na SyncPay`}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-muted">{o.id}</p>
        {o.error && <p className="mt-1 text-xs text-bad">{o.error}</p>}
      </div>
      <div className="flex flex-wrap gap-2 md:justify-end">
        {o.status === 'review' && (
          <>
            <Button size="sm" icon={Check} loading={busy === `confirm:${o.id}`} onClick={() => onAction('confirm', o)}>
              Caiu: liberar
            </Button>
            <ConfirmButton icon={X} confirm="Confirmar: não caiu" onConfirm={() => onAction('refuse', o)}>
              Não caiu
            </ConfirmButton>
          </>
        )}
        {['pending', 'expired'].includes(o.status) && auto && (o.status === 'pending' || o.method === 'sp_pix') && (
          <Button size="sm" variant="secondary" icon={RefreshCw} loading={busy === `check:${o.id}`} disabled={spLeft === 0} onClick={() => onAction('check', o)}>
            Conferir agora
          </Button>
        )}
        {['pending', 'expired', 'canceled', 'refused'].includes(o.status) && (
          <ConfirmButton icon={Check} variant="secondary" confirm="Confirmar: liberar o plano" onConfirm={() => onAction('confirm', o)}>
            {o.status === 'pending' ? 'Liberar' : 'Liberar mesmo assim'}
          </ConfirmButton>
        )}
        {o.status === 'pending' && (
          <ConfirmButton icon={X} confirm="Confirmar: cancelar" onConfirm={() => onAction('cancel', o)}>
            Cancelar
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}

function Orders({ orders, onData }) {
  const toast = useToast();
  const review = orders.filter((o) => o.status === 'review').length;
  const [tab, setTab] = useState(review ? 'review' : 'all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return orders
      .filter((o) => (tab === 'all' ? true : tab === 'other' ? ['expired', 'canceled', 'refused', 'error'].includes(o.status) : o.status === tab))
      .filter((o) => !t || [o.guildName, o.guildId, o.userName, o.userId, o.id, o.planName].some((x) => String(x ?? '').toLowerCase().includes(t)));
  }, [orders, tab, q]);
  const action = async (what, o) => {
    setBusy(`${what}:${o.id}`);
    try {
      const res = await api(`/admin/payments/${o.id}/${what}`, { method: 'POST' });
      onData(res);
      const after = res.orders.find((x) => x.id === o.id);
      toast.ok({ confirm: `Plano ${o.planName} liberado em ${o.guildName}.`, refuse: 'Recusado. A pessoa foi avisada no privado.', cancel: 'Pedido cancelado.', check: after?.status === 'paid' ? 'Pago! Plano liberado.' : 'Ainda não foi pago.' }[what]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };
  const count = (st) => orders.filter((o) => o.status === st).length;
  return (
    <Section title="Pedidos" description="Todo pedido feito pelo site. Os da SyncPay e do Mercado Pago mudam para Pago sozinhos. A SyncPay deixa consultar cada Pix só 5 vezes, então “Conferir agora” é de reserva.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          id="orders"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'all', label: `Todos ${orders.length}` },
            { value: 'review', label: `Para conferir ${count('review')}` },
            { value: 'pending', label: `Aguardando ${count('pending')}` },
            { value: 'paid', label: `Pagos ${count('paid')}` },
            { value: 'other', label: 'Outros' },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Servidor, pessoa, pedido…" className="pl-9" />
        </div>
      </div>
      <div className="-mx-5 -mb-5 border-t border-line sm:-mx-6 sm:-mb-6">
        {list.map((o) => (
          <OrderRow key={o.id} o={o} busy={busy} onAction={action} />
        ))}
        {!list.length && <p className="px-6 py-10 text-center text-sm text-muted">{orders.length ? 'Nada aqui.' : 'Nenhum pedido ainda. Ligue a venda em Planos → Venda pelo site.'}</p>}
      </div>
    </Section>
  );
}

export default function AdminPayments() {
  const toast = useToast();
  const { data, setData, error, reload } = useAdminData('/payments');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showMp, setShowMp] = useState(false);
  // só volta o rascunho quando as configurações salvas mudam (a lista de pedidos atualiza sozinha sem apagar o que está sendo digitado)
  const saved = data?.settings;
  useEffect(() => {
    if (saved) setDraft(pick(saved));
  }, [saved]);
  // pedidos do Mercado Pago mudam sozinhos: atualiza a lista a cada 20 s
  useEffect(() => {
    const t = setInterval(() => api('/admin/payments').then((d) => setData((cur) => (cur ? { ...cur, orders: d.orders, stats: d.stats } : d))).catch(() => null), 20_000);
    return () => clearInterval(t);
  }, [setData]);
  if (error) return <LoadError error={error} onRetry={reload} />;
  if (!data || !draft) return <Loading />;
  const st = data.settings;
  const dirty = JSON.stringify(draft) !== JSON.stringify(pick(st));
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const save = async () => {
    setSaving(true);
    try {
      setData(await api('/admin/payments/settings', { method: 'PUT', body: draft }));
      toast.ok('Pagamentos salvos.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const selling = data.plans.filter((p) => p.active && p.sale?.on);

  return (
    <div className="space-y-5">
      <PageHeader icon={Wallet} index="Painel do dono do bot" title="Pagamentos" description="Venda os planos pelo site. O dinheiro vai direto para a sua conta: o bot só confere o pagamento e ativa o plano no servidor.">
        <Button as={Link} to="/admin/planos" variant="secondary" icon={BadgePercent}>
          Planos à venda ({selling.length})
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
        <Stat label="Recebido em 30 dias" value={brl(data.stats.last30)} tone="text-brand" />
        <Stat label="Recebido no total" value={brl(data.stats.total)} />
        <Stat label="Pagamentos" value={num(data.stats.paid)} />
        <Stat label="Para conferir" value={num(data.stats.review)} tone={data.stats.review ? 'text-warn' : undefined} />
      </div>

      {!selling.length && (
        <p className="rounded-md border border-line-2 px-4 py-3 text-sm text-soft">
          Nenhum plano está à venda. Abra{' '}
          <Link to="/admin/planos" className="font-bold text-brand hover:underline">
            Planos
          </Link>
          , escolha o plano e ligue <b>Venda pelo site</b> (com os dias e o preço).
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <SyncPay st={st} draft={draft} set={set} onData={setData} selling={selling} />
        <div className="space-y-5">
          <PixDireto st={st} draft={draft} set={set} dirty={dirty} />
          <Section title="Regras e avisos">
            <Field label="Tempo para pagar (minutos)" hint="Depois disso o pedido expira na tela (se pagarem um pouco depois, a SyncPay ainda avisa e o plano é liberado). No Mercado Pago o mínimo é 30 (Pix) e 60 (cartão).">
              <NumberInput value={draft.expireMin} min={10} max={1440} onChange={(v) => set('expireMin', Math.max(10, Math.min(1440, Math.floor(v))))} />
            </Field>
            <Field inline label="Me avisar de cada pagamento" hint="No seu privado do Discord. Pix direto sempre avisa (com o botão de liberar).">
              <Toggle checked={draft.notify} onChange={(v) => set('notify', v)} label="Me avisar de cada pagamento" />
            </Field>
            <Field inline label="Avisar quem comprou" hint="Manda no privado: plano ativo, até quando e o botão para adicionar o bot.">
              <Toggle checked={draft.dmBuyer} onChange={(v) => set('dmBuyer', v)} label="Avisar quem comprou" />
            </Field>
          </Section>
        </div>
      </div>

      {st.mpReady || showMp ? (
        <MercadoPago st={st} draft={draft} set={set} onData={setData} />
      ) : (
        <button type="button" onClick={() => setShowMp(true)} className="label flex items-center gap-1.5 font-bold text-muted hover:text-brand">
          <Plus className="size-3.5" /> Usar o Mercado Pago também (Pix e cartão)
        </button>
      )}

      <Orders orders={data.orders} onData={setData} />

      <p className="flex items-center gap-1.5 text-xs text-muted">
        <ExternalLink className="size-3.5" /> Reembolso e estorno são feitos na SyncPay, no Mercado Pago ou no seu banco. Se a SyncPay avisar uma devolução, você recebe uma mensagem. O plano não é tirado sozinho: tire em Servidores, se precisar.
      </p>

      <SaveBar dirty={dirty} onSave={save} onReset={() => setDraft(pick(st))} saving={saving} />
    </div>
  );
}
