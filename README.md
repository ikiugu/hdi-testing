# Stockroom — Level 1 Inventory Demo

A responsive inventory overview powered by a local HTTP API and clearly labeled, in-memory fake sample data. Nothing connects to real inventory or an external service.

## Run locally

Requires Node.js 18 or newer; no package installation is needed.

```sh
npm start
```

Open http://127.0.0.1:3000. Set `PORT` to use another port. The server listens only on `127.0.0.1`.

## API

`GET /api/inventory` returns all sample products as `{ "items": [...], "count": 8 }`.

`GET /api/inventory?lowStockOnly=true` returns products whose quantity is at or below their reorder level. `lowStockOnly=false` is equivalent to omitting the filter. Other filter values return HTTP 400.

## Checks

```sh
npm test
```

Checks the API shape and contents, low-stock filtering, invalid-filter handling, HTTP method and not-found handling, and HTML/CSS/JavaScript delivery over HTTP.

## Boundaries

This demo is local-only. It contains only fake data, uses no credentials, has no persistence, and does not connect to Railway or any other external service.
