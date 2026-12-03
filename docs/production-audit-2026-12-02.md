# Auditoria Forense de Produção — Evydência Natal 2026

Data: `2026-12-02`
Domínio auditado: `https://horarios.fotosdenatal.com`
Campanha CRM consultada (GET somente leitura): `https://evydencia.com/api/public/v1/agenda/campaigns/natal` (`rulesVersion: 39`)

> Documentação sanitizada para versionamento público: credenciais, endereços IP, usuários SSH e identificadores de clientes foram omitidos.

---

## 1. Estado Inicial do Servidor e Arquitetura Encontrada

- **Plataforma**: Plesk Linux (CloudLinux EL8) com **Nginx** como proxy reverso na frente do **Apache** (`Server: nginx`, `X-Powered-By: PleskLin`, `X-Accel-Version: 0.01`).
- **Document root efetivo**: `<VHOST_ROOT>/horarios.fotosdenatal.com/dist` (enquanto o diretório pai `<VHOST_ROOT>/horarios.fotosdenatal.com/` contém um checkout antigo da `main` de 28/05/2026).
- **Fluxo real Nginx ↔ Apache**:
  - Rotas SPA inexistentes em disco (`/ho-ho-ho`, `/entao-e-natal`, `/boas-festas`) e arquivos estáticos inexistentes (`/og/__social-preview-missing__.jpg`, `/horarios.png`, `/static/js/bundle.js`) são encaminhados ao Apache, que processa `dist/.htaccess`.
  - Requisições `GET` para arquivos estáticos existentes (`/`, `/og/natal-2026/*.jpg`, `/sw.js`) recebem os cabeçalhos de cache configurados no `.htaccess` (`no-cache, must-revalidate` em HTML/`sw.js` e `public, max-age=31536000, immutable` em `/og/natal-2026/*-[0-9a-f]{8}.jpg`) e são entregues via Nginx com compressão (`br`/`gzip`) e suporte a `Accept-Ranges: bytes`.
- **TLS / DNS**: IPv4 ativo (sem AAAA quebrado), TLSv1.3 (`TLS_AES_256_GCM_SHA384`), certificado Let's Encrypt válido (`2026-10-18` a `2027-01-16`), redirect `HTTP -> HTTPS` em salto único (`301`) preservando path e query string.
- **Automação de deploy**: Zero GitHub Actions, zero webhooks no GitHub, zero crons de deploy para `horarios` e repositório Plesk Git parado em `56f82a6` sem hooks ativos (zero risco de deploys concorrentes ao mergear na `main`).
- **Arquivos exclusivos/PHP**: Nenhum endpoint PHP ou arquivo secreto encontrado em `horarios.fotosdenatal.com/dist`.

---

## 2. Comparação Produção versus GitHub (Achado Crítico)

