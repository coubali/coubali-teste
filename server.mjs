import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {cleanProfile,validateProfile,variantPhoto,variantPrice,classifyProduct,categoryKey,storeCategories} from './shared.mjs';
import {seed} from './seed.mjs';
import {whatsAppSummary,whatsAppUrl} from './connector.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const domain=(process.env.COUBALI_TEST_DOMAIN||process.env.RAILWAY_PUBLIC_DOMAIN||'').trim();
const storeMode=process.env.COUBALI_STORE_MODE||'test';
const isPublic=storeMode==='public';
const reviewPassword=process.env.COUBALI_REVIEW_PASSWORD;
const code=process.env.COUBALI_STAFF_CODE;
const volume=process.env.RAILWAY_VOLUME_MOUNT_PATH;
const port=Number(process.env.PORT||3000);
const configErrors=[];
if(!['test','public'].includes(storeMode)) configErrors.push('COUBALI_STORE_MODE aceita somente test ou public.');
if(!domain) configErrors.push('Domínio ausente: gere o domínio no Railway ou adicione COUBALI_TEST_DOMAIN com o endereço sem https://.');
else if(!/^[a-z0-9.-]+\.up\.railway\.app$/i.test(domain)) configErrors.push('Domínio inválido: use o endereço do Railway, sem https:// nem barras.');
if(!volume) configErrors.push('Volume ausente no ambiente: confira se o volume /data está conectado a este serviço.');
if(!isPublic&&!reviewPassword) configErrors.push('COUBALI_REVIEW_PASSWORD não foi definida.');
else if(!isPublic&&reviewPassword.length<16) configErrors.push('COUBALI_REVIEW_PASSWORD precisa de pelo menos 16 caracteres.');
if(!code) configErrors.push('COUBALI_STAFF_CODE não foi definida.');
else if(code.length<16) configErrors.push('COUBALI_STAFF_CODE precisa de pelo menos 16 caracteres.');
if(reviewPassword&&code&&reviewPassword===code) configErrors.push('COUBALI_REVIEW_PASSWORD e COUBALI_STAFF_CODE precisam ser diferentes.');
if(!Number.isInteger(port)||port<1||port>65535) configErrors.push('PORT deve ser um número de porta válido. Use 3000 para esta prévia.');
if(configErrors.length){
 for(const message of configErrors) console.error(message);
 process.exit(1);
}
const origin='https://'+domain;
const data=resolve(volume);
await mkdir(data,{recursive:true});
const db=new DatabaseSync(join(data,'coubali.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS products(ref TEXT PRIMARY KEY COLLATE NOCASE,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, signature TEXT NOT NULL, payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, payload TEXT NOT NULL, mode TEXT NOT NULL, browser_key TEXT UNIQUE, expires_at INTEGER, created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);`);
if(!db.prepare('SELECT 1 FROM settings WHERE key=?').get('seeded')){
 db.exec('BEGIN');
 try {
  for(const p of seed) db.prepare('INSERT INTO products VALUES (?,?)').run(p.ref,JSON.stringify(p));
  db.prepare('INSERT INTO settings VALUES (?,?)').run('seeded','1');db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}
// Mantém a numeração e tira apenas a solicitação de conferência da lista da equipe.
const archivedTest=db.prepare(`UPDATE orders
 SET payload=json_set(payload,'$.archived',json('true'))
 WHERE id=1
   AND json_extract(payload,'$.number')='CB-000001'
   AND json_extract(payload,'$.profile.name')='Teste Automático Coubali'
   AND COALESCE(json_extract(payload,'$.archived'),0)=0`).run();
if(archivedTest.changes===1) console.log('COUBALI: solicitação de teste CB-000001 arquivada.');
const holidayThemeEnabled=()=>db.prepare('SELECT value FROM settings WHERE key=?').get('holiday_theme')?.value!=='off';
const demoRefs=new Set(seed.map(product=>product.ref.toUpperCase()));
const productByRef=ref=>{
 const row=db.prepare('SELECT payload FROM products WHERE ref=?').get(ref);
 return row&&JSON.parse(row.payload);
};
const isVisible=p=>p.active&&(!isPublic||!demoRefs.has(p.ref.toUpperCase()));
function* visibleProducts(){
 for(const row of db.prepare("SELECT payload FROM products WHERE json_extract(payload,'$.active')=1 ORDER BY rowid").iterate()){
  const p=JSON.parse(row.payload);
  if(isVisible(p))yield {...p,variants:p.variants.filter(v=>v.active!==false)};
 }
}
function catalogPhoto(src,ref,variant='',index=0){
 return src?.startsWith('data:')?'/foto-produto?'+new URLSearchParams({ref,variante:variant,indice:String(index)}):src;
}
function publicProduct(p){
 return {...p,photo:catalogPhoto(p.photo,p.ref),variants:p.variants.map(v=>({...v,
  photos:v.photos.map((src,index)=>catalogPhoto(src,p.ref,v.id,index)),
  swatch:catalogPhoto(v.swatch,p.ref,v.id,-1)
 }))};
}
const sessions=new Map();
const digest=value=>createHash('sha256').update(value).digest();
const authenticated=req=>{
 const id=/(?:^|;\s*)coubali_staff=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
 return sessions.get(id)>Date.now()?id:null;
};
const cookie=(id,age)=>'coubali_staff='+id+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+age;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(!isPublic?{'X-Robots-Tag':'noindex, nofollow'}:{}),
 'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'"};
function send(res,status,value,extra={}){
 res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8',...extra}).end(JSON.stringify(value));
}
function problem(status,message,extra={}){throw Object.assign(new Error(message),{status,extra});}
async function body(req) {
 if(!req.headers['content-type']?.startsWith('application/json')) problem(415,'Formato de envio inválido.');
 const parts=[];let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>16*1024*1024) problem(413,'As fotos excederam o limite total de 16 MB.');
  parts.push(chunk);
 }
 try {return JSON.parse(Buffer.concat(parts).toString('utf8'));}
 catch {problem(400,'Dados inválidos.');}
}
const clean=(value,max=100)=>typeof value==='string'?value.trim().slice(0,max):'';
function photo(value) {
 if(!value) return '';
 if(typeof value!=='string'||value.length>3000000||!/^\/assets\/(?:demo-[0-5]\.jpg|wallet\.jpg)$|^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(value)) problem(400,'Use uma foto JPG, PNG ou WebP válida.');
 return value;
}
const taxonomyKey='equipe_classificacoes';
const savedTaxonomy=()=>JSON.parse(db.prepare('SELECT value FROM settings WHERE key=?').get(taxonomyKey)?.value||'[]');
function classificationRows(){
 return db.prepare("SELECT ref,json_extract(payload,'$.category') AS category, json_extract(payload,'$.subcategory') AS subcategory FROM products WHERE json_type(payload,'$.classifications') IS NULL UNION ALL SELECT ref,json_extract(link.value,'$.category'),json_extract(link.value,'$.subcategory') FROM products,json_each(payload,'$.classifications') AS link").all();
}
function taxonomy(rows=classificationRows(),saved=savedTaxonomy()){
 const groups=new Map();
 for(const item of [...saved,...rows]){
  if(!item.category)continue;
  if(!groups.has(item.category))groups.set(item.category,{name:item.category,count:0,refs:new Set(),subcategories:new Map()});
  const group=groups.get(item.category);
  if(item.ref&&!group.refs.has(item.ref)){group.refs.add(item.ref);group.count++;}
  if(item.subcategory)group.subcategories.set(item.subcategory,(group.subcategories.get(item.subcategory)||0)+(item.ref?1:0));
 }
 return [...groups.values()].map(group=>({name:group.name,count:group.count,subcategories:[...group.subcategories].map(([name,count])=>({name,count}))}));
}
function changeTaxonomy(input){
 const {action,level}=input||{};
 const category=String(input?.category??''),subcategory=String(input?.subcategory??'');
 const name=clean(input?.name,60),destination=String(input?.destination??'');
 if(!['create','rename','remove'].includes(action)||!['category','subcategory'].includes(level)||(action!=='remove'&&!name))problem(400,'Preencha a classificação.');
 const child=level==='subcategory';
 db.exec('BEGIN IMMEDIATE');
 try{
  const rows=classificationRows(),saved=savedTaxonomy(),groups=taxonomy(rows,saved);
  const group=groups.find(item=>item.name===category);
  const entry=child?group?.subcategories.find(item=>item.name===subcategory):group;
  if((child&&!group)||(action!=='create'&&!entry))problem(404,'Classificação não encontrada. Atualize a lista.');
  const siblings=child?group.subcategories:groups;
  if(action!=='remove'&&siblings.some(item=>item!==entry&&categoryKey(item.name)===categoryKey(name)))problem(409,'Já existe uma classificação com esse nome.');
  const affected=rows.filter(item=>item.category===category&&(!child||item.subcategory===subcategory));
  if(action==='remove'&&!child&&affected.length&&(!groups.some(item=>item.name===destination)||destination===category))problem(400,'Selecione outra categoria para receber os produtos.');
  const belongs=item=>item.category===category&&(!child||item.subcategory===subcategory);
  const next=saved.filter(item=>action==='create'||!belongs(item));
  if(action==='create')next.push({category:child?category:name,subcategory:child?name:''});
  if(action==='rename'){
   if(child)next.push({category,subcategory:name});
   else {
    next.push({category:name,subcategory:''});
    for(const sub of group.subcategories)next.push({category:name,subcategory:sub.name});
   }
  }
  if(child&&action==='remove'&&!next.some(item=>item.category===category))next.push({category,subcategory:''});
  if(action!=='create'){
   const update=db.prepare("UPDATE products SET payload=json_set(payload,'$.category',?,'$.subcategory',?,'$.classifications',json(?)) WHERE ref=?");
   for(const ref of new Set(affected.map(item=>item.ref))){
    const links=rows.filter(item=>item.ref===ref).map(item=>belongs(item)?{
     category:child?category:action==='rename'?name:destination,
     subcategory:child?(action==='rename'?name:''):item.subcategory||''
    }:{category:item.category,subcategory:item.subcategory||''});
    const unique=uniqueLinks(links);
    update.run(unique[0].category,unique[0].subcategory,JSON.stringify(unique),ref);
   }
  }
  db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(taxonomyKey,JSON.stringify(next));
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
 return taxonomy();
}
const uniqueLinks=links=>[...new Map(links.map(link=>[JSON.stringify([link.category,link.subcategory]),link])).values()];
function selectedClassifications(input){
 if(!Array.isArray(input)||!input.length||input.length>200)problem(400,'Selecione ao menos uma categoria ou subcategoria cadastrada.');
 const groups=taxonomy();
 return uniqueLinks(input.map(link=>{
  const group=groups.find(group=>group.name===link?.category);
  const subcategory=link?.subcategory||'';
  if(!group||(subcategory&&!group.subcategories.some(sub=>sub.name===subcategory)))problem(400,'Uma classificação selecionada deixou de existir. Reabra o cadastro.');
  return {category:group.name,subcategory};
 }));
}
function product(input,previous) {
 if(!input||typeof input!=='object') problem(400,'Dê um nome ao produto e revise os campos.');
 const ref=clean(input.ref,50);
 const name=clean(input.name);
 const classification=classifyProduct({category:clean(input.category,60),subcategory:clean(input.subcategory,60)});
 const matches=db.prepare("SELECT json_extract(payload,'$.category') AS category,json_extract(payload,'$.subcategory') AS subcategory FROM products").all().map(classifyProduct).filter(row=>categoryKey(row.category)===categoryKey(classification.category));
 const classifications=input.classifications===undefined?null:selectedClassifications(input.classifications);
 const category=classifications?.[0].category??matches[0]?.category??classification.category;
 const subcategory=classifications?.[0].subcategory??matches.find(row=>categoryKey(row.subcategory)===categoryKey(classification.subcategory))?.subcategory??classification.subcategory;
 const price=input.price,sale=input.sale||0;
 if(!ref||!name||!category||!Number.isSafeInteger(price)||price<1||price>99999999||!Number.isSafeInteger(sale)||sale<0||sale>=price) problem(400,'Informe referência, nome, categoria e preços válidos. O preço promocional deve ser menor que o normal.');
 const colors=input.colors===true,sizes=input.sizes===true;
 if(!Array.isArray(input.variants)||input.variants.length<1||input.variants.length>150) problem(400,'Cadastre entre 1 e 150 combinações.');
 const ids=new Set(), combinations=new Set();
 const pricesByColor=new Map();
 const mediaByIndex=new Map();
 const variants=input.variants.map((v,index)=>{
  const color=colors?clean(v?.color,60):'',size=sizes?clean(v?.size,35):'';
  const combination=JSON.stringify([color.toLocaleLowerCase('pt-BR'),size.toLocaleLowerCase('pt-BR')]);
  if((colors&&!color)||(sizes&&!size)||combinations.has(combination)||!Number.isSafeInteger(v?.stock)||v.stock<0||v.stock>999999) problem(400,'Revise cores, numerações e estoques. Cada combinação deve ser única.');
  combinations.add(combination);
  let id=previous?.variants.find(old=>old.id===v.id && old.color===color && old.size===size)?.id;
  if(!id||ids.has(id)) id=randomBytes(10).toString('hex');
  ids.add(id);

  const customPrice=colors?(v.price??null):null;
  if(customPrice!==null&&(!Number.isSafeInteger(customPrice)||customPrice<1||customPrice>99999999)) problem(400,'Informe um preço válido para a cor.');
  const colorKey=color.toLocaleLowerCase('pt-BR');
  if(pricesByColor.has(colorKey)&&pricesByColor.get(colorKey)!==customPrice) problem(400,'Use o mesmo preço para todas as numerações da mesma cor.');
  pricesByColor.set(colorKey,customPrice);
  let media;
  if(v.mediaFrom!==undefined){
   const source=mediaByIndex.get(v.mediaFrom);
   if(!colors||source?.colorKey!==colorKey) problem(400,'Revise as fotos compartilhadas da cor.');
   media=source.media;
  }else{
   if(!Array.isArray(v.photos)||v.photos.length>10) problem(400,'Use até 10 fotos por combinação.');
   media={photos:v.photos.map(photo).filter(Boolean),swatch:photo(v.swatch)};
  }
  mediaByIndex.set(index,{colorKey,media});
  return {id,color,size,stock:v.stock,active:v.active!==false,price:customPrice,...media};
 });
 return {ref,name,category,subcategory,...(classifications?{classifications}:{}),description:clean(input.description,1800),price,sale,colors,sizes,active:input.active===true,photo:photo(input.photo),variants};
}
const customerTTL=180*24*60*60;
function customerKey(req){
 const token=/(?:^|;\s*)coubali_customer=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
 return token?digest(token).toString('hex'):'';
}
function rememberedCustomer(req){
 const key=customerKey(req);
 return key?db.prepare('SELECT id,payload FROM customers WHERE browser_key=? AND expires_at>? AND mode=?').get(key,Date.now(),storeMode):null;
}
function rememberCustomer(id){
 const token=randomBytes(32).toString('hex');
 db.prepare('UPDATE customers SET browser_key=?,expires_at=? WHERE id=?').run(digest(token).toString('hex'),Date.now()+customerTTL*1000,id);
 return token;
}
const customerCookie=(token,maxAge)=>'coubali_customer='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+maxAge;
function order(input,req){
 const token=input?.token;
 if(typeof token!=='string'||!/^[a-f0-9-]{32,64}$/i.test(token)) problem(400,'Identificador da solicitação inválido.');
 const useSaved=input.useSaved===true;
 const savedCustomer=useSaved?rememberedCustomer(req):null;
 if(useSaved&&!savedCustomer)problem(409,'O cadastro salvo expirou. Preencha seu cadastro novamente.',{profileRequired:true});
 const profile=cleanProfile(savedCustomer?JSON.parse(savedCustomer.payload):input.profile);
 const rememberNew=!useSaved&&input.remember===true;
 const errors=validateProfile(profile);
 if(Object.keys(errors).length) problem(422,'Confira os campos do cadastro.',{errors});
 if(!Array.isArray(input.items)||!input.items.length||input.items.length>80) problem(400,'Adicione produtos ao carrinho.');
 const request=input.items.map(item=>({ref:item?.ref,id:item?.id,quantity:item?.quantity}));
 const signature=digest(JSON.stringify({profile,request})).toString('hex');
 db.exec('BEGIN IMMEDIATE');
 try {
  const existing=db.prepare('SELECT signature,payload FROM orders WHERE token=?').get(token);
  if(existing){
   if(existing.signature!==signature) problem(409,'Este código já foi utilizado em outra solicitação.');
   const previous=JSON.parse(existing.payload);
   const session=rememberNew&&previous.remembered&&previous.customerId&&previous.mode===storeMode&&!rememberedCustomer(req)?rememberCustomer(previous.customerId):null;
   db.exec('COMMIT');return {value:publicOrder(previous),cookie:session};
  }
  const seen=new Set(),catalog=new Map();
  const items=request.map(({ref,id,quantity})=>{
   if(!catalog.has(ref))catalog.set(ref,productByRef(ref));
   const p=catalog.get(ref), v=p&&isVisible(p)?p.variants.find(variant=>variant.id===id&&variant.active!==false):undefined;
   const key=JSON.stringify([ref,id]);
   if(seen.has(key)||!Number.isSafeInteger(quantity)||quantity<1||!v||quantity>v.stock) problem(409,'Uma combinação do carrinho não está disponível na quantidade escolhida. Revise seu carrinho.');
   seen.add(key);
   return {ref,name:p.name,color:v.color,size:v.size,quantity,price:variantPrice(p,v),photo:variantPhoto(p,v),variantId:v.id};
  });
  const subtotal=items.reduce((sum,item)=>sum+item.price*item.quantity,0);
  const result=db.prepare('INSERT INTO orders (token,signature,payload) VALUES (?,?,?)').run(token,signature,'{}');
  const customerId=savedCustomer?.id || Number(db.prepare('INSERT INTO customers(payload,mode,created_at) VALUES (?,?,?)').run(JSON.stringify(profile),storeMode,new Date().toISOString()).lastInsertRowid);
  const session=rememberNew?rememberCustomer(customerId):null;
  const saved={customerId,remembered:rememberNew,number:'CB-'+String(result.lastInsertRowid).padStart(6,'0'),profile,cep:profile.cep,items,subtotal,created:new Date().toISOString(),status:'Aguardando confirmação',mode:storeMode};
  db.prepare('UPDATE orders SET payload=? WHERE id=?').run(JSON.stringify(saved),result.lastInsertRowid);
  db.exec('COMMIT');return {value:publicOrder(saved),cookie:session};
 }catch(error){db.exec('ROLLBACK');throw error;}
}
function publicOrder(saved){const summary=whatsAppSummary(saved,isPublic?origin:null);return {number:saved.number,status:saved.status,summary,...(isPublic&&saved.mode==='public'?{whatsAppUrl:whatsAppUrl(summary)}:{})};}
const files={'/':'index.html','/equipe':'equipe.html','/site.css':'site.css','/loja.mjs':'loja.mjs','/equipe.mjs':'equipe.mjs','/shared.mjs':'shared.mjs','/ui.mjs':'ui.mjs',
 '/assets/logo.png':'assets/logo.png','/assets/wallet.jpg':'assets/wallet.jpg'};
for(let i=0;i<6;i++) files['/assets/demo-'+i+'.jpg']='assets/demo-'+i+'.jpg';
async function readSiteFile(relative) {
 try {
  return await readFile(join(root,relative));
 }catch(error){
  if(error.code!=='ENOENT'||!relative.startsWith('assets/')) throw error;
  return readFile(join(root,relative.slice('assets/'.length)));
 }
}
async function sendPhoto(res,photo){
 if(!photo)problem(404,'Foto não encontrada.');
 const upload=/^data:(image\/(?:jpeg|png|webp));base64,([a-zA-Z0-9+/=]+)$/.exec(photo);
 if(upload)return res.writeHead(200,{...headers,'Content-Type':upload[1]}).end(Buffer.from(upload[2],'base64'));
 const relative=photo.slice(1);
 const bytes=await readSiteFile(relative);
 return res.writeHead(200,{...headers,'Content-Type':types[relative.split('.').pop()]}).end(bytes);
}
const types={html:'text/html',css:'text/css',mjs:'text/javascript',jpg:'image/jpeg',png:'image/png'};
let attempts=[];
const app=createServer(async(req,res)=>{
 try {
  const requestUrl=new URL(req.url,origin);
  const path=requestUrl.pathname;
  if(req.method==='GET'&&path==='/saude') return send(res,200,{ok:true});
  if(req.headers.host!==domain) return send(res,403,{message:'Endereço da prévia inválido.'});
  const expected=isPublic?'':'Basic '+Buffer.from('coubali:'+reviewPassword).toString('base64');
  if(!isPublic&&!timingSafeEqual(digest(req.headers.authorization||''),digest(expected))) {
   return send(res,401,{message:'Prévia privada da COUBALI.'},{'WWW-Authenticate':'Basic realm="COUBALI teste privado", charset="UTF-8"'});
  }
  if(['POST','PUT'].includes(req.method)&&(req.headers.origin!==origin||req.headers['x-coubali']!=='1')) return send(res,403,{message:'Origem inválida.'});
  if(req.method==='GET'&&path==='/api/vitrine/imagem'){
   const current=db.prepare('SELECT value FROM settings WHERE key=?').get('hero_photo')?.value;
   const data=current&&/^data:(image\/(?:jpeg|png|webp));base64,([a-zA-Z0-9+/=]+)$/.exec(current);
   const type=data?data[1]:isPublic?'image/png':'image/jpeg';
   const bytes=data?Buffer.from(data[2],'base64'):await readSiteFile(isPublic?'assets/logo.png':'assets/demo-0.jpg');
   return res.writeHead(200,{...headers,'Content-Type':type}).end(bytes);
  }
  if(req.method==='GET'&&path==='/api/catalogo') return send(res,200,Array.from(visibleProducts(),publicProduct));
  if(req.method==='GET'&&path==='/api/cliente'){
   const saved=rememberedCustomer(req);
   return send(res,200,saved?{name:JSON.parse(saved.payload).name}:null);
  }
  if(req.method==='POST'&&path==='/api/cliente/sair'){
   const key=customerKey(req);
   if(key)db.prepare('UPDATE customers SET browser_key=NULL,expires_at=NULL WHERE browser_key=?').run(key);
   return send(res,200,{ok:true},{'Set-Cookie':customerCookie('',0)});
  }
  if(req.method==='POST'&&path==='/api/pedidos'){
   const result=order(await body(req),req);
   return send(res,201,result.value,result.cookie?{'Set-Cookie':customerCookie(result.cookie,customerTTL)}:{});
  }
  if(req.method==='GET'&&path==='/foto-produto'){
   const p=productByRef(requestUrl.searchParams.get('ref')||'');
   if(!p||!isVisible(p))problem(404,'Foto não encontrada.');
   const variantId=requestUrl.searchParams.get('variante');
   const variant=p.variants.find(item=>item.id===variantId&&item.active!==false);
   const index=requestUrl.searchParams.get('indice');
   const photo=index===null?variantPhoto(p,variant):!variantId?p.photo:index==='-1'?variant?.swatch:variant?.photos[Number(index)];
   return await sendPhoto(res,photo);
  }
  if(req.method==='POST'&&path==='/api/login'){
   attempts=attempts.filter(t=>Date.now()-t<60000);
   if(attempts.length>=8) problem(429,'Aguarde um minuto para tentar novamente.');
   const input=await body(req);
   if(!timingSafeEqual(digest(clean(input?.code,128)),digest(code))){
    attempts.push(Date.now());problem(401,'Código de acesso inválido.');
   }
   const id=randomBytes(32).toString('hex');
   for(const [key,expiry] of sessions) if(expiry<=Date.now()) sessions.delete(key);
   sessions.set(id,Date.now()+8*3600000);
   return send(res,200,{ok:true},{'Set-Cookie':cookie(id,28800)});
  }
  if(path.startsWith('/api/equipe')){
   const id=authenticated(req);
   if(!id) problem(401,'Entre com o código da equipe.');
   if(path==='/api/equipe/vitrine/tema'){
    if(req.method==='GET') return send(res,200,{enabled:holidayThemeEnabled()});
    if(req.method==='PUT'){
     const {enabled}=(await body(req))||{};
     if(typeof enabled!=='boolean') problem(400,'Informe se o tema deve ficar ativado.');
     db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
       .run('holiday_theme',enabled?'on':'off');
     return send(res,200,{enabled});
    }
   }
   if(req.method==='PUT'&&path==='/api/equipe/vitrine/imagem'){
    const value=photo((await body(req))?.photo);
    if(!value.startsWith('data:image/')) problem(400,'Escolha uma imagem para a vitrine.');
    db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('hero_photo',value);
    return send(res,200,{ok:true});
   }
   if(req.method==='GET'&&path==='/api/equipe/clientes') return send(res,200,db.prepare('SELECT id, payload, created_at FROM customers WHERE mode=? ORDER BY id DESC').all(storeMode).map(row=>({id:row.id,profile:JSON.parse(row.payload),created:row.created_at})));
   if(req.method==='GET'&&path==='/api/equipe/produtos/miniatura'){
    const p=productByRef(requestUrl.searchParams.get('ref')||'');
    const fallback=p?.variants.find(v=>v.active!==false&&v.photos[0])?.photos[0];
    return await sendPhoto(res,p?.photo||fallback);
   }
   if(req.method==='GET'&&path==='/api/equipe/produtos'){
    const ref=requestUrl.searchParams.get('ref');
    if(ref!==null){
     const value=productByRef(ref);
     if(!value)problem(404,'Produto não encontrado. Atualize a lista.');
     return send(res,200,value);
    }
    return send(res,200,db.prepare(`SELECT ref,json_extract(payload,'$.name') AS name,
     json_extract(payload,'$.category') AS category,json_extract(payload,'$.subcategory') AS subcategory,
     json_extract(payload,'$.active') AS active,
     (COALESCE(json_extract(payload,'$.photo'),'')<>'' OR EXISTS (
      SELECT 1 FROM json_each(payload,'$.variants') AS variant
      WHERE COALESCE(json_extract(variant.value,'$.active'),1)<>0
       AND COALESCE(json_extract(variant.value,'$.photos[0]'),'')<>''
     )) AS hasPhoto FROM products ORDER BY rowid`).all());
   }
   if(req.method==='GET'&&path==='/api/equipe/pedidos') return send(res,200,db.prepare('SELECT payload FROM orders WHERE COALESCE(json_extract(payload,\'$.archived\'),0)=0 ORDER BY id DESC').all().map(row=>JSON.parse(row.payload)));
   if(req.method==='POST'&&path==='/api/equipe/sair'){
    sessions.delete(id);return send(res,200,{ok:true},{'Set-Cookie':cookie('',0)});
   }
   if(path==='/api/equipe/classificacoes'){
    if(req.method==='GET')return send(res,200,taxonomy());
    if(req.method==='POST')return send(res,200,changeTaxonomy(await body(req)));
   }
   if(req.method==='POST'&&path==='/api/equipe/classificacoes/remover'){
    const input=await body(req);
    const exact=input?.exact===true;
    const key=exact?value=>String(value??''):categoryKey;
    const category=key(input?.category),subcategory=key(input?.subcategory);
    const requestedDestination=clean(input?.destination,60);
    const destination=exact&&db.prepare("SELECT 1 FROM products WHERE json_extract(payload,'$.category')=? LIMIT 1").get(requestedDestination)
     ?requestedDestination:storeCategories.find(name=>key(name)===key(requestedDestination));
    if(!category||(!subcategory&&(!destination||key(destination)===category))) problem(400,'Escolha uma classificação e, para remover uma categoria, uma categoria de destino diferente.');
    const rows=db.prepare("SELECT ref,json_extract(payload,'$.category') AS category,json_extract(payload,'$.subcategory') AS subcategory FROM products").all();
    const update=db.prepare("UPDATE products SET payload=json_set(payload,'$.category',?,'$.subcategory',?) WHERE ref=?");
    let changed=0;
    db.exec('BEGIN IMMEDIATE');
    try{
     for(const row of rows){
      const current=classifyProduct(row);
      const match=exact?row:current;
      if(key(match.category)!==category||(subcategory&&key(match.subcategory)!==subcategory))continue;
      const currentCategory=classifyProduct({category:row.category}).subcategory?current.category:match.category;
      update.run(subcategory?currentCategory:destination,subcategory?'':current.subcategory,row.ref);
      changed++;
     }
     db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    return send(res,200,{changed});
   }
   if(req.method==='POST'&&path==='/api/equipe/produtos/acao'){
    const input=await body(req),ref=clean(input?.ref,50),action=input?.action;
    if(!ref||!['inativar','reativar','excluir'].includes(action)) problem(400,'Escolha uma ação e uma referência válidas.');
    const stored=db.prepare('SELECT payload FROM products WHERE ref=?').get(ref);
    if(!stored) problem(404,'Produto não encontrado. Atualize a lista.');
    if(action==='excluir'){
     db.prepare('DELETE FROM products WHERE ref=?').run(ref);
    }else{
     const value=JSON.parse(stored.payload);
     value.active=action==='reativar';
     db.prepare('UPDATE products SET payload=? WHERE ref=?').run(JSON.stringify(value),ref);
    }
    return send(res,200,{ok:true});
   }
   if(req.method==='PUT'&&path==='/api/equipe/produtos'){
    const input=await body(req), original=clean(input?.original,50);
    const previous=original?db.prepare('SELECT payload FROM products WHERE ref=?').get(original):null;
    if(original&&!previous) problem(404,'Produto não encontrado.');
    const value=product(input,previous&&JSON.parse(previous.payload));
    try {
     if(previous) db.prepare('UPDATE products SET ref=?,payload=? WHERE ref=?').run(value.ref,JSON.stringify(value),original);
     else db.prepare('INSERT INTO products VALUES (?,?)').run(value.ref,JSON.stringify(value));
    }catch(error){if(error.errcode===1555||error.errcode===2067) problem(409,'Esta referência já existe no catálogo.');throw error;}
    return send(res,200,value);
   }
  }
  if(req.method==='GET'&&Object.hasOwn(files,path)){
   const relative=files[path],type=types[relative.split('.').pop()];
   try {
    let bytes=await readSiteFile(relative);
    if(type==='text/html'){
     let markup=bytes.toString('utf8').replace(/<body>/,'<body data-store-mode="'+storeMode+'">');
     if(path==='/') markup=markup.replace(/<body /,'<body data-holiday-theme="'+(holidayThemeEnabled()?'on':'off')+'" ');
     if(isPublic) markup=markup.replace(/<div class="preview">[^<]+<\/div>/,'');
     bytes=markup;
    }
    return res.writeHead(200,{...headers,'Content-Type':type+(type.startsWith('image/')?'':'; charset=utf-8')}).end(bytes);}
   catch(error){if(error.code!=='ENOENT') throw error;}
  }
  send(res,404,{message:'Página não encontrada.'});
 }catch(error){
  if(!error.status) console.error(error.name,error.code||'');
  if(!res.headersSent) send(res,error.status||500,{message:error.status?error.message:'Erro interno. Tente novamente.',...error.extra});
 }
});
app.listen(port,'0.0.0.0',()=>console.log(isPublic?'COUBALI: loja pública iniciada.':'COUBALI: prévia privada iniciada.'));
export {app};
