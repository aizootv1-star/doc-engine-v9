import { makeGrade, setFor, surfaces, studio, expose } from './effects/_editorial.mjs';
import { themes, resolveStyleId } from './themes-16.mjs';

export { surfaces };
// The original editor may choose any surface. These automatic choices follow the geometry of the individual shots.
const guides={
  grid:[
    1,3,6,11,15,21,27,29,31,34,37,38,39,45,46,49,50,51,55,56,58,60,63,65,
    68,74,77,81,83,84,91,95,96,99,103,105,106,107,110,114,116,121,125,129,
    134,135,137,139,140,145,147,154,156,159,162,165,168,172,177,181,182,184,
    190,193,195,196,200,203,207,211,216,217,218,222,224,227,230,234,242,246,
    251,254,256,259,265,270,272,273,277,279,280,281,284,285,288,290,291,293,
    295,298,301,302,305,306,310,312,314,315,317,318,320,321,324,325,327,330,
    334,335,338,343,346,347,351,354,359,361,364,368,371,374,379,382,384,385,389,
    391,396,399,402,404,411,414,418,420,425,426,429,431,432,434,438,440,444,
    446,448,452,455,459,462,465,468,470,473,476,480,483,486,489,495
  ],
  draft:[4,8,13,32,66,75,126,138,149,167,171,180,199,204,214,233,247,274,304,307,311,313,316,319,352,388,401,430,435,458],
  dots:[9,18,23,36,40,59,62,69,78,82,85,90,100,109,112,119,122,127,143,161,169,176,186,194,206,226,228,238,244,245,252,263,268,271,278,282,289,294,296,303,308,329,349,360,378,381,393,398,409,416,422,433,443,475,482],
  glass:[2,5,12,16,17,20,25,28,41,42,57,70,79,80,87,92,98,104,115,128,130,150,152,164,175,188,201,213,219,231,264,266,283,286,309,322,326,345,353,363,369,392,405,407,410,417,424,441,463,478,487],
  plain:[14,30,48,53,61,64,67,71,93,108,113,124,131,141,146,153,158,174,185,191,212,225,235,239,241,253,261,267,276,287,300,323,342,355,358,375,380,386,395,406,413,421,423,436,445,449,457,464,471,472,474,484,488],
  stage:[26,111,123,183,198,221,232,257,344,383,390,403,415,461,481]
};
const surfacesById = new Map(Object.entries(guides).flatMap(([kind,ids])=>ids.map(id=>[id,kind])));
function setInStudio(profile,s){
 const id=profile.id,choice=surfacesById.get(id);
 if(profile.frame==='face'&&id!==335)return;
 if(profile.frame==='canvas')return;
 if(!choice){
  // Avoid cloth crosshatching and notebook punch marks under glass.
  const mat=profile.set?.split('/')[s.mode==='light'?1:0]||profile.set?.split('/')[0];
  if(s.stock==='opal'&&['linen','metal','paper'].includes(mat)){
   if(profile.role==='archive')return 'plain';
   return ['contact','montage'].includes(profile.role)?'glass':'dots';
  }
  return
 }
 if(choice==='grid'||choice==='draft'){
  if(['line','pulp','wood','foil'].includes(s.stock)&&choice==='grid'&&['sequence','archive','contact','montage','dialogue'].includes(profile.role))return;
  return choice;
 }
 if(choice==='plain'&&['lattice','mat','truss','clay'].includes(s.stock)&&['readout','plot','plan','proportion'].includes(profile.role))return 'grid';
 if(choice==='glass'&&s.surfaceMode!=='frost'&&s.stock!=='pulse')return;
 if(choice==='stage'&&s.mode==='light'&&id===344)return 'grid';
 return choice;
}

