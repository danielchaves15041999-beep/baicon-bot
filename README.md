# Baicon — bot de Discord + painel web

Bot de Discord tudo em um, com um painel no navegador onde **tudo** é configurado clicando: moderação, proteção (anti-raid, anti-nuke, captcha, quarentena), tickets com call de voz, staff, VIP, família, primeira-dama, economia, social, boas-vindas com imagem, FiveM e muito mais. Mais de 100 comandos, em português (Brasil e Portugal), espanhol e inglês.

- **Site e painel no ar:** https://baicon.pages.dev
- **Bot:** Node.js 22, discord.js 14 (Components V2), API em Express 5 e banco SQLite nativo do Node.
- **Painel:** React 19, Vite, Tailwind 4 e Motion, publicado no Cloudflare Pages.
- **Planos:** o dono do bot cria os planos no painel `/admin` e libera por chave de ativação ou pagamento pelo site.

> Este repositório não tem o token do bot, o banco de dados nem os logs. Para rodar, copie `.env.example` para `.env` e preencha (veja **Configuração** abaixo).

### Onde ver cada coisa

| Pasta | O que tem |
|---|---|
| `bot/src/commands/` | Comandos de barra e menus de contexto, um arquivo por categoria |
| `bot/src/modules/` | Os sistemas: tickets, boas-vindas, proteção, FiveM, Cidade RP, limpeza automática… |
| `bot/src/api/` | API do painel (login pelo Discord, configuração, pagamentos) |
| `bot/src/db/` | Banco SQLite e a configuração padrão de cada servidor |
| `bot/resource/baicon/` | Recurso FiveM que liga o servidor da cidade ao bot |
| `dashboard/src/pages/` | Site público e painel de cada servidor |
| `i18n/` e `tools/i18n/` | Traduções (inglês, espanhol e português de Portugal) |
| `cloudflare/` | Publicação do painel no Cloudflare |
| `bot/updates.json` | Histórico de novidades (vai para o canal de atualizações) |

## O que tem de novo do Discord

| Novidade | Onde é usada |
|---|---|
| **Components V2** (containers, seções, galerias, separadores) | Todas as respostas do bot |
| **Modais com Label, Text Display, File Upload, Radio, Checkbox e selects** | `/register`, `/influencer postar`, `/instagram postar`, `/vip`, `/tellonym`, `/anunciar`, `/parceria`, menus de contexto |
| **Perfil do bot por servidor** (avatar, banner, bio, nome) | `/setavatar`, `/setbanner`, `/setusername`, `/setbio` e página Aparência |
| **Status de canal de voz** | Canais VIP (automático e editável) |
| **Cores de cargo em gradiente** e ícones de cargo | Tag VIP |
| **Enquetes nativas** | `/enquete` |
| **Até 15 menus de contexto por tipo** | Ver perfil, Ver avatar, Registrar, Advertir, Denunciar mensagem |

## Proteção

Tudo configurável no painel, grupo **Proteção**:

| Camada | O que faz | Comandos |
|---|---|---|
| Filtros de chat | spam, mensagens repetidas, convites, links, menções em massa, CAPS, flood de emoji/linhas, palavrões | — |
| Anti-raid | detecta entradas em massa e tranca o servidor / expulsa / castiga / quarentena | `/raid`, `/lockdown`, `/limparraid` |
| Contas novas | barra contas criadas há menos de X dias | `/scan` |
| Anti-nuke | pune quem apaga canais/cargos, bane/expulsa em série, cria webhooks, adiciona bots ou dá permissões perigosas (com whitelist) | — |
| Captcha | cargo "não verificado" até clicar no emoji certo | `/captcha painel` |
| AutoMod nativo | cria regras do AutoMod do próprio Discord (bloqueia antes de aparecer) | `/automod sincronizar` |
| Quarentena | tira os cargos (guarda para devolver) e isola o membro | `/quarentena`, `/removequarentena`, botão direito → Quarentena |
| Painel rápido | liga/desliga tudo de uma vez | `/protecao`, `/slowmode` |

## Cores

Painel → **Geral → Cores** (a barra lateral das mensagens do bot, por servidor).

- **Cor principal:** usada na maioria dos painéis e cards. O padrão é o limão Baicon (as mensagens sem servidor, como algumas DMs, também usam ele).
- **Avisos:** deu certo, erro/punições graves, alertas/castigos e informações. Valem em todos os sistemas.
- **Cor de cada sistema:** primeira dama, VIP, família, moderação, proteção, tickets, Instagram/influencer, tellonym, perfil, economia/loja, staff/ranking, boas-vindas e saída. Cada um fica no **Padrão** (a cor de sempre), na **Principal** ou numa cor **Própria**. Erros e sucessos continuam nas cores dos avisos.
- Cada comando, botão, painel publicado pelo site e aviso automático sabe de qual sistema é (`bot/src/lib/systems.js`) e as cores são lidas na hora (`COLORS` e `accentFor` em `bot/src/lib/ui.js`).

