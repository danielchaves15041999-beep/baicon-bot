-- Baicon · liga esta cidade ao bot do Discord (painel do site → Cidade RP).
-- Confere quem pode entrar (whitelist, cargos, banimentos, manutenção), manda quem está na cidade a cada
-- 15 segundos (status, horas, contador), aplica os grupos do jogo pelos cargos do Discord e envia os logs.
-- Não precisa mexer aqui: a chave e o endereço ficam no config.lua (gerado pelo painel).

local VERSION = '1.0.0'
local settings = { whenOffline = 'allow', beat = 15 }
local connected = false
local warnedKey = false
local applied = {}  -- [src] = { principal = 'identifier.discord:123', groups = { ['group.x'] = true } }
local pending = {}  -- [discord ou license] = { groups = { ... }, at = os.time() }
local doneIds = {}  -- ações já feitas: vão no próximo batimento para o bot tirar da fila
local seen = {}     -- ações já executadas (não repete se chegar de novo)
local seenCount = 0
local logQueue = {}

local function say(msg)
  print(('^5[baicon]^7 %s'):format(msg))
end

local function debug(msg)
  if Config and Config.Debug then say('^3' .. tostring(msg) .. '^7') end
end

local function ready()
  return type(Config) == 'table' and type(Config.Url) == 'string' and type(Config.Token) == 'string' and Config.Token ~= ''
end

local function request(path, body, cb)
  PerformHttpRequest(Config.Url .. path, function(status, text)
    local data = nil
    if type(text) == 'string' and text ~= '' then
      local ok, decoded = pcall(json.decode, text)
      if ok then data = decoded end
    end
    if status == 401 and not warnedKey then
      warnedKey = true
      say('^1A chave foi recusada.^7 Baixe o recurso de novo no painel do Baicon (Cidade RP → Conexão).')
    end
    if cb then cb(status, data) end
  end, 'POST', json.encode(body or {}), {
    ['Content-Type'] = 'application/json',
    ['Authorization'] = 'Bearer ' .. tostring(Config.Token),
    ['User-Agent'] = 'baicon-fivem/' .. VERSION,
  })
end

