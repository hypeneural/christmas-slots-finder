import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { metadata,validateConfig,renderPage,validatePage,validateImage,renderApache } from './social-preview-lib.mjs';
const cfg=JSON.parse(await readFile('config/social-preview.json','utf8'));
const source=await readFile('index.html','utf8');
const {routes,images}=validateConfig(cfg);
test('campaign routes',()=>assert.deepEqual(routes,['/','/ho-ho-ho','/entao-e-natal','/boas-festas']));
for(const route of routes)test('HTML semantics and idempotence '+route,()=>{
  const html=renderPage(source,route,cfg),d=validatePage(html,route,cfg);
  assert.equal(html,renderPage(html,route,cfg));
  assert.ok(d.headBytes<16000);
  assert.ok(html.includes('/src/main.tsx'));
  validatePage(html.replace(/<meta property="([^"]+)" content="([^"]*)" \/>/g,"<meta content='$2' property='$1'>"),route,cfg);
  assert.throws(()=>validatePage(html.replace('</head>','<meta property="og:title" content="duplicate" /></head>'),route,cfg));
  assert.throws(()=>validatePage('é'.repeat(150001)+html,route,cfg));
  assert.throws(()=>validatePage(html.replace('property="og:image:width"','property="og:wrong"'),route,cfg));
});
for(const [path,d] of images)test('JPEG fingerprint '+path,async()=>{
  const bytes=await readFile('public'+path);validateImage(bytes,d);
  const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex').slice(0,8);
  assert.ok(path.endsWith('-'+hash+'.jpg'));assert.throws(()=>validateImage(bytes.subarray(0,bytes.length-2),d));
});
test('reject unsafe path and duplicate title',()=>{
  assert.throws(()=>metadata('/unknown',cfg));
  assert.throws(()=>metadata('/',{...cfg,routes:{...cfg.routes,'/':{...cfg.routes['/'],image:'/og/../secret.jpg'}}}));
  assert.throws(()=>validateConfig({...cfg,routes:{...cfg.routes,'/new':cfg.routes['/']}}));
});
test('escape and decode HTML',()=>{
  const other={...cfg,routes:{...cfg.routes,'/':{...cfg.routes['/'],title:'A & "B" <C>'}}};
  const html=renderPage(source,'/',other);assert.ok(html.includes('A &amp; &quot;B&quot; &lt;C&gt;'));validatePage(html,'/',other);
});
test('rewrite config and fallback',async()=>{
  const rules=await readFile('.htaccess','utf8'),rendered=renderApache(rules,cfg);
  assert.equal(rendered,rules.replace(/\r\n/g,'\n'));
  assert.equal(renderApache(rendered,cfg),rendered);
  for(const route of routes.filter(r=>r!=='/'))assert.ok(rules.includes('RewriteRule ^'+route.slice(1)+'/?$ _pages/'+route.slice(1)+'.html [L]'));
  assert.ok(rules.includes('RewriteRule . /index.html [L]'));
  assert.ok(rules.includes('Header always set X-Frame-Options SAMEORIGIN'));
  assert.ok(!rules.includes('Header always append X-Frame-Options'));
  assert.ok(rules.includes('<FilesMatch "^sw\\.js$">'));
});

test('mobile viewport, robots.txt and legacy SW retirement',async()=>{
  assert.ok(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?/i.test(source));
  assert.ok(source.includes('viewport-fit=cover'));
  const robots=await readFile('public/robots.txt','utf8');
  assert.ok(robots.includes('Allow: /')&&robots.includes('Disallow: /_pages/'));
  const sw=await readFile('public/sw.js','utf8');
  assert.ok(sw.includes('fotos-natal-v1')&&sw.includes('unregister()'));
  assert.ok(!sw.includes('/static/js/bundle.js')&&!sw.includes("addEventListener('fetch'")&&!sw.includes('clients.claim'));
});

test('four individual 1200x630 artworks and matching tracked dist',async()=>{
  assert.equal(images.size,4);
  for(const route of routes){
    const d=metadata(route,cfg);
    assert.equal(d.width,1200);assert.equal(d.height,630);
    const html=await readFile(route==='/'?'dist/index.html':'dist/_pages/'+route.slice(1)+'.html','utf8');
    validatePage(html,route,cfg);
    assert.deepEqual(await readFile('public'+d.image),await readFile('dist'+d.image));
  }
});
