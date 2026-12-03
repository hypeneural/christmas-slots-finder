# Procedimento de Rollback em Produção — `horarios.fotosdenatal.com`

Este guia define a restauração imediata de `https://horarios.fotosdenatal.com` caso qualquer verificação pós-deploy detecte regressão.

---

## 1. Gatilhos de Rollback Imediato

Execute o rollback imediatamente diante de qualquer um dos cenários abaixo:
- Erro HTTP `500` em qualquer rota.
- Indisponibilidade ou falha de carregamento da agenda / API do CRM.
- Quebra de rotas (`/`, `/ho-ho-ho`, `/entao-e-natal`, `/boas-festas` ou fallback SPA).
- Novo erro crítico de JavaScript no console ou asset JS/CSS inexistente.
- Alteração indevida no número de WhatsApp dos horários (`5548996425287`) ou na disponibilidade.
- Falha grave em mobile ou falha nas regras de rewrite do `.htaccess`.

---

## 2. Backups Verificados de `2026-12-02`

### Backup mais recente (pré-fix `sw.js` e sincronização de bundles `main` — `23:08`)
- **Arquivo de backup**: `<VHOST_ROOT>/horarios-backups/horarios-pre-sw-fix-20261202-230814.tar.gz`
  - Permissão: `0600` (fora do document root público)
  - Tamanho: `1.932.152 bytes` (38 entradas: `dist/` completo pós-deploy social + `.htaccess` pai)
  - SHA-256: `f63d468242c696472a2f4a06e0c11d980c4502a946626cc972a061089df0c885`
- **Manifesto**: `<VHOST_ROOT>/horarios-backups/horarios-pre-sw-fix-20261202-230814.manifest.txt` (`0600`, SHA-256 `b0122272a4e7204f47f0d236142aad60c5610328838ce3e45b6ab6bdaf99aeb1`)

### Backup baseline original (pré-deploy social — `18:30`)
- **Arquivo de backup**: `<VHOST_ROOT>/horarios-backups/horarios-pre-social-preview-20261202-183025.tar.gz`
  - Permissão: `0600` (fora do document root público)
  - Tamanho: `709.008 bytes` (25 entradas: `horarios.fotosdenatal.com/dist/` completo + `horarios.fotosdenatal.com/.htaccess`)
  - SHA-256: `2d5e4ab9b823942d5791e035aed0c5dd2a6a1b47e7f6394130d759695c9c668a`
- **Manifesto de permissões e hashes**: `<VHOST_ROOT>/horarios-backups/horarios-pre-social-preview-20261202-183025.manifest.txt`
  - Permissão: `0600`
  - SHA-256: `7a889867f1ab40f13bb888dcd649e45157adb7bda7799d1785442b3a3688e634`
- **Versão restaurada**: Baseline anterior de 11/11/2026 (`PR #1` `9585e209` sobre `main` `56f82a66`, com `index-BqlUJX2h.js` e WhatsApp fixo `5548996425287`).

---

## 3. Comandos Exatos de Rollback

```bash
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes <SSH_USER>@<SSH_HOST> 'bash -s' <<'EOF'
set -euo pipefail
cd "<VHOST_ROOT>"

ARCHIVE="horarios-backups/horarios-pre-social-preview-20261202-183025.tar.gz"
EXPECTED_SHA="2d5e4ab9b823942d5791e035aed0c5dd2a6a1b47e7f6394130d759695c9c668a"

# 1. Validar integridade do backup antes de restaurar
echo "${EXPECTED_SHA}  ${ARCHIVE}" | sha256sum -c -
tar -tzf "$ARCHIVE" >/dev/null

# 2. Remover artefatos adicionados pelo deploy social (sem tocar em dist/assets)
rm -rf horarios.fotosdenatal.com/dist/_pages \
       horarios.fotosdenatal.com/dist/og \
       horarios.fotosdenatal.com/dist/.htaccess

# 3. Restaurar arquivos e permissoes originais de dist/ e .htaccess pai
tar -xzpf "$ARCHIVE"

# 4. Conferir restauracao dos arquivos criticos
sha256sum horarios.fotosdenatal.com/dist/index.html \
          horarios.fotosdenatal.com/.htaccess \
          horarios.fotosdenatal.com/dist/sw.js
EOF
```

Hashes esperados após o rollback:
- `horarios.fotosdenatal.com/dist/index.html`: `0f1f5cb81d9e41fd54ff55a036582094fdfde70c9d83a533d7acfa78ff8f7f53`
- `horarios.fotosdenatal.com/.htaccess`: `fe4b508e0b2fe7e9dba572c83fd1130320a01c916e014b91008c61186ffba1ba`
- `horarios.fotosdenatal.com/dist/sw.js`: `d67e8c34298039dcffb2e0aa17f43749e1f461f3d6abd10399b529e56229c5ee`

---

## 4. Validação Pós-Rollback

1. Confirmar `HTTP 200` em `/`, `/ho-ho-ho`, `/entao-e-natal`, `/boas-festas` sem erros `500` em `logs/horarios.fotosdenatal.com/error_log`.
2. Confirmar que `index.html` voltou a referenciar `/assets/index-BqlUJX2h.js` e `/assets/index-DLsYrSzu.css`.
3. Abrir a aplicação em navegador mobile e desktop, validar carregamento dos 3 pacotes e disponibilidade de horários sem criar reservas reais.
4. Investigar a causa-raiz antes de qualquer nova tentativa de publicação.
