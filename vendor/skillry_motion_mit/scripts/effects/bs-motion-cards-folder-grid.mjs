import {emptyCopy} from '../content.mjs';
// #249 Folder Grid Filing: a table seen from above. Prints fall toward open folders from close to the lens, flutter, touch down, square up under the flap and get a pencil tick. The camera pulls back once there is something to show.
import { cutCSS, cutJS, setType, typeRows, widthOf, place, slotMedia, INK, esc } from './_cut-kit.mjs';

export const defaults = {
  title: 'Every file has a home',
  folders: ['Reading', 'Drafts', 'Notes', 'Research', 'Ideas', 'Archive'],
};

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-cards-folder-grid',
  name: 'Folder Grid Filing',
  category: 'cards',
  description: 'Photo cards file neatly into a 6-folder VisionOS glass grid, ticking as each lands.',
  duration: 7,
};

// Subjects of the sample clips.
const SEAT = [[.42, .42], [.36, .38], [.5, .42], [.5, .4], [.5, .45], [.5, .35]];

export default function build({ data: raw = {}, images = {}, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe, imageSize = () => null }) {
  const isAuthor = arguments[0].authored, defaults = isAuthor ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || { top: 68, bottom: 168, side: 80 };
  const folders = (Array.isArray(d.folders) && d.folders.length ? d.folders : defaults.folders).slice(0, 6).map(s => String(s).trim()), n = folders.length, title = String(d.title ?? '').trim();

  // ---- Table ----------------------------------------------------------------------------------------
  const cols = P ? Math.min(n, 2) : n === 4 ? 2 : Math.min(n, 3), rows = Math.ceil(n / cols), side = P ? 40 : slim ? 48 : 72;
  const tType = setType(title, { w: W - side * 2 - 10, max: P ? 210 : 190, lines: P ? 2 : 1, h: P ? (tall ? 290 : 160) : 176, lh: .96 }), titleH = title ? tType.rows.length * tType.size * .96 : 0, titleT = P ? (tall ? 150 : 56) : 42;
  const gx = P ? 28 : 40, gy = P ? 34 : 40, top = titleT + titleH + (P ? 46 : 40), w = Math.min((W - side * 2 - gx * (cols - 1)) / cols, P ? 720 : 860), room = H + (rows > 1 ? 46 : -60) - top, h = Math.min((room - gy * (rows - 1)) / rows, w * (P ? 1.5 : rows > 1 ? 1.05 : .92));
  const tabSize = Math.min(P ? 66 : 70, h * .19, ...folders.map(s => (w * .72) / Math.max(1, widthOf(s)))), tabH = tabSize * 1.3, lipH = h * .17;
  const pw = w - (P ? 34 : 48), ph = Math.min(pw * (P ? 1 : .68), h - tabH - lipH * .42 - 14), cells = folders.map((name, i) => {
    const r = Math.floor(i / cols), left = n - r * cols, lone = left < cols ? (cols - left) * (w + gx) / 2 : 0;
    const x0 = (W - w * cols - gx * (cols - 1)) / 2 + (i % cols) * (w + gx) + lone, y0 = top + r * (h + gy), key = `f${i}`, f = isAuthor ? [.5, .42] : SEAT[i];
    return { name, key, src: images[key] || '', x: x0, y: y0, cx: x0 + w / 2, cy: y0 + h / 2, tabW: widthOf(name) * tabSize + tabSize * 1.1, pic: place(imageSize(key), pw - 20, ph - 20, { x: f[0], y: f[1] }, { x: .5, y: .45, zoom: 1.05 }) };
  });
  const paperT = tabH + 12;

  // ---- Timing ---------------------------------------------------------------------------------------
  const D = 7, solo = Math.min(n, n > 3 ? 3 : n - 1), close = [-.22, .92, 1.82].slice(0, Math.max(1, solo)), at = folders.map((_, i) => i < close.length ? close[i] : +((close[close.length - 1] + 1.4) + (i - close.length) * .23).toFixed(2));
  const fall = i => i < close.length ? [.98, .8, .72][i] : .74, land = at.map((a, i) => +(a + fall(i)).toFixed(3)), pull = n > 1 ? +(land[close.length - 1] + .3).toFixed(2) : 2.2, last = Math.max(4.72, land[n - 1] + .74);
  const tick = land.map((l, i) => +(i === n - 1 && n > 1 ? last : l + .42).toFixed(2));
  const zoom = Math.min(W * (P ? .94 : .6) / w, H * (P ? .56 : .84) / h, 2.4), lean = [-5, 4, -3.5, 5, -4, 3.5];
  const tick0 = `<svg class="fg-ink" viewBox="0 0 104 100" aria-hidden="true"><path d="${INK.check}" pathLength="1"/><path class="is-second" d="M14 58 C24 64 31 73 37 82 C49 54 65 34 89 17" pathLength="1"/></svg>`;
  return {
    duration: D,
    noAutocentre: true,
    html: `
<div class="ck fg-root">
  <div class="ck-abs fg-world" id="fg-world">
    ${cells.map((c, i) => `
    <div class="ck-abs fg-back" id="fg-f-${i}" style="left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"><i class="fg-tab" style="width:${c.tabW.toFixed(0)}px;height:${(tabH + 20).toFixed(0)}px"></i><i class="fg-sheet" style="top:${tabH.toFixed(0)}px"></i><span class="ck-type fg-name" style="font-size:${tabSize.toFixed(1)}px;left:${(tabSize * .5).toFixed(0)}px">${e(c.name)}</span></div>
    <i class="ck-abs fg-shade" id="fg-s-${i}" style="left:${(c.x + (w - pw) / 2).toFixed(1)}px;top:${(c.y + paperT).toFixed(1)}px;width:${pw.toFixed(1)}px;height:${ph.toFixed(1)}px"></i>
    <div class="ck-abs fg-paper" id="fg-p-${i}" style="left:${(c.x + (w - pw) / 2).toFixed(1)}px;top:${(c.y + paperT).toFixed(1)}px;width:${pw.toFixed(1)}px;height:${ph.toFixed(1)}px"><div class="ck-film fg-photo"><div class="ck-abs fg-in" id="fg-i-${i}">${c.src ? slotMedia(c.src, { cls: 'ck-take', key: c.key, alt: c.name, style: c.pic.css }) : '<i class="fg-none"></i>'}</div></div></div>
    <div class="ck-abs fg-lip" id="fg-l-${i}" style="left:${c.x.toFixed(1)}px;top:${(c.y + h - lipH).toFixed(1)}px;width:${w.toFixed(1)}px;height:${lipH.toFixed(1)}px"></div>
    <div class="ck-abs fg-check" id="fg-chk-${i}" style="left:${(c.x + w - tabH * 1.32).toFixed(1)}px;top:${(c.y - tabH * .16).toFixed(1)}px;width:${(tabH * 1.16).toFixed(0)}px;height:${(tabH * 1.12).toFixed(0)}px">${tick0}</div>`).join('')}
  </div>
  ${title ? `<h1 class="ck-abs ck-type fg-title" style="left:${side}px;top:${titleT}px;font-size:${tType.size}px">${typeRows(tType.rows, { cls: 'fg-w', e })}</h1>` : ''}
</div>`,
    css: `${cutCSS}
.fg-root{--card:color-mix(in srgb,var(--accent) 9%,#e2cda4);--card-ink:#1d1810}
.fg-world{inset:0;transform-origin:0 0}
.fg-back{color:var(--card-ink)}
.fg-tab{position:absolute;left:0;top:0;border-radius:14px 26px 0 0;background:color-mix(in srgb,var(--card) 90%,#000)}
.fg-sheet{position:absolute;left:0;right:0;bottom:0;border-radius:0 14px 12px 12px;background:linear-gradient(180deg,color-mix(in srgb,var(--card) 88%,#000),color-mix(in srgb,var(--card) 80%,#000));box-shadow:0 26px 40px -18px rgb(0 0 0/.5),0 5px 12px -3px rgb(0 0 0/.3),inset 0 1px 0 rgb(255 255 255/.28)}
.fg-name{position:absolute;top:0;line-height:1.3;white-space:nowrap}
.fg-lip{z-index:4;border-radius:3px 3px 12px 12px;background:linear-gradient(180deg,color-mix(in srgb,var(--card) 92%,#fff),var(--card) 40%);box-shadow:0 -7px 12px -5px rgb(0 0 0/.42),inset 0 1.5px 0 rgb(255 255 255/.5)}
.fg-paper{z-index:3;background:#f8f7f3;box-shadow:0 1px 3px rgb(0 0 0/.3)}
.fg-photo{inset:10px}
.fg-in{inset:0;transform-origin:50% 45%}
.fg-none{position:absolute;inset:0;background:linear-gradient(140deg,#c9c4b8,#8e897d)}
.fg-shade{z-index:2;background:rgb(6 6 4/.72);filter:blur(16px)}
.fg-check{z-index:5;color:${'var(--canvas-ink)'}}
.fg-ink{display:block;width:100%;height:100%;overflow:visible}
.fg-ink path{fill:none;stroke:currentColor;stroke-width:9.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1.02 1.5;stroke-dashoffset:1.03}
.fg-ink .is-second{stroke-width:3;opacity:.75}
.fg-title{margin:0;color:var(--canvas-ink);font-weight:400;line-height:.96;white-space:nowrap;z-index:9}
`,
    js: cutJS(D, `
const W=${W},H=${H},K=CUT.keyed,cells=${JSON.stringify(cells.map(c => [c.cx, c.cy].map(v => +v.toFixed(1))))},at=${JSON.stringify(at)},land=${JSON.stringify(land)},lean=${JSON.stringify(lean)},z=${zoom.toFixed(3)},pull=${pull},n=${n};
// Close on one folder at a time, then back to the whole table.
const go=${JSON.stringify(close.slice(1).map((a, j) => +(land[j] + .34).toFixed(2)))};
const eye=(j,t)=>{let v=cells[0][j];go.forEach((g,i)=>{v+=(cells[i+1][j]-cells[i][j])*K([[g,0],[g+.62,1,'whip']],t)});return v};
const back=t=>K([[pull,0],[pull+.92,1,'whip']],t),scale=t=>{const k=back(t);return Math.exp((1-k)*Math.log(z))*(1+.016*K([[0,0],[${D},1,'lin']],t))};
add('#fg-world',{s:scale,x:t=>{const s=scale(t),k=back(t);return (W/2-eye(0,t)*s)*(1-k)+k*(W/2-W/2*s)},y:t=>{const s=scale(t),k=back(t);return (H/2-eye(1,t)*s)*(1-k)+k*(0)+${`(${cells.map((_, i) => `hit(${land[i]},${i < close.length ? 5 : 3},8,13)(t)`).join('+')})`}},r:t=>-2.2*(1-back(t))+.4*Math.sin(t*.7)*(1-back(t)),shutter:.45});
cells.forEach((c,i)=>{const a=at[i],l=land[i],T=l-a,up=t=>K([[a,1],[l,0,'io']],t),sway=t=>Math.sin((t-a)/T*7.4+i*1.3)*up(t),near=i<${close.length}?1.55:1.05;
 // Height sets size, shadow and flutter. Contact is when all three run out.
 const slip=t=>K([[l+.12,1],[l+.46,0,'soft']],t);
 add('#fg-p-'+i,{x:t=>sway(t)*${(w * .26).toFixed(0)}*(i%2?-1:1)+lean[i]*1.6*slip(t),y:t=>-up(t)*${(h * .55).toFixed(0)}-${(lipH * .62).toFixed(1)}*slip(t),s:t=>1+near*up(t),r:t=>lean[i]*slip(t)+Math.cos((t-a)/T*6.2+i)*17*up(t),rx:t=>Math.sin((t-a)/T*9+i*2)*30*up(t),ry:t=>Math.cos((t-a)/T*8+i)*34*up(t),lens:1500,shutter:.5,
  o:i?[[a-.01,0],[a,1,'hold']]:1,each(el,t){el.style.zIndex=t<l+.1?20+i:3}});
 add('#fg-s-'+i,{shutter:0,x:t=>sway(t)*${(w * .2).toFixed(0)}*(i%2?-1:1)+up(t)*120,y:t=>up(t)*150-${(lipH * .62).toFixed(1)}*slip(t),r:t=>lean[i]*slip(t),s:t=>1+up(t)*.5,o:t=>t<a?0:.62*(1-up(t)*.78)*(1-.45*K([[l+.2,0],[l+.5,1,'soft']],t))});
 add('#fg-f-'+i,{ds:hit(l,-.012,7,14),shutter:0});add('#fg-l-'+i,{y:sum(hit(l,-5,7,12),t=>-7*K([[l+.1,0],[l+.24,1,'out'],[l+.5,0,'soft']],t)),shutter:0});
 add('#fg-i-'+i,{s:[[a,1.16],[l+.3,1.03,'out'],[${D},1.1,'lin']],shutter:0});
});
// Pencil: one firm stroke and a lighter one that follows it.
${tick.map((t, i) => `add('#fg-chk-${i} path:first-child',{draw:[[${t},0],[${(t + .1).toFixed(2)},.3,'soft'],[${(t + .3).toFixed(2)},1,'out']]});add('#fg-chk-${i} .is-second',{draw:[[${(t + .14).toFixed(2)},0],[${(t + .36).toFixed(2)},1,'out']]});add('#fg-chk-${i}',{o:[[${(t - .01).toFixed(2)},0],[${t},1,'hold']],ds:hit(${(t + .3).toFixed(2)},.05,6,10)});`).join('\n')}
rise('.fg-w',${(pull + .62).toFixed(2)},{gap:.075,dur:.6});
`),
  };
}

