const ALLOWED_ORIGINS=new Set(['https://nekosuzuki0508.github.io','http://localhost:5500']);
const OFFICIAL='https://dm.takaratomy.co.jp';
const BASE=OFFICIAL+'/wp-content/card/cardimage/';
const EXTS=new Set(['jpg','jpeg','png','webp']);
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
function cors(origin,type='text/plain; charset=utf-8'){return {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','X-Content-Type-Options':'nosniff','Content-Type':type};}
function searchUrl(name,page){const v={suggest:'on',keyword:name,keyword_type:['card_name'],culture_cond:['単色','多色'],pagenum:String(page),samename:'show',sort:'release_new'};const u=new URL('/card/',OFFICIAL);u.searchParams.set('v',JSON.stringify(v));return u.href;}
async function search(requestUrl,origin){
  const name=(requestUrl.searchParams.get('name')||'').trim(),page=Number.parseInt(requestUrl.searchParams.get('page')||'1',10);
  if(!name||name.length>100)return new Response('カード名は1〜100文字で入力してください。',{status:400,headers:cors(origin)});
  if(!Number.isInteger(page)||page<1||page>4)return new Response('検索ページは1〜4の範囲で指定してください。',{status:400,headers:cors(origin)});
  try{const upstream=await fetch(searchUrl(name,page),{headers:{'Accept':'text/html,application/xhtml+xml','Accept-Language':'ja,en-US;q=0.8,en;q=0.6','Referer':OFFICIAL+'/card/'}});
    if(!upstream.ok)return new Response('Official card search failed: '+upstream.status,{status:502,headers:cors(origin)});
    return new Response(await upstream.text(),{status:200,headers:{...cors(origin,'text/html; charset=utf-8'),'Cache-Control':'public, max-age=180'}});
  }catch{return new Response('Official card search is temporarily unavailable.',{status:502,headers:cors(origin)});}
}
function safeImageUrl(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='dm.takaratomy.co.jp'||!u.pathname.startsWith('/wp-content/card/cardimage/'))return null;let file=u.pathname.split('/').pop();try{file=decodeURIComponent(file)}catch{}const m=file.match(/^([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})\.(jpg|jpeg|png|webp)$/i);return m&&EXTS.has(m[2].toLowerCase())?u:null;}catch{return null;}}
async function image(requestUrl,origin){
  let target=null;const direct=requestUrl.searchParams.get('url');
  if(direct)target=safeImageUrl(direct);else{const id=requestUrl.searchParams.get('id')||'',ext=(requestUrl.searchParams.get('ext')||'jpg').toLowerCase();if(ID.test(id)&&EXTS.has(ext))target=new URL(encodeURIComponent(id)+'.'+ext,BASE);}
  if(!target)return new Response('Invalid official card image URL, card ID, or extension.',{status:400,headers:cors(origin)});
  try{const upstream=await fetch(target.href,{headers:{'Referer':OFFICIAL+'/card/'}});
    if(!upstream.ok)return new Response('Official image request failed: '+upstream.status,{status:upstream.status,headers:cors(origin)});
    const type=upstream.headers.get('Content-Type')||'';if(!type.toLowerCase().startsWith('image/'))return new Response('Official response is not an image.',{status:502,headers:cors(origin)});
    return new Response(upstream.body,{status:200,headers:{...cors(origin,type),'Cache-Control':'public, max-age=86400'}});
  }catch{return new Response('Official image request failed.',{status:502,headers:cors(origin)});}
}
export default{async fetch(request){
  const u=new URL(request.url),origin=request.headers.get('Origin')||'';
  if(!ALLOWED_ORIGINS.has(origin))return new Response('Origin not allowed.',{status:403});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors(origin)});
  if(request.method!=='GET')return new Response('Method not allowed.',{status:405,headers:cors(origin)});
  if(u.searchParams.get('action')==='search')return search(u,origin);
  return image(u,origin);
}};