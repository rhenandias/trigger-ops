import { CredentialType } from '../database/entities';

export interface CredentialFieldSchema {
  name: string;
  label: string;
  inputType: 'text' | 'password' | 'textarea' | 'number' | 'select';
  required: boolean;
  isSecret: boolean;
  placeholder?: string;
  defaultValue?: string;
  options?: { value: string; label: string }[];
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
        label: 'Variáveis (uma por linha: CHAVE=VALOR)',
        inputType: 'textarea',
        required: true,
        isSecret: true,
        placeholder: 'API_BASE_URL=https://...\nAPI_SECRET=...',
      },
    ],
  },
];
