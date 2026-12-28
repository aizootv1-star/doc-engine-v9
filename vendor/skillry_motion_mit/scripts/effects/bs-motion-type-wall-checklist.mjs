import {emptyCopy} from '../content.mjs';
// #342 Checklist on the Wall: the list is painted on the wall itself. The camera starts on the first word, travels down while a brush ticks each line, and pulls back to find the speaker standing in front of it.
import { cutCSS, cutJS, setType, widthOf, place, faceOf, isVideo, slotMedia, stroke, INK, esc } from './_cut-kit.mjs';

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-type-wall-checklist',
  needsMatte: true,
  name: 'Checklist on the Wall',
  category: 'type',
  duration: 6.8,
  description: 'The camera pulls back to an open wall beside the presenter, where a short checklist writes and ticks off.',
};

export const defaults = {
  title: 'Before you record',
  items: ['Quiet room', 'Clear lens', 'Simple outline', 'One test take'],
  wallRegion: [190, 210, 900, 700],
  presenterRegion: [1140, 0, 780, 1080],
};

const sameArr = (a, b) => Array.isArray(a) && a.length === 4 && a.every((v, i) => v === b[i]);
const RING = 'M54 14 C24 12 10 34 13 56 C16 82 44 92 64 84 C88 74 94 44 80 26 C72 16 60 11 46 16';
// Plaster eats a little of the paint. Static noise used as a mask, so it costs nothing per frame.
const worn = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="900"><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".034 .062" numOctaves="4" seed="8"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -5.4 0 0 0 4.35"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>');

