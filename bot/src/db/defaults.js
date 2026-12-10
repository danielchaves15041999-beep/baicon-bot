// Configuração padrão de cada servidor. Tudo aqui é editável pela dashboard.
// Valores `null` significam "string (ID/texto) ou vazio".

// Permissões de cada nível VIP (além de tag, canal, família e bônus do daily)
export const VIP_PERMS = {
  tagRename: true, // pode mudar o nome da tag
  tagColor: true, // pode mudar a cor da tag
  tagIcon: false, // pode pôr ícone na tag (servidor com nível 2 de impulso)
  channelRename: true, // pode renomear o canal
  channelLimit: true, // pode mudar o limite de pessoas
  channelStatus: true, // pode mudar o status do canal
  channelPrivate: false, // o canal fica escondido para quem não foi liberado
  commands: [], // comandos que este nível libera (mesmo restritos a cargos)
  workBonus: 0, // % a mais no /trabalhar
  storeDiscount: 0, // % de desconto na loja
  repCooldownHours: 0, // espera da /rep (0 = a do servidor)
  instaFeed: false, // posta no Instagram mesmo se o feed for só para alguns cargos
  instaStories: false, // posta stories mesmo se for só para alguns cargos
  instaVerified: false, // selo de verificado no Instagram
  firstLadies: 0, // vagas de primeira dama
  bypassAutomod: false, // os filtros de chat não pegam
};

// Visual dos painéis V2 (lib/panelLayout.js): onde vai a imagem e os botões, linhas, barra e rodapé.
// imagePos: top | afterText | end | thumb · buttonPos: top | beside | afterText | beforeFooter | bottom
// accent: '' = cor padrão · 'none' = sem barra · '#hex'
export const PANEL_LAYOUT = { imagePos: 'afterText', buttonPos: 'beforeFooter', separators: true, accent: '', footer: '', hideNote: false };
const layout = (over = {}) => ({ ...PANEL_LAYOUT, ...over });

