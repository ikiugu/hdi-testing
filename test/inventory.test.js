'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { server } = require('../server');

test('inventory API and UI assets', async (t) => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const allResponse = await fetch(`${base}/api/inventory`);
  assert.equal(allResponse.status, 200);
  const all = await allResponse.json();
  assert.equal(all.count, 8);
  assert.equal(all.items.length, 8);
  assert.ok(all.items.every((item) => item.id && item.name && item.category && Number.isInteger(item.quantity) && Number.isInteger(item.reorderLevel) && item.location));

  const filteredResponse = await fetch(`${base}/api/inventory?lowStockOnly=true`);
  assert.equal(filteredResponse.status, 200);
  const filtered = await filteredResponse.json();
  assert.equal(filtered.count, 4);
  assert.ok(filtered.items.every((item) => item.quantity <= item.reorderLevel));
  assert.deepEqual(filtered.items.map((item) => item.id), ['SKU-1002', 'SKU-2001', 'SKU-3001', 'SKU-4001']);

  const unfilteredResponse = await fetch(`${base}/api/inventory?lowStockOnly=false`);
  assert.equal((await unfilteredResponse.json()).count, all.count);
  const invalidFilter = await fetch(`${base}/api/inventory?lowStockOnly=yes`);
  assert.equal(invalidFilter.status, 400);
  const missingAsset = await fetch(`${base}/not-found.js`);
  assert.equal(missingAsset.status, 404);
  const post = await fetch(`${base}/api/inventory`, { method: 'POST' });
  assert.equal(post.status, 405);

  for (const [asset, contentType, marker] of [
    ['/', 'text/html', 'Low stock only'],
    ['/styles.css', 'text/css', '.stats-grid'],
    ['/app.js', 'text/javascript', "fetch(`/api/inventory?lowStockOnly=${filter.checked}`)"]
  ]) {
    const response = await fetch(`${base}${asset}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), new RegExp(contentType));
    assert.ok((await response.text()).includes(marker), `${asset} should include ${marker}`);
  }
});
