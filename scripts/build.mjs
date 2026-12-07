import { mkdir, copyFile, cp, access, readFile, writeFile } from 'node:fs/promises';
const out='public';
const preview=process.env.GOGO_STAGING_PREVIEW==='true';
const banner='<aside role="status" style="padding:12px 16px;background:#fff0ce;color:#522700;text-align:center;font-weight:700">GoGo preview: prices are examples. No real orders, bookings or payments. Please do not enter personal information.</aside>';
await mkdir(out,{recursive:true});
for(const file of ['index.html','directory.html','directory.mjs','catalogue.html','catalogue.mjs','styles.css','app.js','operations.html','operations.js','driver-rides.html','driver-rides.js','restaurants.html','restaurants.js','restaurant-admin.html','restaurant-admin.js']) {await access(file);if(preview&&file.endsWith('.html')){
  let html=await readFile(file,'utf8');
  if(!/<body\b[^>]*>/i.test(html))throw new Error(`No body tag in ${file}`);
  html=html.replace(/<body\b[^>]*>/i,tag=>tag+banner);
  if(file==='index.html')html=html
    .replace('id="checkout">Checkout','id="checkout" disabled>Demo only')
    .replace('<div id="demo-grocery-products">','<p><a class="primary" href="/catalogue.html">Browse the grocery catalogue →</a></p><div id="demo-grocery-products" hidden style="display:none">')
    .replace('<button type="button" id="exploreGroceries">Explore groceries →</button>','<a class="primary" href="/catalogue.html">Explore groceries →</a>')
    .replace('<button id="cartBtn">','<button id="cartBtn" hidden style="display:none">')
    .replace('Moratiwa Crossing, Monsterlus · Delivery & collection','Moratiwa Crossing, Monsterlus · Catalogue preview');
  await writeFile(`${out}/${file}`,html);
}else await copyFile(file,`${out}/${file}`)}
try {await access('data');await cp('data',`${out}/data`,{recursive:true})}catch(e){if(e.code!=='ENOENT')throw e}
console.log('GoGo static build generated in public/');
