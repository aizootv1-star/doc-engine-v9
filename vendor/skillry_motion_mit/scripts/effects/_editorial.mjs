// Color grades retain the public style identifiers. Each row defines set, ink, key, fill, rim and the studio surface.
export const grades={
 'black-grid-white':       ['0a0b10','f7f8fa','edafe0','99cffd','95efcf','lattice'],
 'pure-bw':                ['fcfcf9','101e2c','255cd2','ec733a','109a87','line'],
 'dark-yellow-grid':       ['101217','fcfcf3','ffe725','a9cde1','ff8c45','truss'],
 'frosted-white':          ['f7fafa','13243b','335cec','4dabbc','e47469','opal'],
 'craft-green-mat':        ['10382d','effce8','f6d865','f18466','8be2c3','mat'],
 'ice-blue-lab':           ['edf6fc','0d2741','c6323b','286fc9','19889a','ice'],
 'wallstreet-crimson-gold':['2b1019','fff8ec','f6d88b','e97c6b','aecbd3','foil'],
 'sandbox-mint-stack':     ['0d171c','e6f9f4','68e6b1','75b1fc','f6c287','glass'],
 'pitch-neon-lime':        ['090c0b','ffffff','c5f94b','7edcff','ef9bcd','pulse'],
 'walnut-studio-cyan':     ['241f1d','fff5df','65e2d1','f6ae57','de8080','wood'],
 'noir-crimson-spec':      ['0a090d','f9f7f8','ff5358','ffb45e','abd2ec','voltage'],
 'paper-ink-orange':       ['fff6e9','2b2118','d34c13','167973','cb9d4a','pulp'],
 'grunge-vintage-sand':    ['eff8f2','132e28','016456','ce4936','416ec1','print'],
 'studio-silver-noir':     ['f0f3f7','111b2a','bd450c','397caa','5b5793','alloy'],
 'cobalt-course':          ['0636a4','f7fbff','ffac53','88e1fb','b4e99c','beam'],
 'terracotta-desk-grid':   ['fcf0e4','3a2019','006961','af421f','996734','clay']
};
export function makeGrade(style,overrides={}){
 const a=grades[style]||grades['pitch-neon-lime'];
 const ok=(candidate,seed)=>/^#[0-9a-f]{6}$/i.test(candidate)?candidate:'#'+seed;
 const [bg,ink,key,fill,rim]=a.slice(0,5).map((c,i)=>ok([overrides.bg,overrides.canvasInk,overrides.accent,overrides.accent2,overrides.rim][i],c));
 const lum=h=>[.2126,.7152,.0722].reduce((s,n,i)=>s+n*parseInt(h.slice(i*2+1,i*2+3),16),0);
 return {style,bg,ink,key,fill,rim,dark:lum(bg)<132,stock:a[5]};
}
export function timing(length,data){
 const cues=data.cueSeconds??[];
 if(!(Number.isFinite(length)&&length>0))throw new Error('Use a positive shot duration.');
 if(!Array.isArray(cues)||(cues.length&&(cues.length!==3||cues.some((x,i)=>!Number.isFinite(x)||x<=(cues[i-1]??0)||x>=length))))throw new Error('cueSeconds needs three increasing offsets inside the clip.');
 return [0,...(cues.length?cues:[.2*length,.52*length,.8*length]),length];
}
// A backdrop is selected by the purpose of the shot, then tuned by the chosen material.
// The two photographic compositions own their sets unless the caller selects a surface.
export const surfaces = ['auto','plain','glass','grid','dots','paper','stage','draft','rules','print','contour','linen','metal'];
export function setFor(kind,stock,requested='auto') {
 if(requested && requested!=='auto')return requested;
 if(kind==='shares')return 'landscape';
 if(kind==='tracks')return 'studio';
 if(kind==='hero')return 'plain';
 const family={
  lattice:'grid',line:'plain',truss:'draft',opal:'glass',
  mat:'draft',ice:'dots',foil:'rules',glass:'stage',
  pulse:'glass',wood:'linen',voltage:'plain',pulp:'paper',
  print:'print',alloy:'metal',beam:'contour',clay:'grid'
 }[stock]||'plain';
 if(kind==='quote')return ['mat','lattice','truss'].includes(stock)?'grid':['pulp','print'].includes(stock)?'print':stock==='wood'?'linen':'paper';
 if(kind==='timings')return stock==='mat'?'draft':stock==='print'?'print':'stage';
 if(kind==='list')return ['glass','stage','metal','draft'].includes(family)?'dots':family;
 if(kind==='balance')return ['truss','mat','clay','lattice','opal','ice'].includes(stock)?'grid':['pulp','print','foil'].includes(stock)?'paper':'rules';
 if(kind==='layers')return ['opal','ice','glass','alloy','line'].includes(stock)?'stage':stock==='wood'?'linen':'draft';
 if(kind==='chapter')return ['mat','foil','pulse','line','voltage'].includes(stock)?'plain':stock==='opal'?'contour':family;
 return family;
}
export function studio({lighting,seconds=0,duration=6,surface,kind,c,stock,ink,bg,key,fill,dark,W,H,X,Y,t,rand,grad,rad,group,rect,line,halo,alpha,tone,poly,dot,v}){
 const accent=tone(ink,key,.32);
 const matte=dark?tone(bg,'#080a0e',.16):bg;
 rect(0,0,W,H,matte);
 if(surface==='plain')return;
 // Keep geometry in camera space. Only the ink in the ruling receives light.
 const {axis='b',cue=.54,span=4.8}=lighting||{};
 const sweep=axis==='e'||axis==='s'||axis==='w'||axis==='n'||axis==='u'||axis==='d';
 const balanced=axis==='p'||axis==='h',inward=axis==='i',edge=axis==='h';
 const dx=axis==='n'||axis==='s'?0:axis==='w'?-1:1;
 const dy=axis==='s'?1:axis==='n'?-1:axis==='u'?-.72:axis==='d'?.72:0;
 const z=v&&balanced?H:W,T=Math.PI*2;
 const limit=x=>Math.min(1,Math.max(0,x)),ss=x=>{const a=limit(x);return a*a*(3-2*a)};
 const rest=1-.65*ss((t-.76)/.2);
 const lift=ss((t-cue+.36)/.48);
 const breathe=.5+.5*Math.cos((seconds-cue*duration)*T/span);
 const reach=.16+.66*(inward?1-lift:lift);
 const bloom=(sweep?.42+.44*ss((t-cue+.4)/.24):.20+.80*breathe)*rest;
 const travel=axis==='h'?.86+.08*(breathe-.5):axis==='b'?.47+.17*breathe:sweep?-.08+1.14*lift:reach;
 const meter=p=>Math.exp(-(((p-travel)/(sweep?.205:edge?.14:.22))**2));
 const hue=p=>tone(fill,key,.50+.45*Math.cos((p*.84-t*.58)*T));
 // Use a gradient on strokes only. A clear center keeps letters and digits steady.
 const ruling=(strength=1)=>{
  const a=sweep?dx:v&&balanced?0:1,b=sweep?dy:v&&balanced?1:0;
  const m=(Math.abs(a)*X+Math.abs(b)*Y)/(a*a+b*b);
  const g=(!sweep&&!balanced)?c.createRadialGradient(0,0,0,0,0,Math.hypot(X,Y)):c.createLinearGradient(-m*a,-m*b,m*a,m*b);
  for(let j=0;j<=18;j++){
   const f=j/18,p=balanced?Math.abs(2*f-1):f;
   const weight=meter(p)*bloom;
   const pigment=tone(ink,hue(p),.33+.56*weight);
   const density=(dark?.060:.060)+(dark?.131:.089)*weight;
   const center=!sweep&&p<.36?.70+.30*ss(p/.36):1;
   g.addColorStop(f,alpha(pigment,density*center*strength));
  }
  return g;
 };

 if(surface==='glass'){
  // Reflected light stays on the outer arcs. Leave the center clear for type.
  const light=tone(ink,hue(.45),dark?.13+.23*breathe:.32+.32*breathe);
  halo(W*.08,H*.14,W*.46,dark?'#deebff':fill,dark?.053:.021);
  halo(W*.91,H*.9,W*.39,fill,dark?.069:.025);
  if(dark)halo(.77*W,.22*H,W*.35,key,.047);
  for(const side of [1,-1]){
   const k=side===1?t:1-t,mirror=side===1?0:Math.PI;
   group(()=>{
    for(let b=0;b<3;b++){
     const offset=b*104+k*82,far=474-50*b,amp=32*Math.cos(t*4.25+b);
     const x=far+amp,y=26-offset;
     const band=grad(-55,60,x+50,y+79,[0,alpha(light,.036)],[.44,alpha(light,.17)],[.73,alpha(light,.3)],[.91,alpha(light,.91)],[1,alpha(light,.045)]);
     c.beginPath();c.moveTo(-272,y+426);c.bezierCurveTo(84,y+213,x+27,y+151,x,y+80);
     c.bezierCurveTo(x-24,y+22,36,y+109,-180,y+127);
     for(const [width,power] of [[31,.025],[10,.067],[4,.19],[1.45,.83]]){
      c.strokeStyle=band;c.lineWidth=width;c.globalAlpha=(dark?.81:.28)*power;c.stroke();
     }
     c.lineTo(-160,y+580);c.closePath();c.fillStyle=alpha(light,dark?.018:.023);c.globalAlpha=1;c.fill();
    }
    c.beginPath();c.moveTo(-200,373);c.bezierCurveTo(140,286,542,111,796,-96-55*k);
    c.strokeStyle=alpha(light,dark?.14:.09);c.lineWidth=1;c.stroke();
   },side===1?-115:W+115,side===1?H*.055:H*.945,v?.83:1,mirror-.11);
  }
  return;
 }
 if(surface==='stage'){
  const h=H*(v?.71:.72),vp=v?X:W*.51;
  const floor=tone(matte,ink,dark?.047:.019);
  rect(0,h,W,H-h,floor);
  line(0,h,W,h,alpha(ink,dark?.095:.061),1.6);
  const depth=H-h;const gleam=tone(fill,key,.16+.68*breathe);
  for(let i=-10;i<=10;i++)line(vp+119*i,h,vp+362*i,H,alpha(tone(ink,gleam,.5),.058+.108*bloom*meter(.5+i/18)),1.55);
  for(let i=1;i<=5;i++){
   const y=h+depth*i/(13-1.55*i);
   line(0,y,W,y,alpha(tone(ink,gleam,.44),.062+.091*bloom*meter(i/5)),1.45);
  }
  if(kind==='timings'){
   for(const d of [-1,1]){
    const move=Math.max(0,Math.min(1,(t-.58)/.166));
    const x=v?(d<0?289:791):X+d*(207+104*move);
    const y=v?(d<0?831:1537):879;
    group(()=>halo(0,0,315,'#030509',dark?.78:.10),x,y,1,0,1,0,.115);
   }
  }
  return;
 }
 if(surface==='grid'||surface==='draft'){
  const draft=surface==='draft',steps=draft?5:3;
  const large=stock==='mat'?156:draft?240:stock==='lattice'?174:v?180:198;
  const pitch=large/steps,count=Math.ceil(Math.max(W,H)*1.35/pitch);
  group(()=>{
   for(const major of [false,true]){
    c.beginPath();
    for(let i=-count;i<=count;i++)if((i%steps===0)===major){
     const x=i*pitch;
     c.moveTo(x,-H*2);c.lineTo(x,H*2);
     c.moveTo(-W*2,x);c.lineTo(W*2,x);
    }
    c.lineWidth=major?1.74:1.18;
    c.strokeStyle=ruling(major?(draft?1.63:1.53):1);
    c.stroke();
   }
   // Reflected points grow from the same field as the line. No per-frame random flicker.
   for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
    const x=i*large,y=j*large;
    if(Math.abs(x)>X+large||Math.abs(y)>Y*(draft?1.51:1.05)+large)continue;
    const radius=Math.hypot(x,y)/Math.hypot(X,Y);
    const p=sweep?.5+.5*(x*dx+y*dy)/(Math.abs(dx)*X+Math.abs(dy)*Y):balanced?2*Math.abs(v?y:x)/z:radius;
    const gain=meter(p)*bloom*ss(radius/.54);
    const col=hue(p);
    if(draft){
     const register=alpha(tone(ink,col,.29+.66*gain),.18+.3*gain);
     line(x-7,y,x+7,y,register,1.6);line(x,y-7,x,y+7,register,1.6);
    }
    if(gain<.012||(!draft&&Math.abs(i*2-j)%3===1))continue;
    if(dark)halo(x,y,13+10*gain,col,.117*gain);
    dot(x,y,1.56+1.2*gain,alpha(col,gain*(dark?.59:.46)));
   }
  },X,Y+(draft?28:0),1,draft?(stock==='mat'?-.065:-.136):0,1,0,draft?.76:1);
  if(draft)for(let i=0;i<W;i+=18)line(i,H,i,H-(i%90===0?25:11),alpha(ink,dark?.24:.17),1.5);
  return;
 }

 if(surface==='rules'){
  const space=v?121:92;
  for(let y=Y%space;y<H;y+=space){
   line(0,y,W,y,alpha(tone(ink,hue(y/H),.4),.049+.064*bloom*meter(y/H)),1.3);
   for(const x of [0,W])for(let i=0;i<6;i++){
    const yy=y+i*space/6;
    line(x,yy,x+(x?-1:1)*(i===0?58:24),yy,alpha(i?ink:key,i?.19:.5),i?1.35:2);
   }
  }
  return;
 }
 if(surface==='dots'||surface==='print'){
  const screen=surface==='print',p=screen?12:41;
  if(screen){
   rect(0,0,W,H,tone(bg,ink,.017));rect(W*.935,0,W*.065,H,alpha(ink,.037));
  }
  c.beginPath();
  for(let i=0;i<W/p;i++)for(let j=0;j<H/p;j++){
   const x=i*p+p*.48,y=j*p+p*.46;
   const edge=Math.max(Math.abs(x/X-1),Math.abs(y/Y-1));
   const corner=Math.abs(.68*(x/X-1)+.42*(y/Y-1));
   const radius=screen?Math.min(3,Math.max(0,corner-.65)*7):1.07+1.05*edge**3;
   if(radius<.43)continue;
   c.moveTo(x+radius,y);c.arc(x,y,radius,0,Math.PI*2);
  }
  c.fillStyle=alpha(screen?accent:tone(ink,hue(.7),.6),screen?(dark?.32:.18):(dark?.17:.14)+.068*bloom);c.fill();
  if(screen)for(const s of [-1,1]){
   const x=X+s*(X-55),y=Y+s*(Y-55);
   dot(x,y,10,null,alpha(ink,.45),1.6);line(x-20,y,x+20,y,alpha(ink,.46),1.4);line(x,y-20,x,y+20,alpha(ink,.46),1.4);
  }
  return;
 }
 if(surface==='paper'||surface==='linen'){
  const cloth=surface==='linen';
  for(let i=0;i<(cloth?730:540);i++){
   const x=rand(i+34)*W,y=rand(i+859)*H,span=cloth?55+rand(i+32)*317:4+rand(i+229)*33;
   line(x,y,x+span,y+span*(cloth?-.005:(rand(i+30)-.5)*.84),alpha(i%3?ink:'#090b0a',(dark?1:.34)*(.018+rand(i+13)*.061)),.64+rand(i)*1.15);
  }
  if(cloth){
   for(let x=54;x<W;x+=335){line(x,0,x,H,alpha(ink,dark?.065:.038),1.35);line(x+2,0,x+2,H,alpha('#010000',dark?.18:.018),1.1)}
  }else{
   const dx=W*.067;
   line(dx,0,dx,H,alpha(key,.26),1.5);
   line(dx+8,0,dx+8,H,alpha(key,.14),1);
   for(let y=H*.033;y<H;y+=v?89:74)line(0,y,W,y,alpha(ink,.071),1.15);
   for(let i=0;i<7;i++){
    const x=dx*.44,y=H*(.058+i*.146);
    dot(x,y,9,alpha('#000412',dark?.61:.13));line(x-5,y+9,x+4,y+9,alpha('#fffefa',.26),1);
   }
  }
  return;
 }
 if(surface==='contour'){
  for(const k of [-1,1])group(()=>{
   for(let i=0;i<17;i++){
    const r=94+i*19;
    c.beginPath();c.ellipse(0,0,r*1.94,r*.83,.42,0,Math.PI*2);
    c.lineWidth=i%5===0?2.1:1.08;c.strokeStyle=alpha(i%5===0?key:ink,i%5===0?.234:.119);c.stroke();
   }
  },k<0?-121:W+121,k<0?H-45:H*.079,1,-.98+.064*t);
  return;
 }
 if(surface==='metal'){
  // The two bevels catch light at the edge of the plate. Keep its face honed and matte.
  const steel=dark?'#a9c1d4':'#ffffff',edge=dark?'#02050a':'#182431';
  rect(0,0,W,H,alpha(steel,dark?.029:.073));
  for(const j of [-1,1]){
   const x=j<0?W*.083:W*.752,w=W*(j<0?.105:.18),skew=H*.178;
   const strip=(x1,x2,val)=>poly([[x1,0],[x2,0],[x2+skew,H],[x1+skew,H]],val);
   strip(x,x+w,alpha(steel,dark?.041:.134));
   strip(x-19,x-9,alpha(steel,dark?.035:.083));
   line(x,0,x+skew,H,alpha(steel,dark?.24:.57),1.25);
   line(x-2,0,x-2+skew,H,alpha(edge,dark?.19:.046),1);
  }
  for(let i=0;i<10;i++){
   c.beginPath();
   for(let j=0;j<185;j++){
    const n=185*i+j;
    const x=rand(2*n+287)*(W+260)-260,y=rand(2*n+37)*H;
    c.moveTo(x,y);c.lineTo(x+35+rand(n+622)*339,y);
   }
   c.strokeStyle=alpha(i%2?steel:edge,.027+.025*(i%5));
   c.lineWidth=.72+.42*(i%3);c.stroke();
  }
 }
}

