-- Avisos da cidade mandados pelo Discord (/cidade anunciar, manutenção e reinícios): chat + notificação.

-- texto em pedaços de até `size` letras (sem cortar acento no meio)
local function chunks(s, size)
  local out, cur, n = {}, {}, 0
  local ok = pcall(function()
    for _, code in utf8.codes(s) do
      cur[#cur + 1] = utf8.char(code)
      n = n + 1
      if n >= size then
        out[#out + 1] = table.concat(cur)
        cur, n = {}, 0
      end
    end
  end)
  if not ok then return { s:sub(1, 90) } end
  if n > 0 then out[#out + 1] = table.concat(cur) end
  return out
end

RegisterNetEvent('baicon:announce', function(title, text)
  title = tostring(title or 'Aviso')
  text = tostring(text or '')
  TriggerEvent('chat:addMessage', { color = { 212, 255, 63 }, multiline = true, args = { title, text } })
  BeginTextCommandThefeedPost('CELL_EMAIL_BCON')
  AddTextComponentSubstringPlayerName(('~y~%s~s~~n~'):format(title))
  for i, part in ipairs(chunks(text, 40)) do
    if i > 8 then break end
    AddTextComponentSubstringPlayerName(part)
  end
  EndTextCommandThefeedPostTicker(false, true)
end)
