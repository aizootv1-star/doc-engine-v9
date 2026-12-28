import {emptyCopy} from '../content.mjs';
// #302 Branch by Branch: one limb grows out from under the source line, runs to its first word and throws side shoots back down the stem. Every word opens from its twig like a leaf and the wood gives under its weight. The last shoot is late.
import { cutCSS, cutJS, setType, typeRows, widthOf, esc } from './_cut-kit.mjs';

export const defaults = {
  roots: ['One recording'],
  branches: [
    { label: 'Long video' },
    { label: 'Shorts' },
    { label: 'Podcast' },
    { label: 'Newsletter' },
  ],
  rootShift: true,
  connectorStyle: 'solid',
};

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-diagram-branch-reveal',
  name: 'Branch by Branch',
  category: 'diagram',
  description: 'One root splits into branches that draw and land one at a time. Use it for breakdowns or repurposing.',
  duration: 7,
};

// Centre line of a limb: chained cubics sampled into points.
const curve = (segs, m = 26) => segs.flatMap(([a, b, c, d], k) => Array.from({ length: m + (k === segs.length - 1 ? 1 : 0) }, (_, i) => {
  const u = i / m, v = 1 - u, f = q => v * v * v * a[q] + 3 * v * v * u * b[q] + 3 * v * u * u * c[q] + u * u * u * d[q];
  return [f(0), f(1)];
}));

