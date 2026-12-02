import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { validateConfig,metadata,validatePage,validateImage } from './social-preview-lib.mjs';
const cfg=JSON.parse(await readFile('config/social-preview.json','utf8'));
const {routes,images}=validateConfig(cfg);
const agents=[['Android','WhatsApp/2.22.20.72 A'],['iOS','WhatsApp/2.22.19.78 I'],['Web','WhatsApp/2.2236.3 N'],['Facebook','facebookexternalhit/1.1']];
const tasks=[],results=[];
function queue(kind,platform,url,fn){tasks.push(async()=>{
  const start=performance.now();
  try{const details=await fn();results.push({kind,platform,url,status:'PASS',ms:Math.round(performance.now()-start),...details});}
  catch(error){results.push({kind,platform,url,status:'FAIL',ms:Math.round(performance.now()-start),error:error.message});}
});}
async function request(url,agent,extra={}){
  const response=await fetch(url,{headers:{'User-Agent':agent,'Accept-Language':'pt-BR',...extra},signal:AbortSignal.timeout(12000)});
  if(new URL(response.url).origin!==cfg.origin)throw Error('Unexpected redirect origin');
  return response;
}
for(const [platform,agent] of agents){
  for(const route of routes){
    const d=metadata(route,cfg),variants=[['canonical',d.url,{}],['utm',d.url+'?utm_source=whatsapp',{}]];
    if(route!=='/')variants.push(['slash',d.url+'/',{}]);
    if(platform==='Facebook')variants.push(['range',d.url,{'Range':'bytes=0-524288','Accept-Encoding':'gzip, deflate'}]);
    for(const [kind,url,headers] of variants)queue(kind,platform,url,async()=>{
      const start=performance.now(),r=await request(url,agent,headers),ttfbMs=Math.round(performance.now()-start);
      if(!(r.status===200||(kind==='range'&&r.status===206))||!r.headers.get('content-type')?.includes('text/html'))throw Error('Unexpected HTML HTTP '+r.status);
      return {ttfbMs,headBytes:validatePage(await r.text(),route,cfg).headBytes,encoding:r.headers.get('content-encoding')??'identity'};
    });
  }
  for(const d of images.values())queue('image',platform,d.imageUrl,async()=>{
    const r=await request(d.imageUrl,agent);
    if(r.status!==200||!/^image\/jpeg\b/i.test(r.headers.get('content-type')??''))throw Error('Unexpected image HTTP '+r.status);
    return {...validateImage(new Uint8Array(await r.arrayBuffer()),d),cache:r.headers.get('cache-control')};
  });
}
const missing=cfg.origin+'/og/__social-preview-missing__.jpg';
queue('missing-image','Web',missing,async()=>{const r=await request(missing,agents[2][1]);if(r.status!==404)throw Error('Expected 404, got '+r.status);return {};});
let next=0;
await Promise.all(Array.from({length:4},async()=>{while(next<tasks.length){const task=tasks[next++];await task();}}));
results.sort((a,b)=>(a.platform+a.url+a.kind).localeCompare(b.platform+b.url+b.kind));
console.log(JSON.stringify({results,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length},null,2));
if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
