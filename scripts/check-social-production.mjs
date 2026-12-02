import { readFile } from 'node:fs/promises';
import { metadata, validatePage, jpegDimensions } from './social-preview-lib.mjs';
const cfg=JSON.parse(await readFile('config/social-preview.json','utf8'));
const agents=['WhatsApp/2.22.20.72 A','WhatsApp/2.22.19.78 I','WhatsApp/2.2236.3 N','facebookexternalhit/1.1'];
for(const route of Object.keys(cfg.routes)){
  const d=metadata(route,cfg);
  for(const agent of agents){
    for(const suffix of ['', '?utm_source=whatsapp', ...(route==='/'?[]:['/'])]){
      const response=await fetch(d.url+suffix,{headers:{'User-Agent':agent,'Accept-Language':'pt-BR'},signal:AbortSignal.timeout(15000)});
      if(response.status!==200||!response.headers.get('content-type')?.includes('text/html'))throw Error('Bad HTML '+d.url);
      validatePage(await response.text(),route,cfg);
    }
    const image=await fetch(d.imageUrl,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(15000)});
    if(image.status!==200||!image.headers.get('content-type')?.startsWith('image/jpeg'))throw Error('Bad image '+d.imageUrl);
    const bytes=new Uint8Array(await image.arrayBuffer()),dims=jpegDimensions(bytes);
    if(bytes.length>=300000||dims.width!==d.width||dims.height!==d.height)throw Error('Bad image size '+d.imageUrl);
  }
  console.log('PASS '+route);
}
