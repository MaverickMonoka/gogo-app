module.exports=async function handler(req,res){
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 res.setHeader('Cache-Control','no-store');
 const bindings=req.cloudflareEnv||{};
 const db=bindings.Gogo;
 const hasBinding=Boolean(db);
 let databaseReachable=false, schemaReady=false;
 if(hasBinding){
  try{
   const probe=await db.prepare('SELECT 1 AS ok').first();
   databaseReachable=probe?.ok===1;
   const schema=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('gogo_orders','gogo_rides','gogo_lodge_partners','gogo_restaurants','gogo_menu_items','gogo_restaurant_orders')").first();
   schemaReady=Number(schema?.n)===6;
  }catch{}
 }
 const ready=databaseReachable&&schemaReady;
 return res.status(ready?200:503).json({service:'gogo',status:ready?'ok':'degraded',orderingConfigured:ready,paymentConfigured:Boolean((bindings.MOBICOM_PAY_URL||process.env.MOBICOM_PAY_URL)&&(bindings.MOBICOM_PAY_API_KEY||process.env.MOBICOM_PAY_API_KEY)),diagnostics:{databaseBindingPresent:hasBinding,databaseReachable,schemaReady,databaseProcessPresent:false,restaurantAdminBindingPresent:Boolean(bindings.GOGO_RESTAURANT_ADMIN_TOKEN),databaseEngine:bindings.GOGO_DATABASE_ENGINE==='turso'?'turso':'d1'},time:new Date().toISOString()});
};
