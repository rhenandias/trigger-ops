import { CredentialType } from '../database/entities';

export interface CredentialFieldSchema {
  name: string;
  label: string;
  inputType:
    | 'text'
    | 'password'
    | 'textarea'
    | 'number'
    | 'select'
    | 'switch'
    | 'credential_select'
    | 'env_vars';
  required: boolean;
  isSecret: boolean;
  placeholder?: string;
  defaultValue?: string;
  helpText?: string;
  colSpan?: 1 | 2;
  credentialTypeFilter?: CredentialType;
  options?: { value: string; label: string }[];
  visibleWhen?: { field: string; equals: string };
}

export interface ParsedPostgresUri {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  sslMode: string;
  extraParams: Record<string, string>;
}

export function parsePostgresConnectionUri(rawUri: string): ParsedPostgresUri {
  const trimmed = rawUri.trim();
  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) {
    throw new Error(
      'A string de conexão deve iniciar com "postgresql://" ou "postgres://".',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('String de conexão PostgreSQL inválida (formato de URI malformado).');
  }

  const queryHost = parsed.searchParams.get('host')?.trim() || '';
  const rawHostname = parsed.hostname.replace(/^\[|\]$/g, '').trim();
  const host = rawHostname || queryHost;
  if (!host) {
    throw new Error('A string de conexão PostgreSQL precisa informar o host do banco.');
  }

  const portStr = parsed.port || parsed.searchParams.get('port') || '5432';
  const port = parseInt(portStr, 10);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error(`Porta inválida na string de conexão PostgreSQL: "${portStr}".`);
  }

  const rawPathDb = parsed.pathname.replace(/^\/+/, '').trim();
  const database =
    (rawPathDb ? decodeURIComponent(rawPathDb) : '') ||
    parsed.searchParams.get('dbname')?.trim() ||
    'postgres';
  const username =
    (parsed.username ? decodeURIComponent(parsed.username) : '') ||
    parsed.searchParams.get('user')?.trim() ||
    'postgres';
  const password = parsed.password ? decodeURIComponent(parsed.password) : '';
  const sslMode = (parsed.searchParams.get('sslmode') || 'prefer').trim();

  const extraParams: Record<string, string> = {};
  parsed.searchParams.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!['host', 'port', 'dbname', 'user', 'password', 'sslmode'].includes(lower)) {
      extraParams[key] = value;
    }
  });

  return {
    host,
    port,
    database,
    username,
    password,
    sslMode,
    extraParams,
  };
}

export function normalizeN8nBaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api\/v1$/i, '');
}

export function normalizeGrafanaBaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
}

export function normalizeDatadogSite(rawSite: string): string {
  return rawSite
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^(api|app)\./, '');
}

export interface ParsedCustomEnvVar {
  key: string;
  value: string;
}

export function parseCustomEnvText(rawText: string): ParsedCustomEnvVar[] {
  const result: ParsedCustomEnvVar[] = [];
  const lines = String(rawText ?? '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const idx = line.indexOf('=');
    const key = line
      .slice(0, idx)
      .trim()
      .replace(/^export\s+/, '')
      .trim();
    const value = line.slice(idx + 1).trim();
    if (key) {
      result.push({ key, value });
    }
  }
  return result;
}

export function extractUniqueCustomEnvKeys(rawText: string): string[] {
  return Array.from(new Set(parseCustomEnvText(rawText).map((item) => item.key)));
}

export function resolveCustomEnvKeys(
  metadata: Record<string, unknown> | undefined,
  secretEncrypted?: string | null,
  decryptSecretJson?: (payload: string) => Record<string, unknown>,
): string[] {
  if (secretEncrypted && decryptSecretJson) {
    try {
      const secrets = decryptSecretJson(secretEncrypted);
      const keys = extractUniqueCustomEnvKeys(String(secrets?.envText ?? ''));
      if (keys.length > 0) return keys;
    } catch {
      // fallback para metadata caso não seja possível descriptografar
    }
  }
  if (Array.isArray(metadata?.envKeys)) {
    return Array.from(
      new Set(
        metadata.envKeys
          .map((item) => String(item ?? '').trim())
          .filter(Boolean),
      ),
    );
  }
  return [];
}

export interface CredentialTypeSchema {
  type: CredentialType;
  label: string;
  description: string;
  fields: CredentialFieldSchema[];
}

