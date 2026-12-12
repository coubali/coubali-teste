const sample=(id,color,stock,photo,size='')=>({id,color,size,stock,photos:photo?[photo]:[],swatch:''});
export const seed = [
 {ref:'BL-101',name:'Bolsa Aurora',category:'Bolsas',subcategory:'Tote',description:'Bolsa estruturada com alça de mão e acabamento em couro. Um modelo versátil para acompanhar o seu dia.',price:48990,sale:41990,active:true,photo:'/assets/demo-0.jpg',colors:true,sizes:false,variants:[
 sample('aurora-conhaque','Conhaque',8,'/assets/demo-0.jpg'),sample('aurora-marinho','Azul-marinho',4,'/assets/demo-1.jpg'),sample('aurora-marfim','Marfim',6,'/assets/demo-2.jpg'),sample('aurora-verde','Verde-floresta',3,'/assets/demo-3.jpg')]},
 {ref:'CL-204',name:'Loafer Siena',category:'Calçados',subcategory:'Mocassins',description:'Loafer de couro com bico arredondado e costura aparente.',price:34990,sale:0,active:true,photo:'/assets/demo-4.jpg',colors:true,sizes:true,variants:[
 sample('siena-m36','Marfim',2,'/assets/demo-4.jpg','36'),sample('siena-m37','Marfim',0,'/assets/demo-4.jpg','37'),sample('siena-m38','Marfim',5,'/assets/demo-4.jpg','38'),sample('siena-p36','Preto',0,'/assets/demo-5.jpg','36'),sample('siena-p37','Preto',3,'/assets/demo-5.jpg','37'),sample('siena-p39','Preto',2,'/assets/demo-5.jpg','39')]},
 {ref:'AC-305',name:'Carteira Dobra',category:'Acessórios',subcategory:'Carteiras',description:'Carteira dobrável com espaço para cartões e notas.',price:12990,sale:0,active:true,photo:'/assets/wallet.jpg',colors:false,sizes:false,variants:[sample('carteira-base','',9,'')]},
 {ref:'BL-999',name:'Bolsa Arquivada',category:'Bolsas',subcategory:'',description:'Peça fictícia inativa para teste do painel.',price:29990,sale:0,active:false,photo:'/assets/demo-0.jpg',colors:false,sizes:false,variants:[sample('arquivada-base','',3,'')]}
];
