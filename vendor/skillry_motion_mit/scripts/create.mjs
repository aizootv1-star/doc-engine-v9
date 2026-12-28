#!/usr/bin/env node
// Build (and optionally render) any Skillry Motion template from your own content.
//
// All 505 shots share one builder, 16 styles and 4 aspect ratios:
//   node scripts/create.mjs --skill <slug> --out /abs/clip-dir \
//     [--data content.json] [--images images.json] [--media presenter.mp4] [--matte person.webm|off] \
//     [--style pitch-neon-lime] [--aspect 16:9] [--resolution 4k] [--duration 6.4] [--no-finish] [--render]
//
// Templates that put a title or graphics behind the speaker cut the person out of --media by themselves
// (scripts/matte.mjs: Apple Vision on macOS, an open-source matting model elsewhere).
//
// Inspection:
//   node scripts/create.mjs --schema <slug>     print template fields
//   node scripts/create.mjs --list [--fit A]    list all templates this pack can render
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const EFFECTS = path.join(HERE, 'effects');
const ASSETS = path.join(HERE, 'assets');
const SAMPLES = path.join(ROOT, 'references', 'launch-media');

const CATALOG_PATH = path.join(ROOT, 'references', 'catalog-504.json');
const CATALOG = fss.existsSync(CATALOG_PATH)
  ? JSON.parse(await fs.readFile(CATALOG_PATH, 'utf8'))
  : { items: [] };
const BY_SLUG = new Map((CATALOG.items || []).map((i) => [i.slug, i]));

const USAGE = `Usage:
  node scripts/create.mjs --skill <slug> --out <dir> [options]   scaffold/build a clip (--render also renders MP4)
  node scripts/create.mjs --schema <slug>                        print template fields
  node scripts/create.mjs --list [--fit A|B|C]                   list all renderable templates in this pack

Options:
  --skill <slug>         template slug (optional in single-template child skills)
  --out <dir>            destination folder for the editable HyperFrames project
  --data <file.json>     your text and numbers, using the field names in --schema
  --clips <file.json>    optional video slot in-points, offsets and rates for parameterized scenes
  --images <file.json>   {"slot": "path"} image or footage overrides (mp4, webm, mov)
  --media <file.mp4>     presenter footage for templates with a speaker window or overlay
  --poster <file.jpg>    optional still frame of presenter footage
  --matte <file.webm>    your own cut-out of the presenter (video with alpha); templates that put a title
                         behind the speaker make one from --media automatically. --matte off skips it
  --matte-engine <name>  auto (default), vision (Apple Vision, macOS) or onnx (MODNet, any system)
  --focus <x,y>          speaker face focus point, 0 to 1 (default 0.5,0.32)
  --background <name>    auto, plain, glass, grid, dots, paper, stage, draft, rules, print, contour, linen, metal
  --authored             require the creator fields and assets in place of demo content
  --style <id>           one of the 16 visual styles (default pitch-neon-lime, light uses frosted-white)
  --aspect <ratio>       16:9, 9:16, 4:3 or 3:4 (default 16:9)
  --resolution <size>    720p, 1080p, 2k or 4k (default 4k)
  --duration <seconds>   fit clip to spoken line: up to 1.6x faster, or hold end frame
  --no-finish            turn off finish layer (optical push and grain)
  --render               render output.mp4 with HyperFrames (runs npx)`;

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2), v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) out[k] = true;
    else { out[k] = v; i++; }
  }
  return out;
}

