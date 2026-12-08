(() => {
'use strict';
const $=s=>document.querySelector(s),MAX=200,EXT=['jpg','png','webp','jpeg'];
const IMAGE_PROXY='https://dm-card-image-proxy.tcg-nekosuzuki.workers.dev/';
const el={name:$('#cardName'),search:$('#searchNameButton'),next:$('#nextSearchPageButton'),ids:$('#cardIds'),count:$('#inputCount'),file:$('#fileInput'),fileName:$('#fileName'),preview:$('#previewButton'),clear:$('#clearButton'),result:$('#resultCount'),bar:$('#progressBar'),status:$('#statusText'),grid:$('#cardGrid'),zip:$('#zipButton')};
let cards=[],busy=false,searching=false,searchState={keyword:'',page:0,canNext:false};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function parse(text){const seen=new Set(),entries=[],errors=[];text.split(/\r?\n/).forEach((line,i)=>{line=line.trim();if(!line||line.startsWith('#'))return;const sep=['\t','|',','].find(x=>line.includes(x));const parts=sep?line.split(sep):[line];const id=parts.shift().trim(),name=parts.join(sep||'').trim();if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id)){errors.push((i+1)+'行目のID形式が不正です');return}if(!seen.has(id.toLowerCase())){seen.add(id.toLowerCase());entries.push({id,name})}});return {entries,errors};}
function proxyUrl(id,ext){const target='https://dm.takaratomy.co.jp/wp-content/card/cardimage/'+encodeURIComponent(id)+'.'+ext;const u=new URL(IMAGE_PROXY);u.searchParams.set('url',target);return u.href;}
function detail(id){const u=new URL('/card/detail/','https://dm.takaratomy.co.jp');u.searchParams.set('id',id);return u.href;}
function status(t){el.status.textContent=t}
function progress(n,total){el.result.textContent=n+' / '+total;el.bar.style.width=(total?100*n/total:0)+'%'}
function updateZip(){el.zip.disabled=busy||!cards.some(c=>c.ok)}
function cardNode(c){const a=document.createElement('article');a.className='card-item';const wrap=document.createElement('div');wrap.className='card-art-wrap';const ph=document.createElement('div');ph.className='card-placeholder';ph.textContent='画像を確認しています…';wrap.append(ph);const meta=document.createElement('div');meta.className='card-meta';const name=document.createElement('div');name.className='card-name';name.textContent=c.name||'カード名未入力';const id=document.createElement('div');id.className='card-id';id.textContent=c.id;const st=document.createElement('div');st.className='card-status';st.textContent='待機中';const link=document.createElement('a');link.className='card-link';link.href=c.detailUrl||detail(c.id);link.target='_blank';link.rel='noopener noreferrer';link.textContent='公式詳細ページ ↗';meta.append(name,id,st,link);a.append(wrap,meta);c.node={wrap,ph,st};return a}
async function loadImage(c){const extensions=[c.preferredExt,...EXT].filter((x,i,a)=>x&&a.indexOf(x)===i);for(const ext of extensions){const src=proxyUrl(c.id,ext);const img=new Image();img.className='card-art';img.alt=c.name||c.id;const ok=await new Promise(resolve=>{img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=src});if(ok){c.url=src;c.ext=ext;c.ok=true;c.node.ph.remove();c.node.wrap.append(img);c.node.st.textContent='画像を読み込みました';c.node.st.className='card-status success';return true}}c.node.ph.textContent='画像が見つかりません。IDを確認してください。';c.node.st.textContent='取得失敗';c.node.st.className='card-status failure';return false}
async function loadEntries(entries,append=false){if(busy||!entries.length)return;const known=new Set(append?cards.map(c=>c.id.toLowerCase()):[]),fresh=entries.filter(c=>{const key=c.id.toLowerCase();if(known.has(key))return false;known.add(key);return true});const total=(append?cards.length:0)+fresh.length;if(!fresh.length){status('追加できる新しいカードがありません。');return}if(total>MAX){status('一度に読み込めるのは'+MAX+'件までです。');return}busy=true;el.preview.disabled=el.clear.disabled=el.search.disabled=el.next.disabled=true;if(!append){cards=[];el.grid.replaceChildren()}const start=cards.length,added=fresh.map(c=>({...c,ok:false}));cards.push(...added);added.forEach(c=>el.grid.append(cardNode(c)));progress(start,cards.length);try{for(let i=0;i<added.length;i++){status('画像確認中：'+(start+i+1)+'/'+cards.length);await loadImage(added[i]);progress(start+i+1,cards.length);if(i<added.length-1)await sleep(220)}status('読み込み完了：'+cards.filter(c=>c.ok).length+'/'+cards.length+'件')}finally{busy=false;el.preview.disabled=el.clear.disabled=false;el.search.disabled=false;el.next.disabled=!searchState.canNext;updateZip()}}
async function loadAll(){if(busy||searching)return;const {entries,errors}=parse(el.ids.value);if(!entries.length){status(errors[0]||'カードIDを入力してください。');return}await loadEntries(entries,false)}

