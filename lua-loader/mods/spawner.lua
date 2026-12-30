-- spawner.lua — спавнер сущностей: каждые 3 секунды создаёт гоблина
-- в случайной позиции. Демонстрирует spawn_entity() и работу с состоянием.

log("spawner.lua: спавнер запущен")

local timer = 0
local spawned = 0

on_tick(function(dt)
  timer = timer + dt
  if timer >= 3 then
    timer = 0
    spawned = spawned + 1
    local x = math.random(-50, 50)
    local y = math.random(-50, 50)
    spawn_entity("goblin_" .. spawned, x, y)
  end
end)