-- ── identificadores (o IP nunca é enviado) ──
local function identifiersOf(src)
  local list = {}
  for _, id in ipairs(GetPlayerIdentifiers(src) or {}) do
    if id:sub(1, 3) ~= 'ip:' then list[#list + 1] = id end
  end
  return list
end

local function idOf(src, kind)
  local prefix = kind .. ':'
  for _, id in ipairs(GetPlayerIdentifiers(src) or {}) do
    if id:sub(1, #prefix) == prefix then return id:sub(#prefix + 1) end
  end
  return nil
end

local function maxClients()
  return GetConvarInt('sv_maxclients', 32)
end

local function serverName()
  local name = GetConvar('sv_projectName', '')
  if name == '' then name = GetConvar('sv_hostname', '') end
  return name
end

local function playerList()
  local list = {}
  for _, id in ipairs(GetPlayers()) do
    local src = tonumber(id)
    if src then
      list[#list + 1] = { src = src, name = GetPlayerName(src) or '', ids = identifiersOf(src), ping = GetPlayerPing(src) }
    end
  end
  return list
end

-- ── grupos do jogo (cargo do Discord → add_principal) ──
local function validGroup(name)
  return type(name) == 'string' and #name <= 64 and name:match('^group%.[%w_%.%-]+$') ~= nil
end

local function principalOf(src)
  local discord = idOf(src, 'discord')
  if discord and discord:match('^%d+$') then return 'identifier.discord:' .. discord end
  local license = idOf(src, 'license')
  if license and license:match('^%w+$') then return 'identifier.license:' .. license end
  return nil
end

local function applyGroups(src, add, remove)
  local principal = principalOf(src)
  if not principal then return end
  local a = applied[src]
  if not a then
    a = { principal = principal, groups = {} }
    applied[src] = a
  end
  for _, name in ipairs(type(remove) == 'table' and remove or {}) do
    if validGroup(name) and a.groups[name] then
      ExecuteCommand(('remove_principal %s %s'):format(a.principal, name))
      a.groups[name] = nil
      debug(('grupo %s tirado de %s'):format(name, GetPlayerName(src) or src))
    end
  end
  for _, name in ipairs(type(add) == 'table' and add or {}) do
    if validGroup(name) and not a.groups[name] then
      ExecuteCommand(('add_principal %s %s'):format(a.principal, name))
      a.groups[name] = true
      debug(('grupo %s dado para %s'):format(name, GetPlayerName(src) or src))
    end
  end
end

local function clearGroups(src)
  local a = applied[src]
  if not a then return end
  for name in pairs(a.groups) do
    ExecuteCommand(('remove_principal %s %s'):format(a.principal, name))
  end
  applied[src] = nil
end

-- ── ações que o bot manda (expulsar, avisar, grupos) ──
local function targetsOf(action)
  local out = {}
  local src = tonumber(action.src)
  if src and GetPlayerName(src) then
    local okDiscord = not action.discord or idOf(src, 'discord') == action.discord
    local okLicense = not action.license or idOf(src, 'license') == action.license or idOf(src, 'license2') == action.license
    if okDiscord and okLicense then
      out[1] = src
      return out
    end
  end
  if not action.discord and not action.license then return out end
  for _, id in ipairs(GetPlayers()) do
    local s = tonumber(id)
    if s and ((action.discord and idOf(s, 'discord') == action.discord) or (action.license and idOf(s, 'license') == action.license)) then
      out[#out + 1] = s
    end
  end
  return out
end

local function runAction(action)
  if type(action) ~= 'table' or type(action.id) ~= 'string' then return end
  doneIds[#doneIds + 1] = action.id
  if seen[action.id] then return end
  seen[action.id] = true
  seenCount = seenCount + 1
  if seenCount > 2000 then
    seen = { [action.id] = true }
    seenCount = 1
  end
  local kind = action.type
  if kind == 'kick' then
    for _, src in ipairs(targetsOf(action)) do
      DropPlayer(tostring(src), tostring(action.reason or 'Você foi expulso da cidade.'))
    end
  elseif kind == 'announce' then
    TriggerClientEvent('baicon:announce', -1, tostring(action.title or 'Aviso'), tostring(action.text or ''))
  elseif kind == 'groups' then
    for _, src in ipairs(targetsOf(action)) do
      applyGroups(src, action.add, action.remove)
    end
  end
  -- outros recursos podem reagir: AddEventHandler('baicon:action', function(action) ... end)
  TriggerEvent('baicon:action', action)
end

-- ── conversa com o bot ──
local function hello()
  request('/hello', { version = VERSION, players = playerList(), max = maxClients(), name = serverName(), uptime = GetGameTimer() }, function(status, data)
    if status == 200 and type(data) == 'table' and data.ok then
      connected = true
      if type(data.settings) == 'table' then settings = data.settings end
      say(('^2Conectado ao Baicon^7 (%s).'):format(tostring(data.city or data.guild or '')))
    elseif type(data) == 'table' and data.error then
      say('^1' .. tostring(data.error) .. '^7')
    elseif status ~= 401 then
      say(('^1Não consegui falar com o Baicon (%s).^7 O recurso continua tentando.'):format(tostring(status)))
    end
  end)
end

local function beat()
  local ack = doneIds
  doneIds = {}
  local now = os.time()
  for key, entry in pairs(pending) do
    if now - entry.at > 600 then pending[key] = nil end
  end
  request('/beat', { players = playerList(), max = maxClients(), name = serverName(), version = VERSION, done = ack }, function(status, data)
    if status ~= 200 or type(data) ~= 'table' then
      for _, id in ipairs(ack) do doneIds[#doneIds + 1] = id end
      if connected then say(('^1Sem resposta do Baicon (%s).^7 Tentando de novo…'):format(tostring(status))) end
      connected = false
      return
    end
    if not connected and data.ok then say('^2Conectado ao Baicon.^7') end
    connected = data.ok == true
    if type(data.settings) == 'table' then settings = data.settings end
    if type(data.actions) == 'table' then
      for _, action in ipairs(data.actions) do runAction(action) end
    end
  end)
end

CreateThread(function()
  if not ready() then
    say('^1O config.lua está sem a chave.^7 Baixe o recurso pelo painel do Baicon (Cidade RP → Conexão).')
    return
  end
  Wait(1000)
  hello()
  while true do
    Wait(math.max(5, tonumber(settings.beat) or 15) * 1000)
    beat()
  end
end)

-- logs juntos a cada 2 segundos (um pedido só, mesmo com muitos logs)
CreateThread(function()
  while true do
    Wait(2000)
    if ready() and #logQueue > 0 then
      local items = logQueue
      logQueue = {}
      request('/event', { type = 'logs', items = items })
    end
  end
end)

-- ── entrada na cidade ──
AddEventHandler('playerConnecting', function(name, setKickReason, deferrals)
  if not ready() then return end
  local src = source
  local ids = identifiersOf(src)
  deferrals.defer()
  Wait(0)
  deferrals.update(Config.CheckingText or 'Conferindo seu acesso à cidade…')

  local p = promise.new()
  local finished = false
  request('/connect', { name = name, ids = ids, players = #GetPlayers(), max = maxClients() }, function(status, data)
    if finished then return end
    finished = true
    p:resolve({ status = status, data = data })
  end)
  SetTimeout(10000, function()
    if finished then return end
    finished = true
    p:resolve({ status = 0 })
  end)
  local r = Citizen.Await(p)

  if r.status == 200 and type(r.data) == 'table' then
    if r.data.allow then
      local key = r.data.discord or idOf(src, 'license')
      if key and type(r.data.groups) == 'table' then pending[key] = { groups = r.data.groups, at = os.time() } end
      deferrals.done()
    else
      deferrals.done(tostring(r.data.reason or 'Você não tem acesso a esta cidade.'))
    end
    return
  end
  debug(('entrada de %s sem resposta do Baicon (%s)'):format(tostring(name), tostring(r.status)))
  if settings.whenOffline == 'deny' then
    deferrals.done('Não foi possível conferir seu acesso agora. Tente de novo em instantes.')
  else
    deferrals.done()
  end
end)

AddEventHandler('playerJoining', function()
  if not ready() then return end
  local src = source
  local key = idOf(src, 'discord') or idOf(src, 'license')
  local entry = key and pending[key]
  if entry then
    pending[key] = nil
    applyGroups(src, entry.groups, nil)
  end
  request('/event', { type = 'join', src = src, name = GetPlayerName(src) or '', ids = identifiersOf(src) })
end)

AddEventHandler('playerDropped', function(reason)
  if not ready() then return end
  local src = source
  clearGroups(src)
  request('/event', { type = 'leave', src = src, reason = tostring(reason or '') })
end)

-- ── para os outros recursos da cidade (lado do servidor) ──
local function queueLog(kind, text, fields)
  if #logQueue >= 200 then table.remove(logQueue, 1) end
  logQueue[#logQueue + 1] = { key = tostring(kind or 'geral'), text = tostring(text or ''), fields = type(fields) == 'table' and fields or nil }
end

-- exports.baicon:Log('mortes', 'Fulano matou Ciclano', { arma = 'Pistola', lugar = 'Praça' })
exports('Log', queueLog)
-- TriggerEvent('baicon:log', 'mortes', 'texto', { ... }) também funciona (só no servidor)
AddEventHandler('baicon:log', queueLog)

-- exports.baicon:GetDiscord(source) → ID do Discord da pessoa (ou nil)
exports('GetDiscord', function(src)
  return idOf(src, 'discord')
end)

-- exports.baicon:IsConnected() → o bot está respondendo?
exports('IsConnected', function()
  return connected
end)

-- no console do servidor: baicon
RegisterCommand('baicon', function(src)
  if src ~= 0 then return end
  say(('versão %s · %s · %d jogador(es) · %s'):format(VERSION, connected and 'conectado' or 'sem conexão', #GetPlayers(), tostring(Config and Config.Url)))
end, true)