export const DEFAULT_GUILD_CONFIG = {  plan: 'beta',
  // idioma do bot neste servidor: 'auto' usa o país do dono (detectado quando abre o painel)
  // perUser: o que só a pessoa vê (respostas efêmeras, modais) segue o idioma do Discord dela
  language: { lang: 'auto', detected: '', perUser: false },
  appearance: {
    accentColor: '#d4ff3f',
    // painel → Cores: avisos (vazio = padrão) e uma cor por sistema (vazio = destaque / padrão do sistema)
    colors: { success: '', danger: '', warning: '', info: '', systems: {} },
    footer: '',
    // troca do emoji de cada tipo de botão: { reply: 'bc:heart' | '<:nome:id>' | '💖' }
    buttonEmojis: {},
  },
  commands: {
    disabled: [],
    roles: {}, // comando → "só estes cargos" (substitui o nível padrão)
    allow: {}, // comando → cargos liberados além do nível padrão
    deny: {}, // comando → cargos bloqueados (a liberação explícita vence o bloqueio)
    channels: {}, // comando → canais onde ele funciona (vazio = regra geral)
    cooldowns: {}, // comando → segundos de espera entre usos
    allowedChannels: [],
    blockedChannels: [],
    bypassRoles: [], // ignoram canais e tempos de espera
  },
  logs: {
    moderation: null,
    messages: null,
    members: null,
    voice: null,
    staff: null,
    economy: null,
    vip: null,
  },
  welcome: {
    enabled: false,
    channelId: null,
    title: 'Bem-vindo(a)! 🎉',
    message: 'Olá {user}, seja bem-vindo(a) ao **{server}**!\nAgora somos **{count}** membros.',
    imageUrl: '',
    showAvatar: true, // foto de quem entrou, à direita da mensagem
    showFooter: true, // linha de baixo: nome e idade da conta
    variants: [], // outras versões da mensagem: o bot sorteia uma a cada entrada (ARRAY_ITEM_TEMPLATES['welcome.variants'])
    ignoreBots: true, // não dá boas-vindas a bots
    deleteAfter: 0, // apaga a mensagem depois de X segundos (0 = fica no chat)
    deleteOnLeave: false, // apaga a mensagem se a pessoa sair do servidor
    // imagem gerada pelo bot com a foto e o nome de quem entrou
    card: {
      enabled: false,
      title: 'BEM-VINDO(A)',
      subtitle: 'Você é o membro #{count}',
      background: '', // URL de uma imagem de fundo (vazio = fundo liso)
      color: '', // '#hex' (vazio = a cor das boas-vindas)
      shape: 'round', // foto redonda ou 'square'
      position: 'top', // 'top' = antes do texto · 'bottom' = depois do texto
    },
    buttons: [], // botões de link (regras, registro…): ARRAY_ITEM_TEMPLATES['welcome.buttons']
    // botão para os membros darem boas-vindas (a mensagem mostra quem deu)
    greet: { enabled: false, label: 'Dar boas-vindas', emoji: '👋' },
    autoRoles: [],
    dmEnabled: false,
    dmIcon: true, // ícone do servidor na DM
    dmMessage: 'Obrigado por entrar no **{server}**, {username}!',
    leaveEnabled: false,
    leaveChannelId: null,
    leaveMessage: '**{username}** saiu do servidor. Agora somos {count}.',
    leaveAvatar: true, // foto de quem saiu
    leaveDeleteAfter: 0, // apaga a mensagem de saída depois de X segundos (0 = fica no chat)
  },
  moderation: {
    modRoles: [], // acesso total a todos os comandos de moderação, sem limites
    // o que cada cargo pode usar: [{ roleId, commands: ['ban', 'castigar'…], banPerDay, kickPerDay, maxTimeoutMinutes, maxMuteMinutes, maxClear }]
    roleRules: [],
    muteRoleId: null,
    dmOnPunish: true,
    requireReason: false,
    blacklist: [],
    advertence: {
      roles: [],
      max: 3,
      action: 'ban',
      timeoutMinutes: 60,
    },
  },
  // limpeza automática de canais (painel → Moderação → Limpeza automática): cada regra vale para alguns canais
  autoclean: {
    enabled: false,
    rules: [], // ARRAY_ITEM_TEMPLATES['autoclean.rules']
    managers: [], // cargos que usam "Limpar agora" (além de quem tem Gerenciar mensagens)
    log: true, // limpezas programadas e manuais vão para Logs → Mensagens
  },
  automod: {
    enabled: false,
    antiInvite: true,
    antiLink: false,
    allowedDomains: ['youtube.com', 'youtu.be', 'tenor.com', 'giphy.com'],
    antiMassMention: true,
    mentionLimit: 5,
    antiSpam: true,
    spamMessages: 6,
    spamSeconds: 5,
    badWords: [],
    capsFilter: false,
    capsPercent: 70,
    capsMinLength: 12,
    emojiFilter: false,
    emojiLimit: 10,
    repeatFilter: false,
    repeatCount: 3,
    linesFilter: false,
    linesLimit: 15,
    ignoredRoles: [],
    ignoredChannels: [],
    action: 'delete',
    timeoutMinutes: 5,
  },
  protection: {
    alertRoleId: null,
    alertChannelId: null,
    whitelistUsers: [],
    whitelistRoles: [],
    antiRaid: {
      enabled: false,
      joins: 8,
      seconds: 10,
      action: 'lockdown',
      durationMinutes: 10,
    },
    accountAge: {
      enabled: false,
      minDays: 7,
      action: 'kick',
      timeoutMinutes: 60,
    },
    antiNuke: {
      enabled: false,
      seconds: 30,
      punishment: 'strip',
      channelDelete: 3,
      channelCreate: 6,
      roleDelete: 3,
      roleCreate: 6,
      ban: 5,
      kick: 5,
      webhookCreate: 3,
      blockBots: true,
      blockDangerousPerms: true,
    },
    captcha: {
      enabled: false,
      channelId: null,
      unverifiedRoleId: null,
      verifiedRoleId: null,
      timeoutMinutes: 10,
      maxAttempts: 3,
      kickOnFail: true,
      // painel com o botão "Verificar" (o título já traz o emoji)
      panel: {
        title: '🛡️ Verificação',
        text: 'Para liberar o servidor, prove que você não é um robô.\nClique no botão abaixo e escolha o emoji pedido.',
        image: '',
        buttonLabel: 'Verificar',
        buttonEmoji: '✅',
        buttonStyle: 'success',
        layout: layout(),
      },
    },
    quarantineRoleId: null,
    nativeAutomod: {
      enabled: false,
      presets: true,
      spam: true,
      mentionLimit: 6,
      keywords: [],
    },
  },
  staff: {
    staffRoles: [],
    adminRoles: [],
    register: {
      unregisteredRoleId: null,
      registeredRoleId: null,
      logChannelId: null,
      groups: [],
    },
    recruit: {
      roles: [], // sempre dados ao recrutar
      choosableRoles: [], // o staff escolhe quais destes a pessoa recebe
      maxChoices: 3,
      removeRoleId: null, // tirado ao recrutar (ex.: Visitante)
      uniqueTarget: true, // a mesma pessoa só conta um recrutamento
      dmMessage: '', // DM de boas-vindas para quem foi recrutado ({user}, {server}, {staff})
      logChannelId: null,
    },
    migrate: { roles: [], logChannelId: null },
    // verificação por foto: /verificar da staff e pedidos pelo painel (modules/verify.js)
    verify: {
      roleId: null, // cargo de verificado
      removeRoleId: null, // tirado ao verificar (ex.: não verificado)
      logChannelId: null, // comprovantes do /verificar (vazio = log de staff)
      requireAttachment: true, // /verificar exige anexo
      verifierRoles: [], // quem pode verificar (vazio junto com verifierUsers = a staff)
      verifierUsers: [],
      panel: {
        channelId: null, // onde fica o painel "Pedir verificação"
        title: 'Verificação',
        text: 'Quer postar fotos? Clique no botão, mande sua foto e espere um verificador aprovar.',
        image: '',
        buttonLabel: 'Pedir verificação',
        buttonEmoji: 'bc:verify',
        buttonStyle: 'success', // primary | secondary | success | danger
        layout: layout(),
        requestsChannelId: null, // onde chegam os pedidos (vazio = canal dos comprovantes)
        pingVerifiers: true, // marca os cargos verificadores em cada pedido
        askPhoto: true,
        photoHint: 'Uma foto sua segurando um papel com o nome do servidor',
        question: '', // pergunta extra no pedido (vazio = sem)
        cooldownMinutes: 60, // depois de recusado, quanto tempo para pedir de novo
        dmResult: true, // avisa a pessoa no privado
      },
      photoOnly: {
        channels: [], // canais onde só verificado manda foto e vídeo
        links: true, // também apaga links de imagem e GIF
        allowRoles: [], // outros cargos que também podem postar foto
        warnText: '', // aviso ({user}, {canal}); vazio = padrão
      },
    },
    ranking: { channelId: null, intervalMinutes: 5 }, // painel "Ranking da Staff" que se atualiza sozinho
    // metas por período: cada área vira uma % e a nota geral usa os pesos
    goals: {
      enabled: false,
      period: 'weekly', // 'weekly' | 'biweekly' | 'monthly'
      callHours: 10,
      messages: 300,
      recmig: 5, // recrutamentos + migrações
      weights: { call: 40, chat: 30, recmig: 30 }, // % de cada área na nota geral
      passPercent: 100, // nota geral para bater a meta
      reportChannelId: null, // relatório no fim de cada período (vazio = log de staff)
      exemptRoles: [], // não entram nas metas
    },
    hierarchy: [], // cargos da staff do menor para o maior (/mov upar e /mov rebaixar)
    absence: { enabled: true, channelId: null, roleId: null, maxDays: 30 }, // pedidos de ausência
    movement: {
      onlyStarted: true,
      minMessageLength: 3,
      messageCooldown: 8,
      ignoredChannels: [],
      // bônus em %: 200 = conta em dobro (1h em call vira 2h, 1 mensagem vira 2). 100 = normal.
      boost: {
        call: 100,
        chat: 100,
        recruit: 100,
        migrate: 100,
        roles: [], // [{ roleId, call, chat, recruit, migrate }] — quem tem o cargo usa o maior valor
      },
      points: {
        message: 1,
        voiceMinute: 1,
        register: 10,
        recruit: 25,
        migrate: 15,
        verify: 10,
        partnership: 20,
      },
    },
  },
  economy: {
    enabled: true,
    currencyName: 'moedas',
    currencyEmoji: '🪙', // antigo: o emoji da moeda agora é trocado em Emojis → Moeda (appearance.buttonEmojis.coin)
    dailyMin: 150,
    dailyMax: 450,
    dailyStreakBonus: 5,
    workCooldownMinutes: 60,
    jobs: [
      { id: 'estagiario', name: 'Estagiário', emoji: '📎', salaryMin: 40, salaryMax: 90, requiredWorks: 0 },
      { id: 'designer', name: 'Designer', emoji: '🎨', salaryMin: 90, salaryMax: 180, requiredWorks: 15 },
      { id: 'programador', name: 'Programador', emoji: '💻', salaryMin: 150, salaryMax: 300, requiredWorks: 40 },
      { id: 'streamer', name: 'Streamer', emoji: '🎥', salaryMin: 200, salaryMax: 450, requiredWorks: 80 },
      { id: 'ceo', name: 'CEO', emoji: '💼', salaryMin: 400, salaryMax: 800, requiredWorks: 150 },
    ],
    store: [],
    // loja fixa num canal (se atualiza sozinha quando você muda os itens ou o estoque acaba)
    storePanel: { channelId: null, title: '', description: 'Escolha um item no menu abaixo. A compra sai da sua carteira.', image: '', layout: layout() },
  },
  vip: {
    enabled: true,
    managerRoles: [],
    vipRoleId: null, // cargo dado a todo VIP, de qualquer nível
    tagAnchorRoleId: null,
    channelsCategoryId: null,
    deleteOnExpire: true,
    voiceStatus: true,
    warnDays: 3, // avisa por DM X dias antes de acabar (0 = não avisa)
    announceChannelId: null, // anuncia quem virou VIP (vazio = não anuncia)
    defaultTierId: 'bronze', // nível usado quando o /setvip não diz qual
    // níveis criados pelo servidor (Bronze, Prata, Premium…); cada um com cargo, limites e benefícios
    tiers: [
      { id: 'bronze', name: 'Bronze', emoji: '🥉', color: '#cd7f32', roleId: null, days: 30, createTag: true, createChannel: false, allowGradient: false, maxTagMembers: 3, maxChannelMembers: 0, familyCreate: false, familyMax: 0, dailyBonus: 10, perks: 'Tag pessoal com o seu nome\n+10% no /daily', ...VIP_PERMS },
      { id: 'prata', name: 'Prata', emoji: '🥈', color: '#c0c7d1', roleId: null, days: 30, createTag: true, createChannel: true, allowGradient: false, maxTagMembers: 5, maxChannelMembers: 8, familyCreate: false, familyMax: 0, dailyBonus: 20, perks: 'Tag pessoal\nCanal de voz próprio\n+20% no /daily e +10% no /trabalhar\nPode postar stories', ...VIP_PERMS, workBonus: 10, instaStories: true },
      { id: 'ouro', name: 'Ouro', emoji: '🥇', color: '#f5c542', roleId: null, days: 30, createTag: true, createChannel: true, allowGradient: true, maxTagMembers: 8, maxChannelMembers: 12, familyCreate: true, familyMax: 8, dailyBonus: 35, perks: 'Tag com gradiente e ícone\nCanal de voz próprio\nPode criar uma família\n+35% no /daily e +20% no /trabalhar\n5% de desconto na loja\n1 primeira dama', ...VIP_PERMS, tagIcon: true, workBonus: 20, storeDiscount: 5, instaStories: true, firstLadies: 1 },
      { id: 'premium', name: 'Premium', emoji: '💎', color: '#d4ff3f', roleId: null, days: 30, createTag: true, createChannel: true, allowGradient: true, maxTagMembers: 15, maxChannelMembers: 25, familyCreate: true, familyMax: 15, dailyBonus: 50, perks: 'Tudo do Ouro\nFamília maior\nCanal privado e limites maiores\n+50% no /daily e +30% no /trabalhar\n10% de desconto na loja\nSelo de verificado no Instagram\n2 primeiras damas', ...VIP_PERMS, tagIcon: true, channelPrivate: true, workBonus: 30, storeDiscount: 10, instaFeed: true, instaStories: true, instaVerified: true, firstLadies: 2 },
    ],
  },
  family: {
    enabled: true,
    // quem cria família: 'staff' = só a staff · 'vip' = staff + níveis VIP que permitem · 'everyone' = qualquer membro
    createMode: 'vip',
    managerRoles: [], // staff de famílias (além de quem tem Gerenciar servidor)
    max: 10, // membros por família (fora a dona); a staff pode mudar por família
    requireAccept: true, // a pessoa convidada precisa aceitar
    createRole: true, // cria um cargo para cada família
    roleAnchorId: null, // cargos das famílias ficam abaixo deste
    createChannel: false, // cria um canal de voz privado para cada família
    categoryId: null,
    logChannelId: null, // vazio = log de VIP
  },
  firstLady: {
    enabled: true,
    roleId: null,
    logChannelId: null,
    allowedRoles: [],
    // anúncio público no chat quando alguém ganha (ou perde) a primeira dama
    announce: true,
    announceChannelId: null, // vazio = o canal onde usou o /pd
    announceMessage: '{dama} agora é a primeira dama de {user}! 👑',
    announceImage: '', // GIF ou imagem opcional
    announceRemove: false, // também avisa quando remove
    removeMessage: '{dama} não é mais a primeira dama de {user}.',
  },
  social: {
    repCooldownHours: 24,
    tellonym: {
      enabled: true,
      channelId: null,
      allowAnonymous: true,
      logChannelId: null,
      theme: 'claro',
      bannerUrl: '',
      mentionTarget: true,
      allowReplies: true,
      replyMode: 'target', // 'target' = só quem foi marcado responde · 'everyone' = qualquer membro comenta
      reactions: true,
    },
  },
  // Instagram: foto/vídeo mandado nos canais do feed vira um post no estilo do app, reenviado por
  // webhook com o nome e a foto de quem postou (curtir, comentar, apagar). Stories somem sozinhos.
  instagram: {
    enabled: true,
    channels: [], // canais do feed
    roles: [], // quem pode postar (vazio = qualquer membro)
    verifiedRoles: [], // ganham o selo de verificado
    webhook: true, // posta com o nome e a foto da pessoa (desligado = posta como o bot)
    comments: true,
    onlyMedia: true, // apaga mensagens sem foto/vídeo nos canais do feed
    cooldownMinutes: 0, // tempo mínimo entre posts da mesma pessoa
    notifyComments: true, // avisa o autor por DM quando alguém comenta
    likeEmoji: 'bc:like',
    commentEmoji: 'bc:chat',
    logChannelId: null, // posts apagados (vazio = log de mensagens)
    // /influencer postar: postagem com foto e os botões das redes de quem postou (sistema separado do feed)
    influencer: { enabled: true, channelId: null, roleId: null },
    stories: {
      enabled: true,
      channelId: null,
      roles: [], // vazio = qualquer membro pode postar story
      // 'clear' = o canal inteiro é limpo todo dia no horário escolhido · 'each' = cada story some X horas depois de postado
      mode: 'clear',
      clearHour: 0, // hora da limpeza (horário de Brasília)
      repost: true, // troca a foto por um story com botões (desligado: a mensagem fica como a pessoa mandou)
      hours: 24, // modo 'each': o story some sozinho depois disso
      maxActive: 5, // stories no ar ao mesmo tempo por pessoa
      replies: true, // responder o story (chega por DM para o autor)
      webhook: true,
      likeEmoji: 'bc:like',
      replyEmoji: 'bc:reply',
    },
  },
  partnership: {
    enabled: true,
    channelId: null,
    managerRoles: [],
    pingRoleId: null,
    template: '🤝 **Nova parceria!**\n**Servidor:** {server}\n**Representante:** {representative}\n{description}\n\n🔗 {invite}',
  },
  announcements: {
    managerRoles: [],
    delaySeconds: 2,
  },
  // Draft de League of Legends (/draft). Só aparece se o dono do bot liberar no /admin.
  draft: {
    enabled: true,
    roles: [], // quem pode usar /draft (vazio = todo mundo; a administração sempre pode)
    format: 'bo1', // série padrão: bo1 · bo3 · bo5
    timer: 30, // segundos para cada banimento/escolha (0 = sem tempo)
    fearless: false, // campeão escolhido num jogo não volta nos próximos jogos da série
    swapSides: true, // os times trocam de lado (azul/vermelho) a cada jogo
    pairs: [], // duplas que ficam sempre em times opostos: [{ a, b }]
    logChannelId: null, // onde vai o resultado das séries (vazio = só no canal do /draft)
  },
  tickets: {
    enabled: true,
    // painéis onde as pessoas abrem o ticket: um por canal, cada um com todos os tipos ou só os escolhidos
    panels: [
      {
        id: 'principal',
        name: 'Principal',
        channelId: null,
        title: 'Atendimento',
        description: 'Escolha abaixo o motivo do seu ticket. Um canal privado é criado só para você e a equipe.',
        image: '',
        style: 'select', // 'select' = menu · 'buttons' = um botão por tipo
        placeholder: 'Escolha o motivo do ticket…',
        types: [], // ids dos tipos mostrados (vazio = todos)
        layout: layout(),
      },
    ],
    // mensagem de dentro do ticket (boas-vindas com Assumir / Adicionar / Fechar)
    welcomeLook: { image: '', layout: layout({ buttonPos: 'bottom' }) },
    // botões de dentro do ticket — emoji pode ser do pacote (bc:x), do servidor (<:nome:id>) ou comum
    buttons: {
      claimLabel: 'Assumir',
      claimEmoji: 'bc:verify',
      addLabel: 'Adicionar pessoa',
      addEmoji: 'bc:plus',
      closeLabel: 'Fechar',
      closeEmoji: 'bc:lock',
      callLabel: 'Criar call',
      callEmoji: 'bc:voice',
      rateEmoji: '⭐',
    },
    // visual das outras mensagens do ticket (logs, call, fechamento, DM e nota): emoji, título, texto extra e cor.
    // Título e texto aceitam {num} {tipo} {usuario} {servidor} {motivo} {por}. Cor vazia = a padrão de cada mensagem.
    look: {
      openLog: { emoji: '🎫', title: 'Ticket aberto', text: '', color: '' },
      callCard: { emoji: '🔊', title: 'Call do ticket', text: '', color: '', joinLabel: 'Entrar na call', endLabel: 'Encerrar call', endEmoji: 'bc:mute' },
      callLog: { emoji: '🔊', title: 'Call de ticket criada', text: '', color: '' },
      callEnded: { emoji: '🔇', text: '', color: '' },
      closedChannel: { emoji: '🔒', title: 'Ticket fechado', text: '', color: '' },
      closedLog: { emoji: '🎫', title: 'Ticket fechado', text: '', color: '' },
      dm: { emoji: '🎫', title: 'Seu ticket foi fechado', text: '', color: '', image: '', rateText: 'Como foi o atendimento?', transcriptText: 'Transcrição da conversa:' },
      ratingLog: { emoji: '⭐', title: 'Avaliação de ticket', text: '', color: '' },
    },
    // call de voz do ticket: a equipe cria uma call só para quem abriu (e quem foi adicionado)
    voice: {
      enabled: true,
      who: 'staff', // 'staff' = só a equipe cria · 'both' = a equipe e quem abriu
      categoryId: null, // vazio = a mesma categoria do canal do ticket
      name: '🔊 Ticket #{num}', // {num} {usuario} {tipo}
      emptyMinutes: 5, // apaga se ficar vazia por X minutos (0 = só quando o ticket fechar)
      pullMembers: false, // puxa quem abriu e quem criou se já estiverem em outra call
      userLimit: 0, // 0 = sem limite
    },
    // atendimento
    categoryId: null, // categoria padrão dos canais de ticket
    staffRoles: [], // equipe que vê todos os tickets
    maxOpen: 1, // tickets abertos ao mesmo tempo por pessoa
    askReason: true, // pede o motivo ao abrir (formulário com as perguntas do tipo); desligado, o ticket abre direto
    pingStaff: true,
    autoCloseHours: 0, // fecha sozinho se ninguém escrever por X horas (0 = nunca)
    // fechamento
    logChannelId: null,
    transcripts: true, // transcrição em HTML no log
    dmTranscript: true, // e por DM para quem abriu
    rating: true, // pede nota de 1 a 5 por DM
    types: [
      { id: 'suporte', name: 'Suporte', emoji: '🛟', description: 'Dúvidas e ajuda em geral', color: 'primary', staffRoles: [], categoryId: null, questions: 'Como podemos ajudar?', welcome: '' },
      { id: 'denuncia', name: 'Denúncia', emoji: '🚨', description: 'Denuncie um membro ou uma situação', color: 'danger', staffRoles: [], categoryId: null, questions: 'Quem você quer denunciar?\nO que aconteceu?', welcome: 'Mande prints ou links que ajudem a entender o caso.' },
      { id: 'parceria', name: 'Parceria', emoji: '🤝', description: 'Proposta de parceria com o servidor', color: 'secondary', staffRoles: [], categoryId: null, questions: 'Link do convite do seu servidor\nQuantos membros ele tem?', welcome: '' },
      { id: 'vip', name: 'Comprar VIP', emoji: '💎', description: 'Níveis VIP e pagamentos', color: 'success', staffRoles: [], categoryId: null, questions: 'Qual nível VIP você quer?', welcome: 'Veja os níveis e benefícios em /vips.' },
    ],
  },
  // FiveM / RP: facção com farm e metas, baú, bate-ponto, alistamento (set), advertências, ações,
  // encomendas e status da cidade. Tudo no painel → FiveM.
  fivem: {
    enabled: true,
    leaderRoles: [], // liderança: aprova farm, alistamento e ausência, mexe no baú, dá advertência, cria ações e encomendas
    memberRoles: [], // quem é da facção (entra nas metas e usa os painéis). Vazio = qualquer membro
    logChannelId: null, // log geral da FiveM (vazio = log de staff)
    // fechamento: no fim de cada período sai o relatório de farm e horas, com advertência para quem não bateu
    period: 'weekly', // 'weekly' | 'biweekly' | 'monthly'
    closeWeekday: 0, // 0 = domingo … 6 = sábado (semanal e quinzenal)
    closeHour: 23, // hora do fechamento (horário de Brasília)
    reportChannelId: null, // vazio = log da FiveM
    // itens do farm e do baú
    items: [
      { id: 'polvora', name: 'Pólvora', emoji: '🧨', price: 0, alertBelow: 0 },
      { id: 'capsula', name: 'Cápsula', emoji: '🔩', price: 0, alertBelow: 0 },
      { id: 'dinheiro', name: 'Dinheiro sujo', emoji: '💵', price: 0, alertBelow: 0 },
    ],
    farm: {
      enabled: true,
      panelChannelId: null, // painel com "Registrar farm", "Minha meta" e o ranking ao vivo
      approval: true, // a liderança aprova cada entrega antes de contar
      approvalChannelId: null, // onde chegam as entregas para aprovar (vazio = log da FiveM)
      approverRoles: [], // aprovam além da liderança
      proof: 'required', // print da entrega: 'required' | 'optional' | 'off'
      toChest: true, // farm aprovado entra no baú
      dm: true, // avisa por DM quando aprovam ou recusam
      goal: { polvora: 300, capsula: 300 }, // meta padrão: { item: quantidade, total: qualquer item }
      roleGoals: [], // [{ roleId, goal }] — quem tem o cargo usa essa meta (vale a primeira da lista)
      exemptRoles: [], // fora das metas
      penalty: true, // quem não bater a meta (e não estiver ausente) leva advertência no fechamento
      redeem: false, // bater a meta tira uma advertência
      absence: true, // membros justificam ausência pelo painel (a meta diminui pelos dias fora)
      absenceMaxDays: 14,
      rankingSize: 10,
    },
    chest: {
      enabled: true,
      panelChannelId: null, // painel do baú com o estoque ao vivo
      depositRoles: [], // vazio = qualquer membro da facção
      withdrawRoles: [], // retiram além da liderança
      requireReason: true, // retirada precisa de motivo
      logChannelId: null, // vazio = log da FiveM
    },
    ponto: {
      enabled: true,
      panelChannelId: null, // painel com Iniciar / Pausar / Encerrar e quem está em serviço
      roles: [], // quem bate ponto (vazio = membros da facção)
      onDutyRoleId: null, // cargo "Em serviço" enquanto o ponto está aberto
      requireVoice: false, // só abre em call; sair da call pausa sozinho e voltar retoma
      maxHours: 12, // fecha sozinho depois disso (0 = nunca)
      goalHours: 0, // horas por período para bater a meta (0 = sem meta de horas)
      logChannelId: null, // vazio = log da FiveM
    },
    recruit: {
      enabled: true,
      panelChannelId: null, // painel com o botão "Fazer alistamento"
      panelText: 'Quer entrar para a facção? Clique abaixo e preencha a sua ficha. A liderança analisa e te avisa por DM.',
      channelId: null, // onde chegam os pedidos (vazio = log da FiveM)
      approverRoles: [], // aprovam além da liderança
      nickname: '{nome} | {id}', // apelido ao aprovar (vazio = não muda)
      giveRoles: [],
      removeRoles: [],
      askPhone: true,
      askRecruiter: true,
      question: '', // pergunta extra (opcional)
      dmMessage: 'Seu alistamento em **{server}** foi aprovado! Bem-vindo(a), {nome}.',
      creditStaff: true, // conta como recrutamento para quem recrutou (ranking da staff)
    },
    adv: {
      roles: [], // cargos ADV 1, ADV 2, ADV 3… (na ordem)
      max: 3, // ao chegar nesse número acontece a punição abaixo
      onMax: 'none', // 'none' | 'strip' (tira os cargos da facção) | 'kick'
      expireDays: 0, // cada advertência some depois de X dias (0 = nunca)
      announceChannelId: null, // vazio = log da FiveM
    },
    actions: {
      enabled: true,
      channelId: null, // vazio = o canal onde usou o /rp acao
      pingRoleId: null,
      defaultSlots: 10,
      reserve: true, // lista de reserva quando as vagas enchem
      creatorRoles: [], // criam ações além da liderança
    },
    orders: {
      enabled: true,
      channelId: null, // vazio = o canal onde usou o /rp encomenda
      deductStock: true, // ao entregar, tira os itens do baú
      creatorRoles: [], // registram encomendas além da liderança
    },
    city: {
      enabled: false,
      address: '', // código do cfx.re (ex.: abc123) ou IP:porta
      connectUrl: '', // link do botão "Conectar" (vazio = cfx.re/join/código)
      channelId: null, // painel que se atualiza sozinho
      title: '',
      image: '',
      showPlayers: true,
      notifyChannelId: null, // avisa quando a cidade cai ou volta (vazio = não avisa)
      pingRoleId: null,
      intervalMinutes: 3,
    },
    // visual de tudo que a FiveM manda: cards V2 (emoji, título, texto, cor, imagem), botões e emojis de status.
    // cor '' = cor do sistema (Cores) · emoji '' = sem emoji · estilo: primary|secondary|success|danger
    look: {
      cards: {
        // os 5 painéis fixos também têm layout (onde vão imagem e botões, rodapé…)
        farm: { emoji: '📦', title: 'Farm da facção', text: '', color: '', image: '', layout: layout() },
        chest: { emoji: '🗄️', title: 'Baú da facção', text: '', color: '', image: '', layout: layout() },
        ponto: { emoji: '⏱️', title: 'Bate-ponto', text: '', color: '', image: '', layout: layout() },
        recruit: { emoji: '📝', title: 'Alistamento', color: '', image: '', layout: layout() }, // texto = recruit.panelText
        city: { emoji: '🌆', text: '', color: '', layout: layout({ imagePos: 'end', buttonPos: 'bottom' }) }, // título e imagem = city.title / city.image
        farmReq: { emoji: '📦', title: 'Entrega de farm', color: '' },
        absence: { emoji: 'bc:time', title: 'Pedido de ausência', color: '' },
        recruitReq: { emoji: '📝', title: 'Pedido de alistamento', color: '' },
        ficha: { emoji: '🪪', title: 'Ficha de', color: '' },
        meta: { emoji: '📦', title: 'Meta de', color: '' },
        action: { emoji: '🎯', color: '' }, // título = nome da ação
        order: { emoji: '🚚', title: 'Encomenda', color: '' },
      },
      buttons: {
        farmReg: { label: 'Registrar farm', emoji: 'bc:plus', style: 'success' },
        farmMeta: { label: 'Minha meta', emoji: 'bc:mov', style: 'secondary' },
        farmAus: { label: 'Justificar ausência', emoji: 'bc:time', style: 'secondary' },
        chestDep: { label: 'Depositar', emoji: '📥', style: 'success' },
        chestRet: { label: 'Retirar', emoji: '📤', style: 'danger' },
        chestHist: { label: 'Movimentações', emoji: 'bc:register', style: 'secondary' },
        pontoStart: { label: 'Iniciar', emoji: '🟢', style: 'success' },
        pontoPause: { label: 'Pausar / Retomar', emoji: '⏸️', style: 'secondary' },
        pontoEnd: { label: 'Encerrar', emoji: '🔴', style: 'danger' },
        pontoMe: { label: 'Minhas horas', emoji: 'bc:time', style: 'secondary' },
        recruit: { label: 'Fazer alistamento', emoji: 'bc:register', style: 'success' },
        approve: { label: 'Aprovar', emoji: 'bc:ok', style: 'success' },
        adjust: { label: 'Ajustar quantidade', emoji: 'bc:edit', style: 'secondary' },
        refuse: { label: 'Recusar', emoji: 'bc:cancel', style: 'danger' },
        advGive: { label: 'Dar advertência', emoji: 'bc:advertence', style: 'danger' },
        advRemove: { label: 'Tirar advertência', emoji: 'bc:ok', style: 'secondary' },
        actJoin: { label: 'Participar', emoji: 'bc:plus', style: 'success' },
        actLeave: { label: 'Sair', emoji: 'bc:cancel', style: 'secondary' },
        actWin: { label: 'Vitória', emoji: '✅', style: 'secondary' },
        actLoss: { label: 'Derrota', emoji: '❌', style: 'secondary' },
        actCancel: { label: 'Cancelar', emoji: '🗑️', style: 'danger' },
        ordMaking: { label: 'Em produção', emoji: '🔨', style: 'secondary' },
        ordReady: { label: 'Pronta', emoji: '📦', style: 'secondary' },
        ordDelivered: { label: 'Entregue', emoji: 'bc:ok', style: 'success' },
        ordCancel: { label: 'Cancelar', emoji: 'bc:cancel', style: 'danger' },
        cityConnect: { label: 'Conectar', emoji: '🎮', style: 'link' },
        cityRefresh: { label: 'Atualizar', emoji: '🔄', style: 'secondary' },
      },
      emojis: {
        trophy: '🏆', medal1: '🥇', medal2: '🥈', medal3: '🥉', goalOk: '✅', low: '⚠️',
        onDuty: '🟢', paused: '⏸️', farmIn: '📦', orderOut: '🚚', adjust: '🛠️', pending: '🕐',
        online: '🟢', offline: '🔴', actions: '🎯',
      },
    },
  },
  // Cidade RP (para quem é dono de cidade FiveM): o servidor conversa com o bot pelo recurso "baicon"
  // (baixado no painel). Quem pode entrar, whitelist com perguntas, banimentos, status ao vivo, horas,
  // logs do servidor e cargos que viram grupos no jogo. Só aparece se o dono do bot liberar no /admin.
  cidade: {
    enabled: true,
    name: '', // nome da cidade (vazio = o nome que o servidor FiveM manda)
    address: '', // código do cfx.re (ex.: abc123) ou IP:porta: botão Conectar e status sem o recurso
    connectUrl: '', // link do botão Conectar (vazio = cfx.re/join/código)
    staffRoles: [], // equipe da cidade: whitelist, banimentos, expulsões, avisos e manutenção (a administração sempre pode)
    logChannelId: null, // log da cidade: whitelist, banimentos, expulsões e manutenção
    access: {
      mode: 'member', // open = todo mundo · member = quem está no Discord · whitelist = aprovados na whitelist · roles = quem tem um dos cargos
      roles: [], // modo roles: cargos que entram
      requireDiscord: true, // precisa estar com o Discord aberto no PC (sem ele o FiveM não manda quem é a pessoa)
      staffBypass: true, // a equipe entra na manutenção e nas vagas reservadas
      maintenance: false,
      maintenanceText: 'A cidade está em manutenção. Volte daqui a pouco!',
      deniedText: 'Você ainda não tem acesso a {cidade}. Faça a whitelist no nosso Discord: {convite}',
      notMemberText: 'Para entrar em {cidade} você precisa estar no nosso Discord: {convite}',
      noDiscordText: 'Abra o Discord no PC antes de entrar em {cidade}. O FiveM precisa dele para saber quem é você.',
      bannedText: 'Você está banido de {cidade}.\nMotivo: {motivo}\nAté: {ate}',
      invite: '', // convite do Discord (aparece para quem foi barrado)
      reservedSlots: 0, // últimas vagas guardadas para os cargos abaixo e a equipe
      reservedRoles: [],
      kickOnLose: true, // perdeu o acesso (tirou o cargo, saiu do Discord, perdeu a whitelist) com a pessoa na cidade: expulsa
      whenOffline: 'allow', // o bot não respondeu na entrada: allow = deixa entrar · deny = barra
      groups: [], // cargo do Discord → grupo no jogo (ACE): [{ roleId, group }]
    },
    status: {
      channelId: null, // painel de status que se atualiza sozinho
      showPlayers: true, // lista quem está na cidade no painel
      notifyChannelId: null, // avisa quando a cidade abre, cai ou entra em manutenção
      pingRoleId: null,
      voiceChannelId: null, // canal de voz que vira contador
      voiceName: '🟢 Cidade: {online}/{max}',
      voiceOffline: '🔴 Cidade offline',
      intervalMinutes: 3, // sem o recurso: de quanto em quanto tempo consulta a lista do FiveM
      restarts: [], // horários de reinício (Brasília), ex.: 06:00 e 18:00
      restartWarn: 10, // avisa X minutos antes (0 = não avisa)
      restartChannelId: null, // vazio = canal de avisos
      restartPing: false,
      restartGame: true, // avisa também dentro do jogo
    },
    whitelist: {
      enabled: true,
      panelChannelId: null, // painel com o botão "Fazer whitelist"
      reviewChannelId: null, // onde a equipe analisa as fichas (vazio = log da cidade)
      reviewerRoles: [], // analisam além da equipe
      mode: 'review', // review = a equipe decide · auto = aprova sozinho com a nota mínima · autoReview = nota mínima vai para a equipe, abaixo é recusado
      minScore: 70, // % de acertos nas perguntas de escolha
      questions: [
        { id: 'nome', label: 'Nome e sobrenome do personagem', type: 'short', placeholder: 'Ex.: João Silva', required: true, min: 3, max: 40, options: [], correct: -1 },
        { id: 'idade', label: 'Sua idade (a real)', type: 'short', placeholder: 'Ex.: 19', required: true, min: 1, max: 3, options: [], correct: -1 },
        { id: 'historia', label: 'História do personagem', type: 'long', placeholder: 'De onde ele veio, o que faz e o que quer na cidade…', required: true, min: 100, max: 1500, options: [], correct: -1 },
        { id: 'rdm', label: 'O que é RDM?', type: 'choice', placeholder: '', required: true, min: 0, max: 0, options: ['Matar alguém sem motivo no RP', 'Atropelar alguém de propósito', 'Usar informação de fora do jogo'], correct: 0 },
        { id: 'vdm', label: 'O que é VDM?', type: 'choice', placeholder: '', required: true, min: 0, max: 0, options: ['Usar o carro como arma, sem motivo', 'Matar alguém sem motivo', 'Sair do personagem'], correct: 0 },
        { id: 'meta', label: 'O que é metagaming?', type: 'choice', placeholder: '', required: true, min: 0, max: 0, options: ['Usar no jogo algo que soube fora dele (live, Discord)', 'Correr muito de carro', 'Ficar parado sem jogar'], correct: 0 },
        { id: 'power', label: 'O que é powergaming?', type: 'choice', placeholder: '', required: true, min: 0, max: 0, options: ['Forçar algo impossível ou não dar chance ao outro', 'Jogar muitas horas seguidas', 'Ter muito dinheiro no jogo'], correct: 0 },
        { id: 'vida', label: 'Te renderam com uma arma. O que você faz?', type: 'choice', placeholder: '', required: true, min: 0, max: 0, options: ['Obedeço e valorizo a vida do personagem', 'Saco a arma e atiro primeiro', 'Saio do jogo'], correct: 0 },
      ],
      cooldownHours: 12, // quem foi recusado espera para tentar de novo
      maxAttempts: 0, // tentativas no total (0 = sem limite)
      giveRoles: [], // cargos ao aprovar (quem tem um deles já conta como aprovado)
      removeRoles: [],
      nickname: '{nome}', // apelido ao aprovar: {nome}, {usuario} ou o código de qualquer pergunta (vazio = não muda)
      dm: true, // avisa por DM quando aprovam ou recusam
      approvedText: 'Sua whitelist em **{cidade}** foi aprovada! Já pode entrar na cidade.',
      refusedText: 'Sua whitelist em **{cidade}** foi recusada.\n**Motivo:** {motivo}\nVocê pode tentar de novo {quando}.',
    },
    players: {
      hours: true, // conta as horas de cada pessoa na cidade (ranking e /cidade jogador)
      rankingSize: 10,
      onlineRoleId: null, // cargo "Na cidade" enquanto a pessoa está no jogo
      joinLeaveChannelId: null, // quem entrou e saiu da cidade
      deniedChannelId: null, // quem foi barrado na entrada (vazio = log da cidade)
    },
    // logs que o servidor manda pelo recurso: exports.baicon:Log('mortes', 'texto', { campo = 'valor' })
    serverLogs: {
      channelId: null, // tipos sem canal próprio vão para cá (vazio = ignora)
      types: [
        { key: 'mortes', name: 'Mortes', channelId: null, emoji: '💀', color: '' },
        { key: 'dinheiro', name: 'Dinheiro', channelId: null, emoji: '💰', color: '' },
        { key: 'admin', name: 'Admin', channelId: null, emoji: '🛡️', color: '' },
      ],
    },
    // visual de tudo que a Cidade RP manda (cards V2, botões e emojis). Cor '' = cor do sistema · emoji '' = sem emoji
    look: {
      cards: {
        status: { emoji: '🌆', title: '', text: '', color: '', image: '', layout: layout({ imagePos: 'end', buttonPos: 'bottom' }) }, // título vazio = nome da cidade
        whitelist: {
          emoji: '📝', title: 'Whitelist', color: '', image: '', layout: layout(),
          text: 'Quer morar na cidade? Clique em **Fazer whitelist** e responda as perguntas. A equipe analisa e te avisa por DM.',
        },
        wlReview: { emoji: '📝', title: 'Nova whitelist', text: '', color: '' },
        wlApproved: { emoji: '✅', title: 'Whitelist aprovada', text: '', color: '' },
        wlRefused: { emoji: '❌', title: 'Whitelist recusada', text: '', color: '' },
        online: { emoji: '🟢', title: 'A cidade está online!', text: 'Pode entrar.', color: '' },
        offline: { emoji: '🔴', title: 'A cidade caiu', text: 'Avisamos quando voltar.', color: '' },
        maintenance: { emoji: '🛠️', title: 'Cidade em manutenção', text: '', color: '' },
        restart: { emoji: '🔄', title: 'Reinício da cidade', text: 'A cidade reinicia {quando}. Guarde o carro e saia em segurança.', color: '' },
        announce: { emoji: '📢', title: 'Aviso da cidade', text: '', color: '' },
        ban: { emoji: '🔨', title: 'Banimento', text: '', color: '' },
        player: { emoji: '🪪', title: 'Jogador', text: '', color: '' },
        ranking: { emoji: '🏆', title: 'Mais horas na cidade', text: '', color: '' },
        join: { emoji: '📥', title: 'Entrou na cidade', text: '', color: '' },
        leave: { emoji: '📤', title: 'Saiu da cidade', text: '', color: '' },
        denied: { emoji: '⛔', title: 'Entrada barrada', text: '', color: '' },
      },
      buttons: {
        connect: { label: 'Conectar', emoji: '🎮', style: 'link' },
        refresh: { label: 'Atualizar', emoji: '🔄', style: 'secondary' },
        players: { label: 'Quem está online', emoji: '👥', style: 'secondary' },
        wlStart: { label: 'Fazer whitelist', emoji: '📝', style: 'success' },
        wlStatus: { label: 'Minha whitelist', emoji: '🔎', style: 'secondary' },
        wlNext: { label: 'Continuar', emoji: '➡️', style: 'primary' },
        approve: { label: 'Aprovar', emoji: 'bc:ok', style: 'success' },
        refuse: { label: 'Recusar', emoji: 'bc:cancel', style: 'danger' },
      },
      emojis: {
        online: '🟢', offline: '🔴', maintenance: '🛠️', players: '👥', hours: '⏱️',
        correct: '✅', wrong: '❌', pending: '🕐', medal1: '🥇', medal2: '🥈', medal3: '🥉',
      },
    },
  },
  featureFlags: {},
};