export default function build({ data: raw = {}, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) }, D = 7;
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const root = String((Array.isArray(d.roots) && d.roots[0]) || defaults.roots[0] || ''), kick = String((raw || {}).sourceHeading ?? (isAuthor ? '' : 'Source')).trim();
  const list = (Array.isArray(d.branches) && d.branches.length ? d.branches : defaults.branches).slice(0, 5).map(b => typeof b === 'string' ? { label: b } : { label: String(b?.label ?? ''), verified: b?.verified });
  const n = list.length, shift = d.rootShift !== false, dash = String(d.connectorStyle || '').toLowerCase() === 'dashed';

  // The source line. In a wide frame the limb runs under it, in a tall one it climbs beside it.
  const kh = kick ? (P ? 84 : 86) : 0;
  const box = P ? { x: tall ? 268 : 250, w: W - (tall ? 268 : 250) - 52, h: tall ? 400 : 290 } : { x: slim ? 52 : 80, w: slim ? 500 : 800, h: 560 };
  const rt = setType(root, { w: box.w, h: box.h, max: P ? 230 : 262, lines: 3, lh: .96 }), rh = rt.rows.length * rt.size * .96, rw = Math.max(...rt.rows.map(widthOf), .5) * rt.size;
  const floor = P ? H - S.bottom + (tall ? 4 : 30) : H * .83;
  const ry = P ? floor - rh : floor - (slim ? 84 : 118) - rh;

  // Tips. Uneven steps out from the stem, one row each.
  const y0 = P ? (tall ? 168 : 74) : 74, y1 = P ? ry - kh - (tall ? 70 : 34) : H - S.bottom + 40, rowH = Math.min((y1 - y0) / n, P ? 300 : 330), y00 = P ? y0 + Math.max(0, (y1 - y0 - rowH * n) * .3) : y0 + (y1 - y0 - rowH * n) / 2;
  const step = P ? [70, 0, 96, 24, 60] : slim ? [44, 86, 30, 0, 26] : [74, 150, 96, 0, 40];
  const tipX = P ? (tall ? 226 : 230) : slim ? W * .53 : W * .56;
  const tips = list.map((_, i) => [tipX + step[i % 5], y00 + rowH * (i + .5)]);
  const chk = list.map(b => b.verified !== false), gap = 26;
  const types = list.map((b, i) => setType(b.label, { w: W - tips[i][0] - gap - (P ? 48 : slim ? 50 : 76) - (chk[i] ? (P ? 128 : 136) : 0), h: rowH * .9, max: P ? 172 : 190, lines: 2, lh: .98 }));
  const ts = Math.min(...types.map(t => t.size));

  // The limb and where the shoots leave it.
  const t0 = tips[0], base = P ? [168, H + 560] : [-560, H * 1.0], knee = P ? [122, ry - 40] : [slim ? W * .345 : W * .385, H * .845];
  const stem = curve(P
    ? [[base, [150, H * .98], [152, ry + 190], knee], [knee, [96, ry - 320], [t0[0] - 130, t0[1] + 210], t0]]
    : [[base, [W * -.05, H * .95], [knee[0] - W * .18, H * .866], knee], [knee, [knee[0] + W * .15, H * .825], [t0[0] - W * .085, t0[1] + 50], t0]]);
  // Every twig is long enough to be seen beside the stem.
  if (P) tips.slice(1).forEach(p => { const q = stem.reduce((a, b) => (Math.abs(b[1] - p[1]) < Math.abs(a[1] - p[1]) ? b : a)); p[0] = Math.min(tipX + 96, Math.max(p[0], q[0] + 92)); });
  const run = [0]; for (let j = 1; j < stem.length; j++) run.push(run[j - 1] + Math.hypot(stem[j][0] - stem[j - 1][0], stem[j][1] - stem[j - 1][1]));
  // Fraction of the stem at which the tip passes a line in the frame.
  const at = v => part(Math.max(1, stem.findIndex(q => (P ? q[1] <= v : q[0] >= v))));
  const part = k => run[k] / run[run.length - 1];
  const shoots = tips.slice(1).map((p, i) => {
    const want = Math.min(p[1] + (P ? Math.min(150, rowH * .7) : 118), P ? ry - 30 : H * .845);
    let k = 0, best = 1e9;
    stem.forEach((q, j) => { const v = Math.abs(q[1] - want) + (q[0] > p[0] - (P ? 60 : 130) ? 400 : 0); if (j > 12 && j < stem.length - 6 && v <= best) { best = v; k = j; } });
    const a = stem[k], b = stem[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, reach = Math.hypot(p[0] - a[0], p[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    return { at: part(k), pts: curve([[a, [a[0] + ux * reach * .42, a[1] + uy * reach * .42], [p[0] - reach * .46, p[1] + (P ? 34 : 26) * (i % 2 ? -.4 : 1)], p]], 30) };
  });

  // Time. The limb takes the first word, two shoots follow close together, the last one lets the viewer wait.
  const far = 1.68, gapT = n > 4 ? .56 : .66, go = [.02], land = [far];
  for (let i = 1; i < n; i++) { const late = i === n - 1 && n > 2 ? .74 : 0; go[i] = land[i - 1] + gapT - .42 + late; land[i] = go[i] + (late ? .84 : .5); }
  if (n === 2) { go[1] += .5; land[1] += .7; }
  const r3 = v => +v.toFixed(3), js = v => JSON.stringify(v), flat = p => p.map(q => q.map(r3));
  const end = land[n - 1];

  // Camera: close on the source, then back with the limb until the whole branch is in frame.
  const c0 = { x: P ? W * .5 : box.x + rw / 2, y: ry - kh / 2 + rh / 2 + (P ? 0 : 84) }, z0 = !shift ? 1 : P ? 1.14 : Math.min(1.5, (W * .88) / rw, (H * .9) / (rh + kh + 210)), z1 = shift ? 1.07 : 1.02;
  const seat = (z, wx, wy, sx, sy) => [sx - wx * z, sy - wy * z];
  const A = shift ? seat(z0, c0.x, c0.y, W * .5, P ? H * .5 : H * .47) : [0, 0], B = P ? seat(z1, 0, H * .3, 0, H * .32) : seat(z1, W, H * .42, W * 1.03, H * .45);
  const leaf = [...shoots.map((s, i) => ({ on: i + 1, u: P ? .44 : .56, side: P !== !!(i % 2) ? 1 : -1, k: P ? .82 : 1 })), { on: 0, u: shoots[0] ? shoots[0].at + (1 - shoots[0].at) * .46 : .8, side: 1, k: .8 }, { on: 0, u: P ? .47 : shoots[1] ? (shoots[0].at + shoots[1].at) / 2 + .02 : .66, side: -1, k: 1.1 }];
  const lift = P ? 58 : 70;

  return {
    duration: D,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck br-root"><div class="ck-abs br-world" id="br-world">
  <svg class="ck-abs br-wood" id="br-wood" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${leaf.map((_, i) => `<path id="br-leaf-${i}" d="M0 0C${lift * .3} ${-lift * .62} ${lift * 1.1} ${-lift * .6} ${lift * 1.75} ${-lift * .1}C${lift * 1.1} ${lift * .3} ${lift * .4} ${lift * .3} 0 0Z"/>`).join('')}${list.map((_, i) => `<path id="br-limb-${i}"/>`).join('')}</svg>
  <div class="ck-abs br-src" style="left:${box.x}px;top:${(ry - kh).toFixed(0)}px">
    ${kick ? `<p class="ck-type br-kick" style="height:${kh}px;font-size:${P ? 58 : 60}px">${typeRows([kick], { cls: 'br-kw', e })}</p>` : ''}
    <h1 class="ck-type br-name" style="font-size:${rt.size}px">${typeRows(rt.rows, { cls: 'br-w', e })}</h1>
  </div>
  ${list.map((b, i) => { const rows = setType(b.label, { w: types[i].size * 40, h: ts * .98 * types[i].rows.length, max: ts, lines: 1 }).rows.length ? types[i].rows : [b.label]; return `
  <div class="ck-abs br-bob" id="br-bob-${i}"><div class="ck-abs br-word" id="br-word-${i}" style="left:${gap}px;top:${(-ts * .98 * rows.length * .53).toFixed(1)}px;font-size:${ts}px"><span class="ck-type">${rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</span>${chk[i] ? `<svg class="ck-ink br-chk" id="br-chk-${i}" viewBox="0 0 100 100" width="${(ts * .62).toFixed(0)}" height="${(ts * .62).toFixed(0)}" aria-hidden="true"><path d="M10 56 C20 63 28 72 34 86 C46 54 66 30 92 10" pathLength="1" fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg>` : ''}</div></div>`; }).join('')}
</div></div>`,
    css: `${cutCSS}
.br-world{inset:0;transform-origin:0 0}
.br-wood{left:0;top:0;overflow:visible;fill:var(--accent)}
.br-src{color:var(--canvas-ink);white-space:nowrap}
.br-kick{margin:0;line-height:1;color:var(--muted)}
.br-name{margin:0;line-height:.96}
.br-bob{left:0;top:0;width:2px;height:2px}
.br-word{display:flex;align-items:center;gap:.2em;white-space:nowrap;color:var(--canvas-ink);transform-origin:0 50%}.br-word .ck-type{display:block;line-height:.98}
.br-chk{flex:none;color:var(--accent)}
`,
    js: cutJS(D, `
const K=CUT.keyed,H=${H},W=${W},tall=${P},n=${n},go=${js(go.map(r3))},land=${js(land.map(r3))};
const limbs=${js([{ at: 0, pts: flat(stem) }, ...shoots.map(s => ({ at: r3(s.at), pts: flat(s.pts) }))])};
for(const l of limbs){l.len=[0];for(let i=1;i<l.pts.length;i++)l.len.push(l.len[i-1]+Math.hypot(l.pts[i][0]-l.pts[i-1][0],l.pts[i][1]-l.pts[i-1][1]));l.all=l.len[l.len.length-1];}
// How far each limb has grown.
const grown=(i,t)=>i?K([[go[i],0],[land[i],1,i===n-1&&n>2?'io':'soft']],t):K([[0,${r3(at(P ? H * .86 : W * .12))}],[.62,${r3(at(P ? ry - 110 : W * .34))},'out'],[.98,${r3(at(P ? ry - H * .2 : W * .4))},'lin'],[land[0],1,'io']],t);
// A word drops its weight on the twig, the twig rings, and the whole branch takes a little of it.
const give=(i,t)=>{const u=t-land[i];return u<0?0:(${P ? 15 : 18}+(i===n-1&&n>2?12:0))*(1-Math.exp(-u*9)*Math.cos(u*13)*(1+.4*Math.exp(-u*2)))+${P ? 26 : 34}*Math.exp(-u*2.5)*Math.sin(u*9.2)};
const air=(i,t)=>Math.sin(t*1.5+i*1.9)*3.2;
const whole=t=>{let v=0;for(let i=0;i<n;i++){const u=t-land[i];if(u>0)v+=(i===n-1?15:8)*Math.exp(-u*2.3)*Math.sin(u*7.4)}return v+Math.sin(t*1.1)*2.4};
const bend=(p,t)=>{const v=whole(t);if(tall){const q=Math.max(0,(H*.86-p[1])/H);return [p[0]+v*q*q*1.6,p[1]+v*q*.35]}const q=Math.max(0,(p[0]+90)/W);return [p[0],p[1]+v*q*q*2.6]};
const spot=(i,u,t)=>{const l=limbs[i],s=u*l.all;let k=1;while(k<l.len.length-1&&l.len[k]<s)k++;const f=(s-l.len[k-1])/(l.len[k]-l.len[k-1]||1),a=l.pts[k-1],b=l.pts[k],p=bend([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f],t);p[1]+=(give(i,t)+air(i,t)*Math.min(1,Math.max(0,(t-land[i])*2)))*u*u*(i?1:.8);return p};
const thick=i=>i?${P ? 24 : 27}:${P ? 96 : 116};
document.querySelectorAll('#br-wood path[id^=br-limb]').forEach((el,i)=>add(el,{each(el,t){
 const g=grown(i,t);if(g<=.002){el.setAttribute('d','');return}
 const L=limbs[i].all*g,m=Math.max(8,Math.round(84*g)),fat=thick(i)*(.55+.45*Math.min(1,g*1.1)),pt=[],rim=(k)=>{const u=k/m*g,q=Math.min(1,Math.max(0,L-u*limbs[i].all)/(i?90:300)),nose=1-Math.pow(1-q,2.2);return (fat*(i?Math.pow(1-u*.94,.86)*Math.min(1,.35+u*7):Math.pow(1-u*.97,1.35))*.5+(i?3.4:4))*nose*(1+.05*Math.sin(u*19+i*2)*(1-u))};
 for(let k=0;k<=m;k++)pt.push(spot(i,k/m*g,t));
 const L1=[],R1=[];for(let k=0;k<=m;k++){const a=pt[Math.max(0,k-1)],b=pt[Math.min(m,k+1)],q=Math.hypot(b[0]-a[0],b[1]-a[1])||1,w=rim(k),nx=-(b[1]-a[1])/q*w,ny=(b[0]-a[0])/q*w;L1.push([pt[k][0]+nx,pt[k][1]+ny]);R1.push([pt[k][0]-nx,pt[k][1]-ny]);}
 const f=q=>q[0].toFixed(1)+' '+q[1].toFixed(1);
 ${dash ? `let out='';const bit=Math.max(1,Math.round(m/(limbs[i].all*g/34)));for(let k=0;k<m;k+=bit*2){const z=Math.min(m,k+bit),l=L1.slice(k,z+1),r=R1.slice(k,z+1).reverse();out+='M'+l.concat(r).map(f).join('L')+'Z'}el.setAttribute('d',out);` : `el.setAttribute('d','M'+L1.concat(R1.reverse()).map(f).join('L')+'Z');`}
}}));
// Leaves open behind the growing tip.
${js(leaf)}.forEach((q,i)=>{const el=document.getElementById('br-leaf-'+i);add(el,{each(el,t){const g=grown(q.on,t),a=spot(q.on,q.u,t),b=spot(q.on,Math.min(1,q.u+.02),t),dir=Math.atan2(b[1]-a[1],b[0]-a[0])*57.3,s=q.k*Math.max(0,Math.min(1,(g-q.u)*4)),pop=s*(1+.25*Math.sin(Math.min(1,s)*3.1416));el.setAttribute('transform','translate('+a[0].toFixed(1)+' '+a[1].toFixed(1)+') rotate('+(dir+q.side*(28+(1-s)*50)+Math.sin(t*1.7+i)*3).toFixed(2)+') scale('+pop.toFixed(3)+' '+(pop*(q.side>0?-1:1)).toFixed(3)+')')}})});
for(let i=0;i<n;i++){const a=land[i]-.06;
 add('#br-bob-'+i,{x:t=>spot(i,1,t)[0],y:t=>spot(i,1,t)[1],r:t=>{const u=t-land[i];return u<0?0:${P ? 5.2 : 4.4}*Math.exp(-u*2.5)*Math.sin(u*9.2+.5)+.5*Math.sin(t*1.5+i*1.9+.7)*Math.min(1,u)},shutter:.6});
 // The word is hinged on the twig and opens like a leaf.
 add('#br-word-'+i,{ry:[[a,-80],[a+.34,16,'out'],[a+.62,-6,'io'],[a+.9,0,'io']],sx:[[a,.7],[a+.4,1,'out']],o:[[a-.001,0],[a+.05,1,'lin']],lens:1500});
 const c=document.getElementById('br-chk-'+i);if(c)add(c,{draw:[[a+.44,0],[a+.74,1,'soft']],s:[[a+.44,.8],[a+.7,1.12,'out'],[a+.9,1,'io']]});}
${kick ? `rise('.br-kw',.3,{gap:.05,dur:.5});` : ''}
rise('.br-w',-.12,{gap:.12,dur:.6});
add('#br-world',{x:[[0,${r3(A[0])}],[.9,${r3(A[0] - (shift && !P ? 26 : 0))},'lin'],[${r3(far)},${r3(B[0])},'io'],[${r3(end + .5)},0,'io']],y:[[0,${r3(A[1])}],[.9,${r3(A[1])},'lin'],[${r3(far)},${r3(B[1])},'io'],[${r3(end + .5)},0,'io']],s:[[0,${r3(z0 * 1.03)}],[.9,${r3(z0)},'soft'],[${r3(far)},${r3(z1)},'io'],[${r3(end + .5)},1,'io'],[${D},1.01,'lin']],shutter:.7});
`),
  };
}

export const inputs = {
  "required": [
    "roots",
    "branches"
  ],
  "copyFields": [
    "sourceHeading"
  ],
  "extra": [
    "sourceHeading"
  ],
  "limits": {
    "branches": [
      1,
      5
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
  "role": "plan",
  "base": "draft",
  "alternate": "dots",
  "frame": "canvas",
  "id": 302,
  "portrait": "native",
  "anchor": "br-root",
  "media": false,
  "light": {
    "wide": "r",
    "tall": "r",
    "cue": 0.62,
    "span": 5.67,
    "action": "branch tips become visible"
  },
  "note": "Start close on the source line while a tapering limb grows under it, then pull back with the tip. Each word opens from its own twig and the twig bends under the weight, so nothing lands on a dead line. Keep the last shoot late. Set verified to false on a branch to omit its check, connectorStyle to dashed for planned branches, rootShift to false for a fixed frame.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
