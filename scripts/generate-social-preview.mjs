import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { metadata, renderPage, validatePage, jpegDimensions } from './social-preview-lib.mjs';
const cfg=JSON.parse(await readFile('config/social-preview.json','utf8'));
const template=await readFile('dist/index.html','utf8');
const outputs=[];
for(const route of Object.keys(cfg.routes)){
  const d=metadata(route,cfg);
  const bytes=await readFile(resolve('dist','.'+d.image));
  const dims=jpegDimensions(bytes);
  if(bytes.length>=300000||dims.width!==d.width||dims.height!==d.height)throw Error('Invalid image '+d.image);
  const html=renderPage(template,route,cfg);
  validatePage(html,route,cfg);
  if(Buffer.byteLength(html.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)[0])>=300000)throw Error('Oversized head');
  outputs.push([route==='/'?'dist/index.html':'dist/_pages/'+route.slice(1)+'.html',html]);
}
for(const [path,html] of outputs){await mkdir(dirname(path),{recursive:true});await writeFile(path,html);}
await copyFile('.htaccess','dist/.htaccess');
console.log('Social previews generated: '+outputs.length);
