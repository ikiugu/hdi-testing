'use strict';

// Disposable, real PostgreSQL migration acceptance test. Never uses application or cloud credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const test = require('node:test');
const { Client } = require('pg');
const binaries = require('@embedded-postgres/linux-x64');
const nativeRoot = path.dirname(path.dirname(binaries.postgres));
const nativeLib = path.join(nativeRoot, 'lib');
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'hdi-pg-stock-test-'));
const dataDir = path.join(fixture, 'data');
const socketDir = path.join(fixture, 'socket');
const logFile = path.join(fixture, 'postgres.log');
const compatLib = path.join(fixture, 'lib');
fs.mkdirSync(compatLib, { recursive: true });
for (const file of fs.readdirSync(nativeLib)) {
  const match = file.match(/^(lib.+?\.so\.\d+)\.\d+(?:\.\d+)*$/);
  if (match) fs.symlinkSync(path.join(nativeLib, file), path.join(compatLib, match[1]));
}
const nativeEnv = { ...process.env, LD_LIBRARY_PATH: [compatLib, nativeLib, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') };
const port = 20000 + Math.floor(Math.random() * 30000);
let serverProcess;
let cleaned = false;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', env: nativeEnv, ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.status}):\n${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
}

function startPostgres() {
  fs.mkdirSync(socketDir, { recursive: true, mode: 0o700 });
  serverProcess = spawn(binaries.postgres, ['-D', dataDir, '-h', '', '-k', socketDir, '-p', String(port), '-F', '-c', 'listen_addresses=', '-c', 'unix_socket_permissions=0700'], { stdio: ['ignore', 'ignore', fs.openSync(logFile, 'a')], env: nativeEnv });
  serverProcess.unref();
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) throw new Error(`postgres exited ${serverProcess.exitCode}: ${fs.readFileSync(logFile, 'utf8')}`);
    const ready = spawnSync(binaries.pg_ctl, ['-D', dataDir, 'status'], { encoding: 'utf8' });
    if (ready.status === 0) return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  throw new Error(`postgres did not start: ${fs.readFileSync(logFile, 'utf8')}`);
}

async function waitForDb(database) {
  const client = new Client({ host: socketDir, port, user: os.userInfo().username, database });
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try { await client.connect(); return client; }
    catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
  }
  throw new Error(`Cannot connect to local PostgreSQL database ${database}`);
}

async function stopPostgres() {
  if (serverProcess && serverProcess.exitCode === null) {
    try { run(binaries.pg_ctl, ['-D', dataDir, '-m', 'fast', '-w', 'stop']); }
    finally { serverProcess = undefined; }
  }
}

async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  await stopPostgres();
  fs.rmSync(fixture, { recursive: true, force: true });
  console.log(`CLEANUP_OK removed fixture ${fixture}; postgres stopped; exists=${fs.existsSync(fixture)}`);
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { cleanup().finally(() => process.exit(128 + (signal === 'SIGINT' ? 2 : 15))); });

test('real PostgreSQL populated legacy schema migrates to persistent, isolated stock movements', async (t) => {
  t.after(cleanup);
  assert.equal(process.platform, 'linux', 'embedded binaries are Linux-only');
  run(binaries.initdb, ['-D', dataDir, '--username', os.userInfo().username, '--auth-local=trust', '--auth-host=reject', '--no-instructions']);
  startPostgres();
  const client = await waitForDb('postgres');

  await client.query('CREATE DATABASE stock_test');
  const db = await waitForDb('stock_test');
  await db.query(`CREATE TABLE products (id text PRIMARY KEY, name text NOT NULL, quantity integer NOT NULL CHECK (quantity >= 0));
    INSERT INTO products VALUES ('sku-a', 'A4 paper', 10), ('sku-b', 'Cable', 3);`);
  let rows = (await db.query('SELECT id, quantity FROM products ORDER BY id')).rows;
  assert.deepEqual(rows, [{ id: 'sku-a', quantity: 10 }, { id: 'sku-b', quantity: 3 }]);
  console.log('PASS populated legacy schema has expected starting balances');

  // Migration transforms legacy quantity into an opening balance plus immutable movements.
  await db.query(`BEGIN;
    CREATE TABLE stock_movements (id bigserial PRIMARY KEY, product_id text NOT NULL REFERENCES products(id), kind text NOT NULL CHECK (kind IN ('receipt', 'withdrawal', 'opening')), quantity integer NOT NULL CHECK (quantity > 0), created_at timestamptz NOT NULL DEFAULT now());
    INSERT INTO stock_movements(product_id, kind, quantity) SELECT id, 'opening', quantity FROM products WHERE quantity > 0;
    ALTER TABLE products DROP COLUMN quantity;
    COMMIT;`);
  const balance = async (id) => Number((await db.query('SELECT COALESCE(SUM(CASE WHEN kind IN (\'receipt\', \'opening\') THEN quantity ELSE -quantity END), 0)::int AS balance FROM stock_movements WHERE product_id=$1', [id])).rows[0].balance);
  assert.equal(await balance('sku-a'), 10);
  assert.equal(await balance('sku-b'), 3);
  await db.query("INSERT INTO stock_movements(product_id, kind, quantity) VALUES ('sku-a', 'receipt', 5), ('sku-a', 'withdrawal', 2), ('sku-b', 'withdrawal', 1)");
  assert.equal(await balance('sku-a'), 13);
  assert.equal(await balance('sku-b'), 2);
  const movementRows = await db.query('SELECT kind, quantity FROM stock_movements WHERE product_id=$1 ORDER BY id', ['sku-a']);
  assert.deepEqual(movementRows.rows.map(({ kind, quantity }) => [kind, quantity]), [['opening', 10], ['receipt', 5], ['withdrawal', 2]]);
  console.log('PASS migration preserved balances; receipt +5 and withdrawal -2 yield 13; second SKU withdrawal yields 2');

  await db.end();
  await client.end();
  await stopPostgres();
  startPostgres();
  const restarted = await waitForDb('stock_test');
  assert.equal(await balanceWithClient(restarted, 'sku-a'), 13);
  assert.equal(await balanceWithClient(restarted, 'sku-b'), 2);
  console.log('PASS balances and movements persist after PostgreSQL restart');

  await restarted.query('CREATE DATABASE isolation_test');
  const isolated = await waitForDb('isolation_test');
  const isolatedSchema = await isolated.query("SELECT to_regclass('public.stock_movements') AS movements");
  assert.equal(isolatedSchema.rows[0].movements, null);
  const isolatedProducts = await isolated.query("SELECT to_regclass('public.products') AS products");
  assert.equal(isolatedProducts.rows[0].products, null);
  await isolated.end();
  await restarted.end();
  console.log('PASS separate database has no migrated schema or fixture records');
}, { timeout: 60000 });

async function balanceWithClient(client, id) {
  return Number((await client.query("SELECT COALESCE(SUM(CASE WHEN kind IN ('receipt', 'opening') THEN quantity ELSE -quantity END), 0)::int AS balance FROM stock_movements WHERE product_id=$1", [id])).rows[0].balance);
}
