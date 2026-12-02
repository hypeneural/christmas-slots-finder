import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { validateConfig, metadata, validatePage, validateImage } from './social-preview-lib.mjs';

const cfg = JSON.parse(await readFile('config/social-preview.json', 'utf8'));
const { routes, images } = validateConfig(cfg);
const agents = [
  ['Android', 'WhatsApp/2.22.20.72 A'],
  ['iOS', 'WhatsApp/2.22.19.78 I'],
  ['Web', 'WhatsApp/2.2236.3 N'],
  ['Facebook', 'facebookexternalhit/1.1'],
];
const tasks = [];
const results = [];

const expectedImages = new Map();
for (const [imagePath, d] of images) {
  const bytes = await readFile('public' + imagePath);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  expectedImages.set(d.imageUrl, { bytes, sha256, d });
}

const legacyHeroPath = '/og/natal-2026/christmas-hero-4e768156.jpg';
const legacyHeroBytes = await readFile('public' + legacyHeroPath);
const legacyHeroSha256 = createHash('sha256').update(legacyHeroBytes).digest('hex');

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function classifyImageCache(cacheControl) {
  if (!cacheControl) return 'missing';
  if (/immutable/i.test(cacheControl) && /max-age=31536000/i.test(cacheControl)) return 'immutable-1y';
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (match && Number(match[1]) >= 86400) return `max-age-${match[1]}s`;
  return 'short';
}

function assertNoDuplicateXFrameOptions(response) {
  const xfo = response.headers.get('x-frame-options');
  if (xfo && xfo.includes(',')) {
    throw Error('Duplicate X-Frame-Options header: ' + xfo);
  }
  return xfo ?? null;
}

function queue(kind, platform, url, fn) {
  tasks.push(async () => {
    const start = performance.now();
    try {
      const details = await fn();
      results.push({ kind, platform, url, status: 'PASS', ms: Math.round(performance.now() - start), ...details });
    } catch (error) {
      results.push({ kind, platform, url, status: 'FAIL', ms: Math.round(performance.now() - start), error: error.message });
    }
  });
}

async function request(url, agent, extra = {}) {
  const response = await fetch(url, {
    headers: { 'User-Agent': agent, 'Accept-Language': 'pt-BR', ...extra },
    signal: AbortSignal.timeout(12000),
  });
  if (new URL(response.url).origin !== cfg.origin) throw Error('Unexpected redirect origin');
  return response;
}

for (const [platform, agent] of agents) {
  for (const route of routes) {
    const d = metadata(route, cfg);
    const variants = [
      ['canonical', d.url, {}],
      ['utm', d.url + '?utm_source=whatsapp', {}],
    ];
    if (route !== '/') variants.push(['slash', d.url + '/', {}]);
    if (platform === 'Facebook') {
      variants.push(['range', d.url, { Range: 'bytes=0-524288', 'Accept-Encoding': 'gzip, deflate' }]);
    }
    for (const [kind, url, headers] of variants) {
      queue(kind, platform, url, async () => {
        const start = performance.now();
        const r = await request(url, agent, headers);
        const ttfbMs = Math.round(performance.now() - start);
        if (!(r.status === 200 || (kind === 'range' && r.status === 206)) || !r.headers.get('content-type')?.includes('text/html')) {
          throw Error('Unexpected HTML HTTP ' + r.status);
        }
        const xFrameOptions = assertNoDuplicateXFrameOptions(r);
        const headBytes = validatePage(await r.text(), route, cfg).headBytes;
        return {
          httpStatus: r.status,
          ttfbMs,
          headBytes,
          encoding: r.headers.get('content-encoding') ?? 'identity',
          cache: r.headers.get('cache-control'),
          xFrameOptions,
        };
      });
    }
  }
  for (const d of images.values()) {
    queue('image', platform, d.imageUrl, async () => {
      const r = await request(d.imageUrl, agent);
      if (r.status !== 200 || !/^image\/jpeg\b/i.test(r.headers.get('content-type') ?? '')) {
        throw Error('Unexpected image HTTP ' + r.status);
      }
      const received = new Uint8Array(await r.arrayBuffer());
      const validated = validateImage(received, d);
      const ref = expectedImages.get(d.imageUrl);
      const actualSha256 = sha256Hex(received);
      const matchesRepoBytes = received.length === ref.bytes.length && actualSha256 === ref.sha256;
      if (!matchesRepoBytes) {
        throw Error(`Image SHA-256 mismatch: got ${actualSha256}, expected ${ref.sha256}`);
      }
      const cache = r.headers.get('cache-control');
      const cachePolicy = classifyImageCache(cache);
      if (cachePolicy === 'missing' || cachePolicy === 'short') {
        throw Error('Unexpected image Cache-Control: ' + cache);
      }
      return { ...validated, sha256: actualSha256, matchesRepoBytes, cache, cachePolicy };
    });
  }
}

queue('legacy-image', 'Web', cfg.origin + legacyHeroPath, async () => {
  const r = await request(cfg.origin + legacyHeroPath, agents[2][1]);
  if (r.status !== 200 || !/^image\/jpeg\b/i.test(r.headers.get('content-type') ?? '')) {
    throw Error('Unexpected legacy image HTTP ' + r.status);
  }
  const received = new Uint8Array(await r.arrayBuffer());
  const actualSha256 = sha256Hex(received);
  if (received.length !== legacyHeroBytes.length || actualSha256 !== legacyHeroSha256) {
    throw Error(`Legacy image SHA-256 mismatch: got ${actualSha256}, expected ${legacyHeroSha256}`);
  }
  return { bytes: received.length, sha256: actualSha256, matchesRepoBytes: true, cache: r.headers.get('cache-control') };
});

const missing = cfg.origin + '/og/__social-preview-missing__.jpg';
queue('missing-image', 'Web', missing, async () => {
  const r = await request(missing, agents[2][1]);
  if (r.status !== 404) throw Error('Expected 404, got ' + r.status);
  return { httpStatus: r.status };
});

let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      await task();
    }
  })
);

results.sort((a, b) => (a.platform + a.url + a.kind).localeCompare(b.platform + b.url + b.kind));
console.log(
  JSON.stringify(
    {
      results,
      passed: results.filter((r) => r.status === 'PASS').length,
      failed: results.filter((r) => r.status === 'FAIL').length,
    },
    null,
    2
  )
);
if (results.some((r) => r.status === 'FAIL')) process.exitCode = 1;