// Modelos dos itens de listas de objetos (usados para validar o que vem da dashboard)
export const ARRAY_ITEM_TEMPLATES = {
  'draft.pairs': { a: null, b: null },
  'cidade.access.groups': { roleId: null, group: '' },
  // type: short (linha) · long (texto grande) · choice (escolha: options + correct = índice da certa, -1 = sem resposta certa)
  'cidade.whitelist.questions': { id: '', label: '', type: 'short', placeholder: '', required: true, min: 0, max: 0, options: [], correct: -1 },
  'cidade.serverLogs.types': { key: '', name: '', channelId: null, emoji: '', color: '' },
  'economy.jobs': { id: '', name: '', emoji: '', salaryMin: 0, salaryMax: 0, requiredWorks: 0 },
  'economy.store': { id: '', name: '', description: '', roleId: null, price: 0, emoji: '', limit: 0, durationDays: 0, requiredRoleId: null },
  'staff.register.groups': { id: '', name: '', multiple: false, required: false, options: [] },
  'staff.register.groups.options': { label: '', roleId: null, emoji: '' },
  'firstLady.allowedRoles': { roleId: null, limit: 1 },
  'staff.movement.boost.roles': { roleId: null, call: 100, chat: 100, recruit: 100, migrate: 100 },
  'moderation.roleRules': { roleId: null, commands: [], banPerDay: 0, kickPerDay: 0, maxTimeoutMinutes: 0, maxMuteMinutes: 0, maxClear: 0 },
  'tickets.panels': { id: '', name: '', channelId: null, title: '', description: '', image: '', style: 'select', placeholder: '', types: [], layout: { ...PANEL_LAYOUT } },
  'tickets.types': { id: '', name: '', emoji: '', description: '', color: 'secondary', staffRoles: [], categoryId: null, questions: '', welcome: '' },
  'fivem.items': { id: '', name: '', emoji: '', price: 0, alertBelow: 0 },
  'welcome.variants': { text: '' },
  // link: url pronta ou um canal do servidor (vira o link do canal)
  'welcome.buttons': { label: '', emoji: '', url: '', channelId: null },
  'autoclean.rules': {
    id: '', name: '', enabled: true,
    channels: [], // canais (ou categorias: vale para todos os canais dela)
    mode: 'timer', // timer = some X tempo depois · limit = só as últimas N ficam · schedule = limpa tudo de tempos em tempos
    after: 300, // timer: segundos depois de enviada
    keep: 50, // limit: quantas ficam
    scheduleKind: 'every', // schedule: 'every' (a cada X minutos) | 'daily' (em horários fixos)
    every: 360, // minutos
    times: ['04:00'], // horários de Brasília
    days: [], // dias da semana (0 = domingo); vazio = todo dia
    target: 'all', // de quem apaga: all | members | bots
    keepPinned: true,
    keepPanels: true, // mensagens com botões ou menus (painéis de qualquer bot)
    keepMedia: false, // fotos, vídeos e arquivos
    keepBots: [],
    keepRoles: [],
    keepUsers: [],
    history: true, // apaga também o que já estava no canal antes de ligar
    doneMsg: false, // depois de limpar tudo: "🧹 Canal limpo" que some sozinho
    doneSeconds: 10,
    notice: {
      enabled: false,
      title: '🧹 Limpeza automática',
      text: 'Este canal é limpo automaticamente.\nMensagens fixadas não são apagadas.',
      image: '',
      buttonClear: true,
      clearLabel: 'Limpar agora',
      clearEmoji: '🧹',
      buttonMine: true,
      mineLabel: 'Apagar minhas mensagens',
      mineEmoji: '🗑️',
      layout: { ...PANEL_LAYOUT },
    },
  },
  'fivem.farm.roleGoals': { roleId: null, goal: {} },
  'vip.tiers': {
    id: '', name: '', emoji: '', color: '#ffffff', roleId: null, days: 30, createTag: true, createChannel: true, allowGradient: false,
    maxTagMembers: 5, maxChannelMembers: 10, familyCreate: false, familyMax: 0, dailyBonus: 0, perks: '',
    ...VIP_PERMS,
  },
};

