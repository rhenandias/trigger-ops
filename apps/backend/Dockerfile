# ==============================================================================
# Stage 0: Base compartilhada (Node 22 + CLIs de Infraestrutura + Python3 PTY)
# ==============================================================================
FROM node:22-bookworm-slim AS base

WORKDIR /app

# Ferramentas base + Python 3 (bridge PTY) + SSH + GitHub CLI + PostgreSQL Client (PGDG) + jq + tar/gzip
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash \
    ca-certificates \
    curl \
    git \
    gnupg \
    gzip \
    jq \
    openssh-client \
    poppler-utils \
    python3 \
    python3-matplotlib \
    python3-pil \
    fonts-dejavu-core \
    tar \
    unzip \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
       -o /usr/share/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
       > /etc/apt/sources.list.d/github-cli.list \
    && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
       | gpg --dearmor -o /usr/share/keyrings/postgresql-archive-keyring.gpg \
    && chmod go+r /usr/share/keyrings/postgresql-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/postgresql-archive-keyring.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
       > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update && apt-get install -y --no-install-recommends gh postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# AWS CLI v2 (detecção automática de arquitetura amd64/arm64)
RUN ARCH=$(uname -m) && \
    curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-${ARCH}.zip" -o /tmp/awscliv2.zip && \
    unzip -q /tmp/awscliv2.zip -d /tmp && \
    /tmp/aws/install && \
    rm -rf /tmp/aws /tmp/awscliv2.zip

# Supabase CLI (via npm global da imagem)
RUN npm install -g supabase && npm cache clean --force

# Ambiente isolado e persistente para CLIs de IA instalados via UI (/home/node = volume ai_home)
ENV HOME=/home/node
ENV NPM_CONFIG_PREFIX=/home/node/.local
ENV PATH="/home/node/.local/bin:${PATH}"

RUN mkdir -p /home/node/.local/bin /home/node/.cache /tmp/runs /data/repos /data/artifacts/_attachments \
    && chmod 1777 /tmp/runs \
    && chown -R node:node /home/node /data/repos /data/artifacts /app

# ==============================================================================
# Stage 1: Builder (também usado no docker-compose.dev.yml com hot reload)
# ==============================================================================
FROM base AS builder

COPY --chown=node:node package.json package-lock.json* ./
RUN npm ci

COPY --chown=node:node tsconfig*.json nest-cli.json ./
COPY --chown=node:node src ./src

RUN npm run build && chown -R node:node /app /home/node /data/repos /data/artifacts

USER node

# ==============================================================================
# Stage 2: Runner de Produção (API & Worker)
# ==============================================================================
FROM base AS runner

ENV NODE_ENV=production

COPY --chown=node:node package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder --chown=node:node /app/dist ./dist

RUN chown -R node:node /app /home/node /data/repos /data/artifacts

USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
