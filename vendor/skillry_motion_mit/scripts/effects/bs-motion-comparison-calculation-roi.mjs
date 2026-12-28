import {emptyCopy} from '../content.mjs';
// #273 Calculation to Return: one amount is a metal disc. It copies itself as often as the factor says, the stack melts from below into one solid column with the total on it. Then the cost slides in beside it and copies itself until it is just as tall, and the number of copies is the return.
import { cutCSS, cutJS, objectCSS, reel, setType, widthOf, esc } from './_cut-kit.mjs';

export const defaults = {
  unitAmount: 240,
  quantity: 5,
  investment: 600,
  currency: '$',
  labels: ['Per project', 'Projects', 'Monthly value'],
  compareLabels: ['Cost', 'Value'],
  multipleLabel: 'Return',
  conclusion: 'Pays back twice',
};

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-comparison-calculation-roi',
  name: 'Calculation to Return',
  category: 'comparison',
  duration: 9,
  description: 'A quick multiplication counts up to a total, then cost and value bars resolve into a return multiple.',
};

const fmtNum = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 8 });

export default function build({ data: raw = {}, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5, D = 9;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const pick = (arr, def, n) => Array.from({ length: n }, (_, i) => String(Array.isArray(arr) && arr[i] != null ? arr[i] : def[i] ?? '').trim());
  const labels = pick(d.labels, defaults.labels, 3), comp = pick(d.compareLabels, defaults.compareLabels, 2), toNum = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
  const unit = toNum(d.unitAmount, defaults.unitAmount), qty = toNum(d.quantity, defaults.quantity), inv = toNum(d.investment, defaults.investment), cur = String(d.currency ?? defaults.currency);
  const multLabel = String(d.multipleLabel ?? defaults.multipleLabel).trim(), changed = unit !== defaults.unitAmount || qty !== defaults.quantity || inv !== defaults.investment;
  const conclusion = String(changed && d.conclusion === stockDefaults.conclusion ? '' : d.conclusion ?? '').trim(), head1 = String(d.formulaHeading ?? '').trim(), head2 = String(d.returnHeading ?? '').trim();
  const result = +(unit * qty).toFixed(8), ratio = inv > 0 ? result / inv : 0, money = v => (v < 0 ? '-' : '') + cur + fmtNum(Math.abs(v)), multiple = inv > 0 ? ratio.toFixed(Number.isInteger(+ratio.toFixed(8)) ? 1 : 2) + '×' : '—';

  // Two columns on one floor and one scale. The figures of the return stand beside them, in a tall frame above them.
  const floor = P ? H - S.bottom + (tall ? 40 : 34) : H - 120, ry = P ? 34 : 40, cw = P ? 462 : slim ? 420 : 580, cg = P ? 44 : slim ? 26 : 38, L = P ? (W - cw * 2 - cg) / 2 : slim ? 50 : 72;
  const ax = L, bx = L + cw + cg, rx = P ? L : bx + cw + (slim ? 42 : 66), rw = P ? W - L * 2 : W - rx - (slim ? 42 : 60);
  const capS = P ? (tall ? 88 : 66) : 92, topC = P ? (tall ? 790 : 540) : 54 + capS + 20, colH = floor - topC - ry * 2;
  const top = Math.max(Math.abs(result), Math.abs(inv), 1e-9), hA = Math.max(6, Math.abs(result) / top * colH), hC = Math.max(6, Math.abs(inv) / top * colH);
  const steps = qty > 0 ? Math.min(40, Math.ceil(qty - 1e-9)) : 0, whole = qty > 0 && qty <= 40, u = whole ? hA / qty : hA / Math.max(1, steps);
  const copies = ratio > 0 ? Math.min(60, Math.max(1, Math.ceil(ratio - 1e-6))) : 1, cH = k => (ratio >= 1 ? Math.min(hC, hA - k * hC) : hC);

  const tagMax = P ? (tall ? 108 : 78) : 104, tagAt = m => setType(conclusion, { w: rw - 12 - m * 1.02, max: tagMax, lines: P ? 1 : 2, lh: 1 });
  const pS = conclusion ? tagAt(tagAt(tagAt(tagMax).size).size) : null,
    pH = pS ? pS.rows.length * pS.size + pS.size * .42 : 0;
  const inA = hA > 250, inC = hC > (P ? 130 : 150), fig = (s, w, h, max) => setType(s, { w, h, max, min: 20, lines: 1 }).size;
  const totS = fig(money(result), cw - (P ? 60 : 90), 400, P ? 170 : 210), totL = fig(labels[2] || ' ', cw - 90, 90, P ? 62 : 84), unS = fig(money(unit), cw - 120, Math.max(24, u * .74), P ? 110 : 128), coS = fig(money(inv), cw - 110, hC * .55, P ? 150 : 180);
  const total = reel(money(result), totS, { id: 'roi-total', e }), mulS = fig(multiple, P ? rw * .62 : rw - 26, P ? Math.min(tall ? 350 : 230, topC - capS * 1.1 - 44 - (tall ? 156 : 64) - (head2 ? 86 : 0) - (pH ? pH + (tall ? 26 : 10) : 0)) : 420, 420), mul = reel(multiple, mulS, { id: 'roi-multiple', from: ratio > 1 ? 1 : 0, e });
  const cap = (s, extra) => { const t = extra ? s + '  ' + extra : s; return fig(t, cw - 10, capS, capS); };

  // Beats.
  const beat = [-.16]; for (let k = 1; k < steps; k++) beat.push(.86 + 1.18 * (steps > 2 ? ((k - 1) / (steps - 2)) ** .8 : 0));
  const melt = (beat[steps - 1] ?? .02) + .62, solid = melt + .62, dock = Math.max(solid + .52, 3.6), rise0 = dock + .9, lap = copies > 1 ? Math.min(.42, 1.1 / (copies - 1)) : 0, full = rise0 + Math.max(.36, lap * (copies - 1) + .3), tag = Math.max(full + .62, 5.8), f3 = v => +v.toFixed(3);

  const cyl = (id, x, y, w, h, cls = '', inner = '', attrs = '') => `<div class="ck-abs roi-cyl ${cls}" id="${id}" ${attrs} style="left:${x.toFixed(1)}px;top:${(y - h - ry).toFixed(1)}px;width:${w}px;height:${(h + ry * 2).toFixed(1)}px"><i class="roi-bt"></i><i class="roi-bd"></i><i class="roi-tp"></i>${inner}</div>`;
  const far = P ? 0 : slim ? 110 : 236, tx = P ? 0 : ax + cw + far + (slim ? 60 : 96), n1 = money(unit), n2 = '× ' + fmtNum(qty), tw = P ? (W - L * 2 - 60) / 2 : W - tx - 60;
  const eS = Math.min(fig(n1, tw, 320, P ? (tall ? 260 : 190) : 280), fig(n2, tw, 320, P ? (tall ? 260 : 190) : 300)), eL = P ? (tall ? 88 : 66) : 88;
  const term = (id, big, small, l, t, roll) => `<div class="ck-abs roi-term" id="${id}" style="left:${l.toFixed(0)}px;top:${t.toFixed(0)}px"><b class="ck-type" style="font-size:${eS}px"${roll ? ` id="${roll}"` : ''}>${e(big)}</b>${small ? `<span class="ck-type" style="font-size:${fig(small, tw, eL, eL)}px">${e(small)}</span>` : ''}</div>`;
  const blockH = eS * 1.0 + eL * 1.1, ty = P ? (tall ? 210 : 100) : floor - blockH * 2 - 78, shiftA = P ? (W - cw) / 2 - ax : far;
  const caption = (id, x, y, s, extra) => s || extra ? `<div class="ck-abs roi-cap" id="${id}" style="left:${x}px;top:${y.toFixed(0)}px;width:${cw}px;font-size:${cap(s, extra)}px"><span class="ck-type">${s ? `<em>${e(s)}</em>` : ''}${extra ? `<b data-roll>${e(extra)}</b>` : ''}</span></div>` : '';
  const hStack = ratio >= 1 ? hA : hC, capY = h => floor - h - ry * 2 - capS * 1.08 - 6;
  const mL = multLabel ? fig(multLabel, P ? rw * .4 : rw, 130, P ? (tall ? 130 : 90) : 124) : 0;
  const retH = P ? 0 : (head2 ? 84 : 0) + mL * 1.08 + mulS * .98 + (pH ? pH + 34 : 0), ry0 = P ? (tall ? 156 : 64) : (54 + (floor - 40)) / 2 - retH / 2 + 10;
  return {
    duration: D,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck roi-root"><div class="ck-abs roi-world" id="roi-world">
  <i class="ck-abs roi-floor" style="top:${floor}px"></i>
  ${head1 ? `<p class="ck-abs ck-type roi-head" id="roi-h1" style="left:${P ? L : tx}px;top:${P ? (tall ? 150 : 50) : ty - 92}px;font-size:${fig(head1, P ? W - L * 2 : tw, 70, 66)}px">${e(head1)}</p>` : ''}
  ${term('roi-t1', n1, labels[0], P ? L : tx, ty + (head1 && P ? 74 : 0), '')}
  ${term('roi-t2', n2, labels[1], P ? L + tw + 60 : tx, P ? ty + (head1 ? 74 : 0) : ty + blockH + 34, 'roi-n')}
  <div class="ck-abs roi-a" id="roi-a">
    ${Array.from({ length: steps }, (_, k) => { const h = whole ? Math.min(u, hA - k * u) : u; return cyl('roi-d-' + k, ax, floor - ry - k * u, cw, h, 'is-disc', h > 62 && h > unS * .9 ? `<span class="roi-on ck-type" style="font-size:${unS}px">${e(money(unit))}</span>` : '', `data-k="${k}"`); }).join('')}
    ${cyl('roi-sum', ax, floor - ry, cw, hA, 'is-sum', inA ? `<div class="roi-on is-two" id="roi-sumtext">${labels[2] ? `<span class="ck-type" style="font-size:${totL}px">${e(labels[2])}</span>` : ''}${total.html}</div>` : '')}
  </div>
  ${caption('roi-ca', ax, capY(hA), comp[1], inA ? '' : money(result))}
  ${!inA && labels[2] ? `<p class="ck-abs ck-type roi-head" id="roi-late" style="left:${ax}px;top:${(capY(hA) - 84).toFixed(0)}px;font-size:${fig(labels[2], cw, 70, 66)}px">${e(labels[2])}</p>` : ''}
  <div class="ck-abs roi-b" id="roi-b">${Array.from({ length: copies }, (_, k) => cyl('roi-c-' + k, bx, floor - ry - k * hC, cw, Math.max(3, cH(k)), 'is-cost', inC && cH(k) > hC * .8 ? `<span class="roi-on ck-type" style="font-size:${coS}px">${e(money(inv))}</span>` : '', `data-k="${k}"`)).join('')}</div>
  ${caption('roi-cb', bx, capY(hStack), comp[0], inC ? '' : money(inv))}
  <div class="ck-abs roi-ret" id="roi-ret" style="left:${rx.toFixed(0)}px;top:${ry0.toFixed(0)}px;width:${rw.toFixed(0)}px">
    ${head2 ? `<p class="ck-type roi-head is-in" style="font-size:${fig(head2, rw, 70, 66)}px">${e(head2)}</p>` : ''}
    <div class="roi-mrow">${multLabel ? `<span class="ck-type" id="roi-ml" style="font-size:${mL}px">${e(multLabel)}</span>` : ''}<div class="roi-mul" id="roi-mul">${mul.html}</div></div>
    ${pS ? `<div class="roi-tag" id="roi-tag" style="font-size:${pS.size}px"><i class="ck-plate"></i><span class="ck-type">${pS.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</span></div>` : ''}
  </div>
</div></div>`,
    css: `${cutCSS}${objectCSS}
.roi-world,.roi-a,.roi-b{inset:0}.roi-world{transform-origin:${P ? '50% 60%' : `${W * .4}px ${floor}px`}}
.roi-floor{left:${-W}px;width:${W * 3}px;height:${H}px;background:linear-gradient(180deg,color-mix(in srgb,var(--canvas-ink) 11%,var(--bg)),var(--bg) ${P ? 360 : 190}px)}
.roi-cyl{--c:color-mix(in srgb,var(--canvas-ink) 90%,var(--bg));color:var(--bg);--h:0}
.roi-cyl.is-sum{--c:var(--accent);color:var(--accent-ink)}
.roi-cyl.is-cost{--c:color-mix(in srgb,var(--canvas-ink) 40%,var(--bg));color:#fff}
.roi-bd,.roi-bt,.roi-tp{position:absolute;left:0;right:0}
.roi-bd,.roi-bt{background:linear-gradient(90deg,color-mix(in srgb,var(--c) 56%,#000),color-mix(in srgb,var(--c) 88%,#000) 11%,var(--c) 24%,color-mix(in srgb,var(--c) 78%,#fff) 34%,var(--c) 47%,color-mix(in srgb,var(--c) 90%,#000) 76%,color-mix(in srgb,var(--c) 50%,#000))}
.roi-bd{top:${ry}px;bottom:${ry}px}.roi-bt{bottom:0;height:${ry * 2}px;border-radius:50%;box-shadow:0 5px 0 rgb(0 0 0/.2)}
.roi-tp{top:0;height:${ry * 2}px;border-radius:50%;background:linear-gradient(100deg,color-mix(in srgb,var(--c) 72%,#fff),color-mix(in srgb,var(--c) 92%,#fff) 46%,color-mix(in srgb,var(--c) 80%,#000));box-shadow:inset 0 0 0 3px color-mix(in srgb,var(--c) 50%,#fff),inset 0 0 0 11px color-mix(in srgb,var(--c) 90%,#000)}
.roi-on{position:absolute;left:0;right:0;top:${(ry * 1.7).toFixed(0)}px;bottom:0;display:grid;place-items:center;white-space:nowrap;line-height:1}
.roi-on.is-two{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}.is-two .ck-type{line-height:1.06}
.roi-term{white-space:nowrap;color:var(--canvas-ink);transform-origin:0 50%}.roi-term b{display:block;font-weight:400;line-height:1}.roi-term span{display:block;line-height:1.1;color:color-mix(in srgb,var(--canvas-ink) 78%,var(--bg))}
.roi-cap{text-align:center;white-space:nowrap;color:var(--canvas-ink)}.roi-cap .ck-type{line-height:1.08}.roi-cap em{font-style:normal}.roi-cap em+b{margin-left:.32em}.roi-cap b{font-weight:400}
.roi-head{margin:0;white-space:nowrap;color:color-mix(in srgb,var(--canvas-ink) 78%,var(--bg))}.roi-head.is-in{margin-bottom:12px}
.roi-ret{color:var(--canvas-ink);white-space:nowrap}
.roi-mrow{display:flex;${P ? 'flex-direction:row-reverse;justify-content:flex-end;align-items:center;gap:44px' : 'flex-direction:column;align-items:flex-start'}}.roi-mrow>span{line-height:1.08}.roi-mul{transform-origin:0 60%;color:var(--canvas-ink)}
.roi-tag{position:relative;display:inline-block;margin:${P ? (tall ? 26 : 10) : 34}px 0 0 ${P ? 8 : 12}px;padding:.18em .5em .24em .44em;color:var(--accent-ink);transform-origin:0 50%}.roi-tag .ck-type{position:relative;display:block;line-height:1}.roi-tag .ck-row{line-height:1}
`,
    js: cutJS(D, `
const K=CUT.keyed,beat=${JSON.stringify(beat.map(f3))},u=${u.toFixed(2)},MELT=${f3(melt)},SOLID=${f3(solid)},DOCK=${f3(dock)};
const ring=(t,a,f,k)=>t<a?0:Math.exp(-(t-a)*k)*Math.cos((t-a)*f*6.2832);
// The disc copies itself: every copy starts inside the one below and snaps up onto it.
add('.is-disc',(el)=>{const k=+el.dataset.k,a=beat[k];return {y:k?[[a,u],[a+.17,-u*.16,'out'],[a+.3,0,'in']]:[[a-.34,-${Math.round(H * .8)}],[a+.24,0,'drop']],o:[[a-.35,0],[a-.34+(${'k'}?.34:0),1,'hold'],[SOLID,1],[SOLID+.01,0,'hold']],
 dx:t=>{let v=0;for(let j=k+1;j<beat.length;j++)v+=Math.sin(j*2.3+k)*5*ring(t,beat[j]+.29,7,11);return v;},sy:k?[[a,.72],[a+.17,1.05,'out'],[a+.3,.95,'in'],[a+.42,1,'out']]:[[a+.239,1],[a+.24,.8,'hold'],[a+.44,1,'over']]};});
${whole && qty === Math.round(qty) && steps > 1 ? `add('#roi-n',{text:t=>{let k=1;for(let j=1;j<beat.length;j++)if(t>=beat[j]+.05)k=j+1;return '× '+(t>=beat[beat.length-1]+.05?${JSON.stringify(fmtNum(qty))}:k);},s:t=>{let v=1;for(let j=1;j<beat.length;j++)if(t>=beat[j]+.05)v=1+.16*Math.exp(-(t-beat[j]-.05)*14);return v;}});document.getElementById('roi-n').style.transformOrigin='0 60%';` : ''}
add('#roi-t1',{x:[[.04,140],[.5,0,'out'],[MELT+.04,0],[MELT+.42,${P ? 60 : -340},'in']],o:[[.03,0],[.13,1,'lin'],[MELT+.24,1],[MELT+.42,0,'lin']],s:[[MELT+.04,1],[MELT+.42,.34,'in']],y:[[MELT+.04,0],[MELT+.42,${P ? 760 : 60},'in']]});
add('#roi-t2',{x:[[.5,140],[.98,0,'out'],[MELT-.02,0],[MELT+.36,${P ? -120 : -340},'in']],o:[[.49,0],[.6,1,'lin'],[MELT+.2,1],[MELT+.36,0,'lin']],s:[[MELT-.02,1],[MELT+.36,.34,'in']],y:[[MELT-.02,0],[MELT+.36,${P ? 760 : 0},'in']]});
${head1 ? `add('#roi-h1',{o:[[.1,0],[.4,1,'lin'],[MELT,1],[MELT+.3,0,'lin']]});` : ''}
// It melts from the floor up. The rim of the melt is the lid of the new column.
const col=document.getElementById('roi-sum'),bd=col.querySelector('.roi-bd'),tp=col.querySelector('.roi-tp'),hA=${hA.toFixed(1)};
add('#roi-sum',{o:[[MELT-.001,0],[MELT,1,'hold']],each(el,t){const p=K([[MELT,0],[SOLID,1,'io']],t),q=(1-p)*hA,w=Math.sin(t*31)*7*(1-p)*Math.min(1,p*8);bd.style.top=(${ry}+q+w).toFixed(1)+'px';tp.style.top=(q+w).toFixed(1)+'px';tp.style.transform='rotate('+(Math.sin(t*23)*1.6*(1-p)).toFixed(2)+'deg)';}});
${inA ? `add('#roi-sumtext',{o:[[MELT+.3,0],[MELT+.42,1,'lin']]});${total.js(f3(melt + .34), f3(solid + .5))}` : ''}
add('#roi-a',{x:[[0,${shiftA.toFixed(0)}],[DOCK-.75,${shiftA.toFixed(0)}],[DOCK-.05,0,'io']],dx:t=>-16*ring(t,DOCK,5,8),dy:t=>7*ring(t,SOLID,7,9)});
// The cost is pushed in and bumps against the column. Its copies climb until both are level.
add('#roi-b',{x:[[DOCK-.95,${P ? W : W * .74}],[DOCK,-8,'io'],[DOCK+.18,0,'out']],o:[[DOCK-.96,0],[DOCK-.95,1,'hold']]});
add('.is-cost',(el)=>{const k=+el.dataset.k,a=${f3(rise0)}+(k-1)*${f3(lap)},h=${hC.toFixed(1)};return k?{y:[[a,h],[a+.24,-h*.05,'out'],[a+.36,0,'in']],o:[[a-.001,0],[a,1,'hold']]}:{sy:[[DOCK,1],[DOCK+.01,1]]};});
add('#roi-ca',{y:[[DOCK+.1,60],[DOCK+.5,0,'out']],o:[[DOCK+.1,0],[DOCK+.24,1,'lin']]});
${!inA && labels[2] ? `add('#roi-late',{o:[[SOLID,0],[SOLID+.3,1,'lin']]});` : ''}
add('#roi-cb',{y:t=>K([[DOCK+.2,60],[DOCK+.6,0,'out']],t)+(${(hStack - Math.min(hC, hStack)).toFixed(1)})*(1-K([[${f3(rise0)},0],[${f3(full - .06)},1,'${copies > 2 ? 'lin' : 'out'}']],t)),o:[[DOCK+.2,0],[DOCK+.34,1,'lin']]});
add('#roi-ret',{x:[[DOCK-.1,${P ? 0 : 160}],[DOCK+.4,0,'out']],y:[[DOCK-.1,${P ? 80 : 0}],[DOCK+.4,0,'out']],o:[[DOCK-.1,0],[DOCK+.05,1,'lin']]});
${mul.js(f3(dock + .3), f3(full + .05))}
add('#roi-mul',{ds:hit(${f3(full + .05)},.09,6,9)});
${pS ? `add('#roi-tag',{s:[[${f3(tag - .16)},1.7],[${f3(tag)},1,'drop']],r:[[${f3(tag - .16)},-9],[${f3(tag)},0,'drop']],o:[[${f3(tag - .17)},0],[${f3(tag - .16)},1,'hold']],ds:hit(${f3(tag)},-.05,6,10)});` : ''}
// Close on the first disc, wide by the time the stack is as tall as the frame.
add('#roi-world',{s:[[0,${P ? 1.12 : 1.07}],[.8,${P ? 1.1 : 1.055},'soft'],[${f3(Math.max(1.6, melt - .3))},1,'io'],[DOCK,1],[${D},1.014,'lin']],dy:sum(t=>{let v=9*ring(t,beat[0]+.24,7,9);for(let j=1;j<beat.length;j++)v+=5*ring(t,beat[j]+.3,8,11);return v;},hit(${f3(tag)},7,8,10)),dx:hit(DOCK,-9,6,9),shutter:.6});
`),
  };
}

export const inputs = {
  "required": [
    "unitAmount",
    "quantity",
    "investment",
    "currency",
    "labels",
    "compareLabels",
    "multipleLabel",
    "conclusion"
  ],
  "copyFields": [
    "formulaHeading",
    "returnHeading"
  ],
  "extra": [
    "formulaHeading",
    "returnHeading"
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
  "role": "proportion",
  "base": "dots",
  "alternate": "plain",
  "frame": "canvas",
  "id": 273,
  "portrait": "native",
  "anchor": "roi-root",
  "media": false,
  "light": {
    "wide": "e",
    "tall": "s",
    "cue": 0.6,
    "span": 6.2,
    "action": "return overtakes cost"
  },
  "note": "Show the arithmetic with objects. One amount is a disc that copies itself as often as the factor says, and the stack melts into a single column with the total. The cost stands beside it on the same scale and copies itself until both are level, so the number of copies is the return. Display a dash for an undefined multiple and never carry the sample conclusion into a changed calculation.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
