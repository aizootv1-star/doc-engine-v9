
// Separate stock examples from the creator's values, including nested rows and explicit empty fields.
const own=(a,k)=>a&&Object.hasOwn(a,k);
const cleanKey=k=>String(k??'').replace(/\.(mp4|mov|webm|m4v|png|jpe?g|gif|svg|webp|avif)$/i,'');
const safe=k=>/^[a-z0-9][a-z0-9_.-]*$/i.test(k)&&!k.includes('..');
const take=(list,key)=>Array.isArray(list)?list.map((x,n)=>typeof key==='function'?key(x,n):x?.[key]):[];
const seq=(prefix,n,off=1)=>Array.from({length:Math.max(0,n)},(_,j)=>prefix+(j+off));
const fail=message=>{throw new Error(message)};
export function emptyCopy(demo){
 if(Array.isArray(demo))return demo.map(emptyCopy);
 if(demo&&typeof demo==='object')return Object.fromEntries(Object.entries(demo).map(([k,v])=>[k,emptyCopy(v)]));
 return typeof demo==='string'?'':demo;
}
export function requiredFiles(effect,d,files,opts={}){
 const spec=effect.inputs,i=effect.design.id,groups=[];
 const need=(...keys)=>{
  const group=[...new Set(keys.filter(Boolean).map(String))];
  if(!group.length)fail('A media key is empty in '+effect.meta.slug+'. Supply the creator asset by its local slot name.');
  if(group.some(k=>!safe(k)))fail('Use a short identifier for '+group[0]+' in --data. Map the file path separately in --images.');
  groups.push(group);
 };
 const mediaKey=k=>need(k,cleanKey(k));
 const n=k=>Array.isArray(d[k])?d[k].length:0;
 if(spec.repeat&&!spec.optionalImages.includes(spec.repeat[1]+spec.repeat[2])){
  const [list,prefix,offset,limit]=spec.repeat;
  for(const [idx,k]of seq(prefix,Math.min(n(list),limit),offset).entries()){
   if(i===268)need(d.cards[idx]?.image||k);
   else if(i===121)need(k,'card');
   else if(i===300)need(k,'term'+(idx+1));
   else if(i===308&&idx===4)need(k,'input-image-7');
   else if(i===313)need(k,'s'+idx);
   else need(k);
  }
 }
 const remap={
  5:()=>{if(files.leftScreen||files.rightScreen){need('leftScreen');need('rightScreen')}},
  16:()=>{for(let j=1;j<=9;j++)need('tile'+j,'img'+j)},
  17:()=>{need('leftCard','left');need('rightCard','right')},
  146:()=>need('shot','photo'),150:()=>need('reference','left'),
  155:()=>{if(!files.source)for(const k of seq('frame',Math.min(8,Number(d.frameCount)||6)))need(k)},
  170:()=>{need('before');need('after')},
  174:()=>{const compact=opts.aspect==='9:16'&&!files.p1&&!files.p4;for(const k of compact?['p0','p2','p3']:seq('p',5,0))need(k)},
  181:()=>need('shot','photo'),
  188:()=>{if(!opts.media)need('canvas')},
  210:()=>d.cards.forEach((card,j)=>{if(!(opts.media&&j===Number(d.activeIndex??0)))need(card.image||'card'+(j+1))}),
  213:()=>d.cards.forEach((card,j)=>need(card.image||'thumb-'+(j+1))),
  218:()=>need('reel','video','photo'),233:()=>need('screen','media'),237:()=>need('rightShot','right'),
  239:()=>need('backdrop','video','photo'),
  242:()=>need(d.screenMediaKey,'screen-recording','mobileScreen'),
  265:()=>d.documents.forEach((doc,j)=>need(doc.image||'document-'+(j+1))),
  267:()=>d.documents.forEach((doc,j)=>need(doc.image||'document-'+(j+1))),
  275:()=>take(d.columns,'image').forEach(mediaKey),
  278:()=>take(d.devices,'image').forEach(mediaKey),
  279:()=>[...d.longPages,d.shortResult].forEach(mediaKey),
  286:()=>{
   need(d.singleMedia,'singleMedia','single');
   if(!(Number.isSafeInteger(d.count)&&d.count>=1&&d.count<=15))fail('Use a count between 1 and 15.');
   if(!files.unitImage&&!files[d.unitImage])seq('content-',d.count).forEach(k=>need(k));
  },
  287:()=>d.sets.forEach(s=>{need(s.left);need(s.right)}),
  289:()=>take(d.screens,'image').forEach(mediaKey),
  294:()=>d.cards.forEach((row,j)=>seq(j?'after-row-':'before-row-',row.rows.length).forEach(k=>need(k))),
  309:()=>{need('before-image','before');need('after-image','after')},
  331:()=>mediaKey(d.interface),
  333:()=>[d.image,d.result].forEach(mediaKey),
  334:()=>{if(d.background)mediaKey(d.background);else if(files.banner)need('banner')},
 };
 if(remap[i])remap[i]();
 else for(const key of spec.requiredImages)need(key);
 return groups;
}
export function knownKeys(effect){
 return new Set([...Object.keys(effect.defaults||{}),...(effect.inputs?.extra||[]),'surface']);
}
export function checkContent(effect,data,files,opts={}){
 const spec=effect.inputs,i=effect.design.id;
 if(!spec)throw Error('The field description is missing. Rebuild this skill from its matching version.');
 if(!data||typeof data!=='object'||Array.isArray(data))fail('Use a JSON object for --data.');
 if(!files||typeof files!=='object'||Array.isArray(files))fail('Map local media keys to files with --images.');
 const missing=spec.required.filter(k=>{
  const val=k.split('.').reduce((o,f)=>own(o,f)?o[f]:undefined,data);
  return val===undefined||val===null;
 });
 if(missing.length)fail('Replace the example content in '+missing.join(', ')+'. Explicitly clear optional fields when the creator did not provide them.');
 const known=knownKeys(effect);
 const unknown=Object.keys(data).filter(k=> !known.has(k));
 if(unknown.length)fail('Unsupported fields: '+unknown.join(', ')+'. See --schema.');
 for(const [k,[min,max]]of Object.entries(spec.limits||{})){
  if(!own(data,k))continue;
  const n=data[k];
  if(!Array.isArray(n)||n.length<min||n.length>max)fail(k+' accepts '+(min===max?min:min+' through '+max)+' entries. Split the shot instead of dropping the rest.');
 }
 const scan=(v,path)=>{
  if(Array.isArray(v))v.forEach((x,j)=>scan(x,path+'['+j+']'));
  else if(v&&typeof v==='object')for(const [k,x]of Object.entries(v)){
   if(['__proto__','constructor','prototype'].includes(k))fail('Unsupported key at '+path);
   if(k==='svg'&&x)fail('Provide artwork through a local file in --images.');
   if(['image','avatar','preview','sampleImage','canvasImage','afterImage','beforeImage','resultImage','referenceImage','frontPreview','clientImage'].includes(k)&&typeof x==='string'&&/^(?:[a-z]+:|[.]*\/)/i.test(x))fail('Use a local slot name for '+path+'.'+k+'.');
   scan(x,path+'.'+k);
  }
  if(typeof v==='string'&&(/<\/?script\b/i.test(v)||v.length>30000))fail('Use plain text for '+path+'.');
 };
 scan(data,'data');
 const local=routeLocal(effect,data,files);
 data=local.data;files=local.files;
 validateAuthored(effect,data,files,opts);
 const source=spec.source;
 if(source==='presenter'||(source==='if-presenter'&&data.presenter===true)){
  if(!opts.media&&!(spec.cutout&&(files['presenter-matte']||opts.matte)))fail('Use --media for the actual speaker take.');
 }
 if(source==='take'&&!opts.media&&!opts.poster)fail('Supply the shot in --media or --poster.');
 if(source==='portrait-or-take'&&!(opts.media||opts.poster||files.avatar))fail('Supply the speaker or an actual avatar.');
 if(source==='pair'){
  if(Boolean(files.cameraA)!==Boolean(files.cameraB))fail('Provide both camera samples for a real comparison.');
  if(!files.cameraA&&!opts.media&&!opts.poster)fail('Provide cameraA and cameraB, or a common take for the crop demonstration.');
 }
 const groups=requiredFiles(effect,data,files,opts),lacking=groups.filter(row=>!row.some(k=>own(files,k)&&files[k]));
 if(lacking.length)fail('Missing local creator media for '+lacking.map(g=>g.join(' or ')).join(', ')+'.');
 if(i===155&&files.source&&!/\.(mp4|mov|webm|m4v)$/i.test(files.source)&&seq('frame',Number(data.frameCount)||6).some(k=>!files[k]))fail('Use a video as source, or supply an explicit frame for every interval.');
 if(i===332||i===333)if(own(data,'coordinateSpace')&&!['image','stage','panel','screen'].includes(data.coordinateSpace))fail('Use coordinateSpace image for source coordinates.');
 return {...local,groups};
}



