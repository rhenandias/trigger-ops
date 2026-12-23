# Trigger Ops

[![Licença: MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-blue.svg)](LICENSE)

Plataforma *self-hosted* e autocontida para **orquestração de automações, scripts e agentes de IA orientados a gatilhos** (execução manual, agendamentos Cron e Webhooks), com cofre criptografado de credenciais, gestão de repositórios de código, geração de artefatos e roteamento multicanal de notificações.

Projetada para subir com um único `docker compose up -d`, sem acoplamento com diretórios do sistema operacional hospedeiro e sem dependência de provedores específicos de CI/CD ou infraestrutura.

![Arquitetura de Orquestração do Trigger Ops](docs/images/00-architecture-overview.png)

---

## Principais Recursos

- **Provedores de IA Autocontidos (`/providers`):**
  - Suporte integrado aos CLIs **Antigravity (`agy`)**, **Claude Code (`claude`)** e **OpenAI Codex (`codex`)**.
  - Instalação e atualização em **1 clique** diretamente pela interface web, persistindo binários e sessões em volume isolado (`ai_home`).
  - **Mini-terminal interativo (`xterm.js` + PTY)** integrado ao painel para autenticação OAuth, SSO corporativo, seleção de projetos e Device Auth sem precisar acessar o container via terminal.
- **Automações Flexíveis (`/automations`):**
  - **Prompt de IA (`AI_PROMPT`):** instruções em linguagem natural enriquecidas automaticamente pelo **Modelo Global de Prompt**, injetando contexto seguro das credenciais, repositórios e canais vinculados.
  - **Script Bash (`SCRIPT_ONLY`):** execução direta de scripts em ambiente isolado com ferramentas de infraestrutura pré-instaladas (`bash`, `ssh`, `git`, `gh`, `aws`, `supabase`, `curl`, `jq`, `python3`).
  - **Modo Híbrido (`HYBRID_SCRIPT_THEN_AI`):** pré-coleta determinística via script seguida de análise pela IA (suportado via API).
- **Três Modos de Disparo:**
  - **Manual:** execução sob demanda pela interface ou API REST com acompanhamento em tempo real.
  - **Cron:** agendador periódico com suporte a fuso horário e construtor visual de recorrência.
  - **Webhooks (`/api/webhooks/:slug`):** endpoints dedicados com autenticação por segredo (`X-Webhook-Secret`, `Bearer`, query param ou assinatura HMAC `X-Hub-Signature-256`) e filtros JSON determinísticos para descartar eventos irrelevantes sem consumir tokens.
- **Cofre de Credenciais (`/credentials`):**
  - Criptografia em repouso (**AES-256-GCM**) no PostgreSQL e injeção efêmera apenas durante a execução (`/tmp/runs/<id>`), com limpeza imediata ao término e mascaramento automático (`[REDACTED]`) nos logs.
  - Conectores nativos com teste de conectividade: **SSH** (geração automática de `ssh_config`), **AWS CLI**, **Supabase CLI**, **GitHub CLI**, **Uptime Kuma**, **Portainer API**, **n8n API**, **Datadog API**, **Grafana API** e **Variáveis Customizadas (`CUSTOM_ENV`)**.
- **Repositórios de Código (`/repositories`):**
  - Integração via **GitHub App** para descoberta, clonagem e sincronização de repositórios privados ou públicos.
  - Vínculo granular por automação com controle de permissão (`READ_ONLY` ou `READ_WRITE`) em worktrees/diretórios isolados.
- **Artefatos de Execução (`/artifacts`):**
  - Captura de relatórios, diagnósticos e documentos Markdown gerados pelas execuções, com controle de visibilidade (privado ou link público compartilhável em `/p/artifacts/:token`).
- **Canais de Notificação (`/channels`):**
  - Entrega automática de resultados com regras de disparo (`ALWAYS`, `ON_ALERT`, `ON_FAILURE`, `ON_SUCCESS`), histórico de entregas e reenvio manual.
  - Adaptadores integrados para **Microsoft Teams** (Adaptive Cards / Workflows e JSON customizado), **SMTP (E-mail)** e **Webhook Genérico**.
- **Segurança, RBAC e Automação via API (`/settings`):**
  - Perfis de acesso (`ADMIN`, `OPERATOR`, `VIEWER`), autenticação JWT na interface web e **API Keys** (`trg_live_...`) com escopos para integração externa.
  - Documentação interativa **OpenAPI / Swagger** em `/api/docs` (JSON em `/api/docs-json`).

---

## Tour Visual da Plataforma

