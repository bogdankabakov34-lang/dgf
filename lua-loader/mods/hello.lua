-- hello.lua — простейший мод: приветствие и периодический лог.
-- Показывает базовые возможности API: log() и on_tick().

log("Hello from hello.lua! Мод успешно загружен.")

local timer = 0

on_tick(function(dt)
  timer = timer + dt
  if timer >= 5 then
    timer = 0
    log("hello.lua: tick! Сущностей в мире: " .. entity_count())
  end
end)
