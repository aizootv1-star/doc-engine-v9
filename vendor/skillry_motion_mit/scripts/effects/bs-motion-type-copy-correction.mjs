import {emptyCopy} from '../content.mjs';
// #338 Copy Card Correction: the weak phrase lies there on a sheet, very large. A red pen strikes it, then the sheet is crumpled into a ball with the words still on it and flung out of the frame. A fresh, heavier card is laid down on the empty place, and the pen underlines what matters now.
import { cutCSS, cutJS, setType, typeRows, widthOf, esc } from './_cut-kit.mjs';
import { isDarkSurfaceTheme } from './_lm-kit.mjs';

export const meta = {
  defaultStyle: 'pitch-neon-lime',
  slug: 'bs-motion-type-copy-correction',
  name: 'Copy Card Correction',
  category: 'type',
  duration: 6.8,
  description: 'A weak phrase is struck out, shrinks to the top, and a stronger version lands on a fresh card below.',
};

export const defaults = {
  before: 'Do more.',
  after: 'Finish one useful thing.',
};

export default function build({ data: raw = {}, esc: e = esc, theme = {}, portrait, width: W = 1920, height: H = 1080, safe }) {
  const defaults = arguments[0].authored ? emptyCopy(stockDefaults) : stockDefaults;
  const d = { ...defaults, ...(raw || {}) };
  const P = portrait ?? (H > W), tall = H / W > 1.6, slim = !P && W / H < 1.5, night = isDarkSurfaceTheme(theme);
  const S = safe || (P ? { top: 168, bottom: 380, side: 56 } : { top: 68, bottom: 168, side: 80 });
  const before = String(d.before ?? '').trim(), after = String(d.after ?? '').trim(), tag = String(d.revisionLabel ?? '').trim();
  // Closing marks are taken off on display. The mesh prints the same words, so it drops them too.
  const bare = s => s.replace(/[\s,.:;!?\u3002\uff0c\uff01\uff1f\uff1b\uff1a\u3001\u2026]+$/u, '');

  // The old sheet and the new card share one middle. The new one is larger.
  const mx = W / 2, my = (P ? (tall ? 150 : 60) + (H - S.bottom + 40) : 46 + (H - S.bottom + 58)) / 2, room = H - S.bottom - (tall ? 150 : P ? 50 : 40);
  const oldMax = { w: P ? W - 110 : slim ? 1180 : 1500, h: room * (P ? .84 : .84) }, op = P ? 74 : 100;
  const ot = setType(bare(before), { w: oldMax.w - op * 2, h: oldMax.h - op * 1.5, max: P ? 470 : 460, lines: P ? 4 : 3, lh: 1 }), ow = P ? oldMax.w : Math.min(oldMax.w, Math.max(W * .6, Math.max(...ot.rows.map(widthOf), 1) * ot.size + op * 2.4)), oh = Math.min(oldMax.h, Math.max(room * (P ? .6 : .62), ot.size * ot.rows.length + op * 1.8));
  const nw = P ? W - 64 : slim ? 1330 : 1770, np = P ? 60 : 92, tagS = tag ? (P ? 58 : 62) : 0, nh = room + (P ? 40 : 40), nt = setType(after, { w: nw - np * 2, h: nh - np * 1.15 - tagS * 1.4, max: P ? 420 : 540, lines: P ? 5 : 3, lh: .98 });
  const paper = night ? '#dedbd1' : '#e3e7ec', ink = '#1a1e23', red = 'color-mix(in srgb,var(--neg) 40%,#d3150f)';
  const oy = (oh - ot.size * ot.rows.length) / 2, rowW = ot.rows.map(r => widthOf(r) * ot.size);
  const strikes = rowW.map((w, i) => { const y = oy + ot.size * (i + .54), x0 = (ow - w) / 2 - ot.size * .13, x1 = (ow + w) / 2 + ot.size * .16; return `M${x0.toFixed(1)} ${(y + ot.size * .06).toFixed(1)} C${(x0 + (x1 - x0) * .3).toFixed(1)} ${(y - ot.size * .1).toFixed(1)} ${(x0 + (x1 - x0) * .62).toFixed(1)} ${(y + ot.size * .1).toFixed(1)} ${x1.toFixed(1)} ${(y - ot.size * .07).toFixed(1)}`; });
  const sw = Math.max(16, ot.size * .085), back = rowW.length === 1 ? `M${((ow + rowW[0]) / 2 + ot.size * .06).toFixed(1)} ${(oy + ot.size * .7).toFixed(1)} C${(ow * .58).toFixed(1)} ${(oy + ot.size * .56).toFixed(1)} ${(ow * .4).toFixed(1)} ${(oy + ot.size * .78).toFixed(1)} ${((ow - rowW[0]) / 2 - ot.size * .02).toFixed(1)} ${(oy + ot.size * .68).toFixed(1)}` : '';
  const pens = [...strikes, ...(back ? [back] : [])], T = { pen: .84, ball: 1.76, tight: 2.38, fling: 2.5, gone: 2.84, card: 2.5, down: 2.94, mark: 4.08 }, pw = pens.length > 1 ? .26 : .34;
  // The underline runs beneath the last row of the new line, or beneath its last words.
  const lastRow = nt.rows[nt.rows.length - 1] || '', lw = widthOf(lastRow) * nt.size, ny = (nh - tagS * 1.4 - nt.size * .98 * nt.rows.length) / 2 + tagS * 1.4 - nt.size * .02, uy = Math.min(nh - 26, ny + nt.size * .98 * nt.rows.length + nt.size * .02);
  const under = `M${np - 4} ${(uy + 4).toFixed(1)} C${(np + lw * .3).toFixed(1)} ${(uy - nt.size * .06).toFixed(1)} ${(np + lw * .66).toFixed(1)} ${(uy + nt.size * .05).toFixed(1)} ${(np + lw + nt.size * .06).toFixed(1)} ${(uy - nt.size * .045).toFixed(1)}`;
  const j = v => JSON.stringify(v, (_, x) => (typeof x === 'number' ? +x.toFixed(2) : x)), R = P ? 300 : 262;
  return {
    duration: 6.8,
    noAutocentre: true,
    wrapContent: true,
    html: `
<div class="ck cc-root">
  <i class="ck-abs cc-cast" id="cc-cast"></i>
  <div class="ck-abs cc-strip" id="correction-before" style="left:${(mx - ow / 2).toFixed(1)}px;top:${(my - oh / 2).toFixed(1)}px;width:${ow.toFixed(1)}px;height:${oh.toFixed(1)}px">
    <h2 class="ck-abs ck-type cc-btxt" style="top:${oy.toFixed(1)}px;font-size:${ot.size}px">${ot.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</h2>
    <svg class="ck-abs cc-pen" width="${ow.toFixed(0)}" height="${oh.toFixed(0)}" viewBox="0 0 ${ow.toFixed(1)} ${oh.toFixed(1)}" aria-hidden="true">${pens.map((p, i) => `<path id="correction-strike${i || ''}" d="${p}" pathLength="1" stroke-width="${(i && back ? sw * .8 : sw).toFixed(1)}"/>`).join('')}</svg>
  </div>
  <canvas class="ck-abs" id="cc-ball" width="${W * 2}" height="${H * 2}" style="left:0;top:0;width:${W}px;height:${H}px"></canvas>
  <i class="ck-abs cc-fall" id="cc-fall" style="left:${(mx - nw / 2).toFixed(1)}px;top:${(my - nh / 2).toFixed(1)}px;width:${nw}px;height:${nh.toFixed(1)}px"></i>
  <div class="ck-abs cc-card" id="correction-after" style="left:${(mx - nw / 2).toFixed(1)}px;top:${(my - nh / 2).toFixed(1)}px;width:${nw}px;height:${nh.toFixed(1)}px">
    ${tag ? `<span class="ck-abs ck-type cc-tag" style="left:${np}px;top:${Math.max(26, ny - tagS * 1.35).toFixed(0)}px;font-size:${setType(tag, { w: nw - np * 2, max: tagS, lines: 1 }).size}px">${e(tag)}</span>` : ''}
    <h1 class="ck-abs ck-type cc-atxt" style="left:${np}px;top:${ny.toFixed(1)}px;font-size:${nt.size}px">${nt.rows.map(r => `<span class="ck-row">${e(r)}</span>`).join('')}</h1>
    <svg class="ck-abs cc-pen is-new" id="correction-check" width="${nw}" height="${nh.toFixed(0)}" viewBox="0 0 ${nw} ${nh.toFixed(1)}" aria-hidden="true"><path d="${under}" pathLength="1" stroke-width="${Math.max(12, nt.size * .055).toFixed(1)}"/></svg>
  </div>
</div>`,
    css: `${cutCSS}
.cc-strip{background:linear-gradient(103deg,color-mix(in srgb,${paper} 90%,#000),${paper} 14%,${paper} 78%,color-mix(in srgb,${paper} 93%,#000));color:${ink};box-shadow:inset 0 2px 0 rgb(255 255 255/.8),0 1px 0 rgb(0 0 0/.24)}
.cc-btxt{left:0;right:0;margin:0;text-align:center;line-height:1}.cc-atxt{margin:0;line-height:.98;white-space:nowrap}
.cc-pen{left:0;top:0;overflow:visible}.cc-pen path{fill:none;stroke:${red};stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1.02 1.5;stroke-dashoffset:1.03}.cc-pen.is-new path{stroke:var(--accent-ink)}
.cc-cast{left:${(mx - ow / 2).toFixed(1)}px;top:${(my - oh / 2).toFixed(1)}px;width:${ow.toFixed(1)}px;height:${oh.toFixed(1)}px;background:rgb(0 0 0/${night ? .8 : .42})}
.cc-fall{background:rgb(0 0 0/${night ? .85 : .5})}
.cc-card{color:var(--accent-ink);background:linear-gradient(168deg,color-mix(in srgb,var(--accent) 93%,#fff),var(--accent) 30%,color-mix(in srgb,var(--accent) 95%,#000));box-shadow:inset 0 5px 0 rgb(255 255 255/.46),inset 4px 0 0 rgb(255 255 255/.18),inset 0 -8px 0 rgb(0 0 0/.18)}
.cc-tag{line-height:1.04;white-space:nowrap}
`,
    js: cutJS(6.8, `
const K=CUT.keyed,W=${W},H=${H},ow=${ow.toFixed(1)},oh=${oh.toFixed(1)},mx=${mx},my=${my.toFixed(1)},R=${R},tilt=-2.4*Math.PI/180;
const sheetPose={x:[[0,${P ? 90 : 150}],[.5,0,'out'],[${T.ball},-6,'lin']],y:[[0,${P ? 120 : 70}],[.5,0,'out'],[${T.ball},-4,'lin']],s:[[0,1.12],[.5,1,'out'],[${T.ball},1.02,'lin']]};
add('#correction-before',{x:sheetPose.x,y:sheetPose.y,s:sheetPose.s,r:sum(-2.4,t=>K([[0,-5],[.5,0,'out']],t),${pens.map((_, i) => `hit(${(T.pen + i * (pw + .04)).toFixed(2)},${i % 2 ? -.3 : .3},7,10)`).join(',')}),o:[[${T.ball},1],[${T.ball + .01},0,'hold']]});
${pens.map((_, i) => `add('#correction-strike${i || ''}',{draw:[[${(T.pen + i * (pw + .04)).toFixed(2)},0],[${(T.pen + pw + i * (pw + .04)).toFixed(2)},1,'io']]});`).join('\n')}
// The sheet as a mesh. Corners are gathered first, folds rise on the way, and the last pose is a ball with the print still on it.
const cv=document.getElementById('cc-ball'),g=cv.getContext('2d'),rnd=i=>{const v=Math.sin(i*127.1+31.7)*43758.5453;return v-Math.floor(v)},NX=${P ? 13 : 19},NY=${P ? 14 : 9},pts=[];
for(let y=0;y<=NY;y++)for(let x=0;x<=NX;x++){const i=y*(NX+1)+x,edge=x===0||y===0||x===NX||y===NY,u=(x+(edge?0:(rnd(i)-.5)*.62))/NX,v=(y+(edge?0:(rnd(i+500)-.5)*.62))/NY,a=(u-.5)*2,b=(v-.5)*2,lon=a*3.5+(rnd(i+90)-.5)*.9,lat=b*1.5+(rnd(i+190)-.5)*.6,rr=R*(.66+.4*rnd(i+290));
 pts.push({u,v,far:Math.min(1,Math.hypot(a,b)/1.35),q:[rr*Math.sin(lon)*Math.cos(lat),rr*Math.sin(lat),rr*Math.cos(lon)*Math.cos(lat)],n:[rnd(i+700)-.5,rnd(i+800)-.5,rnd(i+900)-.5]});}
const tris=[];for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){const a=y*(NX+1)+x,b=a+1,c=a+NX+1,d=c+1;if((x+y)%2)tris.push([a,b,c],[b,d,c]);else tris.push([a,b,d],[a,d,c]);}
let print=null;const Q=1.5;
const sheet=()=>{if(print)return print;const c=document.createElement('canvas');c.width=ow*Q;c.height=oh*Q;const q=c.getContext('2d');q.scale(Q,Q);q.fillStyle='${paper}';q.fillRect(0,0,ow,oh);q.fillStyle='${ink}';q.font='400 ${ot.size}px "Smiley Sans"';q.textAlign='center';q.letterSpacing='${(-.002 * ot.size).toFixed(2)}px';const m=q.measureText('H'),up=(${ot.size}-(m.fontBoundingBoxAscent+m.fontBoundingBoxDescent))/2+m.fontBoundingBoxAscent;${j(ot.rows)}.forEach((s,i)=>q.fillText(s,ow/2,${oy.toFixed(1)}+${ot.size}*i+up));
 document.querySelectorAll('#correction-before path').forEach(p=>{q.strokeStyle=getComputedStyle(p).stroke;q.lineWidth=+p.getAttribute('stroke-width');q.lineCap='round';q.stroke(new Path2D(p.getAttribute('d')));});
 if(document.fonts.check('40px "Smiley Sans"'))print=c;return c;};
const ease=CUT.E.io,ballAt=t=>{const f=Math.max(0,(t-${T.fling})/${(T.gone - T.fling).toFixed(2)});const w=K([[${T.tight},0],[${T.fling},1,'soft']],t);return {x:mx-60*w+(W*.5+R*3.2+60)*Math.pow(f,1.25),y:my+34*w-f*${P ? 900 : 640}+f*f*${P ? 340 : 240},s:1+1.1*f*f,a:-.5*w+f*7.5,b:f*5};};
add('#cc-ball',{o:[[${T.ball},0],[${T.ball + .01},1,'hold'],[${T.gone},1],[${T.gone + .01},0,'hold']],mb:t=>{if(t<${T.fling}||t>${T.gone})return [0,0];const a=ballAt(t-.01),b=ballAt(t+.01);return [Math.abs(b.x-a.x)/3.46,Math.abs(b.y-a.y)/3.46];},each(el,t){
 g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);if(t<${T.ball}||t>${T.gone})return;
 const c=ballAt(t),img=sheet(),ca=Math.cos(c.a),sa=Math.sin(c.a),cb=Math.cos(c.b),sb=Math.sin(c.b),px=K(sheetPose.x,t),py=K(sheetPose.y,t),ps=K(sheetPose.s,t),ct=Math.cos(tilt),st=Math.sin(tilt),k=(t-${T.ball})/${(T.tight - T.ball).toFixed(2)};
 const P=pts.map(p=>{const l=Math.max(0,Math.min(1,k*1.5-(1-p.far)*.5)),e=ease(l),fold=Math.sin(Math.min(1,k*1.25)*Math.PI)*${P ? 150 : 170},X=(p.u-.5)*ow*ps,Y=(p.v-.5)*oh*ps;
  let x=X*ct-Y*st+px,y=X*st+Y*ct+py,z=0;const qx=p.q[0]*cb+p.q[2]*sb,qz=p.q[2]*cb-p.q[0]*sb,rx=qx*ca-p.q[1]*sa,ry=qx*sa+p.q[1]*ca;
  x=x*(1-e)+rx*e*c.s+p.n[0]*fold*.8*(1-e*.4);y=y*(1-e)+ry*e*c.s+p.n[1]*fold*.7*(1-e*.4);z=qz*e*c.s+p.n[2]*fold*2.2;const f=2200/(2200-z);return [c.x*e+mx*(1-e)+x*f,c.y*e+my*(1-e)+y*f,z];});
 g.scale(2,2);const list=tris.map(T3=>{const [a,b,d]=T3.map(i=>P[i]),ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2],n=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],m=Math.hypot(...n)||1;return {T3,a,b,d,z:a[2]+b[2]+d[2],n:n.map(v=>v/m)};}).sort((a,b)=>a.z-b.z);
 for(const q of list){const {a,b,d}=q,front=q.n[2]>0,s=front?1:-1,lit=(q.n[0]*-.42+q.n[1]*-.62+q.n[2]*.66)*s,mxx=(a[0]+b[0]+d[0])/3,myy=(a[1]+b[1]+d[1])/3,grow=p=>{const dx=p[0]-mxx,dy=p[1]-myy,m=Math.hypot(dx,dy)||1;return [p[0]+dx/m*.9,p[1]+dy/m*.9];},A=grow(a),B=grow(b),D=grow(d);
  g.beginPath();g.moveTo(A[0],A[1]);g.lineTo(B[0],B[1]);g.lineTo(D[0],D[1]);g.closePath();
  if(front){const [i0,i1,i2]=q.T3.map(i=>pts[i]),sx0=i0.u*ow,sy0=i0.v*oh,x1=i1.u*ow-sx0,y1=i1.v*oh-sy0,x2=i2.u*ow-sx0,y2=i2.v*oh-sy0,det=x1*y2-x2*y1,m11=((b[0]-a[0])*y2-(d[0]-a[0])*y1)/det,m12=((b[1]-a[1])*y2-(d[1]-a[1])*y1)/det,m21=((d[0]-a[0])*x1-(b[0]-a[0])*x2)/det,m22=((d[1]-a[1])*x1-(b[1]-a[1])*x2)/det;
   g.save();g.clip();g.transform(m11,m12,m21,m22,a[0]-m11*sx0-m21*sy0,a[1]-m12*sx0-m22*sy0);g.drawImage(img,0,0,ow,oh);g.restore();}
  else{g.fillStyle='${paper}';g.fill();}
  const flat=.66,sh=lit-flat,w=Math.min(1,k*3);g.fillStyle=sh<0?'rgba(8,10,14,'+Math.min(.56,Math.pow(-sh,1.15)*.52*w).toFixed(3)+')':'rgba(255,255,255,'+Math.min(.55,sh*1.3*w).toFixed(3)+')';g.fill();}
}});
add('#cc-cast',{sx:t=>K([[${T.ball},1],[${T.tight},${(R * 2.1 / ow).toFixed(3)},'io']],t),sy:t=>K([[${T.ball},1],[${T.tight},${(R * 1.4 / oh).toFixed(3)},'io']],t),x:[[0,${P ? 100 : 160}],[.5,8,'out'],[${T.fling},0],[${T.gone},${Math.round(W * .55)},'in']],y:[[0,${P ? 150 : 100}],[.5,26,'out'],[${T.ball},26],[${T.tight},${Math.round(R * .75)},'io']],r:[[${T.ball},-2.4],[${T.tight},0,'io']],blur:[[0,40],[.5,18,'out'],[${T.ball},18],[${T.tight},${P ? 110 : 90},'io']],each(el,t){el.style.borderRadius=(50*K([[${T.ball},0],[${(T.ball + .3).toFixed(2)},1,'soft']],t)).toFixed(1)+'%';},o:[[${T.fling},.8],[${T.gone - .1},0,'lin']],shutter:0});
// The fresh card is laid on the empty place. It comes down flat, gives a little and lies still.
add('#correction-after',{y:[[${T.card},${-Math.round(H * .62 + nh / 2)}],[${T.down},0,'drop']],s:[[${T.card},1.34],[${T.down},1,'drop'],[6.8,1.012,'lin']],r:sum(-1.3,t=>K([[${T.card},9],[${T.down},0,'in']],t),hit(${T.down},.7,3.4,7)),ds:hit(${T.down},-.022,6,9),o:[[${T.card},0],[${T.card + .01},1,'hold']],shutter:.8});
add('#cc-fall',{y:[[${T.card},${-Math.round(H * .2)}],[${T.down},22,'drop']],x:14,s:[[${T.card},1.2],[${T.down},1,'drop']],r:-1.3,blur:[[${T.card},90],[${T.down},16,'drop']],o:[[${T.card},0],[${T.down - .1},.3,'in'],[${T.down},.85,'lin']],shutter:0});
add('#correction-check',{draw:[[${T.mark},0],[${T.mark + .46},1,'io']]});
add('.cc-root',{dy:hit(${T.down},12,6.4,9),shutter:0});
`),
  };
}

export const inputs = {
  "required": [
    "before",
    "after"
  ],
  "copyFields": [],
  "extra": [
    "revisionLabel"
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
  "role": "archive",
  "base": "paper",
  "alternate": "print",
  "frame": "canvas",
  "id": 338,
  "portrait": "native",
  "anchor": "cc-root",
  "media": false,
  "light": {
    "wide": "e",
    "tall": "e",
    "cue": 0.58,
    "span": 5.51,
    "action": "correction covers the old phrase"
  },
  "note": "The weak phrase lies on a sheet, very large. A red pen strikes it, the sheet is crumpled into a ball with the words still on it and flung out of the frame. A fresh, heavier card is laid on the empty place and the pen underlines the last row. Set revisionLabel to the actual editorial note, or leave it out.",
  "css": "",
  "tallCSS": "",
  "set": "plain",
  "optional": {
    "revisionLabel": null
  },
  "imageSlots": [],
  "clipOpen": {}
};
