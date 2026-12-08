'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {Inventory}=require('./inventory');
const ROOT=__dirname,PORT=Number(process.env.PORT||3000);
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
function send(res,status,body,type='application/json; charset=utf-8'){res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(body);}
function createServer(options={}){
 const inventory=options.inventory||new Inventory(options);
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/inventory'&&req.method==='GET'){
   const filter=url.searchParams.get('lowStockOnly');if(filter!==null&&!['true','false'].includes(filter))return send(res,400,JSON.stringify({error:'lowStockOnly must be true or false'}));
   try{const items=await inventory.list(filter==='true');return send(res,200,JSON.stringify({items,count:items.length}));}catch{return send(res,500,JSON.stringify({error:'Inventory unavailable'}));}
  }
  const receipt=url.pathname.match(/^\/api\/inventory\/([^/]+)\/receipts$/);
  if(receipt){
   if(req.method!=='POST')return send(res,405,JSON.stringify({error:'Method not allowed'}));
   let raw='',tooLarge=false;req.on('data',chunk=>{raw+=chunk;if(raw.length>1024){tooLarge=true;}});req.on('end',async()=>{
    if(tooLarge)return send(res,413,JSON.stringify({error:'Request body too large'}));
    let body;try{body=JSON.parse(raw);}catch{return send(res,400,JSON.stringify({error:'Invalid JSON'}));}
    if(!body||Array.isArray(body)||Object.keys(body).length!==1||!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>1000000)return send(res,400,JSON.stringify({error:'quantity must be an integer from 1 to 1000000'}));
    let id;try{id=decodeURIComponent(receipt[1]);}catch{return send(res,400,JSON.stringify({error:'Invalid item ID'}));}
    try{const result=await inventory.receive(id,body.quantity);return result?send(res,201,JSON.stringify(result)):send(res,404,JSON.stringify({error:'Inventory item not found'}));}catch{return send(res,500,JSON.stringify({error:'Receipt could not be recorded'}));}
   });return;
  }
  if(req.method!=='GET')return send(res,405,JSON.stringify({error:'Method not allowed'}));
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);if(!['index.html','styles.css','app.js'].includes(file))return send(res,404,JSON.stringify({error:'Not found'}));
  fs.readFile(path.join(ROOT,file),(error,content)=>error?send(res,500,'Unable to read app asset','text/plain; charset=utf-8'):send(res,200,content,MIME[path.extname(file)]));
 });
 server.on('close',()=>{if(!options.inventory)inventory.close().catch(()=>{});});return server;
}
if(require.main===module){const inventory=new Inventory();inventory.migrateAndSeed().then(()=>{const host=process.env.RAILWAY_ENVIRONMENT?'0.0.0.0':'127.0.0.1';const server=createServer({inventory});server.listen(PORT,host,()=>console.log(`Inventory demo available on ${host}:${PORT}`));}).catch(error=>{console.error('Failed to initialize demo inventory:',error.message);process.exitCode=1;});}
module.exports={createServer};