export const CREDENTIAL_TYPE_SCHEMAS: CredentialTypeSchema[] = [
  {
    type: CredentialType.SSH,
    label: 'Servidor SSH',
    description: 'Acesso SSH a servidores Linux/containers via chave privada ou senha.',
    fields: [
      {
        name: 'host',
        label: 'Host / IP',
        inputType: 'text',
        required: true,
        isSecret: false,
        placeholder: '192.168.1.10 ou srv.dominio.com.br',
      },
      {
        name: 'port',
        label: 'Porta',
        inputType: 'number',
        required: false,
        isSecret: false,
        defaultValue: '22',
        placeholder: '22',
      },
      {
        name: 'username',
        label: 'Usuário',
        inputType: 'text',
        required: true,
        isSecret: false,
        placeholder: 'root ou ubuntu',
      },
      {
        name: 'privateKey',
        label: 'Chave Privada (PEM / OpenSSH)',
        inputType: 'textarea',
        required: false,
        isSecret: true,
        placeholder: '-----BEGIN OPENSSH PRIVATE KEY-----',
      },
      {
        name: 'password',
        label: 'Senha SSH (opcional se usar chave)',
        inputType: 'password',
        required: false,
        isSecret: true,
        placeholder: '••••••••',
      },
    ],
  },
  {
    type: CredentialType.POSTGRESQL,
    label: 'PostgreSQL',
    description:
      'Conexão direta ou via túnel SSH a bancos PostgreSQL (via campos separados ou URI) com suporte nativo ao cliente psql e proteção Somente Leitura.',
    fields: [
      {
        name: 'connectionMode',
        label: 'Modo de configuração',
        inputType: 'select',
        required: true,
        isSecret: false,
        defaultValue: 'fields',
        colSpan: 2,
        options: [
          {
            value: 'fields',
            label: 'Campos separados (Host, Porta, Banco, Usuário e Senha)',
          },
          {
            value: 'uri',
            label: 'String de conexão completa (URI postgresql://...)',
          },
        ],
      },
      {
        name: 'host',
        label: 'Host / Endereço',
        inputType: 'text',
        required: true,
        isSecret: false,
        colSpan: 1,
        placeholder: 'db.dominio.com.br ou 127.0.0.1',
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'port',
        label: 'Porta',
        inputType: 'number',
        required: false,
        isSecret: false,
        defaultValue: '5432',
        colSpan: 1,
        placeholder: '5432',
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'database',
        label: 'Banco de dados (Database)',
        inputType: 'text',
        required: true,
        isSecret: false,
        colSpan: 1,
        placeholder: 'postgres ou app_prod',
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'username',
        label: 'Usuário',
        inputType: 'text',
        required: true,
        isSecret: false,
        colSpan: 1,
        placeholder: 'postgres ou app_readonly',
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'password',
        label: 'Senha do banco',
        inputType: 'password',
        required: false,
        isSecret: true,
        colSpan: 2,
        placeholder: '••••••••',
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'sslMode',
        label: 'Modo SSL (sslmode)',
        inputType: 'select',
        required: false,
        isSecret: false,
        defaultValue: 'prefer',
        colSpan: 1,
        options: [
          { value: 'prefer', label: 'Preferir SSL (prefer — padrão)' },
          { value: 'require', label: 'Exigir SSL (require)' },
          { value: 'verify-full', label: 'Exigir SSL e validar CA/Host (verify-full)' },
          { value: 'disable', label: 'Desativado (disable)' },
        ],
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'defaultSchema',
        label: 'Schema padrão (search_path)',
        inputType: 'text',
        required: false,
        isSecret: false,
        defaultValue: 'public',
        colSpan: 1,
        placeholder: 'public',
        visibleWhen: { field: 'connectionMode', equals: 'fields' },
      },
      {
        name: 'connectionString',
        label: 'String de conexão (Connection URI)',
        inputType: 'password',
        required: true,
        isSecret: true,
        colSpan: 2,
        placeholder: 'postgresql://usuario:senha@host:5432/banco?sslmode=require',
        helpText:
          'Aceita postgresql:// ou postgres://. A senha permanece criptografada no cofre e apenas host/porta/banco são exibidos no painel.',
        visibleWhen: { field: 'connectionMode', equals: 'uri' },
      },
      {
        name: 'useSshTunnel',
        label: 'Conectar via túnel SSH (Bastion / Jump Host)',
        inputType: 'switch',
        required: false,
        isSecret: false,
        defaultValue: 'false',
        colSpan: 2,
        helpText:
          'Encaminha a conexão ao banco usando uma credencial SSH já cadastrada no Hub (o Host acima será acessado a partir do servidor SSH, ex.: 127.0.0.1 ou IP privado).',
      },
      {
        name: 'sshCredentialId',
        label: 'Credencial SSH vinculada',
        inputType: 'credential_select',
        credentialTypeFilter: CredentialType.SSH,
        required: true,
        isSecret: false,
        colSpan: 2,
        helpText:
          'Selecione uma conexão SSH do Hub. Recomendado utilizar uma credencial SSH já testada com status OK.',
        visibleWhen: { field: 'useSshTunnel', equals: 'true' },
      },
      {
        name: 'readOnly',
        label: 'Modo somente leitura (Read-Only)',
        inputType: 'switch',
        required: false,
        isSecret: false,
        defaultValue: 'true',
        colSpan: 2,
        helpText:
          'Ativa default_transaction_read_only=on na sessão do PostgreSQL, impedindo INSERT, UPDATE, DELETE e comandos DDL.',
      },
    ],
  },
  {
    type: CredentialType.AWS_CLI,
    label: 'AWS CLI',
    description: 'Credenciais IAM para consultas AWS CLI (Amplify, CloudWatch, EC2, S3, etc.).',
    fields: [
      {
        name: 'region',
        label: 'Região padrão',
        inputType: 'text',
        required: true,
        isSecret: false,
        defaultValue: 'us-east-1',
        placeholder: 'us-east-1 ou sa-east-1',
      },
      {
        name: 'accountAlias',
        label: 'Apelido da conta (opcional)',
        inputType: 'text',
        required: false,
        isSecret: false,
        placeholder: 'producao',
      },
      {
        name: 'accessKeyId',
        label: 'AWS Access Key ID',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'AKIA...',
      },
      {
        name: 'secretAccessKey',
        label: 'AWS Secret Access Key',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: '••••••••',
      },
    ],
  },
  {
    type: CredentialType.SUPABASE_CLI,
    label: 'Supabase CLI',
    description: 'Token de acesso e Project Ref para inspeção de logs e banco via Supabase CLI.',
    fields: [
      {
        name: 'projectRef',
        label: 'Project Ref (opcional)',
        inputType: 'text',
        required: false,
        isSecret: false,
        placeholder: 'abcdefghijklmnopqrst',
      },
      {
        name: 'accessToken',
        label: 'Supabase Access Token',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'sbp_...',
      },
    ],
  },
  {
    type: CredentialType.GITHUB_CLI,
    label: 'GitHub CLI',
    description: 'Personal Access Token (GH_TOKEN) para consultar Actions, PRs e repositórios.',
    fields: [
      {
        name: 'orgOrOwner',
        label: 'Organização / Owner padrão (opcional)',
        inputType: 'text',
        required: false,
        isSecret: false,
        placeholder: 'minha-org',
      },
      {
        name: 'token',
        label: 'GitHub Token (GH_TOKEN)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'ghp_... ou github_pat_...',
      },
    ],
  },
  {
    type: CredentialType.UPTIME_KUMA,
    label: 'Uptime Kuma',
    description: 'URL base e credenciais/API key para consultar status de monitores.',
    fields: [
      {
        name: 'baseUrl',
        label: 'URL do Uptime Kuma',
        inputType: 'text',
        required: true,
        isSecret: false,
        placeholder: 'https://status.dominio.com.br',
      },
      {
        name: 'apiKey',
        label: 'API Key / Token (opcional)',
        inputType: 'password',
        required: false,
        isSecret: true,
        placeholder: 'uk1_...',
      },
      {
        name: 'allowInsecureTls',
        label: 'Ignorar erro de certificado SSL (self-signed)',
        inputType: 'select',
        required: false,
        isSecret: false,
        defaultValue: 'false',
        options: [
          { value: 'false', label: 'Não (validar certificado SSL)' },
          { value: 'true', label: 'Sim (permitir certificado autoassinado)' },
        ],
      },
    ],
  },
  {
    type: CredentialType.PORTAINER,
    label: 'Portainer',
    description:
      'URL base e Access Token (ptr_...) para consultar stacks, containers e logs via Portainer API.',
    fields: [
      {
        name: 'baseUrl',
        label: 'URL do Portainer',
        inputType: 'text',
        required: true,
        isSecret: false,
        placeholder: 'https://portainer.dominio.com.br:9443',
      },
      {
        name: 'apiToken',
        label: 'Portainer Access Token (X-API-Key)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'ptr_...',
      },
      {
        name: 'allowInsecureTls',
        label: 'Ignorar erro de certificado SSL (self-signed)',
        inputType: 'select',
        required: false,
        isSecret: false,
        defaultValue: 'false',
        options: [
          { value: 'false', label: 'Não (validar certificado SSL)' },
          { value: 'true', label: 'Sim (permitir certificado autoassinado)' },
        ],
      },
    ],
  },
  {
    type: CredentialType.N8N,
    label: 'n8n',
    description:
      'URL base e API Key (X-N8N-API-KEY) para consultar workflows, execuções e recursos via n8n REST API.',
    fields: [
      {
        name: 'baseUrl',
        label: 'URL do n8n',
        inputType: 'text',
        required: true,
        isSecret: false,
        placeholder: 'https://n8n.dominio.com.br',
      },
      {
        name: 'apiKey',
        label: 'n8n API Key (X-N8N-API-KEY)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'eyJhbGciOi...',
      },
      {
        name: 'allowInsecureTls',
        label: 'Ignorar erro de certificado SSL (self-signed)',
        inputType: 'select',
        required: false,
        isSecret: false,
        defaultValue: 'false',
        options: [
          { value: 'false', label: 'Não (validar certificado SSL)' },
          { value: 'true', label: 'Sim (permitir certificado autoassinado)' },
        ],
      },
    ],
  },
  {
    type: CredentialType.DATADOG,
    label: 'Datadog',
    description:
      'Acesso genérico às APIs do Datadog (RUM, Logs, APM, Monitors, Métricas) via Access Token (PAT ddpat_...) ou API Key + Application Key.',
    fields: [
      {
        name: 'site',
        label: 'Site do Datadog',
        inputType: 'text',
        required: true,
        isSecret: false,
        defaultValue: 'datadoghq.com',
        placeholder: 'us5.datadoghq.com ou datadoghq.com',
      },
      {
        name: 'authMode',
        label: 'Método de autenticação',
        inputType: 'select',
        required: true,
        isSecret: false,
        defaultValue: 'pat',
        options: [
          { value: 'pat', label: 'Access Token (PAT ddpat_... — Recomendado)' },
          { value: 'legacy_keys', label: 'API Key + Application Key (Legado)' },
        ],
      },
      {
        name: 'accessToken',
        label: 'Datadog Access Token (PAT)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'ddpat_...',
        visibleWhen: { field: 'authMode', equals: 'pat' },
      },
      {
        name: 'apiKey',
        label: 'Datadog API Key (DD-API-KEY)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'Chave da organização (32 caracteres)',
        visibleWhen: { field: 'authMode', equals: 'legacy_keys' },
      },
      {
        name: 'appKey',
        label: 'Datadog Application Key (DD-APPLICATION-KEY)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'Application Key (40 caracteres)',
        visibleWhen: { field: 'authMode', equals: 'legacy_keys' },
      },
    ],
  },
  {
    type: CredentialType.GRAFANA,
    label: 'Grafana',
    description:
      'URL base e Service Account Token (glsa_...) para consultar dashboards, alertas e Data Sources (Prometheus, Loki, SQL, etc.) via Grafana HTTP API.',
    fields: [
      {
        name: 'baseUrl',
        label: 'URL do Grafana',
        inputType: 'text',
        required: true,
        isSecret: false,
        placeholder: 'https://grafana.dominio.com.br',
      },
      {
        name: 'serviceAccountToken',
        label: 'Service Account Token (glsa_...)',
        inputType: 'password',
        required: true,
        isSecret: true,
        placeholder: 'glsa_...',
      },
      {
        name: 'allowInsecureTls',
        label: 'Ignorar erro de certificado SSL (self-signed)',
        inputType: 'select',
        required: false,
        isSecret: false,
        defaultValue: 'false',
        options: [
          { value: 'false', label: 'Não (validar certificado SSL)' },
          { value: 'true', label: 'Sim (permitir certificado autoassinado)' },
        ],
      },
    ],
  },
  {
    type: CredentialType.CUSTOM_ENV,
    label: 'Variáveis Customizadas (ENV)',
    description: 'Pares chave=valor genéricos injetados como variáveis de ambiente na execução.',
    fields: [
      {
        name: 'description',
        label: 'Descrição (opcional)',
        inputType: 'text',
        required: false,
        isSecret: false,
        placeholder: 'Variáveis extras para scripts customizados',
      },
      {
        name: 'envText',
        label: 'Variáveis de Ambiente',
        inputType: 'env_vars',
        required: true,
        isSecret: true,
        placeholder: 'API_BASE_URL=https://...\nAPI_SECRET=...',
      },
    ],
  },
];
