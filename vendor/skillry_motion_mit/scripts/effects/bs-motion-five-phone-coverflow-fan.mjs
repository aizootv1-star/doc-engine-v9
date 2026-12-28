import {emptyCopy} from '../content.mjs';
// #021 Five Phone Fan: one phone with a running clock turns out to be five. They snap open like a hand fan, a light runs through them and wakes one job after the other, and the headline closes when the last one has reported.
import { cutCSS, cutJS, objectCSS, phone, setType, typeRows, stroke, INK, widthOf, esc } from './_cut-kit.mjs';
import { lmBrand, lmIcon } from './_lm-kit.mjs';

export const meta = {
  slug: 'bs-motion-five-phone-coverflow-fan',
  name: 'Five Phone Fan',
  category: 'ui',
  duration: 6.8,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: false,
};

export const defaults = {
  headline1: 'One agent.',
  headline2: 'Five jobs.',
  centerTimer: 42,
  phones: [
    { brand: 'notion', title: 'Notes', status: 'Synced' },
    { brand: 'figma-color', title: 'Specs', status: 'Ready' },
    { brand: 'claudecode-color', title: 'Claude', status: 'Live', isCenter: true },
    { brand: 'cursor', title: 'Code', status: 'Built' },
    { brand: 'vercel', title: 'Deploy', status: 'Live' },
  ],
};

