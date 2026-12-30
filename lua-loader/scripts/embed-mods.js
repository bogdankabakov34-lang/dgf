/**
 * Генерирует embedded-mods.js из mods/*.lua — встроенные примеры модов
 * для exe-сборок (Bun compile / pkg), где папки mods/ рядом может не быть.
 *
 * Запуск:  node scripts/embed-mods.js
 * Перезапускайте после изменения файлов в mods/.
 */
const fs = require('fs');
const path = require('path');

const modsDir = path.join(__dirname, '..', 'mods');
const outFile = path.join(__dirname, '..', 'embedded-mods.js');

const mods = {};
for (const file of fs.readdirSync(modsDir).filter((f) => f.endsWith('.lua')).sort()) {
  mods[file] = fs.readFileSync(path.join(modsDir, file), 'utf8');
}

const content =
  '// Автогенерация из mods/*.lua скриптом scripts/embed-mods.js — не править вручную.\n' +
  'module.exports = ' + JSON.stringify(mods, null, 2) + ';\n';

fs.writeFileSync(outFile, content);
console.log(`embedded-mods.js: ${Object.keys(mods).length} мод(ов) -> ${outFile}`);