### Visão Geral (`/`)
Painel operacional consolidado com indicadores de automações ativas, cofre de credenciais, repositórios sincronizados, provedores autenticados, artefatos gerados, pendências de resolução e últimas execuções em tempo real.

![Visão Geral — Dashboard do Trigger Ops](docs/images/01-dashboard.png)

### Automações & Gatilhos (`/automations`)
Catálogo centralizado combinando agentes orientados por prompt de IA e scripts Bash puros, com execução manual em 1 clique, agendamentos Cron e Webhooks autenticados com filtro JSON determinístico (descartando eventos irrelevantes sem consumir tokens).

![Catálogo de Automações](docs/images/02-automations.png)

| Instruções do Agente (Aba Prompt) | Vínculo Granular de Recursos |
| :---: | :---: |
| ![Modal de Automação — Prompt](docs/images/03-automation-prompt.png) | ![Modal de Automação — Recursos](docs/images/04-automation-resources.png) |

![Modal de Automação — Gatilhos e Filtro Determinístico de Webhook](docs/images/05-automation-triggers.png)

### Playground Interativo (`/playground`)
Ambiente para prototipar e executar tarefas voláteis sob demanda conectando credenciais do cofre e repositórios locais, com streaming de logs, resposta formatada em Markdown e opção de promover o rascunho para uma automação permanente.

![Playground de Execução Volátil](docs/images/06-playground.png)

### Histórico de Execuções & Artefatos Compartilháveis (`/executions` e `/artifacts`)
Rastreabilidade completa por gatilho, status (`Sucesso`, `Alerta`, `Falha`), estado de resolução operacional, consumo de tokens, entregas em canais e relatórios técnicos exportáveis ou publicáveis via link seguro (`/p/artifacts/:token`).

![Detalhes da Execução e Diagnóstico de Causa Raiz](docs/images/08-execution-detail.png)

| Histórico Consolidado de Execuções | Artefato Público Compartilhável |
| :---: | :---: |
| ![Histórico de Execuções](docs/images/07-executions.png) | ![Artefato Público em Markdown](docs/images/09-public-artifact.png) |

### Cofre de Credenciais (`/credentials`)
Armazenamento criptografado em repouso (**AES-256-GCM**) com teste ativo de conectividade e injeção efêmera isolada por execução (incluindo sessões PostgreSQL bloqueadas em modo `Read-Only` e suporte a túnel SSH).

![Hub de Credenciais](docs/images/10-credentials.png)

![Catálogo de Integrações Nativas](docs/images/11-credentials-catalog.png)

### Repositórios de Código & Métricas de Engenharia (`/repositories`)
Sincronização local via GitHub App para inspeção segura em *worktrees* pelos agentes, acompanhada de painel analítico consolidado de commits, PRs, distribuição horária e mapa de calor.

![Repositórios Clonados](docs/images/12-repositories.png)

![Métricas Gerais de Commits e Mapa de Calor](docs/images/13-repository-metrics.png)

### Provedores de IA & Canais de Notificação (`/providers` e `/channels`)
Gestão unificada tanto de agentes binários CLI autenticados no container (`agy`, `claude`, `codex`) quanto de conexões diretas via API Key, além de roteamento de alertas para Microsoft Teams, E-mail (SMTP) e Webhooks externos.

| Provedores de IA (CLI & API Keys) | Canais de Notificação |
| :---: | :---: |
| ![Provedores de IA](docs/images/14-providers.png) | ![Canais de Notificação](docs/images/15-channels.png) |

---

## Arquitetura da Stack

A aplicação executa inteiramente em containers coordenados pelo `docker-compose.yml`:

| Serviço | Tecnologia | Função |
| :--- | :--- | :--- |
| `web` | React 19 + Vite + Tailwind + Shadcn/UI (Nginx) | Interface SPA e proxy reverso interno para `/api/*` (incluindo streaming SSE). |
| `api` | NestJS + TypeORM | API REST, autenticação, gestão de estado, receptor de webhooks, SSE e sessões PTY de configuração dos CLIs. |
| `worker` | NestJS + BullMQ + CLIs | Processamento assíncrono das automações, agendamentos Cron, sincronização Git, injeção efêmera de credenciais e envio de notificações. |
| `postgres` | PostgreSQL 16 | Persistência relacional e cofre criptografado (migrations aplicadas automaticamente na subida). |
| `redis` | Redis 7 | Filas de execução BullMQ, jobs agendados e barramento pub/sub para logs em tempo real. |

