import {emptyCopy} from '../content.mjs';
// #064 Top Five Logo Leaderboard: a countdown. Every new lane takes the top slot and drives the older ones down. The leader is long enough to hit the speaker's picture and shove it aside.
import { cutCSS, cutJS, objectCSS, setType, typeRows, lastWords, widthOf, takeTag, place, faceOf, reel, parseFigure, TAN, esc } from './_cut-kit.mjs';
import { lmBrand } from './_lm-kit.mjs';

export const meta = {
  slug: 'bs-motion-numbered-logo-leaderboard-card',
  name: 'Top Five Logo Leaderboard',
  category: 'cards',
  duration: 6.8,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: true,
};

export const defaults = {
  title: 'Top five by revenue',
  items: [
    { rank: '1', name: 'Apple', brand: 'apple', value: '$412B' },
    { rank: '2', name: 'NVIDIA', brand: 'nvidia-color', value: '$288B' },
    { rank: '3', name: 'Google', brand: 'google-color', value: '$196B' },
    { rank: '4', name: 'AWS', brand: 'aws-color', value: '$154B' },
    { rank: '5', name: 'OpenAI', brand: 'openai', value: '$97B' },
  ],
};

const num = v => {
  const m = String(v ?? '').replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*(trillion|billion|million|thousand|[tkmb])?\b/i);
  if (!m) return NaN;
  const factor = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3, k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  return Number(m[1]) * (factor[(m[2] || '').toLowerCase()] || 1);
};