// Some legacy shots accept an inline field, others already resolve a named file.
// Always pass resolved media through the project copy step, never a raw path into markup.
export function routeLocal(effect,data,files) {
 const i=effect.design.id;
 const aliases={
  20:{preview:'preview'},28:{preview:'preview'},41:{avatar:'avatar'},50:{avatarImage:'avatar'},
  90:{avatar:'avatar'},101:{avatar:'avatar'},104:{frontPreview:'frontPreview'},128:{preview:'preview'},
  132:{photo:'photo'},150:{referenceImage:'reference'},170:{beforeImage:'before',afterImage:'after'},
  175:{sampleImage:'sample'},176:{avatar:'avatar'},185:{photo:'photo'},188:{canvasImage:'canvas',resultImage:'result'},189:{clientImage:'client'}
 };
 const rows={16:['tiles','image','tile',1],25:['cards','image','card',1],98:['comments','avatar','av',0],
  115:['products','image','prod',1],122:['products','image','prod',1],123:['items','image','item',1]};
 const mapped={...files},payload={...data},used=new Set();
 const resolve=(value,key,clear)=>{
  if(value==null||value==='')return;
  if(typeof value!=='string'||!safe(value))fail('Use a short media key for '+key+'. Map its file separately.');
  const found=[value,cleanKey(value)].find(k=>own(files,k)&&files[k]);
  if(!found)fail('Missing the local file named '+value+' for '+key+'.');
  if(own(mapped,key)&&mapped[key]!==files[found]&&found!==key&&!rows[i])fail('Conflicting assets for '+key+'.');
  mapped[key]=files[found];used.add(found);clear();
 };
 for(const [field,slot]of Object.entries(aliases[i]||{})){
  resolve(data[field],slot,()=>{payload[field]=''});
 }
 if(rows[i]){
  const [field,slot,prefix,start]=rows[i];
  if(Array.isArray(data[field]))payload[field]=data[field].map((item,n)=>{
   if(!item||typeof item!=='object')return item;
   const row={...item};resolve(item[slot],prefix+(n+start),()=>{delete row[slot]});
   return row;
  });
 }
 return {data:payload,files:mapped,used};
}
export function validateAuthored(effect,data,files,opts){
 const i=effect.design.id;
 const expect=(ok,s)=>{if(!ok)fail(s)};
 if(i===16)expect(Number.isInteger(data.bestIndex)&&data.bestIndex>=0&&data.bestIndex<=8,'bestIndex must select one of the nine positions.');
 if(i===32)expect(data.posItems?.length||data.negItems?.length,'Supply the actual positive or negative series.');
 if(i===89)expect(typeof data.activeFile==='string'&&data.activeFile.trim(),'Name the document shown in the editor.');
 if(i===111){
  expect(data.topics.every(t=>typeof t==='string'&&t.trim()),'Use one nonempty topic per sector.');
  if(own(data,'activeIndex'))expect(Number.isInteger(data.activeIndex)&&data.activeIndex>=0&&data.activeIndex<data.topics.length,'The selected topic must exist in topics.');
 }
 if(i===137){
  const m=String(data.rightReadout).trim().match(/^([+\-\u2212]?\d+(?:\.\d+)?)\s*(ms|s|sec|f|frames?)?$/i);
  expect(m&&Number.isFinite(Number(m[1].replace(/\u2212/g,'-')))&&(m[1].split('.')[1]||'').length<=12,'Use a measured offset such as -2 frames, +9.5 ms or 0.25 s in rightReadout.');
  if(own(data,'fps'))expect(Number.isFinite(data.fps)&&data.fps>0&&data.fps<=240,'Set fps to the positive frame rate of the measurement, up to 240.');
 }
 if(i===187&&own(data,'activeIndex'))expect(Number.isInteger(data.activeIndex)&&data.activeIndex>=0&&data.activeIndex<data.items.length,'Select an existing entry to feature.');
 if(i===104&&!files.frontPreview){
  expect(String(data.previewMetric??'').trim()||String(data.previewLabel??'').trim(),'Use previewMetric or previewLabel for the result, or provide the real frontPreview.');
  const values=data.previewSeries;
  if(values!=null)expect(Array.isArray(values)&&values.length<=10&&values.every(v=>Number.isFinite(v)&&v>=0),'Use up to ten nonnegative observations for previewSeries.');
 }
 if(i===152){
  const media=['rough','canopy','building'];
  expect(media.every((k,j)=>files[k]||files['shot'+(j+1)]||data.paths?.[j]?.paths?.length),'Each of the three panels needs actual media or a supplied path.');
 }
 if(i===155)expect(!own(data,'frameCount')||(Number.isInteger(data.frameCount)&&data.frameCount>=4&&data.frameCount<=8),'Use four through eight samples.');
 if(i===170&&files.before&&files.after)expect(files.before!==files.after,'A real before and after comparison needs two separate inputs.');
 if(i===181){
  if(own(data,'frameRate'))expect(Number.isInteger(data.frameRate)&&data.frameRate>=1&&data.frameRate<=240,'Use a whole frame rate from 1 to 240.');
  if(own(data,'timecodeStart'))expect(Number.isSafeInteger(data.timecodeStart)&&data.timecodeStart>=0,'Use a nonnegative frame offset for timecodeStart.');
 }
 if(i===221&&files.cameraA)expect(!data.simulateLooks&&files.cameraA!==files.cameraB,'Keep each camera sample separate and ungraded. Disable simulateLooks.');
 if(i===331)expect(typeof data.interface==='string'&&data.interface.length,'Provide the real interface screenshot for the zoom.');
 if(i===332&&!files.document&&!files.image){
  const copy=data.documentCopy;
  expect(copy&&['filename','heading','listTitle','closingTitle'].every(k=>own(copy,k))&&Array.isArray(copy.items)&&copy.items.length===3,'Give the full document or supply documentCopy with filename, heading, listTitle, three items and closingTitle.');
 }
 const nodes=(v,deep=0)=>{
  if(deep>40)fail('The supplied data is nested too deeply.');
  if(Array.isArray(v))return v.forEach(item=>nodes(item,deep+1));
  if(!v||typeof v!=='object')return;
  for(const [k,val]of Object.entries(v)){
   if(/^(?:brand|.*(?:Brand|Icon)|icon|stepBrands)$/.test(k)&&typeof val==='string'&&/[\\/]|\.\./.test(val))fail('Select an installed symbol key for '+k+'.');
   nodes(val,deep+1);
  }
 };
 nodes(data);
}