// The launch scenes and the presenter headings travel in one archive with their sample pictures. It opens once, in place.
function unpackLaunch() {
  const archive = path.join(ROOT, 'references', 'launch-shots-162.tar.gz');
  if (!fss.existsSync(archive)) return;
  const stamp = path.join(ROOT, 'references', '.launch-shots-162'), id = createHash('sha256').update(fss.readFileSync(archive)).digest('hex');
  if (fss.existsSync(stamp) && fss.readFileSync(stamp, 'utf8').trim() === id) return;
  // Files are moved into place one by one, so two builds started at the same moment never read half a file.
  const temp = path.join(ROOT, 'references', '.launch-' + process.pid), failed = why => new Error('Could not unpack references/launch-shots-162.tar.gz. This folder needs write access and the tar command. ' + why);
  try {
    fss.mkdirSync(temp, { recursive: true });
    const r = spawnSync('tar', ['-xzf', archive, '-C', temp], { stdio: 'pipe' });
    if (r.status !== 0) throw failed(String(r.stderr || r.error?.message || ''));
    for (const dir of ['scripts/effects', 'references/launch-media']) {
      fss.mkdirSync(path.join(ROOT, dir), { recursive: true });
      for (const f of fss.readdirSync(path.join(temp, dir))) fss.renameSync(path.join(temp, dir, f), path.join(ROOT, dir, f));
    }
    fss.writeFileSync(stamp, id + '\n');
  } catch (e) { throw e.message.startsWith('Could not') ? e : failed(e.message); }
  finally { fss.rmSync(temp, { recursive: true, force: true }); }
}
let launchReady = false;
function readyLaunch() { if (!launchReady) { unpackLaunch(); launchReady = true; } }

export function effectPath(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  const p = path.join(EFFECTS, `${slug}.mjs`);
  // A shot of the archive is opened before it is looked for, so an updated package never runs an older copy.
  if (BY_SLUG.get(slug)?.index >= 343 && BY_SLUG.get(slug).index <= 504) readyLaunch();
  return fss.existsSync(p) ? p : null;
}

function listAvailableSlugs() {
  readyLaunch();
  if (!fss.existsSync(EFFECTS)) return [];
  return fss.readdirSync(EFFECTS).filter(f => !f.startsWith('_') && f.endsWith('.mjs')).map(f => f.replace(/\.mjs$/, '')).sort();
}

function resolveDefaultSlug(explicitSlug) {
  if (explicitSlug) return explicitSlug;
  const available = listAvailableSlugs();
  if (available.length === 1) return available[0];
  return null;
}

async function readJson(file) {
  const abs = path.resolve(file);
  return { value: JSON.parse(await fs.readFile(abs, 'utf8')), dir: path.dirname(abs) };
}

// One worker on purpose. With two or more, the renderer splits the film and the first frame of a later part can be
// captured before everything in it is painted, so an element is missing for one frame. Keep in step with builder.mjs.
const RENDER_FLAGS = ['--fps', '30', '--quality', 'high', '--no-browser-gpu', '--workers', '1'];

async function defaultImages(slug) {
  const out = {}, samples = path.join(SAMPLES, 'samples.json');
  if (fss.existsSync(samples)) for (const [slot, file] of Object.entries(JSON.parse(await fs.readFile(samples, 'utf8'))[slug] || {})) out[slot] = path.join(SAMPLES, file);
  const manifest = path.join(ROOT, 'references', 'default-images', 'manifest.json');
  if (!fss.existsSync(manifest)) return out;
  const { resolveImageAssets } = await import(pathToFileURL(path.join(HERE, 'image-assets.mjs')).href);
  try { return { ...out, ...(await resolveImageAssets({ manifestPath: manifest, slug }))?.images }; } catch { return out; }
}

