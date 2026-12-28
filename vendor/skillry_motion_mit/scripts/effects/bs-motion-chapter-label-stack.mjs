import {emptyCopy} from '../content.mjs';
// #264 Chapter Label Stack: two ways to set a line. The first words are fired in far too fast and land crooked. The rest are set slowly, letter by letter, each one gliding exactly into its own outline. When the last letter is home, the sloppy half is pulled straight too.
import { cutCSS, cutJS, setType, widthOf, esc } from './_cut-kit.mjs';

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-chapter-label-stack',
  name: 'Chapter Label Stack',
  category: 'chapter',
  duration: 6.8,
  description: 'A chapter pill, a big headline and a short subtitle stack in the center to open a new section.',
};

export const defaults = {
  chapter: 'Chapter 02',
  title: 'Faster is not always clearer',
  subtitle: 'A small timing test',
};

const cutWords = s => {
  if (/\s/.test(s) || !/[\u2e80-\u9fff\uac00-\ud7af]/.test(s)) return s.split(/\s+/).filter(Boolean);
  let raw; try { raw = Array.from(new Intl.Segmenter('zh', { granularity: 'word' }).segment(s), x => x.segment); } catch { raw = Array.from(s); }
  return raw.reduce((out, x) => { if (out.length && /^[\p{P}\p{S}]/u.test(x)) out[out.length - 1] += x; else out.push(x); return out; }, []);
};

