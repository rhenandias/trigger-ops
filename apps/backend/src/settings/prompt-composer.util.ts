import {
  ArtifactExtensionRule,
  DEFAULT_ARTIFACT_EXTENSIONS,
  DEFAULT_MAX_ARTIFACT_SIZE_MB,
} from '../artifacts/artifact-formats.util';
import {
  normalizeDatadogSite,
  normalizeGrafanaBaseUrl,
  normalizeN8nBaseUrl,
  resolveCustomEnvKeys,
} from '../credentials/credential-schemas';
import {
  CodeRepository,
  Credential,
  CredentialType,
  NotificationChannel,
  RepositoryPermission,
} from '../database/entities';

export interface PromptRepositoryContext {
  repository: CodeRepository;
  permission: RepositoryPermission;
}

export interface PromptAttachmentContext {
  filename: string;
  runtimePath: string;
  extractedTextPath?: string | null;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  isBinary: boolean;
  origin?: string;
}

export const PROMPT_ENVELOPE_SETTING_KEY = 'ai_prompt_envelope_template';

export const DEFAULT_PROMPT_ENVELOPE = `{{credentials_context}}

---
[Instrução do Usuário]
{{user_prompt}}`;

export const PROMPT_TEMPLATE_VARIABLES = [
  {
    token: '{{credentials_context}}',
    description:
      'Bloco gerado automaticamente com as credenciais, repositórios de código, anexos de entrada, canais e payload de webhook vinculados à automação.',
  },
  {
    token: '{{user_prompt}}',
    description: 'Prompt principal configurado na automação (já com placeholders resolvidos).',
  },
  {
    token: '{{automation.name}}',
    description: 'Nome legível da automação em execução.',
  },
  {
    token: '{{automation.slug}}',
    description: 'Slug único da automação em execução.',
  },
];

export function renderTemplateVars(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    if (!(key in vars)) return match;
    const val = vars[key];
    if (val === undefined || val === null) return '';
    return typeof val === 'object' ? JSON.stringify(val) : String(val);
  });
}