// One preview can request the same media for multiple looks and crops. Cache
// only successful checks in this process, never the user's decoded frames.
const verifiedPairByDecoder=new WeakMap();
function pairKey(plate,cutout,length){
  const describe=f=>{
    const v=fss.statSync(f,{bigint:true});
    if(!v.isFile())throw Error('Use local files for the speaker plate and cutout.');
    return [fss.realpathSync(f),v.dev,v.ino,v.size,v.mtimeNs,v.ctimeNs].map(String);
  };
  return JSON.stringify([length,describe(plate),describe(cutout)]);
}
// A visible speaker behind a foreground matte must be the same take.
// Sample the opaque interior rather than averaging transparent background pixels.
export function matchTake(plate,cutout,length,spawnSync) {
  const requested=length;
  const identity=pairKey(plate,cutout,requested);
  const previous=verifiedPairByDecoder.get(spawnSync);
  if(previous?.identity===identity)return previous.values.map(v=>({...v}));
  const describe=file=>{
    const q=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,duration:format=duration','-of','json',file],{encoding:'utf8'});
    if(q.status!==0)throw Error('Cannot inspect the presenter pair. Check the media and ffprobe.');
    const a=JSON.parse(q.stdout),v=a.streams[0];
    if(!v||!v.width||!v.height||!(Number(v.duration||a.format.duration)>=Math.max(.04,length-.04)))throw Error('Both presenter layers must cover '+length+' seconds from the same in-point.');
    return {...v,seconds:Number(v.duration||a.format.duration)};
  };
  const base=describe(plate),matte=describe(cutout);
  if(!length)length=Math.min(8,base.seconds,matte.seconds);
  if(Math.abs((base.width/base.height)/(matte.width/matte.height)-1)>.008)throw Error('The presenter plate and cutout use different crops. Export them with matching aspect ratios.');
  const w=112,h=64;
  const sample=(file,time,withAlpha)=>{
    const decoder=withAlpha&&matte.codec_name==='vp9'?['-c:v','libvpx-vp9']:[];
    const q=spawnSync('ffmpeg',['-nostdin','-v','error','-threads','1','-filter_threads','1','-ss',time.toFixed(3),...decoder,'-i',file,'-an','-frames:v','1','-vf','scale='+w+':'+h+':flags=area,format=ya8','-f','rawvideo','-c:v','rawvideo','-threads','1','-'],{timeout:25000});
    if(q.status!==0||q.stdout?.length!==w*h*2)throw Error('Could not decode the presenter pair. Use FFmpeg with VP9 alpha support for the cutout.');
    return q.stdout;
  };
  const metrics=[];
  for(const t of [.13,.48,.84]){
    const scene=sample(plate,t*length,false),key=sample(cutout,t*length,true);
    let n=0,m=0,x=0,y=0,xx=0,yy=0,xy=0,err=0;
    for(let i=0;i<key.length;i+=2){
      if(key[i+1]<30)m++;
      if(key[i+1]<237)continue;
      const a=scene[i],b=key[i];x+=a;y+=b;xx+=a*a;yy+=b*b;xy+=a*b;n++;err+=Math.abs(a-b);
    }
    if(m<8||n<8)continue;
    const r=(n*xy-x*y)/Math.max(1,Math.sqrt((n*xx-x*x)*(n*yy-y*y)));
    metrics.push({at:t*length,n,m,mae:err/n,r});
  }
  if(!metrics.length)throw Error('Supply a cutout with a visible subject and transparent background, exported from the same in-point as the plate.');
  if(metrics.filter(v=>v.mae>18&&v.r<.72).length>metrics.length/2)throw Error('The foreground does not match the visible speaker. Check the take, in-point, crop and matte before rendering.');
  if(pairKey(plate,cutout,requested)!==identity)throw Error('Speaker media changed during inspection. Confirm the pair and run the preview again.');
  verifiedPairByDecoder.set(spawnSync,{identity,values:metrics.map(v=>({...v}))});
  return metrics;
}

