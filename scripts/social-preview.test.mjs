import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { metadata, renderPage, validatePage, jpegDimensions } from './social-preview-lib.mjs';
const cfg=JSON.parse(await readFile('config/social-preview.json','utf8'));
const source=await readFile('index.html','utf8');
test('four canonical routes, unique titles and descriptions',()=>{
  assert.equal(Object.keys(cfg.routes).length,4);
  for(const field of ['title','description','url'])assert.equal(new Set(Object.keys(cfg.routes).map(r=>metadata(r,cfg)[field])).size,4);
});
for(const route of Object.keys(cfg.routes)){
  test('HTML metadata and repeat generation '+route,()=>{
    const result=renderPage(source,route,cfg);
    validatePage(result,route,cfg);validatePage(renderPage(result,route,cfg),route,cfg);
    assert.ok(result.includes('/src/main.tsx'));
  });
  test('versioned JPEG '+route,async()=>{
    const d=metadata(route,cfg), image=await readFile('public'+d.image);
    assert.ok(image.length<300000);assert.deepEqual(jpegDimensions(image),{width:d.width,height:d.height});
  });
}
test('reject unknown route and unsafe image path',()=>{
  assert.throws(()=>metadata('/unknown',cfg));assert.throws(()=>metadata('/',{...cfg,defaults:{...cfg.defaults,image:'/og/../secret.jpg'}}));
});
test('HTML escape',()=>{
  const other={...cfg,routes:{...cfg.routes,'/':{...cfg.routes['/'],title:'A & "B" <C>'}}};
  assert.ok(renderPage(source,'/',other).includes('A &amp; &quot;B&quot; &lt;C&gt;'));
});