export function chooseSurface(profile,style,requested='auto') {
  if (!surfaces.includes(requested)) throw new Error('Unknown background "'+requested+'". Choose '+surfaces.join(', ')+'.');
  if (requested !== 'auto') return requested;
  const s=themes[resolveStyleId(style)];
  const chosen=setInStudio(profile,s);
  if(chosen)return chosen;
  const {role,frame,base,alternate}=profile;
  if(profile.frame==='canvas'&&(!profile.set||!['pitch-neon-lime','frosted-white'].includes(s.id)))return setFor(role,s.stock);
 if(profile.set){const [night,day]=profile.set.split('/');return s.mode==='light'&&day?day:night}
  const technical=['mat','truss','lattice','ice','clay'].includes(s.stock);
  const stock=['line','pulp','print','wood','foil'].includes(s.stock);
  const simple=['pulse','voltage','line'].includes(s.stock);
   if(frame==='face')return 'plain';
  if(frame==='mark')return simple?'plain':technical?'dots':stock?'linen':s.ground;
  if(frame==='type')return s.stock==='pulse'?'plain':stock?alternate:technical?'grid':s.ground;
  if(frame==='sheet')return s.stock==='print'||s.stock==='truss'?'print':s.stock==='wood'?'linen':s.stock==='lattice'?'grid':'paper';
  if(frame==='gallery')return technical?'grid':s.stock==='opal'?'glass':stock?'linen':'plain';
  if(frame==='rail')return technical?alternate:stock?'rules':s.stock==='alloy'?'metal':s.stock==='opal'?'glass':base;
  if(frame==='open')return stock?'rules':technical?'grid':s.stock==='opal'?'glass':s.stock==='beam'?'contour':base;
  if(frame==='diagram')return stock?'paper':s.stock==='alloy'?'metal':s.stock==='glass'||s.stock==='opal'?'dots':base;
  if(frame==='object')return technical?'draft':s.stock==='alloy'?'metal':s.stock==='wood'?'linen':'stage';
  if(frame==='window')return stock?'paper':technical?alternate:simple?(role==='editor'?'dots':'plain'):s.ground;
  return base||'plain';
}
const encode=x=>JSON.stringify(x).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const opt=(id,s)=>s.includes(id);
function treatment(p,t,v) {
 const press=t.surfaceMode==='press',fog=t.surfaceMode==='frost',dark=t.mode==='dark';
 const {id,frame,role}=p;
 const quiet=['rail','open','sheet','diagram','gallery'].includes(frame);
 const open=['rail','open'].includes(frame);
 const soft=['window','object','face','mark'].includes(frame);
 const broad=['type','mark'].includes(frame);
 const tight=v&&['rail','open','diagram','window'].includes(frame);
 const heavy=t.weight+(broad?28:open?8:quiet?-8:-12);
 const slant=['pulse','voltage','truss','beam'].includes(t.stock);
 const ink=dark?'#f7f9fb':'#142139';
 const side=dark?'rgba(255,255,255,.18)':'rgba(17,26,42,.19)';
 const lift=press?'0 5px 0 color-mix(in srgb,var(--ink) 7%,transparent)':'0 8px 14px -9px '+(dark?'#0009':'#12233c27')+',0 34px 58px -30px '+(dark?'#000b':'#12233c35');
 const code=`
:root{--motion-key:var(--accent);--motion-rim:${t.rim};--motion-ink:var(--canvas-ink);--motion-weight:${heavy};--motion-radius:${t.radius};--motion-inner-radius:${press?4:fog?16:8}px;--edge:${side};--motion-lift:${lift};--motion-specular:${dark?'rgba(255,255,255,.17)':'rgba(255,255,255,.96)'};}
#cm-backdrop,.motion-backdrop{position:absolute;inset:0;overflow:hidden;pointer-events:none;isolation:isolate;background:var(--bg);z-index:0}
#cm-backdrop canvas,.motion-backdrop canvas{width:100%;height:100%;display:block;position:absolute;inset:0}
#cm-stage #cm-vignette{display:none}
#cm-stage #cm-grain{opacity:${press?.19:.115};mix-blend-mode:soft-light;pointer-events:none}
#cm-stage .lm-root{
 --lm-canvas-acc:var(--accent);--lm-card-acc:var(--accent);--lm-muted:var(--muted);
 --lm-faint:color-mix(in srgb,var(--ink) 59%,var(--bg));
 --lm-line:var(--rule);--lm-blur:${open||quiet?'0px':t.blur};
 --lm-panel-bg:${fog?'var(--glass)':'var(--surface)'};--lm-panel-sub-bg:var(--surface-2);
 --lm-panel-border:var(--border);--lm-panel-radius:var(--motion-radius);--lm-panel-shadow:${quiet?'none':'var(--shadow)'};
 --lm-card-bg:${fog?'var(--glass-strong)':'var(--surface-2)'};--lm-card-radius:var(--motion-inner-radius);--lm-card-shadow:${quiet?'none':'var(--shadow)'};
 --lm-pill-bg:var(--surface);--lm-pill-border:var(--border);--lm-pill-shadow:none;
 --lm-logo-bg:var(--surface-2);--lm-logo-border:var(--border);--lm-logo-shadow:none;
 --lm-ib-bg:color-mix(in srgb,var(--ink) 10%,var(--surface));--lm-ib-border:1px solid var(--rule);--lm-ib-ink:var(--ink);
 --lm-t1:var(--accent);--lm-t2:color-mix(in srgb,var(--accent) 32%,var(--accent-2));--lm-t3:color-mix(in srgb,var(--accent-2) 75%,var(--ink));--lm-t4:color-mix(in srgb,var(--ink) 71%,var(--bg));--lm-t5:color-mix(in srgb,var(--ink) 55%,var(--bg));
 color:var(--canvas-ink);font-family:var(--font),sans-serif;font-kerning:normal;font-optical-sizing:auto;font-synthesis:none;
}
#cm-stage .lm-root :is([class$="-ambient"],[class*="-ambient "],.dp-bloom,.bg-hero-glow,.nf-ambient){visibility:hidden!important}
#cm-stage .lm-root .lm-h1,#cm-stage .lm-root .display{
 font-family:var(--display),var(--font),sans-serif!important;font-weight:500!important;font-synthesis:none;letter-spacing:-.006em!important;text-wrap:balance;word-break:normal;line-height:1.12;
}
#cm-stage .lm-root .lm-h1 :is(.lm-w,.lm-acc){font-family:inherit;font-synthesis:none;font-style:normal}
#cm-stage .lm-root .lm-h1:is([class$="-head"],[class*="-title"]){font-size-adjust:none} 
#cm-stage .lm-root :is(.lm-h1,.display) :is(.lm-num,[data-counter]){font-family:var(--font),sans-serif!important;font-variant-numeric:tabular-nums
}
#cm-stage .lm-root .lm-num{font-family:var(--font),sans-serif!important;font-weight:${open?835:785}!important;font-variant-numeric:tabular-nums lining-nums;letter-spacing:${tight?'-.041em':'-.048em'}!important;font-feature-settings:"tnum" 1,"kern" 1}
#cm-stage .lm-root .lm-h1 .lm-w{font-weight:inherit;letter-spacing:inherit}
#cm-stage .lm-root .lm-acc{color:var(--accent)}
#cm-stage .lm-root .lm-pill,#cm-stage .lm-root .lm-cta{border-radius:${soft?13:4}px;font-weight:730;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}
#cm-stage .lm-root .lm-pill::after,#cm-stage .lm-root .lm-cta::after{content:none}
#cm-stage .lm-root .lm-cta,#cm-stage .lm-root .lm-jewel{background:var(--accent);color:var(--accent-ink);border-color:transparent;box-shadow:inset 0 1px 0 var(--motion-specular)}
#cm-stage .lm-root .lm-jewel{border-radius:${press?3:7}px}
#cm-stage .lm-root .lm-ib{border-radius:${press?3:9}px}
#cm-stage .lm-root :is(img,video){image-rendering:auto}
#cm-stage .lm-root :is(.lm-phone-scr,.lm-phone-screen){isolation:isolate}
#cm-stage .lm-root .lm-phone{box-shadow:0 0 0 1px var(--edge),inset 0 1px 2px var(--motion-specular),var(--motion-lift)}
#cm-stage .lm-root :is(.bm-presenter video,video[data-image-slot],img[data-image-slot]){filter:none}
#cm-stage .lm-root :is([class$="-track"],[class$="-track"]>i){border-radius:${open?2:5}px}
#cm-stage .lm-root .lm-pill:has(>.lm-pill-txt){padding:0 18px;gap:9px;min-height:42px;line-height:1.08;border-radius:4px;letter-spacing:.018em}
#cm-stage .lm-root .lm-pill>.lm-pill-txt{font-size:1.015em;font-weight:795}
html[lang^=zh] #cm-stage .lm-root :is(.display,.lm-h1,.lm-h1 .lm-w){font-weight:740!important;letter-spacing:-.015em!important;line-break:strict;word-break:normal}
`;
 let detail='';
 if(!soft)detail+=`
#cm-stage .lm-root .lm-pill:has(.lm-pill-txt){background:var(--accent);color:var(--accent-ink);border-color:transparent;clip-path:${slant?'polygon(9px 0,100% 0,calc(100% - 9px) 100%,0% 100%)':'none'};}
#cm-stage .lm-root .lm-pill:has(.lm-pill-txt) :is(.lm-jewel,.lm-acc){color:var(--accent-ink);background:none;box-shadow:none}
`;
 if(open)detail+=`
#cm-stage .lm-root>.lm-panel:not([class*="is-"]):not([class*="photo"]):not([class*="phone"]):not([class*="callout"]),
#cm-stage .lm-root .lm-panel:has([class$="-track"]):not([class*="is-"]):not([class*="card-"]) {background:transparent;border-color:transparent;box-shadow:none;backdrop-filter:none}
#cm-stage .lm-root :is(.lm-card,.lm-panel)[class$="-row"]:not([class*="is-"]){border-color:transparent;border-bottom-color:var(--rule);border-radius:0;background:transparent}
#cm-stage .lm-root [class$="-track"]:not([class*="thumb"]){box-shadow:inset 0 0 0 1px var(--rule)}
#cm-stage .lm-root [class$="-track"]>[class$="-fill"]{box-shadow:inset 0 1.5px 0 var(--motion-specular)}
#cm-stage .lm-root .lm-num:is([class$="-val"],[class$="-number"],[class$="-num"]){font-variant-numeric:tabular-nums;font-weight:825!important}
`;
 if(frame==='gallery')detail+=`
#cm-stage .lm-root .lm-panel:has([data-image-slot]){border-color:var(--edge);box-shadow:var(--motion-lift);border-radius:var(--motion-inner-radius)}
#cm-stage .lm-root .lm-card:has(img){border-width:1px}
`;
 if(frame==='sheet')detail+=`
#cm-stage .lm-root .lm-panel{border-radius:${press?3:8}px;box-shadow:0 2px 3px ${dark?'#0006':'#0c152615'},var(--motion-lift)}
#cm-stage .lm-root :is([class$="-source"],[class$="-author"],[class$="-kicker"],[class$="-meta"]){font-family:var(--mono),monospace;font-weight:600;letter-spacing:.024em}
#cm-stage .lm-root .lm-panel :is([class$="-quote"],[class$="-excerpt"],[class$="-passage"]){font-weight:650;letter-spacing:-.025em;text-wrap:balance}
`;
 if(frame==='diagram')detail+=`
#cm-stage .lm-root .lm-panel:not(.is-acc){box-shadow:0 4px 0 color-mix(in srgb,var(--ink) 7%,transparent),0 7px 10px -10px var(--ink)}
#cm-stage .lm-root [class$="-node"]{border-radius:var(--motion-inner-radius)}
#cm-stage .lm-root .lm-card:not(.is-acc) .lm-ib{color:var(--accent)}
`;
 if(frame==='type')detail+=`
#cm-stage .lm-root .lm-h1{letter-spacing:-.009em!important}
#cm-stage .lm-root .lm-h1 .lm-acc{font-style:normal;font-synthesis:none}
`;
 // Glass is carried by discrete foreground objects. Avoid filtering live footage, chart tracks, text or parent scenes.
 if(fog)detail+=`
#cm-stage .lm-root{
 --lm-blur:22px;--lm-panel-border:1.4px solid var(--glass-border);
 --motion-inner-radius:${open?12:23}px;
 --lm-card-radius:var(--motion-inner-radius);
 --lm-panel-shadow:var(--shadow),inset 0 -1.5px 0 var(--glass-edge);
 --lm-card-shadow:var(--lm-panel-shadow);
 --lm-pill-shadow:inset 0 1px var(--motion-specular),0 3px 9px -4px color-mix(in srgb,var(--ink) 14%,transparent);
}
#cm-stage .lm-root .lm-cta:not(.is-flat){box-shadow:inset 0 2px 1px var(--motion-specular),inset 0 -1.5px #0002,0 13px 26px -15px color-mix(in srgb,var(--accent) 55%,transparent);border-radius:15px}
#cm-stage .lm-root .lm-card:not(.is-acc,[class$="-row"],[class*="flat"],[class*="photo"],:has(img,video)){
 border-color:var(--glass-border);border-radius:var(--motion-inner-radius);
 background-color:var(--glass);backdrop-filter:blur(21px) saturate(120%);
 box-shadow:var(--shadow),inset 1.5px 1.5px 0 var(--motion-specular),inset 0 -1px var(--glass-edge)
}
#cm-stage .lm-root .lm-ib{border-radius:14px;box-shadow:inset 0 1.5px 0 var(--motion-specular)}
`;
 if(fog&&!open&&!['sheet','rail','diagram','face'].includes(frame))detail+=`
#cm-stage .lm-root .lm-panel:not(.is-acc,[class*="photo"],[class*="phone"],[class$="-row"],:has(img,video)){
 border:1px solid var(--glass-border);border-radius:var(--motion-inner-radius);background-color:var(--glass);
 box-shadow:var(--shadow),inset 1px 1.5px 0 var(--motion-specular),inset 0 -1px var(--glass-edge);
 backdrop-filter:blur(24px) saturate(118%);
}
`;
 return code+detail+(p.css||'')+(v?(p.tallCSS||''):'');
}