export default function build({ data: raw = {}, esc: e = esc, theme = {}, width: W = 1920, height: H = 1080, portrait, safe }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) }, T = v => +v.toFixed(2);
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const list = (Array.isArray(d.phones) && d.phones.length ? d.phones : defaults.phones).slice(0, 5).map(p => ({ brand: String(p?.brand || ''), title: String(p?.title ?? ''), status: String(p?.status ?? ''), mid: !!p?.isCenter })), n = list.length;
  let front = n === 5 ? 2 : list.findIndex(p => p.mid); if (front < 0) front = Math.floor(n / 2);
  const secs = Math.max(0, Math.round(Number.isFinite(+d.centerTimer) ? +d.centerTimer : defaults.centerTimer || 0)), clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), last = clock(secs);
  const h1 = String(d.headline1 ?? '').trim(), h2 = String(d.headline2 ?? '').trim();
  const logo = (name, size) => { if (!name) return ''; const none = lmIcon('sparkle', { size, stroke: 'currentColor', sw: 2 }), m = lmBrand(name, { size, theme }); return m === none ? '' : m; };

  // Headline. In a wide frame both halves share a row over the fan, in a tall one they are two rows.
  const L = P ? S.side + 6 : S.side, padT = P ? (tall ? 150 : 56) : 54;
  const row1 = (W - L * 2) / (widthOf(h1) + widthOf(h2) + .32), stacked = tall || row1 < 84 && h1 && h2;
  const hs = Math.floor(stacked ? Math.min(P ? 176 : 100, (W - L * 2) / (Math.max(widthOf(h1), widthOf(h2)) + .06)) : Math.min(P ? 150 : 172, row1)), rowW = (widthOf(h1) + widthOf(h2) + .26) * hs;
  const p1 = stacked ? { x: L, y: padT } : { x: (W - rowW) / 2, y: padT }, p2 = stacked ? { x: L, y: padT + hs * 1.0 } : { x: (W - rowW) / 2 + (widthOf(h1) + .26) * hs, y: padT };
  const headB = padT + hs * (stacked ? 2.06 : 1.06);
  const big = setType(h1, { w: P ? W - L * 2 : W * .5 - L, max: P ? 270 : 280, lines: 2, h: P ? 300 : 620 }), bigAt = P ? { x: L, y: padT } : { x: L, y: (H - S.bottom + S.top - big.rows.length * big.size) / 2 }, bigRows = big.rows.length > 1;

  // Phones. The front one is widest. Behind it the others share one far pivot, or climb one step each in a tall frame.
  const fw = P ? (tall ? 760 : 700) : slim ? 390 : 520, fh = Math.round(fw * 2.06), bw = P ? fw - 26 : slim ? 350 : 462, bh = Math.round(bw * 2.06), others = n - 1;
  const step = P ? Math.min(tall ? 122 : 100, 560 / Math.max(1, others)) : 0, fx = W / 2, ft = P ? headB + (tall ? 58 : 38) + step * others : headB + (slim ? 30 : 34);
  const pivot = P ? 0 : 2050, order = list.map((_, i) => i).filter(i => i !== front);
  const place = list.map((_, i) => {
    if (i === front) return { r: 0, x: 0, y: 0, z: 20 };
    if (P) { const k = others - order.indexOf(i); return { r: -1.7 * k, x: 12 * k, y: -step * k, z: 20 - k }; }
    const k = i - front, a = Math.abs(k); return { r: k * (slim ? 8.1 : 10.8) * (a > 2 ? .9 : 1), x: 0, y: a * 10, z: 20 - a };
  });

  // Type inside the phones. One size for all titles behind, one for all states.
  const clip = P ? 0 : bw * .345, rowIn = bw - 24 - 96, tS = Math.floor(P ? Math.min(step * .45, 84, ...order.map(i => (rowIn - step * .6 - 40) / (widthOf(list[i].title) + widthOf(list[i].status) * .86 + 1.6))) : Math.min(slim ? 78 : 104, ...order.map(i => (bw - 24 - clip - 22) / (widthOf(list[i].title) + .06)))) || 60;
  const sS = Math.floor(P ? tS * .86 : Math.min(slim ? 52 : 66, ...order.map(i => (bw - 24 - clip - 22) / (widthOf(list[i].status) + 1.12)))) || 50, logoS = P ? step * .44 : slim ? 92 : 124;
  const cen = list[front], inW = fw - 24, room = H - S.bottom - ft + (P ? 46 : 0), cT = Math.floor(Math.min(P ? 88 : slim ? 74 : 98, (inW - (P ? 130 : 210)) / (widthOf(cen.title) + (P ? 1.4 + (cen.status ? widthOf(cen.status) * .8 + .6 : 0) : .1))));
  const stS = Math.floor(Math.min(P ? cT * .8 : slim ? 58 : 72, (inW - 130) / (widthOf(cen.status) + .9)));
  const nb = P ? 25 : 19, waveH = P ? Math.min(150, room * .22) : slim ? 100 : 128, topIn = P ? 64 : 84;
  const clkS = Math.floor(Math.min(P ? 300 : slim ? 170 : 226, (inW - 60) / (last.length * .47 - .2), (room - topIn - 16 - cT * 1.1 - waveH - (P ? 44 : stS * 1.08 + (slim ? 18 : 24) * 3)) / .94)), cell = Math.floor(clkS * .47);

  const open = 1.3, wake = list.map((_, i) => 0), seq = P ? [...order, front] : list.map((_, i) => i), beats = [2.16, 2.52, 3.02, 3.32, 3.84];
  seq.forEach((i, k) => { wake[i] = n === 5 ? beats[k] : T(2.2 + k * (1.6 / Math.max(1, n - 1))); });
  const close = 4.3, big0 = P ? 1.3 : 1.3, x0 = P ? 0 : W * .745 - fx, y0 = P ? padT + big.size * big.rows.length * 1.02 + 70 - ft : (slim ? 150 : 118) - ft;
  const side = (p, i) => {
    const left = !P && i < front, st = `<span class="ck-type fp-st" style="font-size:${sS}px">${stroke(INK.check, { sw: 15 })}<span>${e(p.status)}</span></span>`;
    return P ? `<div class="fp-strip" style="height:${T(step - 30)}px;gap:${T(step * .22)}px"><span class="fp-logo">${logo(p.brand, T(logoS))}</span><b class="ck-type" style="font-size:${tS}px">${e(p.title)}</b>${p.status ? st : ''}</div>`
      : `<div class="fp-col" style="${left ? `left:44px;right:${T(clip * .8)}px` : `left:${T(clip)}px;right:12px`}"><span class="fp-logo">${logo(p.brand, logoS)}</span><b class="ck-type" style="font-size:${tS}px">${e(p.title)}</b>${p.status ? st : ''}</div>`;
  };
  const live = cen.status ? `<div class="ck-type fp-live" style="font-size:${stS}px"><i id="fp-dot"></i><span>${e(cen.status)}</span></div>` : '';
  return {
    duration: 6.8,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck fp-root">
  <div class="ck-abs fp-hand" id="fp-hand">
    ${list.map((p, i) => { const c = i === front, w = c ? fw : bw, h = c ? fh : bh; return `<div class="ck-abs fp-ph${c ? ' is-front' : ''}" data-i="${i}" style="left:${T(fx - w / 2)}px;top:${T(ft + (c ? 0 : P ? 0 : 26))}px;width:${w}px;height:${h}px;z-index:${place[i].z};transform-origin:50% ${P ? h * 1.1 : pivot}px">${phone({ id: 'fp-body-' + i, w, h, screen: `<div class="fp-scr"><i class="fp-lit" data-i="${i}"></i><i class="fp-isle"></i>${c ? `
      <div class="fp-front" style="top:${topIn}px"><div class="fp-who"><span class="fp-logo">${logo(p.brand, T(cT * 1.06))}</span><b class="ck-type" style="font-size:${cT}px">${e(p.title)}</b>${P ? live : ''}</div>
      <div class="fp-wave" style="height:${T(waveH)}px">${Array.from({ length: nb }, () => '<i></i>').join('')}</div>
      <div class="ck-type fp-clock" id="fp-clock" data-roll style="font-size:${clkS}px">${[...last].map(ch => `<span style="width:${ch === ':' ? Math.ceil(clkS * .25) : cell}px">${ch}</span>`).join('')}</div>
      ${P ? '' : live}</div>` : `<div class="fp-in" data-i="${i}">${side(p, i)}</div>`}<i class="fp-glare" data-i="${i}"></i></div>` })}</div>`; }).join('')}
  </div>
  ${h1 ? `<h1 class="ck-abs ck-type fp-h" id="fp-h1" style="font-size:${big.size}px">${bigRows ? big.rows.map((r, i) => `<span class="ck-row fp-r" data-i="${i}">${typeRows([r], { cls: 'fp-w1', e })}</span>`).join('') : typeRows(big.rows, { cls: 'fp-w1', e })}</h1>` : ''}
  ${h1 && bigRows ? `<h1 class="ck-abs ck-type fp-h" id="fp-h1b" style="left:${T(p1.x)}px;top:${T(p1.y)}px;font-size:${hs}px"><span class="ck-row">${e(h1)}</span></h1>` : ''}
  ${h2 ? `<h1 class="ck-abs ck-type fp-h is-two" id="fp-h2" style="left:${T(p2.x)}px;top:${T(p2.y)}px;font-size:${hs}px">${typeRows([h2], { cls: 'fp-w2', e })}</h1>` : ''}
</div>`,
    css: `${cutCSS}${objectCSS}
.fp-hand{inset:0;transform-origin:${T(fx)}px ${T(ft)}px}
.fp-ph .ck-shell{box-shadow:0 0 0 2px #15181c,0 50px 80px -20px rgb(0 0 0/${theme.mode === 'dark' ? .8 : .42}),0 14px 30px -6px rgb(0 0 0/${theme.mode === 'dark' ? .6 : .3})}
.fp-scr{position:absolute;inset:0;background:linear-gradient(118deg,#39424c,#171c22 26%,#0a0d10 27%,#07090b 62%,#12161b);color:var(--ink)}
.fp-lit{position:absolute;inset:0;background:linear-gradient(170deg,color-mix(in srgb,var(--surface-2,var(--surface)) 84%,#fff),var(--surface-2,var(--surface)) 40%,var(--surface))}
.is-front .fp-lit{background:linear-gradient(176deg,color-mix(in srgb,var(--accent) ${theme.mode === 'dark' ? 24 : 16}%,var(--surface)),var(--surface) 62%)}
.fp-isle{position:absolute;left:50%;top:18px;width:26%;height:30px;transform:translateX(-50%);border-radius:20px;background:#040506}
.fp-in,.fp-front{position:absolute;inset:0}
.fp-col{position:absolute;top:92px;display:flex;flex-direction:column;align-items:flex-start;gap:20px;white-space:nowrap}.fp-col b,.fp-strip b{font-weight:400;line-height:1.02}.fp-logo{display:flex;flex:none}
.fp-strip{position:absolute;left:44px;right:40px;top:4px;display:flex;align-items:center;white-space:nowrap}.fp-strip .fp-st{margin-left:auto}
.fp-st{display:inline-flex;align-items:center;gap:.22em;color:var(--accent);line-height:1.06}.fp-st svg{width:.72em;height:.72em}
.fp-front{display:flex;flex-direction:column;align-items:center;gap:${P ? 22 : slim ? 18 : 24}px;bottom:auto}
.fp-who{display:flex;align-items:center;gap:24px;white-space:nowrap${P ? ';align-self:stretch;padding:0 46px' : ''}}${P ? '.fp-who .fp-live{margin-left:auto}.fp-ph:not(.is-front) .fp-isle{width:26px;height:26px;top:20px}' : ''}.fp-who b{font-weight:400;line-height:1.04}
.fp-wave{display:flex;align-items:center;gap:${P ? 11 : slim ? 6 : 9}px}.fp-wave i{width:${P ? 13 : slim ? 9 : 12}px;height:100%;border-radius:9px;background:var(--accent)}
.fp-clock{display:flex;line-height:.94}.fp-clock span{text-align:center}
.fp-live{display:flex;align-items:center;gap:.32em;line-height:1.06;white-space:nowrap}.fp-live i{width:.42em;height:.42em;border-radius:50%;background:var(--accent)}
.fp-glare{position:absolute;top:-10%;bottom:-10%;left:0;width:70%;background:linear-gradient(90deg,transparent,rgb(255 255 255/.75) 60%,transparent);transform:translateX(-160%) skewX(-14deg)}
.fp-h{margin:0;font-weight:400;line-height:1;white-space:nowrap;color:var(--canvas-ink);transform-origin:0 0;left:0;top:0;z-index:30}.fp-h.is-two{color:var(--accent)}
`,
    js: cutJS(6.8, `
const K=CUT.keyed,open=${open},close=${close},n=${n},front=${front},wake=${JSON.stringify(wake)},P=${JSON.stringify(place)},secs=${secs};
// One phone close to the lens, then the hand moves back and flicks open.
add('#fp-hand',{x:[[0,${T(x0 + (P ? 0 : 130))}],[.7,${T(x0)},'out'],[open-.2,${T(x0 - 8)},'lin'],[open+.42,0,'io']],y:[[0,${T(y0 + (P ? 340 : 260))}],[.7,${T(y0)},'out'],[open-.2,${T(y0 - 6)},'lin'],[open+.42,0,'io']],s:[[0,${big0}],[open-.2,${big0}],[open+.42,1,'io'],[6.8,${P ? 1.012 : 1.02},'lin']],r:[[0,9],[.7,${P ? -3 : 3.4},'out'],[open-.2,${P ? -3.6 : 4.4},'lin'],[open+.4,0,'io']],dy:sum(hit(open+.52,10,7,9),hit(close+.12,12,7,9)),shutter:.5});
// Every phone turns around the same far pivot. The outer ones have further to go and overshoot more.
add('.fp-ph',(el)=>{const i=+el.dataset.i,p=P[i],far=Math.abs(p.r)/${P ? 1.7 : slim ? 8.1 : 10.8},a=open+.02+far*.045,b=a+.4+far*.05,w=wake[i];
 const turn=t=>p.r*(K([[a,0],[b,1.07,'out'],[b+.3,1,'soft'],[close,1.004,'lin'],[close+.14,1.05,'out'],[close+.5,1.012,'soft'],[6.8,1.03,'lin']],t));
 return {r:turn,x:t=>p.x*K([[a,0],[b,1,'out']],t),y:t=>p.y*K([[a,0],[b,1.05,'out'],[b+.28,1,'soft']],t)+(i===front?0:K([[w-.02,0],[w+.12,${P ? -12 : -40},'out'],[w+.5,${P ? 0 : -10},'soft']],t)),shutter:0,
  mb:t=>{const v=Math.abs(turn(t+.01)-turn(t-.01))/57.3*${P ? 700 : 1700}/3.46;return ${P ? '[v*.4,v*.6]' : '[v,v*.25]'};}};});
// Asleep until the light gets there. The front phone never sleeps.
add('.fp-lit',(el)=>{const i=+el.dataset.i,w=wake[i];return {o:i===front?1:[[w-.02,0],[w+.1,1,'lin']]};});
add('.fp-in',(el)=>{const i=+el.dataset.i,w=wake[i];return {o:[[w,.0],[w+.08,1,'lin']]};});
document.querySelectorAll('.fp-in').forEach(el=>{const w=wake[+el.dataset.i],b=el.querySelector('b'),l=el.querySelector('.fp-logo'),s=el.querySelector('.fp-st');
 add(l,{s:[[w,.6],[w+.26,1,'over']],shutter:0});add(b,{x:[[w+.02,-46],[w+.34,0,'out']]});
 if(s){add(s,{o:[[w+.24,0],[w+.25,1,'hold']],x:[[w+.24,30],[w+.5,0,'out']]});add(s.querySelector('svg'),{draw:[[w+.3,0],[w+.56,1,'io']]});}});
add('.fp-glare',(el)=>{const i=+el.dataset.i,w=wake[i],W0=${bw};return {each(g,t){const v=K([[w-.2,-1.6],[w+.34,2.2,'lin']],t);g.style.transform='translateX('+(v*100).toFixed(1)+'%) skewX(-14deg)';g.style.opacity=t>w-.2&&t<w+.34?'1':'0';}};});
// Clock and voice line run through the whole shot.
const at=t=>Math.round(K([[.35,0],[6.3,secs,'lin']],t)),fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0'),wide=${last.length};
document.querySelectorAll('#fp-clock span').forEach((el,i)=>add(el,{text:t=>{const s=fmt(at(t)).padStart(wide,' ');return s[i];}}));
add('.fp-wave i',(el,i,m)=>({sy:t=>{const u=(i-(m-1)/2)/(m/2),env=1-u*u*.72,talk=.55+.45*Math.sin(t*2.3+.6)*Math.sin(t*1.1+1.9);return Math.min(1,.09+1.35*env*(.35+.65*talk)*Math.abs(Math.sin(t*7.1+i*1.17)*.62+Math.sin(t*4.3-i*.71)*.38));},shutter:0}));
add('#fp-dot',{o:t=>.35+.65*Math.max(0,Math.cos(t*5.2))});
${h1 ? `add('#fp-h1',{x:[[0,${T(bigAt.x - 4)}],[open-.16,${T(bigAt.x - 4)}],[open+.4,${T(p1.x)},'io']],y:[[0,${T(bigAt.y)}],[open-.16,${T(bigAt.y)}],[open+.4,${T(p1.y)},'io']],s:[[0,1],[open-.16,1],[open+.4,${T(hs / big.size * 1000) / 1000},'io']]${bigRows ? `,o:[[open+.1,1],[open+.24,0,'lin']]` : ''}});
rise('.fp-w1',.12,{gap:.09,dur:.52});${bigRows ? `add('#fp-h1b',{o:[[open+.22,0],[open+.4,1,'lin']]});` : ''}` : ''}
${h2 ? `rise('.fp-w2',close-.24,{gap:.09,dur:.4});` : ''}
`),
  };
}

export const inputs = {
  "required": [
    "headline1",
    "headline2",
    "centerTimer",
    "phones"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {
    "phones": [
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
  "role": "object",
  "base": "stage",
  "alternate": "metal",
  "frame": "canvas",
  "id": 21,
  "portrait": "native",
  "anchor": "fp-root",
  "media": false,
  "light": {
    "wide": "r",
    "tall": "r",
    "cue": 0.4,
    "span": 5.51,
    "action": "outside devices come to rest"
  },
  "note": "Start close to one phone with a running clock. The hand moves back and four more phones flick open behind it like a fan, all turning around one far pivot and cropped by the lower edge. A light runs through them from left to right, every screen it reaches wakes and reports its job. The clock and the voice line never stop. The second half of the headline lands after the last report.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
