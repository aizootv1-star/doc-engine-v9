#!/usr/bin/env node
// Produce a self-contained, seekable proof from the same projects as the MP4 exporter.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {parseArgs,buildClip} from './create.mjs';
import {STYLES_16,aspects,resolveStyleId} from './themes-16.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const catalog = JSON.parse(fs.readFileSync(path.join(root,'references/catalog-504.json'),'utf8')).items;
const enc=x=>JSON.stringify(x).replace(/</g,'\\u003c');
const hash=x=>createHash('sha256').update(x).digest('hex');
function mime(file){
  const ext=path.extname(file).slice(1).toLowerCase();
  return ({js:'text/javascript',png:'image/png',svg:'image/svg+xml',jpg:'image/jpeg',jpeg:'image/jpeg',
    woff2:'font/woff2',ttf:'font/ttf',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',mov:'video/quicktime',
    webm:'video/webm',avif:'image/avif',m4v:'video/mp4'})[ext] || 'application/octet-stream';
}

export async function generateDemoHtml(opts = {}) {
 const {effect,defaultStyle,defaultAspect,presentersDir,needsPresenter,needsMatte}=opts;
 const slug=opts.skill||effect?.meta?.slug||(catalog.length===1?catalog[0].slug:null);
 const entry=catalog.find(e=>e.slug===slug);
 if(!entry)throw Error('Supply --skill with a template from --list.');
 const outFile=opts.outFile||opts.out;
 if(!outFile||!outFile.toLowerCase().endsWith('.html'))throw Error('Supply --out with an HTML file name.');
 const first=resolveStyleId(opts.style||defaultStyle);
 const ratio=opts.aspect||defaultAspect||'16:9';
 if(!entry.aspects.includes(ratio))throw Error('Unsupported aspect. Choose '+entry.aspects.join(' or ')+'.');
 const choices=opts['only-style']?STYLES_16.filter(s=>s.id===first):STYLES_16;
 const formats=opts['only-aspect']?[ratio]:entry.aspects;
 const info={slug,first,ratio,formats,choices:choices.map(({num,id,name})=>({num,id,name})),packs:{},files:{}};
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'motion-screen-'));
 const loaded=new Map();
 function save(file){
  const real=fs.realpathSync(file);
  if(!loaded.has(real)){
   const bytes=fs.readFileSync(real);
   const key=hash(bytes);
   info.files[key]??=[mime(file),bytes.toString('base64')];
   loaded.set(real,key);
  }
  return loaded.get(real);
 }
 try{
  for(const aspect of formats){
   const [w,h]=aspects[aspect],vertical=h>w;
   const folder=path.join(temp,aspect.replace(':','x'));
   const links={},lines=[],docs=[],durations=[],lookup=new Map();
   const base={...opts,skill:slug,linkAssets:true,out:folder,aspect,render:false,resolution:'1080p'};
   if(!opts.authored&&presentersDir&&needsPresenter&&!opts.media&&!opts.poster){
    const tag=vertical?(needsMatte?'dustin_port_2':'dustin_port_1'):'dustin_land_3';
    const portrait=path.join(presentersDir,tag+'.jpg');
    if(fs.existsSync(portrait))base.poster=portrait;
    const matte=path.join(presentersDir,tag+'_matte.png');
    if(needsMatte&&!opts.images&&fs.existsSync(matte))base.images={'presenter-matte':matte};
   }
   for(const {id:style} of choices){
    const built=await buildClip({...base,style});
    const html=fs.readFileSync(path.join(folder,'index.html'),'utf8');
    for(const name of new Set(Array.from(html.matchAll(/\b(?:assets|vendor)\/[\w.-]+(?:\/[\w.-]+)*\.[\w]+/g),m=>m[0]))){
     if(name.includes('..'))continue;
     const file=path.join(folder,name);
     if(fs.existsSync(file)&&fs.statSync(file).isFile())links[name]=save(file);
    }
    for(const name of fs.readdirSync(path.join(folder,'assets'))){
      const file=path.join(folder,'assets',name);
      if(fs.statSync(file).isFile())links['assets/'+name]=save(file);
    }
    const di=html.split('\n').map(line=>{
      if(!lookup.has(line)){lookup.set(line,lines.length);lines.push(line)}
      return lookup.get(line);
    });
    docs.push(di);durations.push(built.duration);
   }
   const payload={slug,vertical,w,h,mode:'new',links,lines,docs,durations};
   info.packs[aspect]=gzipSync(JSON.stringify(payload),{level:6}).toString('base64');
  }
  const html=fs.readFileSync(path.join(root,'references','shot-player.html'),'utf8').replace('/*PACK*/null',()=>enc(info));
  fs.mkdirSync(path.dirname(path.resolve(outFile)),{recursive:true});
  fs.writeFileSync(outFile,html);
  return {out:path.resolve(outFile),slug,styles:choices.length,formats,bytes:Buffer.byteLength(html)};
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
}
if(process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))){
 generateDemoHtml(parseArgs(process.argv.slice(2))).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1});
}