export default function build({ data: raw = {}, media, poster, mediaSize, focus, images = {}, esc: e = esc, width: W = 1920, height: H = 1080, safe, portrait, imageSize = () => null }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const wallKey = images['wall-plate'] ? 'wall-plate' : 'wallPlate', wallSrc = images[wallKey] || '';
  const items = (Array.isArray(d.items) && d.items.length ? d.items : defaults.items).slice(0, 5).map(String), n = items.length, title = String(d.title ?? defaults.title ?? '').trim();
  const checked = i => !Array.isArray(d.checked) || d.checked[i] === true;

  // Regions keep their contract: 1920 by 1080 coordinates for wide, the ...Tall pair for an own portrait crop.
  const custom = (v, def) => (v && !sameArr(v, def) ? [Math.round(v[0] * W / 1920), Math.round(v[1] * H / 1080), Math.round(v[2] * W / 1920), Math.round(v[3] * H / 1080)] : null);
  const fitRect = r => {
    if (!Array.isArray(r) || r.length !== 4 || !r.every(v => Number.isFinite(+v)) || r[2] <= 0 || r[3] <= 0) return null;
    const l = Math.min(W - 1, Math.max(0, Math.round(+r[0]))), t = Math.min(H - 1, Math.max(0, Math.round(+r[1])));
    return [l, t, Math.min(W - l, Math.round(+r[2])), Math.min(H - t, Math.round(+r[3]))];
  };
  const base = P ? [0, Math.round(H * .49), W, H - Math.round(H * .49)] : [Math.round(W * .58), 0, W - Math.round(W * .58), H];
  const pr = (P ? fitRect(d.presenterRegionTall) : null) || fitRect(custom(d.presenterRegion, stockDefaults.presenterRegion)) || base;
  const under = P ? pr[1] - 10 : H - S.bottom + 10, leftRoom = pr[0] - S.side - 30, rightRoom = W - pr[0] - pr[2] - S.side - 30;
  const slotW = Math.min(1000, Math.max(leftRoom, rightRoom));
  const free = P && under - S.top >= 400 ? [S.side, tall ? 150 : 60, W - S.side * 2, under - (tall ? 150 : 60)] : [leftRoom >= rightRoom ? S.side : W - S.side - slotW, S.top, slotW, H - S.top - S.bottom + 10];
  const wr = (P ? fitRect(d.wallRegionTall) : null) || fitRect(custom(d.wallRegion, stockDefaults.wallRegion)) || fitRect(free) || [S.side, S.top, W - 2 * S.side, 600];

  // Painted lines, all from one left edge.
  const head = title ? setType(title, P ? { w: Math.min(wr[2], Math.max(wr[2] * .76, 420)), h: wr[3] * .43, max: 190, lines: 3, lh: 1 } : { w: wr[2], h: wr[3] * .32, max: 190, lines: 2, lh: 1 }) : { size: 0, rows: [] }, headH = head.rows.length * head.size * 1.02 + (title ? wr[3] * .045 : 0);
  const rowH = Math.min((wr[3] - headH) / n, P ? 190 : 214), cap = rowH * .78;
  const fit = items.map(t => setType(t, { w: wr[2] - cap * 1.12, max: cap, lines: 1 }).size), deep = Math.min(...fit) < cap * .46;
  const fs = deep ? Math.min(...items.map(t => setType(t, { w: wr[2] - cap * 1.05, h: rowH * .9, max: cap, lines: 2 }).size)) : Math.min(...fit), mk = Math.min(cap, fs * 1.02), tx = mk * 1.14;
  const block = headH + rowH * n, y0 = wr[1] + Math.max(0, wr[3] - block) * (P ? .3 : .5);
  const rows = items.map((t, i) => ({ t: deep && widthOf(t) * fs > wr[2] - tx - 8 ? setType(t, { w: wr[2] - tx, max: 9999, lines: 2 }).rows : [t], y: headH + rowH * (i + .5) }));
  const widest = Math.max(...rows.flatMap(r => r.t.map(widthOf))) * fs + tx;

  // Speaker: the cutout is free of its region's edges, a plain take stays inside them.
  const cut = media ? images['presenter-matte'] || '' : '', size = mediaSize || { width: 1920, height: 1080 }, up = size.height > size.width;
  const f = faceOf(focus, size), aim = { x: .5, y: P ? (tall ? .425 : .44) : .37, zoom: up ? (P ? 1.22 : 1.02) : P ? 1.06 : 1.32 };
  let cam = place(size, pr[2], pr[3], f, aim);
  if (cut) {
    // Shoulders may pass the region by a third, never more, and the figure always stands on the region's lower edge.
    const k = Math.min(cam.w / size.width, pr[2] * 1.36 / (size.width * (up ? .95 : .42))), w = size.width * k, h = size.height * k, l = pr[2] / 2 - w * f.x, t = Math.max(pr[3] - h, Math.min(0, pr[3] * aim.y - h * f.y));
    cam = { css: `left:${l.toFixed(1)}px;top:${t.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;` };
  }
  const vid = (src, id, track, cls = '') => (isVideo(src) ? `<video id="${id}" class="ck-take ${cls}" src="${e(src)}"${poster && !cut ? ` poster="${e(poster)}"` : ''} muted playsinline loop preload="auto" data-start="0" data-track-index="${track}" style="${cam.css}"></video>` : `<img id="${id}" class="ck-take ${cls}" src="${e(src)}" alt="" style="${cam.css}">`);
  const who = cut || media || poster || '';

  // Camera in frame coordinates: s, and the wall point that sits in the middle of the view.
  const go = title ? 1.24 : .42, step = Math.min(.74, 2.9 / n), at = i => go + i * step, out = Math.max(3.2, at(n - 1) + .72), home = out + .78;
  const eye = P ? { x: W / 2, y: tall ? H * .46 : H * .45 } : { x: W / 2, y: H * .5 };
  // In a tall frame the whole heading stays in view from the first moment, so the camera comes close by travelling down the wall instead.
  const line = Math.max(widest, ...head.rows.map(r => widthOf(r) * head.size)), zP = Math.min(1.5, (W - S.side * 2) / (line * .97));
  const ext = P ? Math.max(0, Math.ceil(H * .47 / zP - (y0 + headH * .46) + 90)) : 0;
  const zi = P ? zP : Math.min(2.2, W * .94 / (widest + 60)), z0 = Math.min(P ? 2.5 : 3.1, W * .8 / Math.max(160, widthOf((title || items[0]).split(/\s+/)[0]) * (head.size || fs)));
  // The view never runs past the edge of the wall plate.
  const look = (x, y, s) => [Math.min(0, Math.max(W - W * s, eye.x - x * s)), Math.min(ext * s, Math.max(H - H * s, eye.y - y * s)), s];
  const inner = zi * widest < W * .9 ? wr[0] + widest / 2 : wr[0] + W * .45 / zi;
  const down = (y, h, s) => [Math.min(0, Math.max(W - W * s, S.side - wr[0] * s)), Math.min(ext * s, Math.max(H - H * s, (tall ? 150 : 64) - y0 * s, h - y * s)), s];
  const stops = P ? [[0, down(title ? y0 + headH * .46 : y0 + rows[0].y, H * .47, zP * .985)], [.84, down(title ? y0 + headH * .46 : y0 + rows[0].y, H * .37, zP), 'soft']] : title ? [[0, look(wr[0] + W * .36 / z0, y0 + head.size * .52, z0)], [.82, look(wr[0] + Math.min(widthOf(head.rows[0] || '') * head.size - W * .3 / z0, W * .62 / z0), y0 + head.size * (head.rows.length > 1 ? .9 : .54), z0 * .9), 'soft']] : [[0, look(inner, y0 + rows[0].y, zi * 1.25)]];
  if (P) rows.forEach((r, i) => { const h = H * (tall ? .5 : .52); stops.push([at(i) + .02, down(y0 + r.y, h, zP), 'io']); if (i < n - 1) stops.push([at(i) + step * .5, down(y0 + r.y + 5, h, zP), 'lin']); });
  else rows.forEach((r, i) => { const v = look(inner, y0 + r.y, zi); stops.push([at(i) + .02, v, 'io']); if (i < n - 1) stops.push([at(i) + step * .5, look(inner + 4, y0 + r.y + 3, zi * 1.004), 'lin']); });
  stops.push([out, P ? down(y0 + rows[n - 1].y + 9, H * (tall ? .5 : .52), zP) : look(inner + 6, y0 + rows[n - 1].y + 4, zi * 1.01), 'lin'], [home, [0, 0, 1], 'whip'], [6.8, look(eye.x + (P ? 0 : 6), eye.y, 1.018), 'lin']);
  const track = k => JSON.stringify(stops.map(([t, v, ease]) => [+t.toFixed(3), +v[k].toFixed(4), ...(ease ? [ease] : [])]));
  const wall = place(imageSize(wallKey), W + 120, H + 120 + ext, { x: P ? .3 : .42, y: .5 }, { x: .5, y: .5, zoom: 1.03 });

  return {
    duration: 6.8,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck wc-root"><div class="ck-abs wc-camera" id="wall-camera">
  <div class="ck-abs wc-wall">${wallSrc ? slotMedia(wallSrc, { cls: 'ck-take', key: wallKey, alt: '', style: wall.css }) : '<i class="wc-plain"></i>'}<i class="ck-shade wc-veil"></i></div>
  <div class="ck-abs wc-paint" style="left:${wr[0]}px;top:${y0.toFixed(1)}px;width:${wr[2]}px;height:${block.toFixed(1)}px">
    ${title ? `<h1 class="ck-type wc-title" style="font-size:${head.size}px">${head.rows.map((r, i) => `<span class="ck-row wc-t" id="wc-t-${i}">${e(r)}</span>`).join('')}</h1>` : ''}
    ${rows.map((r, i) => `<div class="ck-abs wc-row" id="wall-row-${i}" style="top:${(r.y - rowH / 2).toFixed(1)}px;height:${rowH.toFixed(1)}px"><span class="ck-abs ck-type wc-text" id="wall-txt-${i}" style="left:${tx.toFixed(0)}px;font-size:${fs}px;top:${((rowH - r.t.length * fs * 1.04) / 2).toFixed(1)}px">${r.t.map(x => `<span class="ck-row">${e(x)}</span>`).join('')}</span></div>`).join('')}
  </div>
  <div class="ck-abs wc-paint is-tick" style="left:${wr[0]}px;top:${y0.toFixed(1)}px;width:${wr[2]}px;height:${block.toFixed(1)}px">
    ${rows.map((r, i) => `<div class="ck-abs wc-tick${checked(i) ? '' : ' is-empty'}" id="wall-tick-${i}" style="top:${(r.y - mk * .54).toFixed(1)}px;width:${mk.toFixed(0)}px">${stroke(checked(i) ? INK.check : RING, { sw: checked(i) ? 19 : 9 })}</div>`).join('')}
  </div>
  ${who ? `<div class="ck-abs wc-person${cut ? '' : ' is-film'}" id="wall-person" style="left:${pr[0]}px;top:${pr[1]}px;width:${pr[2]}px;height:${pr[3]}px">${cut && isVideo(cut) ? `<div class="ck-abs wc-cast">${vid(cut, 'wall-cast', 2)}</div>` : ''}${vid(who, 'wall-video', 0)}</div>` : ''}
</div></div>`,
    css: `${cutCSS}
.wc-root{background:var(--dark)}
.wc-camera{inset:0;transform-origin:0 0}
.wc-wall{inset:${-60 - ext}px -60px -60px}
.wc-plain{position:absolute;inset:0;background:radial-gradient(ellipse 90% 90% at 24% 26%,color-mix(in srgb,var(--canvas-ink) 24%,#5d574e),#2c2925 78%)}
.wc-veil{inset:0;background:rgb(18 12 7/.62)}
.wc-paint{color:rgb(238 236 231);mix-blend-mode:hard-light;transform:perspective(1900px) rotateY(${pr[0] + pr[2] / 2 > W / 2 || P ? 9 : -9}deg);transform-origin:${pr[0] + pr[2] / 2 > W / 2 || P ? '0%' : '100%'} 50%;-webkit-mask-image:url("data:image/svg+xml,${worn}");mask-image:url("data:image/svg+xml,${worn}")}
.wc-paint.is-tick{mix-blend-mode:normal;color:color-mix(in srgb,var(--accent) 80%,#fff)}
.wc-title{margin:0;font-weight:400;line-height:1.02}.wc-t{width:max-content;padding-right:.1em}
.wc-row{left:0;right:0}
.wc-text{line-height:1.04;padding-right:.1em}
.wc-tick{left:0}.wc-tick.is-empty{color:rgb(255 255 255/.72)}
.wc-person{pointer-events:none}.wc-person.is-film{overflow:hidden;box-shadow:0 40px 80px -20px rgb(0 0 0/.7)}
.wc-cast{inset:0;transform:translate(${P ? 34 : 64}px,${P ? 30 : 34}px) scale(1.03);filter:brightness(0) blur(26px);opacity:.62}
`,
    js: cutJS(6.8, `
// The wall, the paint and the speaker share one camera.
add('#wall-camera',{x:${track(0)},y:${track(1)},s:${track(2)},shutter:.6});
${who ? `add('#wall-person',{${P ? `y:[[${(out - .05).toFixed(2)},${Math.round(H - pr[1] + 60)}],[${(home + .12).toFixed(2)},0,'out']],` : ''}s:[[${out.toFixed(2)},1.1],[${(home + .5).toFixed(2)},1,'out'],[6.8,1.012,'lin']],shutter:.5});` : ''}
${head.rows.map((r, i) => `add('#wc-t-${i}',{wipe:[[${(.02 + i * .4).toFixed(2)},${i ? 0 : .12}],[${(.02 + i * .4 + (head.rows.length > 1 ? .5 : .8)).toFixed(2)},1,'soft']]});`).join('\n')}
${rows.map((r, i) => `add('#wall-txt-${i}',{wipe:[[${(at(i) - (i ? .3 : .22)).toFixed(2)},0],[${(at(i) + .12).toFixed(2)},1,'soft']]});
add('#wall-tick-${i}',{draw:[[${(at(i) + .14).toFixed(2)},0],[${(at(i) + .2).toFixed(2)},.34,'lin'],[${(at(i) + .36).toFixed(2)},1,'out']]});`).join('\n')}
`),
  };
}

export const inputs = {
  "required": [
    "title",
    "items"
  ],
  "copyFields": [],
  "extra": [
    "presenterRegionTall",
    "checked",
    "wallRegionTall"
  ],
  "limits": {
    "items": [
      1,
      5
    ]
  },
  "source": "presenter",
  "cutout": true,
  "imageSlots": [
    "wall-plate",
    "wallPlate"
  ],
  "requiredImages": [],
  "optionalImages": [
    "wall-plate",
    "wallPlate"
  ],
  "guidance": "Use a speaker and matching cutout. wall-plate is optional. Pass wallRegionTall and presenterRegionTall to reframe the actual portrait composition."
};

const stockDefaults=defaults;

// Stable art direction for this shot. Camera timing, copy and media remain editable.
export const design = {
  "role": "sequence",
  "base": "dots",
  "alternate": "linen",
  "frame": "rail",
  "id": 342,
  "portrait": "native",
  "anchor": "wc-root",
  "media": true,
  "light": {
    "wide": "s",
    "tall": "s",
    "cue": 0.62,
    "span": 5.51,
    "action": "wall list reaches last check"
  },
  "note": "The checklist is paint on the wall, so it keeps the wall's light, grain and perspective. Open close on the first word, travel down the list and tick every line with one brush stroke, then pull back in one move to find the speaker standing in front of it. Use wallRegionTall and presenterRegionTall in 1080 by 1920 coordinates for an independent portrait crop. Supply checked as boolean entries for a partly finished list; open lines get a painted ring.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "optional": {
    "checked": null,
    "wallRegionTall": null,
    "presenterRegionTall": null
  },
  "clipOpen": {
    "wall-plate": 0
  },
  "imageSlots": [
    "wall-plate",
    "wallPlate"
  ]
};
