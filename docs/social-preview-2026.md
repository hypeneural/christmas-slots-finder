# Social previews — Natal 2026
Static HTML per public route, same React app and CRM API. No user-agent branching. Four approved, text-first Christmas artwork JPEGs are now mapped individually to the general page and three package routes. All are 1200×630, based on studio decor references, without people; these are generated promotional artwork, not documentary photographs. The old hero is retained for existing cached links.
Sources: https://developers.facebook.com/documentation/business-messaging/whatsapp/link-previews ; https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers ; https://ogp.me/
Meta: head within first 300 KB, nonempty title/description/url, absolute image under 600 KB, width >=300px, aspect <=4:1. Internal target: JPEG <300000 bytes. Preview display is not guaranteed.
## Release
Run npm ci, npm run test:social, npm run lint, npx vitest run, npm run build. The tracked dist HTML was updated against its existing compiled assets; a fresh full build is required before release. Publish dist atomically, including hidden .htaccess, _pages, og and assets. Preserve server PHP endpoints and unrelated files; verify Plesk Nginx/Apache routing first. If Nginx handles SPA routing, reproduce exact route mappings there.
Run npm run check:social:production after authorized deploy. Test browser navigation, hard refresh, filters, booking CTAs, unknown slugs, missing image 404, WhatsApp Android/iOS/Web compose and actual preview with authorized test recipient. Facebook Sharing Debugger is a separate check, not WhatsApp certification. Use a new image filename when visual content changes. Existing message previews may remain cached.
Rollback previous release directory and rewrite rules together (see `docs/production-rollback.md`). No CRM migrations, seeders, messages or API changes. Legacy `fotos-natal-v1` service worker was retired via controlled self-cleanup (`public/sw.js`) with `Cache-Control: no-cache, must-revalidate`. Removed fictitious business phone, hours and coordinates.

## Hardening
The configuration controls route metadata and generated Apache mapping (normalized to Unix LF). Semantic validation tolerates attribute order and quote styles, rejects duplicates, measures UTF-8 bytes from the start of the document through the complete head, and repeat rendering is byte-identical. Titles <=55 characters and descriptions <=80 are internal copy budgets. Shared images are validated once per build. JPEG filenames use the first 8 characters of their Git blob SHA-1: git hash-object path/to/image.jpg. Never overwrite a versioned image in place. Versioned images receive a one-year immutable cache policy (`public, max-age=31536000, immutable`), verified live under Plesk Apache/Nginx.
Production diagnostic (`npm run check:social:production`) uses concurrency 4, collects all failures, reports response time, encoding, image cache, exact SHA-256 byte-for-byte image parity against `public/og/natal-2026/`, WhatsApp Android/iOS/Web and Facebook user agents, UTM/slash variants, Facebook Range GET (200 or 206), non-duplicated `X-Frame-Options`, preserved legacy hero JPEG, and missing image 404. See `docs/production-audit-2026-12-02.md` and `docs/production-deploy.md` for live audit results and surgical deploy runbook. Test actual WhatsApp composer and delivery after authorized deploy; Meta advises checking markup if the preview fails to appear within 10 seconds. Facebook Sharing Debugger is not WhatsApp certification. https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers

## Approved artwork import
Run from the repository root on the PR branch: `node scripts/import-social-artwork.mjs <directory-containing-manifest-and-JPEGs>`. This imports the four approved 1200×630 JPEGs from an external bundle, verifies route mapping, exact Git blob SHA, byte count, dimensions and distinct image URLs, then writes public and tracked dist files and renders all HTML with the existing social engine. No CRM or server changes. The initial artwork bundle has been imported into public/og/natal-2026 and tracked dist/og/natal-2026; the importer remains available for future updates. Run `npm run test:social` and a fresh `npm run build`, inspect git diff and commit all artwork/config/generated files together. Do not publish partial changes.

## Active image inventory
| Route | Filename | Bytes |
| --- | --- | ---: |
| / | geral-69fc727e.jpg | 244151 |
| /ho-ho-ho | ho-ho-ho-65b4d481.jpg | 246196 |
| /entao-e-natal | entao-e-natal-e94f3c13.jpg | 243184 |
| /boas-festas | boas-festas-9359fa66.jpg | 247094 |