export const inputs = {
  "required": [
    "title",
    "folders"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {
    "folders": [
      1,
      6
    ]
  },
  "source": "none",
  "cutout": false,
  "imageSlots": [
    "f0",
    "f1",
    "f2",
    "f3",
    "f4",
    "f5"
  ],
  "requiredImages": [],
  "repeat": [
    "folders",
    "f",
    0,
    6
  ],
  "optionalImages": [],
  "guidance": null
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "contact",
  "base": "linen",
  "alternate": "plain",
  "frame": "gallery",
  "id": 249,
  "portrait": "native",
  "anchor": "fg-root",
  "media": false,
  "light": {
    "wide": "d",
    "tall": "d",
    "cue": 0.55,
    "span": 5.67,
    "action": "last item lands in the archive"
  },
  "note": "Look straight down at a table of open folders. Start close, with a print already falling past the lens. Each one flutters, touches down, squares up under the flap and gets a pencil tick. Pull back when the first few are filed, let the rest rain in, and bring the title in with the wide view. Draw the last tick by itself.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "clipOpen": {
    "f0": 0,
    "f1": 0,
    "f2": 0,
    "f3": 0,
    "f4": 0,
    "f5": 0
  },
  "imageSlots": [
    "f0",
    "f1",
    "f2",
    "f3",
    "f4",
    "f5"
  ]
};
