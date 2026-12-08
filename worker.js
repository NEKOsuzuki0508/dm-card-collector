const ALLOWED_ORIGINS=new Set(['https://nekosuzuki0508.github.io','http://localhost:5500']);
const OFFICIAL='https://dm.takaratomy.co.jp';
const BASE=OFFICIAL+'/wp-content/card/cardimage/';
const EXTS=new Set(['jpg','jpeg','png','webp']);
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
function cors(origin,type='text/plain; charset=utf-8'){
  return {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','X-Content-Type-Options':'nosniff','Content-Type':type};
}
function reply(data,origin,status=200){
  return new Response(JSON.stringify(data),{status,headers:{...cors(origin,'application/json; charset=utf-8'),'Cache-Control':'no-store'}});
}
function searchUrl(name,page){
  const v={suggest:'on',keyword:name,keyword_type:['card_name'],culture_cond:['単色','多色'],pagenum:String(page),samename:'show',sort:'release_new'};
  const u=new URL('/card/',OFFICIAL);u.searchParams.set('v',JSON.stringify(v));return u.href;
}
function readAttr(tag,name){
  const re=new RegExp(name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i');
  const m=tag.match(re);return m?(m[1]??m[2]??m[3]??''):'';
}
function decodeHtml(s){
  return String(s||'').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)));
}
function cleanText(s){
  return decodeHtml(String(s||'').replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();
}
function extractCardName(html){
  const h1=html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if(h1){const value=cleanText(h1[1]);if(value&&value!=='カード検索')return value;}
  const og=html.match(/<meta\b[^>]*property=["']og:title["'][^>]*>/i);
  if(og){const value=cleanText(readAttr(og[0],'content')).replace(/\s*\|\s*デュエル・マスターズ.*$/,'').trim();if(value)return value;}
  const title=html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return title?cleanText(title[1]).replace(/\s*\|\s*デュエル・マスターズ.*$/,'').trim():'';
}
function normalizeName(s){
  return String(s||'').normalize('NFKC').toLocaleLowerCase('ja').replace(/[\s\p{P}\p{S}]/gu,'');
}
function attributeMap(item){
  const map={};for(const a of item.attributes||[])map[a.name]=a.value;return map;
}
async function getCardName(detailUrl){
  const r=await fetch(detailUrl,{headers:{'Accept':'text/html,application/xhtml+xml','Accept-Language':'ja,en-US;q=0.8,en;q=0.6','Referer':OFFICIAL+'/card/'}});
  if(!r.ok)return '';return extractCardName(await r.text());
}
async function search(requestUrl,origin,env){
  const name=(requestUrl.searchParams.get('name')||'').trim();
  const page=Number.parseInt(requestUrl.searchParams.get('page')||'1',10);
  if(!name||name.length>100)return reply({error:'INVALID_QUERY',message:'カード名は1〜100文字で入力してください。'},origin,400);
  if(!Number.isInteger(page)||page<1||page>4)return reply({error:'INVALID_PAGE',message:'検索ページは1〜4の範囲で指定してください。'},origin,400);
  if(!env.BROWSER||typeof env.BROWSER.quickAction!=='function'){
    return reply({error:'BROWSER_BINDING_REQUIRED',message:'Cloudflare WorkerにBrowser Run binding「BROWSER」が設定されていません。WorkerのSettings → BindingsからBrowser Runを追加してください。'},origin,503);
  }
  try{
    const rendered=await env.BROWSER.quickAction('scrape',{url:searchUrl(name,page),elements:[{selector:'.cardImage'}],gotoOptions:{waitUntil:'networkidle0'}});
    if(!rendered.ok){const detail=await rendered.text().catch(()=> '');return reply({error:'BROWSER_RENDER_FAILED',message:'公式カード検索ページの表示に失敗しました。'+detail.slice(0,240)},origin,502);}
    const payload=await rendered.json();
    const block=(payload.result||[]).find(x=>x.selector==='.cardImage');
    const entries=block?.results||[],candidates=[],seen=new Set();
    for(const item of entries){
      const attrs=attributeMap(item),href=attrs['data-href']||attrs.href||'';
      if(!href)continue;
      let detail;try{detail=new URL(href,OFFICIAL)}catch{continue}
      if(detail.origin!==OFFICIAL||detail.pathname!='/card/detail/')continue;
      const id=detail.searchParams.get('id')||'';
      if(!ID.test(id)||seen.has(id.toLowerCase()))continue;
      seen.add(id.toLowerCase());
      const src=attrs.src||'',ext=(src.match(/\.([a-z0-9]+)(?:[?#]|$)/i)||[])[1]?.toLowerCase()||'jpg';
      candidates.push({id,detailUrl:detail.href,preferredExt:EXTS.has(ext)?ext:'jpg'});
    }
    if(!candidates.length)return reply({keyword:name,page,cards:[],message:'公式検索結果からカード詳細リンクを取得できませんでした。'},origin);
    const query=normalizeName(name),cards=[];
    // Read detail pages in small batches; never infer an ID from an image filename.
    for(let i=0;i<candidates.length;i+=6){
      const checked=await Promise.all(candidates.slice(i,i+6).map(async c=>{
        try{const cardName=await getCardName(c.detailUrl);if(!cardName||!normalizeName(cardName).includes(query))return null;return {id:c.id,name:cardName,detailUrl:c.detailUrl,preferredExt:c.preferredExt};}
        catch{return null}
      }));
      for(const card of checked)if(card)cards.push(card);
    }
    return reply({keyword:name,page,cards},origin);
  }catch(e){
    return reply({error:'SEARCH_FAILED',message:'公式カード検索に失敗しました：'+String(e?.message||e)},origin,502);
  }
}
function safeImageUrl(value){
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.hostname!=='dm.takaratomy.co.jp'||!u.pathname.startsWith('/wp-content/card/cardimage/'))return null;
    let file=u.pathname.split('/').pop();try{file=decodeURIComponent(file)}catch{}
    const m=file.match(/^([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})\.(jpg|jpeg|png|webp)$/i);
    return m&&EXTS.has(m[2].toLowerCase())?u:null;
  }catch{return null;}
}
async function image(requestUrl,origin){
  let target=null;const direct=requestUrl.searchParams.get('url');
  if(direct)target=safeImageUrl(direct);
  else{const id=requestUrl.searchParams.get('id')||'',ext=(requestUrl.searchParams.get('ext')||'jpg').toLowerCase();if(ID.test(id)&&EXTS.has(ext))target=new URL(encodeURIComponent(id)+'.'+ext,BASE);}
  if(!target)return new Response('Invalid official card image URL, card ID, or extension.',{status:400,headers:cors(origin)});
  try{
    const upstream=await fetch(target.href,{headers:{'Referer':OFFICIAL+'/card/'}});
    if(!upstream.ok)return new Response('Official image request failed: '+upstream.status,{status:upstream.status,headers:cors(origin)});
    const type=upstream.headers.get('Content-Type')||'';
    if(!type.toLowerCase().startsWith('image/'))return new Response('Official response is not an image.',{status:502,headers:cors(origin)});
    return new Response(upstream.body,{status:200,headers:{...cors(origin,type),'Cache-Control':'public, max-age=86400'}});
  }catch{return new Response('Official image request failed.',{status:502,headers:cors(origin)});}
}
export default{
  async fetch(request,env){
    const u=new URL(request.url),origin=request.headers.get('Origin')||'';
    if(!ALLOWED_ORIGINS.has(origin))return new Response('Origin not allowed.',{status:403});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors(origin)});
    if(request.method!=='GET')return new Response('Method not allowed.',{status:405,headers:cors(origin)});
    if(u.searchParams.get('action')==='search')return search(u,origin,env);
    return image(u,origin);
  }
};