export const DEFAULT_MEMBER = {
  wallet: 0,
  bank: 0,
  lastDaily: 0,
  dailyStreak: 0,
  lastWork: 0,
  jobId: null,
  works: 0,
  rep: 0,
  lastRep: 0,
  about: null,
  banGif: null,
  socials: {},
  family: [], // formato antigo (lista do dono) — convertido em famílias na primeira leitura
  familyId: null,
  firstLadies: [],
  firstLadyOf: null,
  vip: null,
  vipTagOf: [],
  insta: { postCount: 0, likesReceived: 0, lastAt: 0, posts: [], followers: [], following: [] },
  goalBase: null, // estatísticas no começo do período de metas { start, messages, voiceSeconds, recmig }
  absence: null, // ausência aprovada { until, reason, by }
  boostCarry: { messages: 0, voiceSeconds: 0, recruits: 0, migrations: 0 }, // fração que sobra do bônus % (150% → 1, 2, 1, 2…)
  // FiveM: ficha do alistamento, advertências e números do período atual (farm, horas de ponto, ações)
  rp: {
    name: '',
    passport: '',
    phone: '',
    recruiterId: null,
    joinedAt: 0,
    advs: [], // [{ at, by, reason, expiresAt }]
    absence: null, // { from, until, reason, by } — a meta diminui pelos dias fora
    week: { start: 0, farm: {}, ponto: 0, actions: 0 },
    totals: { farm: {}, ponto: 0, actions: 0 },
  },
  // Cidade RP: tempo na cidade (segundos) e o último personagem visto
  city: { secs: 0, week: { start: 0, secs: 0 }, sessions: 0, firstSeen: 0, lastSeen: 0, name: '', license: '' },
  stats: {
    messages: 0,
    voiceSeconds: 0,
    registers: 0,
    recruits: 0,
    migrations: 0,
    verifications: 0,
    partnerships: 0,
    bonusPoints: 0,
    movStartedAt: null,
  },
};
