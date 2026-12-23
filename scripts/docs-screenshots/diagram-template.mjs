import fs from 'node:fs'
import path from 'node:path'

function readSvgDataUri(assetsDir, relativePath) {
  const fullPath = path.join(assetsDir, relativePath)
  const raw = fs.readFileSync(fullPath)
  return `data:image/svg+xml;base64,${raw.toString('base64')}`
}

export function buildOverviewDiagramHtml(frontendDir) {
  const assetsDir = path.join(frontendDir, 'src/assets')
  const logos = {
    triggerOps: readSvgDataUri(assetsDir, 'trigger-ops-logo-square.svg'),
    github: readSvgDataUri(assetsDir, 'integrations/github.svg'),
    postgresql: readSvgDataUri(assetsDir, 'integrations/postgresql.svg'),
    aws: readSvgDataUri(assetsDir, 'integrations/aws.svg'),
    supabase: readSvgDataUri(assetsDir, 'integrations/supabase.svg'),
    portainer: readSvgDataUri(assetsDir, 'integrations/portainer.svg'),
    datadog: readSvgDataUri(assetsDir, 'integrations/datadog.svg'),
    grafana: readSvgDataUri(assetsDir, 'integrations/grafana.svg'),
    uptimeKuma: readSvgDataUri(assetsDir, 'integrations/uptime-kuma.svg'),
    n8n: readSvgDataUri(assetsDir, 'integrations/n8n.svg'),
    teams: readSvgDataUri(assetsDir, 'integrations/microsoft-teams.svg'),
    gemini: readSvgDataUri(assetsDir, 'integrations/google-gemini.svg'),
    claude: readSvgDataUri(assetsDir, 'integrations/claude-ai.svg'),
    openai: readSvgDataUri(assetsDir, 'integrations/openai.svg'),
    deepseek: readSvgDataUri(assetsDir, 'integrations/deepseek.svg'),
  }

  return `
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 1600px;
      height: 890px;
      overflow: hidden;
      background: #ffffff;
      color: #09090b;
      font-family: 'Geist Variable', 'Geist', -apple-system, BlinkMacSystemFont, sans-serif;
      -webkit-font-smoothing: antialiased;
    }

    .canvas {
      position: relative;
      width: 1600px;
      height: 890px;
      padding: 26px 46px 28px;
      display: flex;
      flex-direction: column;
      background-color: #fafafa;
      background-image:
        radial-gradient(circle at 50% 52%, rgba(99, 102, 241, 0.055), transparent 56%),
        radial-gradient(#d4d4d8 1px, transparent 1px);
      background-size: 100% 100%, 22px 22px;
      border: 1px solid #e4e4e7;
    }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      margin-bottom: 22px;
      padding-bottom: 16px;
      border-bottom: 1px solid #e4e4e7;
      z-index: 2;
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 13px;
    }

    .header-logo {
      width: 36px;
      height: 36px;
      border-radius: 9px;
      flex-shrink: 0;
    }

    .header-title {
      font-size: 20px;
      font-weight: 650;
      letter-spacing: -0.02em;
      color: #09090b;
      margin: 0;
    }

    .header-subtitle {
      font-size: 13.5px;
      color: #52525b;
      margin: 2px 0 0;
    }

    .header-steps {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .step-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 13px;
      border-radius: 999px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      font-size: 12px;
      font-weight: 550;
      color: #27272a;
      white-space: nowrap;
      box-shadow: 0 1px 2px rgba(0,0,0,0.03);
    }

    .step-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #18181b;
      color: #ffffff;
      font-size: 10.5px;
      font-weight: 700;
    }

    .stage {
      position: relative;
      flex: 1;
      display: grid;
      grid-template-columns: 322px 582px 334px;
      justify-content: space-between;
      align-items: center;
      z-index: 2;
    }

    .col-center {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 54px;
    }

    .col-right {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 28px;
    }

    .node-card {
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 16px;
      padding: 18px 20px;
      box-shadow:
        0 6px 18px -6px rgba(9, 9, 11, 0.06),
        0 1px 3px rgba(9, 9, 11, 0.04);
      position: relative;
    }

    .node-card.core-card {
      border: 1.5px solid #18181b;
      box-shadow:
        0 16px 36px -12px rgba(9, 9, 11, 0.14),
        0 0 0 5px rgba(24, 24, 27, 0.045);
      padding: 20px 22px;
    }

    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 6px;
    }

    .card-title-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .icon-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      flex-shrink: 0;
    }

    .card-title {
      font-size: 15.5px;
      font-weight: 650;
      letter-spacing: -0.015em;
      color: #09090b;
      margin: 0;
    }

    .card-desc {
      font-size: 12.5px;
      line-height: 1.4;
      color: #71717a;
      margin: 0 0 14px;
    }

    .tag-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid transparent;
      white-space: nowrap;
    }

    .tag-emerald { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
    .tag-orange  { background: #fff7ed; color: #c2410c; border-color: #fed7aa; }
    .tag-amber   { background: #fffbeb; color: #b45309; border-color: #fde68a; }
    .tag-cyan    { background: #ecfeff; color: #0e7490; border-color: #a5f3fc; }
    .tag-fuchsia { background: #fdf4ff; color: #a21caf; border-color: #f5d0fe; }
    .tag-dark    { background: #18181b; color: #fafafa; border-color: #27272a; }

    .item-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .item-row {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #fafafa;
      border: 1px solid #f4f4f5;
    }

    .item-icon {
      width: 28px;
      height: 28px;
      border-radius: 7px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .item-body {
      flex: 1;
      min-width: 0;
    }

    .item-title {
      font-size: 13.5px;
      font-weight: 600;
      color: #18181b;
    }

    .item-sub {
      font-size: 11.8px;
      color: #71717a;
      margin-top: 1px;
    }

    .chip-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }

    .tool-chip {
      display: inline-flex;
      align-items: center;
      gap: 6.5px;
      padding: 5.5px 10.5px;
      border-radius: 8px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
      font-size: 12px;
      font-weight: 550;
      color: #18181b;
    }

    .tool-chip img, .tool-chip svg {
      width: 15px;
      height: 15px;
      object-fit: contain;
      flex-shrink: 0;
    }

    .core-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 12px;
    }

    .core-box {
      padding: 11px 13px;
      border-radius: 11px;
      background: #fafafa;
      border: 1px solid #e4e4e7;
    }

    .core-box-full {
      grid-column: 1 / -1;
    }

    .core-box-title {
      font-size: 12.8px;
      font-weight: 650;
      color: #18181b;
      margin-bottom: 3px;
    }

    .core-box-desc {
      font-size: 11.8px;
      color: #71717a;
    }

    .connectors-svg {
      position: absolute;
      inset: 0;
      width: 1600px;
      height: 890px;
      pointer-events: none;
      z-index: 3;
    }

    .edge-label {
      position: absolute;
      transform: translate(-50%, -50%);
      background: #ffffff;
      border: 1px solid #d4d4d8;
      color: #27272a;
      font-size: 11px;
      font-weight: 600;
      padding: 3.5px 10px;
      border-radius: 999px;
      box-shadow: 0 2px 5px rgba(0,0,0,0.06);
      white-space: nowrap;
      z-index: 4;
    }
  </style>

  <div class="canvas" id="diagram-root">
    <svg class="connectors-svg" id="connectors-svg"></svg>
    <div id="edge-labels"></div>

    <!-- Cabeçalho -->
    <div class="header">
      <div class="header-left">
        <img src="${logos.triggerOps}" class="header-logo" alt="Trigger Ops" />
        <div>
          <h1 class="header-title">Como o Trigger Ops Funciona</h1>
          <p class="header-subtitle">Crie automações, conecte agentes de IA às suas ferramentas e repositórios, defina gatilhos e receba resultados.</p>
        </div>
      </div>
      <div class="header-steps">
        <span class="step-pill"><span class="step-num">1</span> Gatilhos</span>
        <span class="step-pill"><span class="step-num">2</span> Ferramentas &amp; Código</span>
        <span class="step-pill"><span class="step-num">3</span> Execução</span>
        <span class="step-pill"><span class="step-num">4</span> Saídas</span>
      </div>
    </div>

    <!-- Palco em Cruz -->
    <div class="stage">
      <!-- ESQUERDA: GATILHOS DE ENTRADA -->
      <div class="col-left">
        <div class="node-card" id="node-triggers">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="icon-badge" style="background:#ecfdf5;color:#059669;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
              </span>
              <h2 class="card-title">Gatilhos de Entrada</h2>
            </div>
            <span class="tag-badge tag-emerald">Entradas</span>
          </div>
          <p class="card-desc">Como suas automações são acionadas.</p>

          <div class="item-list">
            <div class="item-row">
              <span class="item-icon" style="background:#ecfdf5;color:#059669;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"/><path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">Webhooks</div>
                <div class="item-sub">Eventos externos em tempo real</div>
              </div>
            </div>

            <div class="item-row">
              <span class="item-icon" style="background:#eff6ff;color:#2563eb;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">Agendamento Cron</div>
                <div class="item-sub">Rotinas periódicas programadas</div>
              </div>
            </div>

            <div class="item-row">
              <span class="item-icon" style="background:#fdf2f8;color:#db2777;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">Manual &amp; API</div>
                <div class="item-sub">Execução sob demanda ou Playground</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- CENTRO: TOPO (GIT) + CORE + BASE (CREDENCIAIS) -->
      <div class="col-center">
        <!-- TOPO: PROVEDORES GIT -->
        <div class="node-card" id="node-git">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="icon-badge" style="background:#fff7ed;color:#ea580c;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>
              </span>
              <h2 class="card-title">Provedores Git &amp; Repositórios</h2>
            </div>
            <span class="tag-badge tag-orange">Código Real</span>
          </div>
          <p class="card-desc" style="margin-bottom:10px;">Permite que o agente audite o código-fonte, commits e Pull Requests dos seus projetos.</p>
          <div class="chip-grid">
            <span class="tool-chip"><img src="${logos.github}" alt="" /> GitHub</span>
            <span class="tool-chip">Clones Sincronizados</span>
            <span class="tool-chip">Análise de Causa Raiz</span>
          </div>
        </div>

        <!-- CENTRO: TRIGGER OPS CORE -->
        <div class="node-card core-card" id="node-core">
          <div class="card-head">
            <div class="card-title-wrap">
              <img src="${logos.triggerOps}" style="width:32px;height:32px;border-radius:8px;" alt="" />
              <h2 class="card-title" style="font-size:17px;">Trigger Ops</h2>
            </div>
            <span class="tag-badge tag-dark">Core de Orquestração</span>
          </div>
          <p class="card-desc" style="margin-bottom:4px;">Processa automações em ambiente isolado combinando IA, scripts e ferramentas conectadas.</p>

          <div class="core-grid">
            <div class="core-box core-box-full">
              <div class="core-box-title" style="margin-bottom:7px;">Agentes de IA (CLI &amp; API)</div>
              <div class="chip-grid">
                <span class="tool-chip"><img src="${logos.gemini}" alt="" /> Antigravity</span>
                <span class="tool-chip"><img src="${logos.claude}" alt="" /> Claude</span>
                <span class="tool-chip"><img src="${logos.openai}" alt="" /> OpenAI</span>
                <span class="tool-chip"><img src="${logos.gemini}" alt="" /> Gemini</span>
                <span class="tool-chip"><img src="${logos.deepseek}" alt="" /> DeepSeek</span>
              </div>
            </div>

            <div class="core-box">
              <div class="core-box-title">Automações &amp; Playground</div>
              <div class="core-box-desc">Fluxos permanentes ou testes rápidos sob demanda.</div>
            </div>

            <div class="core-box">
              <div class="core-box-title">Scripts Bash</div>
              <div class="core-box-desc">Execução direta de rotinas sem consumo de IA.</div>
            </div>
          </div>
        </div>

        <!-- BASE: COFRE DE CREDENCIAIS -->
        <div class="node-card" id="node-credentials">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="icon-badge" style="background:#fffbeb;color:#d97706;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
              </span>
              <h2 class="card-title">Credenciais &amp; Ferramentas</h2>
            </div>
            <span class="tag-badge tag-amber">Dados Reais</span>
          </div>
          <p class="card-desc" style="margin-bottom:10px;">Integrações seguras que os agentes utilizam para inspecionar serviços e bancos de dados.</p>
          <div class="chip-grid">
            <span class="tool-chip">
              <svg viewBox="0 0 24 24" fill="none" stroke="#18181b" stroke-width="2.2"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>
              SSH
            </span>
            <span class="tool-chip"><img src="${logos.postgresql}" alt="" /> PostgreSQL</span>
            <span class="tool-chip"><img src="${logos.aws}" alt="" /> AWS</span>
            <span class="tool-chip"><img src="${logos.datadog}" alt="" /> Datadog</span>
            <span class="tool-chip"><img src="${logos.grafana}" alt="" /> Grafana</span>
            <span class="tool-chip"><img src="${logos.portainer}" alt="" /> Portainer</span>
            <span class="tool-chip"><img src="${logos.supabase}" alt="" /> Supabase</span>
            <span class="tool-chip"><img src="${logos.uptimeKuma}" alt="" /> Uptime Kuma</span>
            <span class="tool-chip"><img src="${logos.n8n}" alt="" /> n8n</span>
            <span class="tool-chip"><img src="${logos.github}" alt="" /> GitHub CLI</span>
          </div>
        </div>
      </div>

      <!-- DIREITA: CANAIS DE SAÍDA + ARTEFATOS E ESTATÍSTICAS -->
      <div class="col-right">
        <div class="node-card" id="node-channels">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="icon-badge" style="background:#ecfeff;color:#0891b2;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              </span>
              <h2 class="card-title">Canais de Saída</h2>
            </div>
            <span class="tag-badge tag-cyan">Alertas</span>
          </div>
          <p class="card-desc">Para onde as respostas e alertas são enviados.</p>

          <div class="item-list">
            <div class="item-row">
              <span class="item-icon" style="background:#eef2ff;">
                <img src="${logos.teams}" style="width:16px;height:16px;" alt="" />
              </span>
              <div class="item-body">
                <div class="item-title">Microsoft Teams</div>
              </div>
            </div>

            <div class="item-row">
              <span class="item-icon" style="background:#fff7ed;color:#ea580c;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">E-mail (SMTP)</div>
              </div>
            </div>

            <div class="item-row">
              <span class="item-icon" style="background:#ecfeff;color:#0891b2;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"/><path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">Webhooks</div>
              </div>
            </div>
          </div>
        </div>

        <div class="node-card" id="node-artifacts">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="icon-badge" style="background:#fdf4ff;color:#c026d3;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
              </span>
              <h2 class="card-title">Artefatos &amp; Estatísticas</h2>
            </div>
            <span class="tag-badge tag-fuchsia">Registros</span>
          </div>
          <p class="card-desc">O que fica documentado a cada execução.</p>

          <div class="item-list">
            <div class="item-row">
              <span class="item-icon" style="background:#fdf4ff;color:#c026d3;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">Artefatos</div>
                <div class="item-sub">Relatórios e diagnósticos compartilháveis</div>
              </div>
            </div>

            <div class="item-row">
              <span class="item-icon" style="background:#ecfdf5;color:#059669;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" x2="18" y1="20" y2="10"/><line x1="12" x2="12" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="14"/></svg>
              </span>
              <div class="item-body">
                <div class="item-title">Estatísticas &amp; Histórico</div>
                <div class="item-sub">Logs, métricas de execução e evolução Git</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  `
}

