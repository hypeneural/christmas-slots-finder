# Procedimento de Deploy em Produção — `horarios.fotosdenatal.com`

Este guia documenta o procedimento real, seguro e reproduzível de publicação para `https://horarios.fotosdenatal.com` em hospedagem Plesk Linux (Nginx + Apache com `.htaccess`).

> Nunca armazene senhas, chaves privadas ou IPs sensíveis em comandos versionados. Utilize autenticação SSH por chave pública com verificação estrita de host (`StrictHostKeyChecking=yes`).

---

## 1. Pré-requisitos Locais

- **Node.js 24 LTS** (validado em `v24.20.0`, compatível com Vite 8).
- Repositório sincronizado com `origin/main` (sem alterações locais não rastreadas).
- Autenticação SSH por chave configurada para `<SSH_USER>@<SSH_HOST>`.

Execute todos os portões de qualidade antes de qualquer publicação:

```bash
npm ci
npm run test:social
npm run lint
npx vitest run
npx tsc --noEmit
npm run build
npm run test:social
```

---

## 2. Estrutura de Diretórios no Servidor

- **Document root efetivo**: `<VHOST_ROOT>/horarios.fotosdenatal.com/dist`
- **Diretório pai (herança `.htaccess`)**: `<VHOST_ROOT>/horarios.fotosdenatal.com`
- **Backups fora do document root**: `<VHOST_ROOT>/horarios-backups` (permissões restritas `0600`)

> **Atenção à herança do Apache**: mantenha `.htaccess` sincronizado em `dist/.htaccess` e no diretório pai `horarios.fotosdenatal.com/.htaccess`, sempre usando `Header always set X-Frame-Options SAMEORIGIN` (nunca `append`) para evitar cabeçalhos duplicados.

---

## 3. Backup Obrigatório (Antes de Qualquer Escrita)

```bash
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes <SSH_USER>@<SSH_HOST> 'bash -s' <<'EOF'
set -euo pipefail
TS=$(date +%Y%m%d-%H%M%S)
BACKUP_DIR="<VHOST_ROOT>/horarios-backups"
ARCHIVE="${BACKUP_DIR}/horarios-pre-deploy-${TS}.tar.gz"
MANIFEST="${BACKUP_DIR}/horarios-pre-deploy-${TS}.manifest.txt"
mkdir -p "$BACKUP_DIR"

{
  echo "Timestamp: $(date -Iseconds)"
  find horarios.fotosdenatal.com/dist horarios.fotosdenatal.com/.htaccess -exec ls -ld --time-style=long-iso {} +
  find horarios.fotosdenatal.com/dist horarios.fotosdenatal.com/.htaccess -type f -exec sha256sum {} + | sort -k2
} > "$MANIFEST"

tar -czpf "$ARCHIVE" horarios.fotosdenatal.com/dist horarios.fotosdenatal.com/.htaccess
chmod 0600 "$ARCHIVE" "$MANIFEST"
tar -tzf "$ARCHIVE" >/dev/null
sha256sum "$ARCHIVE" "$MANIFEST"
EOF
```

---

## 4. Estratégia A (Preferencial) — Deploy Cirúrgico de Social Previews

Utilizada em `2026-12-02` para publicar os metadados Open Graph, artes versionadas, `.htaccess`, `sw.js` e `robots.txt` preservando intactos os bundles JS/CSS já validados em produção (`index-BqlUJX2h.js` e `SchedulingPage-waVT2p4I.js`, com WhatsApp fixado em `5548996425287`):

1. Baixe `dist/index.html` ativo de produção para um diretório temporário local.
2. Gere os 4 HTMLs sociais (`index.html`, `_pages/ho-ho-ho.html`, `_pages/entao-e-natal.html`, `_pages/boas-festas.html`) com `renderPage` e `validatePage` de `scripts/social-preview-lib.mjs` sobre o HTML ativo de produção (em LF puro `\n`).
3. Gere `.htaccess` via `renderApache` (em LF puro `\n`) e copie `public/og/.htaccess`, `public/og/natal-2026/*.jpg` (4 artes + `christmas-hero-4e768156.jpg`), `public/sw.js` e `public/robots.txt`.
4. Envie para um diretório temporário de staging no mesmo filesystem (`<VHOST_ROOT>/horarios-backups/staging-...`) com manifesto `sha256sum` e publique na ordem segura:
   1. Imagens versionadas (`dist/og/natal-2026/*.jpg`) e `dist/og/.htaccess` (`0644` arquivos / `0755` diretórios).
   2. Três HTMLs de pacote (`dist/_pages/*.html`), preservando `dist/assets/*` intacto.
   3. Validação de `sha256sum -c` no servidor.
   4. Troca atômica (`mv -f` no mesmo filesystem) de `dist/.htaccess` e `horarios.fotosdenatal.com/.htaccess`.
   5. Troca atômica de `dist/index.html`, `dist/sw.js` e `dist/robots.txt`.
   6. Remoção do diretório temporário de staging (mantendo os backups `.tar.gz` intactos).

> **Regras proibidas**: nunca usar `rsync --delete`, nunca usar `chmod 777`, nunca publicar `node_modules`, `.git`, `.env` ou backups dentro do document root.

---

## 5. Estratégia B — Deploy Completo do `dist/` (Releases Futuros)

Quando a equivalência funcional com produção estiver comprovada (como na `main` após o merge dos PRs #1 e #2):

1. Execute o build completo (`npm run build`) e valide `npm run test:social` e `npx vitest run`.
2. Preserve os arquivos antigos de `dist/assets/` por uma janela de transição (evitando falhas para clientes com HTML em cache de navegador) ao copiar os novos assets versionados antes de trocar `index.html` e `_pages/*.html`.
3. Siga a mesma ordem atômica (assets/imagens → `_pages/*.html` → `.htaccess` → `index.html`/`sw.js`/`robots.txt`) e nunca remova imagens versionadas antigas em `dist/og/natal-2026/`.

---

## 6. Diretivas Opcionais no Painel Plesk (Nginx)

Em testes reais pós-deploy (`2026-12-02`), o Apache + `X-Accel-Redirect` já aplicou corretamente `Cache-Control: public, max-age=31536000, immutable` nos JPEGs e `no-cache, must-revalidate` nos HTMLs e em `sw.js`. Caso deseje também bloquear acesso externo direto a `/_pages/*.html` e adicionar cabeçalhos de segurança em arquivos servidos diretamente pelo Nginx, pode-se aplicar no painel **Plesk → Apache & nginx Settings → Additional nginx directives** (exclusivamente neste subdomínio):

```nginx
location ^~ /_pages/ {
    return 404;
}

location = /index.html {
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}
```

---

## 7. Homologação Obrigatória Pós-Deploy

Execute imediatamente após a troca atômica:

```bash
npm run check:social:production
```

Critérios mínimos de aprovação:
- `failed: 0` (66/66 checks `PASS`, incluindo SHA-256 byte a byte de todas as 4 artes + hero legado, HTTP 200/206 Range e HTTP 404 em imagem inexistente).
- HTTP `404` em `/horarios.png`, `/static/js/bundle.js`, `/static/css/main.css` e `/apple-touch-icon.png`.
- Navegação mobile e desktop nas 4 URLs sem novos erros de console, sem HTTP 500 e com disponibilidade da agenda carregando em tempo real (sem concluir reservas reais nem enviar mensagens).
- Em caso de qualquer falha, execute imediatamente [production-rollback.md](./production-rollback.md).
