const ALLOWED_ORIGINS=new Set(['https://nekosuzuki0508.github.io','http://localhost:5500']);
const OFFICIAL='https://dm.takaratomy.co.jp';
const BASE=OFFICIAL+'/wp-content/card/cardimage/';
const EXTS=new Set(['jpg','jpeg','png','webp']);
const ID=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
function cors(origin,type='text/plain; charset=utf-8'){
  const headers={
    'Access-Control-Allow-Methods':'GET, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type',
    'Vary':'Origin',
    'X-Content-Type-Options':'nosniff',
    'Content-Type':type
  };
  // Ordinary <img> requests may omit Origin. Do not emit an empty ACAO header.
  if(origin)headers['Access-Control-Allow-Origin']=origin;
  return headers;
}
function reply(data,origin,status=200){
  return new Response(JSON.stringify(data),{status,headers:{...cors(origin,'application/json; charset=utf-8'),'Cache-Control':'no-store'}});
}
function searchUrl(name,page){
  const v={suggest:'on',keyword:name,keyword_type:['card_name'],culture_cond:['単色','多色'],pagenum:String(page),samename:'show',sort:'release_new'};
  const u=new URL('/card/',OFFICIAL);u.searchParams.set('v',JSON.stringify(v));return u.href;
}

async function inspectSearch(requestUrl,origin,env){
  const name=(requestUrl.searchParams.get('name')||'凶星王ダーク・ヒドラ').trim();
  if(!env.BROWSER||typeof env.BROWSER.quickAction!=='function'){
    return reply({error:'BROWSER_BINDING_REQUIRED',message:'Browser Run binding「BROWSER」が設定されていません。'},origin,503);
  }
  try{
    const selectors=['form','input','button','select','textarea','.cardImage'];
    const rendered=await env.BROWSER.quickAction('scrape',{
      url:searchUrl(name,1),
      elements:selectors.map(selector=>({selector})),
      gotoOptions:{waitUntil:'networkidle0',timeout:60000}
    });
    const raw=await rendered.text();
    let payload;try{payload=JSON.parse(raw)}catch{payload={raw:raw.slice(0,4000)}}
    if(!rendered.ok)return reply({error:'INSPECT_FAILED',status:rendered.status,details:payload},origin,502);
    const groups=Array.isArray(payload.result)?payload.result:[];
    const diagnostics=groups.map(group=>({
      selector:group.selector,
      count:(group.results||[]).length,
      results:(group.results||[]).slice(0,30).map(item=>({
        attributes:attributeMap(item),
        text:String(item.text||'').slice(0,160),
        html:String(item.html||'').slice(0,700)
      }))
    }));
    return reply({keyword:name,requestedUrl:searchUrl(name,1),diagnostics},origin);
  }catch(e){
    return reply({error:'INSPECT_FAILED',message:String(e?.message||e)},origin,502);
  }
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
function attributeMap(item){
  const map={};
  for(const attribute of item?.attributes||[]){
    const name=String(attribute?.name||'').toLowerCase();
    if(name)map[name]=String(attribute.value??'');
  }
  return map;
}
function cleanCardTitle(value){
  const name=cleanText(value).replace(/\s*\|\s*デュエル・マスターズ.*$/,'').trim();
  if(!name||name==='カード検索'||name==='デュエル・マスターズ')return '';
  return name;
}
function normalizeName(value){
  return String(value||'')
    .normalize('NFKC')
    .toLocaleLowerCase('ja')
    .replace(/[\s\p{P}\p{S}]/gu,'');
}
function extractCardName(html){
  const source=String(html||'');
  const metaTags=source.match(/<meta\b[^>]*>/gi)||[];
  for(const tag of metaTags){
    const attrs={
      property:readAttr(tag,'property').toLowerCase(),
      name:readAttr(tag,'name').toLowerCase(),
      content:readAttr(tag,'content')
    };
    if(attrs.property==='og:title'||attrs.name==='twitter:title'){
      const value=cleanCardTitle(attrs.content);
      if(value)return value;
    }
  }
  const heading=source.match(/<(h1|h2|title)\b[^>]*>([\s\S]*?)<\/\1>/i);
  if(heading){
    const value=cleanCardTitle(heading[2]);
    if(value)return value;
  }
  return '';
}
function extractScrapedCardName(payload){
  const groups=Array.isArray(payload?.result)?payload.result:[];
  const preferred=['meta[property="og:title"]','meta[name="twitter:title"]','title','h1','h2'];
  for(const selector of preferred){
    const group=groups.find(x=>x.selector===selector);
    for(const item of group?.results||[]){
      const attrs=attributeMap(item);
      const value=cleanCardTitle(attrs.content||item.text||item.html||'');
      if(value)return value;
    }
  }
  return '';
}
async function getCardName(detailUrl,env){
  let fetchStatus='not_attempted';
  try{
    const r=await fetch(detailUrl,{headers:{'Accept':'text/html,application/xhtml+xml','Accept-Language':'ja,en-US;q=0.8,en;q=0.6','Referer':OFFICIAL+'/card/'}});
    fetchStatus=String(r.status);
    if(r.ok){
      const name=extractCardName(await r.text());
      if(name)return {name,source:'fetch',status:fetchStatus};
    }
  }catch(e){fetchStatus='fetch_error';}
  try{
    const rendered=await env.BROWSER.quickAction('scrape',{
      url:detailUrl,
      elements:[
        {selector:'meta[property="og:title"]'},
        {selector:'meta[name="twitter:title"]'},
        {selector:'title'},
        {selector:'h1'},
        {selector:'h2'}
      ],
      gotoOptions:{waitUntil:'networkidle2'}
    });
    if(!rendered.ok)return {name:'',source:'browser',status:'browser_http_'+rendered.status+';fetch_'+fetchStatus};
    const payload=await rendered.json();
    const name=extractScrapedCardName(payload);
    return {name,source:'browser',status:name?'ok':'browser_no_title;fetch_'+fetchStatus};
  }catch(e){
    return {name:'',source:'browser',status:'browser_error;fetch_'+fetchStatus};
  }
}
function buildSearchForm(name,page){
  const form=new URLSearchParams();
  form.set('keyword',name);
  form.append('keyword_type[]','card_name');
  form.set('sort','release_new');
  form.set('pagenum',String(page));
  form.set('samename','show');
  return form;
}
function extractSearchCandidates(html){
  const tags=String(html||'').match(/<[^>]*class=["'][^"']*\bcardImage\b[^"']*["'][^>]*>/gi)||[];
  const candidates=[],seen=new Set();
  for(const tag of tags){
    const href=readAttr(tag,'data-href')||readAttr(tag,'href');
    if(!href)continue;
    let detail;
    try{detail=new URL(href,OFFICIAL)}catch{continue}
    if(detail.origin!==OFFICIAL||detail.pathname!=='/card/detail/')continue;
    const id=detail.searchParams.get('id')||'';
    if(!ID.test(id)||seen.has(id.toLowerCase()))continue;
    seen.add(id.toLowerCase());
    const src=readAttr(tag,'src')||readAttr(tag,'data-src')||readAttr(tag,'data-original');
    const file=src.split(/[?#]/)[0].split('/').pop()||'';
    const imageMatch=file.match(/^([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})\.(jpg|jpeg|png|webp)$/i);
    const imageId=imageMatch&&ID.test(imageMatch[1])?imageMatch[1]:id;
    const ext=(imageMatch?.[2]||'jpg').toLowerCase();
    candidates.push({id,imageId,detailUrl:detail.href,preferredExt:EXTS.has(ext)?ext:'jpg'});
  }
  return {candidates,imageTagCount:tags.length};
}
async function search(requestUrl,origin,env){
  const name=(requestUrl.searchParams.get('name')||'').trim();
  const page=Number.parseInt(requestUrl.searchParams.get('page')||'1',10);
  if(!name||name.length>100)return reply({error:'INVALID_QUERY',message:'カード名は1〜100文字で入力してください。'},origin,400);
  if(!Number.isInteger(page)||page<1||page>4)return reply({error:'INVALID_PAGE',message:'検索ページは1〜4の範囲で指定してください。'},origin,400);
  try{
    // Match the official card search form: POST /card/ with keyword and keyword_type[].
    const form=buildSearchForm(name,page);
    const upstream=await fetch(OFFICIAL+'/card/',{
      method:'POST',
      headers:{
        'Accept':'text/html,application/xhtml+xml',
        'Accept-Language':'ja,en-US;q=0.8,en;q=0.6',
        'Content-Type':'application/x-www-form-urlencoded',
        'Origin':OFFICIAL,
        'Referer':OFFICIAL+'/card/'
      },
      body:form.toString(),
      redirect:'follow'
    });
    if(!upstream.ok){
      return reply({
        error:'OFFICIAL_SEARCH_FAILED',
        message:'公式カード検索フォームへのPOSTが失敗しました（HTTP '+upstream.status+'）。',
        diagnostics:{status:upstream.status,finalUrl:upstream.url}
      },origin,502);
    }
    const html=await upstream.text();
    const parsed=extractSearchCandidates(html);
    const candidates=parsed.candidates;
    if(!candidates.length){
      return reply({
        keyword:name,page,cards:[],
        message:'公式検索フォームへのPOST後、カード詳細リンクを取得できませんでした。',
        diagnostics:{status:upstream.status,finalUrl:upstream.url,htmlLength:html.length,imageTagCount:parsed.imageTagCount,keywordPresent:html.includes(name)}
      },origin);
    }
    const query=normalizeName(name),cards=[],sampleNames=[],fetchNameCount={fetch:0,browser:0},failureSamples=[];
    for(let i=0;i<candidates.length;i+=4){
      const checked=await Promise.all(candidates.slice(i,i+4).map(async c=>{
        try{
          const result=await getCardName(c.detailUrl,env),cardName=result.name||'';
          if(cardName){
            fetchNameCount[result.source]=(fetchNameCount[result.source]||0)+1;
            if(sampleNames.length<4)sampleNames.push(cardName);
          }else if(failureSamples.length<3)failureSamples.push(c.id+':'+result.status);
          if(!cardName||!normalizeName(cardName).includes(query))return null;
          return {id:c.id,imageId:c.imageId||c.id,name:cardName,detailUrl:c.detailUrl,preferredExt:c.preferredExt};
        }catch(e){
          if(failureSamples.length<3)failureSamples.push(c.id+':'+String(e?.message||e));
          return null;
        }
      }));
      for(const card of checked)if(card)cards.push(card);
    }
    const diagnostics={
      method:'POST',
      endpoint:OFFICIAL+'/card/',
      submittedFields:{keyword:name,'keyword_type[]':'card_name',sort:'release_new',pagenum:String(page),samename:'show'},
      officialCandidates:candidates.length,
      imageTagCount:parsed.imageTagCount,
      namesFromFetch:fetchNameCount.fetch||0,
      namesFromBrowser:fetchNameCount.browser||0,
      matches:cards.length,
      sampleNames,
      failureSamples
    };
    const message=cards.length?'':sampleNames.length===0
      ?'公式カードIDは'+candidates.length+'件取得しましたが、詳細ページからカード名を読み取れませんでした。詳細取得の状態：'+failureSamples.join(' / ')
      :'公式カードIDは'+candidates.length+'件取得しましたが、カード名の一致は0件でした。取得した名前の例：'+sampleNames.join(' / ');
    return reply({keyword:name,page,cards,message,diagnostics},origin);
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
    const action=u.searchParams.get('action')||'';

    if(request.method==='OPTIONS'){
      if(!ALLOWED_ORIGINS.has(origin))return new Response('Origin not allowed.',{status:403});
      return new Response(null,{status:204,headers:cors(origin)});
    }
    if(request.method!=='GET')return new Response('Method not allowed.',{status:405,headers:cors(origin)});

    // Search and diagnostics are API endpoints and require an explicitly allowed browser origin.
    if(action==='inspect'||action==='search'){
      if(!ALLOWED_ORIGINS.has(origin))return new Response('Origin not allowed.',{status:403});
      if(action==='inspect')return inspectSearch(u,origin,env);
      return search(u,origin,env);
    }

    // Image elements commonly make no-Origin GET requests. Permit those only through
    // image(), which validates the official host, card-image path, ID, and extension.
    if(origin&&!ALLOWED_ORIGINS.has(origin))return new Response('Origin not allowed.',{status:403});
    return image(u,origin);
  }
};