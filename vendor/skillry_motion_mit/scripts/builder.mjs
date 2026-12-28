import { toneFor } from './tone.mjs';
import {displayProject} from './display-copy.mjs';
import {localizeType} from './local-type.mjs';
import {checkContent} from './content.mjs';
import {statSync} from 'node:fs';
import { gradeScene, chooseSurface } from './art-direction.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  STYLES_16, themes, DEFAULT_STYLE, resolveStyleId, themeCSS,
  aspects, resolutions, safeAreas, backdropHTML, backdropJS
} from './themes-16.mjs';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sha = data => crypto.createHash('sha256').update(data).digest('hex');

export const DUSTIN_LOOKS = {
  landscape: [
    { tag: 'dustin_land_1', focus: { x: 0.50, y: 0.28 }, width: 1920, height: 1080 },
    { tag: 'dustin_land_2', focus: { x: 0.50, y: 0.30 }, width: 1920, height: 1080 },
    { tag: 'dustin_land_3', focus: { x: 0.51, y: 0.30 }, width: 1920, height: 1080 },
  ],
  portrait: [
    { tag: 'dustin_port_1', focus: { x: 0.51, y: 0.48 }, width: 1080, height: 1920 },
    { tag: 'dustin_port_2', focus: { x: 0.50, y: 0.36 }, width: 1080, height: 1920 },
    { tag: 'dustin_port_3', focus: { x: 0.54, y: 0.35 }, width: 1080, height: 1920 },
  ],
};

export function pickDustinLook({ aspect = '16:9', style = DEFAULT_STYLE, variantIdx = 0 }) {
  const isPort = aspect === '9:16' || aspect === '3:4';
  const pool = isPort ? DUSTIN_LOOKS.portrait : DUSTIN_LOOKS.landscape;
  const s = themes[resolveStyleId(style)];
  // Dark/warm styles default nicely to studio dark looks (land_3 / port_1), light styles to bright looks (land_1 / port_3)
  if (variantIdx > 0) return pool[variantIdx % pool.length];
  if (s.mode === 'dark') return isPort ? pool[0] : pool[2];
  if (s.mode === 'mixed') return isPort ? pool[1] : pool[1];
  return isPort ? pool[2] : pool[0];
}

const sizeCache = new Map();
function probeSize(file) {
  let stat;
  try {stat=statSync(file)} catch {return null}
  const k=stat.mtimeMs+'|'+stat.size+'|'+stat.ino;
  if(sizeCache.get(file)?.key===k)return {...sizeCache.get(file).frame};
  const frame = probeDimensions(file);
  if(frame)sizeCache.set(file,{key:k,frame:{...frame}});
  if(sizeCache.size>128)sizeCache.delete(sizeCache.keys().next().value);
  return frame;
}
function probeDimensions(file) {
  const run = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation:stream_tags=rotate', '-of', 'json', file], { encoding: 'utf8' });
  if (run.status !== 0) return null;
  try {
    const s = JSON.parse(run.stdout).streams?.[0];
    if (!s?.width) return null;
    const r = Math.abs(Number(s.tags?.rotate ?? s.side_data_list?.[0]?.rotation ?? 0)) % 180;
    return r === 90 ? { width: s.height, height: s.width } : { width: s.width, height: s.height };
  } catch { return null; }
}

export function framing(size, focus, w, h, { x = 0.5, y = 0.42, zoom = 1 } = {}) {
  if (!size) return '50% 35%';
  const s = Math.max(w / size.width, h / size.height) * zoom;
  const sw = size.width * s, sh = size.height * s;
  const axis = (scaled, box, f, t) => scaled - box < 1 ? 50 : Math.min(100, Math.max(0, (scaled * f - t * box) / (scaled - box) * 100));
  return `${axis(sw, w, focus.x, x).toFixed(1)}% ${axis(sh, h, focus.y, y).toFixed(1)}%`;
}

