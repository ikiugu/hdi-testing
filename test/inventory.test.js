'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Inventory } = require('../inventory');
const { createServer } = require('../server');

test('inventory API and UI assets', async (t) => {
  const items = [
    { id: 'SKU-1001', name: 'Paper', category: 'Office', quantity: 42, reorderLevel: 15, location: 'A1' },
    { id: 'SKU-1002', name: 'Pens', category: 'Office', quantity: 8, reorderLevel: 20, location: 'A2' },
    { id: 'SKU-1003', name: 'Desk organizer', category: 'Office', quantity: 13, reorderLevel: 10, location: 'A3' },
    { id: 'SKU-2001', name: 'Cable', category: 'Electronics', quantity: 4, reorderLevel: 12, location: 'B1' },
    { id: 'SKU-2002', name: 'Mouse', category: 'Electronics', quantity: 21, reorderLevel: 8, location: 'B2' },
    { id: 'SKU-3001', name: 'Tape', category: 'Shipping', quantity: 6, reorderLevel: 10, location: 'C1' },
    { id: 'SKU-3002', name: 'Box', category: 'Shipping', quantity: 35, reorderLevel: 10, location: 'C2' },
    { id: 'SKU-4001', name: 'Sanitizer', category: 'Supplies', quantity: 0, reorderLevel: 6, location: 'D1' }
  ];
  const inventory = { list: async (low) => low ? items.filter(i => i.quantity <= i.reorderLevel) : items, receive: async () => null, close: async () => {} };
  const server = createServer({ inventory }); server.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  const allResponse = await fetch(`${base}/api/inventory`);
  assert.equal(allResponse.status, 200);
  const all = await allResponse.json();
  assert.equal(all.items.length, 8);
  assert.equal(all.count,8);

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