async function fetchNameResults(keyword,page){
  const u=new URL(IMAGE_PROXY);
  u.searchParams.set('action','search');
  u.searchParams.set('name',keyword);
  u.searchParams.set('page',String(page));
  const r=await fetch(u.href,{mode:'cors',credentials:'omit'});
  const html=await r.text();
  if(!r.ok)throw Error('HTTP '+r.status+' '+html.slice(0,160));
  const doc=new DOMParser().parseFromString(html,'text/html');
  const found=[],seen=new Set();
  const imagePattern=/(?:https?:)?\\?\/?\\?\/?dm\\.takaratomy\\.co\\.jp\\?\/?wp-content\\?\/card\\?\/cardimage\\?\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})\\.(jpg|jpeg|png|webp)/ig;
  const candidates=[];
  const add=(value,owner)=>{
    if(!value)return;
    const text=String(value).replace(/&amp;/g,'&').replace(/\\\\\//g,'/');
    for(const m of text.matchAll(imagePattern))candidates.push({id:m[1],ext:m[2].toLowerCase(),owner});
  };
  for(const el of doc.querySelectorAll('*')){
    for(const attr of ['src','data-src','data-original','data-lazy-src','data-image','href','srcset','data-href','style']){
      add(el.getAttribute(attr),el);
    }
  }
  // Some WordPress themes embed card image URLs in inline scripts or JSON.
  add(doc.documentElement.innerHTML,doc.body);
  for(const item of candidates){
    const key=item.id.toLowerCase();
    if(seen.has(key))continue;
    seen.add(key);
    const owner=item.owner;
    const box=owner?.closest?.('.cardImage,li,article,[class*="card"]')||owner?.parentElement;
    const img=owner?.matches?.('img')?owner:owner?.querySelector?.('img');
    const name=img?.getAttribute('alt')||img?.getAttribute('title')||
      owner?.getAttribute?.('data-name')||
      box?.querySelector?.('[class*="name"],h3,h4')?.textContent?.trim()||
      box?.textContent?.trim()||'';
    let detailUrl='';
    const link=owner?.closest?.('a[href]')||box?.querySelector?.('a[href]');
    const href=owner?.getAttribute?.('data-href')||link?.getAttribute('href')||'';
    if(href){
      try{
        const d=new URL(href,'https://dm.takaratomy.co.jp');
        if(d.hostname==='dm.takaratomy.co.jp'&&d.pathname.includes('/card/detail/'))detailUrl=d.href;
      }catch{}
    }
    found.push({id:item.id,name,preferredExt:item.ext,detailUrl});
  }
  return found;
}
async function searchByName(){if(busy||searching)return;const keyword=el.name.value.trim();if(!keyword){status('検索するカード名を入力してください。');el.name.focus();return}searching=true;searchState={keyword,page:0,canNext:false};el.search.disabled=el.next.disabled=true;try{status('公式カード検索で「'+keyword+'」を検索しています…');const found=await fetchNameResults(keyword,1);if(!found.length){status('一致するカード画像が見つかりませんでした。公式検索結果の画像形式が変更された可能性があります。');return}searchState={keyword,page:1,canNext:found.length>=50&&MAX>found.length};el.ids.value=found.map(c=>c.id).join('\n');el.ids.dispatchEvent(new Event('input'));searching=false;await loadEntries(found,false);status('カード名検索完了：「'+keyword+'」／'+found.length+'件')}catch(e){status('カード名検索に失敗しました：'+e.message+'。Cloudflare Workerを更新してください。')}finally{searching=false;el.search.disabled=false;el.next.disabled=!searchState.canNext}}
async function loadNextSearchPage(){if(busy||searching||!searchState.canNext)return;const page=searchState.page+1,keyword=searchState.keyword;searching=true;el.search.disabled=el.next.disabled=true;try{status('検索結果の続き（'+page+'ページ目）を取得しています…');const found=await fetchNameResults(keyword,page);if(!found.length){searchState.canNext=false;status('続きの検索結果はありません。');return}const known=new Set(cards.map(c=>c.id.toLowerCase())),added=found.filter(c=>!known.has(c.id.toLowerCase()));if(!added.length){searchState.canNext=false;status('新しいカード画像はありません。');return}if(cards.length+added.length>MAX){status('一度に読み込めるのは'+MAX+'件までです。');searchState.canNext=false;return}searchState.page=page;searchState.canNext=page<4&&found.length>=50&&cards.length+added.length<MAX;el.ids.value=[...parse(el.ids.value).entries.map(c=>c.id),...added.map(c=>c.id)].join('\n');el.ids.dispatchEvent(new Event('input'));searching=false;await loadEntries(added,true);status('検索結果を追加しました：合計'+cards.length+'件')}catch(e){status('続きの検索結果を取得できませんでした：'+e.message)}finally{searching=false;el.search.disabled=false;el.next.disabled=!searchState.canNext}}

