export const $ = id=>document.getElementById(id);
export const escape = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function image(src,alt,cls=''){
 return src?'<img class="'+escape(cls)+'" src="'+escape(src)+'" alt="'+escape(alt)+'">':'<div class="placeholder '+escape(cls)+'" role="img" aria-label="Foto indisponível">Foto indisponível</div>';
}
export async function api(path,method='GET',data){
 const response=await fetch(path,method==='GET'?{}:{method,headers:{'Content-Type':'application/json','X-Coubali':'1'},body:JSON.stringify(data)});
 const result=await response.json();
 if(!response.ok) throw Object.assign(new Error(result.message),{status:response.status,errors:result.errors,profileRequired:result.profileRequired});
 return result;
}
