import {$,escape as e,image,api} from './ui.mjs';
import {fields,money,storeCategories,categoryKey,classifyProduct,uniqueCategories} from './shared.mjs';
const area=$('teamBody');
let products=[];
let registeredClassifications=[];
let referenceQuery='';
const previousViews=[];
let navigating=false;
function login(){
 previousViews.length=0;
 $('logout').hidden=true;
 area.innerHTML='<p class="muted">Use o código da equipe configurado no Railway.</p><form id="login"><label class="field">Código de acesso da equipe<input type="password" name="code" required autocomplete="current-password"></label><button class="primary">Entrar</button><p class="error" id="staffError" role="alert"></p></form>';
 $('login').onsubmit=async event=>{
  event.preventDefault();
  try {await api('/api/login','POST',Object.fromEntries(new FormData(event.currentTarget)));teamHome();if(location.hash.startsWith('#pedido-'))await openTeamView(orders);}
  catch(error){$('staffError').textContent=error.message;}
 };
}
function toolbar(){
 return '<nav class="toolbar" aria-label="Navegação do painel">'+(previousViews.length?'<button class="secondary" type="button" id="backInTeam">Voltar</button>':'')+'<button class="secondary" type="button" id="teamHome">Menu do painel</button></nav>';
}
function teamHome(){
 previousViews.length=0;
 $('logout').hidden=true;
 area.innerHTML='<nav class="teamMainMenu" aria-label="Menu da equipe">'+
  '<button type="button" id="classifications">Categorias</button>'+
  '<button type="button" id="products">Produtos</button>'+
  '<button type="button" id="orders">Histórico de pedidos</button>'+
  '<button type="button" id="clients">Clientes</button>'+
  '<button type="button" id="storefront">Alterar imagem da vitrine</button>'+
  '<button type="button" id="holidayTheme">Tema natalino</button>'+
  '<button type="button" id="menuLogout">Sair</button></nav><p id="menuError" class="error" role="alert"></p>';
 bind();
 $('menuLogout').onclick=signOut;
}
async function openTeamView(render){
 if(navigating)return;
 navigating=true;
 const previous=document.createDocumentFragment();
 const focus=document.activeElement;
 const scrollTop=window.scrollY;
 const productList=!!$('referenceSearch');
 const logoutHidden=$('logout').hidden;
 previous.append(...area.childNodes);
 previousViews.push({previous,focus,scrollTop,productList,logoutHidden});
 try{await render();window.scrollTo(0,0);}
 finally{navigating=false;}
}
async function backInTeam(){
 if(navigating)return;
 const view=previousViews.pop();
 if(!view)return;
 if(view.productList)await dashboard();
 else {
  area.replaceChildren(view.previous);
  $('logout').hidden=view.logoutHidden;
 }
 if(view.focus?.isConnected)view.focus.focus({preventScroll:true});
 window.scrollTo(0,view.scrollTop);
}
function bind(){
 const sections={products:dashboard,orders,clients,storefront,holidayTheme,classifications:manageClassifications};
 for(const [id,render] of Object.entries(sections))if($(id))$(id).onclick=()=>openTeamView(render);
 if($('teamHome'))$('teamHome').onclick=()=>{teamHome();window.scrollTo(0,0);};
 if($('backInTeam'))$('backInTeam').onclick=backInTeam;
}
async function dashboard(){
 try {[products,registeredClassifications]=await Promise.all([api('/api/equipe/produtos'),api('/api/equipe/classificacoes')]);}
 catch(error){if(error.status===401){login();return;}area.textContent=error.message;return;}
 $('logout').hidden=false;
 area.innerHTML=toolbar()+`<h2>Produtos</h2><button class="primary" id="newProduct">Cadastrar produto</button>
 <form id="referenceSearch" role="search" aria-label="Buscar produtos por referência">
  <label class="field">Referência do produto<input id="referenceQuery" type="search" placeholder="Ex.: 3697" value="${e(referenceQuery)}" autocomplete="off"></label>
  <div class="toolbar"><button class="secondary" type="submit">Buscar</button><button class="linkButton" type="button" id="clearReference">Limpar busca</button></div>
 </form>
 <p id="referenceResults" class="muted" role="status"></p>
 <p id="productFeedback" role="status"></p>
 <div class="staffList">${products.map(p=>`<article class="productRow">
  <div><strong>${e(p.name)}</strong><p>${e(p.ref)} · ${e(p.category)} · ${p.active?'Ativo':'Inativo'}</p>${p.hasPhoto?image('/api/equipe/produtos/miniatura?'+new URLSearchParams({ref:p.ref}),'Foto de '+p.name,'productThumbnail',true):''}</div>
  <div class="toolbar">
   <button class="secondary" data-edit="${e(p.ref)}">Editar</button>
   <button class="secondary" data-action="${p.active?'inativar':'reativar'}" data-ref="${e(p.ref)}">${p.active?'Inativar':'Reativar'}</button>
   <button class="linkButton" data-action="excluir" data-ref="${e(p.ref)}">Excluir</button>
  </div></article>`).join('')||'<p>Nenhum produto cadastrado.</p>'}</div>
 <dialog id="deleteProduct" aria-labelledby="deleteProductTitle"><div class="dialogTop"><h2 id="deleteProductTitle">Excluir produto?</h2></div><p id="deleteProductNote"></p>
 <div class="toolbar"><button type="button" class="secondary" id="cancelDelete" autofocus>Cancelar</button><button type="button" class="primary" id="confirmDelete">Confirmar exclusão</button></div></dialog>`;
 bind();$('newProduct').onclick=()=>openTeamView(()=>editor());
 const search=$('referenceQuery');
 const rows=[...area.querySelectorAll('.staffList .productRow')];
 function filterByReference(){
  referenceQuery=search.value;
  const query=referenceQuery.trim().toLocaleLowerCase('pt-BR');
  let count=0;
  rows.forEach((row,index)=>{
   row.hidden=!products[index].ref.toLocaleLowerCase('pt-BR').includes(query);
   if(!row.hidden)count++;
  });
  $('referenceResults').textContent=query?(count===0?'Nenhum produto encontrado para essa referência.':count===1?'1 produto encontrado':count+' produtos encontrados'):'';
  $('clearReference').hidden=!referenceQuery;
 }
 $('referenceSearch').onsubmit=event=>{event.preventDefault();filterByReference();};
 search.oninput=filterByReference;
 $('clearReference').onclick=()=>{search.value='';filterByReference();search.focus();};
 filterByReference();
 for(const button of area.querySelectorAll('[data-edit]'))button.onclick=async()=>{
  const status=$('productFeedback');
  button.disabled=true;status.className='';status.textContent='Carregando produto…';
  try {
   const product=await api('/api/equipe/produtos?'+new URLSearchParams({ref:button.dataset.edit}));
   if(button.isConnected){status.textContent='';await openTeamView(()=>editor(product));}
  }catch(error){status.className='error';status.textContent=error.message;}
  finally {button.disabled=false;}
 };
 const confirm=$('deleteProduct');
 $('cancelDelete').onclick=()=>confirm.close();
 for(const button of area.querySelectorAll('[data-action]')){
  button.onclick=()=>{
   const {action,ref}=button.dataset;
   if(action!=='excluir'){changeProduct(button,action,ref);return;}
   const product=products.find(p=>p.ref===ref);
   if(!product)return;
   $('deleteProductNote').textContent='Excluir '+product.name+' ('+ref+') do catálogo? Para ocultar e poder recuperar depois, escolha Inativar na lista.';
   $('confirmDelete').onclick=()=>{confirm.close();changeProduct(button,action,ref);};
   confirm.showModal();
  };
 }
}
const options=names=>names.map(name=>'<option value="'+e(name)+'">'+e(name)+'</option>').join('');
async function manageClassifications(){
 area.innerHTML=toolbar()+'<h2>Categorias</h2><div class="toolbar"><button type="button" class="primary" data-taxonomy="create">Cadastrar categoria</button></div>'+
  '<p id="classificationStatus" role="status">Carregando categorias…</p><div id="classificationList" class="taxonomyList"></div>'+
  '<dialog id="taxonomyDialog" aria-labelledby="taxonomyTitle"><form id="taxonomyForm"><h2 id="taxonomyTitle"></h2><div id="taxonomyFields"></div>'+
  '<div class="toolbar"><button type="button" class="secondary" id="cancelTaxonomy">Cancelar</button><button type="submit" class="primary" id="submitTaxonomy">Salvar</button></div>'+
  '<p id="taxonomyError" class="error" role="alert"></p></form></dialog>';
 bind();
 const list=$('classificationList'),status=$('classificationStatus'),dialog=$('taxonomyDialog'),form=$('taxonomyForm');
 const actionButton=(action,label)=>'<button class="secondary" type="button" data-taxonomy="'+action+'">'+label+'</button>';
 function render(groups){
  registeredClassifications=groups;
  list.innerHTML=[...groups].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(category=>
   '<section class="taxonomyGroup" data-taxonomy-category="'+e(category.name)+'"><div class="taxonomyRow">'+
   '<h3>'+e(category.name)+' <small class="muted">('+category.count+')</small></h3><div class="toolbar">'+
   actionButton('create-child','Adicionar subcategoria')+actionButton('rename','Editar')+actionButton('remove','Excluir')+'</div></div>'+
   (category.subcategories.length?'<ul>'+[...category.subcategories].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(sub=>
   '<li class="taxonomyRow" data-taxonomy-child="'+e(sub.name)+'"><span>'+e(sub.name)+' <small class="muted">('+sub.count+')</small></span><div class="toolbar">'+
   actionButton('rename','Editar')+actionButton('remove','Excluir')+'</div></li>').join('')+'</ul>':'')+'</section>'
  ).join('')||'<p>Nenhuma categoria cadastrada.</p>';
 }
 let change;
 $('cancelTaxonomy').onclick=()=>dialog.close();
 const onAction=event=>{
  const button=event.target.closest('[data-taxonomy]');
  if(!button||!list.isConnected)return;
  const category=button.closest('[data-taxonomy-category]')?.dataset.taxonomyCategory||'';
  const subcategory=button.closest('[data-taxonomy-child]')?.dataset.taxonomyChild||'';
  const operation=button.dataset.taxonomy;
  const action=operation==='create-child'?'create':operation;
  const child=operation==='create-child'||!!subcategory;
  const label=child?'subcategoria':'categoria';
  change={action,level:child?'subcategory':'category',category,subcategory};
  const group=registeredClassifications.find(item=>item.name===category);
  $('taxonomyTitle').textContent={create:'Cadastrar ',rename:'Editar ',remove:'Excluir '}[action]+label;
  $('taxonomyError').textContent='';
  $('submitTaxonomy').textContent=action==='remove'?'Confirmar exclusão':'Salvar';
  const destinations=registeredClassifications.map(item=>item.name).filter(name=>name!==category);
  $('taxonomyFields').innerHTML=action!=='remove'?input('name','Nome',action==='rename'?(subcategory||category):'','text','required maxlength="60"'):
   '<p>'+e(subcategory||category)+'</p>'+(child?'<p>Os produtos vinculados ficam na categoria atual.</p>':group?.count?
    '<label class="field">Mover produtos para<select name="destination" required><option value="">Selecione a categoria de destino</option>'+options(destinations)+'</select></label>':'');
  dialog.showModal();
 };
 list.onclick=onAction;
 area.querySelector('[data-taxonomy=create]').onclick=onAction;
 form.onsubmit=async event=>{
  event.preventDefault();
  const submit=$('submitTaxonomy'),errorLabel=$('taxonomyError');
  submit.disabled=true;errorLabel.textContent='';
  try{
   const groups=await api('/api/equipe/classificacoes','POST',{...change,...Object.fromEntries(new FormData(form))});
   if(!list.isConnected)return;
   render(groups);dialog.close();status.textContent='Categorias atualizadas.';
  }catch(error){errorLabel.textContent=error.message;}
  finally{submit.disabled=false;}
 };
 try{
  const groups=await api('/api/equipe/classificacoes');
  if(list.isConnected){render(groups);status.textContent='';}
 }catch(error){if(list.isConnected)status.textContent=error.message;}
}
async function changeProduct(button,action,ref){
 const status=$('productFeedback');
 button.disabled=true;
 status.className='';status.textContent='Atualizando produto…';
 try{
  await api('/api/equipe/produtos/acao','POST',{action,ref});
  if(!status.isConnected)return;
  await dashboard();
  const message=$('productFeedback');
  if(message)message.textContent={inativar:'Produto inativado.',reativar:'Produto reativado.',excluir:'Produto excluído.'}[action];
 }catch(error){
  status.className='error';status.textContent=error.message;
 }finally{button.disabled=false;}
}
function fileData(file){
 return new Promise((resolve,reject)=>{
  if(file.size>15*1024*1024){reject(new Error('Cada arquivo pode ter até 15 MB.'));return;}
  const reader=new FileReader();
  const img=new Image();
  img.onerror=()=>reject(new Error('Não foi possível abrir a foto. Escolha um arquivo JPG, PNG ou WebP.'));
  img.onload=()=>{
   try{
    const canvas=document.createElement('canvas'),scale=Math.min(1,950/Math.max(img.naturalHeight,img.naturalWidth));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fffefa';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    resolve(canvas.toDataURL('image/jpeg',0.83));
   }catch{reject(new Error('Não foi possível preparar a foto.'));}
  };
  reader.onerror=()=>reject(new Error('Não foi possível ler a foto. Escolha o arquivo novamente.'));
  reader.onload=()=>{img.src=reader.result;};
  reader.readAsDataURL(file);
 });
}
const accept='image/jpeg,image/png,image/webp';
const input=(name,label,value='',type='text',extra='')=>'<label class="field">'+label+'<input name="'+name+'" type="'+type+'" value="'+e(value)+'" '+extra+'></label>';
function editor(p){
 const initial=p||{ref:'',name:'',category:'',subcategory:'',description:'',price:0,sale:0,active:true,colors:false,sizes:false,variants:[{stock:0}]};
 const selectedClassifications=initial.classifications||(initial.category?[initial]:[]);
 const selectedKeys=new Set(selectedClassifications.map(link=>JSON.stringify([link.category,link.subcategory||''])));
 const sortNames=(a,b)=>a.name.localeCompare(b.name,'pt-BR');
 function classificationOption(category,subcategory=''){
  const key=JSON.stringify([category,subcategory]);
  return '<label class="classificationOption'+(subcategory?' classificationChild':'')+'"><span>'+e(subcategory||category)+'</span>'+
   '<input type="checkbox" name="classification" value="'+e(key)+'"'+(selectedKeys.has(key)?' checked':'')+'></label>';
 }
 const classificationPicker='<details class="classificationPicker" id="classificationPicker"><summary><span>Categorias e subcategorias</span><span class="classificationSummary" id="classificationSummary"></span></summary>'+
  '<div class="classificationOptions">'+([...registeredClassifications].sort(sortNames).map(group=>
   '<fieldset aria-label="'+e(group.name)+'">'+classificationOption(group.name)+
   [...group.subcategories].sort(sortNames).map(sub=>classificationOption(group.name,sub.name)).join('')+'</fieldset>'
  ).join('')||'<p>Cadastre uma categoria no menu Categorias para começar.</p>')+'</div></details>';
 area.innerHTML=toolbar()+`<h2>${p?'Editar produto':'Cadastrar produto'}</h2><form id="editor">
 <div class="formGrid">${input('ref','Referência',initial.ref,'text','required maxlength="50"')}${input('name','Nome',initial.name,'text','required maxlength="100"')}
 ${classificationPicker}
 ${input('price','Preço em reais',initial.price?initial.price/100:'','number','required min="0.01" max="999999.99" step="0.01"')}${input('sale','Preço promocional (opcional)',initial.sale?initial.sale/100:'','number','min="0.01" max="999999.99" step="0.01"')}</div>
 <label class="field">Descrição<textarea name="description" maxlength="1800" rows="7" aria-describedby="descriptionHelp">${e(initial.description)}</textarea><small id="descriptionHelp" class="muted">Separe os parágrafos com uma linha em branco. Escreva cada medida, material ou aviso em sua própria linha.</small></label>
 <label class="field">Foto principal<input name="mainPhoto" type="file" accept="${accept}"></label>${initial.photo?image(initial.photo,'Foto principal atual','smallImage')+' <label><input type="checkbox" name="clearMain"> Remover foto principal atual</label>':''}
 <div class="toolbar"><label><input name="active" type="checkbox" ${initial.active?'checked':''}> Visível na vitrine</label><label><input id="hasColor" name="colors" type="checkbox" ${initial.colors?'checked':''}> Tem cores</label><label><input id="hasSize" name="sizes" type="checkbox" ${initial.sizes?'checked':''}> Tem numeração/tamanho</label></div>
 <h3>Combinações e estoque</h3><p class="muted">O preço da cor vale para todos os tamanhos dela. Em branco, usa o preço ou a promoção do produto. Desmarque uma combinação para ocultá-la da vitrine sem perder seu estoque.</p><div id="variants"></div><div class="toolbar"><button class="secondary" type="button" id="newVariant">+ Adicionar combinação</button><button class="primary" id="saveProduct">Salvar produto</button></div>
 <p class="error" role="alert" id="staffError"></p></form>`;
 bind();
 const picker=$('classificationPicker');
 function updateClassificationSummary(){
  const checked=[...picker.querySelectorAll('input:checked')];
  $('classificationSummary').innerHTML=checked.length?checked.map(option=>{
   const [category,sub]=JSON.parse(option.value);
   return '<span>'+e(sub?category+' — '+sub:category)+'</span>';
  }).join(''):'<span>Selecione as opções cadastradas</span>';
 }
 picker.onchange=updateClassificationSummary;
 updateClassificationSummary();
 const variants=$('variants');
 const rows=()=>[...variants.querySelectorAll('.variant')];
 const field=(row,name)=>row.querySelector('[name='+name+']');
 const activeControl=row=>field(row,'variantActive');
 function updateGroup(group){
  const members=[...group.querySelectorAll('.variant')];
  for(const row of members) row.querySelector('[data-remove-variant]').hidden=!$('hasSize').checked&&members.length===1;
  const toggle=group.querySelector('[data-toggle-color]');
  toggle.textContent=members.some(row=>activeControl(row).checked)?'Inativar cor':'Reativar cor';
 }
 function groupRows(){
  const members=rows(),groups=new Map();
  const colors=$('hasColor').checked,sizes=$('hasSize').checked;
  variants.replaceChildren();
  for(const row of members){
   field(row,'size').required=sizes;
   field(row,'size').closest('label').hidden=!sizes;
   row.querySelector('[data-remove-variant]').hidden=colors&&!sizes;
   if(!colors){variants.append(row);continue;}
   const color=field(row,'color').value;
   const key=color.trim().toLocaleLowerCase('pt-BR')||row;
   if(!groups.has(key))groups.set(key,addGroup(color,field(row,'variantPrice').value,row.colorMedia));
   const group=groups.get(key);
   field(row,'color').value=group.querySelector('[data-group-color]').value;
   attachVariant(group,row);
   updateGroup(group);
  }
  $('newVariant').hidden=!colors&&!sizes;
  $('newVariant').textContent=colors?'+ Adicionar cor':'+ Adicionar tamanho';
 }
 function attachVariant(group,row){
  const media=group.media;
  if(row.colorMedia!==media){
   media.photos=[...new Set([...media.photos,...(row.variant.photos||[])])];
   if(!media.swatch&&row.variant.swatch){
    media.swatch=row.variant.swatch;
    media.querySelector('.currentSwatch').innerHTML=image(media.swatch,'Amostra atual','smallImage');
   }
   media.renderPhotos();
  }
  row.colorMedia=media;
  group.querySelector('.variantSizes').append(row);
 }
 function addGroup(color='',price='',media=createMedia()){
  const group=document.createElement('section');
  group.className='variantGroup';
  const sizes=$('hasSize').checked;
  group.innerHTML='<div class="formGrid">'+input('groupColor','Cor',color,'text','required maxlength="60" data-group-color')+
   input('groupPrice','Preço da cor em reais (opcional)',price,'number','min="0.01" max="999999.99" step="0.01"')+'</div>'+
   '<div class="toolbar"><button class="secondary" type="button" data-add-size '+(sizes?'':'hidden')+'>+ Adicionar tamanho</button>'+
   '<button class="secondary" type="button" data-toggle-color>Inativar cor</button><button class="linkButton" type="button" data-remove-color>Remover cor</button></div><div class="variantSizes"></div>';
  group.media=media;
  group.insertBefore(media,group.querySelector('.variantSizes'));
  const colorInput=field(group,'groupColor'),priceInput=field(group,'groupPrice');
  colorInput.oninput=()=>{for(const row of group.querySelectorAll('.variant'))field(row,'color').value=colorInput.value;};
  priceInput.oninput=()=>{for(const row of group.querySelectorAll('.variant'))field(row,'variantPrice').value=priceInput.value;};
  group.querySelector('[data-add-size]').onclick=()=>{
   const row=addVariant({color:colorInput.value,price:priceInput.value?Math.round(priceInput.valueAsNumber*100):null,stock:0},group);
   field(row,'size').focus();
  };
  group.querySelector('[data-toggle-color]').onclick=()=>{
   const controls=[...group.querySelectorAll('[name=variantActive]')];
   const active=!controls.some(control=>control.checked);
   for(const control of controls)control.checked=active;
   updateGroup(group);
  };
  group.querySelector('[data-remove-color]').onclick=()=>{
   if(rows().length===group.querySelectorAll('.variant').length){$('staffError').textContent='É necessário manter uma combinação.';return;}
   group.remove();
  };
  variants.append(group);
  return group;
 }
 function createMedia(){
  const row=document.createElement('details');
  row.className='variantMedia';
  row.photos=[];
  row.innerHTML=`<summary>Fotos da variação</summary>
  <div class="variantPhotoField">
   <label class="field">Adicionar fotos de detalhes<input name="photos" type="file" accept="${accept}" multiple></label>
   <p class="muted">Escolha uma ou mais fotos por vez.  <span class="variantPhotoCount" aria-live="polite"></span></p>
   <ul class="variantPhotos" aria-label="Fotos desta variação" hidden></ul>
   <p class="error variantPhotoStatus" role="alert"></p>
  </div>
  <label class="field">Foto redonda da cor<input name="swatch" type="file" accept="${accept}"></label><div class="currentSwatch"></div>
  `;
  const gallery=row.querySelector('.variantPhotos');
  const picker=row.querySelector('[name=photos]');
  const status=row.querySelector('.variantPhotoStatus');
  function renderPhotos(){
   gallery.innerHTML=row.photos.map((src,index)=>'<li>'+image(src,'Foto '+(index+1),'smallImage')+
    '<button class="linkButton" type="button" data-remove-photo="'+index+'" aria-label="Remover foto '+(index+1)+'">Remover</button></li>').join('');
   gallery.hidden=!row.photos.length;
   row.querySelector('.variantPhotoCount').textContent=row.photos.length+' de 10 fotos';
  }
  gallery.onclick=event=>{
   const button=event.target.closest('[data-remove-photo]');
   if(!button||row.loadingPhotos||$('saveProduct').disabled)return;
   row.edited=true;
   row.photos.splice(Number(button.dataset.removePhoto),1);
   renderPhotos();
   picker.focus();
  };
  picker.onchange=async()=>{
   const selected=[...picker.files];
   picker.value='';
   if(!selected.length)return;
   status.textContent='';
   if(row.photos.length+selected.length>10){status.textContent='Esta variação aceita até 10 fotos.';return;}
   row.edited=true;row.loadingPhotos=true;picker.disabled=true;
   try {
    for(const file of selected)row.photos.push(await fileData(file));
   }catch(error){status.textContent=error.message;}
   finally{row.loadingPhotos=false;picker.disabled=false;renderPhotos();}
  };
  renderPhotos();
  row.renderPhotos=renderPhotos;
  return row;
 }
 function addVariant(v={stock:0},group){
  const row=document.createElement('fieldset');
  row.className='variant';
  row.variant=v;
  row.innerHTML=`<div class="formGrid">${input('color','',v.color,'hidden')}${input('size','Numeração ou tamanho',v.size)}${input('stock','Quantidade disponível',v.stock,'number','required min="0" max="999999" step="1"')}${input('variantPrice','',v.price!=null?v.price/100:'','hidden')}</div>
  <label><input type="checkbox" name="variantActive" ${v.active!==false?'checked':''}> Combinação ativa na vitrine</label>
  <button class="linkButton" type="button" data-remove-variant>Remover combinação</button>`;
  const colors=$('hasColor').checked,sizes=$('hasSize').checked;
  field(row,'size').required=sizes;
  field(row,'size').closest('label').hidden=!sizes;
  activeControl(row).onchange=()=>{const owner=row.closest('.variantGroup');if(owner)updateGroup(owner);};
  row.querySelector('[data-remove-variant]').hidden=colors&&!sizes;
  row.querySelector('[data-remove-variant]').onclick=()=>{
   if(rows().length<2){$('staffError').textContent='É necessário manter uma combinação.';return;}
   const owner=row.closest('.variantGroup');
   row.remove();
   if(owner){if(owner.querySelector('.variant'))updateGroup(owner);else owner.remove();}
  };
  if(group){attachVariant(group,row);updateGroup(group);}
  else variants.append(row);
  return row;
 }
 for(const v of initial.variants)addVariant(v);
 groupRows();
 $('hasColor').onchange=groupRows;$('hasSize').onchange=groupRows;
 $('newVariant').onclick=()=>{
  if($('hasColor').checked){const group=addGroup();addVariant({stock:0},group);field(group,'groupColor').focus();}
  else field(addVariant(),'size').focus();
 };
 $('editor').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget,data=new FormData(form),errorLabel=$('staffError'),submit=$('saveProduct');
  if(submit.disabled)return;
  const classifications=data.getAll('classification').map(value=>{
   const [category,subcategory]=JSON.parse(value);
   return {category,subcategory};
  });
  if(!classifications.length){errorLabel.textContent='Selecione ao menos uma categoria ou subcategoria.';picker.open=true;picker.querySelector('summary').focus();return;}
  const mediaGroups=[...variants.querySelectorAll('.variantMedia')];
  if(mediaGroups.some(media=>media.edited&&media.photos.length>10)){errorLabel.textContent='Deixe até 10 fotos por cor antes de salvar.';return;}
  if(mediaGroups.some(media=>media.loadingPhotos)){errorLabel.textContent='Aguarde as fotos terminarem de carregar e salve novamente.';return;}
  submit.disabled=true;errorLabel.textContent='';
  const dataFor=async (file,existing)=>file?.size?await fileData(file):existing||'';
  try{
   const value={original:p?.ref,ref:data.get('ref'),name:data.get('name'),classifications,description:data.get('description'),price:Math.round(Number(data.get('price'))*100),sale:Math.round(Number(data.get('sale'))*100),
    active:data.has('active'),colors:data.has('colors'),sizes:data.has('sizes'),photo:await dataFor(data.get('mainPhoto'),data.has('clearMain')?'':p?.photo),variants:[]};
   const lookup=(row,name)=>row.querySelector('[name='+name+']');
   const sharedMedia=new Map();
   for(const row of rows()){
    const old=row.variant;
    const media=row.closest('.variantGroup')?.media;
    let photos={photos:old.photos||[],swatch:old.swatch||''};
    if(media&&media.photos.length<=10){
     if(sharedMedia.has(media))photos={mediaFrom:sharedMedia.get(media)};
     else{
      sharedMedia.set(media,value.variants.length);
      photos={photos:media.photos,swatch:await dataFor(field(media,'swatch').files[0],media.swatch)};
     }
    }else if(media){
     photos.swatch=await dataFor(field(media,'swatch').files[0],old.swatch||media.swatch);
     if(!old.id)photos.photos=media.photos.slice(0,10);
    }
    const priceField=lookup(row,'variantPrice');
    value.variants.push({id:old.id,active:lookup(row,'variantActive').checked,price:priceField.value?Math.round(Number(priceField.value)*100):null,color:lookup(row,'color').value,size:lookup(row,'size').value,stock:lookup(row,'stock').valueAsNumber,...photos});
   }
   const saved=await api('/api/equipe/produtos','PUT',value);
   if(!form.isConnected)return;
   const query=referenceQuery.trim().toLocaleLowerCase('pt-BR');
   if(p&&query&&!saved.ref.toLocaleLowerCase('pt-BR').includes(query))referenceQuery=saved.ref;
   previousViews.length=0;
   await dashboard();
   const status=$('productFeedback');
   if(status)status.textContent='Produto salvo.';
   if(p){
    const editButton=[...area.querySelectorAll('[data-edit]')].find(button=>button.dataset.edit===saved.ref);
    if(editButton){
     editButton.closest('.productRow').scrollIntoView({block:'center'});
     editButton.focus({preventScroll:true});
    }
   }
  }catch(error){errorLabel.textContent=error.message;}
  finally{submit.disabled=false;}
 };
}
async function holidayTheme(){
 area.innerHTML=toolbar()+'<h2>Tema natalino</h2><p id="themeLoading" role="status">Carregando…</p>';
 bind();
 const loading=$('themeLoading');
 let enabled;
 try{
  const result=await api('/api/equipe/vitrine/tema');
  enabled=result.enabled;
 }catch(error){
  if(!loading.isConnected)return;
  if(error.status===401){login();return;}
  loading.className='error';loading.textContent=error.message;return;
 }
 if(!loading.isConnected)return;
 area.innerHTML=toolbar()+'<h2>Tema natalino</h2><p id="themeStatus" role="status"></p><div class="toolbar"><button type="button" class="primary" id="toggleTheme"></button></div><p class="error" role="alert" id="themeError"></p>';
 bind();
 const toggle=$('toggleTheme'),status=$('themeStatus'),errorLabel=$('themeError');
 function updateLabel(){
  status.textContent=enabled?'A decoração natalina está visível na vitrine.':'A decoração natalina está desativada na vitrine.';
  toggle.textContent=enabled?'Desativar tema natalino':'Ativar tema natalino';
 }
 updateLabel();
 toggle.onclick=async()=>{
  toggle.disabled=true;errorLabel.textContent='';
  try{
   enabled=(await api('/api/equipe/vitrine/tema','PUT',{enabled:!enabled})).enabled;
   updateLabel();
  }catch(error){
   if(error.status===401&&toggle.isConnected){login();return;}
   errorLabel.textContent=error.message;
  }finally{toggle.disabled=false;}
 };
}
function storefront(){
 area.innerHTML=toolbar()+`<h2>Imagem de destaque da vitrine</h2>
 <img class="bannerPreview" id="bannerPreview" src="/api/vitrine/imagem" alt="Prévia da imagem de destaque">
 <form id="bannerForm">
  <label class="field">Nova imagem<input id="bannerFile" type="file" accept="${accept}" required></label>
  <p class="muted">JPG, PNG ou WebP. A imagem pode ser recortada para se ajustar à tela.</p>
  <div class="toolbar"><button class="primary" id="saveBanner">Salvar imagem</button></div>
  <p id="bannerStatus" role="status"></p>
 </form>`;
 bind();
 const form=$('bannerForm'), picker=$('bannerFile'), button=$('saveBanner'), status=$('bannerStatus'), preview=$('bannerPreview');
 let selected='';
 picker.onchange=async()=>{
  const file=picker.files[0];
  selected='';status.textContent='';status.className='';button.disabled=true;
  if(!file){preview.src='/api/vitrine/imagem';return;}
  try {
   const image=await fileData(file);
   if(picker.files[0]!==file)return;
   selected=image;preview.src=selected;button.disabled=false;
  } catch(error) {
   if(picker.files[0]!==file)return;
   picker.value='';preview.src='/api/vitrine/imagem';
   status.className='error';status.textContent=error.message;
  }
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(!selected||button.disabled)return;
  button.disabled=true;picker.disabled=true;status.className='';status.textContent='Salvando imagem…';
  try {
   await api('/api/equipe/vitrine/imagem','PUT',{photo:selected});
   selected='';picker.value='';preview.src='/api/vitrine/imagem?v='+Date.now();
   status.textContent='Imagem atualizada na vitrine.';
  }catch(error){status.className='error';status.textContent=error.message;}
  finally{button.disabled=!selected;picker.disabled=false;}
 };
}
async function clients(){
 try{
  const records=await api('/api/equipe/clientes');
  area.innerHTML=toolbar()+'<h2>Clientes</h2><label class="field">Buscar cliente<input id="customerSearch" type="search" placeholder="Nome, CPF ou telefone"></label><div id="customerList"></div>';
  bind();
  const search=$('customerSearch'),list=$('customerList');
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function render(){
   const query=normalize(search.value.trim()),digits=query.replace(/\D/g,'');
   const matches=records.filter(({profile:p})=>normalize(p.name).includes(query)||Boolean(digits&&/^[\d.()+\s-]+$/.test(query)&&[p.cpf,p.phone].some(value=>String(value||'').replace(/\D/g,'').includes(digits))));
   list.innerHTML=matches.map(({profile:p})=>`<details><summary><strong>${e(p.name)}</strong></summary><dl>${fields.map(([key,label])=>'<dt>'+label+'</dt><dd>'+e(p[key]||'—')+'</dd>').join('')}</dl></details>`).join('')||'<p>Nenhum cadastro encontrado.</p>';
  }
  search.oninput=render;render();
 }catch(error){if(error.status===401)login();else area.textContent=error.message;}
}
async function orders(){
 try{
  const values=await api('/api/equipe/pedidos');
  area.innerHTML=toolbar()+'<h2>Histórico de pedidos</h2><p class="muted">As solicitações aguardam confirmação da equipe.</p>'+
   (values.map(order=>`<details id="pedido-${e(order.number)}"><summary><strong>${e(order.number)}</strong> · ${order.mode==='public'?'Pedido da loja':'Teste'} · ${e(order.status)} · ${money(order.subtotal)}</summary>
    <dl>${fields.map(([key,label])=>'<dt>'+label+'</dt><dd>'+e(order.profile[key]||'—')+'</dd>').join('')}</dl>
    ${order.items.map(item=>'<article class="cartLine">'+image(item.photo,item.name)+'<div><strong>'+e(item.name)+'</strong><p>'+[item.ref,item.color,item.size,item.quantity+' un.',money(item.price*item.quantity)].filter(Boolean).map(e).join(' · ')+'</p></div></article>').join('')}</details>`).join('')||'<p>Nenhuma solicitação registrada.</p>');
  bind();
  const selected=document.getElementById(location.hash.slice(1));
  if(selected){selected.open=true;selected.scrollIntoView();}
 }catch(error){if(error.status===401)login();else area.textContent=error.message;}
}
async function signOut(event){
 const button=event.currentTarget;
 button.disabled=true;
 try{await api('/api/equipe/sair','POST',{});login();}
 catch(error){
  if(error.status===401){login();return;}
  const status=$('menuError');
  if(status)status.textContent=error.message;
 }finally{button.disabled=false;}
}
$('logout').onclick=signOut;
try{
 await api('/api/equipe/produtos');
 teamHome();
 if(location.hash.startsWith('#pedido-'))await openTeamView(orders);
}catch(error){if(error.status===401)login();else area.textContent=error.message;}