| Camada | Baseline em Produção (Pré-Deploy) | GitHub `main` (`56f82a66`) | GitHub PR #1 (`9585e209`) | GitHub PR #2 (`9da37f39`) |
| --- | --- | --- | --- | --- |
| Bundle principal (`dist/assets/`) | `index-BqlUJX2h.js` + `SchedulingPage-waVT2p4I.js` (e chunks antigos de 28/05 mantidos ao lado) | `index-DofBiQh-.js` (28/05) | `index-BqlUJX2h.js` (11/11) | `index-DofBiQh-.js` (28/05) |
| WhatsApp dos horários | Fixo em `5548996425287` (SHA-256 100% idêntico ao PR #1) | Número antigo vindo do CRM | Fixo em `5548996425287` | Sem PR #1 antes da reconciliação |
| `dist/.htaccess` | Inexistente (herdava `.htaccess` do diretório pai) | `.htaccess` raiz apenas | `.htaccess` raiz apenas | `.htaccess` + `dist/.htaccess` + `dist/og/.htaccess` |
| `dist/_pages/` e `dist/og/` | Inexistentes | Inexistentes | Inexistentes | 3 páginas + 4 artes 1200×630 + hero legado |

**Decisão técnica**:
1. **Em produção**: **Deploy cirúrgico** usando o próprio `dist/index.html` ativo de produção (referenciando `/assets/index-BqlUJX2h.js` e `/assets/index-DLsYrSzu.css`) como template para o motor `renderPage`/`validatePage`, preservando intactos todos os bundles existentes em `dist/assets/` (11/11 e 28/05) sem churn para clientes ativos.
2. **No GitHub**: Reconciliação completa via merge do PR #1 na `main` (`20d07be`), seguido do merge da `main` em `feat/whatsapp-social-preview-2026` (`ce43558`) e build/testes completos (45 testes Vitest + 14 testes sociais).

---

## 3. Problemas Identificados na Auditoria

1. **PR #1 não mergeado na `main`**: um deploy completo ingênuo do `dist/` do PR #2 teria revertido o hotfix de 11/11/2026 do número de WhatsApp (`5548996425287`).
2. **Imagem OG inexistente retornando `200 text/html`**: todas as 4 rotas apontavam `og:image` para `/horarios.png`, que não existia em disco e recebia `HTTP 200 text/html` pelo fallback da SPA (304 falhas reais observadas nos logs de produção).
3. **Metadados idênticos em todas as rotas**: `/ho-ho-ho`, `/entao-e-natal` e `/boas-festas` entregavam o mesmo `<title>`, `og:title`, `og:url` (`/`) e JSON-LD fictício (São Paulo / telefone placeholder).
4. **Service Worker legado ativo (`public/sw.js` — `fotos-natal-v1`)**:
   - Tráfego humano real auditado (25.302 registros agregados): **90,2% mobile** (62,8% iOS, 27,5% Android, 9,8% Desktop), com 896 hits de `WhatsApp/2.23.20.0`, 188 de iMessage e 100 de `facebookexternalhit/1.1`.
   - `/sw.js` era a URL #1 do domínio (4.002 hits), requisitando `/static/js/bundle.js` (457 hits) e `/static/css/main.css` (458 hits) que retornavam `200 text/html` e fixando `/` em modo *cache-first* permanente.
5. **Herança de `.htaccess` com risco de header duplicado**: `Header always append X-Frame-Options SAMEORIGIN` no diretório pai e em `dist/.htaccess` duplicaria o cabeçalho.
6. **Compatibilidade Windows/CI no PR #2**:
   - `renderApache` em `scripts/social-preview-lib.mjs` não normalizava CRLF→LF.
   - `npx vitest run` coletava `scripts/social-preview.test.mjs` (que usa `node:test`) como suíte vazia.
7. **Acessibilidade mobile e indexação interna**: `<meta name="viewport">` bloqueava zoom (`user-scalable=no`, `maximum-scale=1.0`) e `robots.txt` não desautorizava `/_pages/`.

---

## 4. Correções Aplicadas

- **Reconciliação Git**: PR #1 mergeado em `main` (`20d07be`) e incorporado à branch `feat/whatsapp-social-preview-2026`.
- **`.htaccess` (pai e `dist/.htaccess`)**: trocado `Header always append X-Frame-Options SAMEORIGIN` por `Header always set X-Frame-Options SAMEORIGIN`, mantidas as regras de rewrite por pacote antes do fallback SPA, garantido `404` para recursos estáticos inexistentes e adicionado `Cache-Control: no-cache, must-revalidate` para `.html` e `sw.js`.
- **Retirada controlada do Service Worker (`public/sw.js` e `src/main.tsx`)**: `sw.js` substituído por worker mínimo de autolimpeza que remove **exclusivamente** o cache `fotos-natal-v1`, não registra interceptador `fetch`, chama `self.registration.unregister()` e **não** chama `clients.claim()` após `unregister()` (corrigindo `InvalidStateError: Only the active worker can claim clients.` detectado em auditoria real de console pós-deploy). `src/main.tsx` deixa de registrar novo SW e apenas desregistra instâncias legadas.
- **Sincronização limpa produção ↔ `main` (Opção A)**: após a correção de `sw.js`, os novos chunks da `main` (`index-CiyLFv0q.js`, `SchedulingPage-Djh9EpNL.js`, `PackageSelection-GYO1Y1xr.js`, `i18n-B1Kqe9ea.js`, `NotFound-Be2Yzv1l.js`, com WhatsApp fixo `5548996425287`) foram publicados de forma aditiva em `dist/assets/` preservando todos os chunks anteriores (28/05 e 11/11) para sessões em cache, eliminando o ciclo repetitivo de `register('/sw.js')` a cada carregamento.
- **Mobile & SEO**: `viewport` atualizado para `width=device-width, initial-scale=1.0, viewport-fit=cover`; `public/robots.txt` atualizado com `Disallow: /_pages/` preservando `Allow: /` para todos os crawlers.
- **Scripts & Testes**:
  - `scripts/social-preview-lib.mjs`: `renderApache` normaliza `\r\n` para `\n`.
  - `vite.config.ts`: `test.include` restrito a `src/**/*.{test,spec}.{ts,tsx,js,jsx}`.
  - `scripts/check-social-production.mjs`: ampliado com verificação criptográfica **SHA-256 byte a byte** das 4 artes + hero legado contra `public/og/natal-2026/`, validação de `Cache-Control` e detecção de `X-Frame-Options` duplicado.
- **Observações não bloqueantes de UI mobile (fora de escopo para evitar regressões)**: leve recorte do subtítulo no `HeaderLogo` em 390px, quebra de linha em `"Experiência Ho-Ho-Ho"` e sobreposição pontual do `WhatsAppFAB` no último card visível até o scroll; registradas para melhoria futura de UI.

---

## 5. Inventário de Imagens, Dimensões e Hashes (Verificados Byte a Byte)

Todas as 4 artes oficiais foram validadas em binário (`SOF0` Baseline DCT, 3 canais YCbCr `4:4:4`, 18 bytes JFIF, zero EXIF/ICC/XMP) e visualmente, sem recompressão ou alteração:

| Rota | Arquivo em `/og/natal-2026/` | Bytes | Dimensões | Git Blob SHA-1 | SHA-256 (Repo = Produção) |
| --- | --- | ---: | --- | --- | --- |
| `/` | `geral-69fc727e.jpg` | 244.151 | 1200×630 | `69fc727e` | `cc4c66f5816ad96ab3b73664f60f3cb8be2d0c4ba55ac8a2b246dc17f0ee0925` |
| `/ho-ho-ho` | `ho-ho-ho-65b4d481.jpg` | 246.196 | 1200×630 | `65b4d481` | `403592ca54d04aa58536abf92c760d4b8ef4083b65ce14279bbb87662a6090b1` |
| `/entao-e-natal` | `entao-e-natal-e94f3c13.jpg` | 243.184 | 1200×630 | `e94f3c13` | `712ae7ac66c228c1c461927e0735f8f7fc6438191513ff049951c36a0751d613` |
| `/boas-festas` | `boas-festas-9359fa66.jpg` | 247.094 | 1200×630 | `9359fa66` | `7f1e8d5c384c9ce8563981f7e735b07081786e2e62056b3a7ba615f9b0aa916e` |
| Legado | `christmas-hero-4e768156.jpg` | 244.894 | 1920×1080 | `4e768156` | `6cafdb6e509cab8dbc0453538a9d6c8097803798e0eb27006aee2fa1f628e225` |

---

## 6. Estratégia de Cache e Testes Antes e Depois

- **HTML (4 rotas) e `sw.js`**: `Cache-Control: no-cache, must-revalidate` (confirmado em produção via `GET`).
- **Imagens versionadas (`/og/natal-2026/*-[0-9a-f]{8}.jpg`)**: `Cache-Control: public, max-age=31536000, immutable` (confirmado em produção via `GET`).
- **Estáticos inexistentes**: `/horarios.png`, `/static/js/bundle.js`, `/static/css/main.css`, `/apple-touch-icon.png` e `/og/__social-preview-missing__.jpg` agora retornam `HTTP 404` real.

### Resultados de Testes

| Validação | Pré-Deploy | Pós-Deploy |
| --- | --- | --- |
| `npm run check:social:production` | `0 passed / 65 failed` | **`66 passed / 0 failed`** (inclui SHA-256 byte a byte, Range 200/206, UTM, barra final, 404 e hero legado) |
| `npm run test:social` (Node 24.20.0) | 13/14 (falha CRLF) | **`14/14 PASS`** |
| `npm run lint` | 0 erros | **`0 erros`** |
| `npx vitest run` | 8/9 arquivos (falha em `social-preview.test.mjs`) | **`8/8 arquivos, 45/45 testes PASS`** |
| `npx tsc --noEmit` | 0 erros | **`0 erros`** |
| Navegador ao vivo (mobile 390×844 + desktop 1280×800) | Sem regressão na agenda; OG quebrado | **0 erros console, 0 HTTP ≥ 400**, agenda viva (`167`/`79`/`43` horários), cliente com cache antigo sem regressão, reload limpo com novos metadados e `viewport` acessível |
| Logs de erro Apache/Nginx pós-deploy | Sem erro novo | **0 novos erros** |

---

## 7. Backup e Rastreabilidade

- **Backup fora do document root**: `<VHOST_ROOT>/horarios-backups/horarios-pre-social-preview-20261202-183025.tar.gz` (709.008 bytes, 25 arquivos, permissão `0600`, SHA-256 `2d5e4ab9b823942d5791e035aed0c5dd2a6a1b47e7f6394130d759695c9c668a`).
- **Manifesto de permissões e hashes**: `<VHOST_ROOT>/horarios-backups/horarios-pre-social-preview-20261202-183025.manifest.txt` (permissão `0600`, SHA-256 `7a889867f1ab40f13bb888dcd649e45157adb7bda7799d1785442b3a3688e634`).
- Procedimento completo de restauração em [production-rollback.md](./production-rollback.md).

---

## 8. Tabela Final de Status e Pendências Reais

| Rota | HTTP | Canonical | OG Image | JPEG | Dimensões | WhatsApp (HTTP/Crawler vs Visual App) | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | `200` (`4.058 B` head, `br`/`gzip`, `no-cache`) | `https://horarios.fotosdenatal.com/` | `geral-69fc727e.jpg` (SHA-256 OK, `immutable`) | `SOF0` 244.151 B | `1200×630` | HTTP Android/iOS/Web/FB: **PASS** \| Visual no app WhatsApp: **Pendente teste manual** | **APROVADO (HTTP/Browser)** |
| `/ho-ho-ho` | `200` (`4.037 B` head, `gzip`, `206` Range, `no-cache`) | `https://horarios.fotosdenatal.com/ho-ho-ho` | `ho-ho-ho-65b4d481.jpg` (SHA-256 OK, `immutable`) | `SOF0` 246.196 B | `1200×630` | HTTP Android/iOS/Web/FB: **PASS** \| Visual no app WhatsApp: **Pendente teste manual** | **APROVADO (HTTP/Browser)** |
| `/entao-e-natal` | `200` (`4.096 B` head, `gzip`, `206` Range, `no-cache`) | `https://horarios.fotosdenatal.com/entao-e-natal` | `entao-e-natal-e94f3c13.jpg` (SHA-256 OK, `immutable`) | `SOF0` 243.184 B | `1200×630` | HTTP Android/iOS/Web/FB: **PASS** \| Visual no app WhatsApp: **Pendente teste manual** | **APROVADO (HTTP/Browser)** |
| `/boas-festas` | `200` (`4.052 B` head, `gzip`, `206` Range, `no-cache`) | `https://horarios.fotosdenatal.com/boas-festas` | `boas-festas-9359fa66.jpg` (SHA-256 OK, `immutable`) | `SOF0` 247.094 B | `1200×630` | HTTP Android/iOS/Web/FB: **PASS** \| Visual no app WhatsApp: **Pendente teste manual** | **APROVADO (HTTP/Browser)** |

### Pendências Reais (Ações Manuais Externas)
1. **Facebook Sharing Debugger**: em teste real de `/entao-e-natal`, o log de produção confirmou que `facebookexternalhit/1.1` baixou integralmente os `243.184 bytes` (`HTTP 200`) de `entao-e-natal-e94f3c13.jpg` 9s após o 1º scrape (`HTTP 206`). Clicar em *Extrair novamente* (*Scrape Again*) no Debugger exibe o card 1200×630 renderizado; recomenda-se repetir 1x em `/`, `/ho-ho-ho` e `/boas-festas` para pré-aquecer o cache da Meta.
2. **Homologação visual nos clientes reais do WhatsApp (Android, iOS e Web)**: validar os 4 links no compositor em conversa interna de teste (nunca enviar a clientes) para confirmação visual final da miniatura renderizada pelo app.
3. **Sincronização produção ↔ `main`**: concluída integralmente (produção agora executa `index-CiyLFv0q.js` + `SchedulingPage-Djh9EpNL.js` idênticos à `main`, preservando os chunks legados de 28/05 e 11/11 em `dist/assets/`).
