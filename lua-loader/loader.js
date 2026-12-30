/**
 * lua-script-loader — хост для загрузки Lua-скриптов (модов) в инди-игру.
 *
 * Это аналог "инжектора/исполнителя", но встроенный в саму игру:
 * движок создаёт Lua-VM (fengari), регистрирует API и выполняет .lua файлы
 * из папки mods/. Скрипты могут подписываться на тики, спавнить сущности,
 * включать тестовые читы и т.д.
 *
 * Запуск:  node loader.js
 * REPL:    команды из stdin выполняются как Lua-код.
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');

// --- Пути для node-режима и exe-сборки (pkg / Bun compile) ---
// В exe рядом с файлом может лежать своя папка mods/ — она в приоритете.
// Если её нет, используются встроенные в exe примеры модов.
const IS_EXE = Boolean(process.pkg) || typeof Bun !== 'undefined';
const EXE_DIR = IS_EXE ? path.dirname(process.execPath) : __dirname;

// Встроенные примеры модов (для exe-сборок, где папки mods/ рядом нет).
// Файл генерируется scripts/embed-mods.js из mods/*.lua.
let EMBEDDED_MODS = {};
try {
  EMBEDDED_MODS = require('./embedded-mods.js');
} catch (e) {
  EMBEDDED_MODS = {};
}
const BUNDLED_MODS_DIR = path.join(__dirname, 'mods');
const EXTERNAL_MODS_DIR = path.join(EXE_DIR, 'mods');

function getModsDir() {
  return fs.existsSync(EXTERNAL_MODS_DIR) ? EXTERNAL_MODS_DIR : BUNDLED_MODS_DIR;
}

function resolveModPath(filePath) {
  if (path.isAbsolute(filePath)) return filePath;
  const candidates = [
    path.join(EXE_DIR, filePath),       // рядом с exe / в папке проекта
    path.join(process.cwd(), filePath), // от текущей папки
    path.join(__dirname, filePath),     // встроенные в exe моды
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

const TICK_MS = 100; // 10 тиков в секунду — для демо; в игре используйте свой цикл

// ---------------------------------------------------------------------------
// Состояние "игры" (заглушка движка: в реальном движке это будут настоящие
// сущности, игрок, мир и т.д.)
// ---------------------------------------------------------------------------
const game = {
  entities: [],          // { id, name, x, y }
  nextEntityId: 1,
  player: { x: 0, y: 0 },
  godMode: false,
  speedMultiplier: 1,
  loadedMods: [],        // имена загруженных модов
  currentMod: '(bootstrap)',
};

// ---------------------------------------------------------------------------
// Создание Lua-VM
// ---------------------------------------------------------------------------
const L = lauxlib.luaL_newstate();
lualib.luaL_openlibs(L);

// ---------------------------------------------------------------------------
// API: функции, доступные скриптам из Lua
// ---------------------------------------------------------------------------
function currentModName() {
  lua.lua_getglobal(L, to_luastring('__current_mod'));
  const mod = to_jsstring(lua.lua_tostring(L, -1)) || game.currentMod;
  lua.lua_pop(L, 1);
  return mod;
}

function registerApi() {
  // log(msg) — вывести сообщение в консоль с именем текущего мода
  lua.lua_pushjsfunction(L, (L) => {
    const msg = to_jsstring(lua.lua_tostring(L, 1));
    console.log(`[${currentModName()}] ${msg}`);
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('log'));

  // spawn_entity(name, x, y) -> id
  lua.lua_pushjsfunction(L, (L) => {
    const name = to_jsstring(lua.lua_tostring(L, 1));
    const x = lua.lua_tonumber(L, 2) || 0;
    const y = lua.lua_tonumber(L, 3) || 0;
    const id = game.nextEntityId++;
    game.entities.push({ id, name, x, y });
    console.log(`[${currentModName()}] spawned entity #${id} "${name}" at (${x}, ${y})`);
    lua.lua_pushnumber(L, id);
    return 1;
  });
  lua.lua_setglobal(L, to_luastring('spawn_entity'));

  // entity_count() -> number
  lua.lua_pushjsfunction(L, (L) => {
    lua.lua_pushnumber(L, game.entities.length);
    return 1;
  });
  lua.lua_setglobal(L, to_luastring('entity_count'));

  // list_entities() — вывести список сущностей в консоль
  lua.lua_pushjsfunction(L, (L) => {
    if (game.entities.length === 0) {
      console.log('[engine] no entities');
    } else {
      for (const e of game.entities) {
        console.log(`[engine] #${e.id} "${e.name}" at (${e.x}, ${e.y})`);
      }
    }
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('list_entities'));

  // --- Тестовые читы (для отладки своей игры) ---
  lua.lua_pushjsfunction(L, (L) => {
    game.godMode = lua.lua_toboolean(L, 1) !== 0;
    console.log(`[engine] god mode: ${game.godMode ? 'ON' : 'OFF'}`);
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('set_god_mode'));

  lua.lua_pushjsfunction(L, (L) => {
    lua.lua_pushboolean(L, game.godMode ? 1 : 0);
    return 1;
  });
  lua.lua_setglobal(L, to_luastring('is_god_mode'));

  lua.lua_pushjsfunction(L, (L) => {
    game.speedMultiplier = lua.lua_tonumber(L, 1) || 1;
    console.log(`[engine] speed multiplier: x${game.speedMultiplier}`);
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('set_speed'));

  // teleport(x, y) — переместить игрока
  lua.lua_pushjsfunction(L, (L) => {
    game.player.x = lua.lua_tonumber(L, 1) || 0;
    game.player.y = lua.lua_tonumber(L, 2) || 0;
    console.log(`[engine] player teleported to (${game.player.x}, ${game.player.y})`);
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('teleport'));

  // player_pos() -> x, y
  lua.lua_pushjsfunction(L, (L) => {
    lua.lua_pushnumber(L, game.player.x);
    lua.lua_pushnumber(L, game.player.y);
    return 2;
  });
  lua.lua_setglobal(L, to_luastring('player_pos'));

  // load_mod("path/to/mod.lua") — загрузить мод на лету (hot load)
  lua.lua_pushjsfunction(L, (L) => {
    const file = to_jsstring(lua.lua_tostring(L, 1));
    loadMod(file);
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('load_mod'));

  // mods_loaded() — вывести список загруженных модов
  lua.lua_pushjsfunction(L, (L) => {
    console.log('[engine] loaded mods: ' + (game.loadedMods.join(', ') || '(none)'));
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('mods_loaded'));
}

// ---------------------------------------------------------------------------
// Bootstrap Lua-код: система колбэков (тики, клавиши)
// ---------------------------------------------------------------------------
const BOOTSTRAP = `
  __callbacks = { tick = {}, key = {} }
  __current_mod = "(bootstrap)"

  -- on_tick(fn): fn(dt) вызывается каждый кадр/тик
  function on_tick(fn)
    table.insert(__callbacks.tick, { fn = fn, mod = __current_mod })
  end

  -- on_key("F1", fn): fn() вызывается при нажатии клавиши.
  -- В реальном движке сюда придёт обработчик ввода; в демо — через REPL: press_key("F1")
  function on_key(key, fn)
    __callbacks.key[key] = { fn = fn, mod = __current_mod }
  end

  function press_key(key)
    local cb = __callbacks.key[key]
    if cb then
      __current_mod = cb.mod
      local ok, err = pcall(cb.fn)
      if not ok then print("[key error] " .. tostring(err)) end
    else
      print("[engine] no handler for key " .. key)
    end
  end

  function __run_tick(dt)
    for _, cb in ipairs(__callbacks.tick) do
      __current_mod = cb.mod
      local ok, err = pcall(cb.fn, dt)
      if not ok then print("[tick error] " .. tostring(err)) end
    end
  end
`;

function runLuaString(code) {
  const status = lauxlib.luaL_dostring(L, to_luastring(code));
  if (status !== lua.LUA_OK) {
    const err = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_pop(L, 1);
    return err;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Загрузка модов
// ---------------------------------------------------------------------------
function loadModFromCode(modName, code) {
  const prevMod = game.currentMod;
  game.currentMod = modName;
  lua.lua_pushstring(L, to_luastring(game.currentMod));
  lua.lua_setglobal(L, to_luastring('__current_mod'));

  const loadStatus = lauxlib.luaL_loadstring(L, to_luastring(code));
  if (loadStatus !== lua.LUA_OK) {
    console.error(`[loader] ${game.currentMod}: ${to_jsstring(lua.lua_tostring(L, -1))}`);
    lua.lua_pop(L, 1);
    game.currentMod = prevMod;
    return false;
  }

  const callStatus = lua.lua_pcall(L, 0, 0, 0);
  if (callStatus !== lua.LUA_OK) {
    console.error(`[loader] ${game.currentMod}: ${to_jsstring(lua.lua_tostring(L, -1))}`);
    lua.lua_pop(L, 1);
    game.currentMod = prevMod;
    return false;
  }

  if (!game.loadedMods.includes(game.currentMod)) {
    game.loadedMods.push(game.currentMod);
  }
  console.log(`[loader] loaded mod: ${game.currentMod}`);
  game.currentMod = prevMod;
  return true;
}

function loadMod(filePath) {
  const abs = resolveModPath(filePath);
  if (fs.existsSync(abs)) {
    return loadModFromCode(path.basename(abs), fs.readFileSync(abs, 'utf8'));
  }
  // Файла на диске нет (чистый exe без папки mods/) — встроенный мод?
  const embeddedCode = EMBEDDED_MODS[path.basename(filePath)];
  if (embeddedCode !== undefined) {
    return loadModFromCode(path.basename(filePath), embeddedCode);
  }
  console.error(`[loader] mod not found: ${filePath}`);
  return false;
}

function loadAllMods() {
  const modsDir = getModsDir();
  if (!fs.existsSync(modsDir)) {
    // Папки mods/ нет (exe без внешних модов) — встроенные примеры
    const embeddedNames = Object.keys(EMBEDDED_MODS).sort();
    if (embeddedNames.length > 0) {
      for (const name of embeddedNames) {
        loadMod(name);
      }
      return;
    }
    console.log('[loader] mods/ folder not found, nothing to load');
    return;
  }
  const files = fs.readdirSync(modsDir)
    .filter((f) => f.endsWith('.lua'))
    .sort();
  if (files.length === 0) {
    console.log('[loader] no .lua mods in mods/');
    return;
  }
  for (const f of files) {
    loadMod(path.join(modsDir, f));
  }
}

// ---------------------------------------------------------------------------
// Hot reload: следим за папкой mods/, перезагружаем изменённые файлы
// ---------------------------------------------------------------------------
function watchMods() {
  // Hot reload работает только для внешней папки mods/ рядом с exe;
  // встроенные в exe моды изменить на лету нельзя — это нормально.
  if (!fs.existsSync(EXTERNAL_MODS_DIR)) return;
  fs.watch(EXTERNAL_MODS_DIR, (event, filename) => {
    if (filename && filename.endsWith('.lua')) {
      console.log(`[loader] change detected: ${filename}, reloading...`);
      loadMod(path.join(EXTERNAL_MODS_DIR, filename));
    }
  });
}

// ---------------------------------------------------------------------------
// REPL: команды из stdin выполняются как Lua-код
// ---------------------------------------------------------------------------
function startRepl() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\nREPL готов. Примеры:');
  console.log('  log("hello")            — вывести сообщение');
  console.log('  press_key("F1")         — эмулировать нажатие клавиши');
  console.log('  spawn_entity("goblin", 10, 20)');
  console.log('  list_entities()         — список сущностей');
  console.log('  mods_loaded()           — загруженные моды');
  console.log('  help                    — список команд REPL');
  console.log('  exit                    — выйти\n');

  rl.on('line', (line) => {
    const cmd = line.trim();
    if (!cmd) return;
    if (cmd === 'exit' || cmd === 'quit') {
      rl.close();
      process.exit(0);
    }
    if (cmd === 'help') {
      console.log('Команды REPL: exit, help. Всё остальное — Lua-код (см. примеры выше).');
      return;
    }
    lua.lua_pushstring(L, to_luastring('(repl)'));
    lua.lua_setglobal(L, to_luastring('__current_mod'));
    const err = runLuaString(cmd);
    if (err) console.error(`[repl] ${err}`);
  });
}

// ---------------------------------------------------------------------------
// Старт
// ---------------------------------------------------------------------------
function main() {
  console.log('=== Lua Script Loader ===\n');

  registerApi();
  const bootErr = runLuaString(BOOTSTRAP);
  if (bootErr) {
    console.error('[loader] bootstrap failed:', bootErr);
    process.exit(1);
  }

  loadAllMods();
  watchMods();

  // Игровой цикл: вызываем __run_tick(dt) каждые TICK_MS
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = (now - last) / 1000;
    last = now;
    runLuaString(`__run_tick(${dt})`);
  }, TICK_MS);

  startRepl();
}

main();
