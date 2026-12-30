-- cheats.lua — тестовые читы для отладки своей игры.
-- В реальном движке клавиши F1/F2/F3 придут из обработчика ввода.
-- В демо их можно эмулировать из REPL:  press_key("F1")

log("cheats.lua: тестовые читы загружены (F1 — god mode, F2 — скорость, F3 — телепорт)")

on_key("F1", function()
  set_god_mode(not is_god_mode())
end)

local speedIdx = 1
local speeds = { 1, 2, 5 }

on_key("F2", function()
  -- переключаем множитель скорости: x1 -> x2 -> x5 -> x1
  speedIdx = speedIdx % #speeds + 1
  set_speed(speeds[speedIdx])
end)

on_key("F3", function()
  -- телепорт в случайную точку
  local x = math.random(-100, 100)
  local y = math.random(-100, 100)
  teleport(x, y)
end)
