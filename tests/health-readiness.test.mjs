import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker.mjs';

const schema = readFileSync(new URL('../migrations/0001_d1_schema.sql', import.meta.url), 'utf8');

const groceryMigration=readFileSync(new URL('../migrations/0002_grocery_catalog.sql',import.meta.url),'utf8');
const recovery=readFileSync(new URL('../ops/repair-missing-grocery-table.sql',import.meta.url),'utf8');
function sqliteBinding(t, { migrated = false } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  if (migrated) db.exec(schema);
  if (migrated === "full") db.exec(groceryMigration);
  return {
    db,
    binding: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return { async first() { return statement.get() ?? null; }, bind(...args) { return { async all() { return {success:true,results:statement.all(...args)}; } }; } };
      }
    }
  };
}

async function health(env = {}) {
  const response = await worker.fetch(new Request('https://gogo.test/api/health'), env);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { response, body: await response.json() };
}

function assertReadiness(result, expected) {
  const { response, body } = result;
  const ready = Boolean(expected.databaseReachable && expected.schemaReady && expected.catalogueSchemaReady && expected.groceryOrderSchemaReady);
  assert.equal(response.status, ready ? 200 : 503);
  assert.equal(body.status, ready ? 'ok' : 'degraded');
  assert.equal(body.orderingConfigured, ready);
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(body.diagnostics[key], value, key);
  }
}

test('Worker health rejects the stale DB binding name', async () => {
  const staleBinding = { prepare() { assert.fail('The stale binding must not be queried'); } };
  assertReadiness(await health({ DB: staleBinding }), {
    databaseBindingPresent: false, databaseReachable: false, schemaReady: false
  });
});

test('Worker health reports a failed D1 query without exposing its error', async () => {
  const binding = { prepare() { return { async first() { throw new Error('private DB error'); } }; } };
  const result = await health({ Gogo: binding });
  assertReadiness(result, {
    databaseBindingPresent: true, databaseReachable: false, schemaReady: false
  });
  assert.doesNotMatch(JSON.stringify(result.body), /private DB error/);
});

test('Worker health reports reachable but unready before the migration', async t => {
  const { binding } = sqliteBinding(t);
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent: true, databaseReachable: true, schemaReady: false
  });
});

test('Worker health rejects the base-only schema and accepts both migrations', async t => {
  const { db, binding } = sqliteBinding(t, { migrated: true });
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent: true, databaseReachable: true, schemaReady: true
  });
  assert.equal((await health({ Gogo: binding })).body.diagnostics.catalogueSchemaReady,false);
  assert.equal((await health({ Gogo: binding })).body.diagnostics.groceryOrderSchemaReady,false);
  db.exec(groceryMigration);
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent:true,databaseReachable:true,schemaReady:true,catalogueSchemaReady:true,groceryOrderSchemaReady:true
  });
  db.exec('DROP TABLE gogo_rides');
  assertReadiness(await health({ Gogo: binding }), {
    databaseBindingPresent:true,databaseReachable:true,schemaReady:false,catalogueSchemaReady:true,groceryOrderSchemaReady:true
  });
});

test('catalogue-only recovery restores products, does not publish sample prices or change orders',async t=>{
 const {db,binding}=sqliteBinding(t,{migrated:true}),env={Gogo:binding};
 const products=()=>worker.fetch(new Request('https://gogo.test/api/products'),env);
 assert.equal((await products()).status,503);
 const orders=db.prepare('PRAGMA table_info(gogo_orders)').all();
 db.exec(recovery);
 assert.deepEqual(await (await products()).json(),{products:[]});
 db.exec("INSERT INTO gogo_products(name,category,unit,price_cents) VALUES('Synthetic','Test','1 unit',100)");
 db.exec(recovery);
 assert.equal((await (await products()).json()).products[0].name,'Synthetic');
 assert.deepEqual(db.prepare('PRAGMA table_info(gogo_orders)').all(),orders);
 assert.equal((await health(env)).body.diagnostics.groceryOrderSchemaReady,false);
});

test('synthetic cash collection uses catalogue price and completes store acceptance and handover', async t=>{
 const {db,binding}=sqliteBinding(t,{migrated:'full'}),env={Gogo:binding,GOGO_MERCHANT_TOKEN:'synthetic-merchant',GOGO_DRIVER_TOKEN:'synthetic-driver'};
 t.after(()=>{delete process.env.GOGO_MERCHANT_TOKEN;delete process.env.GOGO_DRIVER_TOKEN;});
 db.exec("INSERT INTO gogo_products(id,name,category,unit,price_cents) VALUES(99,'Synthetic','Test','1 unit',525)");
 const read=await worker.fetch(new Request('https://gogo.test/api/products'),env);
 assert.equal((await read.json()).products.length,1);
 const order=await worker.fetch(new Request('https://gogo.test/api/create-order',{method:'POST',body:JSON.stringify({customer:'Test',phone:'0821234567',address:'Test only',fulfilment:'Collection',payment_method:'cash_on_delivery',items:[{id:99,q:2,p:0}]})}),env);
 assert.equal(order.status,201);
 const body=await order.json();
 assert.equal(body.order.total_cents,1050);
 assert.equal(body.order.delivery_cents,0);
 assert.equal(db.prepare('SELECT status FROM gogo_orders WHERE id=?').get(body.order.id).status,'placed');
 const ops=(role,token,status)=>worker.fetch(new Request('https://gogo.test/api/operations?role='+role,{
  method:status?'PATCH':'GET',headers:{authorization:'Bearer '+token},body:status?JSON.stringify({id:body.order.id,status}):undefined
 }),env);
 assert.equal((await ops('merchant','wrong','accepted')).status,401);
 assert.equal((await ops('driver',env.GOGO_DRIVER_TOKEN,'accepted')).status,403);
 for(const status of ['accepted','preparing','ready'])assert.equal((await ops('merchant',env.GOGO_MERCHANT_TOKEN,status)).status,200);
 assert.deepEqual(await (await ops('driver',env.GOGO_DRIVER_TOKEN)).json(),{orders:[]});
 assert.equal((await ops('driver',env.GOGO_DRIVER_TOKEN,'out_for_delivery')).status,409);
 assert.equal((await ops('merchant',env.GOGO_MERCHANT_TOKEN,'collected')).status,200);
 assert.equal(db.prepare('SELECT status FROM gogo_orders WHERE id=?').get(body.order.id).status,'collected');
});