## Emojis próprios

86 emojis desenhados na identidade do Baicon (placa preta, símbolo e sombra na cor da categoria), mais os logos das redes em branco para os botões de link, definidos em `tools/emojis/pack.mjs`.

- São enviados sozinhos para o Discord como **emojis de aplicação** quando o bot liga (ficam no bot, funcionam em qualquer servidor e não gastam espaço de emoji do servidor).
- As respostas do bot trocam automaticamente os emojis comuns dos títulos pelos próprios.
- No painel, **Emojis próprios** mostra o pacote, permite baixar os PNGs e adicionar ao servidor para os membros usarem.
- **Criar emoji** (painel → Emojis próprios): no estilo Baicon (busca entre 2.490 símbolos, aceita português, + cor) ou enviando uma imagem (PNG/JPG/WEBP/GIF, com moldura Baicon opcional). Fica no bot (emoji de aplicação, até 50 por servidor, sem gastar espaço) ou no servidor. A arte vem de `bot/src/lib/emojiart.js`, o mesmo código do pacote.
- **Todos os emojis do bot** (mensagens e botões) vêm do pacote: `E.coin` no código ou `emoji: 'bc:reply'` nos botões. Em painel → **Emojis → Emojis do bot** cada servidor troca qualquer um deles por um emoji do servidor, um criado no painel, outro do pacote ou um comum. Isso vale para moedas, reputação, call, loja, recrutamento, títulos e botões, e a prévia do `/perfil` mostra o resultado. A troca fica em `appearance.buttonEmojis`, e o bot aplica a troca do servidor certo em comandos, eventos e tarefas agendadas. O emoji da moeda fica só aqui (o campo antigo da Economia foi levado para cá sozinho).
- **Seletor de emoji em todo o painel**: todo campo de emoji (tipos e botões de ticket, níveis VIP, famílias, economia, Instagram) abre um seletor com 4 abas — **Servidor** (emojis do servidor), **Meus** (criados no painel), **Baicon** (o pacote) e **Comuns** — ou aceita colar `<:nome:id>`. O valor salvo é `<:nome:id>`, `bc:chave` ou o emoji unicode.
- No Discord, quem digita `:nome:` num formulário (ex.: emoji da família) ganha o emoji do servidor com esse nome. Emoji de um servidor onde o bot não está é ignorado (o Discord recusaria a mensagem). Nome de cargo e de canal só aceita emoji comum, então ali o bot usa ✦ no lugar.
- Os símbolos partem do Lucide (licença ISC).

## Tellonym

Cada tellonym vira um **cartão em imagem** no estilo do app (gerado pelo bot em `bot/src/lib/tellcard.js`): autor ou "Anônimo", selo "Marcados" com nome e foto, mensagem e rodapé. Opções no painel → Social: tema claro/escuro, banner acima de cada post, anônimo, marcar a pessoa, reação automática e comentários. Cada post tem **Ver comentários** (mostra as respostas em cartões só para quem clicou, sem criar tópico), **Responder** (só quem foi marcado, ou qualquer membro — configurável) e **🚩 denunciar**. Quando a pessoa marcada responde, quem enviou recebe a resposta por DM (sem revelar o anônimo).

## VIP com níveis

Em painel → **VIP → Níveis VIP** você cria quantos níveis quiser (vêm Bronze, Prata, Ouro e Premium de exemplo). Cada nível tem emoji, cor, **cargo próprio**, dias padrão, tag pessoal (com ou sem gradiente), canal de voz, limites de pessoas, **pode criar família**, **bônus no /daily** e a lista de benefícios.

- `/setvip membro dias nivel` dá, estende ou muda o nível (o cargo do nível anterior sai; tag/canal que o nível novo não inclui são removidos).
- `/vip` mostra nível, benefícios e limites; `/vips` mostra todos os níveis e quem está em cada um.
- Aviso por DM X dias antes de acabar, anúncio opcional de novos VIPs, e a lista de VIPs no painel (dar, mudar nível, +30 dias, remover).
- **Permissões de cada nível** (abas no editor do nível):
  - **Tag:** mudar nome, cor, gradiente e ícone.
  - **Canal:** renomear, limite de pessoas, status e canal escondido.
  - **Economia:** bônus no /daily e no /trabalhar, desconto na loja e espera menor da /rep.
  - **Social:** posta no Instagram e stories mesmo com cargo restrito, selo de verificado, vagas de primeira dama e filtros de chat que não pegam.
  - **Comandos:** comandos liberados para o nível, mesmo os restritos a cargos.
