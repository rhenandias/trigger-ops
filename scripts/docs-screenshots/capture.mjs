#!/usr/bin/env node
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { buildOverviewDiagramHtml, renderConnectorsInPage } from './diagram-template.mjs'
import {
  MOCK_AI_PROVIDERS,
  MOCK_AUTOMATIONS,
  MOCK_BRANDING,
  MOCK_CHANNELS,
  MOCK_CHANNEL_TYPES,
  MOCK_CREDENTIALS,
  MOCK_CREDENTIAL_TYPES,
  MOCK_EXECUTIONS,
  MOCK_EXECUTION_DETAIL,
  MOCK_GIT_PROVIDERS,
  MOCK_PLAYGROUND_EXECUTION,
  MOCK_PUBLIC_ARTIFACT,
  MOCK_REPOSITORIES,
  MOCK_REPOSITORY_METRICS,
  MOCK_USER,
} from './mock-data.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../..')
const FRONTEND_DIR = path.join(REPO_ROOT, 'apps/frontend')
const OUTPUT_DIR = path.join(REPO_ROOT, 'docs/images')
const VITE_PORT = Number(process.env.DOCS_VITE_PORT || 5179)
const BASE_URL = `http://127.0.0.1:${VITE_PORT}`

function resolveBrowserExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  }

  const home = process.env.HOME || ''
  const playwrightCacheDir = path.join(home, '.cache/ms-playwright')
  if (fs.existsSync(playwrightCacheDir)) {
    const entries = fs
      .readdirSync(playwrightCacheDir)
      .filter((name) => name.startsWith('chromium-'))
      .sort()
      .reverse()
    for (const dir of entries) {
      const candidate = path.join(playwrightCacheDir, dir, 'chrome-linux/chrome')
      if (fs.existsSync(candidate)) return candidate
    }
  }

  for (const bin of [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]) {
    if (fs.existsSync(bin)) return bin
  }

  throw new Error(
    'Nenhum binário Chromium/Chrome encontrado localmente. Defina PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ou instale Google Chrome / Chromium.',
  )
}

function paginate(items, searchParams, overrideTotal) {
  const page = Number(searchParams.get('page') || 1)
  const perPage = Number(searchParams.get('perPage') || searchParams.get('limit') || 25)
  const total = overrideTotal ?? items.length
  const slice = items.slice((page - 1) * perPage, page * perPage)
  return {
    items: slice,
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  }
}

