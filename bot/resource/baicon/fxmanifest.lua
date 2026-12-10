fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'baicon'
author 'Baicon'
description 'Liga a cidade ao bot Baicon do Discord: entrada, whitelist, status, horas, grupos e logs.'
version '1.0.0'

-- o config.lua tem a chave da cidade: fica só no servidor (nunca vai para os jogadores)
server_scripts {
  'config.lua',
  'server.lua',
}

client_script 'client.lua'
