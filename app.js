(() => {
'use strict';
const $=s=>document.querySelector(s),MAX=200,EXT=['jpg','png','webp','jpeg'];
const IMAGE_PROXY='https://dm-card-image-proxy.tcg-nekosuzuki.workers.dev/';
const el={name:$('#cardName'),search:$('#searchNameButton'),next:$('#nextSearchPageButton'),ids:$('#cardIds'),count:$('#inputCount'),file:$('#fileInput'),fileName:$('#fileName'),preview:$('#previewButton'),clear:$('#clearButton'),result:$('#resultCount'),bar:$('#progressBar'),status:$('#statusText'),grid:$('#cardGrid'),selection:$('#cardSelectionList'),zip:$('#zipButton')};
let cards=[],busy=false,searching=false,searchState={keyword:'',page:0,canNext:false};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function parse(text){const seen=new Set(),entries=[],errors=[];text.split(/\r?\n/).forEach((line,i)=>{line=line.trim();if(!line||line.startsWith('#'))return;const sep=['\t','|',','].find(x=>line.includes(x));const parts=sep?line.split(sep):[line];const id=parts.shift().trim(),name=parts.join(sep||'').trim();if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id)){errors.push((i+1)+'行目のID形式が不正です');return}if(!seen.has(id.toLowerCase())){seen.add(id.toLowerCase());entries.push({id,name})}});return {entries,errors};}
function proxyUrl(id,ext){const target='https://dm.takaratomy.co.jp/wp-content/card/cardimage/'+encodeURIComponent(id)+'.'+ext;const u=new URL(IMAGE_PROXY);u.searchParams.set('url',target);return u.href;}
function detail(id){const u=new URL('/card/detail/','https://dm.takaratomy.co.jp');u.searchParams.set('id',id);return u.href;}
function status(t){el.status.textContent=t}
function progress(n,total){el.result.textContent=n+' / '+total;el.bar.style.width=(total?100*n/total:0)+'%'}
function updateZip(){el.zip.disabled=busy||!cards.some(c=>c.ok)}
function selected(){return cards.filter(c=>c.selected)}
function renderSelection(){
  el.selection.replaceChildren();
  if(!cards.length){const p=document.createElement('div');p.className='empty-state';p.textContent='カード名検索またはカードID入力で候補を追加してください。';el.selection.append(p);return}
  const tools=document.createElement('div');tools.className='selection-tools';
  const all=document.createElement('button');all.className='button button-secondary';all.textContent='すべて選択';all.type='button';all.onclick=()=>{cards.forEach(c=>c.selected=true);renderSelection()};
  const none=document.createElement('button');none.className='button button-secondary';none.textContent='すべて解除';none.type='button';none.onclick=()=>{cards.forEach(c=>c.selected=false);renderSelection()};
  const sum=document.createElement('span');sum.className='selection-summary';sum.textContent=selected().length+' / '+cards.length+'件選択中';
  tools.append(all,none,sum);el.selection.append(tools);
  for(const c of cards){
    const row=document.createElement('label');row.className='selection-row';
    const cb=document.createElement('input');cb.type='checkbox';cb.checked=!!c.selected;cb.addEventListener('change',()=>{c.selected=cb.checked;sum.textContent=selected().length+' / '+cards.length+'件選択中'});
    const copy=document.createElement('span');copy.className='selection-copy';
    const name=document.createElement('span');name.className='selection-name';name.textContent=c.name||'カード名不明';
    const id=document.createElement('span');id.className='selection-id';id.textContent=c.id;
    copy.append(name,id);row.append(cb,copy);
    const link=document.createElement('a');link.className='selection-detail';link.href=c.detailUrl||detail(c.id);link.target='_blank';link.rel='noopener noreferrer';link.textContent='公式詳細 ↗';row.append(link);
    el.selection.append(row);
  }
}
function syncManualCandidates(){
  const parsed=parse(el.ids.value),old=new Map(cards.map(c=>[c.id.toLowerCase(),c]));
  cards=parsed.entries.map(e=>{const prior=old.get(e.id.toLowerCase());return prior?{...prior,name:e.name||prior.name}:{...e,selected:false,ok:false}});
  el.count.textContent=parsed.entries.length+'件';renderSelection();updateZip();
  try{localStorage.setItem('dmCardCollector.ids',el.ids.value)}catch{}
}
function cardNode(c){const a=document.createElement('article');a.className='card-item';const wrap=document.createElement('div');wrap.className='card-art-wrap';const ph=document.createElement('div');ph.className='card-placeholder';ph.textContent='画像を取得しています…';wrap.append(ph);const meta=document.createElement('div');meta.className='card-meta';const name=document.createElement('div');name.className='card-name';name.textContent=c.name||'カード名未入力';const id=document.createElement('div');id.className='card-id';id.textContent=c.id;const st=document.createElement('div');st.className='card-status';st.textContent='待機中';const link=document.createElement('a');link.className='card-link';link.href=c.detailUrl||detail(c.id);link.target='_blank';link.rel='noopener noreferrer';link.textContent='公式詳細ページ ↗';meta.append(name,id,st,link);a.append(wrap,meta);c.node={wrap,ph,st};return a}
async function loadImage(c){
  const extensions=[c.preferredExt,...EXT].filter((x,i,a)=>x&&a.indexOf(x)===i);
  for(const ext of extensions){const src=proxyUrl(c.id,ext),img=new Image();img.className='card-art';img.alt=c.name||c.id;
    const ok=await new Promise(resolve=>{img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=src});
    if(ok){c.url=src;c.ext=ext;c.ok=true;c.node.ph.remove();c.node.wrap.append(img);c.node.st.textContent='画像を読み込みました';c.node.st.className='card-status success';return true}
  }
  c.ok=false;c.node.ph.textContent='画像を取得できませんでした。IDまたは公式画像の有無を確認してください。';c.node.st.textContent='取得失敗';c.node.st.className='card-status failure';return false;
}
async function previewSelected(){
  if(busy||searching)return;
  const targets=selected();if(!targets.length){status('先にプレビューしたいカードを選択してください。');return}
  if(targets.length>MAX){status('一度にプレビューできるのは'+MAX+'件までです。');return}
  busy=true;el.preview.disabled=el.clear.disabled=el.search.disabled=el.next.disabled=true;
  el.grid.replaceChildren();const pending=targets.filter(c=>!c.ok);
  targets.forEach(c=>{if(c.ok)c.ok=false;el.grid.append(cardNode(c))});
  progress(0,targets.length);
  try{
    for(let i=0;i<targets.length;i++){const c=targets[i];status('選択カードをプレビュー中：'+(i+1)+'/'+targets.length);await loadImage(c);progress(i+1,targets.length);if(i<targets.length-1)await sleep(180)}
    status('プレビュー完了：'+targets.filter(c=>c.ok).length+'/'+targets.length+'枚を取得しました。');
  }finally{busy=false;el.preview.disabled=false;el.clear.disabled=false;el.search.disabled=false;el.next.disabled=!searchState.canNext;updateZip()}
}
async function fetchNameResults(keyword,page){
  const u=new URL(IMAGE_PROXY);u.searchParams.set('action','search');u.searchParams.set('name',keyword);u.searchParams.set('page',String(page));
  const r=await fetch(u.href,{mode:'cors',credentials:'omit'}),html=await r.text();if(!r.ok)throw Error('HTTP '+r.status+' '+html.slice(0,160));
  const doc=new DOMParser().parseFromString(html,'text/html'),found=[],seen=new Set(),imagePattern=/\/wp-content\/card\/(?:cardimage|cardthumb)\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})\.(jpg|jpeg|png|webp)/ig,candidates=[];
  const add=(value,owner)=>{if(!value)return;const str=String(value).replace(/&amp;/g,'&').replace(/\\\//g,'/');for(const m of str.matchAll(imagePattern))candidates.push({id:m[1],ext:m[2].toLowerCase(),owner})};
  for(const node of doc.querySelectorAll('*'))for(const attr of ['src','data-src','data-original','data-lazy-src','data-image','href','srcset','data-href','style'])add(node.getAttribute(attr),node);
  add(doc.documentElement.innerHTML,doc.body);
  for(const item of candidates){const key=item.id.toLowerCase();if(seen.has(key))continue;seen.add(key);
    const owner=item.owner,box=owner?.closest?.('.cardImage,li,article,[class*="card"]')||owner?.parentElement,img=owner?.matches?.('img')?owner:owner?.querySelector?.('img');
    const name=img?.getAttribute('alt')||img?.getAttribute('title')||owner?.getAttribute?.('data-name')||box?.querySelector?.('[class*="name"],h3,h4')?.textContent?.trim()||box?.textContent?.trim()||'';
    let detailUrl='';const link=owner?.closest?.('a[href]')||box?.querySelector?.('a[href]'),href=owner?.getAttribute?.('data-href')||link?.getAttribute('href')||'';
    if(href)try{const d=new URL(href,'https://dm.takaratomy.co.jp');if(d.hostname==='dm.takaratomy.co.jp'&&d.pathname.includes('/card/detail/'))detailUrl=d.href}catch{}
    found.push({id:item.id,name,preferredExt:item.ext,detailUrl,selected:false,ok:false});
  }
  return found;
}
async function searchByName(){
  if(busy||searching)return;const keyword=el.name.value.trim();if(!keyword){status('検索するカード名を入力してください。');el.name.focus();return}
  searching=true;searchState={keyword,page:0,canNext:false};el.search.disabled=el.next.disabled=true;
  try{
    status('公式カード検索で「'+keyword+'」を検索しています…');const found=await fetchNameResults(keyword,1);
    if(!found.length){status('一致するカード候補が見つかりませんでした。');return}
    cards=found.slice(0,MAX);el.ids.value=cards.map(c=>c.id).join('\n');try{localStorage.setItem('dmCardCollector.ids',el.ids.value)}catch{}
    el.count.textContent=cards.length+'件';searchState={keyword,page:1,canNext:found.length>=50&&cards.length<MAX};renderSelection();el.grid.replaceChildren();progress(0,0);updateZip();
    status('候補を取得しました：'+cards.length+'件。画像はまだ取得していません。必要なカードにチェックを入れてください。');
  }catch(e){status('カード名検索に失敗しました：'+e.message)}
  finally{searching=false;el.search.disabled=false;el.next.disabled=!searchState.canNext}
}
async function loadNextSearchPage(){
  if(busy||searching||!searchState.canNext)return;const page=searchState.page+1,keyword=searchState.keyword;searching=true;el.search.disabled=el.next.disabled=true;
  try{
    status('検索結果の続き（'+page+'ページ目）を取得しています…');const found=await fetchNameResults(keyword,page);
    if(!found.length){searchState.canNext=false;status('続きの検索結果はありません。');return}
    const known=new Set(cards.map(c=>c.id.toLowerCase())),added=found.filter(c=>!known.has(c.id.toLowerCase()));
    if(!added.length){searchState.canNext=false;status('新しいカード候補はありません。');return}
    if(cards.length+added.length>MAX){status('一度に候補にできるのは'+MAX+'件までです。');searchState.canNext=false;return}
    cards.push(...added);searchState.page=page;searchState.canNext=page<4&&found.length>=50&&cards.length<MAX;
    el.ids.value=cards.map(c=>c.id).join('\n');try{localStorage.setItem('dmCardCollector.ids',el.ids.value)}catch{}
    el.count.textContent=cards.length+'件';renderSelection();status('候補を追加しました：合計'+cards.length+'件。画像はまだ取得していません。');
  }catch(e){status('続きの検索結果を取得できませんでした：'+e.message)}
  finally{searching=false;el.search.disabled=false;el.next.disabled=!searchState.canNext}
}
const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function zip(files){
  const enc=new TextEncoder(),locals=[],centrals=[];let offset=0,size=0;const w16=(v,o,n)=>v.setUint16(o,n,true),w32=(v,o,n)=>v.setUint32(o,n>>>0,true),d=new Date(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|Math.floor(d.getSeconds()/2),dt=((Math.max(1980,d.getFullYear())-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  for(const f of files){const name=enc.encode(f.name),data=f.data,crc=crc32(data),l=new Uint8Array(30+name.length),lv=new DataView(l.buffer);w32(lv,0,0x04034b50);w16(lv,4,20);w16(lv,6,0x800);w16(lv,8,0);w16(lv,10,tm);w16(lv,12,dt);w32(lv,14,crc);w32(lv,18,data.length);w32(lv,22,data.length);w16(lv,26,name.length);w16(lv,28,0);l.set(name,30);locals.push(l,data);
    const h=new Uint8Array(46+name.length),v=new DataView(h.buffer);w32(v,0,0x02014b50);w16(v,4,20);w16(v,6,20);w16(v,8,0x800);w16(v,10,0);w16(v,12,tm);w16(v,14,dt);w32(v,16,crc);w32(v,20,data.length);w32(v,24,data.length);w16(v,28,name.length);w16(v,30,0);w16(v,32,0);w16(v,34,0);w16(v,36,0);w32(v,38,0);w32(v,42,offset);h.set(name,46);centrals.push(h);offset+=l.length+data.length;size+=h.length}
  const end=new Uint8Array(22),v=new DataView(end.buffer);w32(v,0,0x06054b50);w16(v,4,0);w16(v,6,0);w16(v,8,files.length);w16(v,10,files.length);w32(v,12,size);w32(v,16,offset);w16(v,20,0);return new Blob([...locals,...centrals,end],{type:'application/zip'});
}
function save(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function makeZip(){
  if(busy)return;const ready=selected().filter(c=>c.ok&&c.url);if(!ready.length){status('ZIPに含めるには、選択したカードを先にプレビューしてください。');return}
  busy=true;updateZip();el.preview.disabled=el.clear.disabled=true;const files=[],failed=[];
  try{for(let i=0;i<ready.length;i++){const c=ready[i];status('ZIPデータ取得中：'+(i+1)+'/'+ready.length);try{const r=await fetch(c.url,{mode:'cors',credentials:'omit'});if(!r.ok)throw Error('HTTP '+r.status);const b=await r.blob();if(!b.type.startsWith('image/')||!b.size)throw Error('画像データではありません');files.push({name:c.id+'.'+c.ext,data:new Uint8Array(await b.arrayBuffer())})}catch(e){failed.push(c.id)}if(i<ready.length-1)await sleep(150)}
    if(!files.length){status('ZIP用画像データを取得できませんでした。');return}save(zip(files),'dm_cards_'+new Date().toISOString().slice(0,10)+'.zip');status('ZIP作成完了：'+files.length+'枚'+(failed.length?'／失敗 '+failed.length+'枚':''));
  }catch(e){status('ZIP作成エラー：'+e.message)}finally{busy=false;el.preview.disabled=false;el.clear.disabled=false;updateZip()}
}
el.ids.addEventListener('input',syncManualCandidates);
el.name.addEventListener('keydown',e=>{if(e.key==='Enter')searchByName()});
el.search.addEventListener('click',searchByName);el.next.addEventListener('click',loadNextSearchPage);el.preview.addEventListener('click',previewSelected);el.zip.addEventListener('click',makeZip);
el.clear.addEventListener('click',()=>{if(busy||searching)return;el.ids.value='';el.name.value='';searchState={keyword:'',page:0,canNext:false};el.next.disabled=true;cards=[];renderSelection();el.grid.replaceChildren();const empty=document.createElement('div');empty.className='empty-state';empty.textContent='選択したカードのプレビューはまだありません。';el.grid.append(empty);el.count.textContent='0件';progress(0,0);status('入力をクリアしました。');try{localStorage.removeItem('dmCardCollector.ids')}catch{}updateZip()});
el.file.addEventListener('change',async()=>{const f=el.file.files[0];if(!f)return;el.fileName.textContent=f.name;el.ids.value=await f.text();el.ids.dispatchEvent(new Event('input'))});
try{el.ids.value=localStorage.getItem('dmCardCollector.ids')||''}catch{}syncManualCandidates();el.grid.replaceChildren();const empty=document.createElement('div');empty.className='empty-state';empty.textContent='選択したカードのプレビューはまだありません。';el.grid.append(empty);updateZip();
})();