export async function renderConnectorsInPage(page) {
  await page.evaluate(() => {
    const root = document.getElementById('diagram-root')
    const svg = document.getElementById('connectors-svg')
    const labelsHost = document.getElementById('edge-labels')
    if (!root || !svg || !labelsHost) return

    const rootRect = root.getBoundingClientRect()
    const box = (id) => {
      const r = document.getElementById(id).getBoundingClientRect()
      return {
        left: r.left - rootRect.left,
        right: r.right - rootRect.left,
        top: r.top - rootRect.top,
        bottom: r.bottom - rootRect.top,
        cx: r.left - rootRect.left + r.width / 2,
        cy: r.top - rootRect.top + r.height / 2,
      }
    }

    const triggers = box('node-triggers')
    const git = box('node-git')
    const core = box('node-core')
    const creds = box('node-credentials')
    const channels = box('node-channels')
    const artifacts = box('node-artifacts')

    const paths = []
    const dots = []
    const labels = []

    const addCurve = (x1, y1, x2, y2, color, labelText, vertical = false) => {
      let d
      if (vertical) {
        d = `M ${x1} ${y1} L ${x2} ${y2}`
      } else {
        const dx = (x2 - x1) * 0.5
        d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
      }
      paths.push({ d, color })
      dots.push({ x: x1, y: y1, color })
      if (labelText) {
        labels.push({
          x: (x1 + x2) / 2,
          y: (y1 + y2) / 2,
          text: labelText,
        })
      }
    }

    // 1. Gatilhos -> Core
    addCurve(triggers.right, triggers.cy, core.left - 5, core.cy, '#059669', 'Aciona')

    // 2. Git -> Core (topo para centro)
    addCurve(git.cx, git.bottom, core.cx, core.top - 5, '#ea580c', 'Audita código', true)

    // 3. Credenciais -> Core (base para centro)
    addCurve(creds.cx, creds.top, core.cx, core.bottom + 5, '#d97706', 'Injeta ferramentas', true)

    // 4. Core -> Canais (saída superior)
    addCurve(core.right, core.cy - 28, channels.left - 5, channels.cy, '#0891b2', 'Notifica')

    // 5. Core -> Artefatos & Estatísticas (saída inferior)
    addCurve(core.right, core.cy + 28, artifacts.left - 5, artifacts.cy, '#c026d3', 'Registra')

    const markerDefs = [
      ['arrow-emerald', '#059669'],
      ['arrow-orange', '#ea580c'],
      ['arrow-amber', '#d97706'],
      ['arrow-cyan', '#0891b2'],
      ['arrow-fuchsia', '#c026d3'],
    ]
      .map(
        ([id, color]) => `
        <marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="${color}" />
        </marker>`,
      )
      .join('')

    const colorToMarker = {
      '#059669': 'arrow-emerald',
      '#ea580c': 'arrow-orange',
      '#d97706': 'arrow-amber',
      '#0891b2': 'arrow-cyan',
      '#c026d3': 'arrow-fuchsia',
    }

    svg.innerHTML = `
      <defs>${markerDefs}</defs>
      ${paths
        .map(
          (p) =>
            `<path d="${p.d}" fill="none" stroke="${p.color}" stroke-width="2.2" stroke-dasharray="5 4" opacity="0.85" marker-end="url(#${colorToMarker[p.color]})" />`,
        )
        .join('')}
      ${dots
        .map(
          (pt) =>
            `<circle cx="${pt.x}" cy="${pt.y}" r="4" fill="#ffffff" stroke="${pt.color}" stroke-width="2.2" />`,
        )
        .join('')}
    `

    labelsHost.innerHTML = labels
      .map(
        (l) =>
          `<span class="edge-label" style="left:${l.x}px;top:${l.y}px;">${l.text}</span>`,
      )
      .join('')
  })
}