export function buildCredentialsPromptContext(
  credentials: Credential[],
  decryptSecretJson?: (payload: string) => Record<string, unknown>,
): string {
  if (credentials.length === 0) return '';

  const lines: string[] = [
    '[Contexto automático do TriggerOps — Credenciais vinculadas a esta Automação]',
    'As credenciais abaixo já foram injetadas de forma segura no ambiente desta execução (nunca imprima chaves privadas, tokens ou segredos na resposta):',
    '',
  ];

  let hasSsh = false;
  let hasPostgres = false;

  for (const cred of credentials) {
    if (cred.type === CredentialType.SSH) {
      hasSsh = true;
      const host = String(cred.metadata?.host || '').trim();
      const port = String(cred.metadata?.port || '22').trim();
      const username = String(cred.metadata?.username || 'root').trim();
      lines.push(
        `- **${cred.name}** (tipo: SSH, slug: \`${cred.slug}\`, destino: \`${username}@${host}:${port}\`)`,
      );
      lines.push(
        `  - Comando pronto para acesso: \`ssh -F "$TRG_SSH_CONFIG" ${cred.slug} "<comando>"\``,
      );
    } else if (cred.type === CredentialType.POSTGRESQL) {
      hasPostgres = true;
      const host = String(cred.metadata?.host || '').trim();
      const port = String(cred.metadata?.port || '5432').trim();
      const database = String(cred.metadata?.database || 'postgres').trim();
      const username = String(cred.metadata?.username || 'postgres').trim();
      const readOnly = String(cred.metadata?.readOnly ?? 'true') !== 'false';
      const useSsh = String(cred.metadata?.useSshTunnel || 'false') === 'true';
      const sshSlug = String(cred.metadata?.sshCredentialSlug || '').trim();
      const detectedVer = String(cred.metadata?.detectedVersion || '').trim();
      const slugEnv = cred.slug.toUpperCase().replace(/[^A-Z0-9_]/g, '_');

      const verTag = detectedVer ? `, versão: \`PostgreSQL ${detectedVer}\`` : '';
      const tunnelTag = useSsh
        ? `, túnel SSH automático ativo${sshSlug ? ` via \`${sshSlug}\`` : ''}`
        : '';
      const accessTag = readOnly ? 'SOMENTE LEITURA' : 'LEITURA E ESCRITA';

      lines.push(
        `- **${cred.name}** (tipo: POSTGRESQL, slug/service: \`${cred.slug}\`, destino: \`${username}@${host}:${port}/${database}\`${verTag}${tunnelTag}, acesso: **${accessTag}**)`,
      );
      lines.push(
        `  - Comando pronto via \`psql\` (autenticação e túnel já resolvidos via \`$PGSERVICEFILE\` + \`$PGPASSFILE\`): \`psql "service=${cred.slug}" -X -v ON_ERROR_STOP=1 -c "<SQL>"\``,
      );
      lines.push(
        `  - Variável URI para scripts/drivers: \`$TRG_PG_${slugEnv}_URL\` (nunca imprima essa variável).`,
      );
      if (readOnly) {
        lines.push(
          '  - Restrição: sessão bloqueada com `default_transaction_read_only=on`. Execute apenas consultas (`SELECT`, `EXPLAIN`, metacomandos `\\d*`); nunca tente alterar `transaction_read_only` nem executar escrita/DDL.',
        );
      }
    } else if (cred.type === CredentialType.AWS_CLI) {
      const region = cred.metadata?.region ? `, região: \`${String(cred.metadata.region)}\`` : '';
      lines.push(`- **${cred.name}** (tipo: AWS_CLI, slug: \`${cred.slug}\`${region})`);
      lines.push(
        '  - Variáveis `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` e `AWS_DEFAULT_REGION` já configuradas para uso direto com `aws`.',
      );
    } else if (cred.type === CredentialType.GITHUB_CLI) {
      const owner = cred.metadata?.orgOrOwner
        ? `, owner/org: \`${String(cred.metadata.orgOrOwner)}\``
        : '';
      lines.push(`- **${cred.name}** (tipo: GITHUB_CLI, slug: \`${cred.slug}\`${owner})`);
      lines.push('  - Variável `GH_TOKEN` já configurada para uso direto com `gh`.');
    } else if (cred.type === CredentialType.SUPABASE_CLI) {
      const ref = cred.metadata?.projectRef
        ? `, projectRef: \`${String(cred.metadata.projectRef)}\``
        : '';
      lines.push(`- **${cred.name}** (tipo: SUPABASE_CLI, slug: \`${cred.slug}\`${ref})`);
      lines.push('  - Variável `SUPABASE_ACCESS_TOKEN` já configurada para uso direto com `supabase`.');
    } else if (cred.type === CredentialType.UPTIME_KUMA) {
      const baseUrl = cred.metadata?.baseUrl ? `, url: \`${String(cred.metadata.baseUrl)}\`` : '';
      const insecure = String(cred.metadata?.allowInsecureTls || '') === 'true';
      const curlCmd = insecure ? 'curl -fsSL -k' : 'curl -fsSL';
      lines.push(`- **${cred.name}** (tipo: UPTIME_KUMA, slug: \`${cred.slug}\`${baseUrl})`);
      lines.push(
        `  - Variáveis \`UPTIME_KUMA_URL\` e \`UPTIME_KUMA_API_KEY\` já configuradas. Para consultar métricas e status dos monitores use \`${curlCmd} -u ":$UPTIME_KUMA_API_KEY" "$UPTIME_KUMA_URL/metrics"\`.`,
      );
    } else if (cred.type === CredentialType.PORTAINER) {
      const baseUrl = cred.metadata?.baseUrl ? `, url: \`${String(cred.metadata.baseUrl)}\`` : '';
      const insecure = String(cred.metadata?.allowInsecureTls || '') === 'true';
      const curlCmd = insecure ? 'curl -k' : 'curl';
      lines.push(`- **${cred.name}** (tipo: PORTAINER, slug: \`${cred.slug}\`${baseUrl})`);
      lines.push(
        `  - Variáveis \`PORTAINER_URL\` e \`PORTAINER_API_TOKEN\` já configuradas. Para consultar a Portainer API use \`${curlCmd} -H "X-API-Key: $PORTAINER_API_TOKEN" "$PORTAINER_URL/api/..."\` (ex.: \`/api/endpoints\`, \`/api/stacks\`).`,
      );
    } else if (cred.type === CredentialType.N8N) {
      const normalizedUrl = normalizeN8nBaseUrl(String(cred.metadata?.baseUrl || ''));
      const baseUrl = normalizedUrl ? `, url: \`${normalizedUrl}\`` : '';
      const insecure = String(cred.metadata?.allowInsecureTls || '') === 'true';
      const curlCmd = insecure ? 'curl -fsSL -k' : 'curl -fsSL';
      lines.push(`- **${cred.name}** (tipo: N8N, slug: \`${cred.slug}\`${baseUrl})`);
      lines.push(
        `  - Variáveis \`N8N_URL\` e \`N8N_API_KEY\` já configuradas. Para consultar ou interagir com a API do n8n use \`${curlCmd} -H "X-N8N-API-KEY: $N8N_API_KEY" "$N8N_URL/api/v1/..."\` (ex.: \`/api/v1/workflows\`, \`/api/v1/executions\`).`,
      );
    } else if (cred.type === CredentialType.DATADOG) {
      const site = normalizeDatadogSite(String(cred.metadata?.site || ''));
      const siteInfo = site ? `, site: \`${site}\`` : '';
      const authMode =
        String(cred.metadata?.authMode || 'pat') === 'legacy_keys' ? 'legacy_keys' : 'pat';
      lines.push(`- **${cred.name}** (tipo: DATADOG, slug: \`${cred.slug}\`${siteInfo})`);
      if (authMode === 'legacy_keys') {
        lines.push(
          '  - Variáveis `DD_SITE`, `DD_API_URL`, `DD_API_KEY` e `DD_APP_KEY` já configuradas. Para consultar qualquer API do Datadog (RUM, Logs, APM, Monitors, Métricas, etc.) use `curl -fsSL -H "DD-API-KEY: $DD_API_KEY" -H "DD-APPLICATION-KEY: $DD_APP_KEY" "$DD_API_URL/api/..."` (ex.: `/api/v2/rum/applications`, `/api/v2/rum/events/search`, `/api/v2/logs/events/search`).',
        );
      } else {
        lines.push(
          '  - Variáveis `DD_SITE`, `DD_API_URL` e `DD_ACCESS_TOKEN` já configuradas. Para consultar qualquer API do Datadog (RUM, Logs, APM, Monitors, Métricas, etc.) use `curl -fsSL -H "Authorization: Bearer $DD_ACCESS_TOKEN" "$DD_API_URL/api/..."` (ex.: `/api/v2/rum/applications`, `/api/v2/rum/events/search`, `/api/v2/logs/events/search`).',
        );
      }
    } else if (cred.type === CredentialType.GRAFANA) {
      const normalizedUrl = normalizeGrafanaBaseUrl(String(cred.metadata?.baseUrl || ''));
      const baseUrl = normalizedUrl ? `, url: \`${normalizedUrl}\`` : '';
      const insecure = String(cred.metadata?.allowInsecureTls || '') === 'true';
      const curlCmd = insecure ? 'curl -fsSL -k' : 'curl -fsSL';
      lines.push(`- **${cred.name}** (tipo: GRAFANA, slug: \`${cred.slug}\`${baseUrl})`);
      lines.push(
        `  - Variáveis \`GRAFANA_URL\` e \`GRAFANA_TOKEN\` já configuradas. Para consultar dashboards, alertas ou executar queries nos Data Sources conectados (Prometheus, Loki, SQL, etc.) use \`${curlCmd} -H "Authorization: Bearer $GRAFANA_TOKEN" "$GRAFANA_URL/api/..."\` (ex.: \`/api/datasources\`, \`/api/ds/query\`, \`/api/alertmanager/grafana/api/v2/alerts\`, \`/api/search\`).`,
      );
    } else if (cred.type === CredentialType.CUSTOM_ENV) {
      const envKeys = resolveCustomEnvKeys(
        cred.metadata,
        cred.secretEncrypted,
        decryptSecretJson,
      );
      lines.push(`- **${cred.name}** (tipo: CUSTOM_ENV, slug: \`${cred.slug}\`)`);
      if (envKeys.length > 0) {
        const formattedKeys = envKeys.map((k) => `\`${k}\``).join(', ');
        lines.push(
          `  - Variáveis ${formattedKeys} já carregadas no ambiente do processo (acesse via \`$${envKeys[0]}\`, etc.; nunca imprima valores sensíveis na resposta).`,
        );
      } else {
        lines.push('  - Variáveis de ambiente customizadas já carregadas no processo.');
      }
    } else {
      lines.push(`- **${cred.name}** (tipo: ${cred.type}, slug: \`${cred.slug}\`)`);
      lines.push('  - Variáveis de ambiente customizadas já carregadas no processo.');
    }
  }

  if (hasSsh) {
    lines.push('');
    lines.push(
      'Nota SSH: O arquivo `$TRG_SSH_CONFIG` já contém os aliases configurados acima e `$TRG_SSH_HOSTS_JSON` contém a lista em JSON.',
    );
  }

  if (hasPostgres) {
    lines.push('');
    lines.push(
      'Nota PostgreSQL: Os arquivos `$PGSERVICEFILE` e `$PGPASSFILE` já estão configurados no ambiente e `$TRG_PG_DATABASES_JSON` contém o catálogo JSON dos bancos vinculados.',
    );
  }

  return lines.join('\n');
}

