# Geração Local de Capturas da Documentação

Utilitário **exclusivamente local** (sem integração com CI/CD ou GitHub Actions) para gerar e atualizar os screenshots de `docs/images/` usados no `README.md`.

O script sobe temporariamente apenas o Vite (`apps/frontend`) em porta dedicada (`5179`), intercepta as chamadas `/api/*` via Playwright (Chromium) com dados fictícios de `mock-data.mjs` e captura imagens Retina (`2x`) com renderização fiel de `backdrop-filter: blur(...)` nos modais.

## Pré-requisitos (uma única vez na máquina local)

1. Dependências do frontend instaladas (`cd apps/frontend && npm install`).
2. Dependência local do gerador instalada:

```bash
cd scripts/docs-screenshots
npm install
```

*(O script reutiliza automaticamente o Google Chrome ou Chromium já instalado na máquina local, sem baixar navegadores extras.)*

## Como usar localmente

### Gerar todas as capturas

```bash
node scripts/docs-screenshots/capture.mjs
```

### Listar identificadores de telas disponíveis

```bash
node scripts/docs-screenshots/capture.mjs --list
```

### Atualizar apenas telas específicas após mudanças de UI

Passe um ou mais nomes (ou trechos do ID) como argumento:

```bash
# Exemplo: regerar apenas o diagrama de arquitetura de abertura
node scripts/docs-screenshots/capture.mjs overview

# Exemplo: regerar apenas Automações e Playground
node scripts/docs-screenshots/capture.mjs automations playground

# Exemplo: regerar apenas os modais de Credenciais
node scripts/docs-screenshots/capture.mjs credentials
```
