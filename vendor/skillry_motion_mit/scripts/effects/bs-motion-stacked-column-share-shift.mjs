import {emptyCopy} from '../content.mjs';
// #037 Share Shift Stacked Columns: the columns stand edge to edge. The winning share pushes up from the floor of one column after the other like a flight of stairs and the camera climbs it, then the last column takes the room of the others and carries its figure as the largest thing in the frame.
import { cutCSS, cutJS, objectCSS, reel, setType, typeRows, widthOf, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-stacked-column-share-shift',
  name: 'Share Shift Stacked Columns',
  category: 'data',
  duration: 7.0,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: false,
};

export const defaults = {
  title: "Who makes the world's chips",
  series: [
    { name: 'US', color: '#3b82f6' },
    { name: 'Japan', color: '#ef4444' },
    { name: 'Korea', color: '#f59e0b' },
    { name: 'Other', color: '#94a3b8' },
  ],
  years: [
    { y: '1978', v: [70, 24, 0, 6] },
    { y: '1984', v: [40, 54, 1, 5] },
    { y: '1990', v: [18, 68, 10, 4] },
    { y: '1996', v: [18, 45, 31, 6] },
    { y: '2002', v: [23, 21, 44, 12] },
    { y: '2008', v: [17, 16, 51, 16] },
    { y: '2016', v: [21, 1, 74, 4] },
    { y: '2024', v: [22, 1, 71, 6] },
  ],
  callout: { series: 2, label: 'Korea' },
};

