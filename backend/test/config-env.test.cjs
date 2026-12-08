const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const appModule = path.resolve(__dirname, '../dist/app.module.js');
const reflectMetadata = require.resolve('reflect-metadata');

function readLoadedDatabaseUrl(files, processUrl) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barber-config-test-'));
  try {
    for (const [name, value] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), `DATABASE_URL=${value}\n`);
    }
    const env = { ...process.env };
    delete env.DATABASE_URL;
    if (processUrl) env.DATABASE_URL = processUrl;
    return execFileSync(process.execPath, [
      '-r', reflectMetadata,
      '-e', 'require(process.argv[1]); console.log(process.env.DATABASE_URL || "MISSING")',
      appModule,
    ], { cwd: dir, env, encoding: 'utf8' }).trim();
  } finally {
    for (const name of Object.keys(files)) fs.unlinkSync(path.join(dir, name));
    fs.rmdirSync(dir);
  }
}

test('backend loads local configuration, then .env, with process environment taking precedence', () => {
  assert.equal(readLoadedDatabaseUrl({ '.env.local': 'local-url' }), 'local-url');
  assert.equal(readLoadedDatabaseUrl({ '.env': 'default-url' }), 'default-url');
  assert.equal(readLoadedDatabaseUrl({ '.env.local': 'local-url', '.env': 'default-url' }), 'local-url');
  assert.equal(readLoadedDatabaseUrl({ '.env.local': 'local-url', '.env': 'default-url' }, 'process-url'), 'process-url');
  assert.equal(readLoadedDatabaseUrl({}), 'MISSING');
});
