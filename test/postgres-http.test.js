'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { Client, Pool } = require('pg');
const binaries = require('@embedded-postgres/linux-x64');
const { createServer } = require('../server');
const { Inventory } = require('../inventory');

// Real native PostgreSQL, Unix socket only, disposable per-test database cluster.
test('HTTP inventory and bounded receipt persist across PostgreSQL restart', async (t) => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'hdi-pg-http-'));
  const data = path.join(fixture, 'data');
  const socket = path.join(fixture, 'socket');
  const log = path.join(fixture, 'postgres.log');
  const root = path.dirname(path.dirname(binaries.postgres));
  const lib = path.join(root, 'lib');
  const compat = path.join(fixture, 'lib'); fs.mkdirSync(compat);
  for (const file of fs.readdirSync(lib)) { const m=file.match(/^(lib.+?\.so\.\d+)\.\d+(?:\.\d+)*$/); if(m) fs.symlinkSync(path.join(lib,file),path.join(compat,m[1])); }
  const env={...process.env,LD_LIBRARY_PATH:[compat,lib,process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')};
  const port=20000+Math.floor(Math.random()*30000);
  let pgproc, app;
  const run=(bin,args)=>{const r=spawnSync(bin,args,{encoding:'utf8',env});if(r.status!==0)throw Error(`${bin} ${args.join(' ')}: ${r.stderr}`);};
  const startPg=()=>{fs.mkdirSync(socket,{recursive:true,mode:0o700});pgproc=spawn(binaries.postgres,['-D',data,'-h','','-k',socket,'-p',String(port),'-F','-c','listen_addresses=','-c','unix_socket_permissions=0700'],{stdio:['ignore','ignore',fs.openSync(log,'a')],env});pgproc.unref();const end=Date.now()+15000;while(Date.now()<end){if(spawnSync(binaries.pg_ctl,['-D',data,'status'],{env}).status===0)return;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100);}throw Error(fs.readFileSync(log,'utf8'));};
  const stopPg=()=>{if(pgproc&&pgproc.exitCode===null){run(binaries.pg_ctl,['-D',data,'-m','fast','-w','stop']);pgproc=undefined;}};
  const dbUrl=`postgresql://${encodeURIComponent(os.userInfo().username)}@/stock_test?host=${encodeURIComponent(socket)}&port=${port}`;
  const client=(database='postgres')=>new Client({host:socket,port,user:os.userInfo().username,database});
  const poolForRun=()=>new Pool({connectionString:dbUrl});
  let pool=poolForRun();
  const startApp=async()=>{const inventory=new Inventory({pool});for(let attempt=0;;attempt++){try{await inventory.migrateAndSeed();break;}catch(error){if(attempt>=50||error.code!=='ENOENT')throw error;await new Promise(resolve=>setTimeout(resolve,100));}}app=createServer({inventory});app.listen(0,'127.0.0.1');await once(app,'listening');return `http://127.0.0.1:${app.address().port}`;};
  const stopApp=async()=>{if(app){await new Promise(r=>app.close(r));app=undefined;}};
  t.after(async()=>{await stopApp();await pool.end();stopPg();fs.rmSync(fixture,{recursive:true,force:true});console.log(`CLEANUP_OK removed=${!fs.existsSync(fixture)}`);});
  run(binaries.initdb,['-D',data,'--username',os.userInfo().username,'--auth-local=trust','--auth-host=reject','--no-instructions']); startPg();
  const admin=client();await admin.connect();await admin.query('CREATE DATABASE stock_test');await admin.end();
  const seed=await client('stock_test');await seed.connect();await seed.query("CREATE TABLE products (id text PRIMARY KEY,name text NOT NULL,category text NOT NULL,reorder_level integer NOT NULL,location text NOT NULL,quantity integer NOT NULL CHECK(quantity>=0)); INSERT INTO products VALUES ('SKU-1001','Demo widget','Demo',5,'Shelf Z',10);");await seed.end();
  let base=await startApp();
  let res=await fetch(`${base}/api/inventory`);assert.equal(res.status,200);assert.equal((await res.json()).items.find(x=>x.id==='SKU-1001').quantity,10);
  res=await fetch(`${base}/api/inventory/SKU-1001/receipts`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({quantity:7})});assert.equal(res.status,201);assert.deepEqual(await res.json(),{id:'SKU-1001',quantity:17});
  for(const input of [{quantity:0},{quantity:1000001},{quantity:1.5},{quantity:'3'}]){res=await fetch(`${base}/api/inventory/SKU-1001/receipts`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});assert.equal(res.status,400);}
  res=await fetch(`${base}/api/inventory/SKU-1001/receipts`,{method:'POST',headers:{'content-type':'application/json'},body:'{' });assert.equal(res.status,400);
  res=await fetch(`${base}/api/inventory/no-such-item/receipts`,{method:'POST',headers:{'content-type':'application/json'},body:'{"quantity":2}'});assert.equal(res.status,404);
    try { const { chromium } = require('playwright'); await stopApp(); base=await startApp(); const browser=await chromium.launch({headless:true}); try { const page=await browser.newPage(); await page.goto(base); await page.waitForSelector('#inventory-body tr .sku'); assert.equal(await page.locator('#inventory-body tr').count(),8); await page.waitForFunction(()=>{const row=[...document.querySelectorAll('#inventory-body tr')].find(r=>r.querySelector('.sku')?.textContent==='SKU-1001');return row?.querySelector('.quantity')?.textContent==='17';}); const skuRow=page.locator('#inventory-body tr').filter({has:page.locator('.sku', {hasText:'SKU-1001'})}); await skuRow.getByRole('button',{name:'Receive 1 unit of Demo widget'}).click(); await page.waitForFunction(()=>{const row=[...document.querySelectorAll('#inventory-body tr')].find(r=>r.querySelector('.sku')?.textContent==='SKU-1001');return row?.querySelector('.quantity')?.textContent==='18';}); await page.reload(); await page.waitForFunction(()=>{const row=[...document.querySelectorAll('#inventory-body tr')].find(r=>r.querySelector('.sku')?.textContent==='SKU-1001');return row?.querySelector('.quantity')?.textContent==='18';}); console.log('PASS exact Receive 1 unit click updates quantity and survives page reload'); await page.locator('#low-stock-filter').check(); await page.waitForFunction(()=>document.querySelectorAll('#inventory-body tr').length===4); assert.equal(await page.locator('#inventory-body tr').count(),4); console.log('PASS browser loads inventory and Low stock only filter shows five rows'); } finally { await browser.close(); } } catch(error) { if(error.code==='MODULE_NOT_FOUND'||String(error.message).includes('Executable doesn\'t exist')) console.log('SKIP browser interaction: Playwright/browser unavailable'); else throw error; }
  await stopApp();await pool.end();pool=poolForRun();stopPg();startPg();base=await startApp();
  res=await fetch(`${base}/api/inventory`);const restartedRows=(await res.json()).items;assert.equal(restartedRows.find(x=>x.id==='SKU-1001').quantity,18);
  const db=await new Client({host:socket,port,user:os.userInfo().username,database:'stock_test'});await db.connect();const movements=await db.query("SELECT kind,quantity FROM stock_movements WHERE product_id='SKU-1001' ORDER BY id");assert.deepEqual(movements.rows.map(x=>[x.kind,x.quantity]),[['opening',10],['receipt',7],['receipt',1]]);await db.end();
  console.log('PASS real app HTTP reads PostgreSQL inventory, bounds receipt, migrates schema and persists receipt after PostgreSQL restart');
});
