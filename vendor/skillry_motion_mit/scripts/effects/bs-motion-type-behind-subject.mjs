import {emptyCopy} from '../content.mjs';
// #337 Title Behind Subject: the title is a wall behind the speaker. Letters are heaved up from below the shoulders one by one, the last line arrives on a slab that shakes the ones above, and the take leans in.
import { cutCSS, cutJS, widthOf, takeTag, place, faceOf, TAN, esc } from './_cut-kit.mjs';

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-type-behind-subject',
  needsMatte: true,
  name: 'Title Behind Subject',
  category: 'type',
  duration: 6.8,
  description: 'A huge title punches out from behind the presenter and settles on both sides of the head.',
};

export const defaults = {
  title: 'MAKE IT CLEAR',
};

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/u;
// Row height in ems: capitals and figures sit tighter than lines with tails or full-width glyphs.
const lineOf = s => (CJK.test(s) ? 1.02 : /[a-z,;()Q]/.test(s) ? 1.02 : .84);

export default function build({ data: raw = {}, media, poster, images = {}, esc: e = esc, portrait, width: W = 1920, height: H = 1080, safe, mediaSize, focus }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const matte = images['presenter-matte'] || '', live = !!(media || poster);

  const size = mediaSize?.width ? mediaSize : { width: 1920, height: 1080 }, up = size.height > size.width, foc = faceOf(focus, size);
  const cam = P
    ? place(size, W, H, foc, { x: .5, y: tall ? .6 : .585, zoom: up ? (tall ? 1.3 : 1.12) : 1.06 })
    : place(size, W, H, foc, { x: slim ? .74 : .735, y: .375, zoom: up ? 1.2 : slim ? 1.16 : 1.46 });
  const hair = cam.faceY - cam.h * (up ? .172 : .195), headL = cam.faceX - cam.w * (up ? .165 : .06);

  // Every row is set to the full width of the wall. The break that fills the wall best wins, unless the creator set one.
  const title = String(d.title ?? defaults.title).trim(), byHand = title.split(/\r?\n/u).map(s => s.trim()).filter(Boolean);
  const words = byHand.join(' ').split(/\s+/u).filter(Boolean), at = Number(d.breakAfter);
  const x0 = P ? 58 : slim ? 70 : 96, top = P ? (tall ? 158 : 66) : 80, pad = P ? 26 : 30, seam = P ? 18 : 22;
  // Where the body begins on the left at height y: hair, then the slope from collar to shoulder.
  const collar = cam.faceY + cam.h * .1, tip = cam.faceY + cam.h * (up ? .13 : .215), out = up ? .36 : .17;
  const body = y => (y <= collar ? headL : headL - (Math.min(1, (y - collar) / Math.max(1, tip - collar)) * (out - (cam.faceX - headL) / cam.w)) * cam.w);
  const limit = (y, f) => (!live || P ? W - x0 : body(y) + (matte ? Math.min(cam.w * .034, f * .17) : -34));
  const HIDE = .24;
  const measure = rows => {
    let ends = rows.map(() => limit(top, 200)), size, ys, k = 1;
    for (let pass = 0; pass < 9; pass++) {
      const s = rows.map((r, i) => Math.min(P ? 520 : 640, (ends[i] - x0) / (widthOf(r) + .05)));
      const h = s.map((v, i) => v * lineOf(rows[i])), sum = h.reduce((a, b) => a + b, 0), gaps = pad * 2 + seam * (rows.length - 1);
      // Tall frames: the hair may cover the feet of the last line, never more than a quarter of it.
      k = Math.min(1, live && P ? (hair - top - pad - seam * (rows.length - 1)) / (sum - (matte ? HIDE : -.05) * h[h.length - 1]) : ((live ? H - S.bottom + 4 : H - S.bottom) - top - gaps) / sum);
      size = s.map(v => v * k);
      let y = top; ys = size.map((v, i) => { const t = y; y += v * lineOf(rows[i]) + seam; return t; });
      ends = ends.map((e0, i) => e0 * .5 + .5 * limit(ys[i] + size[i] * lineOf(rows[i]) * .6 + (i === rows.length - 1 ? pad : 0), size[i]));
    }
    const big = Math.max(...size), least = Math.min(...size);
    return { rows, size: size.map(Math.floor), least, fill: size.reduce((n, v, i) => n + v * v * widthOf(rows[i]), 0) * (least / big) ** .7 };
  };
  const joined = byHand.join(' '), units = words.length > 1 ? words : CJK.test(joined) ? Array.from(new Intl.Segmenter('zh', { granularity: 'word' }).segment(joined), x => x.segment) : [joined], j = words.length > 1 ? ' ' : '';
  let wall;
  if (byHand.length > 1) wall = measure(byHand.slice(0, 4));
  else if (Number.isInteger(at) && at > 0 && at < words.length) wall = measure([words.slice(0, at).join(' '), words.slice(at).join(' ')]);
  else {
    const splits = [[units.join(j)]];
    for (let a = 1; a < units.length; a++) { splits.push([units.slice(0, a).join(j), units.slice(a).join(j)]); for (let b = a + 1; b < units.length; b++) splits.push([units.slice(0, a).join(j), units.slice(a, b).join(j), units.slice(b).join(j)]); }
    wall = splits.map(measure).sort((a, b) => (b.fill * Math.min(1, b.least / 120)) - (a.fill * Math.min(1, a.least / 120)))[0];
  }
  const n = wall.rows.length, tallness = wall.rows.map((r, i) => wall.size[i] * lineOf(r)), used = tallness.reduce((a, b) => a + b, 0) + pad * 2 + seam * (n - 1);
  const foot = P && live ? hair + (matte ? HIDE : -.05) * tallness[n - 1] + pad : H - S.bottom + 4;
  let y = Math.max(top, P ? foot - used : top + (foot - top - used) * .5);
  const rowY = tallness.map((h, i) => { const last = i === n - 1; const v = y + (last ? pad : 0); y += h + seam; return v; });
  const slab = { t: rowY[n - 1] - pad, h: tallness[n - 1] + pad * 2 };

  // Letters: earlier rows fly, the last row is pushed up inside its slab.
  let k = 0;
  const glyphs = (row, i) => Array.from(row).map(c => (/\s/.test(c) ? '<i class="bs-gap"></i>' : `<span class="bs-g${i === n - 1 ? ' is-last' : ''}" data-k="${k++}">${e(c)}</span>`)).join('');
  const rowHTML = (row, i, t) => `<div class="ck-type bs-line" data-row="${i}" style="left:${x0}px;top:${t.toFixed(1)}px;height:${tallness[i].toFixed(1)}px;font-size:${wall.size[i]}px;line-height:${tallness[i].toFixed(1)}px">${glyphs(row, i)}</div>`;
  const flying = wall.rows.slice(0, -1).join('').replace(/\s/g, '').length, lastN = Array.from(wall.rows[n - 1].replace(/\s/g, '')).length;
  const go = .46, gap = flying ? Math.min(.115, 1.5 / flying) : 0, land = flying ? Math.max(2.5, go + gap * flying + 1) : 1.1, lean = Math.max(4.02, land + .95);
  const upper = wall.rows.slice(0, -1).map((r, i) => rowHTML(r, i, rowY[i])).join('');
  const lower = `<div class="ck-abs bs-slab" id="bs-slab" style="top:${slab.t.toFixed(1)}px;height:${slab.h.toFixed(1)}px"><i class="bs-face"></i><div class="bs-crop">${rowHTML(wall.rows[n - 1], n - 1, pad)}</div></div>`;

  const plate = (html, cls = '') => `<div class="ck-abs bs-plate${cls}" style="transform-origin:${cam.faceX.toFixed(0)}px ${cam.faceY.toFixed(0)}px">${html}</div>`;
  const front = /\.(png|webp|jpe?g)$/i.test(matte) ? `<img id="behind-matte" class="ck-take" src="${e(matte)}" alt="" style="${cam.css}">` : `<video id="behind-matte" class="ck-take" src="${e(matte)}" muted playsinline loop preload="auto" data-start="0" data-track-index="1" style="${cam.css}"></video>`;
  return {
    duration: 6.8,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck bs-root" id="bs-world">
  ${live ? plate(takeTag({ src: media, poster, id: 'behind-base', css: cam.css })) + '<i class="ck-shade bs-tint" id="bs-tint"></i>' : ''}
  <h1 class="ck-abs bs-title" id="behind-title" data-layout-allow-occlusion aria-label="${e(title)}" style="transform-origin:${cam.faceX.toFixed(0)}px ${cam.faceY.toFixed(0)}px"><div class="ck-abs bs-upper" id="bs-upper">${upper}</div>${lower}</h1>
  ${live && matte ? plate(`<div class="bs-lift">${front}</div>`, ' is-front') : ''}
</div>`,
    css: `${cutCSS}
.bs-root{${live ? 'background:var(--dark)' : ''}}
.bs-plate,.bs-title,.bs-upper{inset:0}.bs-title{margin:0;font-weight:400}
.bs-plate.is-front{pointer-events:none}
.bs-lift{position:absolute;inset:0;filter:drop-shadow(-10px 12px 22px rgb(0 0 0/.55))}
.bs-tint{inset:0;background:rgb(5 7 9/.52)}
.bs-line{position:absolute;white-space:nowrap;color:${live ? '#fff' : 'var(--canvas-ink)'}}
.bs-g{display:inline-block;transform-origin:50% 88%}.bs-gap{display:inline-block;width:.19em}
.bs-slab{left:-60px;width:${W + 120}px}
.bs-face{position:absolute;inset:0;background:var(--accent)}
.bs-crop{position:absolute;inset:0;overflow:hidden}
.bs-slab .bs-line{color:var(--accent-ink);margin-left:60px}
`,
    js: cutJS(6.8, `
const go=${go},gap=${gap.toFixed(4)},land=${land.toFixed(3)},lean=${lean.toFixed(3)},H=${H};
// A letter is thrown past its line from below the frame, then falls back onto it.
add('.bs-g:not(.is-last)',(el,i)=>{const a=go+i*gap,top=${JSON.stringify(rowY.map(v => +v.toFixed(0)))}[+el.parentElement.dataset.row],h=parseFloat(getComputedStyle(el).fontSize);
 return {y:[[a,H-top+40],[a+.34,-h*.09,'out'],[a+.52,0,'drop']],r:[[a,i%2?9:-9],[a+.5,0,'soft']],sy:[[a+.52,1],[a+.56,.93,'out'],[a+.74,1,'over']],o:[[a-.01,0],[a,1,'hold']],
  // The slab hits and everything standing on it jumps.
  dy:t=>t<land+i*.012?0:-h*.085*Math.abs(Math.sin((t-land-i*.012)*8.6))*Math.exp(-(t-land-i*.012)*5.4)};});
add('#bs-slab',{y:[[land-.34,${(H - slab.t + 60).toFixed(0)}],[land,0,'in'],[land+.09,${P ? 10 : 14},'out'],[land+.3,0,'soft']],o:[[land-.35,0],[land-.34,1,'hold']]});
add('.bs-g.is-last',(el,i)=>{const a=land+.12+i*Math.min(.075,.6/${Math.max(1, lastN)}),h=parseFloat(getComputedStyle(el).fontSize);return {y:[[a,h*1.15],[a+.42,0,'over']],o:[[a-.01,0],[a,1,'hold']]};});
// The wall and the speaker sit at different depths, so the push separates them.
add('.bs-plate',{s:[[0,1.03],[.7,1,'soft'],[lean,1.012,'lin'],[lean+.5,${P ? 1.05 : 1.085},'whip'],[6.8,${P ? 1.07 : 1.115},'lin']],x:[[0,0],[6.8,${P ? 0 : 10},'lin']],shutter:.4});
add('#behind-title',{s:[[0,1],[lean,1.004,'lin'],[lean+.5,1.022,'whip'],[6.8,1.03,'lin']],shutter:0});
add('#bs-upper',{x:[[0,${P ? 5 : 8}],[6.8,${P ? -7 : -14},'lin']],shutter:0});
add('#bs-tint',{o:[[.3,0],[1.1,1,'soft']]});
const thud=sum(hit(land,${P ? 14 : 18},6,8.5),...Array.from({length:${flying}},(_,i)=>hit(go+i*gap+.52,2.4,9,16)));
// The frame grows by as much as it shakes, so no edge ever shows.
add('#bs-world',{dy:thud,s:t=>1+Math.abs(thud(t))*2.3/H,shutter:0});
`),
  };
}

export const inputs = {
  "required": [
    "title"
  ],
  "copyFields": [],
  "extra": [
    "breakAfter"
  ],
  "limits": {},
  "source": "presenter",
  "cutout": true,
  "imageSlots": [],
  "requiredImages": [],
  "optionalImages": [],
  "guidance": "Match the alpha matte to the speaker. breakAfter is a manual line-break override."
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "caption",
  "base": "plain",
  "alternate": "rules",
  "frame": "face",
  "id": 337,
  "portrait": "native",
  "anchor": "bs-root",
  "media": true,
  "light": {
    "wide": "h",
    "tall": "h",
    "cue": 0.6,
    "span": 5.51,
    "action": "title clears the silhouette"
  },
  "note": "Build the title as a wall behind the speaker. Heave the letters up from below the shoulders one at a time and let each fall onto its line. The last line comes up on a full-width slab, and its impact makes the earlier letters jump. Lean the take in after that, with the wall moving less than the body. Honor a manual line break or breakAfter, and check the cutout edge during the push.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "optional": {
    "breakAfter": null
  },
  "imageSlots": []
};
