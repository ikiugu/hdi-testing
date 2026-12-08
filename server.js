'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { getInventory } = require('./inventory');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const MIME_TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

function send(res, status, body, contentType) {
  res.writeHead(status, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return send(res, 405, JSON.stringify({ error: 'Method not allowed' }), 'application/json; charset=utf-8');

  if (url.pathname === '/api/inventory') {
    const filter = url.searchParams.get('lowStockOnly');
    if (filter !== null && filter !== 'true' && filter !== 'false') {
      return send(res, 400, JSON.stringify({ error: 'lowStockOnly must be true or false' }), 'application/json; charset=utf-8');
    }
    const items = getInventory({ lowStockOnly: filter === 'true' });
    return send(res, 200, JSON.stringify({ items, count: items.length }), 'application/json; charset=utf-8');
  }

  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!['index.html', 'styles.css', 'app.js'].includes(file)) {
    return send(res, 404, JSON.stringify({ error: 'Not found' }), 'application/json; charset=utf-8');
  }
  const filePath = path.join(ROOT, file);
  return fs.readFile(filePath, (error, content) => {
    if (error) return send(res, 500, 'Unable to read app asset', 'text/plain; charset=utf-8');
    send(res, 200, content, MIME_TYPES[path.extname(filePath)]);
  });
});

if (require.main === module) {
  const HOST = process.env.RAILWAY_ENVIRONMENT ? '0.0.0.0' : '127.0.0.1';
  server.listen(PORT, HOST, () => console.log(`Inventory demo available on ${HOST}:${PORT}`));
}

module.exports = { server };
