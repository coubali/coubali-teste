export const paymentNote = 'O frete será cotado na finalização pelo WhatsApp, de acordo com o CEP de entrega e o peso dos produtos.';
export const fields = [
 ['name','Nome completo','text','name'], ['cpf','CPF','text','off','numeric'],
 ['cep','CEP','text','postal-code','numeric'], ['street','Endereço (rua)','text','address-line1'],
 ['district','Bairro','text','address-level3'], ['number','Número da casa','text','off'],
 ['city','Cidade','text','address-level2'], ['phone','Telefone','tel','tel'],
 ['birth','Data de nascimento','date','bday'], ['email','E-mail (opcional)','email','email']
];
export function cleanProfile(input) {
 return Object.fromEntries(fields.map(([key])=>[key,typeof input?.[key]==='string'?input[key].trim():'']));
}
export function validateProfile(input) {
 const p = cleanProfile(input), errors = {};
 for (const [key] of fields) {
  if (!p[key] && key!=='email') errors[key]='Preencha este campo.';
  if (p[key].length>160) errors[key]='Use até 160 caracteres.';
 }
 const digits = value=>value.replace(/\D/g,'');
 const cpf = digits(p.cpf);
 const digit = n=>((cpf.slice(0,n).split('').reduce((sum,v,i)=>sum+Number(v)*(n+1-i),0)*10)%11)%10;
 if (p.name && p.name.split(/\s+/).length<2) errors.name='Informe nome e sobrenome.';
 if (p.cpf && (!/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(p.cpf) || /^(\d)\1+$/.test(cpf) || digit(9)!==Number(cpf[9]) || digit(10)!==Number(cpf[10]))) errors.cpf='Informe um CPF válido.';
 if (p.cep && !/^\d{5}-?\d{3}$/.test(p.cep)) errors.cep='Informe os oito dígitos do CEP.';
 if (p.phone && (!/^[+\d()\s-]+$/.test(p.phone) || !/^(?:55)?[1-9]\d\d{8,9}$/.test(digits(p.phone)))) errors.phone='Informe um telefone com DDD.';
 if (p.birth) {
  const date=new Date(p.birth+'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.birth) || Number.isNaN(+date) || date.toISOString().slice(0,10)!==p.birth || date>new Date() || p.birth<'1900-01-01') errors.birth='Informe uma data de nascimento válida.';
 }
 if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) errors.email='Informe um e-mail válido.';
 return errors;
}
export const money = cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);

export const variantPrice = (product,variant) => variant?.price ?? (product.sale || product.price);
export const variantOnSale = (product,variant) => variantPrice(product,variant) < product.price;

export function variantPhoto(p,v) {
 if(!p||!v) return '';
 return v.photos[0] || (p.colors ? p.variants.find(other=>other.color===v.color&&other.photos.length)?.photos[0]||'' : p.photo);
}

export const storeCategories=['Bolsas','Calçados femininos','Calçados masculinos','Acessórios','Mochilas, pastas e malas'];
export const categoryKey=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
const aliases=new Map([
 ['calcados feminino',['Calçados femininos','']], ['calcados masculino',['Calçados masculinos','']],
 ['botas feminina',['Calçados femininos','Botas femininas']], ['botas femininas',['Calçados femininos','Botas femininas']],
 ['sapatilha feminina',['Calçados femininos','Sapatilha feminina']], ['rasteira',['Calçados femininos','Rasteira']],
 ['sandalia rasteira',['Calçados femininos','Sandália rasteira']], ['saltos',['Calçados femininos','Saltos']],
 ['papetes',['Calçados femininos','Papetes']], ['mochila de costas',['Mochilas, pastas e malas','Mochila de costas']],
 ['necessarie',['Acessórios','Necessaire']], ['necessaire',['Acessórios','Necessaire']], ['porta celular',['Acessórios','Porta Celular']]
]);
export function classifyProduct(product){
 const key=categoryKey(product.category);
 const [category,fallback]=aliases.get(key)??[storeCategories.find(name=>categoryKey(name)===key)??product.category,''];
 return {category,subcategory:product.subcategory||fallback};
}
export function uniqueCategories(values){
 const names=new Map();
 for(const name of values){const key=categoryKey(name);if(key&&!names.has(key))names.set(key,name);}
 return [...names.values()];
}