export default function build({ data: raw = {}, esc: e = esc, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const get = k => String(d[k] ?? '').trim(), chapter = get('chapter'), title = get('title') || defaults.title, sub = get('subtitle'), D = 6.8;
  const floor = H - S.bottom, full = /[\u2e80-\u9fff\uac00-\ud7af]/.test(title), lead = full ? 1.04 : .93, roof = P ? (tall ? 150 : 66) : 72, L = P ? 58 : slim ? 64 : 84;

  const ss = sub ? setType(sub, { w: W - L * 2, max: P ? (tall ? 116 : 84) : 98, lines: P ? 2 : 1, lh: 1.08 }) : { size: 0, rows: [] }, subH = ss.rows.length * ss.size * 1.08;
  const cs = chapter ? Math.min(P ? (tall ? 90 : 66) : 82, setType(chapter, { w: W * .7, max: 90, lines: 1 }).size) : 0, plateH = cs ? Math.round(cs * 1.4) : 0, plateW = cs ? Math.round(widthOf(chapter) * cs + cs * 1.06) : 0;
  // The rail is the edge of a steel rule that runs down to the end of the frame. The subtitle is set on its face.
  const tick = P ? (tall ? 66 : 48) : 66, subY = floor - subH + (P ? 6 : 6), lineY = Math.round((sub ? subY - 12 : floor + 10) - Math.max(plateH / 2 + 8, tick + 6)), room = lineY - plateH / 2 - (P ? 34 : 34) - roof;
  const t = setType(title, { w: W - L * 2 - (P ? 0 : 20), h: room, max: P ? 400 : 350, lines: P ? 4 : 3, lh: lead }), fs = t.size, lh = fs * lead;
  const y0 = roof + Math.max(0, room - lh * t.rows.length) * .5;

  // The first half of the sentence is thrown, the second half is set by hand.
  const splitter = new Intl.Segmenter('und', { granularity: 'grapheme' }), glyphs = w => /[\u0600-\u08FF\u0900-\u0DFF]/u.test(w) ? [w] : Array.from(splitter.segment(w), u => u.segment);
  const rows = t.rows.map(cutWords), total = rows.flat().length, ends = rows.slice(0, -1).map((_, i) => rows.slice(0, i + 1).flat().length), quick = ends.length ? ends.reduce((a, b) => Math.abs(b - total / 2) < Math.abs(a - total / 2) ? b : a) : Math.max(1, Math.ceil(total / 2)), spaced = /\s/.test(title);
  let wi = 0, gi = 0; const fast = [], slow = [], ink = [], ghost = [];
  rows.forEach((ws, r) => {
    const y = (y0 + r * lh).toFixed(1); let a = '', b = '', x = L;
    ws.forEach((w, k) => {
      const sp = k && spaced ? '<i class="ck-sp"></i>' : '';
      if (sp) x += .19 * fs;
      if (wi < quick) { fast.push({ x, w: widthOf(w) * fs, y: y0 + r * lh }); a += `${sp}<span class="ls-w" data-i="${wi}">${e(w)}</span>`; b += `${sp}<span class="ls-no">${e(w)}</span>`; x += widthOf(w) * fs; }
      else { const g = glyphs(w); a += sp + '<span class="ls-wd">'; b += sp + '<span class="ls-wd">'; g.forEach(c => { slow.push({ x }); a += `<span class="ls-g" data-i="${gi}">${e(c)}</span>`; b += `<span class="ls-o" data-i="${gi++}" data-c="${e(c)}"></span>`; x += widthOf(c) * fs; }); a += '</span>'; b += '</span>'; }
      wi++;
    });
    ink.push(`<span class="ls-row" style="top:${y}px;left:${L}px">${a}</span>`); ghost.push(`<span class="ls-row" style="top:${y}px;left:${L}px">${b}</span>`);
  });

  const F = fast.map((_, i) => +(.05 + i * Math.min(.2, .62 / Math.max(1, quick - 1)) - (i > 1 ? .04 * (i - 1) : 0)).toFixed(3)), slam = F[F.length - 1];
  const from = slam + .42, last = 4.1, step = slow.length > 1 ? (last - from - 1.05) / (slow.length - 1) : 0, Q = slow.map((_, i) => +(from + 1.05 + i * step).toFixed(3)), done = slow.length ? last : 3.2;
  const crook = [[-2.6, -14], [3.4, 16], [-3.8, -10], [2.4, 12], [-2.2, 9], [3, -12]], glide = P ? 250 : 290;
  return {
    duration: D,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck ls-root"><div class="ck-abs ls-stage" id="ls-stage">
  ${fast.map((f, i) => `<i class="ck-abs ls-streak" id="ls-s-${i}" style="left:${(f.x - W * .8).toFixed(0)}px;top:${(f.y + fs * .24).toFixed(0)}px;width:${(W * .8 + f.w * .5).toFixed(0)}px;height:${(fs * .56).toFixed(0)}px"></i>`).join('')}
  <div class="ck-abs ls-ghost ck-type" aria-hidden="true" style="font-size:${fs}px">${ghost.join('')}</div>
  <h1 class="ck-abs ls-title ck-type" id="ls-title" style="font-size:${fs}px">${ink.join('')}</h1>
  <div class="ck-abs ls-line" id="ls-line" style="top:${lineY}px;height:${H - lineY + 80}px"></div>
  ${sub ? `<div class="ck-abs ls-subwin" style="left:${L}px;top:${subY.toFixed(0)}px"><p class="ck-type ls-sub" id="ls-sub" style="font-size:${ss.size}px">${ss.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</p></div>` : ''}
  ${chapter ? `<div class="ck-abs ls-plate" id="ls-plate" style="left:${L + 4}px;top:${lineY - Math.round(plateH / 2)}px;width:${plateW}px;height:${plateH}px;font-size:${cs}px"><i class="ck-plate"></i><span class="ck-type">${e(chapter)}</span></div>` : ''}
</div></div>`,
    css: `${cutCSS}
.ls-stage,.ls-title,.ls-ghost{inset:0;margin:0}
.ls-row{position:absolute;white-space:nowrap;line-height:${lead};color:var(--canvas-ink)}
.ls-w{display:inline-block;transform-origin:50% 78%}.ls-no{visibility:hidden}
.ls-wd,.ls-g,.ls-o{display:inline-block;white-space:nowrap}.ls-g{color:var(--accent)}
.ls-o{color:var(--bg);-webkit-text-stroke:5px color-mix(in srgb,var(--canvas-ink) 74%,var(--bg));paint-order:stroke fill}.ls-o::before{content:attr(data-c)}
.ls-streak{background:repeating-linear-gradient(180deg,transparent 0 9px,color-mix(in srgb,var(--canvas-ink) 60%,transparent) 9px 12px,transparent 12px 23px,color-mix(in srgb,var(--canvas-ink) 34%,transparent) 23px 29px,transparent 29px 41px);-webkit-mask:linear-gradient(90deg,transparent,#000);mask:linear-gradient(90deg,transparent,#000);transform-origin:100% 50%}
.ls-line{left:-60px;width:${W + 120}px;background:linear-gradient(180deg,color-mix(in srgb,var(--canvas-ink) 92%,var(--bg)) 0 7px,transparent 7px),repeating-linear-gradient(90deg,color-mix(in srgb,var(--canvas-ink) 88%,var(--bg)) 0 5px,transparent 5px 240px) 0 0/100% ${tick}px no-repeat,repeating-linear-gradient(90deg,color-mix(in srgb,var(--canvas-ink) 66%,var(--bg)) 0 4px,transparent 4px 120px) 0 0/100% ${Math.round(tick * .72)}px no-repeat,repeating-linear-gradient(90deg,color-mix(in srgb,var(--canvas-ink) 46%,var(--bg)) 0 3px,transparent 3px 24px) 0 0/100% ${Math.round(tick * .46)}px no-repeat,linear-gradient(180deg,color-mix(in srgb,var(--canvas-ink) 27%,var(--bg)),color-mix(in srgb,var(--canvas-ink) 17%,var(--bg)) 34%,color-mix(in srgb,var(--canvas-ink) 10%,var(--bg)));transform-origin:50% 0}
.ls-plate{color:var(--accent-ink);display:grid;place-items:center;white-space:nowrap}.ls-plate .ck-type{position:relative;line-height:1;padding-bottom:.05em}
.ls-subwin{overflow:hidden;white-space:nowrap;padding:0 20px ${Math.round(ss.size * .16)}px 0}.ls-sub{margin:0;line-height:1.08;color:var(--canvas-ink)}
`,
    js: cutJS(D, `
const F=${JSON.stringify(F)},Q=${JSON.stringify(Q)},crook=${JSON.stringify(crook)},done=${done},W=${W};
// Far too fast: a tenth of a second of flight, a dent, a bounce, and it stays crooked.
add('.ls-w',(el)=>{const i=+el.dataset.i,a=F[i],c=crook[i%6],h=${fs};
 return {x:[[a-.13,-W*1.08],[a,h*.17,'lin'],[a+.09,-h*.05,'out'],[a+.2,0,'soft']],sx:[[a-.13,1.5],[a-.01,1.5],[a+.05,.8,'out'],[a+.2,1,'soft']],k:[[a-.1,16],[a,-15,'lin'],[a+.24,0,'over']],
  y:[[a,0],[a+.07,c[1]*h/260,'out'],[done,c[1]*h/260],[done+.34,0,'over']],r:[[a,0],[a+.08,c[0]*1.7,'out'],[a+.26,c[0],'soft'],[done,c[0]],[done+.34,0,'over']],
  dx:sum(...F.slice(i+1).map((b,j)=>hit(b,-h*.075/(j+1),5,11))),o:[[a-.131,0],[a-.13,1,'hold']],shutter:1.5};});
F.forEach((a,i)=>add('#ls-s-'+i,{sx:[[a-.06,1],[a+.42,0,'out']],o:[[a-.015,0],[a+.005,.9,'lin'],[a+.36,0,'lin']],shutter:0}));
// Slow and exact: every letter glides at walking pace into its outline and stops dead.
add('.ls-g',(el)=>{const b=Q[+el.dataset.i],a=b-1.5,v=${glide};return {x:t=>{const p=Math.max(0,Math.min(1,(t-a)/(b-a)));return v*(1-p)*(1-p*.42);},o:[[a,0],[a+.42,1,'lin']],shutter:0};});
add('.ls-o',(el)=>{const i=+el.dataset.i,b=Q[i];return {o:[[F[F.length-1]+.02+i*.012,0],[F[F.length-1]+.05+i*.012,1,'lin'],[b,1],[b+.02,0,'hold']]};});
// The rule takes the shock. The plate overshoots to the far end and comes back at the speed of the letters.
add('#ls-line',{dy:sum(...F.map((a,i)=>hit(a,${P ? 13 : 15}*(1+i*.3),9,9)),hit(done,4,9,10)),r:sum(...F.map((a,i)=>hit(a,.22*(i%2?-1:1),7,9))),shutter:0});
${chapter ? `add('#ls-plate',{x:[[0,-${plateW + L + 60}],[${slam},${W - L * 2 - plateW - 6},'in'],[${(slam + .1).toFixed(3)},${W - L * 2 - plateW - 52},'out'],[${(slam + .26).toFixed(3)},${W - L * 2 - plateW - 40},'soft'],[${from.toFixed(2)},${W - L * 2 - plateW - 40}],[${done},0,'lin']],k:[[${slam - .04},14],[${slam + .02},-12,'lin'],[${(slam + .24).toFixed(3)},0,'over']],ds:hit(${done},.035,7,10),shutter:1});` : ''}
${sub ? `add('#ls-sub',{y:[[${done + .3},${(subH * 1.15).toFixed(0) * 1.2}],[${done + .86},0,'out']],o:[[${done + .29},0],[${done + .3},1,'hold']]});` : ''}
add('#ls-stage',{s:[[0,1.02],[${slam},1.02],[${slam + .2},1,'out'],[${done},1.022,'lin'],[${done + .3},1.006,'out'],[${D},1.018,'lin']],dx:sum(...F.map((a,i)=>hit(a,${P ? 15 : 24}*(1+i*.35),7,9))),r:sum(...F.map((a,i)=>hit(a,.5*(i%2?-1:1),6,9))),shutter:.6});
`),
  };
}

export const inputs = {
  "required": [
    "chapter",
    "title",
    "subtitle"
  ],
  "copyFields": [],
  "extra": [],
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
  "role": "type",
  "base": "plain",
  "alternate": "contour",
  "frame": "canvas",
  "id": 264,
  "portrait": "native",
  "anchor": "ls-root",
  "media": false,
  "light": {
    "wide": "s",
    "tall": "s",
    "cue": 0.6,
    "span": 5.51,
    "action": "subheading clears the chapter mark"
  },
  "note": "The words act out two speeds. Fire the first half in and let it land crooked, then set the second half letter by letter into its outline without any bounce. A steel rule carries the line and fills the foot of the frame. The chapter plate overshoots along its edge and returns at the pace of the letters. The last letter pulls the whole line straight, and only then does the subtitle rise on the face of the rule.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