export function buildChannelsPromptContext(channels: NotificationChannel[]): string {
  const active = channels.filter((c) => c.isEnabled);
  if (active.length === 0) return '';

  const lines: string[] = [
    '[Canais de Notificação vinculados a esta Automação]',
    'Ao finalizar esta execução, o próprio TriggerOps enviará automaticamente a sua resposta final formatada em Markdown para os canais abaixo (não faça chamadas HTTP/curl manuais para notificá-los — apenas produza o relatório final claro e bem formatado):',
    '',
  ];

  for (const ch of active) {
    lines.push(`- **${ch.name}** (tipo: ${ch.type}, slug: \`${ch.slug}\`)`);
  }

  lines.push('');
  lines.push('Regra de envio e supressão condicional (`$TRG_SKIP_NOTIFY_FILE`):');
  lines.push(
    '1. **Comportamento padrão:** os canais acima **sempre** são notificados automaticamente ao término da execução. Nunca suprima notificações por iniciativa própria.',
  );
  lines.push(
    '2. **Quando suprimir:** **somente** se a `[Instrução do Usuário]` determinar explicitamente que os canais não devem ser notificados em determinado cenário (ex.: "notifique apenas em caso de falha", "se estiver tudo normal, não notifique no canal"), crie o arquivo apontado por `$TRG_SKIP_NOTIFY_FILE` antes de encerrar (ex.: `printf "Motivo curto da supressão\\n" > "$TRG_SKIP_NOTIFY_FILE"`).',
  );
  lines.push(
    '3. **Resposta no painel:** mesmo quando criar `$TRG_SKIP_NOTIFY_FILE`, produza normalmente a sua resposta final completa — ela continuará salva para leitura no painel do Trigger Ops, apenas não será enviada aos canais.',
  );

  return lines.join('\n');
}