function installSet(settings,paintSet){
 const {profile,surface,grade,ratio,vertical,width,height,lighting}=settings;
 const node=document.getElementById('cm-backdrop')||document.querySelector('.motion-backdrop');
 const original=document.getElementById('motion-take');
 const body=document.documentElement;
 const status=window.__motionStyle={...settings,background:surface};
 const api=window.__bsMotion,driver=window.__timelines?.[api?.slug];
 const duration=api?.duration||driver?.duration()||6;
 const points=[0,.20,.52,.80,1].map(x=>x*duration);
 body.dataset.exposure=grade.dark?'night':'day';
 const reveal=profile.id===343?document.getElementById('plate-grid'):null;
 const reel=profile.id===344?document.getElementById('reel'):null;
 const segments=reel?[...reel.querySelectorAll('.seg')]:[];
 let draw=null,time=0;
 const tick=s=>{
  time=s;
  if(draw)draw(s);
  if(reel){
   const center=(442-(parseFloat(gsap.getProperty(reel,'y'))||0))/220;
   segments.forEach((card,i)=>{
    const proximity=Math.max(0,1-Math.abs(center-i));
    card.style.setProperty('--contact',proximity.toFixed(4));
   });
  }
 };
 const apply=option=>{
  const selected=option==='auto'?surface:option;
  if(selected!=='landscape'&&selected!=='studio'&&!settings.allowed.includes(selected))throw Error('Unknown surface: '+selected);
  body.dataset.background=selected;
  status.background=selected;
  if(original?.setMaterial){original.setMaterial({surface:selected,lighting});return}
  if(!node||!paintSet)return;
  draw=null;
  node.setAttribute('aria-hidden','true');node.replaceChildren();reveal?.replaceChildren();
  if(selected==='plain')return;
  const c=document.createElement('canvas');
  c.width=Math.round(width*ratio);c.height=Math.round(height*ratio);
  const plate={kind:profile.role,surface:selected,grade,portrait:vertical,data:{},points,lighting,backplate:true};
  const echo=reveal?c.cloneNode(false):null;
  if(echo)reveal.append(echo);
  node.append(c);
  const active=['grid','draft','stage','glass','dots','rules','contour','metal'].includes(selected);
  let last=-1;
  draw=s=>{
   if(last===s||(!active&&last>=0))return;
   last=s;
   paintSet(c,plate,()=>{},s);
   if(echo)echo.getContext('2d').drawImage(c,0,0);
  };
  tick(time);
 };
 apply(surface);
 window.__motionSet=apply;
 // A setter also runs on a silent GSAP seek, unlike an onUpdate callback.
 if(driver&&!original&&(node||reel)){
  const control={get seconds(){return time},set seconds(s){tick(s)}};
  driver.to(control,{seconds:duration,duration:driver.duration()||duration,ease:'none',lazy:false},0);
 }
}
export function gradeScene({profile,style,background,vertical,width,height,scale,custom={},painted=false,external=false,sceneSurface}){
 const s=themes[resolveStyleId(style)],t={...s,...custom};
 const grade=makeGrade(t.id,custom);
 const surface=sceneSurface??chooseSurface(profile,t.id,background||'auto');
 const mark=profile.light||{};
 const lighting={axis:vertical?mark.tall:mark.wide,cue:mark.cue,span:mark.span,action:mark.action};
 const settings={lighting,style:t.id,profile:{id:profile.id,role:profile.role,portrait:profile.portrait},allowed:surfaces,surface,grade,vertical,ratio:scale,width,height};
 const css=external||painted?'':treatment(profile,t,vertical);
 const painter=painted?'null':'('+expose.toString()+')';
 const script=`(()=>{const studio=${painted?'null':studio.toString()};(${installSet.toString()})(${encode(settings)},${painter});})();`;
 return {css,script,surface,settings};
}