export default function build({ data: raw = {}, esc: e = esc, theme = {}, media, poster, mediaSize, focus, width: W = 1920, height: H = 1080, portrait, safe }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const items = (Array.isArray(d.items) && d.items.length ? d.items : defaults.items).slice(0, 5)
    .map((it, i) => ({ rank: String(it?.rank || i + 1), name: String(it?.name ?? '').trim(), brand: String(it?.brand || ''), value: String(it?.value ?? '').trim() }));
  const n = items.length, vals = items.map(it => num(it.value)), max = Math.max(0, ...vals.filter(Number.isFinite));
  const ratio = vals.map(v => (Number.isFinite(v) && max > 0 ? Math.max(0, v / max) : 0));

  // Slots. The newest lane is tall, the ones it pushes down fall back to one common height.
  const x0 = P ? S.side : slim ? 50 : 66, g = P ? 8 : 9;
  const title = String(d.title || defaults.title).trim(), titleTop = P ? (tall ? 152 : 62) : 58;
  const edgeMid = P ? W : W * (slim ? .655 : .672), titleW = P ? W - x0 * 2 : edgeMid * (slim ? .8 : .73) - x0;
  const head = setType(title, { w: titleW, h: tall ? 190 : 136, max: P ? 126 : 118, lines: 2, lh: 1 });
  const y0 = titleTop + head.rows.length * head.size + (tall ? 34 : P ? 20 : 26);
  const floor = P ? (tall ? 1004 : 806) : H - S.bottom + 2, room = floor - y0;
  const short = n > 1 ? Math.min(P ? 150 : 168, (room * .68 - g * (n - 1)) / (n - 1)) : 0;
  const LOGO = .92, em = it => widthOf(it.rank) + .3 + (it.brand ? LOGO + .24 : 0) + widthOf(it.name), PAD = .34;
  const rankEm = Math.max(...items.map(it => widthOf(it.rank))), vEm = items.map(it => (it.value ? widthOf(it.value) : 0));
  const nEm = items.map(it => em(it) - widthOf(it.rank) + rankEm), top = items[0], lip = h => h * TAN * .42;
  const spare = room - (n - 1) * (short + g), rough = ((P ? W - 50 : edgeMid) - x0) / (nEm[0] + PAD * 2 + vEm[0]);
  const T0 = Math.min(P ? 250 : 290, spare, Math.max(short * 1.12, rough * 2.7)), T = Math.min(short * 1.42, T0);

  // Bars grow from the frame's left edge on one scale. The longest one ends against the picture.
  const Lmax = P ? W - (tall ? 44 : 40) : edgeMid + (H / 2 - y0 - T0 / 2) * TAN - 10, final = Lmax + (y0 + T0 / 2) * TAN + 9;
  const len = ratio.map(r => r * Lmax), limit = i => (P ? W - 34 : final - (y0 + T0 + g + i * (short + g)) * TAN - 30);
  // Largest type that leaves the figure either inside the front end of the bar or in the clear after it.
  const fit = (i, h, cap) => {
    const R = i ? limit(i) : Math.max(limit(0), len[0]), L = len[i], all = nEm[i] + PAD * 2 + vEm[i] + (i ? 0 : .24);
    const inner = (L - x0 - lip(h)) / all, outer = Math.min((R - x0) / (all - PAD), vEm[i] ? (R - L) / (PAD + vEm[i]) : 1e4);
    const f = Math.min(cap, Math.max(inner, outer));
    return { f, inside: !!vEm[i] && f <= inner + 1e-6 };
  };
  const fT = n > 1 ? Math.min(...items.slice(1).map((_, i) => fit(i + 1, T, T * .72).f)) : 0;
  const lead0 = fit(0, T0, T0 * .72), f0 = lead0.f, fS = Math.min(short * .75, fT), fits = len[0] >= x0 + lip(T0) + (nEm[0] + PAD * (vEm[0] ? 2 : 1) + vEm[0]) * f0 - 1;
  const row = i => (i ? fT : f0);
  const lanes = items.map((it, i) => ({ L: +len[i].toFixed(1), f: +row(i).toFixed(2), name: +(nEm[i] * row(i)).toFixed(1), vw: +(vEm[i] * row(i)).toFixed(1), inside: i ? !!vEm[i] && row(i) <= (len[i] - x0 - lip(T)) / (nEm[i] + PAD * 2 + vEm[i]) + 1e-6 : fits, T: +(i ? T : T0).toFixed(1), k: i ? +(fS / fT).toFixed(4) : 1 }));

  // Order of arrival: last place first.
  const others = n - 1, start = .74, lead = n === 1 ? 1.15 : [0, 2.3, 3.0, 3.6, 3.98][others], step = [0, 0, .92, .76, .58][others] ?? .58;
  const at = items.map((_, i) => (i ? +(start + (others - i) * step - (others > 2 ? Math.max(0, others - i - 1) * .03 : 0)).toFixed(3) : lead));
  const extent = (i, k) => { const q = lanes[i]; return Math.max(q.L, q.inside || !q.vw ? x0 + q.name * k : Math.max(q.L, x0 + q.name * k) + (PAD * q.f + q.vw) * k); };
  const base = Math.min(final, Math.max(x0 + Math.max(...head.rows.map(widthOf)) * head.size + (titleTop + head.size) * TAN + 60, ...items.slice(1).map((_, i) => extent(i + 1, 1) + (y0 + T / 2) * TAN + 34)));

  // The take follows its own pane, so the face stays in the visible part while the edge travels.
  const size = mediaSize?.width ? mediaSize : { width: 1920, height: 1080 }, up = size.height > size.width, foc = faceOf(focus, size);
  const zoom = P ? (up ? 1 : 1.02) : Math.max(up ? 1.04 : 1.2, 1.01 / (2 * Math.min(foc.x, 1 - foc.x)));
  const cam = place(size, W, H, foc, { x: .5, y: P ? .45 : up ? .4 : .37, zoom });
  const brand = (it, f, hot) => (it.brand ? `<span class="lb-logo">${lmBrand(it.brand, { size: Math.round(f * LOGO), theme: { ...theme, surface: theme.bg || theme.surface }, onAccent: hot, color: hot ? '' : 'var(--canvas-ink)' })}</span>` : '');
  const line = (it, f, hot) => `<span class="ck-type lb-rank" data-roll style="width:${(rankEm + .3).toFixed(3)}em">${e(it.rank)}</span>${brand(it, f, hot)}<span class="ck-type lb-name">${e(it.name)}</span>`;
  const figure = top.value ? reel(top.value, Math.floor(f0), { id: 'lb-figure', from: (() => { const a = parseFigure(top.value), b = items[1] && parseFigure(items[1].value); return a && b && a.pre === b.pre && a.suf === b.suf && b.num < a.num ? b.num : 0; })(), e }) : null;
  const val = (it, i, hot) => (it.value ? `<div class="ck-abs lb-v lb-v-${i}" style="font-size:${lanes[i].f.toFixed(1)}px;height:${lanes[i].T.toFixed(1)}px">${hot && fits ? figure.html : `<span class="ck-type" data-roll>${e(it.value)}</span>`}</div>` : '');
  if (figure && fits) lanes[0].vw = +figure.width.toFixed(1);
  const body = (it, i, hot) => `<div class="ck-abs lb-row lb-row-${i}" style="left:${x0}px;height:${lanes[i].T.toFixed(1)}px;font-size:${lanes[i].f.toFixed(1)}px">${line(it, lanes[i].f, hot)}</div>${val(it, i, hot)}`;
  return {
    duration: 6.8,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck lb-root" id="lb-world">
  <div class="ck-abs lb-pane" id="lb-pane"><div class="ck-abs lb-slide" id="lb-slide">${media || poster ? takeTag({ src: media, poster, id: 'lb-presenter', css: `${cam.css}transform-origin:${(foc.x * 100).toFixed(1)}% ${(foc.y * 100).toFixed(1)}%` }) : ''}</div><i class="ck-shade lb-lip"></i></div>
  <h1 class="ck-abs ck-type lb-title" id="lb-title" style="left:${x0}px;top:${titleTop}px;font-size:${head.size}px">${typeRows(head.rows, { cls: 'lb-w', mark: lastWords(P || head.rows.length > 1 ? 0 : 0), e })}</h1>
  ${items.map((it, i) => `<div class="ck-abs lb-lane${i ? '' : ' is-top'}" id="lb-r-${i}" style="height:${lanes[i].T.toFixed(1)}px;z-index:${n - i + 1}">
    ${i ? `<i class="ck-abs lb-bar" id="lb-b-${i}"></i>${body(it, i, false)}` : `${fits ? '' : body(it, i, false)}<div class="ck-abs lb-hot" id="lb-b-0">${body(it, i, true)}</div>`}
  </div>`).join('')}
</div>`,
    css: `${cutCSS}${objectCSS}
.lb-root{transform-origin:50% 50%}
.lb-pane{inset:0;background:#0b0d10;overflow:hidden}
.lb-slide{inset:0}
.lb-lip{inset:0;background:${P ? 'linear-gradient(180deg,transparent 70%,rgb(5 7 9/.5))' : 'none'}}
.lb-title{margin:0;line-height:1;color:var(--canvas-ink);white-space:nowrap;z-index:9}
.lb-lane{left:0;top:0;width:${W}px;color:var(--canvas-ink)}
.lb-bar{left:0;top:0;width:${W}px;height:100%;background:color-mix(in srgb,var(--canvas-ink) 15%,var(--bg))}
.lb-hot{left:0;top:0;width:${W}px;height:100%;background:var(--accent);color:var(--accent-ink)}
.lb-row,.lb-v{top:0;display:flex;align-items:center;white-space:nowrap;transform-origin:0 50%}
.lb-v{left:0}
.lb-row .ck-type,.lb-v .ck-type{line-height:1;display:block}
.lb-v .ck-reel{display:inline-flex}.lb-v .ck-fix{white-space:pre}
.lb-logo{display:block;flex:none;margin-right:.24em}
.lb-lane:not(.is-top) .lb-rank{opacity:.55}
`,
    js: cutJS(6.8, `
const K=CUT.keyed,TAN=${TAN.toFixed(5)},n=${n},y0=${y0.toFixed(1)},g=${g},x0=${x0},hs=${short.toFixed(1)},PAD=${PAD};
const lane=${JSON.stringify(lanes)},at=${JSON.stringify(at)};
// open(i): the slot of lane i, 0 closed, 1 open. A newer lane always opens above the older ones.
const open=(i,t)=>i<0?0:K(i?[[at[i]-.12,0],[at[i]+.24,1,'over']]:[[at[0]-.44,0],[at[0]-.3,-.06,'io'],[at[0]+.02,1,'whip']],t);
const tight=(i,t)=>i?open(i-1,t):0;
const high=(i,t)=>lane[i].T+(hs-lane[i].T)*(i?tight(i,t):0);
const scale=(i,t)=>1+(lane[i].k-1)*tight(i,t);
const above=(i,t)=>{let y=y0;for(let j=0;j<i;j++)y+=open(j,t)*(high(j,t)+g);return y};
const tip=(L,h)=>'polygon(0 0,'+(L+h/2*TAN).toFixed(1)+'px 0,'+(L-h/2*TAN).toFixed(1)+'px '+h.toFixed(1)+'px,0 '+h.toFixed(1)+'px)';
// The leader runs free until it meets the picture, then has to push it.
const wall=${base.toFixed(1)},end=${final.toFixed(1)},touch=Math.min(lane[0].L,wall-(y0+lane[0].T/2)*TAN-9),a0=at[0],push=${P ? 'false' : 'lane[0].L>touch+4'};
const run=push?[[a0,-lane[0].L-90],[a0+.2,touch-lane[0].L,'in'],[a0+.66,0,'out']]:[[a0,-lane[0].L-Math.max(90,${fits ? 90 : W})],[a0+.34,0,'out']];
const slide=(i,t)=>i?K([[at[i],-${W}],[at[i]+.46,0,'out']],t):K(run,t);
lane.forEach((q,i)=>{
 add('#lb-r-'+i,{x:t=>slide(i,t),y:t=>above(i,t),o:[[at[i]-.01,0],[at[i],1,'hold']]});
 add('#lb-b-'+i,{each(el,t){el.style.clipPath=tip(q.L,high(i,t))}});
 add('.lb-row-'+i,{s:t=>scale(i,t),y:t=>(high(i,t)-q.T)/2,shutter:0});
 // The figure rides the front end of its bar, inside when there is room for it.
 add('.lb-v-'+i,{s:t=>scale(i,t),y:t=>(high(i,t)-q.T)/2,shutter:0,x:t=>{const k=scale(i,t),p=PAD*q.f*k;return q.inside?q.L-p-high(i,t)*TAN*.42-q.vw*k:Math.max(q.L,x0+q.name*k)+p}});
});
${figure && fits ? figure.js(lead + .06, lead + 1.08) : ''}
rise('.lb-w',.34,{gap:.06,dur:.56});
const hitAt=a0+${P ? '0' : '(push?.2:.1)'};
${P ? `
// Tall frame: the stack itself drives the picture down, one slot at a time.
const edge=t=>K([[.06,0],[.62,y0+8,'whip']],t)+lane.reduce((s,q,i)=>s+open(i,t)*(high(i,t)+g),0)+K([[a0,0],[a0+.14,16,'out'],[a0+.5,0,'io']],t);
const faceY=t=>{const y=edge(t);return y+(${H}-y)*.4};
add('#lb-pane',{each(el,t){el.style.clipPath='inset('+edge(t).toFixed(1)+'px 0 0 0)'}});
add('#lb-slide',{y:t=>Math.max(${(H - cam.h - cam.t).toFixed(1)},Math.min(edge(t)-(${cam.t.toFixed(1)}),faceY(t)-${cam.faceY.toFixed(1)}))});
` : `
const edge=t=>{const q=lane[0],c=push&&t>=a0?slide(0,t)+q.L+(y0+q.T/2)*TAN+9:0;let x=K([[.06,-${(H * TAN).toFixed(0)}],[.66,wall,'whip']],t);
 for(let i=1;i<n;i++)x=Math.max(x,t<at[i]?0:slide(i,t)+lane[i].L+(above(i,t)+high(i,t)/2)*TAN+9);
 return Math.max(x,c)+K([[a0+.3,0],[a0+.52,push?20:8,'out'],[a0+.98,0,'io']],t)};
const faceX=t=>{const m=Math.max(0,edge(t)-${(H / 2 * TAN).toFixed(1)});return (m+${W})/2+m*.012};
add('#lb-pane',{each(el,t){const x=edge(t);el.style.clipPath='polygon('+x.toFixed(1)+'px 0,100% 0,100% 100%,'+(x-${(H * TAN).toFixed(1)}).toFixed(1)+'px 100%)'}});
add('#lb-slide',{shutter:.45,x:t=>Math.max(${(W - cam.w - cam.l).toFixed(1)},Math.min(edge(t)-(${(H * TAN + cam.l).toFixed(1)}),faceX(t)-${cam.faceX.toFixed(1)}))});
`}
add('#lb-presenter',{s:[[0,1.06],[.9,1,'out'],[hitAt,1.015,'lin'],[hitAt+.14,1.06,'out'],[6.8,1.09,'lin']],dr:hit(hitAt,.5,5,9),shutter:0});
const jx=hit(hitAt,${P ? 0 : 10},7,10),jy=sum(hit(hitAt+.01,${P ? 11 : 5},6.5,9)${items.slice(1).map((_, i) => `,hit(${(at[i + 1] + .16).toFixed(2)},2.6,8,14)`).join('')});
add('#lb-world',{s:t=>K([[0,1],[a0,1.004,'lin'],[6.8,1.02,'lin']],t)+Math.abs(jx(t))*2.3/${W}+Math.abs(jy(t))*2.3/${H},dx:jx,dy:jy,shutter:0});
`),
  };
}

export const inputs = {
  "required": [
    "title",
    "items"
  ],
  "copyFields": [],
  "extra": [],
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
  "role": "readout",
  "base": "rules",
  "alternate": "grid",
  "frame": "rail",
  "id": 64,
  "portrait": "native",
  "anchor": "lb-root",
  "media": true,
  "light": {
    "wide": "n",
    "tall": "n",
    "cue": 0.62,
    "span": 5.51,
    "action": "winner holds while labels settle"
  },
  "note": "Count down from last place. Every new lane takes the top slot and drives the older ones down one step. Draw all bars from the frame edge on one scale, normalised for thousand, million, billion and trillion. Only the leader gets the accent, and its bar has to hit the speaker's picture and push it aside. Keep the supplied order, logos and amounts.",
  "css": "",
  "tallCSS": "",
  "set": "plain/linen",
  "imageSlots": []
};
