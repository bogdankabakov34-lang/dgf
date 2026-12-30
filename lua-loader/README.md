# Lua Script Loader

Загрузчик Lua-скриптов (модов) для инди-игры с собственным движком.
Аналог «инжектора/исполнителя», но встроенный в саму игру: движок создаёт
Lua-VM, регистрирует API и выполняет `.lua` файлы из папки `mods/`.

## Запуск

```bash
npm install
npm start
```

При старте все `.lua` файлы из `mods/` загружаются автоматически.
Изменения файлов отслеживаются (hot reload) — правки подхватываются на лету.

## Готовый Windows .exe

Скачать готовую сборку можно с GitHub Release (собирается автоматически
GitHub Actions из `.github/workflows/build-lua-loader-exe.yml`):

https://github.com/bogdankabakov34-lang/dgf/releases/download/lua-loader-v1.0.0/lua-loader.exe

Запуск: откройте `lua-loader.exe` — начнётся REPL (команды ниже).
Если рядом с exe лежит папка `mods/` с `.lua` файлами, загрузятся они
(с hot reload); если папки нет — встроенные примеры модов.

> exe не подписан, SmartScreen может предупредить:
> «Подробнее» → «Выполнить в любом случае».

### Сборка exe самостоятельно

Требуется `@yao-pkg/pkg` (уже в devDependencies):

```bash
npm install
npm run build:win     # dist/lua-loader.exe (Windows x64, Node 20)
npm run build:linux   # dist/lua-loader (Linux x64)
```

В exe встроены примеры модов из `mods/*.lua` (поле `pkg.assets`
в `package.json`), Node.js отдельно не нужен.

Альтернатива — Bun (кросс-компиляция Windows exe из Linux одной командой).
После правок в `mods/` сначала перегенерируйте `embedded-mods.js`:

```bash
node scripts/embed-mods.js
bun build --compile --minify --target=bun-windows-x64 loader.js --outfile dist/lua-loader.exe
```

> Готовый релизный `lua-loader.exe` собран именно так (Bun compile):
> один самодостаточный файл ~156 МБ, рантайм уже внутри, ничего ставить не надо.

## REPL

Команды из stdin выполняются как Lua-код:

```
log("hello")                        — вывести сообщение
press_key("F1")                     — эмулировать нажатие клавиши
spawn_entity("goblin", 10, 20)      — создать сущность
list_entities()                     — список сущностей
mods_loaded()                       — загруженные моды
exit                                — выйти
```

## API для скриптов

| Функция | Что делает |
|---|---|
| `log(msg)` | Сообщение в консоль с именем мода |
| `on_tick(fn)` | `fn(dt)` вызывается каждый тик |
| `on_key(key, fn)` | `fn()` по нажатию клавиши (например `"F1"`) |
| `spawn_entity(name, x, y)` → `id` | Создать сущность |
| `entity_count()` → `number` | Количество сущностей |
| `list_entities()` | Список сущностей в консоль |
| `set_god_mode(bool)` / `is_god_mode()` | Тестовый чит бессмертия |
| `set_speed(multiplier)` | Тестовый чит скорости |
| `teleport(x, y)` / `player_pos()` → `x, y` | Телепорт игрока |
| `load_mod("mods/name.lua")` | Загрузить мод на лету |
| `mods_loaded()` | Список загруженных модов |

Полная Lua-библиотека доступна скриптам (math, string, table и т.д.).

## Примеры модов (`mods/`)

- `hello.lua` — простейший мод: приветствие + лог каждые 5 секунд
- `cheats.lua` — тестовые читы на клавишах F1/F2/F3 (god mode, скорость, телепорт)
- `spawner.lua` — спавнер гоблинов каждые 3 секунды

## Интеграция в свой движок

В `loader.js` объект `game` — заглушка движка. В реальном проекте:

1. Замените функции в `registerApi()` на вызовы настоящего движка
   (реальные сущности, игрок, рендер).
2. Вызывайте `__run_tick(dt)` из своего игрового цикла.
3. Подвесьте свои обработчики клавиш на `press_key(key)`.
4. Для продакшена рассмотрите песочницу: уберите `os/io/package`
   (`lualib.luaL_openlibs` открывает всё) и добавьте лимит времени/памяти.