const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function zip(files){const enc=new TextEncoder(),locals=[],centrals=[];let offset=0,size=0;const w16=(v,o,n)=>v.setUint16(o,n,true),w32=(v,o,n)=>v.setUint32(o,n>>>0,true);const d=new Date(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|Math.floor(d.getSeconds()/2),dt=((Math.max(1980,d.getFullYear())-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();for(const f of files){const name=enc.encode(f.name),data=f.data,crc=crc32(data),l=new Uint8Array(30+name.length),lv=new DataView(l.buffer);w32(lv,0,0x04034b50);w16(lv,4,20);w16(lv,6,0x800);w16(lv,8,0);w16(lv,10,tm);w16(lv,12,dt);w32(lv,14,crc);w32(lv,18,data.length);w32(lv,22,data.length);w16(lv,26,name.length);w16(lv,28,0);l.set(name,30);locals.push(l,data);const h=new Uint8Array(46+name.length),v=new DataView(h.buffer);w32(v,0,0x02014b50);w16(v,4,20);w16(v,6,20);w16(v,8,0x800);w16(v,10,0);w16(v,12,tm);w16(v,14,dt);w32(v,16,crc);w32(v,20,data.length);w32(v,24,data.length);w16(v,28,name.length);w16(v,30,0);w16(v,32,0);w16(v,34,0);w16(v,36,0);w32(v,38,0);w32(v,42,offset);h.set(name,46);centrals.push(h);offset+=l.length+data.length;size+=h.length}const end=new Uint8Array(22),v=new DataView(end.buffer);w32(v,0,0x06054b50);w16(v,4,0);w16(v,6,0);w16(v,8,files.length);w16(v,10,files.length);w32(v,12,size);w32(v,16,offset);w16(v,20,0);return new Blob([...locals,...centrals,end],{type:'application/zip'})}
function save(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function makeZip(){if(busy)return;const ready=cards.filter(c=>c.ok);if(!ready.length)return;busy=true;updateZip();el.preview.disabled=el.clear.disabled=true;const files=[],failed=[];try{for(let i=0;i<ready.length;i++){const c=ready[i];status('ZIPデータ取得中：'+(i+1)+'/'+ready.length);try{const r=await fetch(c.url,{mode:'cors',credentials:'omit'});if(!r.ok)throw Error('HTTP '+r.status);const b=await r.blob();if(!b.type.startsWith('image/')||!b.size)throw Error('画像データではありません');files.push({name:c.id+'.'+c.ext,data:new Uint8Array(await b.arrayBuffer())})}catch(e){failed.push(c.id)}if(i<ready.length-1)await sleep(180)}if(!files.length){status('プレビューはできましたがZIP用データを取得できません。CORS制限のためCloudflare Workerを設定してください。');return}save(zip(files),'dm_cards_'+new Date().toISOString().slice(0,10)+'.zip');status('ZIP作成完了：'+files.length+'枚'+(failed.length?'／失敗 '+failed.length+'枚':''))}catch(e){status('ZIP作成エラー：'+e.message)}finally{busy=false;el.preview.disabled=el.clear.disabled=false;updateZip()}}
el.ids.addEventListener('input',()=>{const p=parse(el.ids.value);el.count.textContent=p.entries.length+'件';try{localStorage.setItem('dmCardCollector.ids',el.ids.value)}catch{}});
el.name.addEventListener('keydown',e=>{if(e.key==='Enter')searchByName()});el.search.addEventListener('click',searchByName);el.next.addEventListener('click',loadNextSearchPage);el.preview.addEventListener('click',loadAll);el.zip.addEventListener('click',makeZip);
el.clear.addEventListener('click',()=>{if(busy||searching)return;el.ids.value='';el.name.value='';searchState={keyword:'',page:0,canNext:false};el.next.disabled=true;cards=[];el.grid.replaceChildren();el.grid.innerHTML='<div class="empty-state">カードIDを入力してください。</div>';el.count.textContent='0件';progress(0,0);status('入力をクリアしました。');updateZip()});
el.file.addEventListener('change',async()=>{const f=el.file.files[0];if(!f)return;el.fileName.textContent=f.name;el.ids.value=await f.text();el.ids.dispatchEvent(new Event('input'))});
try{el.ids.value=localStorage.getItem('dmCardCollector.ids')||''}catch{}el.ids.dispatchEvent(new Event('input'));el.grid.innerHTML='<div class="empty-state">カードIDを入力すると、ここに画像が表示されます。</div>';updateZip();
})();