export function buildRepositoriesPromptContext(repositories: PromptRepositoryContext[]): string {
  if (repositories.length === 0) return '';

  const lines: string[] = [
    '[Repositórios de Código disponíveis localmente]',
    'Os repositórios abaixo estão clonados localmente e a autenticação Git já está configurada via token efêmero de instalação (nunca imprima tokens na resposta):',
    '',
  ];

  for (const { repository, permission } of repositories) {
    const accessLabel =
      permission === RepositoryPermission.READ_WRITE
        ? 'LEITURA E ESCRITA (push permitido se solicitado)'
        : 'SOMENTE LEITURA (proibido fazer push ou alterar o remoto)';
    lines.push(
      `- **${repository.fullName}** (slug: \`${repository.slug}\`, branch padrão: \`${repository.defaultBranch}\`, acesso: **${accessLabel}**)`,
    );
    lines.push(`  - Caminho base local: \`${repository.localPath}\``);
  }

  lines.push('');
  lines.push('Regras obrigatórias de operação Git (concorrência segura):');
  lines.push(
    '1. Para atualizar branches/tags ou buscar um PR específico: `git -C "<caminho>" fetch --prune origin` ou `git -C "<caminho>" fetch origin pull/<NUMERO_PR>/head:refs/remotes/origin/pr-<NUMERO_PR>`.',
  );
  lines.push(
    '2. **NUNCA** faça `git checkout`, `git switch` ou alterações diretamente no caminho base em `/data/repos`. Crie sempre um worktree temporário isolado dentro de `$TRG_RUN_DIR/worktrees/<slug>`:',
  );
  lines.push(
    '   `git -C "<caminho>" worktree add --detach "$TRG_RUN_DIR/worktrees/<slug>" origin/<branch>`',
  );
  lines.push(
    '3. Os worktrees criados em `$TRG_RUN_DIR` são removidos automaticamente ao término da execução. A lista completa em JSON também está disponível em `$TRG_REPOS_JSON`.',
  );

  return lines.join('\n');
}