// Auto-fit v3: measure the content's union box across the whole animation (after fonts/images load),
// then scale it into the safe frame (side margins + top + subtitle zone) and centre it on BOTH axes.
// Fixes v2 bugs: only Y was centred (content hugged the left edge), measurement ran before fonts loaded,
// and off-canvas boxes were clamped away so overflow never shrank the layout.
function centreScript(width, height, safe) {
  return `window.__bsReady=(async()=>{const root=document.getElementById('cm-content'),stage=document.getElementById('cm-stage');if(!root||!stage||root.dataset.noAutocentre==='1')return;
try{await document.fonts.ready;}catch(e){}
await Promise.all([...root.querySelectorAll('img')].map(im=>im.complete?0:new Promise(r=>{im.onload=im.onerror=r;setTimeout(r,2500);})));
const W=${width},H=${height},side=${safe.side ?? 64},top=${safe.top},bottom=H-${safe.bottom};root.style.transform='';
const s=stage.getBoundingClientRect(),k=s.height/H;let t=Infinity,b=-Infinity,l=Infinity,r=-Infinity;
const box=el=>{const q=el.getBoundingClientRect();return {x0:(q.left-s.left)/k,x1:(q.right-s.left)/k,y0:(q.top-s.top)/k,y1:(q.bottom-s.top)/k};};
const clip=(el,q)=>{for(let a=el.parentElement;a&&a!==root;a=a.parentElement){const cs=getComputedStyle(a);if(cs.overflow!=='visible'||cs.overflowX!=='visible'||cs.overflowY!=='visible'){const c=box(a);q={x0:Math.max(q.x0,c.x0),x1:Math.min(q.x1,c.x1),y0:Math.max(q.y0,c.y0),y1:Math.min(q.y1,c.y1)};}}return q;};
const op=el=>{let o=1;for(let a=el;a&&a!==root;a=a.parentElement){const cs=getComputedStyle(a);if(cs.display==='none'||cs.visibility==='hidden')return 0;o*=+cs.opacity;}return o;};
const visit=el=>{const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden')return;const leaf=['svg','img','video','canvas'].includes(el.tagName.toLowerCase())||!el.children.length;
if(!leaf){for(const c of el.children)visit(c);return;}if(op(el)<.05)return;const q=clip(el,box(el));
if(q.x1-q.x0<1||q.y1-q.y0<1||(q.x1-q.x0)*(q.y1-q.y0)>W*H*.78)return;t=Math.min(t,q.y0);b=Math.max(b,q.y1);l=Math.min(l,q.x0);r=Math.max(r,q.x1);};
for(const p of [.3,.45,.6,.75,.9,1]){tl.progress(p,true);for(const c of root.children)visit(c);}tl.progress(0,true);if(!isFinite(t))return;
const availH=bottom-top,availW=W-2*side,cw=r-l,ch=b-t;
const scale=Math.max(0.55,Math.min(1.45,availH*.9/ch,availW/cw)),cx=(l+r)/2,cy=(t+b)/2;
const dx=W/2-cx,dy=(top+bottom)/2-cy;
if(Math.abs(dx)<6&&Math.abs(dy)<6&&Math.abs(scale-1)<0.03)return;
root.style.transformOrigin=cx.toFixed(1)+'px '+cy.toFixed(1)+'px';
root.style.transform='translate('+dx.toFixed(1)+'px,'+dy.toFixed(1)+'px)'+(Math.abs(scale-1)>=0.03?' scale('+scale.toFixed(3)+')':'');
root.dataset.autofit=JSON.stringify({scale:+scale.toFixed(3),dx:+dx.toFixed(1),dy:+dy.toFixed(1)});})();`;
}

const hasChinese = value => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(JSON.stringify(value ?? ''));

