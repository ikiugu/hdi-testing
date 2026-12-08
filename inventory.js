"use strict";
const { Pool } = require('pg');
const LOW_STOCK_ITEMS = [
  { id: 'SKU-1001', name: 'A4 Copy Paper', category: 'Office', quantity: 42, reorderLevel: 15, location: 'Shelf A1' },
  { id: 'SKU-1002', name: 'Blue Ballpoint Pens', category: 'Office', quantity: 8, reorderLevel: 20, location: 'Shelf A2' },
  { id: 'SKU-1003', name: 'Desk Organizer', category: 'Office', quantity: 13, reorderLevel: 10, location: 'Shelf A3' },
  { id: 'SKU-2001', name: 'USB-C Cable', category: 'Electronics', quantity: 4, reorderLevel: 12, location: 'Shelf B1' },
  { id: 'SKU-2002', name: 'Wireless Mouse', category: 'Electronics', quantity: 21, reorderLevel: 8, location: 'Shelf B2' },
  { id: 'SKU-3001', name: 'Packing Tape', category: 'Shipping', quantity: 6, reorderLevel: 10, location: 'Shelf C1' },
  { id: 'SKU-3002', name: 'Cardboard Box (Small)', category: 'Shipping', quantity: 35, reorderLevel: 10, location: 'Shelf C2' },
  { id: 'SKU-4001', name: 'Hand Sanitizer', category: 'Supplies', quantity: 0, reorderLevel: 6, location: 'Shelf D1' }
];
class Inventory {
  constructor(options = {}) { this.pool = options.pool || new Pool({ connectionString: options.connectionString || process.env.DATABASE_URL }); }
  async migrateAndSeed() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS products (id text PRIMARY KEY,name text NOT NULL,category text NOT NULL,reorder_level integer NOT NULL CHECK(reorder_level>=0),location text NOT NULL)');
    await this.pool.query("CREATE TABLE IF NOT EXISTS stock_movements(id bigserial PRIMARY KEY,product_id text NOT NULL REFERENCES products(id),kind text NOT NULL CHECK(kind IN ('opening','receipt','withdrawal')),quantity integer NOT NULL CHECK(quantity>0),created_at timestamptz NOT NULL DEFAULT now())");
    const legacy=await this.pool.query("SELECT 1 FROM information_schema.columns WHERE table_name='products' AND column_name='quantity'");
    if(legacy.rowCount){await this.pool.query('BEGIN');try{await this.pool.query("INSERT INTO stock_movements(product_id,kind,quantity) SELECT id,'opening',quantity FROM products WHERE quantity>0 ON CONFLICT DO NOTHING");await this.pool.query('ALTER TABLE products DROP COLUMN quantity');await this.pool.query('COMMIT');}catch(e){await this.pool.query('ROLLBACK');throw e;}}
    else await this.pool.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 0 CHECK(quantity>=0)');
    for(const i of LOW_STOCK_ITEMS){await this.pool.query('INSERT INTO products(id,name,category,reorder_level,location) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',[i.id,i.name,i.category,i.reorderLevel,i.location]);await this.pool.query("INSERT INTO stock_movements(product_id,kind,quantity) SELECT $1,'opening',$2 WHERE $2>0 AND NOT EXISTS(SELECT 1 FROM stock_movements WHERE product_id=$1)",[i.id,i.quantity]);}
  }
  async list(low=false){const {rows}=await this.pool.query("SELECT p.id,p.name,p.category,p.reorder_level AS \"reorderLevel\",p.location,COALESCE(SUM(CASE WHEN m.kind IN ('opening','receipt') THEN m.quantity ELSE -m.quantity END),0)::int AS quantity FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id GROUP BY p.id ORDER BY p.id");const items=rows.map(x=>({...x,quantity:Number(x.quantity),reorderLevel:Number(x.reorderLevel)}));return low?items.filter(x=>x.quantity<=x.reorderLevel):items;}
  async receive(id,quantity){const c=await this.pool.connect();try{await c.query('BEGIN');const p=await c.query('SELECT id FROM products WHERE id=$1 FOR UPDATE',[id]);if(!p.rowCount){await c.query('ROLLBACK');return null;}await c.query("INSERT INTO stock_movements(product_id,kind,quantity) VALUES($1,'receipt',$2)",[id,quantity]);const r=await c.query("SELECT p.id,COALESCE(SUM(CASE WHEN m.kind IN ('opening','receipt') THEN m.quantity ELSE -m.quantity END),0)::int AS quantity FROM products p LEFT JOIN stock_movements m ON m.product_id=p.id WHERE p.id=$1 GROUP BY p.id",[id]);await c.query('COMMIT');return{id:r.rows[0].id,quantity:Number(r.rows[0].quantity)};}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
  close(){return this.pool.end();}
}
module.exports={Inventory};