// Returns { matte, mattePoster } for templates whose meta says needsMatte: your --matte file, or a cut-out made
// from --media by scripts/matte.mjs. Without one the template falls back to its layout without the cut-out.
async function presenterMatte(effect, media, images, opts) {
  if (!effect.meta?.needsMatte) return {};
  const flag = opts.matte;
  if (flag === 'off' || flag === 'none' || flag === false || opts['no-matte']) return {};
  const own = typeof flag === 'string' && flag !== 'auto';
  if (!own && (!media || images['presenter-matte'])) return {};
  const { ensureMatte, normalizeMatte } = await import(pathToFileURL(path.join(HERE, 'matte.mjs')).href);
  if (own) {
    const r = await normalizeMatte(flag);
    return { matte: r.video, mattePoster: r.poster };
  }
  const seconds = Math.max(Number(effect.meta?.duration) || 8, Number(opts.duration) || 0) + 0.5;
  try {
    const r = await ensureMatte(media, { seconds, engine: opts['matte-engine'] || 'auto' });
    return { matte: r.video, mattePoster: r.poster };
  } catch (e) {
    process.stderr.write(`warning: could not cut the presenter out of ${path.basename(media)} (${e.message}).\n` +
      '  The clip is built without the cut-out, so the title sits in front of the speaker. Install ffmpeg, then rerun;\n' +
      '  or pass --matte <person.webm> made with any background remover.\n');
    return {};
  }
}

