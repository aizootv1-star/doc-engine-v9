// Presentation policy. Original inputs, quoted source ranges, units and data are left intact.
export function displayLine(input){
 const text=String(input??'');
 return text.replace(/[ \t\u00a0\u202f]*[,.:;!?\u0589\u061b\u061f\u060c\u06d4\u0964\u0965\u2026\u203c\u2047-\u2049\u3001\u3002\ufe52\ufe56\ufe57\uff01\uff0c\uff0e\uff1a\uff1b\uff1f\uff61\uff64]+(?=[\u2019\u201d\u00bb\u300d\u300f\u3011"')\]]*[ \t\u00a0]*(?:\r?\n|$))/gu,'');
}

// Work with text nodes so emphasized words, editable slots and timeline targets keep their identity.
function pageLines(finish){
 const skip='script,style,noscript,template,pre,code,kbd,samp,textarea,defs,symbol,title,desc,[data-roll],[data-value-part],[data-raw-source]';
 const marks=/[,.:;!?\u0589\u061b\u061f\u060c\u06d4\u0964\u0965\u2026\u203c\u2047-\u2049\u3001\u3002\ufe52\ufe56\ufe57\uff01\uff0c\uff0e\uff1a\uff1b\uff1f\uff61\uff64]/u;
 const word=/[\p{L}\p{N}]/u;
 const escaped=/^[\u2019\u201d\u00bb\u300d\u300f\u3011"')\]]*/u;
 const fields='input[placeholder],textarea[placeholder]';
 const patched=[];
 const ox=new Map();
 const computed=e=>{if(!ox.has(e))ox.set(e,getComputedStyle(e));return ox.get(e)};
 const group=element=>{
  let el=element;
  for(;el&&el!==document.body;el=el.parentElement){
   if(el.matches('p,h1,h2,h3,h4,h5,h6,button,figcaption,blockquote,li,td,th,dt,dd,text,caption'))break;
   const s=computed(el);
   if(s.position==='absolute'||s.position==='fixed'){
    const key=el.dataset?.slot||el.dataset?.varText||'';
    if(/-(?:left|right)$/.test(key)&&el.parentElement){
     const partner=key.replace(/-(left|right)$/,(_,side)=>side==='left'?'-right':'-left');
     const pair=Array.from(el.parentElement.children).find(e=>(e.dataset.slot||e.dataset.varText)===partner);
     if(pair&&Math.abs(el.offsetTop-pair.offsetTop)<.6*Math.max(1,el.offsetHeight,pair.offsetHeight))continue;
    }
    break;
   }
   if(s.display.startsWith('inline')||s.display==='contents'||el.localName==='tspan')continue;
   // Type-on scenes hide each character until its cue. Measure the full run before the first glyph appears.
   if(s.display==='none'&&el.matches('span.g,span.c,span.char,span.word,span.w,span.lm-w'))continue;
   const parent=el.parentElement;
   if(parent&&computed(parent).display.includes('flex')&&
    (el.matches('span,b,em,strong,i,small,sub,sup,.lm-w,.w,.word,.char')||parent.matches('h1,h2,h3,h4,h5,h6,button'))&&
    !computed(parent).flexDirection.startsWith('column'))continue;
   break;
  }
  return el;
 };
 function newRow(a,ai,b,bi){
  const p=a.parentElement,q=b.parentElement;
  if(!p||!q||ai<0||bi<0||!a.isConnected||!b.isConnected)return false;
  // Words of one row rise one after another, each in its own window. The windows stand still, so ask them.
  const pw=p.closest('.ck-win'),qw=q.closest('.ck-win');
  if(pw&&qw&&pw!==qw&&pw.parentElement===qw.parentElement)return Math.abs(pw.offsetTop-qw.offsetTop)>.6*Math.max(1,pw.offsetHeight,qw.offsetHeight);
  // Word animations can start off screen. Inline block layout offsets ignore that entrance transform.
  if(p!==q&&p.offsetParent&&p.offsetParent===q.offsetParent&&
    !computed(p).display.includes('table')&&(p.offsetHeight||q.offsetHeight)){
   if(Math.abs((p.offsetTop+p.offsetHeight/2)-(q.offsetTop+q.offsetHeight/2))>
      Math.max(2,.65*Math.max(p.offsetHeight,q.offsetHeight)))return true;
   if(p.parentElement===q.parentElement&&p.offsetHeight<=parseFloat(computed(p).fontSize)*1.65&&
     q.offsetHeight<=parseFloat(computed(q).fontSize)*1.65)return false;
  }
  const glyph=(node,i)=>{
   const range=document.createRange();
   range.setStart(node,i);range.setEnd(node,Math.min(node.length,i+1));
   return range.getBoundingClientRect();
  };
  const l=glyph(a,ai),r=glyph(b,bi);
  if(!l.height||!r.height)return false;
  const vertical=computed(p).writingMode.startsWith('vertical');
  const gap=vertical?Math.abs(l.x+l.width/2-r.x-r.width/2):Math.abs(l.y+l.height/2-r.y-r.height/2);
  return gap>.68*(vertical?Math.max(l.width,r.width):Math.max(l.height,r.height));
 }
 function runs(){
  const sets=new Map(),finder=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,
   {acceptNode(n){
    if(n.nodeType===1)return n.matches(skip)?NodeFilter.FILTER_REJECT:n.localName==='br'?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP;
    return /\S/u.test(n.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP;
   }});
  for(let n=finder.nextNode();n;n=finder.nextNode()){
   const k=group(n.parentElement);
   if(!sets.has(k))sets.set(k,[]);
   sets.get(k).push(n);
  }
  return sets;
 }
 function inspect(apply){
  if(!document.body)return [];
  const changes=[];
  for(const node of document.querySelectorAll(fields)){
   const a=node.getAttribute('placeholder'),b=finish(a);
   if(a!==b){changes.push(['placeholder',a,b]);if(apply)node.setAttribute('placeholder',b)}
  }
  const collector=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let candidate=false;
  for(let n=collector.nextNode();n;n=collector.nextNode()){
   if(n.nodeValue.length>0&&!n.parentElement.closest(skip)&&marks.test(n.nodeValue)){candidate=true;break}
  }
  if(!candidate)return changes;
  for(const [block,nodes]of runs()){
   const hasText=nodes.some(n=>n.nodeType===3&&word.test(n.data));
   if(!hasText)continue;
   for(const [ix,n]of nodes.entries()){
    if(n.nodeType!==3||!marks.test(n.data))continue;
    const s=n.data;
    let next=ix+1;
    while(next<nodes.length&&nodes[next].nodeType===3&&!finish(nodes[next].data).trim())next++;
    const following=nodes[next],last=s.search(/\S\s*$/u);
    const lastInLine=!following||following.nodeType===1||newRow(n,last,following,following.data.search(/\S/u));
    let add='',prior=0;
    for(let j=0;j<s.length;j++){
     if(!marks.test(s[j]))continue;
     let end=j+1;
     while(end<s.length&&marks.test(s[end]))end++;
     const after=end+s.slice(end).match(escaped)[0].length;
     const gap=s.slice(after).match(/^\s*/u)[0],other=after+gap.length;
     // Keep decimals, domains, timestamps, abbreviations and punctuation between words on one line.
     const boundary=other===s.length?lastInLine||gap.includes('\n'):(gap.includes('\n')||
      ((other>after||s.charCodeAt(j)>127||s.charCodeAt(other)>127)&&newRow(n,end-1,n,other)));
     if(boundary){
      add+=s.slice(prior,j).replace(/[ \t\u00a0\u202f]+$/u,'');prior=end;
     }
     j=end-1;
    }
    if(!prior)continue;
    const final=add+s.slice(prior);
    if(s===final)continue;
    changes.push([n.parentElement.id||n.parentElement.localName,s.slice(-170),final.slice(-170)]);
    if(apply)n.data=final;
   }
  }
  ox.clear();
  return changes;
 }
 function conform(){
  const edits=inspect(true);
  if(edits.length&&patched.length<128)patched.push(...edits);
  if(edits.length)inspect(true);
 }
 // Run after the layout, typefaces and any text-splitting passes have settled. New lines
 // created later by a typewriter or replacement clip are checked at the same frame.
 const sync=Promise.all([document.fonts.ready,window.__bsReady,window.__motionReady]).then(()=>{
  conform();
  new MutationObserver(records=>{
   for(const m of records){
    if(m.type==='attributes'){conform();break}
    const hit=n=>{
     if(n.nodeType!==3&&(n.nodeType!==1||n.matches(skip)))return false;
     const text=n.textContent;
     return !/^[\s\d$+\-\u2212%]*\d[\d.,]*\d[%x]?\s*$/u.test(text)&&marks.test(text)&&
      (finish(text)!==text||/[,.:;!?]\s|\p{P}[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text));
    };
    if(m.type==='characterData'?hit(m.target):Array.from(m.addedNodes).some(hit)){
     if(!m.target.parentElement?.closest(skip)){conform();break}
    }
   }
  }).observe(document.body,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['placeholder']});
 });
 window.__motionReady=sync;
 window.__motionCopy={inspect:()=>inspect(false),changes:patched,conform};
}
// A tilted device can put the end of line one at the same screen height as
// the beginning of line two. Take a second reading in the device's local plane
// before paint. The animation keeps its transform, easing and original timing.
function checkInPlane(selector){
 window.__motionReady=Promise.resolve(window.__motionReady).then(()=>{
  const sheet=document.createElement('style');
  sheet.textContent=selector+'{transform:none!important;rotate:none!important}';
  document.head.appendChild(sheet);
  try{window.__motionCopy.conform()}finally{sheet.remove()}
 });
}
export function displayProject(html){
 if(html.includes('data-motion-lines='))return html;
 const screen='<script data-motion-lines="line-end">window.__motionLine=('+displayLine.toString()+');</script>';
 const flattened=/data-slot=["']notif-body["']/.test(html)?'('+checkInPlane.toString()+')("#phone,#notif");':'';
 const finish='<script data-motion-lines="layout">('+pageLines.toString()+')(window.__motionLine);'+flattened+'</script>';
 return html.replace(/<head\b[^>]*>/i,t=>t+screen).replace(/<\/body\s*>/i,()=>finish+'</body>');
}