async function setupApiMocks(page) {
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const apiPath = url.pathname.replace(/^\/api/, '')
    const method = req.method()

    const json = (body, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(body),
      })

    // Auth & Setup & Branding
    if (apiPath === '/health') {
      return json({ status: 'ok', database: 'up', timestamp: new Date().toISOString() })
    }
    if (apiPath === '/auth/setup-status') {
      return json({ needsSetup: false })
    }
    if (apiPath === '/auth/me') {
      return json(MOCK_USER)
    }
    if (apiPath === '/settings/branding') {
      return json(MOCK_BRANDING)
    }
    if (apiPath === '/settings/webhook-filter-presets') {
      return json([
        {
          id: 'gh-workflow-failed',
          title: 'GitHub Actions — Workflow com falha',
          description: 'Dispara apenas quando workflow_run.conclusion == failure',
          path: 'workflow_run.conclusion',
          equals: 'failure',
          isBuiltIn: true,
        },
      ])
    }

    // AI Providers
    if (apiPath === '/ai-providers' || apiPath === '/ai-providers/scan') {
      let list = [...MOCK_AI_PROVIDERS]
      const connType = url.searchParams.get('connectionType')
      if (connType) {
        list = list.filter((p) => p.connectionType === connType)
      }
      return json({
        ...paginate(list, url.searchParams),
        unfilteredTotal: MOCK_AI_PROVIDERS.length,
      })
    }

    // Credentials
    if (apiPath === '/credentials/types') {
      return json(MOCK_CREDENTIAL_TYPES)
    }
    if (apiPath === '/credentials') {
      let list = [...MOCK_CREDENTIALS]
      const type = url.searchParams.get('type')
      if (type) list = list.filter((c) => c.type === type)
      return json(paginate(list, url.searchParams))
    }

    // Channels
    if (apiPath === '/channels/types') {
      return json(MOCK_CHANNEL_TYPES)
    }
    if (apiPath === '/channels') {
      let list = [...MOCK_CHANNELS]
      const status = url.searchParams.get('status')
      if (status === 'ENABLED') list = list.filter((c) => c.isEnabled)
      return json(paginate(list, url.searchParams))
    }

    // Repositories & Metrics
    if (apiPath === '/repositories/provider-types') {
      return json([
        {
          type: 'GITHUB_APP',
          label: 'GitHub App',
          description: 'Integração oficial via GitHub App com tokens de curta duração.',
          gitHost: 'github.com',
        },
      ])
    }
    if (apiPath === '/repositories/providers') {
      return json(paginate(MOCK_GIT_PROVIDERS, url.searchParams))
    }
    if (apiPath === '/repositories') {
      const totalDiskBytes = MOCK_REPOSITORIES.reduce((acc, r) => acc + r.diskSizeBytes, 0)
      return json({
        ...paginate(MOCK_REPOSITORIES, url.searchParams),
        summary: {
          totalCount: MOCK_REPOSITORIES.length,
          readyCount: MOCK_REPOSITORIES.length,
          totalDiskBytes,
          baseDir: '/data/repos',
        },
      })
    }
    if (apiPath === '/repositories/metrics' || /^\/repositories\/[^/]+\/metrics$/.test(apiPath)) {
      return json(MOCK_REPOSITORY_METRICS)
    }

    // Automations
    if (apiPath === '/automations') {
      let list = [...MOCK_AUTOMATIONS]
      const status = url.searchParams.get('status')
      if (status === 'ENABLED') list = list.filter((a) => a.isEnabled)
      return json({
        ...paginate(list, url.searchParams),
        categories: ['CI/CD', 'Observabilidade', 'Infraestrutura', 'Banco de Dados', 'Segurança', 'Geral'],
      })
    }

    // Playground run & SSE stream
    if (apiPath === '/executions/playground' && method === 'POST') {
      return json({ executionId: MOCK_PLAYGROUND_EXECUTION.id, status: 'SUCCESS' })
    }
    if (/^\/executions\/[^/]+\/stream$/.test(apiPath)) {
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        body: 'data: {"event":"done"}\n\n',
      })
    }

    // Executions
    if (apiPath === '/executions') {
      let list = [...MOCK_EXECUTIONS]
      const isResolved = url.searchParams.get('isResolved')
      const statusParam = url.searchParams.get('status')
      if (statusParam) {
        const allowed = new Set(statusParam.split(','))
        list = list.filter((e) => allowed.has(e.status))
      }
      if (isResolved === 'false') {
        list = list.filter((e) => !e.isResolved)
        return json(paginate(list, url.searchParams, 2))
      }
      if (isResolved === 'true') {
        list = list.filter((e) => e.isResolved)
        return json(paginate(list, url.searchParams, 46))
      }
      return json(paginate(list, url.searchParams, 48))
    }
    if (apiPath === `/executions/${MOCK_PLAYGROUND_EXECUTION.id}`) {
      return json(MOCK_PLAYGROUND_EXECUTION)
    }
    if (/^\/executions\/[^/]+$/.test(apiPath)) {
      return json(MOCK_EXECUTION_DETAIL)
    }

    // Artifacts (private & public)
    if (apiPath === '/artifacts') {
      const isPublic = url.searchParams.get('isPublic')
      const total = isPublic === 'true' ? 18 : 24
      return json(paginate(MOCK_EXECUTION_DETAIL.artifacts, url.searchParams, total))
    }
    if (/^\/public\/artifacts\/[^/]+$/.test(apiPath)) {
      return json(MOCK_PUBLIC_ARTIFACT)
    }

    return json({})
  })
}

async function collapseSidebarIfExpanded(page) {
  const trigger = page.locator('[data-slot="sidebar-trigger"]').first()
  if (await trigger.isVisible()) {
    const sidebar = page.locator('[data-slot="sidebar"]').first()
    const state = await sidebar.getAttribute('data-state')
    if (state === 'expanded') {
      await trigger.click()
      await page.waitForTimeout(260)
    }
  }
}

