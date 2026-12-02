import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { validateConfig, renderPage, validatePage, validateImage, renderApache } from './social-preview-lib.mjs';
const cfg=JSON.parse(await readFile('config/social-preview.json','utf8'));
const {routes,images}=validateConfig(cfg);
const template=await readFile('dist/index.html','utf8');
const apache=renderApache(await readFile('.htaccess','utf8'),cfg);
for(const [path,d] of images){
  const bytes=await readFile('dist'+path);
  validateImage(bytes,d);
  const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex').slice(0,8);
  if(!path.endsWith('-'+hash+'.jpg'))throw Error('Image filename fingerprint mismatch: '+path);
}
const outputs=routes.map(route=>{
  const html=renderPage(template,route,cfg);validatePage(html,route,cfg);
  return [route==='/'?'dist/index.html':'dist/_pages/'+route.slice(1)+'.html',html];
});
for(const [path,html] of outputs){await mkdir(dirname(path),{recursive:true});await writeFile(path,html);}
await writeFile('dist/.htaccess',apache);
await copyFile('public/og/.htaccess','dist/og/.htaccess');
console.log('Generated '+outputs.length+' pages; validated '+images.size+' unique images.');
