import { Routes, Route, useLocation } from 'react-router';
import { AnimatePresence } from 'motion/react';
import { Suspense, lazy, useEffect } from 'react';
import { Navbar, Footer, Background } from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Commands from './pages/Commands.jsx';
import Plans from './pages/Plans.jsx';
import Servers from './pages/Servers.jsx';
import NotFound from './pages/NotFound.jsx';
import DashboardLayout from './pages/dashboard/DashboardLayout.jsx';

// páginas da dashboard carregadas sob demanda (bundle inicial menor)
const Overview = lazy(() => import('./pages/dashboard/Overview.jsx'));
const Appearance = lazy(() => import('./pages/dashboard/Appearance.jsx'));
const CommandsConfig = lazy(() => import('./pages/dashboard/CommandsConfig.jsx'));
const Moderation = lazy(() => import('./pages/dashboard/Moderation.jsx'));
const Automod = lazy(() => import('./pages/dashboard/Automod.jsx'));
const Logs = lazy(() => import('./pages/dashboard/Logs.jsx'));
const AutoClean = lazy(() => import('./pages/dashboard/AutoClean.jsx'));
const Welcome = lazy(() => import('./pages/dashboard/Welcome.jsx'));
const Messages = lazy(() => import('./pages/dashboard/Messages.jsx'));
const Register = lazy(() => import('./pages/dashboard/Register.jsx'));
const Staff = lazy(() => import('./pages/dashboard/Staff.jsx'));
const Verification = lazy(() => import('./pages/dashboard/Verification.jsx'));
const Economy = lazy(() => import('./pages/dashboard/Economy.jsx'));
const Vip = lazy(() => import('./pages/dashboard/Vip.jsx'));
const FirstLady = lazy(() => import('./pages/dashboard/FirstLady.jsx'));
const Family = lazy(() => import('./pages/dashboard/Family.jsx'));
const Tickets = lazy(() => import('./pages/dashboard/Tickets.jsx'));
const Social = lazy(() => import('./pages/dashboard/Social.jsx'));
const Instagram = lazy(() => import('./pages/dashboard/Instagram.jsx'));
const Partnership = lazy(() => import('./pages/dashboard/Partnership.jsx'));
const Announcements = lazy(() => import('./pages/dashboard/Announcements.jsx'));
const Plan = lazy(() => import('./pages/dashboard/Plan.jsx'));
const AntiRaid = lazy(() => import('./pages/dashboard/AntiRaid.jsx'));
const AntiNuke = lazy(() => import('./pages/dashboard/AntiNuke.jsx'));
const Captcha = lazy(() => import('./pages/dashboard/Captcha.jsx'));
const NativeAutomod = lazy(() => import('./pages/dashboard/NativeAutomod.jsx'));
const Emojis = lazy(() => import('./pages/dashboard/Emojis.jsx'));
const Access = lazy(() => import('./pages/dashboard/Access.jsx'));
const Colors = lazy(() => import('./pages/dashboard/Colors.jsx'));
const DraftConfig = lazy(() => import('./pages/dashboard/Draft.jsx'));
// draft de LoL aberto pelo link do Discord (página pública, sem login)
const Draft = lazy(() => import('./pages/Draft.jsx'));
const fivem = (name) => lazy(() => import('./pages/dashboard/FiveM.jsx').then((m) => ({ default: m[name] })));
const FivemFarm = fivem('FivemFarm');
const FivemChest = fivem('FivemChest');
const FivemPonto = fivem('FivemPonto');
const FivemRecruit = fivem('FivemRecruit');
const FivemActions = fivem('FivemActions');
const FivemCity = fivem('FivemCity');
// Cidade RP (recurso extra liberado pelo dono do bot)
const cidade = (name) => lazy(() => import('./pages/dashboard/Cidade.jsx').then((m) => ({ default: m[name] })));
const CidadeConexao = cidade('CidadeConexao');
const CidadeEntrada = cidade('CidadeEntrada');
const CidadeWhitelist = cidade('CidadeWhitelist');
const CidadeStatus = cidade('CidadeStatus');
const CidadeJogadores = cidade('CidadeJogadores');
const CidadeLogs = cidade('CidadeLogs');
// painel do dono do bot (outro painel, com menu próprio)
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.jsx'));
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview.jsx'));
const AdminGuilds = lazy(() => import('./pages/admin/AdminGuilds.jsx'));
const AdminGuild = lazy(() => import('./pages/admin/AdminGuilds.jsx').then((m) => ({ default: m.AdminGuild })));
const AdminOwners = lazy(() => import('./pages/admin/AdminOwners.jsx'));
const AdminPlans = lazy(() => import('./pages/admin/AdminPlans.jsx'));
const AdminSettings = lazy(() => import('./pages/admin/AdminPlans.jsx').then((m) => ({ default: m.AdminSettings })));
const AdminBlocked = lazy(() => import('./pages/admin/AdminBlocked.jsx'));
const AdminKeys = lazy(() => import('./pages/admin/AdminKeys.jsx'));
const AdminPayments = lazy(() => import('./pages/admin/AdminPayments.jsx'));
const AdminStatus = lazy(() => import('./pages/admin/AdminStatus.jsx'));
const AdminUpdates = lazy(() => import('./pages/admin/AdminUpdates.jsx'));