async function expandSidebarIfCollapsed(page) {
  const trigger = page.locator('[data-slot="sidebar-trigger"]').first()
  if (await trigger.isVisible()) {
    const sidebar = page.locator('[data-slot="sidebar"]').first()
    const state = await sidebar.getAttribute('data-state')
    if (state === 'collapsed') {
      await trigger.click()
      await page.waitForTimeout(260)
    }
  }
}

const SHOTS = [
  {
    id: 'overview',
    filename: '00-architecture-overview.png',
    description: 'Diagrama de abertura — Arquitetura e fluxo de orquestração do Trigger Ops',
    viewport: { width: 1600, height: 890 },
    run: async (page) => {
      // Carrega a origem Vite para reaproveitar as fontes Geist Variable & Geist Mono
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
      const html = buildOverviewDiagramHtml(FRONTEND_DIR)
      await page.evaluate((markup) => {
        document.documentElement.classList.remove('dark')
        document.body.innerHTML = markup
      }, html)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(150)
      await renderConnectorsInPage(page)
      await page.waitForTimeout(150)
    },
  },
  {
    id: 'dashboard',
    filename: '01-dashboard.png',
    description: 'Dashboard (Visão Geral com menu expandido, KPIs e últimas execuções)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
      await expandSidebarIfCollapsed(page)
      await page.getByText('Diagnóstico de Falha no GitHub Actions').first().waitFor()
      await page.waitForTimeout(300)
    },
  },
  {
    id: 'automations',
    filename: '02-automations.png',
    description: 'Catálogo de Automações (modos IA e Script Bash, categorias e gatilhos)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/automations`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByText('Diagnóstico de Falha no GitHub Actions').first().waitFor()
      await page.waitForTimeout(250)
    },
  },
  {
    id: 'automation-prompt',
    filename: '03-automation-prompt.png',
    description: 'Modal de Automação — Aba Prompt (com backdrop-blur real)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/automations`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByRole('button', { name: 'Configurar' }).first().click()
      const dialog = page.locator('[data-slot="dialog-content"]').first()
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByRole('tab', { name: /Prompt/i }).click()
      await page.waitForTimeout(300)
    },
  },
  {
    id: 'automation-resources',
    filename: '04-automation-resources.png',
    description: 'Modal de Automação — Aba Recursos (vínculo de credenciais, canais e Git)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/automations`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByRole('button', { name: 'Configurar' }).first().click()
      const dialog = page.locator('[data-slot="dialog-content"]').first()
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByRole('tab', { name: 'Recursos' }).click()
      await page.waitForTimeout(300)
    },
  },
  {
    id: 'automation-triggers',
    filename: '05-automation-triggers.png',
    description: 'Modal de Automação — Aba Gatilhos (Webhook autenticado e filtro JSON ativo)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/automations`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByRole('button', { name: 'Configurar' }).first().click()
      const dialog = page.locator('[data-slot="dialog-content"]').first()
      await dialog.waitFor({ state: 'visible' })
      await dialog.getByRole('tab', { name: 'Gatilhos' }).click()
      await page.waitForTimeout(200)
      await page.evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('input'))
        for (const inp of inputs) {
          if (inp.value.includes('/api/webhooks/')) {
            inp.value = 'https://automacoes.seudominio.com/api/webhooks/github-workflow-failure'
          }
        }
      })
      await page.waitForTimeout(150)
    },
  },
  {
    id: 'playground',
    filename: '06-playground.png',
    description: 'Playground — Execução volátil com diagnóstico PostgreSQL Read-Only',
    run: async (page) => {
      await page.addInitScript(() => {
        localStorage.setItem(
          'trigger_ops_playground_draft_v1',
          JSON.stringify({
            title: 'Auditoria Expressa de Conexões & Locks PostgreSQL',
            executionMode: 'AI_PROMPT',
            scriptContent: '',
            promptTemplate:
              'Conecte na réplica de leitura do PostgreSQL (checkout_prod) via túnel SSH e verifique:\n\n1. Volume atual de conexões ativas, idle in transaction e presença de locks bloqueantes.\n2. Taxa de cache hit ratio dos shared buffers.\n3. As 2 queries com maior latência p95 em pg_stat_statements acompanhadas de sugestão objetiva de índice.',
            timeoutSec: '300',
            aiProviderId: 'prov-agy',
            aiModel: 'gemini-4-neon-medium',
            aiEffort: 'medium',
            credentialIds: ['cred-pg-analytics', 'cred-ssh-bastion'],
            tagFilters: [],
            channelIds: [],
            repositoryAccessMode: 'SELECTED',
            defaultRepositoryPermission: 'READ_ONLY',
            repositoryBindings: { 'repo-01': 'READ_ONLY' },
            attachments: [],
            artifactsEnabled: true,
            artifactsPublicByDefault: false,
            webhookPayloadText: '',
            customArgs: [],
          }),
        )
      })
      await page.goto(`${BASE_URL}/playground`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByRole('button', { name: /Executar agora/i }).click()
      await page.getByText('Saúde do Pool & Queries Ativas').first().waitFor({ timeout: 8000 })
      await page.waitForTimeout(350)
    },
  },
  {
    id: 'executions',
    filename: '07-executions.png',
    description: 'Histórico de Execuções (status Sucesso, Alerta e Falha, gatilhos e artefatos)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/executions`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByText('Diagnóstico de Falha no GitHub Actions').first().waitFor()
      await page.waitForTimeout(250)
    },
  },
  {
    id: 'execution-detail',
    filename: '08-execution-detail.png',
    description: 'Detalhes da Execução — Diagnóstico de causa raiz renderizado em Markdown',
    run: async (page) => {
      await page.goto(`${BASE_URL}/executions/94a4fd3b-4de8-43f3-95a9-e060afd8a5e3`, {
        waitUntil: 'networkidle',
      })
      await collapseSidebarIfExpanded(page)
      await page.getByText('Falha no Pipeline de Homologação').first().waitFor()
      await page.waitForTimeout(300)
    },
  },
  {
    id: 'public-artifact',
    filename: '09-public-artifact.png',
    description: 'Artefato Público Compartilhável (/p/artifacts/:token)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/p/artifacts/relatorio-rum-storefront-7d`, {
        waitUntil: 'networkidle',
      })
      await page.getByText('Auditoria Datadog RUM — Storefront Web').first().waitFor()
      await page.waitForTimeout(300)
    },
  },
  {
    id: 'credentials',
    filename: '10-credentials.png',
    description: 'Hub de Credenciais (PostgreSQL Read-Only + SSH, Datadog, Grafana, AWS, etc.)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/credentials`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByText('PostgreSQL Réplica Leitura').first().waitFor()
      await page.waitForTimeout(250)
    },
  },
  {
    id: 'credentials-catalog',
    filename: '11-credentials-catalog.png',
    description: 'Modal Catálogo de Integrações do Cofre (com backdrop-blur real)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/credentials`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByRole('button', { name: /Nova Credencial/i }).click()
      await page.getByText('Catálogo de Integrações').first().waitFor()
      await page.waitForTimeout(300)
    },
  },
  {
    id: 'repositories',
    filename: '12-repositories.png',
    description: 'Repositórios de Código clonados via GitHub App',
    run: async (page) => {
      await page.goto(`${BASE_URL}/repositories`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByText('acme-cloud/checkout-api').first().waitFor()
      await page.waitForTimeout(250)
    },
  },
  {
    id: 'repository-metrics',
    filename: '13-repository-metrics.png',
    description: 'Métricas Gerais dos Repositórios (Evolução de Commits, Horários e Heatmap)',
    viewport: { width: 1600, height: 1100 },
    run: async (page) => {
      await page.goto(`${BASE_URL}/repositories/metrics`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      const chartHeading = page.getByText('Evolução de Commits no Tempo').first()
      await chartHeading.waitFor()
      await page.evaluate(() => {
        const headings = Array.from(document.querySelectorAll('*')).filter(
          (el) => el.textContent?.trim() === 'Evolução de Commits no Tempo',
        )
        const card = headings[0]?.closest('[data-slot="card"]') || headings[0]
        if (card) {
          card.scrollIntoView({ block: 'start' })
          window.scrollBy(0, -16)
        }
      })
      await page.waitForTimeout(500)
    },
  },
  {
    id: 'providers',
    filename: '14-providers.png',
    description: 'Provedores de IA (Agentes Binários CLI + Conectores diretos via API Key)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/providers`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByText('Antigravity CLI (agy)').first().waitFor()
      await page.waitForTimeout(250)
    },
  },
  {
    id: 'channels',
    filename: '15-channels.png',
    description: 'Canais de Notificação (Microsoft Teams, E-mail SMTP e Webhook Genérico)',
    run: async (page) => {
      await page.goto(`${BASE_URL}/channels`, { waitUntil: 'networkidle' })
      await collapseSidebarIfExpanded(page)
      await page.getByText('Microsoft Teams — Esquadrão SRE & Plantão').first().waitFor()
      await page.waitForTimeout(250)
    },
  },
]

