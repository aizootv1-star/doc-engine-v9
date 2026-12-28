import {emptyCopy} from '../content.mjs';
// #498 Smash Title: the title is hurled across the speaker, keeps drifting, then runs at the lens. On contact the frame goes black and the title stands there three times, out of register. The outer two slam into the middle one and the second line is simply there, word by word, without any motion at all.
import { cutCSS, cutJS, setType, takeTag, place, faceOf, TAN, esc } from './_cut-kit.mjs';

export const meta = {
  "slug": "bs-heading-smash-title",
  "name": "Smash Title",
  "category": "transition",
  "duration": 4.5,
  "defaultStyle": "pitch-neon-lime",
  "needsPresenter": true
};

export const defaults = {
  "title": "TOO SIMPLE",
  "caption": "that is the point"
};

export default function build({ data: raw = {}, media, poster, mediaSize, focus, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5, D = 4.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const title = String(d.title ?? '').trim(), caption = String(d.caption ?? '').trim();
  const cjk = s => /[\u2e80-\u9fff\uac00-\ud7af]/.test(s), L = P ? 52 : slim ? 54 : 72, LH = cjk(title) ? 1.02 : /[gjpqy]/.test(title) ? .98 : .86;
  const cap = cjk(title) ? .86 : .75, drop = cjk(title) ? .08 : /[gjpqy]/.test(title) ? .22 : 0;

  // One size for the whole shot: the title is as wide as the frame.
  const type = setType(title, { w: W - L * 2, h: P ? H * (tall ? .46 : .44) : H * .45, max: 520, lines: P ? 3 : 2, lh: LH });
  const fs = type.size, n = type.rows.length, block = n * fs * LH, ink = (n - 1) * fs * LH + fs * (cap + drop), inkTop = fs * (LH / 2 + .37 - cap);
  const say = caption ? setType(caption, { w: (W - L * 2) * (P ? 1 : .86), h: P ? (tall ? 500 : 330) : 252, max: P ? (tall ? 236 : 200) : 206, lines: P || slim || caption.length > 26 ? 2 : 1, lh: 1.02 }) : null;
  const sayH = say ? say.rows.length * say.size * 1.02 : 0, air = P ? 74 : 56;

  // Rest position of the pair on black, and of the title over the speaker.
  const zoneT = P ? (tall ? 190 : 70) : 56, zoneB = H - S.bottom + (P ? -10 : 34), sum = ink + (say ? air + sayH : 0);
  const restTop = Math.max(zoneT, zoneT + (zoneB - zoneT - sum) * (say ? (P ? .5 : .64) : .5)), restY = restTop - inkTop, midY = H / 2 - ink / 2 - inkTop, sayY = restTop + ink + air;
  const overY = H - S.bottom + (P ? -4 : 20) - ink - inkTop;
  // The outer copies follow the lean of the letters.
  const pitch = Math.max(block * 1.03, P ? H * (tall ? .33 : .34) : 0), off = W * (P ? .1 : .115) + pitch * TAN;

  const size = mediaSize || { width: 1920, height: 1080 }, up = size.height > size.width, f = faceOf(focus, size);
  const cam = place(size, W, H, f, P ? { x: .5, y: tall ? .3 : .27, zoom: up ? 1.27 : 1.12 } : { x: .5, y: .31, zoom: up ? 1 : slim ? 1.06 : 1.14 });
  const hitAt = 1.2, two = hitAt + .1, three = hitAt + .2, shut = 2.26, talk = 2.76;
  const words = say ? say.rows.map(r => (/\s/.test(r) || !cjk(r) ? r.split(/\s+/).map((w, i, a) => w + (i < a.length - 1 ? ' ' : '')) : [r])) : [], count = words.flat().length, beat = Math.min(.2, .78 / Math.max(1, count));
  let w = 0;
  const rows = type.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join(''), T = v => +v.toFixed(3);
  return {
    duration: D,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck sm-root">
  <div class="ck-abs sm-film" id="sm-film" style="transform-origin:${cam.faceX.toFixed(0)}px ${cam.faceY.toFixed(0)}px">${media || poster ? takeTag({ src: media, poster, id: 'sm-pres', css: cam.css }) : ''}<i class="ck-shade sm-low"></i></div>
  <h1 class="ck-abs ck-type sm-t" id="sm-over" style="top:${overY.toFixed(0)}px">${rows}</h1>
  <div class="ck-abs sm-black" id="sm-black"><div class="ck-abs sm-hold" id="sm-hold">
    <div class="ck-abs ck-type sm-t is-side" id="sm-a" style="top:${restY.toFixed(0)}px" aria-hidden="true">${rows}</div>
    <div class="ck-abs ck-type sm-t is-side" id="sm-c" style="top:${restY.toFixed(0)}px" aria-hidden="true">${rows}</div>
    <div class="ck-abs ck-type sm-t" id="sm-b" style="top:${restY.toFixed(0)}px">${rows}</div>
    ${say ? `<p class="ck-abs ck-type sm-say" style="top:${sayY.toFixed(0)}px;font-size:${say.size}px">${words.map(r => `<span class="ck-row">${r.map(x => `<span class="sm-w" data-i="${w++}">${e(x)}</span>`).join('')}</span>`).join('')}</p>` : ''}
  </div></div>
</div>`,
    css: `${cutCSS}
.sm-film,.sm-hold{inset:0}
.sm-low{left:0;right:0;bottom:0;height:${P ? 62 : 68}%;background:linear-gradient(180deg,transparent,rgb(5 6 9/.56) 42%,rgb(5 6 9/.78))}
.sm-t{margin:0;left:${L}px;width:${W - L * 2}px;font-size:${fs}px;line-height:${LH};color:#fff;white-space:nowrap;transform-origin:50% ${(inkTop + ink / 2).toFixed(0)}px}
.sm-t.is-side{color:var(--accent)}
.sm-black{inset:0;background:#050608}
.sm-hold{transform-origin:50% ${(restTop + ink / 2).toFixed(0)}px}
.sm-say{margin:0;left:${L + 4}px;color:#fff;line-height:1.02}.sm-w{white-space:pre}
`,
    js: cutJS(D, `
const go=${T(hitAt)},two=${T(two)},three=${T(three)},shut=${T(shut)},pitch=${T(pitch)},off=${T(off)},mid=${T(midY - restY)};
// Over the speaker: hurled in from low left, a slow drift that never stops, then straight at the lens.
add('#sm-film',{s:[[0,1.02],[.44,1.05,'soft'],[go-.2,1.075,'lin'],[go,1.4,'in']],dx:hit(.47,-14,6,9),dy:hit(.47,9,6,9),shutter:0});
add('.sm-low',{o:[[.1,0],[.42,1,'out']]});
add('#sm-over',{x:[[.1,${T(-W * 1.25)}],[.47,${T(-W * .012)},'out'],[go-.18,${T(W * .022)},'lin'],[go,${T(W * .03)},'in']],y:[[.1,${T(H * .34)}],[.47,0,'out'],[go-.18,-8,'lin'],[go,${T(-(overY - midY))},'in']],r:[[.1,-11],[.5,-1.6,'out'],[go-.18,-1,'lin'],[go,0,'in']],s:[[.1,1.24],[.47,1,'out'],[go-.18,1.03,'lin'],[go,1.62,'in']],o:[[.09,0],[.1,1,'hold'],[go-.001,1],[go,0,'hold']]});
// Contact. Black, and the title three times: the middle first, the other two a beat late from opposite sides.
add('#sm-black',{o:[[go-.001,0],[go,1,'hold']]});
add('#sm-b',{y:[[go,mid],[shut-.02,mid],[shut+.2,0,'out']],s:[[go,1.3],[go+.17,.985,'out'],[go+.34,1,'soft'],[shut-.03,1],[shut+.04,.945,'out'],[shut+.3,1,'over']],x:[[go+.2,0],[shut-.2,${T(-W * .006)},'lin'],[shut,0,'soft']]});
add('#sm-a',{y:[[two,mid-pitch],[shut-.24,mid-pitch-6,'lin'],[shut-.01,mid,'in'],[shut+.2,${T(fs * -.022)},'out']],x:[[two-.01,${T(W * 1.1)}],[two+.16,off*.94,'out'],[shut-.24,off*1.12,'lin'],[shut-.01,0,'in'],[shut+.02,0],[shut+.26,${T(fs * .03)},'over']],o:[[two-.012,0],[two-.01,1,'hold'],[shut+.2,1],[shut+.21,0,'hold']]});
add('#sm-c',{y:[[three,mid+pitch],[shut-.24,mid+pitch+6,'lin'],[shut-.01,mid,'in'],[shut+.2,${T(fs * .026)},'out']],x:[[three-.01,${T(-W * 1.1)}],[three+.16,-off*.94,'out'],[shut-.24,-off*1.12,'lin'],[shut-.01,0,'in'],[shut+.02,0],[shut+.26,${T(fs * -.03)},'over']],o:[[three-.012,0],[three-.01,1,'hold']]});
add('#sm-hold',{dx:sum(hit(go,22,9,9),hit(two+.1,-12,9,11),hit(three+.1,12,9,11)),dy:sum(hit(go,-15,8,9),hit(shut,-24,7,9)),s:[[shut+.3,1],[${D},1.022,'lin']],shutter:0});
// Dry: every word is just there on its frame.
add('.sm-w',(el)=>({o:t=>t>=${T(talk)}+(+el.dataset.i)*${T(beat)}?1:0}));
`),
  };
}

export const inputs = {
  "required": [
    "title",
    "caption"
  ],
  "copyFields": [],
  "extra": [],
  "limits": {},
  "source": "presenter",
  "cutout": false,
  "imageSlots": [],
  "requiredImages": [],
  "optionalImages": [],
  "guidance": "Keep the title short enough for a three-column lockup. The caption appears in the last beat."
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "lower-third",
  "base": "plain",
  "alternate": "plain",
  "frame": "canvas",
  "id": 498,
  "portrait": "presenter",
  "anchor": "sc-498",
  "media": true,
  "light": {
    "wide": "b",
    "tall": "b",
    "cue": 0.5,
    "span": 3.8,
    "action": "headline hits its hold"
  },
  "note": "Hurl the title across the speaker with real blur, let it drift, then run it at the lens. Cut to black on contact and stand the title there three times, out of register, before the outer two slam into the middle one. The second line has no motion: each word is simply there on its beat.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": [],
  "clipOpen": {}
};
