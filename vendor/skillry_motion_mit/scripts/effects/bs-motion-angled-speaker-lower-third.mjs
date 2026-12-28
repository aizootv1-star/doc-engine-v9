import {emptyCopy} from '../content.mjs';
// #154 Angled Nameplate Lower Third: a hairline runs ahead, two slanted plates chase each other along it, and the name rises inside its own mask. After the read the plate folds down to a small strip and the take leans in.
import { cutCSS, cutJS, setType, typeRows, widthOf, takeTag, place, faceOf, TAN, esc } from './_cut-kit.mjs';

export const meta = {
  slug: 'bs-motion-angled-speaker-lower-third',
  name: 'Angled Nameplate Lower Third',
  category: 'overlay',
  duration: 6.2,
  defaultStyle: 'pitch-neon-lime',
  needsPresenter: true,
};

export const defaults = {
  orgTitle: 'Northwind Labs',
  speakerName: 'Alex Kim',
  roleSub: 'Head of Engineering',
  locationTag: 'Interview',
};

export default function build({ data: raw = {}, esc: e = esc, media, poster, mediaSize, focus, width: W = 1920, height: H = 1080, portrait, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5;
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const name = String(d.speakerName || defaults.speakerName).trim(), org = String(d.orgTitle || defaults.orgTitle).trim(), role = String(d.roleSub || defaults.roleSub).trim(), loc = String(d.locationTag || defaults.locationTag).trim();

  // Large state. Everything is measured from the left end of the rail and grows upward from the safe line.
  const L = P ? S.side + 14 : S.side + 10, room = W - L * 2, base = H - S.bottom + (P ? 0 : -4);
  const rt = setType(role, { w: room - 130, max: P ? 66 : 72, lines: 1 }), roleH = Math.round(rt.size * 1.5), roleW = widthOf(role) * rt.size + 92, step = P ? 34 : 52;
  const ot = setType(org, { w: room * .94, max: P ? 62 : 66, lines: 1 }), orgH = Math.round(ot.size * 1.12), rail = 6;
  const size = mediaSize || { width: 1920, height: 1080 }, up = size.height > size.width, f = faceOf(focus, size);
  const near = place(size, W, H, f, { x: .665, y: .35, zoom: up ? 1 : 1.32 }), far = place(size, W, H, f, P ? { x: .5, y: tall ? .36 : .33, zoom: up ? 1.05 : 1 } : { x: slim ? .56 : .6, y: .28, zoom: up ? 1 : 1.04 });
  // A short name leaves room for a close framing beside it. A long one runs under the chin, so the take sits wider and higher.
  const fit = (cam, max) => setType(name, { w: room - (P ? 90 : 190), max, lines: P ? 2 : 1, h: Math.min(P ? 330 : 262, cam ? base - roleH - orgH - 74 - (cam.faceY + cam.h * (up ? .16 : .185)) : 999), lh: .92 });
  const full = fit(null, P ? 236 : 262), close = !P && !slim && Math.max(...full.rows.map(widthOf)) * full.size + 150 + L < near.faceX - near.w * .078;
  const cam = close ? near : far, nt = close || P && tall ? full : fit(far, P ? 236 : 262);
  const padX = P ? 46 : 60, nameW = Math.max(...nt.rows.map(widthOf)) * nt.size, plateH = Math.round(nt.rows.length * nt.size * .92 + (P ? 48 : 40));
  const plateW = Math.min(room, Math.max(nameW + padX * 2 + plateH * TAN * .5, P ? 560 : 640));
  const cap = P ? 20 : 26;

  // Resting state: the same plate at k, with the role moved up beside the name when there is room for it.
  const k = Math.max(.6, Math.min(.72, (P ? 146 : 160) / nt.size)), beside = (plateW + cap + 14 + roleW * 1.08) * k <= room;
  const roleRest = beside ? { x: plateW + cap - 2, y: 0 } : { x: step, y: 0 };
  const lift = roleH;

  const lt = setType(loc, { w: room * .7, max: P ? 60 : 62, lines: 1 });

  const run = .62, at = run + .16, tuck = 3.86, T = v => +v.toFixed(2);
  return {
    duration: 6.2,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck an-stage">
  <div class="ck-abs an-bg" id="an-bg" style="transform-origin:${cam.faceX.toFixed(0)}px ${cam.faceY.toFixed(0)}px">${media || poster ? takeTag({ src: media, poster, id: 'lt-pres', css: cam.css }) : '<i class="an-none"></i>'}</div>
  <i class="ck-shade an-scrim" id="an-scrim"></i>
  ${loc ? `<i class="ck-shade an-lid" id="an-lid"></i><div class="ck-abs an-loc" id="an-loc" style="font-size:${lt.size}px"><i id="an-tick"></i><span class="ck-type">${typeRows([loc], { cls: 'an-lw', e })}</span></div>` : ''}
  <div class="ck-abs an-dock" id="an-dock" style="left:${L}px;top:${base}px">
    <div class="ck-abs an-role" id="an-role" style="left:0;top:${-roleH}px;width:${roleW.toFixed(0)}px;height:${roleH}px"><div class="ck-abs an-rolew" id="an-rolew"><i class="ck-plate"></i><span class="ck-type" id="an-rolet" style="font-size:${rt.size}px;line-height:${roleH}px">${e(role)}</span></div></div>
    <div class="ck-abs an-name" id="an-name" style="left:0;top:${-roleH - plateH}px;width:${plateW.toFixed(0)}px;height:${plateH}px">
      <div class="ck-abs an-lead" id="an-lead"><i class="ck-plate"></i></div>
      <div class="ck-abs an-face" id="an-face"><i class="an-skin"><i class="an-gleam" id="an-gleam"></i></i><h1 class="ck-type" style="font-size:${nt.size}px">${typeRows(nt.rows, { cls: 'an-nw', e })}</h1></div>
    </div>
    <div class="ck-abs an-top" id="an-top" style="left:0;top:${-roleH - plateH - rail - 14}px;width:${T(plateW + cap)}px"><i class="an-rail" id="an-rail"></i>${org ? `<span class="ck-type an-org" style="font-size:${ot.size}px;bottom:${rail + 10}px">${typeRows([org], { cls: 'an-ow', e })}</span>` : ''}</div>
  </div>
</div>`,
    css: `${cutCSS}
.an-stage{background:var(--dark)}
.an-bg{inset:0}
.an-none{position:absolute;inset:0;background:radial-gradient(70% 70% at 60% 34%,color-mix(in srgb,var(--accent) 16%,var(--dark)),var(--dark))}
.an-scrim{left:0;right:0;bottom:0;height:${P ? 58 : 66}%;background:${P ? 'linear-gradient(180deg,transparent,rgb(5 7 9/.5) 44%,rgb(5 7 9/.8))' : 'linear-gradient(180deg,transparent,rgb(5 7 9/.42) 50%,rgb(5 7 9/.78))'}}
.an-lid{left:0;right:0;top:0;height:${P ? 22 : 30}%;background:linear-gradient(180deg,rgb(5 7 9/.6),transparent)}
.an-loc{left:${L}px;top:${P ? (tall ? 156 : 60) : S.top - 14}px;display:flex;align-items:center;gap:.34em;color:#fff;line-height:1.08;white-space:nowrap}
#an-tick{display:block;width:.24em;height:.86em;background:var(--accent);transform-origin:50% 100%}
.an-dock{width:0;height:0;transform-origin:0 0}
.an-role{color:var(--accent-ink)}.an-rolew{inset:0}
.an-role .ck-type{position:absolute;left:46px;top:-.03em;white-space:nowrap}
.an-lead{inset:0 ${-cap}px 0 0}
.an-face{inset:0;color:var(--ink)}
.an-skin{position:absolute;inset:0;overflow:hidden;transform:skewX(-8deg);background:linear-gradient(180deg,color-mix(in srgb,var(--ink) 7%,var(--surface)),var(--surface) 46%)}
.an-gleam{position:absolute;top:0;bottom:0;left:0;width:${P ? 150 : 220}px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--ink) 13%,transparent) 45%,color-mix(in srgb,var(--ink) 13%,transparent) 55%,transparent)}
.an-face h1{position:absolute;left:${padX}px;top:${P ? 22 : 15}px;margin:0;line-height:.92;font-weight:400;white-space:nowrap}
.an-name{filter:drop-shadow(0 22px 26px rgb(0 0 0/.38))}
.an-rail{position:absolute;left:0;right:0;bottom:0;height:${rail}px;background:#fff;transform-origin:0 50%}
.an-org{position:absolute;left:4px;color:#fff;line-height:1.12;white-space:nowrap}
`,
    js: cutJS(6.2, `
const K=CUT.keyed,tuck=${tuck},k=${T(k * 100) / 100};
// The person first. The take creeps in, answers the plates with a nudge, and leans in once they are out of the way.
add('#an-bg',{s:[[0,1.02],[${T(at)},1.035,'lin'],[${T(at + .3)},1.055,'out'],[tuck,1.07,'lin'],[tuck+.7,${P ? 1.2 : 1.21},'io'],[6.2,${P ? 1.225 : 1.24},'lin']],x:[[tuck,0],[tuck+.7,${P ? 0 : -W * .045},'io']],y:[[tuck,0],[tuck+.7,${P ? H * .012 : H * .035},'io']],shutter:.5});
add('#an-scrim',{o:[[.3,0],[1,1,'soft'],[tuck,1],[tuck+.6,.8,'soft']]});
${loc ? `add('#an-lid',{o:[[.2,0],[.8,1,'soft']]});add('#an-tick',{sy:[[.3,0],[.58,1,'over']]});rise('.an-lw',.4,{gap:.05,dur:.46});` : ''}
// The rail runs past everything that follows, then draws back to the width it carries.
add('#an-rail',{sx:[[${run},0],[${T(run + .42)},1.045,'whip'],[${T(run + .95)},1,'soft']]});
rise('.an-ow',${T(run + .3)},{gap:.05,dur:.46});
// Two plates on one track. The color goes first, the face overtakes it and leaves a cap.
add('#an-lead',{wipe:[[${T(at)},0],[${T(at + .4)},1,'io']]});
add('#an-face',{wipe:[[${T(at + .1)},0],[${T(at + .62)},1,'soft']]});
rise('.an-nw',${T(at + .3)},{gap:.09,dur:.6});
add('#an-gleam',{x:[[${T(at + .9)},${P ? -260 : -420}],[${T(at + 1.9)},${T(plateW + 300)},'io']],shutter:0});
add('#an-rolew',{wipe:[[${T(at + .82)},0],[${T(at + 1.24)},1,'soft'],[tuck-.16,1],[tuck+.1,0,'in'],[tuck+.44,0],[tuck+.86,1,'soft']]});
add('#an-rolet',{x:[[${T(at + .82)},-70],[${T(at + 1.4)},0,'out'],[tuck+.2,0],[tuck+.44,-50,'hold'],[tuck+1,0,'out']]});
add('#an-role',{x:t=>t<tuck+.3?${step}:${T(roleRest.x)},y:t=>t<tuck+.3?0:${T(roleRest.y)},shutter:0});
// Unbuild: the role is swallowed, the plate drops onto the safe line and shrinks, the role returns beside it.
const fold=t=>K([[tuck,0],[tuck+.12,-.03,'soft'],[tuck+.58,1,'whip']],t);
add('#an-dock',{s:t=>1+(k-1)*fold(t),y:[[tuck+.6,0],[6.2,-4,'lin']]});
for(const id of ['#an-name','#an-top'])add(id,{y:t=>${beside ? lift : 0}*Math.max(0,fold(t))});
`),
  };
}

export const inputs = {
  "required": [
    "orgTitle",
    "speakerName",
    "roleSub",
    "locationTag"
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
  "role": "sequence",
  "base": "dots",
  "alternate": "linen",
  "frame": "rail",
  "id": 154,
  "portrait": "native",
  "anchor": "lt-pres",
  "media": true,
  "light": {
    "wide": "d",
    "tall": "d",
    "cue": 0.5,
    "span": 5.02,
    "action": "new portrait crosses the cut"
  },
  "note": "Hold on the speaker alone for the first half second. A rail runs ahead of the plates, the color plate leads and the name plate overtakes it, leaving a narrow cap. Once the name has been read, fold the plate to a small strip on the safe line and let the take lean in, so the face owns the last third of the shot.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "imageSlots": []
};
