import {emptyCopy} from '../content.mjs';
// #117 Glass Lower Third Trio: one slanted glass ribbon grows with the speaker's three points while a single color plate travels to the one being said.
import { cutCSS, cutJS, setType, takeTag, place, faceOf, stroke, INK, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-lower-third-glass-trio-cards',
  name: 'Glass Lower Third Trio',
  category: 'overlay',
  duration: 6.2,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: true,
};

export const defaults = {
  cards: [
    { icon: 'check', title: '5 tasks', sub: 'AI already wins', tone: 'pos' },
    { icon: 'cross', title: '2 tasks', sub: 'Keep them human', tone: 'neg' },
    { icon: 'shield', title: 'Real or fake', sub: 'How to tell', tone: 'accent' },
  ],
};

export default function build({ data: raw = {}, esc: e = esc, media, poster, mediaSize, focus, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || { top: 68, bottom: 168, side: 80 };
  const cards = (Array.isArray(d.cards) && d.cards.length ? d.cards : defaults.cards).slice(0, 3).map((c, i) => {
    const o = c && typeof c === 'object' ? c : { title: String(c ?? '') };
    return { icon: INK[o.icon] ? o.icon : stockDefaults.cards[i % 3].icon, title: String(o.title ?? ''), sub: String(o.sub ?? '') };
  });
  const n = cards.length, key = Number.isInteger(d.emphasis) && d.emphasis >= 0 && d.emphasis < n ? d.emphasis : n - 1;

  // Landscape: one row, widths follow the copy. Portrait: one stack, because three columns would shrink the words.
  const box = P ? { l: S.side, w: W - S.side * 2, rowH: tall ? 128 : 104 } : { l: S.side + 6, w: W - S.side * 2 - 12, rowH: 156 };
  box.h = P ? box.rowH * n : box.rowH; box.t = H - S.bottom - box.h + (P ? 0 : 20);
  const ink = P ? 58 : 60, pad = P ? 36 : 44;
  const need = cards.map(c => Math.max(4.2, Array.from(c.title).length * .46 + 1.4, Array.from(c.sub).length * .235 + 1.6));
  const share = need.reduce((a, b) => a + b, 0);
  let x = 0;
  const cells = cards.map((c, i) => {
    const w = P ? box.w : (n === 1 ? Math.min(box.w, 780) : box.w) * need[i] / share, r = P ? { x: 0, y: i * box.rowH, w, h: box.rowH } : { x, y: 0, w, h: box.h };
    x += w; return r;
  });
  if (!P && n === 1) box.w = cells[0].w;
  const tSize = Math.min(...cards.map((c, i) => setType(c.title, { w: P ? box.w * (c.sub ? .5 : .8) : cells[i].w - pad * 2 - ink - 26, max: P ? 78 : 82, lines: 1 }).size));
  const cam = place(mediaSize, W, H, faceOf(focus, mediaSize), { x: .5, y: P ? (tall ? .36 : .34) : .31, zoom: mediaSize && mediaSize.height > mediaSize.width ? 1.06 : (P ? 1 : 1.1) });
  const src = media || poster;
  const row = hot => cards.map((c, i) => `<div class="ck-abs lt-cell" style="left:${(cells[i].x + 26).toFixed(1)}px;top:${cells[i].y}px;width:${cells[i].w.toFixed(1)}px;height:${cells[i].h}px"><div class="lt-in${hot ? '' : ' lt-move'}" ${hot ? '' : `data-cell="${i}"`}><span class="lt-ink${hot ? '' : ' lt-draw'}" data-cell="${i}">${stroke(INK[c.icon], { sw: 11 })}</span><span class="lt-tx"><b class="ck-type" style="font-size:${tSize}px">${e(c.title)}</b>${c.sub ? `<span>${e(c.sub)}</span>` : ''}</span></div></div>`).join('');

  const at = [.5, 1.52, 2.62].slice(0, n), back = at[n - 1] + 1.35;
  // The plate stretches as it travels: its front edge leaves first and its back edge follows.
  const front = [], tail = [], lo = i => P ? cells[i].y : cells[i].x, hi = i => P ? cells[i].y + cells[i].h : cells[i].x + cells[i].w;
  const stops = at.map((t, i) => [t, i]).concat(key !== n - 1 ? [[back, key]] : []);
  stops.forEach(([t, i], j) => {
    if (!j) { front.push([t, lo(0)], [t + .42, hi(0), 'soft']); tail.push([t, lo(0)]); return; }
    const was = stops[j - 1][1], down = i > was;
    front.push([t - (down ? .06 : -.08), hi(was)], [t + (down ? .32 : .52), hi(i), 'whip']);
    tail.push([t - (down ? -.08 : .06), lo(was)], [t + (down ? .52 : .32), lo(i), 'whip']);
  });
  const grow = [[at[0] - .08, 0]];
  at.forEach((t, i) => { grow.push([t - .1, grow[grow.length - 1][1]], [t + .36, P ? cells[i].y + cells[i].h : cells[i].x + cells[i].w, 'soft']); });
  const js = k => JSON.stringify(k.map(r => r.map(v => typeof v === 'number' ? +v.toFixed(2) : v)));
  return {
    duration: 6.2,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck lt-root">
  <div class="ck-abs lt-cam" id="lt-cam" style="transform-origin:${cam.faceX.toFixed(0)}px ${cam.faceY.toFixed(0)}px">${src ? takeTag({ src: media, poster, id: 'lt-pres', css: cam.css }) : '<i class="lt-none"></i>'}</div>
  <i class="ck-shade lt-scrim" id="lt-scrim"></i>
  <div class="ck-abs lt-dock" id="lt-dock" style="left:${box.l}px;top:${box.t}px;width:${box.w.toFixed(1)}px;height:${box.h}px">
    <div class="ck-abs lt-glass" id="lt-glass"></div>
    <div class="ck-abs lt-row" id="lt-base">${row(false)}</div>
    <div class="ck-abs lt-row is-hot" id="lt-hot">${row(true)}</div>
  </div>
</div>`,
    css: `${cutCSS}
.lt-root{background:var(--dark)}
.lt-cam{inset:0}
.lt-none{position:absolute;inset:0;background:radial-gradient(70% 70% at 50% 34%,color-mix(in srgb,var(--accent) 16%,var(--dark)),var(--dark))}
.lt-scrim{left:0;right:0;bottom:0;height:${P ? 56 : 52}%;background:linear-gradient(180deg,transparent,rgb(5 7 9/.74))}
.lt-glass{inset:0 -26px;background:linear-gradient(180deg,rgb(255 255 255/.13),rgb(255 255 255/.02) 46%),color-mix(in srgb,var(--surface) 72%,transparent);backdrop-filter:blur(26px) saturate(1.25);-webkit-backdrop-filter:blur(26px) saturate(1.25)}
.lt-row{inset:0 -26px;color:var(--ink)}
.lt-row.is-hot{background:var(--accent);color:var(--accent-ink)}
.lt-in{position:absolute;inset:0;display:flex;align-items:center;gap:${P ? 30 : 26}px;padding:0 ${pad}px 4px ${P ? pad + 6 : pad + 8}px}
.lt-ink{flex:none;width:${ink}px;height:${ink}px}.lt-ink svg{width:100%}.is-hot .lt-ink path{stroke-dashoffset:0}
.lt-tx{display:flex;${P ? 'flex:1;align-items:center;justify-content:space-between;gap:24px' : 'flex-direction:column;gap:5px'};min-width:0}
.lt-tx b{font-weight:400;line-height:1;white-space:nowrap}
.lt-tx>span{font-size:${P ? 40 : 37}px;font-weight:400;line-height:1.15;color:var(--muted);${P ? 'text-align:right' : 'white-space:nowrap'}}
.is-hot .lt-tx>span{color:inherit;opacity:.8}
`,
    js: cutJS(6.2, `
const V=${P},bh=${box.h},bw=${box.w.toFixed(1)},K=CUT.keyed;
const grow=${js(grow)},front=${js(front)},tail=${js(tail)};
// Both ends of every plate lean with the lettering.
const at8=(x,y)=>(26+x+(bh/2-y)*.1405).toFixed(1)+'px '+y.toFixed(1)+'px';
const cut=(a,b)=>V?'polygon('+[at8(0,a),at8(bw,a),at8(bw,b),at8(0,b)]+')':'polygon('+[at8(a,0),at8(b,0),at8(b,bh),at8(a,bh)]+')';
// Every point is a small reframe on the speaker, the way an editor punches in on a new thought.
add('#lt-cam',{s:[[0,1],[${at.map((t, i) => `${t - .06},${(1 + i * .024).toFixed(3)}],[${(t + .2).toFixed(2)},${(1.02 + i * .024).toFixed(3)},'out'`).join('],[')}],[6.2,${(1.045 + n * .024).toFixed(3)},'lin']],y:[[.2,0],[1.1,${P ? -10 : -22},'soft']],x:drift(3,.2)});
add('#lt-scrim',{o:[[.2,0],[.9,1,'soft']]});
add('#lt-glass',{each(el,t){el.style.clipPath=cut(0,Math.max(0,K(grow,t)));}});
add('#lt-base',{each(el,t){el.style.clipPath=cut(0,Math.max(0,K(grow,t)));}});
add('#lt-hot',{each(el,t){const a=K(tail,t),b=K(front,t);el.style.visibility=b-a<1?'hidden':'visible';el.style.clipPath=cut(a,b);}});
const at=${JSON.stringify(at)};
add('.lt-in',(el)=>{const i=[...el.closest('.lt-row').children].indexOf(el.parentElement),a=at[i];return {x:[[a,${P ? -60 : -90}],[a+.55,0,'out']]};});
add('.lt-row .lt-ink',(el)=>{const a=at[+el.dataset.cell];return {draw:[[a+.22,0],[a+.62,1,'io']]};});
add('#lt-dock',{y:[[.3,60],[.86,0,'out'],[6.2,-4,'lin']]});
`),
  };
}

export const inputs = {
  "required": [
    "cards"
  ],
  "copyFields": [],
  "extra": [
    "emphasis"
  ],
  "limits": {},
  "source": "presenter",
  "cutout": false,
  "imageSlots": [],
  "requiredImages": [],
  "optionalImages": [],
  "guidance": null
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "caption",
  "base": "plain",
  "alternate": "rules",
  "frame": "face",
  "id": 117,
  "portrait": "native",
  "anchor": "lt-root",
  "media": true,
  "light": {
    "wide": "e",
    "tall": "e",
    "cue": 0.5,
    "span": 5.02,
    "action": "closing clause lands"
  },
  "note": "One glass ribbon grows with the speaker's points instead of three separate boxes. A single color plate travels to the point being said, leading edge first, and finishes on emphasis. The take reframes slightly upward so hands and face stay clear. Leave missing subtitles empty.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