export async function buildClip(opts) {
  const slug = resolveDefaultSlug(opts.skill);
  if (!slug) throw new Error('Missing --skill <slug>. Run node scripts/create.mjs --list.');

  if(!/^bs-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw new Error('Invalid Motion skill id.');
  const file = effectPath(slug);
  if (!file) throw new Error(`Unknown template ${slug}. Run node scripts/create.mjs --list.`);

  const { createComposition } = await import(pathToFileURL(path.join(HERE, 'builder.mjs')).href);
  const { resolveStyleId, DEFAULT_STYLE } = await import(pathToFileURL(path.join(HERE, 'themes-16.mjs')).href);
  if (opts.style) resolveStyleId(opts.style);

  const rec = BY_SLUG.get(slug);
  const effect = await import(pathToFileURL(file).href);
  let data = {};
  if (opts.data) data = typeof opts.data === 'object' ? opts.data : (await readJson(opts.data)).value;
  const useTemplate = effect.contract && data?.treatment !== 'classic';
  let images = (useTemplate||opts.authored) ? {} : await defaultImages(slug);
  if (opts.images) {
    const { value, dir } = typeof opts.images === 'object' ? { value: opts.images, dir: process.cwd() } : await readJson(opts.images);
    // A slot may be written with a file extension, as in "headphones.webp".
    const slots = new Set(effect.inputs?.imageSlots || []), slot = k => { const bare = k.replace(/^assets\//, '').replace(/\.(mp4|mov|webm|m4v|png|jpe?g|gif|svg|webp|avif)$/i, ''); return !slots.has(k) && slots.has(bare) ? bare : k; };
    for (const [k, v] of Object.entries(value)) images[slot(k)] = path.resolve(dir, v);
  }
  const {checkContent,knownKeys}=await import('./content.mjs');
  if(opts.authored)checkContent(effect,data,images,opts);
  // Footage and the cutout in front of it have to be one take.
  if(opts.authored&&effect.inputs?.source==='matched-cutout'&&images.rooftop&&images['presenter-cutout'])matchTake(images.rooftop,images['presenter-cutout'],7.4,spawnSync);
  const known=knownKeys(effect);
  const unknown=Object.keys(data).filter(k=>!known.has(k));
  if(unknown.length)process.stderr.write('warning: '+slug+' has unrecognized fields: '+unknown.join(', ')+'\n');
  const missing=(effect.inputs?.required||[]).filter(key=>!Object.hasOwn(data,key.split('.')[0]));
  if(!opts.authored&&!useTemplate&&Object.keys(data).length&&missing.length)process.stderr.write('warning: '+slug+' retains example fields: '+missing.join(', ')+'\n');
  // Cut-out of the presenter for templates that layer type or graphics behind the speaker.
  const media = opts.media ? path.resolve(opts.media) : undefined;
  const { matte, mattePoster } = await presenterMatte(effect, media, images, opts);
  if (matte) images['presenter-matte'] = matte;
  if(opts.authored&&effect.meta?.needsMatte&&media&&images['presenter-matte']&&/\.(webm|mov|mp4)$/i.test(images['presenter-matte'])){
    matchTake(media,images['presenter-matte'],0,spawnSync);
  }

  const built = await createComposition({
    effect,
    out: opts.out,
    assets: ASSETS,
    style: opts.style || DEFAULT_STYLE,
    background: opts.background,
    clips: opts.clips == null ? {} : typeof opts.clips === 'object' ? opts.clips : (await readJson(opts.clips)).value,
    linkAssets:!!opts.linkAssets,
    aspect: opts.aspect || '16:9',
    resolution: opts.resolution || '4k',
    data,
    images,
    media,
    poster: opts.poster ? path.resolve(opts.poster) : undefined,
    matte,
    mattePoster,
    focus: opts.focus,
    authored: !!opts.authored,
    targetDuration: opts.duration ? Number(opts.duration) : null,
    finish: !(opts.finish === false || opts['no-finish']),
  });
  if (built.duration * built.playbackRate < 0.7 * built.nativeDuration) {
    process.stderr.write(`warning: beat is ${built.duration}s but ${slug} needs ${built.nativeDuration}s even at 1.6x.\n`);
  }
  const outMp4 = path.join(built.out, 'output.mp4');
  const renderCmd = ['--yes', 'hyperframes@0.8.30', 'render', built.out, ...RENDER_FLAGS, '--output', outMp4];
  if (opts.render) {
    const r = spawnSync('npx', renderCmd, { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`render failed for ${slug}`);
  }
  return { ...built, mp4: opts.render ? outMp4 : null, render: `npx ${renderCmd.join(' ')}` };
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.list) {
    const slugs = listAvailableSlugs();
    const rows = slugs.map((slug) => {
      const rec = BY_SLUG.get(slug);
      return { slug, rec };
    }).filter(({ rec }) => !a.fit || rec?.broll_fit === a.fit);
    for (const { slug, rec } of rows) {
      console.log(`${rec?.broll_fit || '-'}  ${slug}  ${rec?.name || ''}`);
    }
    console.error(`${rows.length} templates`);
    return;
  }
  if (a.schema) {
    const slug = resolveDefaultSlug(a.schema === true ? undefined : a.schema);
    if (!slug) throw new Error('Provide --schema <slug>');
    const file = effectPath(slug);
    const rec = BY_SLUG.get(slug) || {};
    const { STYLES_16,DEFAULT_STYLE,LIGHT_STYLE }=await import('./themes-16.mjs');
    const { surfaces }=await import('./art-direction.mjs');
    const material={styles:STYLES_16.map(s=>s.id),defaultStyle:DEFAULT_STYLE,lightStyle:LIGHT_STYLE,backgrounds:surfaces};
    if (file) {
      const effect = await import(pathToFileURL(file).href);
      const sh = rec.shape || {};
      console.log(JSON.stringify({
        slug,
        mode: 'parametric', ...material, design:effect.design, aspects:['16:9','9:16','4:3','3:4'],
        name: rec.name || effect.meta.name || slug,
        description: rec.desc || '',
        category: rec.cat,
        nativeDuration: effect.meta?.duration,
        presenterWindow: ['presenter','if-presenter','portrait-or-take'].includes(effect.inputs.source),
        presenterCutout: !!effect.meta?.needsMatte,
        holds: { listItems: sh.items || 0, numbers: sh.nums || 0 },
        imageSlots: effect.inputs?.imageSlots || sh.imageSlots || [],
        content:effect.inputs,
        ...(effect.contract ? { template: effect.contract } : {}),
        exampleData: effect.defaults || {},
      }, null, 2));
      return;
    }
    throw new Error(`${slug} was not found in this pack.`);
  }
  const slug = resolveDefaultSlug(a.skill);
  if (!slug || !a.out) {
    console.log(USAGE);
    return;
  }
  const res = await buildClip({ ...a, skill: slug });
  console.log(JSON.stringify(res, null, 2));
}

if (process.argv[1] && fss.existsSync(process.argv[1]) && fss.realpathSync(process.argv[1]) === fss.realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