export function buildCredentialTemplateVars(
  credentials: Credential[],
  channels: NotificationChannel[] = [],
  baseVars: Record<string, unknown> = {},
  repositories: PromptRepositoryContext[] = [],
  decryptSecretJson?: (payload: string) => Record<string, unknown>,
): Record<string, unknown> {
  const vars: Record<string, unknown> = { ...baseVars };
  for (const cred of credentials) {
    if (cred.type === CredentialType.SSH) {
      const host = String(cred.metadata?.host || '').trim();
      const port = String(cred.metadata?.port || '22').trim();
      const username = String(cred.metadata?.username || 'root').trim();
      vars[`cred.${cred.slug}`] =
        `${cred.name} (SSH slug: ${cred.slug}, ${username}@${host}:${port})`;
      vars[`cred.${cred.slug}.host`] = host;
    } else if (cred.type === CredentialType.POSTGRESQL) {
      const host = String(cred.metadata?.host || '').trim();
      const port = String(cred.metadata?.port || '5432').trim();
      const database = String(cred.metadata?.database || 'postgres').trim();
      const username = String(cred.metadata?.username || 'postgres').trim();
      const readOnly = String(cred.metadata?.readOnly ?? 'true') !== 'false';
      vars[`cred.${cred.slug}`] =
        `${cred.name} (PostgreSQL service: ${cred.slug}, ${username}@${host}:${port}/${database}, ${readOnly ? 'somente leitura' : 'leitura/escrita'})`;
      vars[`cred.${cred.slug}.host`] = host;
      vars[`cred.${cred.slug}.database`] = database;
      vars[`cred.${cred.slug}.service`] = cred.slug;
    } else if (cred.type === CredentialType.CUSTOM_ENV) {
      const envKeys = resolveCustomEnvKeys(
        cred.metadata,
        cred.secretEncrypted,
        decryptSecretJson,
      );
      vars[`cred.${cred.slug}`] =
        envKeys.length > 0
          ? `${cred.name} (CUSTOM_ENV, slug: ${cred.slug}, variáveis: ${envKeys.join(', ')})`
          : `${cred.name} (${cred.type}, slug: ${cred.slug})`;
      if (envKeys.length > 0) {
        vars[`cred.${cred.slug}.keys`] = envKeys.join(', ');
      }
    } else {
      vars[`cred.${cred.slug}`] = `${cred.name} (${cred.type}, slug: ${cred.slug})`;
    }
    vars[`cred.${cred.slug}.slug`] = cred.slug;
    vars[`cred.${cred.slug}.name`] = cred.name;
  }
  for (const ch of channels) {
    vars[`channel.${ch.slug}`] = `${ch.name} (${ch.type})`;
    vars[`channel.${ch.slug}.name`] = ch.name;
    vars[`channel.${ch.slug}.slug`] = ch.slug;
  }
  for (const { repository, permission } of repositories) {
    vars[`repo.${repository.slug}`] = `${repository.fullName} (${repository.localPath})`;
    vars[`repo.${repository.slug}.path`] = repository.localPath;
    vars[`repo.${repository.slug}.branch`] = repository.defaultBranch;
    vars[`repo.${repository.slug}.permission`] = permission;
  }
  return vars;
}

export function buildWebhookPayloadContext(webhookPayload: unknown): string {
  if (webhookPayload === undefined || webhookPayload === null) return '';
  let serialized =
    typeof webhookPayload === 'string'
      ? webhookPayload
      : JSON.stringify(webhookPayload, null, 2);
  if (serialized.length > 8000) {
    serialized = `${serialized.slice(0, 8000)}\n... [truncado; payload completo disponível em $TRG_WEBHOOK_PAYLOAD_FILE]`;
  }
  return [
    '[Payload recebido via Webhook]',
    'Esta execução foi disparada por um webhook externo com o seguinte payload (também salvo em `$TRG_WEBHOOK_PAYLOAD_FILE`):',
    '```json',
    serialized,
    '```',
  ].join('\n');
}

function formatAttachmentBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildAttachmentsPromptContext(attachments: PromptAttachmentContext[]): string {
  if (!attachments || attachments.length === 0) return '';

  const lines: string[] = [
    '[Anexos de Entrada disponíveis em `$TRG_ATTACHMENTS_DIR`]',
    'Os arquivos abaixo foram anexados como entrada para esta execução e já estão disponíveis localmente no diretório `$TRG_ATTACHMENTS_DIR` (catálogo completo também em `$TRG_ATTACHMENTS_JSON`):',
    '',
  ];

  for (const att of attachments) {
    const originTag =
      att.origin === 'AUTOMATION' ? 'anexo fixo da automação' : 'anexo desta execução';
    lines.push(
      `- **${att.filename}** (\`${att.mimeType}\`, ${formatAttachmentBytes(att.sizeBytes)}, ${originTag})`,
    );
    lines.push(`  - Caminho local: \`${att.runtimePath}\``);
    if (att.extractedTextPath) {
      lines.push(
        `  - Conteúdo textual/tabular pré-extraído (Markdown): \`${att.extractedTextPath}\``,
      );
    }
  }

  lines.push('');
  lines.push('Instruções de leitura dos anexos:');
  lines.push(
    '1. Utilize sua ferramenta de leitura de arquivos (`read_file` / `Read`) ou comandos em `$TRG_ATTACHMENTS_DIR` para consultar os anexos relevantes à `[Instrução do Usuário]`.',
  );
  lines.push(
    '2. Para PDFs, imagens, planilhas (`.xlsx`) e documentos Word (`.docx`), `read_file` suporta leitura direta do caminho acima (e arquivos Office também possuem versão Markdown pré-extraída no caminho indicado). Em scripts/shell, `pdftotext` também está disponível no ambiente.',
  );
  lines.push(
    '3. Esses arquivos são **insumos de entrada** — não os mova nem os copie para `$TRG_ARTIFACTS_DIR`, a menos que a instrução peça explicitamente um arquivo derivado de saída.',
  );

  return lines.join('\n');
}