### Volumes Persistentes
- `pg_data`: dados do PostgreSQL.
- `redis_data`: persistência AOF do Redis.
- `repos_data`: clones locais dos repositórios gerenciados (`/data/repos`).
- `ai_home`: binários e credenciais autenticadas dos CLIs de IA (`/home/node`), compartilhado entre `api` e `worker`.

---

## Como Executar

### Pré-requisitos
- **Docker** (24+) e **Docker Compose** (v2+).

### 1. Configurar variáveis de ambiente
```bash
cp .env.example .env
```

Edite o arquivo `.env` definindo senhas fortes para banco/fila e chaves criptográficas exclusivas:
```bash
# Exemplo para gerar JWT_SECRET e APP_ENCRYPTION_KEY (64 caracteres hex / 32 bytes):
openssl rand -hex 32
```

Principais variáveis do `.env`:

| Variável | Descrição |
| :--- | :--- |
| `APP_URL` | URL pública base da aplicação (ex.: `http://localhost:8080` ou `https://automacoes.seudominio.com`). Usada em links de notificações e artefatos. |
| `WEB_PORT` | Porta HTTP exposta no host pelo container `web` (padrão: `8080`). |
| `TZ` | Fuso horário padrão do ambiente e agendamentos (padrão: `America/Sao_Paulo`). |
| `JWT_SECRET` | Segredo usado para assinar tokens de sessão web. |
| `APP_ENCRYPTION_KEY` | Chave mestra (recomendado 64 caracteres hex) para criptografia AES-256-GCM do cofre de credenciais. **Guarde em local seguro.** |
| `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` | *(Opcional)* Cria o administrador automaticamente na primeira subida. Se deixado em branco, o primeiro acesso abrirá o assistente `/setup`. |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | Credenciais do banco PostgreSQL interno da stack. |
| `REDIS_PASSWORD` | Senha da instância Redis interna da stack. |

### 2. Subir a aplicação
```bash
docker compose up -d --build
```

### 3. Primeiros passos na interface
1. Acesse `http://localhost:8080` (ou o domínio configurado no seu proxy reverso apontando para a porta `WEB_PORT`).
2. Conclua a criação da conta administradora em `/setup` (caso não tenha definido `INITIAL_ADMIN_*` no `.env`).
3. Acesse **Provedores de IA (`/providers`)**, clique em **Instalar** nos agentes que desejar utilizar (`agy`, `claude` ou `codex`) e, em seguida, clique em **Autenticar** para conectar sua conta pelo mini-terminal interativo.
4. Cadastre suas integrações em **Hub de Credenciais (`/credentials`)**, configure **Canais (`/channels`)** se desejar alertas externos e crie sua primeira automação em **Automações (`/automations`)**.

---

## Ambiente de Desenvolvimento (Hot Reload)

Para desenvolver localmente com recarregamento automático tanto no backend (NestJS watch) quanto no frontend (Vite HMR):

```bash
cp .env.example .env
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

- **Interface Web (Vite HMR):** `http://localhost:8080`
- **Swagger / OpenAPI:** `http://localhost:8080/api/docs`
- **Healthcheck da API:** `http://localhost:8080/api/health`

### Atualizar Capturas da Documentação (Uso Local)

As imagens em `docs/images/` são geradas localmente via Playwright/Chromium usando dados fictícios determinísticos (sem tocar no banco local e sem integração com pipelines de CI):

```bash
# Instalar dependência local do gerador (uma única vez)
cd scripts/docs-screenshots && npm install && cd ../..

# Regerar todas as capturas
node scripts/docs-screenshots/capture.mjs

# Ou atualizar apenas telas específicas após mudanças de interface (use --list para ver os IDs)
node scripts/docs-screenshots/capture.mjs automations playground
```

---

## Estrutura do Monorepo

```text
trigger-ops/
├── apps/
│   ├── backend/               # API REST + Worker BullMQ (NestJS, TypeORM, PostgreSQL, Redis)
│   └── frontend/              # SPA Web (React 19, Vite, Tailwind CSS, Shadcn/UI, xterm.js)
├── docs/
│   └── images/                # Capturas de tela utilizadas na documentação
├── scripts/
│   └── docs-screenshots/      # Gerador local de screenshots com mocks fictícios (Playwright)
├── docker-compose.yml         # Stack completa autocontida para execução local ou produção
├── docker-compose.dev.yml     # Override para desenvolvimento com Hot Reload
├── LICENSE                    # Licença MIT
└── .env.example               # Modelo de configuração de ambiente
```

---

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [LICENSE](LICENSE) para mais informações.
