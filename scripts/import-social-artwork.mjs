import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { metadata, validateConfig, validateImage, renderPage, validatePage } from './social-preview-lib.mjs';

// Run from the repository root. Input directory must contain the approved
// manifest.json and four fingerprinted JPEGs. No network or production access.
const source = process.argv[2];
if (!source) throw Error('Usage: node scripts/import-social-artwork.mjs <artwork-directory>');
const input = resolve(source);
const manifest = JSON.parse(await readFile(resolve(input, 'manifest.json'), 'utf8'));
const cfg = JSON.parse(await readFile('config/social-preview.json', 'utf8'));
const expected = {
  '/': ['geral', 'Fotos de Natal 2026 — escolha seu horário no Estúdio Evydência'],
  '/ho-ho-ho': ['ho-ho-ho', 'Pacote Ho Ho Ho — escolha seu horário'],
  '/entao-e-natal': ['entao-e-natal', 'Pacote Então é Natal — escolha seu horário'],
  '/boas-festas': ['boas-festas', 'Pacote Boas Festas — escolha seu horário']
};
const routes = Object.keys(expected);
for (const object of [manifest, cfg.routes]) {
  if (Object.keys(object).length !== routes.length || routes.some(r => !Object.hasOwn(object, r))) {
    throw Error('Unexpected campaign route set');
  }
}
const images = [];
for (const route of routes) {
  const [slug, imageAlt] = expected[route];
  const entry = manifest[route];
  if (!entry || !new RegExp('^'+slug+'-[a-f0-9]{8}\\.jpg$').test(entry.filename) ||
      entry.width !== 1200 || entry.height !== 630) throw Error('Invalid manifest: '+route);
  const bytes = await readFile(resolve(input, entry.filename));
  const sha = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if (sha !== entry.gitBlobSha || !entry.filename.endsWith('-'+sha.slice(0,8)+'.jpg') ||
      bytes.length !== entry.bytes) throw Error('Fingerprint or size mismatch: '+route);
  const fields = { image: '/og/natal-2026/'+entry.filename, width: 1200, height: 630, imageAlt };
  validateImage(bytes, fields);
  if (route === '/') Object.assign(cfg.defaults, fields);
  Object.assign(cfg.routes[route], fields);
  images.push({route, bytes, fields});
}
if (validateConfig(cfg).images.size !== 4) throw Error('Expected four distinct images');
const sourceHtml = await readFile('index.html', 'utf8');
const compiledHtml = await readFile('dist/index.html', 'utf8');
const outputs = [
  ['index.html', renderPage(sourceHtml, '/', cfg)],
  ...routes.map(route => [route === '/' ? 'dist/index.html' : 'dist/_pages/'+route.slice(1)+'.html',
    renderPage(compiledHtml, route, cfg)])
];
validatePage(outputs[0][1], '/', cfg);
for (let i=0;i<routes.length;i++) validatePage(outputs[i+1][1], routes[i], cfg);
// All checks above happen before any writes. Preserve old versioned images for
// already-shared links. Update tracked dist and source config together.
for (const {bytes, fields} of images) for (const prefix of ['public', 'dist']) {
  const path = prefix+fields.image;
  await mkdir(dirname(path), {recursive:true});
  await writeFile(path, bytes);
}
for (const [path, html] of outputs) {
  await mkdir(dirname(path), {recursive:true});
  await writeFile(path, html);
}
await writeFile('config/social-preview.json', JSON.stringify(cfg,null,2)+'\n');
for (const route of routes) console.log(route+' -> '+metadata(route,cfg).imageUrl);
console.log('Imported and validated four distinct 1200x630 JPEGs. Run npm run test:social and npm run build before commit.');