export async function createComposition({
  effect, out, assets, style = DEFAULT_STYLE, data = {}, media, poster,
  matte, mattePoster,
  images = {}, clips = {}, overrides = {}, fontFile, zhFont = 'noto-sans-sc',
  aspect = '16:9', resolution = '1080p', focus, linkAssets = false, targetDuration = null, authored = false,
  background = null, finish = true
}) {
  if (!aspects[aspect]) throw new Error(`Unknown --aspect ${aspect}. Choose ${Object.keys(aspects).join(', ')}.`);
  if (!resolutions[resolution]) throw new Error(`Unknown --resolution ${resolution}. Choose ${Object.keys(resolutions).join(', ')}.`);
  const styleId = resolveStyleId(style);
  const selected = themes[styleId];
  const profile = effect.design || {role:'type',frame:'type',base:'plain',alternate:'contour'};
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('Expected a content object.');
  if (background && effect.contract) data = {...data,background};
  if(authored){
    const local=checkContent(effect,data,images,{media,poster,matte,aspect});
    data=local.data;images=local.files;
    if (effect.contract && data.treatment==='classic') throw Error('Use the current motion action for creator content.');
  }
  const [baseWidth, baseHeight] = aspects[aspect];
  const scale = resolutions[resolution];
  const width = Math.round(baseWidth * scale);
  const height = Math.round(baseHeight * scale);
  const slug = effect.meta.slug;
  const resolved = path.resolve(out);
  await fs.mkdir(path.join(resolved, 'assets'), { recursive: true });

  const fontsDest = path.join(resolved, 'assets', 'fonts');
  if (linkAssets) {
    await fs.rm(fontsDest, { recursive: true, force: true });
    await fs.symlink(path.join(assets, 'fonts'), fontsDest);
    const gsapDest = path.join(resolved, 'assets', 'gsap.min.js');
    await fs.rm(gsapDest, { force: true });
    await fs.symlink(path.join(assets, 'gsap.min.js'), gsapDest);
    if (finish) { const g = path.join(resolved, 'assets', 'grain.png'); await fs.rm(g, { force: true }); await fs.symlink(path.join(assets, 'grain.png'), g); }
  } else {
    // Preview projects may have linked assets. Replace the links, not their source files.
    for (const dest of [fontsDest, path.join(resolved, 'assets', 'gsap.min.js')]) {
      const stat = await fs.lstat(dest).catch(e => { if (e.code !== 'ENOENT') throw e; });
      if (stat?.isSymbolicLink()) await fs.unlink(dest);
    }
    await fs.cp(path.join(assets, 'fonts'), fontsDest, { recursive: true });
    await fs.copyFile(path.join(assets, 'gsap.min.js'), path.join(resolved, 'assets', 'gsap.min.js'));
    if (finish) { const g = path.join(resolved, 'assets', 'grain.png'); await fs.rm(g, { force: true }); await fs.copyFile(path.join(assets, 'grain.png'), g); }
  }

  const bundledFontCSS = (await Promise.all(
    ['inter.css', 'noto-sans-sc.css', 'ibm-plex-mono.css'].map(async file =>
      (await fs.readFile(path.join(assets, 'fonts', file), 'utf8')).replace(/url\((?!data:)([^)]+)\)/g, 'url(assets/fonts/$1)')
    )
  )).join('\n');

  let mediaPath = '';
  if (media) {
    const ext = path.extname(media) || '.mp4';
    mediaPath = 'assets/presenter' + ext;
  }
  let posterPath = '';
  if (poster) {
    posterPath = 'assets/presenter-poster' + (path.extname(poster) || '.jpg');
  }
  let mattePath = '';
  if (matte) {
    mattePath = 'assets/presenter-matte' + (path.extname(matte) || '.webm');
  }
  let mattePosterPath = '';
  if (mattePoster) {
    mattePosterPath = 'assets/presenter-matte-poster' + (path.extname(mattePoster) || '.png');
  }

  const imagePaths = {};
  if(effect.sampleFrames) {
    const samples=await effect.sampleFrames({images,data,fs,path,spawnSync});
    for(const [key,bytes] of Object.entries(samples)){
      if(!/^frame[1-8]$/.test(key)||images[key])throw Error('Invalid sample target');
      imagePaths[key]='assets/'+key+'-sample.jpg';
      const target=path.join(resolved,imagePaths[key]);
      await fs.rm(target,{force:true});await fs.writeFile(target,bytes,{flag:'wx'});
    }
  }
  for (const [name, input] of Object.entries(images)) {
    if (!input) continue;
    if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(name))throw new Error('Invalid media slot name.');
    imagePaths[name] = `assets/${name}${path.extname(input)}`;
  }

  const useTemplate = effect.contract && data?.treatment !== 'classic';
  // A creator project never inherits sample copy: fields that were left out arrive empty. Settings keep their default.
  const blank = v => Array.isArray(v) ? [] : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)])) : typeof v === 'string' ? '' : v;
  const content = useTemplate ? data : { ...(authored ? blank(effect.defaults || {}) : effect.defaults || {}), ...data };
  const chinese = hasChinese(content);
  const cjkFallback = chinese ? ['PingFang SC', 'Noto Sans SC'] : ['PingFang SC', 'Noto Sans SC'];

  const [fx, fy] = String(focus || '0.5,0.32').split(',').map(Number);
  const mediaSize = media ? probeSize(media) : null;
  const presenterFocus = { x: fx, y: fy };

  const safe = safeAreas[aspect];
  const portraitCanvas = baseHeight > baseWidth;
  const presenterTop = portraitCanvas ? Math.round(baseHeight - safe.bottom - (aspect === '9:16' ? 540 : 420)) : null;
  const split = portraitCanvas ? { contentTop: safe.top, contentBottom: presenterTop - 24, presenterTop, presenterHeight: baseHeight - presenterTop } : null;

  const presenterTarget = (w, h, target = {}) => {
    if (target.y !== undefined || !portraitCanvas || w / h <= 0.95 || h > baseHeight * 0.66) return target;
    const sc = mediaSize ? Math.max(w / mediaSize.width, h / mediaSize.height) : 1;
    const mh = (mediaSize?.height ?? baseHeight) * sc;
    const top = baseHeight - h;
    const faceCentre = (top + baseHeight - safe.bottom) / 2 + 0.02 * mh;
    return { ...target, y: Math.min(0.6, Math.max(0.08, (faceCentre - top) / h)) };
  };

  const ctx = {
    data: content, supplied: data, authored,
    sceneAssets: true,
    media: mediaPath,
    poster: posterPath,
    matte: mattePath,
    mattePoster: mattePosterPath,
    images: imagePaths,
    imageSize: name => images[name] ? probeSize(images[name]) : null,
    esc,
    theme: { ...selected, ...overrides },
    style: styleId,
    aspect,
    width: baseWidth,
    height: baseHeight,
    portrait: portraitCanvas,
    safe,
    split,
    mediaSize,
    focus: presenterFocus,
    frame: (w, h, target) => framing(mediaSize, presenterFocus, w, h, presenterTarget(w, h, target)),
  };

  const result = effect.default({ ...ctx, targetDuration, motionResolution: scale, motionOverrides: overrides, motionSurface:useTemplate?chooseSurface(profile,styleId,background||data.background||'auto'):undefined });
  if (profile.tone && result?.html) {
    const tone = toneFor({ ...selected, ...overrides, id: styleId }, new Set(Array.from(result.html.matchAll(/\bid="([^"]+)"/g), m => m[1])));
    for (const part of ['html', 'css', 'js']) if (result[part]) result[part] = tone(result[part]);
  }
  if (result?.directed) finish = false;
  if (!result || !result.html || !result.js || !Number.isFinite(result.duration)) {
    throw new Error(`Invalid composition result from ${slug}`);
  }

  const look=gradeScene({profile,style:styleId,custom:overrides,background:background||(effect.contract?data.background:data.surface)||'auto',vertical:portraitCanvas,width:baseWidth,height:baseHeight,scale,painted:!!result.directed,sceneSurface:result.shot?.surface});
  const assetRefs = result.html + '\n' + (result.css || '') + '\n' + result.js;
  const placeAsset = async (src, relDest) => {
    const dest = path.join(resolved, relDest);
    await fs.rm(dest, { force: true });
    if (linkAssets) await fs.symlink(path.resolve(src), dest);
    else await fs.copyFile(src, dest);
  };
  if (media && assetRefs.includes(mediaPath)) await placeAsset(media, mediaPath);
  if (poster && assetRefs.includes(posterPath)) await placeAsset(poster, posterPath);
  if (matte && assetRefs.includes(mattePath)) await placeAsset(matte, mattePath);
  if (mattePoster && assetRefs.includes(mattePosterPath)) await placeAsset(mattePoster, mattePosterPath);
  for (const [name, relDest] of Object.entries(imagePaths)) {
    if (images[name] && assetRefs.includes(relDest)) await placeAsset(images[name], relDest);
  }

  // Fit the animation to the narration length: speed up to 1.6x when the beat is shorter, hold the settled
  // end state when it is longer (B-roll should rest on the result while the sentence finishes).
  const nativeDuration = result.duration;
  const finalDuration = Number.isFinite(+targetDuration) && +targetDuration > 0 ? Math.round(+targetDuration * 1000) / 1000 : nativeDuration;
  const rate = Math.min(1.6, Math.max(1, nativeDuration / finalDuration));
  // Finish layer (on by default; finish:false turns it off): what makes a clip read as edited video, not a web page.
  // A slow camera push that keeps going through the hold, film grain that changes every frame, and a soft
  // vignette. The push scales from the bottom of the safe frame, so nothing moves into the subtitle band.
  const finishJS = finish ? `const cam=document.getElementById('cm-camera');if(cam)m.fromTo(cam,{scale:1},{scale:${profile.frame==="face"||profile.frame==="window"?1.004:profile.frame==="gallery"?1.019:1.011},duration:${finalDuration},ease:'none'},0);const gr=document.getElementById('cm-grain');if(gr)m.to({},{duration:${finalDuration},ease:'none',onUpdate(){const f=Math.round(this.time()*30);gr.style.backgroundPosition=((f*83)%256)+'px '+((f*157)%256)+'px';}},0);` : '';
  const timelineExport = finalDuration === nativeDuration && !finish ? 'tl'
    : `(()=>{const m=gsap.timeline({paused:true});m.add(tl.tweenFromTo(0,${nativeDuration},{duration:${(nativeDuration / rate).toFixed(3)},ease:'none'}),0);m.set({},{},${finalDuration});${finishJS}return m;})()`;
  result.duration = finalDuration;

  const noAutocentre = result.noAutocentre ? ' data-no-autocentre="1"' : '';
  const darkStyle = selected.mode === 'dark';
  const finishCSS = finish ? `

.display{font-family:'Smiley Sans',var(--display),var(--font),sans-serif;font-weight:400;font-synthesis:none;letter-spacing:0;}
#cm-camera{position:absolute;inset:0;transform-origin:50% ${baseHeight - safe.bottom}px;will-change:transform;}
#cm-grain{position:absolute;inset:-2px;pointer-events:none;z-index:90;background-image:url(assets/grain.png);background-size:256px 256px;mix-blend-mode:soft-light;opacity:${darkStyle ? 0.5 : 0.42};}
` : '';
  // Footage placed in an image slot becomes a timed clip that runs for the whole composition.
  let slotTrack = 40;
  result.html = result.html.replace(/<video\b(?![^>]*\bdata-start=)([^>]*\bdata-image-slot=[^>]*)>/g,
    (m, attrs) => `<video data-start="0" data-duration="${finalDuration}" data-track-index="${slotTrack++}"${attrs}>`);
  // A repeated input can occupy several tracks. Give each placement a distinct render target.
  let placement=0;
  result.html=result.html.replace(/<video\b([^>]*)>/gi,(match,attrs)=>{
    let tags=attrs;
    if(!/\sid\s*=/i.test(tags))tags=' id="clip-slot-'+(++placement)+'"'+tags;
    if(!/\sdata-start\s*=/i.test(tags))tags+=' data-start="0"';
    if(!/\sdata-duration\s*=/i.test(tags))tags+=' data-duration="'+finalDuration+'"';
    if(!/\sdata-track-index\s*=/i.test(tags))tags+=' data-track-index="'+(slotTrack++)+'"';
    return '<video'+tags+'>';
  });
  const exposure = timeFootage(result.html,profile.clipOpen,clips,rate,finalDuration,!!matte);
  result.html = exposure.html;
  const inner = media && !result.wrapContent ? result.html : `<div id="cm-content"${noAutocentre}>${result.html}</div>`;
  const staged = finish ? `<div id="cm-camera">${inner}</div><div id="cm-grain"></div>` : inner;
  // Keep a complex renderer editable alongside the other local project assets.
  const sceneTag = result.sceneScript ? '<script src="assets/scene.js"></script>' : '';
  if (sceneTag) {
    const scriptPath = path.join(resolved, 'assets', 'scene.js');
    await fs.rm(scriptPath, { force: true });
    await fs.writeFile(scriptPath, result.sceneScript);
  }
  let html = `<!doctype html>
<html lang="${chinese ? 'zh-CN' : 'en'}" data-style="${styleId}" data-frame="${profile.frame}" data-scene="${profile.id}" data-ratio="${aspect}"><head><meta charset="utf-8"><title>${esc(effect.meta.name)} · ${esc(selected.name)}</title><style>${bundledFontCSS}
${themeCSS(styleId, overrides, { cjkFallback, width: baseWidth, height: baseHeight, scale })}
@font-face{font-family:'Smiley Sans';src:url(assets/fonts/smiley-sans.woff2) format('woff2');font-weight:100 900;font-style:normal;font-display:block;}${result.css || ''}${finishCSS}${look.css}</style></head><body><div id="composition" data-composition-id="${slug}" data-start="0" data-duration="${result.duration}" data-width="${width}" data-height="${height}" data-fps="30"><div id="cm-stage" data-style="${styleId}">${backdropHTML()}${staged}</div></div><script src="assets/gsap.min.js"></script>${sceneTag}<script>
const tl=gsap.timeline({paused:true,defaults:{ease:'power3.out'}});
${backdropJS(result.duration)}${result.js}
${media || result.noAutocentre ? '' : centreScript(baseWidth, baseHeight, safe)}
const __exportTl=${timelineExport};
window.__timelines=window.__timelines||{};window.__timelines[${JSON.stringify(slug)}]=__exportTl;
window.__bsMotion={slug:${JSON.stringify(slug)},duration:${result.duration},nativeDuration:${nativeDuration},rate:${rate},seek:t=>__exportTl.time(t,false)};
${look.script}
</script></body></html>`;

  html=displayProject(html);
  html=await localizeType(html,content,resolved,!result.directed);
  await fs.writeFile(path.join(resolved, 'index.html'), html);
  await fs.writeFile(path.join(resolved, 'hyperframes.json'), JSON.stringify({
    $schema: 'https://hyperframes.heygen.com/schema/hyperframes.json',
    registry: 'https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry',
    paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' },
    media: { autoProxy: false },
    skill: slug,
  }, null, 2));
  await fs.writeFile(path.join(resolved, 'package.json'), JSON.stringify({
    name: slug, private: true, type: 'module',
    scripts: {
      preview: 'npx --yes hyperframes@0.8.30 preview',
      check: 'npx --yes hyperframes@0.8.30 check',
      render: 'npx --yes hyperframes@0.8.30 render --fps 30 --quality high --no-browser-gpu --workers 1',
    },
  }, null, 2));

  const meta = { slug, clips: exposure.timeline, style: styleId, background:look.surface, scene:profile.role, aspect, resolution, duration: result.duration, nativeDuration, playbackRate: +rate.toFixed(3), width, height, designWidth: baseWidth, designHeight: baseHeight, fps: 30 };
  await fs.writeFile(path.join(resolved, 'build.json'), JSON.stringify({ ...meta, builtAt: new Date().toISOString(), htmlSha256: sha(html) }, null, 2));
  return { ...meta, out: resolved };
}

// Slot cues are on the authored motion timeline. Only a separate clip
// instruction may change the speed of a source, never a style choice.
export function timeFootage(html, entries, clips, rate, duration, hasMatte) {
  if (clips == null) clips = {};
  if (typeof clips !== 'object' || Array.isArray(clips)) throw Error('Clip settings must be a slot-keyed object');
  const used = new Set(), timeline = [];
  const number = (key, value, fallback, low, high) => {
    if (value === undefined) return fallback;
    if (!Number.isFinite(value) || value < low || value > high) throw Error('Invalid '+key+' in clip settings');
    return value;
  };
  const attr = (s,k) => new RegExp('\\s'+k+'=(["\\x27])(.*?)\\1','i').exec(s)?.[2];
  const put = (tag,k,v) => {
    const re = new RegExp('\\s'+k+'=(["\\x27]).*?\\1','i');
    const a = ' '+k+'="'+(+v.toFixed(6))+'"';
    return re.test(tag) ? tag.replace(re,a) : tag.slice(0,-1)+a+'>';
  };
  html = html.replace(/<video\b[^>]*>/gi, tag => {
    const asset = attr(tag,'src') || '';
    const key = attr(tag,'data-image-slot') || (/\/presenter\.[^/]+$/i.test(asset) ? 'media' : '');
    if (!key) return tag;
    const override = Object.hasOwn(clips,key);
    const known = Object.hasOwn(entries || {},key);
    if (!override && !known) return tag;
    const opt = override ? clips[key] : {};
    used.add(key);
    if (!opt || typeof opt !== 'object' || Array.isArray(opt)) throw Error('Invalid clip for '+key);
    for (const f of Object.keys(opt)) if (!['start','offset','rate','loop'].includes(f)) throw Error('Unknown '+key+' clip option '+f);
    const nativeStart = Number(attr(tag,'data-start') || 0);
    const start = number('start',opt.start,known && key !== 'media' ? +(entries[key]/rate).toFixed(5) : nativeStart,0,duration);
    const offset = number('offset',opt.offset,Number(attr(tag,'data-media-start') || 0),0,86400);
    const speed = number('rate',opt.rate,1,.5,2);
    if (opt.loop !== undefined && typeof opt.loop !== 'boolean') throw Error('Invalid loop setting');
    if (start >= duration) throw Error('Clip enters too late for '+key);
    if ((key === 'presenter-matte' || (key === 'media' && hasMatte)) && (speed !== 1 || start !== nativeStart || offset || opt.loop)) throw Error('Preserve synchronized presenter and matte timing');
    if (key === 'media' && hasMatte || key === 'presenter-matte') return tag;
    const seconds = duration - start;
    tag = tag.replace(/\sloop(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^>\s]+))?(?=\s|>)/gi,'');
    if (opt.loop) tag = tag.slice(0,-1)+' loop>';
    tag = put(put(tag,'data-start',start),'data-duration',seconds);
    if (speed !== 1 || attr(tag,'data-playback-rate')) tag = put(tag,'data-playback-rate',speed);
    if (offset || attr(tag,'data-media-start')) tag = put(tag,'data-media-start',offset);
    timeline.push({slot:key,id:attr(tag,'id'),start,offset,rate:speed,loop:!!opt.loop});
    return tag;
  });
  for (const key of Object.keys(clips)) if (!used.has(key)) throw Error('No bound video in slot '+key);
  return {html,timeline};
}

