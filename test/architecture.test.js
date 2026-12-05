const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const sourceRoot = path.resolve(__dirname, '../src');
const forbiddenDependencies = {
  domain: ['application', 'infrastructure', 'presentation', 'main'],
  application: ['infrastructure', 'presentation', 'main'],
  infrastructure: ['application', 'presentation', 'main'],
  shared: ['domain', 'application', 'infrastructure', 'presentation', 'main'],
};

test('архитектурные слои не нарушают направление зависимостей', () => {
  const violations = [];

  for (const [layer, forbiddenLayers] of Object.entries(forbiddenDependencies)) {
    const layerDirectory = path.join(sourceRoot, layer);
    for (const file of javascriptFiles(layerDirectory)) {
      const content = fs.readFileSync(file, 'utf8');
      const imports = [...content.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((match) => match[1]);

      for (const importedPath of imports.filter((value) => value.startsWith('.'))) {
        const resolved = path.resolve(path.dirname(file), importedPath);
        const targetLayer = path.relative(sourceRoot, resolved).split(path.sep)[0];
        // Адаптеры реализуют порты приложения, но не зависят от его сервисов/DTO.
        if (layer === 'infrastructure' && resolved.startsWith(path.join(sourceRoot, 'application/ports/'))) continue;
        if (forbiddenLayers.includes(targetLayer)) {
          violations.push(`${path.relative(sourceRoot, file)} -> ${targetLayer}`);
        }
      }
    }
  }

  assert.deepEqual(violations, []);
});

test('прикладной слой не импортирует ORM и не вызывает методы Sequelize-моделей', () => {
  for (const file of javascriptFiles(path.join(sourceRoot, 'application'))) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /require\(['"](?:sequelize|pg)['"]\)/, file);
    assert.doesNotMatch(content, /\.(?:update|destroy|save|reload|findByPk|findAll)\s*\(/, file);
    assert.doesNotMatch(content, /\.get\(\s*\{\s*plain\s*:/, file);
  }
});

function javascriptFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return javascriptFiles(entryPath);
    return entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

