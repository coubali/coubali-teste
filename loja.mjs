import {$,escape as e,image,api} from './ui.mjs';
import {money,fields,validateProfile,paymentNote,variantPhoto,variantPrice,variantOnSale,storeCategories,classifyProduct,categoryKey,uniqueCategories} from './shared.mjs';
const dialog=$('dialog');
const isPublic=document.body.dataset.storeMode==='public';
let catalog=[], focusCategory='Todos', subcategory='', cart=[];
let draft={}, pending, requestToken, toastTimer;
const cartKey='coubali.v1.cart';
try {const saved=JSON.parse(localStorage.getItem(cartKey));if(Array.isArray(saved))cart=saved.filter(x=>typeof x?.ref==='string'&&typeof x.id==='string'&&Number.isSafeInteger(x.quantity)&&x.quantity>0);}catch{}
const find=(ref,id)=>{const p=catalog.find(x=>x.ref===ref);return {p,v:p?.variants.find(x=>x.id===id)};};
const hasSale=p=>p.variants.some(v=>variantOnSale(p,v));
function priceHtml(p,variants=p.variants){
 if(!variants.length)return 'Indisponível';
 const prices=variants.map(v=>variantPrice(p,v));
 const minimum=Math.min(...prices);
 const minimumVariants=variants.filter((_,index)=>prices[index]===minimum);
 const original=minimumVariants.every(v=>variantOnSale(p,v))?'<del>'+money(p.price)+'</del> ':'';
 const prefix=prices.some(price=>price!==minimum)?'A partir de ':'';
 return prefix+original+money(minimum);
}
const currentRows=()=>cart.map(item=>({...item,...find(item.ref,item.id)}));
const total=()=>currentRows().reduce((sum,item)=>sum+(item.p&&item.v?variantPrice(item.p,item.v)*item.quantity:0),0);
const currencyTotal=()=>'<div class="subtotal"><span>Subtotal</span><strong>'+money(total())+'</strong></div>';
const normalized=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function remember(){
 try {localStorage.setItem(cartKey,JSON.stringify(cart));}catch{}
 $('count').textContent=cart.reduce((sum,item)=>sum+item.quantity,0);
}
function notice(text){$('toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',3000);}
function modal(title,html){
 const open=dialog.open;
 dialog.innerHTML='<div class="dialogTop"><h2 id="dialog-title">'+e(title)+'</h2><button type="button" id="close" class="close" aria-label="Fechar">×</button></div>'+html;
 $('close').onclick=()=>dialog.close();
 if(!open)dialog.showModal();
 dialog.scrollTop=0;
}
const walletCategory='Carteiras';
const walletSubcategories=['Carteiras masculinas','Carteiras femininas'];
const catalogCategories=['Todos',...storeCategories.slice(0,-1),walletCategory,'Promoções',storeCategories.at(-1)];
function restoreCatalogFilter(){
 const params=new URLSearchParams(location.search);
 const category=categoryKey(params.get('categoria'));
 focusCategory=catalogCategories.find(name=>categoryKey(name)===category)||'Todos';
 const sub=categoryKey(params.get('subcategoria'));
 subcategory=subcategoriesFor(focusCategory).find(name=>categoryKey(name)===sub)||'';
}
function catalogUrl(productRef){
 const url=new URL(location.href);
 url.searchParams.delete('produto');
 if(focusCategory==='Todos')url.searchParams.delete('categoria');
 else url.searchParams.set('categoria',categoryKey(focusCategory));
 if(subcategory)url.searchParams.set('subcategoria',categoryKey(subcategory));
 else url.searchParams.delete('subcategoria');
 if(productRef)url.searchParams.set('produto',productRef);
 url.hash=focusCategory==='Todos'&&!subcategory?url.hash:'catalogo';
 return url;
}
function selectCatalogFilter(category,sub=''){
 focusCategory=category;subcategory=sub;
 const url=catalogUrl();
 if(url.href!==location.href)history.pushState(null,'',url);
 render();
}
const subcategoriesFor=name=>name===walletCategory?walletSubcategories:uniqueCategories(catalog.flatMap(p=>p.classifications.filter(link=>link.category===name).map(link=>link.subcategory)));
function filterButton(name,index){
 const subs=subcategoriesFor(name), selected=name===focusCategory;
 const trigger='<button class="pill" type="button" data-category="'+e(name)+'" aria-pressed="'+selected+'"'+(subs.length?' aria-expanded="false" aria-controls="subcategories-'+index+'"':'')+'>'+e(name)+'</button>';
 if(!subs.length)return trigger;
 const options=['',...subs].map(sub=>'<li><button type="button" data-subcategory="'+e(sub)+'"'+(selected&&categoryKey(sub)===categoryKey(subcategory)?' aria-current="true"':'')+'>'+e(sub||'Ver todos')+'</button></li>').join('');
 return '<div class="categoryFilter">'+trigger+'<ul class="categoryOptions" id="subcategories-'+index+'" aria-label="Subcategorias de '+e(name)+'" hidden>'+options+'</ul></div>';
}
function showCategoryMenu(active){
 for(const trigger of $('filters').querySelectorAll('[aria-controls]')){
  const open=trigger===active;
  trigger.setAttribute('aria-expanded',String(open));
  $(trigger.getAttribute('aria-controls')).hidden=!open;
 }
}
function render(){
 $('filters').innerHTML=catalogCategories.map(filterButton).join('');
 const sub=subcategoriesFor(focusCategory);
 if(!sub.includes(subcategory))subcategory='';
 $('subcategoryWrap').hidden=!sub.length;
 $('subcategory').innerHTML='<option value="">Todas</option>'+sub.map(name=>'<option value="'+e(name)+'"'+(name===subcategory?' selected':'')+'>'+e(name)+'</option>').join('');
 const query=normalized($('search').value.trim());
 const items=catalog.filter(p=>(focusCategory==='Todos'||(focusCategory==='Promoções'?hasSale(p):p.classifications.some(link=>link.category===focusCategory&&(!subcategory||categoryKey(link.subcategory)===categoryKey(subcategory)))))
  &&normalized([p.name,p.ref,...p.classifications.flatMap(link=>[link.category,link.subcategory])].join(' ')).includes(query));
 $('results').textContent=items.length===1?'1 produto':items.length+' produtos';
 $('grid').innerHTML=items.map(p=>{
  const productUrl=catalogUrl(p.ref);
  const url=productUrl.pathname+productUrl.search+productUrl.hash;
  return '<article class="card"><a class="media" data-product href="'+url+'" aria-label="Ver '+e(p.name)+'">'+image(p.photo,p.name,'',true)+(hasSale(p)?'<span class="badge">Promoção</span>':'')+'</a><p class="muted">'+e(p.category)+' · '+e(p.ref)+'</p><a class="title" data-product href="'+url+'">'+e(p.name)+'</a><p class="price">'+priceHtml(p)+'</p></article>';
 }).join('')||'<p>Nenhum produto encontrado.</p>';
}
function descriptionHtml(value) {
 const labels = 'Altura|Comprimento|Largura|Profundidade|Dimensões|Medidas|Material|Referência|Alças?|Peso';
 const notices = 'Atenção\\s*:|Sujeit[oa]\\s+[àa]\\s+confirmação\\b';
 const fieldPattern = new RegExp('^('+labels+')\\s*:\\s*(.+)$','i');
 const noticePattern = new RegExp('^(?:'+notices+')','i');
 const sections = value.trim()
  .replace(new RegExp('[^\\S\\r\\n]+(?=(?:'+labels+')\\s*:|'+notices+')','gi'), '\n')
  .split(/\r?\n/);
 const blocks = [];
 for (const section of sections) {
  const line = section.trim();
  if (!line) {
   blocks.push({kind:'break'});
   continue;
  }
  const field = line.match(fieldPattern);
  const kind = field ? 'details' : noticePattern.test(line) ? 'notice' : 'prose';
  const html = field ? '<div><dt>'+e(field[1])+':</dt> <dd>'+e(field[2])+'</dd></div>' : e(line);
  const previous = blocks.at(-1);
  if (kind !== 'notice' && previous?.kind === kind) previous.lines.push(html);
  else blocks.push({kind,lines:[html]});
 }
 const content = blocks.map(block => {
  if (block.kind === 'details') return '<dl>'+block.lines.join('')+'</dl>';
  if (block.kind === 'notice') return '<p><em>'+block.lines[0]+'</em></p>';
  if (block.kind === 'prose') return '<p>'+block.lines.join('<br>')+'</p>';
  return '';
 }).join('');
 return content ? '<div class="productDescription">'+content+'</div>' : '';
}
function detail(p) {
 const colorList=[...new Set(p.variants.map(v=>v.color))];
 let color=p.colors&&colorList.length===1?colorList[0]:'',size='';
 modal(p.name,`<div class="detail"><div>
  <div id="gallery" class="gallery" tabindex="0" aria-label="Fotos do produto. Use as setas do teclado para navegar."></div><div id="gallerySteps" class="gallerySteps" hidden><button type="button" class="secondary" id="previous">Anterior</button><span id="position" class="muted" aria-live="polite"></span><button type="button" class="secondary" id="next">Próxima</button></div>
  <section id="colors" ${p.colors?'':'hidden'}><h3>Escolha a cor</h3><div class="options">${colorList.map(name=>{const swatch=p.variants.find(v=>v.color===name&&v.swatch)?.swatch;return '<button type="button" class="pill" data-color="'+e(name)+'" aria-pressed="false">'+(swatch?image(swatch,'','optionSwatch'):'')+e(name)+'</button>';}).join('')}</div></section>
 </div><div><p class="muted">Referência ${e(p.ref)}</p><p class="price" id="detailPrice" aria-live="polite">${priceHtml(p)}</p>${descriptionHtml(p.description)}
  <section id="sizes" hidden><h3>Escolha a numeração</h3><div class="options" id="sizeOptions"></div></section>
  <p class="muted" id="stock" aria-live="polite"></p><p class="error" id="productError" role="alert"></p>
  <button type="button" class="primary" id="add" disabled>Adicionar ao carrinho</button>
 </div></div>`);
 const gallery=$('gallery');
 const cover=p.photo?[{src:p.photo,color:colorList.length===1?colorList[0]:''}]:[];
 const slides=p.colors?colorList.flatMap(name=>{
  const photos=[...new Set(p.variants.filter(v=>v.color===name).flatMap(v=>v.photos))];
  if(!photos.length&&cover[0]?.color===name)photos.push(cover[0].src);
  return (photos.length?photos:['']).map(src=>({src,color:name}));
 }):[...new Set([...cover.map(photo=>photo.src),...p.variants.flatMap(v=>v.photos)])].map(src=>({src,color:''}));
 if(p.colors&&cover.length&&!slides.some(slide=>slide.src===cover[0].src))slides.unshift(...cover);
 if(!slides.length)slides.push({src:'',color:''});
 gallery.innerHTML=slides.map((slide,i)=>slide.src
  ?image(slide.src,p.name+(slide.color?' · '+slide.color:'')+' · Foto '+(i+1))
  :'<div class="placeholder">'+(slide.color?'Sem foto para '+e(slide.color):'Foto indisponível')+'</div>').join('');
 $('gallerySteps').hidden=slides.length<2;
 let number=0,drag;
 function applyColor(next){
  color=next;
  if(size&&!p.variants.some(v=>v.color===color&&v.size===size&&v.stock>0))size='';
  choices();
 }
 function display(index,selectColor){
  number=index;
  const slide=slides[number];
  $('position').textContent=(slide.color?slide.color+' · ':'')+(number+1)+' de '+slides.length;
  $('previous').disabled=number===0;$('next').disabled=number>=slides.length-1;
  if(selectColor&&p.colors&&slide.color&&slide.color!==color)applyColor(slide.color);
 }
 function move(to,selectColor=true){
  const index=Math.max(0,Math.min(slides.length-1,to));
  display(index,selectColor);
  gallery.scrollLeft=index*gallery.clientWidth;
 }
 gallery.addEventListener('scroll',()=>{
  if(drag||!gallery.clientWidth)return;
  const index=Math.max(0,Math.min(slides.length-1,Math.round(gallery.scrollLeft/gallery.clientWidth)));
  if(index!==number)display(index,true);
 });
 gallery.addEventListener('keydown',event=>{
  if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();move(number+(event.key==='ArrowRight'?1:-1));}
 });
 gallery.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='mouse'||event.button!==0||slides.length<2)return;
  drag={id:event.pointerId,x:event.clientX,left:gallery.scrollLeft,index:number};
  gallery.setPointerCapture(event.pointerId);
  gallery.classList.add('dragging');
 });
 gallery.addEventListener('pointermove',event=>{
  if(drag?.id===event.pointerId)gallery.scrollLeft=drag.left+drag.x-event.clientX;
 });
 function finishDrag(event){
  if(drag?.id!==event.pointerId)return;
  const distance=drag.x-event.clientX;
  const target=event.type==='pointerup'&&Math.abs(distance)>32?drag.index+Math.sign(distance):drag.index;
  drag=null;gallery.classList.remove('dragging');move(target);
 }
 gallery.addEventListener('pointerup',finishDrag);
 gallery.addEventListener('pointercancel',finishDrag);
 gallery.addEventListener('lostpointercapture',finishDrag);
 $('previous').onclick=()=>move(number-1);$('next').onclick=()=>move(number+1);
 const current=()=>p.variants.find(v=>v.color===color&&v.size===size);
 function choices(){
  const eligible=p.variants.filter(v=>v.color===color);
  $('sizes').hidden=!p.sizes||(p.colors&&!color);
  $('sizeOptions').innerHTML=p.sizes?eligible.map(v=>'<button type="button" class="pill" data-size="'+e(v.size)+'" aria-pressed="'+(size===v.size)+'"'+(v.stock?'':' disabled')+'>'+e(v.size)+(v.stock?'':'<span class="soldText">Esgotado</span>')+'</button>').join(''):'';
  for(const button of $('colors').querySelectorAll('[data-color]'))button.setAttribute('aria-pressed',String(button.dataset.color===color));
  const selected=current(), inCart=selected?cart.find(x=>x.ref===p.ref&&x.id===selected.id)?.quantity||0:0;
  $('detailPrice').innerHTML=priceHtml(p,selected?[selected]:p.colors&&color?eligible:p.variants);
  $('add').disabled=!selected||inCart>=selected.stock;
  $('stock').textContent=selected?(selected.stock===0?'Combinação esgotada':inCart>=selected.stock?'Limite disponível já no carrinho':selected.stock+' em estoque'):!p.variants.length?'Produto indisponível':p.colors&&!color?'Selecione uma cor.':p.sizes?'Selecione a numeração.':'';
 }
 $('colors').onclick=event=>{
  const button=event.target.closest('[data-color]');if(!button)return;
  applyColor(button.dataset.color);
  move(slides.findIndex(slide=>slide.color===color),false);
 };
 $('sizeOptions').onclick=event=>{
  const button=event.target.closest('[data-size]');if(!button||button.disabled)return;
  size=button.dataset.size;choices();
  [...$('sizeOptions').children].find(x=>x.dataset.size===size)?.focus();
 };
 $('add').onclick=()=>{
  const v=current();if(!v||!v.stock)return;
  const line=cart.find(x=>x.ref===p.ref&&x.id===v.id);
  if((line?.quantity||0)>=v.stock)return;
  if(line)line.quantity++;else cart.push({ref:p.ref,id:v.id,quantity:1});
  remember();showCart('','Produto adicionado ao carrinho.');
 };
 move(0,false);choices();
}
function showCart(message='',confirmation=''){
 const rows=currentRows();
 modal('Carrinho',rows.length?`<p class="error" role="alert">${e(message)}</p>${confirmation?'<p role="status">'+e(confirmation)+'</p>':''}<div id="lines">${rows.map(({p,v,ref,quantity},i)=>{
  const available=p&&v&&quantity<=v.stock;
  return '<article class="cartLine">'+image(variantPhoto(p,v),p?.name||ref)+'<div><strong>'+e(p?.name||ref)+'</strong><p class="muted">'+[ref,v?.color,v?.size?'Nº '+v.size:''].filter(Boolean).map(e).join(' · ')+'</p><p>'+(p&&v?money(variantPrice(p,v))+' por unidade':'Combinação indisponível')+'</p>'+(!available?'<p class="error">Revise a disponibilidade dessa combinação.</p>':'')+'</div><div class="lineActions"><div class="qty"><button data-i="'+i+'" data-delta="-1" aria-label="Diminuir quantidade">−</button><span>'+quantity+'</span><button data-i="'+i+'" data-delta="1" aria-label="Aumentar quantidade" '+(!v||quantity>=v.stock?'disabled':'')+'>+</button></div><button class="linkButton" data-i="'+i+'" data-delta="0">Remover</button></div></article>';
 }).join('')}</div>${currencyTotal()}<button class="primary" id="continue" ${rows.some(x=>!x.p||!x.v||x.quantity>x.v.stock)?'disabled':''}>Continuar para o cadastro</button>`:'<p>Seu carrinho está vazio.</p>');
 if(!rows.length)return;
 $('lines').onclick=event=>{
  const button=event.target.closest('[data-i]');if(!button||button.disabled)return;
  const {i,delta}=button.dataset, item=cart[Number(i)];
  if(delta==='0'||(delta==='-1'&&item.quantity===1))cart.splice(Number(i),1);else item.quantity+=Number(delta);
  remember();showCart();
  (dialog.querySelector('[data-i="'+i+'"][data-delta="'+delta+'"]:not(:disabled)')||$('continue')||$('close')).focus();
 };
 $('continue').onclick=checkout;
}
function showErrors(errors){
 let first;
 for(const [key] of fields){
  const input=$('field-'+key),span=$('error-'+key);
  span.textContent=errors[key]||'';
  if(errors[key]){input.setAttribute('aria-invalid','true');first ||= input;}else input.removeAttribute('aria-invalid');
 }
 first?.focus();
}
async function checkout(){
 modal('Cadastro para o pedido','<p id="loadingCustomer" role="status">Verificando se há um cadastro salvo…</p>');
 const loading=$('loadingCustomer');
 const saved=await api('/api/cliente').catch(()=>null);
 if(loading.isConnected&&dialog.open)renderCheckout(saved);
}
function renderCheckout(saved,notice=''){
 const fieldsMarkup=saved?`<div class="savedCustomer"><p><strong>${e(saved.name)}</strong></p><p class="muted">Vamos usar o cadastro salvo neste navegador.</p><button type="button" class="linkButton" id="switchCustomer">Usar outro cadastro</button></div>`
 :`<div class="formGrid">${fields.map(([key,label,type,auto,mode])=>'<label class="field" for="field-'+key+'">'+label+'<input id="field-'+key+'" name="'+key+'" type="'+type+'" autocomplete="'+auto+'"'+(mode?' inputmode="'+mode+'"':'')+(key!=='email'?' required':'')+' maxlength="160" aria-describedby="error-'+key+'" value="'+e(draft[key])+'"><span class="fieldError" id="error-'+key+'"></span></label>').join('')}</div>
 <label class="rememberCustomer"><input type="checkbox" name="remember" checked> Lembrar meu cadastro neste navegador</label>
 <p class="muted">Desmarque esta opção em um dispositivo compartilhado.</p>`;
 modal('Cadastro para o pedido',`<section class="checkout"><button class="linkButton" type="button" id="back">Voltar ao carrinho</button><p class="muted">${isPublic?'O painel da equipe guarda seu cadastro para atender os pedidos. O resumo para o WhatsApp inclui seu nome, os itens, o subtotal e o CEP.':'Prévia privada. Preencha somente com dados fictícios.'}</p>
 <form id="profile" novalidate>${fieldsMarkup}
 ${currencyTotal()}<p>${paymentNote}</p><p class="muted">${isPublic?'A equipe confirma estoque, frete e pagamento pelo WhatsApp.':'O teste registra a solicitação e mostra o resumo que seria enviado pelo WhatsApp.'}</p><button type="submit" id="finish" class="primary">${isPublic?'Finalizar pelo WhatsApp':'Simular finalização pelo WhatsApp'}</button><p class="error" role="alert" id="failed">${e(notice)}</p></form></section>`);
 const form=$('profile'),submit=$('finish'),other=$('switchCustomer');
 const sync=()=>{if(!saved)draft=Object.fromEntries(fields.map(([key])=>[key,$('field-'+key).value]));};
 if(!saved)form.oninput=event=>{
  sync();
  const input=event.target,error=validateProfile(draft)[input.name];
  if(input.hasAttribute('aria-invalid')&&!error){input.removeAttribute('aria-invalid');$('error-'+input.name).textContent='';}
 };
 $('back').onclick=()=>{sync();showCart();};
 if(other)other.onclick=async()=>{
  other.disabled=true;submit.disabled=true;
  try{
   await api('/api/cliente/sair','POST',{});
   draft={};requestToken=null;
   if(form.isConnected&&dialog.open)renderCheckout(null);
  }catch(error){if(form.isConnected)$('failed').textContent=error.message;}
  finally{if(form.isConnected){other.disabled=false;submit.disabled=false;}}
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(pending||submit.disabled)return;sync();
  if(!saved){
   const errors=validateProfile(draft);
   if(Object.keys(errors).length){showErrors(errors);return;}
   showErrors({});
  }
  const items=cart.map(({ref,id,quantity})=>({ref,id,quantity}));
  const customer=saved?{useSaved:true}:{profile:draft,remember:form.elements.remember.checked};
  const signature=JSON.stringify({items,...customer,savedName:saved?.name});
  if(requestToken?.signature!==signature)requestToken={token:crypto.randomUUID(),signature};
  const token=requestToken.token;
  pending=true;submit.disabled=true;$('close').disabled=true;$('back').disabled=true;
  if(other)other.disabled=true;
  $('failed').textContent='';
  try{
   const result=await api('/api/pedidos','POST',{token,items,...customer});
   cart=[];draft={};requestToken=null;remember();
   modal('Solicitação '+result.number,`<section class="finish"><p><strong>${e(result.status)}</strong></p>${result.whatsAppUrl?'<p>O WhatsApp será aberto com o resumo. Toque em Enviar para continuar.</p><a class="primary" href="'+e(result.whatsAppUrl)+'">Abrir WhatsApp da COUBALI</a>':'<p>Resumo de teste. Nenhuma mensagem será enviada.</p>'}<pre>${e(result.summary)}</pre><p>A equipe pode consultar a ficha e as fotos pelo número da solicitação.</p></section>`);
   if(result.whatsAppUrl)location.assign(result.whatsAppUrl);
  }catch(error){
   if(!form.isConnected)return;
   if(error.profileRequired){draft={};requestToken=null;renderCheckout(null,error.message);return;}
   if(error.errors&&!saved)showErrors(error.errors);
   $('failed').textContent=error.message;
   if(error.status===409)await refresh().catch(()=>{});
  }finally{pending=false;if(form.isConnected){submit.disabled=false;$('close').disabled=false;$('back').disabled=false;if(other)other.disabled=false;}}
 };
}
function openFromUrl(){
 const ref=new URL(location.href).searchParams.get('produto');
 if(!ref)return;
 const product=catalog.find(p=>p.ref===ref);
 if(product)detail(product);else notice('Produto indisponível.');
}
dialog.addEventListener('cancel',event=>{if(pending)event.preventDefault();});
dialog.addEventListener('close',()=>{
 const url=new URL(location.href);
 if(url.searchParams.has('produto')){url.searchParams.delete('produto');history.replaceState(null,'',url);}
});
const filters=$('filters');
filters.addEventListener('pointerover',event=>{
 const group=event.target.closest('.categoryFilter');
 if(event.pointerType==='mouse'&&group&&!group.contains(event.relatedTarget))showCategoryMenu(group.querySelector('[data-category]'));
});
filters.addEventListener('pointerout',event=>{
 const group=event.target.closest('.categoryFilter');
 if(event.pointerType==='mouse'&&group&&!group.contains(event.relatedTarget)&&!group.querySelector('.categoryOptions').contains(document.activeElement))showCategoryMenu();
});
filters.addEventListener('keydown',event=>{
 const open=event.target.closest('.categoryFilter')?.querySelector('[aria-expanded="true"]');
 if(event.key==='Escape'&&open){event.preventDefault();showCategoryMenu();open.focus();}
});
filters.addEventListener('focusout',event=>{if(!filters.contains(event.relatedTarget))showCategoryMenu();});
document.addEventListener('click',event=>{
 const option=event.target.closest('[data-subcategory]');
 if(option){
  const name=option.closest('.categoryFilter').querySelector('[data-category]').dataset.category;
  selectCatalogFilter(name,option.dataset.subcategory);
  [...filters.querySelectorAll('[data-category]')].find(button=>button.dataset.category===focusCategory)?.focus();
  return;
 }
 if(!filters.contains(event.target))showCategoryMenu();
 const category=event.target.closest('[data-category]');
 if(category?.hasAttribute('aria-controls')){showCategoryMenu(category);return;}
 if(category){selectCatalogFilter(category.dataset.category);if(category.closest('nav'))$('catalogo').scrollIntoView();return;}
 const link=event.target.closest('[data-product]');
 if(link&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
  event.preventDefault();history.pushState(null,'',link.href);openFromUrl();
 }
});
window.addEventListener('popstate',()=>{
 restoreCatalogFilter();render();
 if(new URL(location.href).searchParams.has('produto'))openFromUrl();
 else if(dialog.open)dialog.close();
});
$('search').oninput=render;
$('subcategory').onchange=event=>selectCatalogFilter(focusCategory,event.target.value);
$('cart').onclick=()=>{if(!pending)showCart();};
function catalogClassifications(product){
 const links=(product.classifications||[product]).map(classifyProduct);
 const wallets=new Set();
 for(const {category,subcategory} of links){
  const names=[category,subcategory].map(categoryKey);
  if(names.some(name=>/^carteiras? masculinas?$/.test(name)))wallets.add(walletSubcategories[0]);
  if(names.some(name=>/^carteiras? femininas?$/.test(name)))wallets.add(walletSubcategories[1]);
 }
 const existingWallets=links.filter(link=>categoryKey(link.category)===categoryKey(walletCategory));
 if(existingWallets.length&&!wallets.size)wallets.add('');
 return [...links.filter(link=>!existingWallets.includes(link)),...[...wallets].map(subcategory=>({category:walletCategory,subcategory}))];
}
async function refresh(){
 catalog=(await api('/api/catalogo')).map(p=>({...p,...classifyProduct(p),classifications:catalogClassifications(p)}));
 restoreCatalogFilter();
 render();
}
remember();
refresh().then(()=>{
 if(focusCategory!=='Todos'&&!new URLSearchParams(location.search).has('produto'))$('catalogo').scrollIntoView();
 openFromUrl();
}).catch(error=>$('results').textContent=error.message);
