module.exports=async function handler(req,res){
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 res.setHeader('Cache-Control','no-store');
 const bindings=req.cloudflareEnv||{};
 const db=bindings.Gogo;
 const hasBinding=Boolean(db);
 let databaseReachable=false, schemaReady=false, catalogueSchemaReady=false, groceryOrderSchemaReady=false;
 if(hasBinding){
  try{
   const probe=await db.prepare('SELECT 1 AS ok').first();
   databaseReachable=probe?.ok===1;
   const schema=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('gogo_orders','gogo_rides','gogo_lodge_partners','gogo_restaurants','gogo_menu_items','gogo_restaurant_orders')").first();
   schemaReady=Number(schema?.n)===6;
  }catch{}
  if(databaseReachable){
   try{
    await db.prepare('SELECT id,sku,name,description,category,unit,price_cents,image_url,emoji FROM gogo_products WHERE active=1 LIMIT 0').first();
    catalogueSchemaReady=true;
   }catch{}
   try{
    await db.prepare('SELECT id,customer_name,phone,email,address,fulfilment,items,subtotal_cents,delivery_cents,total_cents,status,payment_method,payment_status FROM gogo_orders LIMIT 0').first();
    groceryOrderSchemaReady=true;
   }catch{}
  }
 }
 const ready=databaseReachable&&schemaReady&&catalogueSchemaReady&&groceryOrderSchemaReady;
 const acceptsOrders=ready&&bindings.GOGO_READ_ONLY!==true;
 return res.status(ready?200:503).json({service:'gogo',status:ready?'ok':'degraded',orderingConfigured:acceptsOrders,paymentConfigured:acceptsOrders&&bindings.GOGO_DISABLE_ONLINE_PAYMENT!==true&&Boolean((bindings.MOBICOM_PAY_URL||process.env.MOBICOM_PAY_URL)&&(bindings.MOBICOM_PAY_API_KEY||process.env.MOBICOM_PAY_API_KEY)),diagnostics:{databaseBindingPresent:hasBinding,databaseReachable,schemaReady,catalogueSchemaReady,groceryOrderSchemaReady,databaseProcessPresent:false,restaurantAdminBindingPresent:Boolean(!bindings.GOGO_READ_ONLY&&(bindings.GOGO_RESTAURANT_ADMIN_TOKEN||process.env.GOGO_RESTAURANT_ADMIN_TOKEN)),databaseEngine:bindings.GOGO_DATABASE_ENGINE==='turso'?'turso':'d1'},time:new Date().toISOString()});
};
