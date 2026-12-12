import {money} from './shared.mjs';
export function whatsAppSummary(order) {
 const lines = order.items.map(item=>[
  item.name, 'Ref. '+item.ref, item.color, item.size?'Nº '+item.size:'', 'Quantidade '+item.quantity, money(item.price*item.quantity)
 ].filter(Boolean).join(' · '));
 const summary = ['Olá! Gostaria de finalizar a solicitação '+order.number+'.','',...lines,'','Subtotal '+money(order.subtotal),'CEP '+order.cep].join('\n');
 return summary;
}