export default function App() {
  const location = useLocation();
  const inDashboard = location.pathname.startsWith('/dashboard/');
  const inAdmin = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  // anima apenas a troca entre páginas públicas; dentro da dashboard o layout anima o conteúdo
  const pageKey = inDashboard ? '/dashboard' : inAdmin ? '/admin' : location.pathname;

  useEffect(() => {
    if (!inDashboard) window.scrollTo({ top: 0 });
  }, [location.pathname, inDashboard]);

  // draft de LoL: tela cheia, com a barra própria
  if (location.pathname.startsWith('/draft/'))
    return (
      <Suspense fallback={null}>
        <Routes location={location}>
          <Route path="/draft/:id" element={<Draft />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    );

  // o painel do dono tem a barra e o menu dele
  if (inAdmin)
    return (
      <>
        <Background />
        <Suspense fallback={null}>
          <Routes location={location}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminOverview />} />
              <Route path="servidores" element={<AdminGuilds />} />
              <Route path="servidores/:id" element={<AdminGuild />} />
              <Route path="donos" element={<AdminOwners />} />
              <Route path="planos" element={<AdminPlans />} />
              <Route path="chaves" element={<AdminKeys />} />
              <Route path="pagamentos" element={<AdminPayments />} />
              <Route path="status" element={<AdminStatus />} />
              <Route path="atualizacoes" element={<AdminUpdates />} />
              <Route path="config" element={<AdminSettings />} />
              <Route path="bloqueios" element={<AdminBlocked />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </>
    );

  return (
    <div className="flex min-h-screen flex-col">
      <Background />
      <Navbar />
      <div className="flex-1">
        <AnimatePresence mode="wait">
          <Routes location={location} key={pageKey}>
            <Route path="/" element={<Home />} />
            <Route path="/comandos" element={<Commands />} />
            <Route path="/planos" element={<Plans />} />
            <Route path="/servidores" element={<Servers />} />
            <Route path="/dashboard/:guildId" element={<DashboardLayout />}>
              <Route index element={<Overview />} />
              <Route path="aparencia" element={<Appearance />} />
              <Route path="emojis" element={<Emojis />} />
              <Route path="cores" element={<Colors />} />
              <Route path="comandos" element={<CommandsConfig />} />
              <Route path="moderacao" element={<Moderation />} />
              <Route path="protecao" element={<Automod />} />
              <Route path="anti-raid" element={<AntiRaid />} />
              <Route path="anti-nuke" element={<AntiNuke />} />
              <Route path="verificacao" element={<Captcha />} />
              <Route path="automod-nativo" element={<NativeAutomod />} />
              <Route path="logs" element={<Logs />} />
              <Route path="limpeza" element={<AutoClean />} />
              <Route path="boas-vindas" element={<Welcome />} />
              <Route path="mensagens" element={<Messages />} />
              <Route path="registro" element={<Register />} />
              <Route path="staff" element={<Staff />} />
              <Route path="verificacao-foto" element={<Verification />} />
              <Route path="economia" element={<Economy />} />
              <Route path="vip" element={<Vip />} />
              <Route path="familia" element={<Family />} />
              <Route path="tickets" element={<Tickets />} />
              <Route path="primeira-dama" element={<FirstLady />} />
              <Route path="social" element={<Social />} />
              <Route path="instagram" element={<Instagram />} />
              <Route path="parcerias" element={<Partnership />} />
              <Route path="anuncios" element={<Announcements />} />
              <Route path="draft-lol" element={<DraftConfig />} />
              <Route path="fivem" element={<FivemFarm />} />
              <Route path="fivem-bau" element={<FivemChest />} />
              <Route path="fivem-ponto" element={<FivemPonto />} />
              <Route path="fivem-alistamento" element={<FivemRecruit />} />
              <Route path="fivem-acoes" element={<FivemActions />} />
              <Route path="fivem-cidade" element={<FivemCity />} />
              <Route path="cidade" element={<CidadeConexao />} />
              <Route path="cidade-entrada" element={<CidadeEntrada />} />
              <Route path="cidade-whitelist" element={<CidadeWhitelist />} />
              <Route path="cidade-status" element={<CidadeStatus />} />
              <Route path="cidade-jogadores" element={<CidadeJogadores />} />
              <Route path="cidade-logs" element={<CidadeLogs />} />
              <Route path="plano" element={<Plan />} />
              <Route path="acesso" element={<Access />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AnimatePresence>
      </div>
      {!inDashboard && <Footer />}
    </div>
  );
}