export function buildArtifactsPromptContext(options?: {
  enabled?: boolean;
  publicByDefault?: boolean;
  allowedExtensions?: ArtifactExtensionRule[];
  maxFileSizeMb?: number;
}): string {
  if (!options?.enabled) {
    return [
      '[Artefatos de Execução — Geração desabilitada nesta execução]',
      'A opção **"Habilitar geração de artefatos"** está **desativada** nesta automação/execução (`$TRG_ARTIFACTS_DIR` não está habilitado e nenhum arquivo será coletado).',
      'Siga obrigatoriamente estas regras:',
      '1. **Recusa obrigatória de geração/exportação de arquivos:** se a `[Instrução do Usuário]` pedir para gerar, salvar ou exportar qualquer arquivo/artefato (ex.: `.csv`, `.md`, `.json`, `.xlsx`, `.pdf`, etc.), **recuse a criação do arquivo** e informe claramente na resposta final que o arquivo não foi gerado porque a opção **"Habilitar geração de artefatos"** está desativada na aba **Geral** desta automação/Playground.',
      '2. **Proibição de arquivos em diretórios temporários:** **não** grave arquivos para o usuário em `/tmp`, `$TRG_RUN_DIR` ou qualquer outro caminho local, pois o diretório temporário da execução é destruído automaticamente ao encerrar.',
      '3. **Proibição de links locais:** **nunca** inclua links `file://` (como `file:///tmp/...`) ou caminhos de `/tmp/runs/...` na resposta final.',
      '4. **Execução normal da consulta/análise:** caso a instrução peça uma consulta ou análise além da exportação do arquivo, realize a consulta normalmente e apresente os dados/resultados na resposta final em texto, recusando apenas a geração do arquivo.',
    ].join('\n');
  }

  const allRules = options.allowedExtensions ?? DEFAULT_ARTIFACT_EXTENSIONS;
  const enabledRules = allRules.filter((r) => r.enabled);
  const maxMb = options.maxFileSizeMb ?? DEFAULT_MAX_ARTIFACT_SIZE_MB;

  if (enabledRules.length === 0) {
    return [
      '[Artefatos de Execução — Nenhuma extensão permitida nas Configurações]',
      'Embora a geração de artefatos esteja marcada nesta automação, **nenhuma extensão de arquivo está permitida atualmente** em **Configurações → Artefatos** do Trigger Ops.',
      'Siga obrigatoriamente estas regras:',
      '1. **Não** grave arquivos em `$TRG_ARTIFACTS_DIR`, `$TRG_RUN_DIR` ou `/tmp`, e **nunca** inclua links `file://` ou caminhos de `/tmp/runs/...` na resposta final.',
      '2. Se a `[Instrução do Usuário]` solicitar a geração ou exportação de algum arquivo (ex.: `.md`, `.csv`, etc.), **recuse a criação do arquivo** e informe claramente na resposta final que todas as extensões de artefatos estão desabilitadas em **Configurações → Artefatos**.',
    ].join('\n');
  }

  const extListFormatted = enabledRules.map((r) => `\`${r.ext}\` (${r.label})`).join(', ');
  const hasMd = enabledRules.some((r) => r.ext === '.md');
  const hasCsv = enabledRules.some((r) => r.ext === '.csv');
  const hasPng = enabledRules.some((r) => r.ext === '.png');

  const lines: string[] = [
    '[Artefatos de Execução — Arquivos gerados em `$TRG_ARTIFACTS_DIR`]',
    'Esta automação está habilitada para coletar **artefatos de execução** salvos exclusivamente no diretório `$TRG_ARTIFACTS_DIR` e disponibilizá-los automaticamente para visualização e download na aba **Artefatos** do painel.',
    `- **Extensões permitidas atualmente:** ${extListFormatted} (limite máximo: ${maxMb} MB por arquivo).`,
    '',
    'Siga obrigatoriamente estas regras:',
    '1. **Resposta final (mensagem de notificação nos canais):** seja conciso, direto e fácil de ler em poucos segundos (o que ocorreu, resumo dos achados, causa e ação recomendada). Evite despejar tabelas extensas, dumps de dados ou blocos longos de logs na resposta final.',
  ];

  if (hasMd) {
    lines.push(
      '2. **Relatórios técnicos em Markdown (`.md`):** utilize arquivos `.md` em `$TRG_ARTIFACTS_DIR` (ex.: `$TRG_ARTIFACTS_DIR/analise-detalhada.md`) para documentar análises aprofundadas, stack traces, queries executadas, diffs sugeridos e comparativos. Inicie com `# Título claro` (opcionalmente precedido de frontmatter YAML com `title:` e `summary:`).',
    );
    if (hasPng) {
      lines.push(
        '   - **Gráficos e imagens embutidas no Markdown:** quando gerar imagens `.png` em `$TRG_ARTIFACTS_DIR` (ex.: com `python3` + `matplotlib`), referencie-as pelo nome relativo dentro do `.md` (ex.: `![Título do gráfico](./meu-grafico.png)`). O Trigger Ops converte automaticamente os caminhos relativos para a URL pública/servida da imagem ao coletar os artefatos.',
      );
    }
  } else {
    lines.push(
      '2. **Atenção:** a extensão `.md` está bloqueada no momento; não gere artefatos `.md`.',
    );
  }

  const csvExample = hasCsv
    ? ' (ex.: para PostgreSQL, exporte direto via `psql "service=<slug>" -X --csv -c "SELECT ..." > "$TRG_ARTIFACTS_DIR/resultado.csv"`)'
    : '';

  lines.push(
    `3. **Exportações e outros formatos sob demanda:** gere arquivos em outros formatos habilitados (como tabelas, JSON, SQL, etc.) **somente quando a \`[Instrução do Usuário]\` solicitar ou quando a tarefa exigir explicitamente uma exportação de dados**${csvExample}. Salve sempre dentro de \`$TRG_ARTIFACTS_DIR\` (nunca na raiz de \`$TRG_RUN_DIR\` ou \`/tmp\`) com nomes descritivos em kebab-case.`,
    '4. **Sem links `file://` temporários:** **nunca** inclua links `file:///tmp/...` nem caminhos locais de `/tmp/runs/...` na resposta final; cite apenas o nome do arquivo gerado (ex.: `customers.csv`), pois o Trigger Ops anexa o artefato automaticamente à execução.',
    '5. **Bloqueio de extensões não permitidas:** gere arquivos em `$TRG_ARTIFACTS_DIR` **exclusivamente** nas extensões permitidas listadas acima. Se a `[Instrução do Usuário]` pedir um formato cuja extensão **não** esteja na lista acima, **recuse a criação do arquivo** (não o grave tampouco em `/tmp`) e avise claramente na resposta final que a extensão solicitada está bloqueada em **Configurações → Artefatos**.',
  );

  if (options.publicByDefault) {
    lines.push(
      '6. **Atenção (visibilidade pública):** os artefatos desta automação nascem com URL pública sem autenticação. **Nunca** inclua senhas, tokens, chaves privadas ou segredos nos arquivos gerados.',
    );
  } else {
    lines.push(
      '6. **Segurança:** nunca inclua senhas, tokens, chaves privadas ou segredos nos arquivos salvos em `$TRG_ARTIFACTS_DIR`.',
    );
  }

  return lines.join('\n');
}

