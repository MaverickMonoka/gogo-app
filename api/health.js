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
 const settings=req.cloudflareEnv||process.env;
 const paymentConfigured=ready&&settings.GOGO_ONLINE_PAYMENTS_ENABLED==='true'&&Boolean(settings.MOBICOM_PAY_URL&&settings.MOBICOM_PAY_API_KEY&&settings.MOBICOM_PAY_WEBHOOK_SECRET);
 return res.status(ready?200:503).json({service:'gogo',status:ready?'ok':'degraded',orderingConfigured:ready,paymentConfigured,diagnostics:{databaseBindingPresent:hasBinding,databaseReachable,schemaReady,catalogueSchemaReady,groceryOrderSchemaReady,databaseProcessPresent:false,restaurantAdminBindingPresent:Boolean(bindings.GOGO_RESTAURANT_ADMIN_TOKEN),databaseEngine:'d1'},time:new Date().toISOString()});
};
