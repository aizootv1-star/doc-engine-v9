import {emptyCopy} from '../content.mjs';
// #281 Feature Matrix Reveal: two walls slam together under the names of the two options, then break into rows. In every row the two values rush in from the sides, crush the word between them and bounce back, and the chosen side ends a little further forward each time.
import { cutCSS, cutJS, setType, typeRows, widthOf, TAN, SLANT, esc } from './_cut-kit.mjs';

export const defaults = {
  options: ['Solo plan', 'Team plan'],
  rows: [
    { dimension: 'Price', values: ['$12/mo', '$48/mo'] },
    { dimension: 'Seats', values: ['Just you', 'Up to 10'] },
    { dimension: 'Setup', values: ['2 min', '1 day'] },
  ],
};

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-comparison-feature-matrix',
  name: 'Feature Matrix Reveal',
  category: 'comparison',
  duration: 8,
  description: 'Two options side by side; each row names a dimension, then both values land on one line.',
};

export default function build({ data: raw = {}, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const authored = arguments[0].authored, defaults = authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const names = [0, 1].map(k => String((Array.isArray(d.options) ? d.options[k] : null) ?? defaults.options[k] ?? '').trim());
  const rows = (Array.isArray(d.rows) && d.rows.length ? d.rows : defaults.rows).slice(0, 4).map(r => ({ dim: String(r?.dimension ?? '').trim(), vals: [0, 1].map(k => String(r?.values?.[k] ?? '').trim()) })), n = rows.length;
  const tags = [0, 1].map(k => String(d.optionLabels?.[k] ?? (authored ? '' : ['Option A', 'Option B'][k])).trim()), mid = String(raw?.compareLabel ?? (authored ? '' : 'Compare')).trim();
  const given = Number(d.accentOption ?? 1), won = given === 0 || given === 1 ? given : -1, dir = won === 1 ? -1 : won === 0 ? 1 : 0;

  // Rows: the names on top, then one line per dimension. In tall frames the dimension stands above its two values.
  const top = P ? (tall ? 150 : 46) : 48, sole = H - S.bottom + (P ? 0 : 12), midS = P && mid ? setType(mid, { w: W - 200, max: 58, lines: 1 }).size : 0, y0 = top + (midS ? midS * 1.5 : 0), gap = P ? 0 : 14;
  const lane0 = P ? 16 : Math.max(...rows.map(r => widthOf(r.dim)), widthOf(mid) * .62) * Math.min(...rows.map(r => setType(r.dim, { w: slim ? 330 : 430, max: 116, lines: 1 }).size)) + (slim ? 78 : 116);
  const bias = (H / 2 - top - 90) * TAN * (dir > 0 ? .25 : P ? .3 : 1), drive = P ? 46 : slim ? 50 : 72, nameW = W / 2 - lane0 / 2 - Math.max(bias + (dir > 0 ? drive : 0), (dir < 0 ? drive : 0) - bias) - (P ? 62 : slim ? 84 : 110), nameT = names.map(v => setType(v, { w: nameW, h: P ? (tall ? 260 : 210) : 170, max: 150, lines: 2, lh: .96 })), nameS = Math.min(...nameT.map(t => t.size)), rows1 = names.map(v => setType(v, { w: nameW, h: nameS * 2, max: nameS, lines: 2, lh: .96 }).rows), nameR = rows1.some(r => r.length > 1) ? names.map(v => setType(v, { w: 40, max: 999, min: 1, lines: 2 }).rows) : rows1, tagS = tags.some(Boolean) ? (P ? 42 : 44) : 0;
  const headH = Math.round(Math.max(...nameR.map(r => r.length)) * nameS * .96 + (tagS ? tagS * 1.34 : 0) + (P ? 44 : 40)), room = sole - y0 - headH - (P ? 0 : gap), step = room / n;
  const dimMax = P ? Math.min(92, step * .3) : Math.min(116, step * .5), dimS = Math.floor(Math.min(...rows.map(r => setType(r.dim, { w: P ? W - S.side * 2 : slim ? 330 : 430, max: dimMax, lines: 1 }).size))), dimW = Math.max(...rows.map(r => widthOf(r.dim)), P ? 0 : widthOf(mid) * .62) * dimS;
  const lane = P ? 16 : Math.round(dimW + (slim ? 78 : 116)), slabH = P ? step - dimS * 1.36 - 10 : step - gap;
  const line = [{ y: y0, h: headH, c: 0 }, ...rows.map((_, i) => P ? { y: y0 + headH + step * i + dimS * 1.36 + 4, h: slabH } : { y: y0 + headH + gap + step * i, h: slabH })];
  // One slanted front runs through all rows. The chosen side gains on it from row to row.
  const lead = P ? 15 : slim ? 16 : 20, push = dir * (P ? 40 : slim ? 44 : 64), seam = line.map(l => W / 2 + (H / 2 - (l.y + l.h / 2)) * TAN * (dir > 0 ? .25 : P ? .3 : 1)), rest = seam.map((x, r) => x + dir * lead * r), pad = P ? 34 : slim ? 40 : 54;
  const reach = Math.min(...rest.map((x, r) => Math.min(x - (dir < 0 ? Math.abs(push) : 0), W - x - (dir > 0 ? Math.abs(push) : 0)))) - lane / 2 - pad - (P ? 36 : S.side - 20) - slabH * TAN / 2;
  const valS = Math.floor(Math.min(...rows.flatMap(r => r.vals.map(v => setType(v, { w: reach, h: slabH * .84, max: P ? 156 : 158, lines: 2, lh: .98, min: 24 }).size)))), valR = rows.map(r => r.vals.map(v => setType(v, { w: reach, h: slabH, max: valS, lines: 2, lh: .98, min: 24 }).rows));

  // Before the first clash the rows stand together as two walls that cover the frame.
  const wall = line.map((l, r) => { const a = r ? line[r].y - (P ? dimS * 1.36 + 4 : gap / 2) : -30, b = r < n ? line[r + 1].y - (P ? dimS * 1.36 + 4 : gap / 2) : H + 30; return { y: a, h: b - a + 2 }; });
  const T = v => +v.toFixed(3), slam = .32, part = 1.2, h0 = 2.06, beat = n > 1 ? Math.min(.86, 2.5 / (n - 1)) : 0, hits = rows.map((_, i) => T(h0 + i * beat)), last = hits[n - 1] ?? h0, shove = T(last + .95);
  const big = Math.min(P ? 1.6 : 2.3, (W / 2 - (P ? 104 : 124)) / Math.max(...nameR.flat().map(r => widthOf(r) * nameS + 1))), bigY = H * (P ? .4 : .44);
  const block = (r, k) => `<div class="ck-abs fm-slab is-${k ? 'b' : 'a'}${won === k ? ' is-won' : ''}" data-r="${r}" data-k="${k}"><i></i></div>`;
  return {
    duration: 8,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck fm-root"><div class="ck-abs fm-all" id="fm-all">
  ${midS ? `<p class="ck-abs ck-type fm-mid" style="left:0;width:${W}px;top:${top}px;font-size:${midS}px">${e(mid)}</p>` : ''}
  ${!P && mid ? `<p class="ck-abs ck-type fm-mid" style="left:0;width:0;top:${(y0 + headH / 2 - dimS * .36).toFixed(0)}px;font-size:${(dimS * .62).toFixed(0)}px"><span id="fm-midw">${e(mid)}</span></p>` : ''}
  ${rows.map((r, i) => `<div class="ck-abs fm-dim" data-i="${i}" style="top:${(P ? line[i + 1].y - dimS * 1.24 : line[i + 1].y + slabH / 2 - dimS * .54).toFixed(1)}px;font-size:${dimS}px"><span class="ck-type" data-i="${i}">${e(r.dim)}</span></div>`).join('')}
  ${line.map((_, r) => block(r, 0) + block(r, 1)).join('')}
  ${[0, 1].map(k => `<div class="ck-abs fm-name is-${k ? 'b' : 'a'}${won === k ? ' is-won' : ''}" data-k="${k}" style="font-size:${nameS}px">${tags[k] ? `<span class="ck-type" style="font-size:${tagS}px">${e(tags[k])}</span>` : ''}<h2 class="ck-type">${nameR[k].map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</h2></div>`).join('')}
  ${rows.map((r, i) => [0, 1].map(k => `<div class="ck-abs fm-val is-${k ? 'b' : 'a'}${won === k ? ' is-won' : ''}" data-i="${i}" data-k="${k}" style="font-size:${valS}px"><p class="ck-type">${valR[i][k].map(v => `<span class="ck-row">${e(v)}</span>`).join('')}</p></div>`).join('')).join('')}
</div></div>`,
    css: `${cutCSS}
.fm-all{inset:0}
.fm-slab{left:0;top:0;width:${Math.round(W * 1.02)}px;--slab:color-mix(in srgb,var(--canvas-ink) 17%,var(--bg))}
.fm-slab.is-a{left:${-Math.round(W * 1.02)}px}
.fm-slab.is-won{--slab:var(--accent)}
.fm-slab i{position:absolute;inset:0;background:var(--slab);transform:skewX(-${SLANT}deg)}
.fm-slab i::after{content:'';position:absolute;inset:0;opacity:var(--cut,0);box-shadow:inset 0 5px 0 color-mix(in srgb,var(--slab) 78%,#fff),inset 0 -10px 0 color-mix(in srgb,var(--slab) 74%,#000)}
.fm-slab.is-a i{border-right:12px solid color-mix(in srgb,var(--slab) 72%,#fff)}.fm-slab.is-b i{border-left:12px solid color-mix(in srgb,var(--slab) 66%,#fff)}
.fm-name,.fm-val{left:0;top:0;width:0;white-space:nowrap;color:var(--canvas-ink)}
.fm-name.is-won,.fm-val.is-won{color:var(--accent-ink)}
.fm-name h2,.fm-val p{margin:0;font-size:inherit;font-weight:400;line-height:.96}.fm-name *,.fm-val *{white-space:nowrap}.fm-val p{line-height:.98}.fm-name .ck-row,.fm-val .ck-row{line-height:inherit}
.fm-name span.ck-type{display:block;line-height:1.34;opacity:.72}
.fm-name.is-a>*,.fm-val.is-a>*{position:absolute;right:0;text-align:right}.fm-name.is-b>*,.fm-val.is-b>*{position:absolute;left:0}
.fm-name>span{bottom:0}
.fm-dim{left:0;width:0;color:var(--canvas-ink)}.fm-dim .ck-type,.fm-mid span{position:absolute;left:0;top:0;line-height:1.08;white-space:nowrap}
.fm-mid{margin:0;text-align:center;line-height:1.1;color:var(--muted)}
`,
    js: cutJS(8, `
const K=CUT.keyed,W=${W},H=${H},n=${n},lane=${T(lane)},pad=${pad},hits=${JSON.stringify(hits)},seam=${JSON.stringify(seam.map(T))},rest=${JSON.stringify(rest.map(T))},line=${JSON.stringify(line.map(l => [T(l.y), T(l.h)]))},wall=${JSON.stringify(wall.map(l => [T(l.y), T(l.h)]))},dir=${dir},won=${won};
const TAN=${TAN.toFixed(5)},part=${part},shove=${shove},push=${T(push)};
const open=t=>K([[part,0],[part+.44,1,'io']],t);
const box=(r,t)=>{const a=wall[r],b=line[r],p=open(t);return [a[0]+(b[0]-a[0])*p,a[1]+(b[1]-a[1])*p];};
// The front of each slab. Rows: closed wall, step back, run-up, impact on the word, bounce, and the last shove of the chosen side.
const front=(r,k)=>{const s=k?1:-1,m=seam[r],c=W/2+(H/2-(wall[r][0]+wall[r][1]/2))*TAN,home=rest[r]+s*lane/2,wait=m+s*(lane/2+${P ? 26 : 64});
 const q=[[0,c+s*W*.38],[${slam},c+s*2,'in'],[${slam + .14},c+s*${P ? 24 : 38},'out'],[${slam + .4},c+s*3,'io'],[part,c+s*3],[part+.44,r?wait:home,'io']];
 if(r){const h=hits[r-1],near=${P ? 'rest[r]+s*2' : `rest[r]+s*lane*.27`};q.push([h-.3,wait],[h-.17,wait+s*${P ? 40 : 60},'io'],[h,near,'in'],[h+.05,near,'lin'],[h+.27,home+s*${P ? 26 : 34},'out'],[h+.5,home,'io']);}
 if(dir){const w=shove+r*.07;q.push([w,home],[w+.12,home-push*.22,'io'],[w+.3,home+push*1.16,'in'],[w+.5,home+push,'out'],[8,home+push*1.12,'lin']);}
 return t=>K(q,t);};
const fronts=line.map((_,r)=>[front(r,0),front(r,1)]);
add('.fm-slab',(el)=>{const r=+el.dataset.r,k=+el.dataset.k;return {x:fronts[r][k],each(n,t){const b=box(r,t);n.style.top=b[0].toFixed(2)+'px';n.style.height=b[1].toFixed(2)+'px';n.style.setProperty('--cut',Math.min(1,open(t)*3).toFixed(3));},shutter:.8};});
// The names are as large as the walls, then shrink into the first row.
add('.fm-name',(el)=>{const drop=(${Math.max(...nameR.map(r => r.length))}-el.querySelectorAll('.ck-row').length)*${T(nameS * .48)},k=+el.dataset.k,s=k?1:-1,f=fronts[0][k],z=t=>K([[0,${T(big * 1.06)}],[part,${T(big)},'lin'],[part+.46,1,'io']],t),y=t=>K([[part,${T(bigY)}],[part+.46,${T(line[0].y + (tagS ? tagS * 1.34 : 0) + 16)}+drop,'io']],t);
 return {x:t=>{const p=open(t),c=W/2+(H/2-${T(bigY + nameS * big * .5)})*TAN;return (f(t)-(W/2+(H/2-(wall[0][0]+wall[0][1]/2))*TAN)+c)*(1-p)+f(t)*p+s*(pad+(1-p)*${P ? 0 : 16});},y,s:z,shutter:.6};});
${n ? `// Values run along their slab and stop dead against its front edge at the moment of impact.
add('.fm-val',(el)=>{const i=+el.dataset.i,k=+el.dataset.k,s=k?1:-1,f=fronts[i+1][k],h=hits[i],l=line[i+1],rows=el.querySelectorAll('.ck-row').length;
 return {x:t=>f(t)+s*(pad+K([[h-.42,W*.62],[h-.02,-14,'in'],[h+.1,16,'out'],[h+.34,0,'io']],t)),y:l[0]+l[1]/2-rows*${valS * .98 / 2}-${T(valS * .015)}${P ? '-3' : ''},o:t=>t<h-.42?0:1,shutter:.9};});
[...document.querySelectorAll('.fm-val')].forEach(el=>{const i=+el.dataset.i,k=+el.dataset.k,h=hits[i];add(el.firstElementChild,{sx:t=>1-Math.max(0,hit(h,.16,5,9)(t)),shutter:0${won < 0 ? '' : `,o:k===won?1:[[shove+.1,1],[shove+.5,.56,'soft']]`}});});
const lift=i=>part+.2+i*.09;
add('.fm-dim',(el)=>{const i=+el.dataset.i,a=fronts[i+1][0],b=fronts[i+1][1];return {x:${P ? `W/2` : `t=>(a(t)+b(t))/2`},o:t=>t<part+.1?0:1,shutter:0};});
[...document.querySelectorAll('.fm-dim .ck-type')].forEach((el)=>{const i=+el.dataset.i,h=hits[i],w=el.offsetWidth/2,a=fronts[i+1][0],b=fronts[i+1][1],full=${T(dimW)};
 el.style.left=-w+'px';
 ${P ? `add(el,{y:t=>K([[lift(i),70],[lift(i)+.5,0,'out']],t)+hit(h,-26,3.4,7)(t),sy:t=>1+hit(h,.14,3.4,8)(t),o:[[lift(i),0],[lift(i)+.12,1,'lin']],shutter:0});`
    : `add(el,{sx:t=>Math.min(1,Math.max(.3,(b(t)-a(t)-26)/full)),sy:t=>1+.22*(1-Math.min(1,Math.max(.3,(b(t)-a(t)-26)/full)))+hit(h+.05,.05,5,8)(t),y:[[lift(i),90],[lift(i)+.5,0,'out']],o:[[lift(i),0],[lift(i)+.12,1,'lin']],shutter:0});`}});` : ''}
${mid && !P ? `{const el=document.getElementById('fm-midw');el.style.left=-el.offsetWidth/2+'px';add('#fm-midw',{x:t=>(fronts[0][0](t)+fronts[0][1](t))/2,o:[[part+.3,0],[part+.5,1,'lin']],shutter:0});}` : ''}${midS ? `add('.fm-mid',{o:[[part+.1,0],[part+.4,1,'lin']],y:[[part+.1,30],[part+.6,0,'out']]});` : ''}
add('#fm-all',{s:[[0,1.02],[part,1.045,'lin'],[part+.44,1,'io'],[8,1.012,'lin']],dx:sum(...hits.map((h,i)=>hit(h,i%2?-11:11,8,9)),hit(${slam},16,8,8),hit(shove+.3,dir*18,6,7)),dy:sum(...hits.map(h=>hit(h,6,9,9)),hit(${slam},-10,9,8)),shutter:0});
`),
  };
}

export const inputs = {
  "required": [
    "options",
    "rows"
  ],
  "copyFields": [
    "compareLabel"
  ],
  "extra": [
    "compareLabel",
    "accentOption",
    "optionLabels"
  ],
  "limits": {},
  "source": "none",
  "cutout": false,
  "imageSlots": [],
  "requiredImages": [],
  "optionalImages": [],
  "guidance": null
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "readout",
  "base": "rules",
  "alternate": "grid",
  "frame": "canvas",
  "id": 281,
  "portrait": "native",
  "anchor": "fm-root",
  "media": false,
  "light": {
    "wide": "i",
    "tall": "i",
    "cue": 0.54,
    "span": 6.2,
    "action": "selected feature remains"
  },
  "note": "Two walls slam together under the option names, then split into rows with the dimensions standing between them. In every row both values rush in, crush the word and bounce back, and the side set by accentOption ends further forward each time before it shoves the whole front. Use accentOption 0 or 1 to follow the brief, or -1 for a neutral matrix with an even front.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "optional": {
    "accentOption": 1,
    "optionLabels": [
      "Option A",
      "Option B"
    ]
  },
  "imageSlots": [],
  "clipOpen": {}
};
