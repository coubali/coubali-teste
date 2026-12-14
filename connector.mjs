import {money} from './shared.mjs';
export function whatsAppSummary(order,origin) {
 const lines = order.items.map(item=>[
  item.name, 'Ref. '+item.ref, item.color, item.size?'Nº '+item.size:'', 'Quantidade '+item.quantity, money(item.price*item.quantity)
 ].filter(Boolean).join(' · ')+(origin&&item.photo&&item.variantId?'\nFoto: '+origin+'/foto-produto?'+new URLSearchParams({ref:item.ref,variante:item.variantId}):''));
 const summary = ['Olá! Gostaria de finalizar a solicitação '+order.number+(order.profile?.name?' — '+order.profile.name:'')+'.','',...lines,'','Subtotal '+money(order.subtotal),'CEP '+order.cep].join('\n');
 return summary;
}

export function whatsAppUrl(summary) {
 const url=new URL('https://wa.me/5575991118070');
 url.searchParams.set('text',summary);
 return url.href;
}