- Níveis antigos ganham as permissões padrão sozinhos, com o ícone da tag continuando liberado.

## Família

Módulo próprio (painel → **Família**). Cada família tem nome, emoji, cor, **dona**, sub-donas, membros e, se ligado, **cargo** e **canal de voz** próprios.

1. **A staff cria e escolhe a dona** — no painel (busca o membro pelo nome) ou com `/familia criar nome: dona:`. Também pode trocar a dona (`/familia dona`), colocar/tirar membros e apagar.
2. **A dona convida** pelo `/familia painel` (ou `/addfamily`). Sub-donas também convidam e tiram. A dona edita nome/emoji/cor/descrição e pode passar a família.
3. **A pessoa aceita** o convite (Aceitar/Recusar, vale 24 h) — ou entra direto, se o aceite estiver desligado.

Quem pode criar: só a staff, staff + níveis VIP com "pode criar família", ou qualquer membro. Uma pessoa fica em uma família por vez. Famílias no formato antigo (lista do dono) são convertidas sozinhas.

## Ranking da staff

`/mov ranking` mostra uma imagem com **Top Chat**, **Top Call** e **Top Rec/Mig** (1º em destaque, 2º e 3º embaixo). Os botões **Mov. Call**, **Mov. Chat**, **Rec/Mig**, **Famílias** e **Metas %** (com as metas ligadas) abrem o Top 10 de cada área, também em imagem. `/mov painel` (ou o botão em painel → Staff) publica o ranking num canal e o bot edita a mesma mensagem sozinho a cada X minutos. A arte vem de `bot/src/lib/rankcard.js`.

## Staff avançada

Painel → **Staff**.

- **Recrutamento:** no `/recrutar` o staff escolhe num menu quais cargos a pessoa recebe (até N, além dos fixos). O bot tira o cargo de visitante e manda DM de boas-vindas com `{user}`, `{server}` e `{staff}`. Cada pessoa conta um recrutamento só (anti-farm).
- **Bônus da movimentação (%):** multiplica o que conta em cada área. 100% é o normal; com 200%, 1h em call conta como 2h, 1 mensagem conta como 2 e 1 recrutamento conta como 2.
  - Há um valor geral para Call, Chat, Recrutamento e Migração, e valores por cargo (ex.: Booster com Call 150%). Quem tem o cargo usa o maior.
  - Vale para o `/perfil`, o `/mov`, o ranking e os pontos a partir de quando você salva. Frações não se perdem: 150% conta 1, 2, 1, 2…
  - O `/mov info` mostra o bônus de cada área.
- **Metas do período (opcional, desligado por padrão):** você define a meta do período (semanal, quinzenal ou mensal) de Call (horas), Chat (mensagens) e Rec+Mig, e o peso de cada área na nota geral.
  - `/mov metas` mostra barras com a % de cada área e a nota.
  - No fim do período sai um relatório com quem bateu e quem ficou abaixo, e começa de novo.
  - Há cargos isentos, e o painel mostra a tabela da equipe ao vivo.
- **Ausência:** `/mov ausencia dias motivo` manda um pedido com Aprovar/Recusar. Aprovado, a pessoa ganha o cargo de ausente e fica fora das metas, e tudo volta sozinho no fim do prazo.
- **Hierarquia:** é a lista de cargos do menor para o maior. `/mov upar` e `/mov rebaixar` trocam o cargo, registram no log e avisam por DM.

## Loja

Painel → **Economia**.

- Cada item entrega um cargo e pode ter **estoque**, **prazo** (cargo temporário, que o bot tira no fim e avisa) e **cargo exigido**.
- A loja fica **fixa num canal** (botão Publicar loja) e se atualiza sozinha quando você salva ou o estoque acaba.
- Ao escolher um item, a pessoa vê o preço com o **desconto do nível VIP**, a carteira antes e depois, e confirma. Tudo só para ela.

## Permissões de comandos

Painel → **Comandos**.

- **Por comando:** nível padrão ou "só estes cargos", cargos liberados além do nível, cargos bloqueados (a liberação explícita vence), canais onde o comando funciona e tempo de espera.
- **Por cargo:** escolha um cargo e veja tudo o que ele pode usar, com liberar ou bloquear em um clique, por comando ou por categoria.
- Há cargos livres, que ignoram canais e tempo de espera, e um resumo de quais cargos formam cada nível (Staff, Moderação, Administração…).
- Níveis VIP também podem liberar comandos.