export function composeFinalPrompt(params: {
  envelopeTemplate?: string | null;
  userPrompt: string;
  automationName: string;
  automationSlug: string;
  credentials: Credential[];
  channels?: NotificationChannel[];
  repositories?: PromptRepositoryContext[];
  attachments?: PromptAttachmentContext[];
  webhookPayload?: unknown;
  artifactsEnabled?: boolean;
  artifactsPublicByDefault?: boolean;
  artifactExtensions?: ArtifactExtensionRule[];
  artifactMaxSizeMb?: number;
  extraVars?: Record<string, unknown>;
  decryptSecretJson?: (payload: string) => Record<string, unknown>;
}): { finalPrompt: string; credentialsContext: string } {
  const {
    envelopeTemplate,
    userPrompt,
    automationName,
    automationSlug,
    credentials,
    channels = [],
    repositories = [],
    attachments = [],
    webhookPayload,
    artifactsEnabled = false,
    artifactsPublicByDefault = false,
    artifactExtensions,
    artifactMaxSizeMb,
    extraVars = {},
    decryptSecretJson,
  } = params;

  const baseVars = buildCredentialTemplateVars(
    credentials,
    channels,
    {
      ...extraVars,
      'automation.name': automationName,
      'automation.slug': automationSlug,
    },
    repositories,
    decryptSecretJson,
  );

  const renderedUserPrompt = renderTemplateVars(userPrompt, baseVars).trim();
  const credsBlock = buildCredentialsPromptContext(credentials, decryptSecretJson);
  const reposBlock = buildRepositoriesPromptContext(repositories);
  const attachmentsBlock = buildAttachmentsPromptContext(attachments);
  const channelsBlock = buildChannelsPromptContext(channels);
  const artifactsBlock = buildArtifactsPromptContext({
    enabled: artifactsEnabled,
    publicByDefault: artifactsPublicByDefault,
    allowedExtensions: artifactExtensions,
    maxFileSizeMb: artifactMaxSizeMb,
  });
  const webhookBlock = buildWebhookPayloadContext(webhookPayload);
  const credentialsContext = [
    credsBlock,
    reposBlock,
    attachmentsBlock,
    channelsBlock,
    artifactsBlock,
    webhookBlock,
  ]
    .filter(Boolean)
    .join('\n\n');
  const effectiveEnvelope = (envelopeTemplate || DEFAULT_PROMPT_ENVELOPE).trim();

  // Se o envelope é o padrão e não há credenciais nem canais vinculados, envia apenas o prompt do usuário limpo
  if (!credentialsContext && effectiveEnvelope === DEFAULT_PROMPT_ENVELOPE.trim()) {
    return {
      finalPrompt: renderedUserPrompt,
      credentialsContext: '',
    };
  }

  const composed = renderTemplateVars(effectiveEnvelope, {
    ...baseVars,
    credentials_context: credentialsContext,
    user_prompt: renderedUserPrompt,
  });

  // Normaliza excesso de linhas em branco caso alguma variável esteja vazia
  const finalPrompt = composed.replace(/\n{3,}/g, '\n\n').trim();
  return { finalPrompt, credentialsContext };
}