export default function build({ data: raw = {}, authored, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) }, js = JSON.stringify, T = v => +v.toFixed(4);
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 }), floor = H - S.bottom, M = P ? 50 : slim ? 50 : 66;
  const series = (Array.isArray(d.series) && d.series.length ? d.series : defaults.series).slice(0, 4).map(s => String(s?.name ?? '').trim()), years = (Array.isArray(d.years) && d.years.length ? d.years : defaults.years).slice(0, 8), n = years.length, last = n - 1;
  const co = d.callout || {}, lead = Number.isInteger(co.series) && co.series >= 0 && co.series < series.length ? co.series : Math.min(2, series.length - 1), who = String(co.label || series[lead] || '').trim(), title = String(d.title ?? '').trim();
  // Shares of every column. The winning series stands on the floor, the others rest on top of it in their given order.
  const total = v => (Array.isArray(v) ? v.reduce((a, b) => a + Math.max(0, Number(b) || 0), 0) : 0) || 1, order = [lead, ...series.map((_, i) => i).filter(i => i !== lead)];
  const parts = years.map(r => { const t = total(r?.v); return order.map(i => Math.max(0, Number(r?.v?.[i]) || 0) / t); }), share = parts.map(p => p[0]), pct = share.map(s => Math.round(s * 100) + '%');

  const headT = P ? (tall ? 150 : 52) : 42, head = title ? setType(title, { w: W - M * 2, h: P ? (tall ? 310 : 170) : 156, max: P ? 170 : 154, lines: P ? 2 : 1, lh: .98 }) : { size: 0, rows: [] };
  const top = title ? Math.round(headT + head.rows.length * head.size * .98 + (P ? 38 : 32)) : 0, full = H - top, gap = P ? 4 : 5;
  // First all columns are equal, at the end the last one has the width of a poster.
  const even = W / n, wide = n < 2 ? W : Math.max(even, W * (P ? .43 : slim ? .43 : n > 5 ? .43 : .48)), slimW = n < 2 ? 0 : (W - wide) / last, cap = i => top + full * (1 - share[i]);

  // Stair labels: figure over year. Inside the share when it is tall enough, above it when it is not.
  const labW = (n < 2 ? 200 : Math.min(even, slimW)) - gap - (P ? 6 : 14), ys = Math.floor(Math.min(P ? 46 : 54, ...years.map(y => labW / (widthOf(y?.y) + .06)))), ps = Math.floor(Math.min(P ? 66 : 86, labW / (Math.max(...pct.map(widthOf)) + .06))), labH = ps * .98 + ys * 1.12;
  const inside = share.map((s, i) => cap(i) + 16 + labH <= floor + 8), seg = (i, k) => { let y = H; for (let a = 0; a < k; a++) y -= parts[i][a] * full; return [y - parts[i][k] * full, y]; };
  const labY = share.map((_, i) => { if (inside[i]) return cap(i) + 16; let y = Math.min(floor + 6, cap(i) - 10) - labH; for (let k = 1; k < order.length; k++) { const [a, b] = seg(i, k); if (a > y + labH * .1 && a < y + labH - 6 && a - labH - 8 > top) { const up = k + 1 < order.length ? seg(i, k + 1)[0] : top; if (a - labH - 8 > up - 4) y = a - labH - 8; } } return y; });

  // Names of the other series: each stands in the segment that gives it the most room.
  const spots = [], left = [];
  order.slice(1).forEach((s, j) => { const k = j + 1; let best = null; for (let i = 0; i < n; i++) { let [a, b] = seg(i, k); b = Math.min(b, floor); a = Math.max(a, top); if (i !== last && labY[i] < b && labY[i] + labH > a) { if (labY[i] - a > b - labY[i] - labH) b = labY[i] - 8; else a = labY[i] + labH + 8; } const h = b - a, w = i === last ? 0 : slimW - gap; if (n > 1 && !w) continue; const fit = P ? Math.min(w * .74, (h - 20) / (widthOf(series[s]) || 1)) : Math.min(h * .82, ((n < 2 ? W * .4 : w) - 22) / (widthOf(series[s]) || 1)); if (!best || Math.min(fit, 62) + h * .02 > Math.min(best.fit, 62) + best.h * .02) best = { i, k, s, a, b, h, fit }; } if (best && best.fit >= 28) spots.push(best); else if (series[s]) left.push({ s, k }); });
  const nf = spots.length ? Math.floor(Math.min(P ? 62 : 70, Math.max(30, Math.min(...spots.map(x => x.fit))))) : 40;

  // The last figure.
  const lw = wide - (P ? 56 : 96), inH = floor - cap(last), up = cap(last) - top, low = inH >= up * .8 || inH > 330, zone = low ? { a: cap(last) + (P ? 26 : 20), b: floor + (P ? 6 : 8) } : order.slice(1).map((_, j) => seg(last, j + 1)).map(([a, b]) => ({ a: a + 14, b: b - 12 })).sort((x, y) => y.b - y.a - x.b + x.a)[0] || { a: top + 20, b: cap(last) - 12 };
  const yText = String(years[last]?.y ?? ''), nameF = who ? Math.min(P ? 104 : 112, (zone.b - zone.a) * .28, lw / (widthOf(who) + (P ? 0 : widthOf(yText) * .7) + .5)) : 0, yearF = Math.min(nameF * .7 || 80, lw / (widthOf(yText) + .1)), figW = Array.from(pct[last]).reduce((a, c) => a + (/\d/.test(c) ? .468 : widthOf(c)), 0), bigF = Math.floor(Math.min(lw / (figW + .06), (zone.b - zone.a - Math.max(nameF, yearF) * 1.1 - (P ? yearF * 1.1 : 0)) / .98, 620)), fig = reel(pct[last], bigF, { id: 'sc-fig', from: last ? Math.round(share[last - 1] * 100) : 0, e });
  const blockH = Math.max(nameF, yearF) * 1.1 + (P && who ? yearF * 1.1 : 0) + bigF * .98, blockT = low ? zone.a + Math.max(0, Math.min(P ? 60 : 30, (zone.b - zone.a - blockH) * .4)) : zone.b - blockH;

  // One hop per column, quicker in the middle of the climb.
  const t0 = .02, t1 = n < 2 ? .1 : n < 4 ? 2.3 : 3.12, hop = years.map((_, i) => T(n < 2 ? t0 : !i ? -.2 : t0 + (t1 - t0) * (i / last) ** 1.22 + (i % 2 ? .02 : 0))), spread = T(hop[last] + (n < 2 ? .5 : .62)), settle = T(spread + .74), say = T(Math.max(settle + .02, 4.5));
  const z0 = P ? Math.min(3, W / even / 2.3) : Math.min(2.15, Math.max(1.15, W / even / 3.8)), look = i => ({ x: (i + .5) * even, y: inside[i] ? labY[i] + labH * .5 : (labY[i] + labH * .5) * .4 + Math.min(H, cap(i)) * .6, z: Math.max(1, z0 - (z0 - 1) * .22 * i / Math.max(1, last)) });
  const pose = o => { const x = Math.min(0, Math.max(W * (1 - o.z), W * .5 - o.x * o.z)), y = Math.min(0, Math.max(H * (1 - o.z), H * (P ? .5 : .52) - o.y * o.z)); return [T(x), T(y), T(o.z)]; };
  const cam = [[0, ...pose({ ...look(0), z: z0 * 1.05 })]]; years.forEach((_, i) => { if (i) cam.push([T(hop[i] - .13), ...cam[cam.length - 1].slice(1, 4)]); cam.push([T(hop[i] + .22), ...pose(look(i)), 'soft']); }); cam.push([spread, ...cam[cam.length - 1].slice(1, 4)], [settle, 0, 0, 1, 'io'], [7, 0, 0, 1.012, 'lin']);
  const track = j => js(cam.map(c => (typeof c[4] === 'string' ? [c[0], c[j], c[4]] : [c[0], c[j]])));
  const tones = [31, 20, 12];
  return {
    duration: 7,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck sc-root"><div class="ck-abs sc-cam" id="sc-cam">
  ${title ? `<h1 class="ck-abs ck-type sc-title" style="left:${M - 4}px;top:${headT}px;font-size:${head.size}px">${typeRows(head.rows, { cls: 'sc-w', e })}</h1>` : ''}
  ${years.map((r, i) => `<div class="ck-abs sc-col" data-i="${i}" style="top:${top}px;height:${full}px">${order.map((s, k) => `<i class="ck-abs sc-seg${k ? '' : ' is-lead'}" data-k="${k}"${k ? ` style="--mix:${tones[(k - 1) % 3]}%"` : ''}></i>`).join('')}</div>`).join('')}
  ${spots.map(x => `<span class="ck-abs ck-type sc-name${P ? ' is-turned' : ''}" data-i="${x.i}" data-y="${((x.a + x.b) / 2).toFixed(1)}" style="top:0;left:0;font-size:${nf}px">${e(series[x.s])}</span>`).join('')}
  ${years.map((r, i) => `<div class="ck-abs sc-lab${inside[i] ? ' is-in' : ''}" data-i="${i}" style="left:0;top:${labY[i].toFixed(1)}px"><b class="ck-type" data-roll style="font-size:${ps}px">${pct[i]}</b><span class="ck-type" style="font-size:${ys}px">${e(r?.y ?? '')}</span></div>`).join('')}
  <div class="ck-abs sc-end${low ? ' is-in' : ''}" id="sc-end" style="left:${(W - wide + (P ? 28 : 44)).toFixed(1)}px;top:${blockT.toFixed(1)}px;width:${lw.toFixed(1)}px"><div class="sc-line"><span class="ck-type" style="font-size:${nameF.toFixed(0)}px">${e(who)}</span><span class="ck-type" style="font-size:${yearF.toFixed(0)}px">${e(yText)}</span></div>${fig.html}</div>
  ${left.length ? `<div class="ck-abs sc-more" id="sc-more" style="right:${M}px;top:${(top + 12).toFixed(0)}px">${left.map(x => `<span class="ck-type">${e(series[x.s])}</span>`).join('')}</div>` : ''}
</div></div>`,
    css: `${cutCSS}${objectCSS}
.sc-cam{inset:0;transform-origin:0 0}
.sc-title{margin:0;line-height:.98;white-space:nowrap}
.sc-col{left:0;overflow:hidden;background:var(--bg)}
.sc-seg{left:0;width:100%;bottom:0;background:color-mix(in srgb,var(--canvas-ink) var(--mix),var(--bg))}
.sc-seg.is-lead{background:var(--accent);box-shadow:0 10px 0 color-mix(in srgb,#fff 44%,var(--accent)) inset,0 -26px 34px -10px rgb(0 0 0/.36)}
.sc-lab{display:flex;flex-direction:column;align-items:center;width:0;color:var(--canvas-ink)}.sc-lab.is-in{color:var(--accent-ink)}
#cm-stage .sc-lab :is(b,span){white-space:nowrap}.sc-lab b{font-weight:400;line-height:.98}.sc-lab span{line-height:1.1;opacity:.82}
.sc-name{white-space:nowrap;line-height:1;color:var(--canvas-ink)}
.sc-end{color:var(--canvas-ink);transform-origin:0 100%}.sc-end.is-in{color:var(--accent-ink)}
.sc-line{display:flex;${P ? 'flex-direction:column;align-items:flex-start' : 'align-items:baseline;justify-content:space-between'};white-space:nowrap}.sc-line span{line-height:1.08}
.sc-more{display:flex;gap:28px;font-size:44px;color:var(--canvas-ink)}
`,
    js: cutJS(7, `
const K=CUT.keyed,n=${n},W=${W},full=${full},gap=${gap},hop=${js(hop)},parts=${js(parts.map(p => p.map(T)))},spread=${spread},settle=${settle},even=${T(even)},wide=${T(wide)},thin=${T(slimW)};
// All columns read their place from one function, so the room the last one takes is taken from the others in the same frame.
const open=t=>K([[spread,0],[spread+.6,1,'over']],t),col=(i,t)=>{const o=open(t),w=even+(thin-even)*o;return i===n-1?{x:w*(n-1),w:W-w*(n-1)}:{x:w*i,w};};
const climb=(i,t)=>K([[hop[i],0],[hop[i]+.26,1.045,'out'],[hop[i]+.5,1,'soft']],t);
add('.sc-col',(el,i)=>{const s=[...el.children],p=parts[i],free=Math.max(.0001,1-p[0]);return {each(el,t){const c=col(i,t),r=Math.min(1,p[0]*climb(i,t));el.style.left=c.x.toFixed(1)+'px';el.style.width=Math.max(0,c.w-(i===n-1?0:gap)).toFixed(1)+'px';
 let y=0;s.forEach((q,k)=>{const h=k?p[k]/free*(1-r):r;q.style.bottom=(y*full).toFixed(1)+'px';q.style.height=Math.max(0,h*full-(h>.004&&k?3:0)).toFixed(1)+'px';y+=h;});}};});
add('.sc-lab',el=>{const i=+el.dataset.i;return {x:t=>{const c=col(i,t);return c.x+(c.w-gap)/2;},y:[[hop[i]+.02,90],[hop[i]+.3,0,'over']],s:[[hop[i]+.02,.5],[hop[i]+.3,1,'over']],o:i===n-1?[[hop[i]+.02,0],[hop[i]+.08,1,'lin'],[spread,1],[spread+.12,0,'lin']]:[[hop[i]+.02,0],[hop[i]+.08,1,'lin']],shutter:0};});
add('.sc-name',el=>{const i=+el.dataset.i,y=+el.dataset.y;return {x:t=>{const c=col(i,t);return c.x+(c.w-gap)/2-el.offsetWidth/2;},y:y-el.offsetHeight/2,r:${P ? -90 : 0},shutter:0,o:[[hop[i]-.3,0],[hop[i]+.05,1,'lin']]};});
// Up the stairs, one landing at a time, then back to see the whole flight.
add('#sc-cam',{x:${track(1)},y:${track(2)},s:${track(3)},dy:sum(...hop.map((h,i)=>hit(h+.24,i===n-1?10:4,7,11)),hit(spread+.42,8,5,9)),shutter:.35});
add('#sc-end',{x:t=>(1-Math.min(1,open(t)))*${Math.round(wide * .5)},s:[[spread+.02,.42],[spread+.62,1,'over']],o:[[spread+.02,0],[spread+.14,1,'lin']]});
${fig.js(+(spread + .06).toFixed(2), +(spread + 1).toFixed(2))}
${left.length ? `add('#sc-more',{o:[[settle,0],[settle+.3,1,'lin']]});` : ''}
${title ? `add('.sc-w',(el,i)=>({y:[[${say}+i*.06,${Math.round(head.size * 1.36)}],[${say}+i*.06+.44,0,'out']],k:[[${say}+i*.06,-9],[${say}+i*.06+.6,0,'over']],o:[[${say}+i*.06-.01,0],[${say}+i*.06,1,'hold']]}));` : ''}
`),
  };
}

export const inputs = {
  "required": [
    "title",
    "series",
    "years",
    "callout"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {
    "series": [
      1,
      4
    ],
    "years": [
      1,
      8
    ]
  },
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
  "role": "plot",
  "base": "grid",
  "alternate": "dots",
  "frame": "canvas",
  "id": 37,
  "portrait": "native",
  "anchor": "sc-root",
  "media": false,
  "light": {
    "wide": "e",
    "tall": "s",
    "cue": 0.6,
    "span": 5.67,
    "action": "shares change sides"
  },
  "note": "Stand the columns edge to edge and put the winning series on the floor of each one, so its shares read as a flight of stairs. The camera climbs one landing per period. When the last column is reached it pushes the others aside and carries its figure as the largest thing in the frame. All heights are true shares of one hundred percent. The other series stay in quiet tones and are named once, where they had the most room.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