## Moderação por cargo

Painel → **Moderação → Permissões por cargo**.

- É uma tabela de comando × cargo: ban, desban, expulsar, castigar, mute, mute na call, advertência, alerta, quarentena, clear, lock, modo lento, nuke, dar/tirar cargo, lockdown, limpar raid, scan e desbanir todos.
- Quem tem um cargo da tabela **só usa o que está marcado**, mesmo que tenha a permissão no Discord. Modelos prontos: Ajudante, Moderador, Tudo e Nada.
- **Limites por cargo** (0 = sem limite): bans por dia, expulsões por dia, tempo máximo de castigo, tempo máximo de mute (aí o mute precisa de tempo) e quantas mensagens o `/clear` apaga.
- "Cargos com acesso total" e quem tem Gerenciar servidor usam tudo, sem limites.
- A tela Comandos → Por cargo mostra o mesmo resultado e manda mudar na tabela.

## Tickets

Painel → **Tickets**. **Vários painéis de abertura** (até 10), cada um no seu canal e com todos os tipos ou só os escolhidos (ex.: #suporte com Suporte e Denúncia, #loja só com Comprar VIP); cada painel é menu ou botões, se atualiza sozinho quando você salva, e apagar um painel tira a mensagem dele do canal. `/ticket painel qual:` publica um painel no canal atual. Tipos — cada tipo com emoji, descrição, **até 5 perguntas** (viram formulário), equipe e categoria próprias. Ao abrir, o bot cria um canal privado para a pessoa e a equipe, com **Assumir**, **Adicionar pessoa** e **Fechar**. Ao fechar: resumo e **transcrição em HTML** no log, cópia por DM e pedido de **nota de 1 a 5**. Limite de tickets abertos por pessoa e fechamento automático de ticket parado. Texto e emoji dos botões (Assumir, Adicionar pessoa, Fechar e a estrela da nota), a cor de cada tipo no painel de botões e o texto do menu são editáveis — o emoji pode ser do servidor. Comandos: `/ticket painel | fechar | assumir | adicionar | remover | renomear`.

## Instagram e stories

Painel → **Instagram e stories**. Quem manda **foto ou vídeo** num canal do feed tem a mensagem trocada por um post no estilo do Instagram, reenviado por **webhook** com o nome e a foto de quem postou (o texto vira a legenda). Cada post tem **curtir** (contador), **Comentar**, **Ver comentários** (o autor e a moderação apagam comentários), **Perfil** e **apagar**. O autor recebe DM quando alguém comenta.

- **Cargos**: quem pode postar (vazio = todos) e **selo de verificado** por cargo. Intervalo mínimo entre posts e "só foto e vídeo no canal" (texto solto é apagado; a moderação pode conversar).
- **Stories:** canal próprio, cargos (ou todos, ou níveis VIP com a permissão), limite por pessoa e **Responder** (chega por DM).
  - Por padrão o **canal inteiro é limpo todo dia** no horário escolhido (horário de Brasília), e há o botão "Limpar o canal agora".
  - Também dá para usar o modo "cada story some X horas depois".
  - "Transformar em story com botões" desligado deixa a mensagem como a pessoa mandou; ela só some na limpeza.
- `/instagram perfil` mostra posts, seguidores, seguindo, curtidas recebidas, stories no ar e o botão **Seguir**. `/instagram postar` e `/instagram story` postam pelo comando (upload no modal).
- O bot precisa de **Gerenciar webhooks** e **Gerenciar mensagens** nesses canais. Sem webhook, ele posta como o bot e mostra a pessoa dentro do post.

## Influencer

Painel → **Instagram e influencer** (seção Influencer, na mesma página): canal das postagens e cargo de quem pode postar. É um sistema separado do feed.

`/influencer postar` aceita **fotos ou vídeos** (até 4). O post mostra "Influencer: @pessoa", a legenda, a mídia e os botões **curtir (com contador)**, **Discord** e as redes da pessoa (Instagram, TikTok, X, YouTube, Twitch) com o logo de cada uma. `/influencer redes` salva as redes (também aparecem no `/perfil`). Os logos são do [Simple Icons](https://simpleicons.org) (CC0).

## Painel do dono do bot e planos

Endereço: `/admin` (ex.: https://baicon.pages.dev/admin). Só entra quem é dono do bot: o dono da aplicação no portal do Discord (ou os membros do time) e quem estiver em `OWNER_IDS` no `.env`. O link aparece no menu da sua foto, no site.

- **Visão geral:** servidores, membros somados, donos, comandos dos últimos 30 dias, status do bot, servidores por plano, planos acabando, entradas e saídas.
- **Servidores:** lista com busca e filtro por plano. Cada servidor mostra o dono, os números, os sistemas ligados e quem tem acesso ao painel dele. Ali você ativa um plano (7, 30, 90 dias, 1 ano, outro prazo ou sem prazo), renova somando dias, volta ao padrão, manda mensagem no privado do dono e tira o bot do servidor (com bloqueio opcional).
- **Donos:** quem é dono de servidores com o bot, com os servidores de cada um. Dá para mandar mensagem e bloquear o dono.
- **Planos:** crie os planos (nome, cor, preço, cobrança, descrição e destaques). Escolha o que cada um libera (Moderação, Proteção, Comunidade, Staff, Economia/VIP, FiveM e o perfil do bot por servidor) e os limites (pessoas no painel, emojis próprios). Também define o plano padrão, quem aparece no site e o destaque. "Geral" é sempre liberada.
  - **Ligar e desligar:** cada plano tem um botão Ligado/Desligado (no cartão da lista e no editor). Desligado, o plano some do site e da página Plano dos servidores, não pode ser ativado (nem por chave, nem em Servidores) e ninguém renova. As chaves dele ficam travadas, sem serem apagadas.
  - Dá para desligar também o plano padrão (Beta). Aí não existe plano grátis e o bot passa a exigir plano:
    - **Para colocar o bot:** o site esconde o botão "Adicionar ao Discord". A pessoa entra em **Servidores**, clica em **Ativar chave** no servidor dela, cola a chave e só então aparece **Adicionar bot**. Só o dono do servidor faz isso.
    - **Se adicionarem sem plano** (por um link de convite antigo, por exemplo), o bot sai na hora e manda no privado do dono do servidor o passo a passo. Você recebe o aviso "Saí de um servidor sem plano" e a visão geral mostra o evento. Servidores dos donos do bot ficam sem precisar de plano.
    - **Servidores que já têm o bot e ficaram sem plano** não são expulsos. O painel deles só abre a página **Plano** (para ativar a chave) e, no Discord, só os comandos informativos funcionam (`/plano`, `/ajuda`…). Nada do que foi configurado é apagado.
    - Os botões de convite do `/ajuda` e do `/botinfo` viram "Ativar chave".
    - Para ter um plano grátis de novo, ligue o padrão ou escolha outro plano como padrão. O convite direto volta sozinho.
  - Ao desligar, você escolhe o que acontece com quem já tem o plano: **continuam até o prazo acabar** ou **voltam para o plano padrão agora**. No segundo caso o plano fica pausado nesses servidores; ao ligar de novo, ele volta com o prazo que sobrar (o prazo continua contando).
- **Chaves de plano:** gere chaves `XXXX-XXXX-XXXX-XXXX` escolhendo o plano, quantos dias ele dura (7, 15, 30, 60, 90 dias, 6 meses, 1 ano, outro número ou sem prazo), quantas chaves (até 100 por vez), quantos servidores cada chave serve e até quando ela pode ser ativada. Copie todas ou baixe em `.txt`. A lista mostra disponíveis, usadas (com o servidor e quem ativou), vencidas e canceladas; dá para cancelar, liberar de novo, apagar e limpar as que não servem mais.
  - O dono do servidor (ou quem tem acesso a tudo no painel) ativa a chave no painel do servidor, em **Plano**, ou com `/plano ativar chave:` no Discord. `/plano ver` mostra o plano atual.
  - Mesmo plano: os dias são somados ao prazo atual. Outro plano: pede confirmação antes de trocar. Plano igual já sem prazo: a chave não é gasta.
  - 8 tentativas erradas em 10 minutos travam a pessoa naquele servidor por um tempo.
  - As chaves ficam em `guild_state` (`guild_id = '0'`, chave `plans:keys`).
- **Venda pelo site (Pagamentos):** cada plano tem a seção **Venda pelo site** no editor: liga a venda, escolhe as formas de pagamento (SyncPay, Mercado Pago e/ou Pix direto) e as opções de compra (dias + preço, até 6; ex.: 30 dias R$ 19,90 e 90 dias R$ 49,90). A página **Pagamentos** (`/admin/pagamentos`) configura o recebimento e lista os pedidos.
  - **SyncPay (Pix, libera sozinho):** na SyncPay, **Developer → API → Chaves API → Cadastrar API** com as permissões **Consulta** e **Venda** (o Client Secret só aparece uma vez) e cole Client ID + Client Secret em Pagamentos. Clique em **Ver IP do servidor** e cadastre o IP em **Developer → API → IPs Autorizados** (sem isso a SyncPay recusa). Depois crie o webhook em **Webhooks → Criar webhook**: Endpoint `https://SEU-SITE/api/pay/syncpay` (o painel mostra com botão de copiar), Eventos **Transação**, **Disparar para todos os produtos** ligado; cole o token que aparece no painel. O bot confere a assinatura (`X-SyncPay-Signature`, HMAC-SHA256, máximo 5 minutos) e recusa aviso falso; sem token salvo, ele só usa o aviso para consultar a SyncPay. A SyncPay deixa consultar cada Pix só 5 vezes, então o bot guarda consultas de reserva (5, 15 e validade + 10 minutos depois do pedido) e o botão **Já paguei** da pessoa. **Pix de teste (R$ 1,00)** confere chaves e webhook de ponta a ponta. **Pedir dados de quem compra** (nome, CPF/CNPJ, e-mail, telefone) só se a SyncPay exigir; os dados vão para a SyncPay e não ficam salvos no bot. Devolução ou contestação (refunded, chargeback, MED) manda aviso no seu privado. Variáveis no `.env` valem mais que o painel: `SYNCPAY_CLIENT_ID`, `SYNCPAY_CLIENT_SECRET`, `SYNCPAY_WEBHOOK_SECRET`. A SyncPay não tem ambiente de teste.
  - **Mercado Pago (libera sozinho):** fica escondido em Pagamentos atrás de **Usar o Mercado Pago também** até ter token salvo. Cole o Access Token (Mercado Pago → Seu negócio → Configurações → Credenciais; `APP_USR-…` produção, `TEST-…` teste) e clique em **Testar conexão**. Dá para ligar Pix (QR Code na tela) e cartão (página do Mercado Pago; boleto fica de fora). Não precisa configurar webhook no Mercado Pago: o bot manda o endereço (`/api/pay/mercadopago`) em cada pagamento e ainda confere sozinho a cada 30 segundos. O bot nunca confia no aviso: sempre busca o pagamento no Mercado Pago e confere valor e pedido. O token pode ficar no `.env` (`MP_ACCESS_TOKEN`), que vale mais que o salvo no painel; o painel nunca mostra o token inteiro.
  - **Pix direto (sem taxa):** sua chave Pix (CPF, CNPJ, telefone, e-mail ou aleatória), nome e cidade. O Pix sai com o valor e o número do pedido. Como o banco não avisa o bot, a pessoa clica em **Já paguei** e você recebe no privado um aviso com os botões **Caiu na conta: liberar** e **Não caiu** (ou libera em Pagamentos). **Pix de teste (R$ 1,00)** serve para conferir a chave no app do banco.
  - **Para quem compra:** em **Servidores** (antes de adicionar o bot), na página **Plano** do painel do servidor ou pelo botão **Comprar** da página Planos. Escolhe o tempo e a forma de pagamento, paga e a tela muda sozinha quando cai. Comprar o mesmo plano soma os dias; outro plano pede confirmação (o atual acaba). Plano sem prazo não é vendido de novo.
  - Pedidos ficam em `guild_state` (`guild_id = '0'`, `pay:orders`; configurações em `pay:settings`). Limite de 8 pedidos por hora por pessoa. Reembolso é feito na SyncPay, no Mercado Pago ou no banco: o plano não é tirado sozinho (a devolução só aparece marcada no pedido).
- **Página e avisos:** link e texto de contato para assinar, perguntas frequentes da página de planos e avisos automáticos (privado do dono do servidor antes de acabar e quando acaba; privado do dono do bot quando o bot entra ou sai de um servidor e quando alguém ativa uma chave).
- **Bloqueios:** servidores ou donos bloqueados. Se alguém adicionar o bot de novo, ele sai sozinho.

Fora do plano, a área fica travada no painel do servidor, os comandos dela respondem que não estão no plano e os sistemas automáticos dela param. Nada é apagado: volta a funcionar quando o plano incluir de novo. A cobrança é com você: venda a chave do jeito que quiser e mande para a pessoa, ou ative o plano direto em Servidores. Os dados ficam em `guild_state`: os gerais com `guild_id = '0'` e a assinatura de cada servidor em `plan:sub` / `plan:hist`.

## FiveM (facção de RP)

Painel → grupo **FiveM** (área própria em "Acesso ao painel"). Tudo é configurado no site e os painéis do Discord se atualizam sozinhos.

- **Facção e metas:** liderança, cargos da facção, itens (emoji, nome, valor no jogo, alerta de estoque baixo), meta por item + meta "total", meta por cargo (vale a primeira da lista), cargos fora da meta. Período **semanal, quinzenal ou mensal** com dia e hora (Brasília). Tabela ao vivo de quem bateu, histórico dos fechamentos e botão "Fechar período agora".
- **Entrega de farm:** painel com **Registrar farm** (item, quantidade, print obrigatório/opcional/sem), **Minha meta** e **Justificar ausência**. A liderança aprova, ajusta a quantidade ou recusa; aprovado entra no baú. Ausência aprovada diminui a meta pelos dias fora.
- **Fechamento:** relatório no canal, **advertência** para quem não bateu (opcional) e bater a meta pode tirar uma advertência.
- **Baú:** estoque ao vivo, depositar/retirar pelo painel (com motivo), histórico e ajuste do número pelo site.
- **Bate-ponto:** iniciar, pausar/retomar, encerrar; cargo "Em serviço", ponto só em call (sair pausa), fecha sozinho depois de X horas, meta de horas e ranking.
- **Alistamento:** formulário (nome, passaporte, telefone, quem recrutou, pergunta extra), aprovação, apelido automático (`{nome} | {id}`), cargos ganhos/perdidos, DM e crédito no ranking da staff.
- **Advertências:** escada de cargos (ADV 1, 2, 3…), punição ao chegar no limite (só avisar, sair da facção ou expulsar), ADV que expira.
- **Ações:** `/rp acao` abre lista com vagas, reserva, horário e rádio; vitória/derrota conta na ficha.
- **Encomendas:** `/rp encomenda` (cliente, itens, valor, prazo) com status; "Entregue" tira os itens do baú.
- **Status da cidade:** endereço cfx.re ou IP:porta, painel com online/jogadores/Conectar, aviso quando cai ou volta. Endereços de rede interna são recusados.
- **Visual no Discord:** cada página FiveM tem essa seção, com abas e pré-visualização. Dá para mudar o emoji, o título, o texto, a cor da barra e a imagem de cada mensagem, o texto, o emoji e a cor de cada botão (27 botões) e os emojis de status (ranking, medalhas, em serviço, online/offline, estoque baixo…). Fica em `fivem.look`. Texto vazio volta ao padrão e emoji vazio tira o emoji. Os botões Aprovar/Recusar valem para farm, ausência e alistamento.

Comandos: `/farm registrar | meta | ranking | bau | ausencia | fechar`, `/ponto iniciar | pausar | encerrar | ver | ranking`, `/rp ficha | adv | tiraradv | acao | encomenda | encomendas | cidade | painel`.

Os emojis dentro do cartão do tellonym usam o [Twemoji](https://github.com/jdecked/twemoji) — gráficos © Twitter/X e colaboradores, licença CC-BY 4.0.

Para mudar/adicionar emojis, edite `tools/emojis/pack.mjs` e rode:

```powershell
node tools/emojis/build.mjs
```

## Requisitos

- **Node.js 22.13+** (recomendado: a versão LTS atual). O banco é o SQLite embutido do Node — não precisa instalar nada além.
- Uma aplicação em https://discord.com/developers/applications

## Configuração

1. No portal de desenvolvedores:
   - **Bot** → copie o token e ative os intents privilegiados **Server Members** e **Message Content**.
   - **OAuth2** → copie o *Client ID* e o *Client Secret* e adicione o redirect `http://localhost:5173/api/auth/callback` (desenvolvimento) e/ou `http://localhost:3000/api/auth/callback` (produção).
2. Copie `.env.example` para `.env` e preencha.
3. Instale e rode:

```powershell
npm install
```

```powershell
npm run dev
```

- Dashboard: http://localhost:5173 (Vite, com recarregamento ao vivo)
- API do bot: http://localhost:3000

Os comandos são registrados automaticamente ao iniciar (use `DEV_GUILD_ID` para aparecerem na hora em um servidor de testes).

### Produção (um único processo)

```powershell
npm run build
```

```powershell
npm start
```

A dashboard compilada é servida pelo próprio bot em `http://localhost:3000` (ajuste `DASHBOARD_URL` e `OAUTH_REDIRECT_URI` no `.env`).

## No ar em https://baicon.pages.dev (configuração atual)

```
visitante → baicon.pages.dev (Cloudflare Pages) → /api/* → Worker privado "baicon-api"
          → Workers VPC → túnel "baicon" (cloudflared nesta máquina) → bot em 127.0.0.1:3000
```

- `cloudflare/pages/` — projeto Pages **baicon** (dashboard compilada + função que repassa `/api/*`).
- `cloudflare/api-worker/` — Worker **baicon-api**, sem URL pública, com o serviço VPC `baicon-bot` (→ `127.0.0.1:3000`).
- Túnel **baicon** (Workers VPC → Tunnels). Não precisa de domínio próprio nem de portas abertas.

Republicar depois de mudar a dashboard ou o Worker:

```powershell
npm run publicar
```

```powershell
npm run publicar:worker
```

**Para o túnel ficar ligado 24h**, instale o `cloudflared` como serviço com o token do túnel. No painel da Cloudflare, abra *Workers VPC → Tunnels → baicon*, copie o comando de instalação do Windows e rode num PowerShell como administrador (o token é secreto):

```powershell
& "C:\Program Files (x86)\cloudflared\cloudflared.exe" service install SEU_TOKEN_DO_TUNEL
```

(Para testar sem instalar: `npm run tunel` — fica ligado só enquanto a janela estiver aberta.)

## Colocar no ar com um domínio próprio (alternativa)

O bot roda nesta máquina e a Cloudflare publica a dashboard no seu domínio com HTTPS — sem abrir portas no servidor e sem configurar certificado.

**1. Domínio na Cloudflare** — adicione o domínio em https://dash.cloudflare.com e troque os nameservers no registrador (Registro.br etc.) pelos que a Cloudflare mostrar.

**2. Criar o túnel** — no painel da Cloudflare, abra *Zero Trust → Networks → Tunnels* (o nome do menu pode variar) e:
- *Create a tunnel* → tipo **Cloudflared** → dê um nome (ex.: `bot`).
- Escolha **Windows** e rode, num PowerShell como administrador, o comando que aparece (`cloudflared.exe service install <token>`). Ele instala o túnel como serviço e já liga sozinho com o Windows. O token é seu — não compartilhe.
- Em *Public Hostname*: subdomínio `painel`, seu domínio, tipo **HTTP**, URL **`127.0.0.1:3000`**.

**3. `.env`** — troque pelo seu subdomínio:

```
DASHBOARD_URL=https://painel.seudominio.com
OAUTH_REDIRECT_URI=https://painel.seudominio.com/api/auth/callback
HOST=127.0.0.1
```

**4. Discord** — em *OAuth2 → Redirects*, adicione `https://painel.seudominio.com/api/auth/callback`.

**5. Ligar o bot como serviço** (PowerShell como administrador, na pasta do projeto). Compila a dashboard, inicia o bot e faz ele subir junto com o Windows e reiniciar se cair:

```powershell
.\scripts\instalar-servico.ps1
```

Logs ficam em `logs\`. Para remover: `.\scripts\instalar-servico.ps1 -Remover`.

### Modo demonstração

Com `DASHBOARD_DEMO=1` e `DISCORD_TOKEN` vazio, a dashboard abre sem login com um servidor fictício — útil para conhecer tudo antes de criar o bot. Ele desliga sozinho assim que você coloca o token.

### Verificar sem conectar ao Discord

```powershell
npm run check -w bot
```

## Estrutura

```
bot/
  src/
    commands/      comandos por categoria (+ menus de contexto)
    modules/       automod, boas-vindas, voz, agendador, fila de anúncios
    lib/           Components V2/modais, permissões, VIP, moderação, aparência
    api/           API da dashboard (OAuth2 do Discord, sessões, configuração)
    db/            SQLite (node:sqlite) + configuração padrão
dashboard/
  src/pages/       site público (início, comandos, planos) e dashboard por servidor
```

## Segurança

- Login via OAuth2 do Discord com `state` anti-CSRF; sessões em cookie `HttpOnly`/`SameSite=Lax`.
- **Quem abre o painel de um servidor:** só o **dono** e as pessoas que ele liberar em painel → **Acesso ao painel** (até 25). Ter "Gerenciar servidor" no Discord não dá acesso sozinho.
  - Cada pessoa liberada pode mexer em tudo ou só em algumas áreas (as mesmas do menu: Geral, Moderação, Proteção, Comunidade, Staff, Recompensas). O menu esconde o resto e o bot recusa salvar fora das áreas dela.
  - Só o dono libera, muda e tira acessos; cada mudança vai para o log de moderação. A lista fica fora da configuração, então ninguém se dá acesso salvando uma página.
  - Tudo é conferido ao vivo pelo bot a cada pedido: tirar o acesso vale na hora.
- Toda alteração exige o cabeçalho `X-Requested-With` (bloqueia CSRF).
- Toda configuração recebida é validada contra o modelo padrão antes de salvar.
- Anúncios por DM exigem confirmação de consentimento e são enviados com intervalo configurável.