// Every frame depends only on timeline time, authored data and source frames. No running simulations.
export function expose(canvas,shot,paint,seconds,images={}){
 const {data:d,grade:g,portrait:v,points}=shot;
 const {ink,bg,key,fill,rim,dark,stock}=g;
 const W=v?1080:1920,H=v?1920:1080,X=W/2,Y=H/2,ratio=canvas.width/W;
 const c=canvas.getContext('2d');
 const mix=(a,b,u)=>a+(b-a)*u,clamp=x=>Math.min(1,Math.max(0,x)),rand=x=>{let p=Math.sin(x*123.753+.172)*49137.2;return p-Math.floor(p)};
 const phase=[0,.2,.52,.8,1];let i=0;while(i<3&&seconds>points[i+1])i++;
 const raw=mix(phase[i],phase[i+1],clamp((seconds-points[i])/(points[i+1]-points[i])));
 // Begin on an exposed image, while keeping each cue point fixed.
 const t=raw+.048*Math.max(0,1-raw/.145)**2;
 const lin=(a,b,x=t)=>clamp((x-a)/(b-a)),ease=(a,b,x)=>{let p=lin(a,b,x);return p*p*(3-2*p)};
 const out=(a,b,x)=>1-(1-lin(a,b,x))**4;
 const glide=(a,b,x)=>{let z=lin(a,b,x);return z<.5?8*z**4:1-8*(1-z)**4};
 const cc=(color,k)=>parseInt(color.slice(1+2*k,3+2*k),16);
 const hex=n=>Math.round(Math.max(0,Math.min(255,n))).toString(16).padStart(2,'0');
 const tone=(a,b,p)=>'#'+[0,1,2].map(k=>hex(mix(cc(a,k),cc(b,k),p))).join('');
 const alpha=(color,a)=>color.slice(0,7)+hex(clamp(a)*255);
 const on=h=>cc(h,0)*.25+cc(h,1)*.65+cc(h,2)*.1>149?'#080b12':'#fffefa';
 const ramp=(z,stops)=>{stops.forEach((a,j)=>Array.isArray(a)?z.addColorStop(a[0],a[1]):z.addColorStop(j/(stops.length-1),a));return z};
 const grad=(x,y,u,w,...colors)=>ramp(c.createLinearGradient(x,y,u,w),colors);
 const rad=(x,y,r,...colors)=>ramp(c.createRadialGradient(x,y,0,x,y,Math.max(.01,r)),colors);
 const group=(fn,x=0,y=0,s=1,rot=0,opacity=1,skew=0,sy=s)=>{
  if(opacity<.002||s===0||sy===0)return;
  c.save();c.translate(x,y);if(rot)c.rotate(rot);c.transform(s,0,skew,sy,0,0);c.globalAlpha*=clamp(opacity);fn();c.restore();
 };
 const blur=(n,fn)=>{if(n<.25){fn();return}c.save();c.filter='blur('+Math.max(.25,n*ratio)+'px)';fn();c.restore()};
 const shadow=(color,size,dy=0,dx=0)=>{c.shadowColor=color;c.shadowBlur=size*ratio;c.shadowOffsetY=dy*ratio;c.shadowOffsetX=dx*ratio};
 const rect=(x,y,w,h,color,r=0,border='',sw=1)=>{
  if(!(w>0&&h>0))return;
  if(!r&&!border){c.fillStyle=color;c.fillRect(x,y,w,h);return}
  c.beginPath();c.roundRect(x,y,w,h,Math.max(0,Math.min(r,w/2,h/2)));if(color){c.fillStyle=color;c.fill()}if(border){c.strokeStyle=border;c.lineWidth=sw;c.stroke()}
 };
 const poly=(pts,color,stroke=null,sw=1,closed=true)=>{
  c.beginPath();pts.forEach(([x,y],j)=>j?c.lineTo(x,y):c.moveTo(x,y));if(closed)c.closePath();
  if(color){c.fillStyle=color;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=sw;c.stroke()}
 };
 const line=(x,y,u,w,color,sw=1)=>poly([[x,y],[u,w]],null,color,sw,false);
 const dot=(x,y,r,color,stroke='',sw=1)=>{if(r<=0)return;c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(color){c.fillStyle=color;c.fill()}if(stroke){c.lineWidth=sw;c.strokeStyle=stroke;c.stroke()}};
 const halo=(x,y,r,color,p)=>rect(x-r,y-r,r*2,r*2,rad(x,y,r,alpha(color,p),alpha(color,0)));
 const clip=(x,y,w,h,fn,r=0)=>{if(w<=0||h<=0)return;c.save();c.beginPath();c.roundRect(x,y,w,h,Math.min(r,w/2,h/2));c.clip();fn();c.restore()};
 const face='"Inter","Helvetica Neue",Arial,"PingFang SC","Noto Sans SC",sans-serif',serif='Georgia,"Times New Roman",serif',mono='"IBM Plex Mono",Menlo,monospace';
 const font=(size,wt=720,f=face,track=-.042)=>{c.font=Math.round(wt/100)*100+' '+size+'px '+f;c.letterSpacing=(size*track)+'px';c.textBaseline='alphabetic';c.textAlign='left'};
 const measure=(str,size,wt=720,f=face,track=-.042)=>{font(size,wt,f,track);return c.measureText(window.__motionLine(str)).width};
 const txt=(str,x,y,sz,color=ink,max=W,align='left',wt=720,track=-.042,f=face,shear=0)=>{
  const label=window.__motionLine(str);if(!label||max<=0)return 0;
  font(sz,wt,f,track);const nominal=c.measureText(label).width;if(!(nominal>0))return 0;
  const sc=Math.min(1,max/nominal),width=nominal*sc;
  group(()=>{c.fillStyle=color;c.fillText(label,0,0)},x-(align==='center'?width/2:align==='right'?width:0),y,sc,0,1,-shear*sc);
  return width;
 };
 const upper=s=>String(s??'').toUpperCase();
 const label=(s,x,y,size,max,color=ink,align='left')=>txt(upper(s),x,y,size,color,max,align,680,.063);
 const tag=(str,x,y,size,max,col=key,amount=1,align='center',flip=false)=>{
  if(!str||amount<=0)return 0;
  const s=upper(str),h=size*1.59,w=Math.min(max,measure(s,size,850,face,-.022)+size*1.12),left=align==='center'?-w/2:align==='right'?-w:0;
  group(()=>{
   clip(left-2,-h*.52,w*clamp(amount)+4,h*1.04,()=>{
    const paper=grad(left,-h*.5,left+w,h*.5,tone(col,'#ffffff',.11),col,tone(col,bg,.07));
    rect(left,-h/2,w,h,flip?'':paper,h*.082,flip?col:null,2);
    if(!flip)line(left+5,-h*.5+.8,left+w-5,-h*.5+.8,alpha('#ffffff',.38),1.3);
    txt(s,left+w/2,size*.36,size,flip?col:on(col),w-size*.94,'center',850,-.022);
   });
  },x,y,1,0,clamp(amount*3),-.215);return w;
 };
 const lift=(a,b,fn,travel=64)=>{const p=out(a,b);if(p>0)group(()=>blur((1-p)*12,fn),0,(1-p)*travel,1,0,lin(a,a+(b-a)*.62))};
 const cover=(im,x,y,w,h,z=1,fx=.5,fy=.5)=>{
  if(!im||(im.readyState!=null&&im.readyState<2))return false;
  const iw=im.videoWidth||im.naturalWidth||im.width,ih=im.videoHeight||im.naturalHeight||im.height;
  if(!iw||!ih||w<=0||h<=0)return false;
  const scale=Math.max(w/iw,h/ih)*Math.max(1,z),a=w/scale,b=h/scale;
  c.drawImage(im,Math.max(0,(iw-a)*clamp(fx)),Math.max(0,(ih-b)*clamp(fy)),a,b,x,y,w,h);return true;
 };
 const shine=(x,y,w,h,color,p)=>{
  if(p<=0||p>=1)return;const mid=x+w*(p*2.25-.625);
  rect(x,y,w,h,grad(mid-w*.33,y,mid+w*.33,y+h*.65,alpha(color,0),alpha(color,.09),alpha(color,.68),alpha(color,.1),alpha(color,0)));
 };
 const metal=(x,y,h,base=ink)=>grad(x,y-h,x,y+.06*h,tone(base,'#ffffff',dark?.25:.04),base,tone(base,bg,.24),base);
 c.save();c.setTransform(ratio,0,0,canvas.height/H,0,0);c.lineCap='round';c.lineJoin='round';c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
 // Keep accents readable even with light stock or a custom palette.
 const contrast=(color,surface=bg,minimum=4)=>{
  const lum=h=>[.2126,.7152,.0722].reduce((a,k,i)=>{let q=cc(h,i)/255;return a+k*(q<=.04045?q/12.92:((q+.055)/1.055)**2.4)},0);
  const l=lum(surface),aim=l<.18?'#ffffff':'#08090d';
  for(let k=0;k<=16;k++){
   const col=tone(color,aim,k/16),v=lum(col);
   if((Math.max(l,v)+.05)/(Math.min(l,v)+.05)>=minimum)return col;
  }
  return aim;
 };
 const satin=(y,h,base,amount=.22)=>grad(0,y-h*.79,0,y+h*.04,
  [0,tone(base,'#ffffff',amount*.56)],[.13,tone(base,'#ffffff',amount*.85)],[.43,base],
  [.76,tone(base,bg,amount*.61)],[1,tone(base,'#ffffff',amount*.32)]);
 function display(str,x,y,sz,base,max,align='left',weight=900,tracking=-.06,shear=.05,depth=1){
  const formula=satin(0,sz,base);
  const width=Math.min(max,measure(str,sz,weight,face,tracking));
  const shift=(align==='center'?-width*.5:align==='right'?-width:0);
  const k=Math.min(1,max/Math.max(1,measure(str,sz,weight,face,tracking)));
  if(!str&&str!==0)return 0;
  group(()=>{
   if(depth>0&&sz>85){
    const thick=depth*sz*.017;
    for(const step of [1,.55,.22]){
     txt(str,0,thick*step,sz,tone(base,dark?'#040513':'#0b0e15',.25+step*.43),1e6,'left',weight,tracking);
    }
    txt(str,0,-.82*depth,sz,tone(base,'#ffffff',.59),1e6,'left',weight,tracking);
   }
   txt(str,0,0,sz,formula,1e6,'left',weight,tracking);
  },x+shift,y,k,0,1,-shear*k);
  return width;
 }
 // Bevels and illumination sit on the data face. The leading edge always stops at the given length.
 function beam(x,y,width,height,col,progress,sign=1,divisions=0){
  if(!(width>.01&&height>0))return;
  const h=height,k=Math.min(h*.17,width*.25),u=Math.min(h*.09,width*.125),w=width;
  const dim=tone(col,'#07091b',.38),bright=tone(col,'#fffffc',.45);
  group(()=>{
   c.scale(sign,1);
   group(()=>{shadow(alpha('#050713',dark?.57:.26),18,13,-3);rect(0,1,w,h,dim,1)});
   poly([[0,0],[w-u,0],[w,-k],[u,-k]],grad(0,-k,0,0,bright,tone(col,'#ffffff',.66),col));
   poly([[w-u,0],[w,-k],[w,h-k],[w-u,h]],grad(0,0,0,h,dim,tone(dim,'#050814',.28),dim));
   const w0=Math.max(.02,w-u);
   rect(0,0,w0,h,grad(0,0,0,h,[0,bright],[.08,tone(col,'#ffffff',.19)],[.46,col],[.91,tone(col,dim,.32)],[1,dim]));
   rect(0,0,w0,h,grad(0,0,w0,0,alpha(dim,.28),alpha(dim,0),alpha(bright,.22)));
   line(0,.7,w0,.7,alpha('#fffdf0',.85),1.2);
   line(w0,.5,w0,h-1,alpha('#fffcec',.61),1.35);
   if(divisions>1.5)for(let a=divisions;a<w0-.8;a+=divisions){
    line(a+u,-k,a,0,alpha(bg,.68),1.55);
    line(a,0,a,h,alpha(bg,.73),2.2);
    line(a+2,1,a+2,h-2,alpha('#fffcf4',.65),1);
   }
   if(progress>0&&progress<1)clip(0,0,w0,h,()=>shine(0,0,w0,h,'#ffffff',progress));
  },x,y);
 }
 // Face-to-source crop. Both normalized focus coordinates describe the unused part of an axis.
 function plate(im,box={},z=1){
  const iw=im?.videoWidth||im?.naturalWidth||im?.width,ih=im?.videoHeight||im?.naturalHeight||im?.height;
  if(!iw||!ih||im.readyState<2)return false;
  const fx=Number.isFinite(box.x)?clamp(box.x):.5,fy=Number.isFinite(box.y)?clamp(box.y):.5;
  const fillCrop=Math.max(W/iw,H/ih),at=fillCrop*Math.max(1,z);
  const fit=box.fit||'auto',lost=1-Math.min(W/(iw*at),H/(ih*at));
  if(fit==='cover'||(fit!=='contain'&&lost<.49))return cover(im,0,0,W,H,z,fx,fy);
  const fitScale=Math.min(W/iw,H/ih);
  const w=iw*fitScale,h=ih*fitScale;
  const dx=(W-w)*.5,dy=(H-h)*(box.anchor??.5);
  // Extend only the surround, retaining the sharp center image at its natural aspect.
  const pad=dark?tone(bg,'#060811',.47):tone(bg,ink,.65);
  rect(0,0,W,H,pad);
  if(dy>.5){
   const sliver=Math.max(2,Math.round(ih*.042));
   c.drawImage(im,0,0,iw,sliver,0,0,W,dy+1);
   c.drawImage(im,0,ih-sliver,iw,sliver,0,dy+h-1,W,H-dy-h+1);
   rect(0,0,W,H,grad(0,0,0,H,alpha(pad,.995),alpha(pad,.767),alpha(pad,.992)));
  }else{
   rect(0,0,W,H,grad(0,0,W,H,pad,tone(pad,key,.12),pad));
  }
  c.drawImage(im,dx,dy,w,h);
  if(dy>1){
   const m=Math.min(88,h*.09);
   rect(0,dy-m,W,m*2,grad(0,dy-m,0,dy+m,alpha(pad,0),alpha(pad,.97),alpha(pad,0)));
   rect(0,dy+h-m,W,m*2,grad(0,dy+h-m,0,dy+h+m,alpha(pad,0),alpha(pad,.95),alpha(pad,0)));
  }
  if(dx>1)for(let xx of [dx,dx+w])rect(xx-12,0,24,H,grad(xx-12,0,xx+12,0,alpha(pad,0),alpha(pad,.82),alpha(pad,0)));
  return true;
 }
 const kind=shot.kind||paint.kind;
 const surface=shot.surface||setFor(kind,stock,d.background);
 const frame={kind,surface,contrast,display,satin,beam,plate,c,d,g,v,t,W,H,X,Y,images,ink,bg,dark,key,fill,rim,stock,rand,mix,clamp,lin,ease,out,glide,tone,alpha,on,grad,rad,group,blur,shadow,rect,poly,line,dot,halo,clip,face,serif,mono,font,measure,txt,upper,label,tag,lift,cover,shine,metal};
 if(studio&&surface!=='studio'&&surface!=='landscape')studio({...frame,lighting:shot.lighting,seconds,duration:points[4]});
 paint(frame);
 // Deterministic fine grain; a tile is shared across shots and offset by frame.
 if(typeof document!=='undefined'&&document.createElement){
  if(!canvas._texture){
   const tile=document.createElement('canvas');tile.width=tile.height=160;
   const b=tile.getContext('2d'),pixels=b.createImageData(160,160);
   for(let j=0;j<pixels.data.length;j+=4){
    pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=rand(j+3)>.5?255:0;
    pixels.data[j+3]=Math.floor(rand(j+13)*9);
   }
   b.putImageData(pixels,0,0);canvas._texture=tile;
  }
  const offset=shot.backplate?0:Math.floor(seconds*10)%11;c.translate(-offset*11,-offset*7);
  c.globalAlpha=shot.backplate?(dark?.28:.105):(['print','pulp'].includes(stock)?.6:.33);
  c.fillStyle=c.createPattern(canvas._texture,'repeat');c.fillRect(0,0,W+160,H+160);
 }
 c.restore();
}
export function direct(ctx,meta,defaults,paint,slots){
 const data={...defaults,...ctx.data},length=Number(ctx.targetDuration)>0?Number(ctx.targetDuration):meta.duration;
 if(data.paths?.length){
  if(!Array.isArray(data.paths)||data.paths.length!==3||!data.paths.every(row=>row&&Array.isArray(row.paths)&&row.paths.every(path=>Array.isArray(path)&&path.length>=2&&path.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))))throw new Error('Use three path records. Every route needs at least two normalized x/y points.');
 }
 const points=timing(length,data),grade=makeGrade(ctx.style,ctx.motionOverrides);
 const kind=paint.kind,surface=ctx.motionSurface||setFor(kind,grade.stock,data.background);
 const shot={data,grade,portrait:ctx.portrait,points,length,kind,surface};
 const entries=[];
 for(const slot of slots){
  const src=ctx.images?.[slot]||(slot==='hero'?(ctx.media||ctx.poster):slot==='matte'?ctx.matte:slot==='back'?(ctx.media||ctx.poster):null);
  if(src)entries.push([slot,src]);
 }
 const encode=val=>JSON.stringify(val).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
 const items=entries.map(([slot,src],i)=>{
  const attr='id="stock-'+slot+'" src="'+ctx.esc(src)+'"';
  return /\.(mov|mp4|webm|m4v)$/i.test(src)?'<video '+attr+' muted playsinline preload="auto" data-start="0" data-duration="'+length+'" data-track-index="'+(i+51)+'"></video>':'<img '+attr+' alt="">';
 });
 const scale=Number(ctx.motionResolution)||1;
 const html='<div class="film-sources">'+items.join('')+'</div><canvas id="motion-take" width="'+Math.round(ctx.width*scale)+'" height="'+Math.round(ctx.height*scale)+'"></canvas>';
 const css='.film-sources{position:absolute;inset:0;overflow:hidden}.film-sources>*{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}#motion-take{position:absolute;inset:0;display:block;width:100%;height:100%}';
 const sceneScript=ctx.sceneAssets&&paint.fullBleed?'window.__bsMotionPaint=('+paint.toString()+');\n':'';
 const renderer=sceneScript?'window.__bsMotionPaint':'('+paint.toString()+')';
 const drawScene=['4:3','3:4'].includes(ctx.aspect)?"const stage=document.createElement(\"canvas\");\n stage.width=shot.portrait?canvas.width:Math.round(canvas.width*4/3);\n stage.height=shot.portrait?Math.round(canvas.height*4/3):canvas.height;\n const output=canvas.getContext(\"2d\",{alpha:false});\n const show=()=>{\n  expose(stage,shot,paint,position,images);\n  const k=Math.min(canvas.width/stage.width,canvas.height/stage.height),w=Math.round(stage.width*k),h=Math.round(stage.height*k);\n  output.fillStyle=shot.grade.bg;\n  output.fillRect(0,0,canvas.width,canvas.height);\n  output.imageSmoothingEnabled=true;\n  output.imageSmoothingQuality=\"high\";\n  output.drawImage(stage,Math.floor((canvas.width-w)/2),Math.floor((canvas.height-h)/2),w,h);\n };":"const show=()=>expose(canvas,shot,paint,position,images);";
 const js=`(()=>{const studio=${studio.toString()},expose=(${expose.toString()}),paint=${renderer},shot=${encode(shot)};
 const canvas=document.getElementById("motion-take"),images={},slots=${encode(entries.map(x=>x[0]))};
 let position=0;
 ${drawScene}
 for(const key of slots){
  const el=images[key]=document.getElementById("stock-"+key);
  for(const event of ["loadeddata","load","seeked"])el.addEventListener(event,show);
 }
 ${entries.some(([,s])=>/\.(?:mp4|mov|webm|m4v)$/i.test(s))?"\n // A headless render decodes the original files into exact stills beside their video tags.\n // Read those decoded frames on the second seek, when the renderer has finished decoding.\n // Normal playback and editor scrubbing keep the live videos.\n const mediaKeys=slots.map(key=>[key,images[key]]).filter(([,el])=>el.tagName==='VIDEO');\n if(mediaKeys.length)window.addEventListener('hf-seek',()=>{\n  let decoded=false;\n  for(const [key,el]of mediaKeys){\n   const img=el.nextElementSibling;\n   if(img?.classList.contains('__render_frame__')&&img.complete&&img.naturalWidth){\n    images[key]=img;\n    decoded=true;\n   }else images[key]=el;\n  }\n  if(decoded)show();\n });\n\n":""}
 canvas.refreshFrame=show;
 canvas.setMaterial=selection=>{if(selection){Object.assign(shot,selection);show()}};
 const clock={get s(){return position},set s(p){position=p;show()}};
 show();if(document.fonts)document.fonts.ready.then(show);
 tl.to(clock,{s:shot.length,ease:"none",duration:shot.length},0);})();`;
 return {html,css,js,sceneScript,wrapContent:true,noAutocentre:true,duration:length,directed:true,shot,entries,paint,draw:(canvas,time,images)=>expose(canvas,shot,paint,time,images)};
}

