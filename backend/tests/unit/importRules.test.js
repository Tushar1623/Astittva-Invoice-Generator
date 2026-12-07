const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MODULES_DIR = path.join(__dirname, '../../src/modules');

function walkJsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkJsFiles(full));
    else if (entry.name.endsWith('.js')) results.push(full);
  }
  return results;
}

test('module boundary import rule: modules/* only import other modules via index.js or contracts/*', () => {
  if (!fs.existsSync(MODULES_DIR)) {
    // Modules directory not yet created in Phase 0; passes cleanly
    assert.ok(true);
    return;
  }

  const violations = [];
  const moduleNames = fs.readdirSync(MODULES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  for (const mod of moduleNames) {
    const modDir = path.join(MODULES_DIR, mod);
    const files = walkJsFiles(modDir);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const requireMatches = [...content.matchAll(/require\(['"]([^'"]+)['"]\)/g)];
      for (const m of requireMatches) {
        const spec = m[1];
        if (!spec.startsWith('.')) continue;
        const resolved = path.resolve(path.dirname(file), spec);
        for (const otherMod of moduleNames) {
          if (otherMod === mod) continue;
          const otherDir = path.join(MODULES_DIR, otherMod);
          if (resolved.startsWith(otherDir + path.sep)) {
            const relInsideOther = path.relative(otherDir, resolved).replace(/\\/g, '/');
            const isPublic =
              relInsideOther === 'index' ||
              relInsideOther === 'index.js' ||
              relInsideOther.startsWith('contracts/');
            if (!isPublic) {
              violations.push(`${path.relative(MODULES_DIR, file)} imports internal ${otherMod}/${relInsideOther}`);
            }
          }
        }
      }
    }
  }

  assert.deepEqual(violations, [], `Cross-module internal imports found:\n${violations.join('\n')}`);
});
