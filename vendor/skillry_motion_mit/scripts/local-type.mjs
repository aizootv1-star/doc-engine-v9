
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const directory=path.join(path.dirname(fileURLToPath(import.meta.url)),'assets','cjk');
const family='Noto Sans SC';
let blocks;
async function inventory(){
 if(!blocks){
  let raw;
  try{raw=await fs.readFile(path.join(directory,'noto-sans-sc.css'),'utf8');}
  catch{blocks=[];return blocks;}
  blocks=Array.from(raw.matchAll(/@font-face\s*\{[^}]*\}/g),([face])=>{
   const file=/url\((noto-sans-sc-variable-\d+\.woff2)\)/.exec(face)?.[1];
   const ranges=Array.from(face.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi),([_,lower,upper])=>[parseInt(lower,16),parseInt(upper||lower,16)]);
   if(!file||!ranges.length)throw Error('Invalid CJK type inventory.');
   return {face,file,ranges};
  });
 }
 return blocks;
}
// Package just the ranges used in this build. Do not rewrite the customer's supplied copy.
export async function localizeType(html,values,out,hd=false){
 const glyphs=Array.from(new Set(Array.from(JSON.stringify(values||{})).filter(c=>/[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(c)).map(c=>c.codePointAt(0))));
 if(!glyphs.length&&!hd)return html;
 let css="@font-face{font-family:'PingFang SC';src:local('PingFang SC Regular'),local('PingFangSC-Regular');font-weight:400;font-style:normal}";
 for(const local of ['Songti SC','Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji']){
  if(html.includes(local))css+="@font-face{font-family:'"+local+"';src:local('"+local+"')}";
 }
 const select=glyphs.length?(await inventory()).filter(x=>x.ranges.some(([lo,hi])=>glyphs.some(cp=>lo<=cp&&cp<=hi))):[];
 if(select.length){
  const dest=path.join(out,'assets','cjk');
  await fs.mkdir(dest,{recursive:true});
  await Promise.all(select.map(({file})=>fs.copyFile(path.join(directory,file),path.join(dest,file))));
  await fs.copyFile(path.join(directory,'noto-sans-sc-OFL.txt'),path.join(dest,'noto-sans-sc-OFL.txt'));
  css+=select.map(({face,file})=>face.replace('url('+file+')','url(assets/cjk/'+file+')').replace(/\s+/g,' ')).join('');
  // Keep regular and heavy weights on the bundled variable face even when a system face exists.
  html=html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,style=>style.replace(/(["']?)PingFang SC\1\s*,\s*(["']?)Noto Sans SC\2/gi,"'Noto Sans SC','PingFang SC'"));
  html=html.replace(/<html lang="en"/i,'<html lang="zh-Hans"');
 }else{
  css+="@font-face{font-family:'"+family+"';src:local('Noto Sans SC'),local('Source Han Sans SC')}";
 }
 return html.replace('</head>',()=>'<style data-local-type>'+css+'</style></head>');
}

