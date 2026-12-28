import {emptyCopy} from '../content.mjs';
// #350 Living Wordmark: the letters are standing slabs whose faces are windows onto moving material. They climb out of a wet floor, the device pushes up between them, and two passes of light change the material and make every slab hop.
import { cutCSS, cutJS, setType, widthOf, typeRows, slotMedia, objectCSS, TAN, esc } from './_cut-kit.mjs';

export const meta = {
  "slug": "bs-motion-cta-hardware-key-pro",
  "name": "Living Wordmark",
  "category": "cta",
  "duration": 7.4,
  "defaultStyle": "pitch-neon-lime",
  "needsPresenter": false
};

export const defaults = {
  "big-word": "SAFE",
  "product-name": "Vault Key 2",
  "finish-1": "STORM GRAY",
  "finish-2": "CLOUD",
  "finish-3": "DEEP CURRENT",
  "tagline": "Your keys stay offline. Always.",
  "chip-1": "Air-gapped",
  "chip-2": "Fingerprint unlock",
  "chip-3": "Open source"
};

export default function build({ data: raw = {}, authored, images = {}, imageSize, esc: e = esc, theme = {}, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) }, D = 7.4;
  const P = typeof portrait === 'boolean' ? portrait : H > W, tall = H / W > 1.6, slim = !P && W / H < 1.5, dark = theme.mode === 'dark';
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const say = k => String(d[k] ?? '').trim();
  const word = say('big-word'), name = say('product-name'), fin = [1, 2, 3].map(i => say('finish-' + i)), tag = say('tagline'), chips = [1, 2, 3].map(i => say('chip-' + i)).filter(Boolean);
  const chars = Array.from(word), n = chars.length, cjk = /[\u2e80-\u9fff\uac00-\ud7af]/.test(word), CAP = cjk ? .89 : .778, FOOT = cjk ? .08 : .03;
  const adv = chars.map(c => c === ' ' ? .3 : widthOf(c)), em = adv.reduce((a, b) => a + b, 0) || 1;

  // Stage. In wide frames the device stands between two halves of the word. In tall frames it stands in front, lower on the floor.
  const pad = P ? 48 : slim ? 56 : 64, headY = P ? (tall ? 150 : 52) : 26, headH = P ? (tall ? 86 : 72) : 74;
  const dev = imageSize?.('device') || { width: 361, height: 735 }, ratio = dev.width / dev.height;
  const roof = headY + headH + (P ? 50 : 40), M = P ? 26 : 34;
  let floor, foot, dh, dw, gap = 0, size;
  if (P) {
    size = Math.min((W - M * 2) / em, tall ? 760 : 520);
    floor = roof + size * (CAP + FOOT);
    foot = tall ? 1296 : 952;
    dh = Math.min(foot - floor + size * CAP * (tall ? .4 : .44), 860); dw = dh * ratio;
    if (dw > W * .62) { dw = W * .62; dh = dw / ratio; }
  } else {
    foot = slim ? 706 : 792;
    dh = foot - (slim ? 150 : 108); dw = dh * ratio;
    if (dw > W * .34) { dw = W * .34; dh = dw / ratio; }
    gap = n > 1 ? dw - (slim ? 34 : 44) : dw + 20;
    floor = foot - (slim ? 30 : 32);
    size = Math.min((W - M * 2 - gap) / em, (floor - roof) / (CAP + FOOT), floor * .975);
  }
  size = Math.floor(size);
  // The split that leaves the two halves closest in width.
  let cut = 0, best = 9;
  if (!P) for (let k = 1; k < n; k++) { const a = adv.slice(0, k).reduce((x, y) => x + y, 0), v = Math.abs(a - (em - a)); if (v < best) { best = v; cut = k; } }
  const wide = em * size, x0 = (W - wide) / 2, lx = [], left = adv.slice(0, cut).reduce((a, b) => a + b, 0) * size;
  adv.reduce((x, a, i) => { lx[i] = x; return x + a * size; }, x0);
  const base = floor - size * FOOT;
  // Shift of each half once the device stands in the gap, keeping the pair centred on the device.
  const devX = !P && n > 1 ? (W - wide - gap) / 2 + left + gap / 2 : !P ? (W + wide) / 2 : W / 2;
  const push = chars.map((_, i) => P ? 0 : n < 2 ? -gap / 2 : i < cut ? -gap / 2 : gap / 2);
  const mid = chars.map((_, i) => lx[i] + push[i] + adv[i] * size / 2);
  const dl = devX - dw / 2, dt = foot - dh;

  // Words. The header is one line, the promise lies on the wet floor.
  const under = P || slim, headW = W - pad * 2, longFin = Math.max(...fin.map(widthOf));
  const inline = !under ? chips.reduce((a, c) => a + widthOf(c), 0) + .9 * chips.length : 0;
  let nameS = P ? (tall ? 78 : 66) : 64, finS = Math.round(nameS * .78);
  const headNeed = () => widthOf(name) * nameS + longFin * finS + 60 + inline * 46;
  while (headNeed() > headW && nameS > 34) { nameS--; finS = Math.round(nameS * .78); }
  const chipS = under ? Math.min(P ? 54 : 52, (W - pad * 2) / (chips.reduce((a, c) => a + widthOf(c), 0) + .9 * Math.max(0, chips.length - 1) + .1)) : 46;
  const tagTop = foot + (P ? 34 : slim ? 26 : 20), tagRoom = H - S.bottom + (P ? 0 : 10) - tagTop - (under && chips.length ? chipS * 1.5 : 0);
  const tt = setType(tag, { w: W - pad * 2, h: tagRoom, max: P ? 128 : slim ? 112 : 104, lines: P ? 2 : 1, lh: 1.02 });
  const tagH = tt.rows.length * tt.size * 1.02;

  const sample = !authored, on1 = 2.36, on2 = 4.26, run = .66;
  // An upright clip in a wide word would be enlarged until it is only blur. Two mirrored halves keep its grain; the seam sits in the middle, behind the device.
  const upright = key => { const z = imageSize?.(key); return z && z.height > z.width; };
  const clip = (key, tone) => { const one = css => slotMedia(images[key], { key, cls: 'kw-clip ' + (sample ? tone : ''), style: css }); return upright(key) ? one('width:50.2%') + one('left:49.8%;width:50.2%;transform:scaleX(-1)') : one(''); };
  const tex = (key, id, tone) => `<div class="ck-abs kw-tex" id="${id}" style="left:0;top:${(roof - 60).toFixed(0)}px;width:${W}px;height:${(floor - roof + 70).toFixed(0)}px"><div class="ck-abs kw-drift" id="${id}-in">${clip(key, tone)}</div>${sample && tone === 'is-live' ? '<i class="ck-abs kw-dye"></i>' : ''}<i class="ck-abs kw-lift ${sample ? tone : ''}"></i></div>`;
  // Every letter is written once. The window, the sides and the lit edge all refer to it.
  const glyph = (i, extra = '') => `<use href="#kw-c${i}"${extra}/>`;
  const depth = P ? 12 : 15, letters = f => chars.map((c, i) => c === ' ' ? '' : f(i)).join('');
  const box = `left:0;top:0;width:${W}px;height:${floor.toFixed(1)}px`;
  const device = (id, cls = '') => `<div class="ck-abs kw-dev ${cls}" id="${id}" style="left:${dl.toFixed(1)}px;top:${cls ? foot.toFixed(1) : dt.toFixed(1)}px;width:${dw.toFixed(1)}px;height:${dh.toFixed(1)}px">${slotMedia(images.device, { key: 'device', cls: 'kw-shot' })}<i class="ck-abs kw-edge"></i><i class="ck-abs kw-sheen"></i></div>`;
  const js = v => JSON.stringify(v);
  return {
    duration: D,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck kw-root">
  <svg width="0" height="0" class="ck-abs kw-svg" aria-hidden="true"><defs>
    ${letters(i => `<text id="kw-c${i}" class="kw-t" x="${lx[i].toFixed(1)}" y="${base.toFixed(1)}">${e(chars[i])}</text>`)}
    <clipPath id="kw-clip" clipPathUnits="userSpaceOnUse">${letters(i => glyph(i, ` class="kw-g" data-i="${i}"`))}</clipPath>
    <linearGradient id="kw-rimfill" gradientUnits="userSpaceOnUse" x1="0" y1="${roof.toFixed(0)}" x2="0" y2="${floor.toFixed(0)}"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".5" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient>
    <filter id="kw-wet" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".0035 .055" numOctaves="2" seed="7" result="n"/><feOffset id="kw-flow" in="n" dx="0" dy="0" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${P ? 26 : 34}" xChannelSelector="R" yChannelSelector="G" result="w"/><feGaussianBlur in="w" stdDeviation="2.4 3.4"/></filter>
  </defs></svg>
  <div class="ck-abs kw-cam" id="kw-cam" style="transform-origin:${devX.toFixed(0)}px ${floor.toFixed(0)}px">
    <div class="ck-abs kw-word" id="kw-word" style="${box}">
      <svg class="ck-abs kw-svg kw-back" width="${W}" height="${floor.toFixed(0)}" aria-hidden="true">${letters(i => `<g class="kw-g" data-i="${i}">${Array.from({ length: depth }, (_, k) => glyph(i, ` class="kw-side" style="--k:${(1 - k / depth).toFixed(3)}" transform="translate(${((depth - k) * 2.1).toFixed(1)} ${(-(depth - k) * .8).toFixed(1)})"`)).join('')}</g>`)}</svg>
      <div class="ck-abs kw-face" id="kw-face" style="${box}">${tex('texture-strata', 'kw-a', 'is-stone')}${tex('texture-cloud', 'kw-b', 'is-cloud')}${tex('texture-storm', 'kw-c', 'is-live')}</div>
      <svg class="ck-abs kw-svg kw-rim" width="${W}" height="${floor.toFixed(0)}" aria-hidden="true">${letters(i => `<g class="kw-g" data-i="${i}">${glyph(i)}</g>`)}</svg>
    </div>
    ${device('kw-ghost', 'is-ghost')}
    <i class="ck-abs kw-wet" style="left:-60px;top:${floor.toFixed(1)}px;width:${W + 120}px;height:${(H - floor + 40).toFixed(1)}px"></i>
    <i class="ck-abs kw-deep" id="kw-deep" style="left:-60px;top:${floor.toFixed(1)}px;width:${W + 120}px;height:${(H - floor + 40).toFixed(1)}px"></i>
    <i class="ck-abs kw-line" style="left:-60px;top:${(floor - 1).toFixed(1)}px;width:${W + 120}px"></i>
    <i class="ck-abs kw-contact" id="kw-contact" style="left:${(devX - dw * .62).toFixed(0)}px;top:${(foot - 23).toFixed(0)}px;width:${(dw * 1.24).toFixed(0)}px"></i>
    ${[0, 1, 2].map(i => `<i class="ck-abs kw-ring" data-i="${i}" style="left:${(devX - dw * 1.1).toFixed(0)}px;top:${(foot - dw * .12 - 4).toFixed(0)}px;width:${(dw * 2.2).toFixed(0)}px;height:${(dw * .24).toFixed(0)}px"></i>`).join('')}
    ${device('kw-dev')}
    <div class="ck-abs kw-beam" id="kw-beam" style="height:${H + 80}px"><i></i></div>
  </div>
  <div class="ck-abs kw-head" style="left:${pad}px;top:${headY}px;width:${headW}px;height:${headH}px">
    <span class="kw-win"><b class="ck-type" id="kw-name" style="font-size:${nameS}px">${e(name)}</b></span>
    <span class="kw-fin" style="font-size:${finS}px;width:${Math.ceil(longFin * finS + 12)}px">${fin.map((f, i) => `<b class="ck-type kw-f" data-i="${i}">${e(f)}</b>`).join('')}</span>
    ${under ? '' : `<span class="kw-chips" style="font-size:${chipS}px">${chips.map(c => `<b class="ck-type kw-chip">${e(c)}</b>`).join('')}</span>`}
  </div>
  <div class="ck-abs kw-tag ck-type" style="left:0;top:${tagTop.toFixed(0)}px;width:${W}px;font-size:${tt.size}px">${typeRows(tt.rows, { cls: 'kw-w', e })}</div>
  ${under && chips.length ? `<div class="ck-abs kw-chips is-under" style="left:0;top:${(tagTop + tagH + chipS * .34).toFixed(0)}px;width:${W}px;font-size:${chipS.toFixed(1)}px">${chips.map(c => `<b class="ck-type kw-chip">${e(c)}</b>`).join('')}</div>` : ''}
</div>`,
    css: `${cutCSS}${objectCSS}
.kw-root{background:var(--bg)}
.kw-cam{inset:0}
.kw-word{overflow:hidden;-webkit-box-reflect:below 0px linear-gradient(transparent ${P ? 4 : 30}%,rgb(0 0 0/${dark ? .62 : .5}))}
.kw-svg{left:0;top:0;overflow:visible}
.kw-t{font-family:'Smiley Sans',var(--display),sans-serif;font-size:${size}px;font-synthesis:none;font-kerning:none}
.kw-side{fill:color-mix(in srgb,${dark ? '#565f68' : '#8b97a8'} calc(var(--k)*100%),${dark ? '#14181b' : '#33425a'})}
.kw-rim use{fill:none;stroke:url(#kw-rimfill);stroke-width:${P ? 2.4 : 3}px}
.kw-face{clip-path:url(#kw-clip);background:#07090b}
.kw-tex{overflow:hidden;isolation:isolate}
.kw-drift{inset:-7%}
.kw-clip{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.kw-clip.is-stone{filter:grayscale(1) contrast(1.24) brightness(${dark ? 1.22 : .98})}
.kw-clip.is-cloud{filter:grayscale(1) contrast(${dark ? .84 : 1.05}) brightness(${dark ? 2.25 : 1.36})}
.kw-clip.is-live{filter:grayscale(1) contrast(1.5) brightness(${dark ? 3 : 3.1})}
.kw-dye{inset:0;background:var(--accent);mix-blend-mode:multiply}
.kw-lift{inset:0;mix-blend-mode:lighten;background:linear-gradient(180deg,#3a4046,#1f2427)}.kw-lift.is-live{background:linear-gradient(180deg,color-mix(in srgb,var(--accent) 24%,#0b0d10),color-mix(in srgb,var(--accent) 9%,#0b0d10))}.kw-lift.is-cloud{display:none}
.kw-ring{border:3px solid color-mix(in srgb,var(--canvas-ink) 60%,transparent);border-radius:50%}
.kw-dev{transform-origin:50% 100%}
.kw-dev.is-ghost{transform-origin:50% 0}
.kw-shot{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:fill${sample ? `;filter:brightness(${dark ? 1.7 : 1.35}) saturate(.4)` : ''}}
.is-ghost .kw-shot,.is-ghost .kw-edge{transform:scaleY(-1)}
.is-ghost{opacity:.6;-webkit-mask:linear-gradient(#000,transparent 62%);mask:linear-gradient(#000,transparent 62%)}
.is-ghost .kw-sheen{display:none}
.kw-edge,.kw-sheen{inset:0;-webkit-mask:url(${images.device || ''}) 0 0/100% 100% no-repeat;mask:url(${images.device || ''}) 0 0/100% 100% no-repeat}
.kw-edge{background:linear-gradient(96deg,rgb(255 255 255/.42),rgb(255 255 255/.05) 5%,transparent 24%,transparent 80%,rgb(255 255 255/.16) 91%,rgb(255 255 255/.5) 97%,rgb(255 255 255/.1)),linear-gradient(180deg,rgb(255 255 255/.26),transparent 9%)}
.kw-sheen{background:linear-gradient(102deg,transparent 40%,rgb(255 255 255/.24) 46%,rgb(255 255 255/.86) 50%,rgb(255 255 255/.3) 53%,transparent 62%) 130% 0/320% 100% no-repeat}
.kw-wet{backdrop-filter:url(#kw-wet);-webkit-backdrop-filter:blur(4px)}
.kw-deep{background:linear-gradient(180deg,transparent,color-mix(in srgb,var(--bg) 62%,transparent) 34%,color-mix(in srgb,var(--bg) 94%,transparent) 82%)}
.kw-line{height:2px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--canvas-ink) 46%,transparent) 22%,color-mix(in srgb,var(--canvas-ink) 46%,transparent) 78%,transparent)}
.kw-contact{height:34px;border-radius:50%;background:radial-gradient(closest-side,rgb(0 0 0/.86),rgb(0 0 0/.5) 54%,transparent)}
.kw-beam{left:0;top:-40px;width:0}
.kw-beam i{position:absolute;left:-130px;top:0;width:260px;height:100%;transform:skewX(-8deg);background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--accent) ${dark ? 13 : 20}%,transparent) 30%,color-mix(in srgb,var(--accent) 58%,transparent) 46.4%,#fff 47.6%,#fff 52.4%,color-mix(in srgb,var(--accent) 58%,transparent) 53.6%,color-mix(in srgb,var(--accent) ${dark ? 13 : 20}%,transparent) 70%,transparent)}
.kw-head{display:flex;align-items:center;gap:${P ? 0 : 34}px;white-space:nowrap${P ? ';justify-content:space-between' : ''}}
.kw-head b{font-weight:400;line-height:1.12;display:inline-block}
.kw-win{overflow:hidden}
.kw-fin{position:relative;height:1.16em;overflow:hidden;color:var(--muted)}
.kw-f{position:absolute;${P ? 'right' : 'left'}:2px;top:0;transform-origin:0 50%}
.kw-chips{display:flex;gap:.9em;white-space:nowrap;margin-left:auto}
.kw-chips.is-under{justify-content:center;margin:0}
.kw-chip{font-weight:400;line-height:1.16;position:relative;color:var(--canvas-ink)}
.kw-chip+.kw-chip::before{content:'';position:absolute;left:-.5em;top:.2em;bottom:.2em;width:3px;background:var(--accent);transform:skewX(-8deg)}
.kw-tag{text-align:center;line-height:1.02;color:var(--canvas-ink)}
`,
    js: cutJS(D, `
const K=CUT.keyed,W=${W},n=${n},push=${js(push.map(v => +v.toFixed(1)))},mid=${js(mid.map(v => +v.toFixed(1)))},deep=${(size * (CAP + FOOT) + 40).toFixed(0)},lean=${TAN.toFixed(5)};
// One light, two passes. The clip edge, the hop of each slab and the glint on the device all read its position.
const pass=[[${on1},1],[${on2},-1]],run=${run};
const beam=(k,t)=>{const [a,dir]=pass[k],v=K([[a,0],[a+run,1,'io']],t),x=-260+(W+520)*v;return dir>0?x:W-x;};
const when=(k,x)=>{const [a,dir]=pass[k];for(let t=a;t<a+run;t+=.01)if(dir>0?beam(k,t)>=x:beam(k,t)<=x)return +t.toFixed(2);return a+run;};
const hop=(at,h)=>t=>K([[at-.02,0],[at+.13,-h,'out'],[at+.32,0,'drop'],[at+.4,-h*.16,'out'],[at+.48,0,'drop']],t);
const up=[-.42,-.2,-.3,-.06,-.14,.04,-.02,.1,.06,.14,.12,.18];
const slab=i=>{const a=up[i%12]+(i>5?.06:0),h=${P ? 34 : 46};return {
 x:[[1.02,0],[1.5,push[i]*1.03,'whip'],[1.74,push[i],'soft']],
 y:[[a,deep],[a+.86,-10,'out'],[a+1.04,0,'soft']],dy:sum(hop(when(0,mid[i]),h*(i%2?.86:1.1)),hop(when(1,mid[i]),h*(i%2?1.1:.86)),hit(1.56,-9,6,9)),shutter:0};};
add('.kw-g',el=>slab(+el.dataset.i));
const edge=(k,el,t)=>{const H=el.offsetHeight,h=H*lean,x=beam(k,t),top=x+(${(H / 2).toFixed(0)}-el.offsetTop)*lean,l=top.toFixed(1)+'px',b=(top-h).toFixed(1)+'px',done=t>=pass[k][0]+run,off=t<pass[k][0];
 el.style.visibility=off?'hidden':'visible';el.style.opacity=off?'0':'1';
 el.style.clipPath=done?'none':pass[k][1]>0?'polygon(0 0,'+l+' 0,'+b+' 100%,0 100%)':'polygon('+l+' 0,100% 0,100% 100%,'+b+' 100%)';};
add('#kw-b',{each:(el,t)=>edge(0,el,t)});
add('#kw-c',{each:(el,t)=>edge(1,el,t)});
// The faces are windows: the material keeps sliding while the slabs stand still.
add('#kw-a-in',{x:[[0,-46],[3.2,40,'lin']],s:[[0,1.12],[3.2,1,'lin']],shutter:0});
add('#kw-b-in',{x:[[2.2,46],[5.2,-40,'lin']],shutter:0});
add('#kw-c-in',{y:[[4.1,40],[${D},-34,'lin']],s:[[4.1,1.16],[5.4,1,'soft'],[${D},1.04,'lin']],shutter:0});
add('#kw-beam',{x:t=>beam(t<3.4?0:1,t),o:t=>pass.some(p=>t>=p[0]&&t<p[0]+run)?1:0,shutter:0});
// The device comes up through the floor and wedges the halves apart. Its mirror image travels the other way.
const lift=[[.72,${(dh + 60).toFixed(0)}],[1.42,-16,'soft'],[1.6,0,'drop']],tip=t=>K([[1.6,0],[2.3,-3.5,'soft'],[3.3,5,'io'],[4.2,1.5,'io'],[5.4,-3,'soft'],[${D},-1.2,'soft']],t);
const bump=sum(hop(when(0,${devX.toFixed(0)}),20),hop(when(1,${devX.toFixed(0)}),20));
add('#kw-dev',{y:lift,dy:bump,ry:tip,lens:2200,o:[[.71,0],[.72,1,'hold']],shutter:.6,each(el,t){el.style.clipPath='inset(-60px -60px '+Math.max(-30,K(lift,t)).toFixed(1)+'px -60px)';}});
add('#kw-ghost',{y:t=>-K(lift,t)-bump(t),ry:tip,lens:2200,o:[[.71,0],[.9,.62,'lin']],shutter:.6,each(el,t){el.style.clipPath='inset('+Math.max(0,K(lift,t)).toFixed(1)+'px -60px -60px -60px)';}});
add('#kw-contact',{sx:t=>K([[.9,.5],[1.6,1,'soft']],t)*(1+bump(t)/90),o:t=>K([[.8,0],[1.5,1,'lin']],t)*(1+bump(t)/40)});
// Rings on the water: one when the device breaks the surface, one for each time it comes back down.
const drop=[.86,when(0,${devX.toFixed(0)})+.32,when(1,${devX.toFixed(0)})+.32];
add('.kw-ring',(el,i)=>({s:[[drop[i],.42],[drop[i]+1.15,${P ? 1.5 : 1.7},'out']],o:[[drop[i]-.01,0],[drop[i],.85,'hold'],[drop[i]+1.05,0,'soft']],shutter:0}));
const glint=[[1.3,130],[2.1,-30,'io'],[${on1},-30],[${on1}+.001,130,'hold'],[${on1}+run+.06,-30,'io'],[${on2},-30],[${on2}+.001,-30,'hold'],[${on2}+run+.06,130,'io'],[5.9,130],[${D},62,'soft']];
add('#kw-dev .kw-sheen',{each(el,t){el.style.backgroundPosition=K(glint,t).toFixed(1)+'% 0';}});
// Camera: low and close while the slabs climb, wide once the device stands.
add('#kw-cam',{s:[[0,${P ? 1.16 : Math.min(1.36, W / wide * 1.02).toFixed(3)}],[.9,${P ? 1.1 : Math.min(1.3, W / wide).toFixed(3)},'lin'],[1.72,1,'io'],[${on1},1.008,'lin'],[${on1}+run,1.018,'soft'],[${on2},1.024,'lin'],[5.1,1,'io'],[${D},1.01,'lin']],y:${P ? js([[0, tall ? 360 : 240], [.55, tall ? 330 : 220, 'lin'], [1.62, 0, 'io']]) : 0},dy:sum(hit(1.6,9,7,8),hit(${on1}+.7,4,8,9),hit(${on2}+.7,5,8,9)),dx:sum(hit(${on1}+.4,-7,6,8),hit(${on2}+.4,7,6,8)),shutter:0});
add('#kw-flow',{each(el,t){el.setAttribute('dy',(Math.sin(t*1.1)*9).toFixed(2));el.setAttribute('dx',(t*16).toFixed(2));}});
add('#kw-deep',{o:[[4.7,.72],[5.3,1,'soft']]});
// Copy.
add('#kw-name',{y:[[.98,${(nameS * 1.3).toFixed(0)}],[1.46,0,'out']]});
const turn=[1.16,${on1}+.12,${on2}+${P ? .14 : .4}],lh=${(finS * 1.2).toFixed(0)};
add('.kw-f',(el,i)=>({y:[[turn[i],lh],[turn[i]+.34,0,'out'],...(i<2?[[turn[i+1]-.2,0],[turn[i+1],-lh,'in']]:[])],o:[[turn[i]-.01,0],[turn[i],1,'hold'],...(i<2?[[turn[i+1],1],[turn[i+1]+.01,0,'hold']]:[])]}));
rise('.kw-w',4.98,{gap:.075,dur:.6});
add('.kw-chip',(el,i)=>({wipe:[[5.5+i*.2+(i===2?.08:0),0],[5.86+i*.2+(i===2?.08:0),1,'soft']]}));
`),
  };
}

export const inputs = {
  "required": [
    "big-word",
    "product-name",
    "finish-1",
    "finish-2",
    "finish-3",
    "tagline",
    "chip-1",
    "chip-2"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {},
  "source": "none",
  "cutout": false,
  "imageSlots": [
    "device",
    "texture-cloud",
    "texture-storm",
    "texture-strata"
  ],
  "requiredImages": [
    "device",
    "texture-cloud",
    "texture-cloud",
    "texture-storm",
    "texture-storm",
    "texture-strata",
    "texture-strata"
  ],
  "optionalImages": [],
  "guidance": null,
  "optionalCopy": [
    "chip-3"
  ]
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "signoff",
  "base": "plain",
  "alternate": "glass",
  "frame": "canvas",
  "id": 350,
  "portrait": "centered",
  "anchor": "sc-350",
  "media": false,
  "light": {
    "wide": "h",
    "tall": "h",
    "cue": 0.57,
    "span": 5.99,
    "action": "reflection reveals the last edge"
  },
  "note": "The word is a row of standing slabs whose faces look into moving material. The slabs climb out of a wet floor, the device pushes up between them and wedges the two halves apart. Two passes of light change the material, and each slab hops as the light reaches it. The promise is laid on the wet floor last.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": [
    "device",
    "texture-cloud",
    "texture-storm",
    "texture-strata"
  ],
  "clipOpen": {
    "texture-strata": 0,
    "texture-cloud": 2.2,
    "texture-storm": 4.1
  }
};
