module.exports=async function handler(req,res){
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 res.setHeader('Cache-Control','no-store');
 const bindings=req.cloudflareEnv||{};
 const hasBinding=Boolean(bindings.Gogo);
 const hasProcess=false;
 let databaseReachable=false;
 if(hasBinding){try{const result=await bindings.Gogo.prepare('SELECT 1 AS ready').first();databaseReachable=result?.ready===1}catch{}}
 return res.status(databaseReachable?200:503).json({service:'gogo',status:databaseReachable?'ok':'degraded',orderingConfigured:databaseReachable,paymentConfigured:Boolean((bindings.MOBICOM_PAY_URL||process.env.MOBICOM_PAY_URL)&&(bindings.MOBICOM_PAY_API_KEY||process.env.MOBICOM_PAY_API_KEY)),diagnostics:{databaseBindingPresent:hasBinding,databaseReachable,databaseProcessPresent:hasProcess,restaurantAdminBindingPresent:Boolean(bindings.GOGO_RESTAURANT_ADMIN_TOKEN),databaseEngine:'d1'},time:new Date().toISOString()});
};