// The gallery may display a demo. An authored shot starts with empty copy.
// Keep these checks outside the serialized renderer.
const present = value => ['string', 'number'].includes(typeof value) && String(value).trim() !== '';
const finite = value => present(value) && Number.isFinite(Number(value));
const options = new Set(['background','focus','focusX','focusY','cueSeconds','treatment','fit','detail']);
export function hasContent(data = {}) {
  return Object.keys(data).some(key => !options.has(key));
}
export function bind(ctx, defaults, template) {
  const input = ctx.data || {};
  const supplied = template.slots.some(slot => ctx.images?.[slot]) ||
    ((template.slots.includes('hero') || template.slots.includes('back')) && (ctx.media || ctx.poster));
  const fail = message => { throw new Error(template.name + ': ' + message); };
  if (!surfaces.includes(input.background ?? 'auto')) fail('Unknown background. See --schema for available surfaces.');
  if (Array.isArray(input) || typeof input !== 'object') fail('Use a JSON object for the shot.');
  if (!hasContent(input) && !supplied && !ctx.authored) return {...defaults, ...input};
  const d = {};
  for (const [key, value] of Object.entries(defaults)) {
    d[key] = options.has(key) ? value : Array.isArray(value) ? [] : key === 'highlight' ? -1 : '';
    if (Object.hasOwn(input,key)) d[key] = input[key];
  }
  for (const key of template.required) {
    const value = key.split('.').reduce((obj, field) => obj?.[field], d);
    if (!(Array.isArray(value) ? value.length : present(value))) fail('Supply ' + key + ' from the source.');
  }
  for (const key of ['focusX','focusY']) {
    if (key in d && (!finite(d[key]) || d[key] < 0 || d[key] > 1)) fail(key + ' must lie between 0 and 1.');
  }
  for (const [field, [min,max]] of Object.entries(template.counts || {})) {
    if (!Array.isArray(d[field]) || d[field].length < min || d[field].length > max)
      fail('Use ' + min + ' to ' + max + ' entries for ' + field + '.');
  }
  switch (template.kind) {
    case 'timings': {
      if (![d.leftSec,d.rightSec].every(n => finite(n) && n >= 0)) fail('Both elapsed times must be nonnegative numbers.');
      d.leftUnit = input.leftUnit ?? input.rightUnit ?? 's';
      d.rightUnit = input.rightUnit ?? input.leftUnit ?? 's';
      if (d.focus?.length && (d.focus.length !== 2 || !Array.isArray(d.focus) ||
          d.focus.some(a => !Array.isArray(a) || a.length !== 2 || a.some(n => !Number.isFinite(n) || n < 0 || n > 1))))
        fail('Use two normalized [x,y] focus pairs.');
      break;
    }
    case 'list':
      if (d.items.some(x => !present(x?.text))) fail('Each item needs text.');
      break;
    case 'balance':
      if (!d.posItems.length && !d.negItems.length) fail('Supply posItems or negItems.');
      if ([...d.posItems,...d.negItems].some(r => !present(r?.name) || !finite(r?.val))) fail('Each row needs a name and a numeric val.');
      if (d.posItems.some(row => row.val < 0)) fail('Place negative values in negItems.');
      break;
    case 'hero':
      if (!['auto','contain','cover'].includes(d.fit)) fail('Use auto, contain or cover for fit.');
      if (d.specs.some(x => !present(x?.val))) fail('Each supporting spec needs val.');
      if (present(d.startValue) && !finite(String(d.startValue).replaceAll(',',''))) fail('Supply a numeric startValue or leave it out.');
      break;
    case 'tracks': {
      const hasShots = ['rough','canopy','building'].map((k,i) => !!(ctx.images?.[k] || ctx.images?.['shot'+(i+1)]));
      if (!Array.isArray(d.paths) || (d.paths.length && d.paths.length !== 3)) fail('Provide three path records or omit paths.');
      const legacy = ['roughLabel','volumeLabel','bounceLabel'].every(k=>present(d[k])) && !hasShots.some(Boolean);
      if (!legacy && hasShots.some((yes,i)=>!yes && !d.paths[i]?.paths?.length))
        fail('Supply each of the three shots with media or an authored path.');
      break;
    }
    case 'layers':
      if (d.parts.some(x => !present(x?.name))) fail('Give each layer its own name.');
      break;
    case 'chapter':
      if (d.lines.some(x => !present(x))) fail('Give each title line its own text.');
      if (!Number.isInteger(d.highlight) || d.highlight < -1 || d.highlight >= d.lines.length) fail('Use a zero-based line index or omit highlight.');
      break;
    case 'shares': {
      const weights=d.segments.map(r=>r?.pct ?? (finite(r?.cells) ? Number(r.cells)/2 : null));
      if (d.segments.some(x => !present(x?.label)) || weights.some(n => !finite(n) || n < 0) ||
          weights.reduce((s,n)=>s+Number(n),0) > 100.000001)
        fail('Each category needs a label and a nonnegative pct. The total cannot exceed 100%.');
      break;
    }
    case 'ratio':
      if (!Array.isArray(d.magnitudes) || (d.magnitudes.length &&
          (d.magnitudes.length !== 2 || !d.magnitudes.every(x=>Number.isFinite(x) && x>=0))))
        fail('Use two numeric magnitudes in the same units, or omit magnitudes.');
      if (!d.magnitudes.length && [d.topVal,d.botVal].some(x => !/[0-9]/.test(x)))
        fail('Provide magnitudes for nonnumeric display values.');
      break;
  }
  return d;
}