async function waitForServer(url, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // aguardando Vite iniciar
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Servidor Vite não respondeu em ${url} após ${timeoutMs}ms.`)
}

function startViteServer() {
  const viteBin = path.join(FRONTEND_DIR, 'node_modules/.bin/vite')
  const child = spawn(
    viteBin,
    ['--host', '127.0.0.1', '--port', String(VITE_PORT), '--strictPort'],
    {
      cwd: FRONTEND_DIR,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, BROWSER: 'none' },
    },
  )
  child.unref()
  return child
}

async function main() {
  const rawArgs = process.argv.slice(2)
  if (rawArgs.includes('--list') || rawArgs.includes('-l')) {
    console.log('Capturas disponíveis:\n')
    for (const s of SHOTS) {
      console.log(`  ${s.id.padEnd(22)} -> docs/images/${s.filename} (${s.description})`)
    }
    return
  }

  const filterTokens = rawArgs
    .flatMap((arg) => (arg.startsWith('--only=') ? arg.slice(7).split(',') : [arg]))
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && !s.startsWith('--'))

  const selectedShots =
    filterTokens.length === 0
      ? SHOTS
      : SHOTS.filter((s) =>
          filterTokens.some(
            (tok) => s.id.toLowerCase().includes(tok) || s.filename.toLowerCase().includes(tok),
          ),
        )

  if (selectedShots.length === 0) {
    console.error(`Nenhuma captura corresponde ao filtro: ${filterTokens.join(', ')}`)
    console.error('Use --list para ver os identificadores disponíveis.')
    process.exit(1)
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true })
  const executablePath = resolveBrowserExecutable()
  console.log(`Usando Chromium local: ${executablePath}`)
  console.log(`Iniciando frontend Vite temporário em ${BASE_URL}...`)

  const viteProc = startViteServer()
  let browser

  try {
    await waitForServer(BASE_URL)
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--font-render-hinting=none', '--disable-gpu-vsync'],
    })

    for (const shot of selectedShots) {
      const context = await browser.newContext({
        viewport: shot.viewport || { width: 1600, height: 940 },
        deviceScaleFactor: 2,
        locale: 'pt-BR',
        timezoneId: 'America/Sao_Paulo',
        colorScheme: 'light',
      })

      await context.addInitScript(() => {
        localStorage.setItem('trigger_ops_access_token', 'demo-jwt-token-local-docs')
        localStorage.setItem('trigger_ops_theme', 'light')
      })

      const page = await context.newPage()
      await setupApiMocks(page)

      process.stdout.write(`Capturando [${shot.id}] -> docs/images/${shot.filename} ... `)
      await shot.run(page)
      const destPath = path.join(OUTPUT_DIR, shot.filename)
      await page.screenshot({ path: destPath, type: 'png' })
      console.log('OK')

      await context.close()
    }

    console.log(`\nConcluído: ${selectedShots.length} imagem(ns) salva(s) em docs/images/.`)
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    try {
      if (viteProc.pid) process.kill(-viteProc.pid, 'SIGTERM')
    } catch {
      viteProc.kill('SIGTERM')
    }
  }
}

main().catch((err) => {
  console.error('\nErro ao gerar capturas:', err)
  process.exit(1)
})
