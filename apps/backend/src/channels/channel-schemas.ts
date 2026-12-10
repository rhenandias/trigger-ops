import { NotificationChannelType } from "../database/entities";

export const DEFAULT_MS_TEAMS_HEADER_FIELDS = [
  "status",
  "trigger",
  "duration",
  "agent",
] as const;

export interface ChannelFieldSchema {
  name: string;
  label: string;
  inputType: "text" | "password" | "textarea" | "select" | "checkbox-group";
  required: boolean;
  isSecret: boolean;
  colSpan?: 1 | 2;
  placeholder?: string;
  defaultValue?: string | string[];
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface ChannelTypeSchema {
  type: NotificationChannelType;
  label: string;
  description: string;
  fields: ChannelFieldSchema[];
}

export const CHANNEL_TYPE_SCHEMAS: ChannelTypeSchema[] = [
  {
    type: NotificationChannelType.MS_TEAMS,
    label: "Microsoft Teams",
    description:
      "Envia cartões adaptáveis ou payloads customizados para chats e canais do Teams via Fluxos de Trabalho (Power Automate / Workflows).",
    fields: [
      {
        name: "webhookUrl",
        label: "URL do Webhook (Fluxo de Trabalho)",
        inputType: "password",
        required: true,
        isSecret: true,
        placeholder:
          "https://...environment.api.powerplatform.com:443/powerautomate/...",
      },
      {
        name: "mode",
        label: "Modo de Payload",
        inputType: "select",
        required: true,
        isSecret: false,
        defaultValue: "WORKFLOW_ADAPTIVE_CARD",
        options: [
          {
            value: "WORKFLOW_ADAPTIVE_CARD",
            label: "Fluxo de Trabalho — Adaptive Card v1.4 (Recomendado)",
          },
          {
            value: "CUSTOM_JSON",
            label: "Payload JSON Customizado",
          },
          {
            value: "LEGACY_MESSAGE_CARD",
            label: "MessageCard Legado (Office 365 Connector)",
          },
        ],
      },
      {
        name: "headerFields",
        label: "Informações no cabeçalho da notificação",
        inputType: "checkbox-group",
        required: false,
        isSecret: false,
        defaultValue: [...DEFAULT_MS_TEAMS_HEADER_FIELDS],
        options: [
          { value: "status", label: "Status" },
          { value: "trigger", label: "Gatilho" },
          { value: "duration", label: "Duração" },
          { value: "agent", label: "Agente" },
        ],
      },
      {
        name: "customPayloadTemplate",
        label: "Template JSON Customizado (apenas modo CUSTOM_JSON)",
        inputType: "textarea",
        required: false,
        isSecret: false,
        placeholder:
          '{\n  "title": "{{automation.name}}",\n  "status": "{{execution.status}}",\n  "message": "{{execution.response}}"\n}',
      },
    ],
  },
  {
    type: NotificationChannelType.GENERIC_WEBHOOK,
    label: "Webhook Genérico",
    description:
      "Envia requisição HTTP POST JSON estruturada para qualquer endpoint externo.",
    fields: [
      {
        name: "webhookUrl",
        label: "URL de Destino",
        inputType: "password",
        required: true,
        isSecret: true,
        placeholder: "https://hooks.exemplo.com.br/trigger-ops",
      },
      {
        name: "headersJson",
        label: "Headers HTTP Customizados (JSON opcional)",
        inputType: "textarea",
        required: false,
        isSecret: true,
        placeholder: '{\n  "Authorization": "Bearer ..."\n}',
      },
    ],
  },
  {
    type: NotificationChannelType.SMTP,
    label: "E-mail (SMTP)",
    description:
      "Envia notificações por e-mail utilizando qualquer servidor SMTP compatível.",
    fields: [
      {
        name: "host",
        label: "Servidor SMTP (Host)",
        inputType: "text",
        required: true,
        isSecret: false,
        colSpan: 1,
        placeholder: "smtp.host.com",
      },
      {
        name: "port",
        label: "Porta",
        inputType: "text",
        required: true,
        isSecret: false,
        colSpan: 1,
        defaultValue: "465",
        placeholder: "465 ou 587",
      },
      {
        name: "security",
        label: "Criptografia / Segurança",
        inputType: "select",
        required: true,
        isSecret: false,
        defaultValue: "AUTO",
        options: [
          {
            value: "AUTO",
            label: "Automático (SSL/TLS na 465, STARTTLS nas demais)",
          },
          {
            value: "TLS",
            label: "SSL/TLS Implícito (porta 465)",
          },
          {
            value: "STARTTLS",
            label: "STARTTLS Obrigatório (porta 587)",
          },
          {
            value: "NONE",
            label: "Sem criptografia (apenas rede interna)",
          },
        ],
      },
      {
        name: "username",
        label: "Usuário SMTP",
        inputType: "text",
        required: false,
        isSecret: false,
        colSpan: 1,
        placeholder: "user",
      },
      {
        name: "password",
        label: "Senha",
        inputType: "password",
        required: false,
        isSecret: true,
        colSpan: 1,
        placeholder: "***",
      },
      {
        name: "from",
        label: "Remetente (From)",
        inputType: "text",
        required: true,
        isSecret: false,
        colSpan: 1,
        placeholder: "Trigger Ops <notificacoes@seudominio.com.br>",
      },
      {
        name: "subjectPrefix",
        label: "Prefixo do Assunto (opcional)",
        inputType: "text",
        required: false,
        isSecret: false,
        colSpan: 1,
        defaultValue: "[Trigger Ops]",
        placeholder: "[Trigger Ops]",
      },
      {
        name: "to",
        label: "Destinatários (To)",
        inputType: "textarea",
        required: true,
        isSecret: false,
        placeholder: "time@empresa.com.br, ops@empresa.com.br",
      },
      {
        name: "headerFields",
        label: "Informações no cabeçalho do e-mail",
        inputType: "checkbox-group",
        required: false,
        isSecret: false,
        defaultValue: [...DEFAULT_MS_TEAMS_HEADER_FIELDS],
        options: [
          { value: "status", label: "Status" },
          { value: "trigger", label: "Gatilho" },
          { value: "duration", label: "Duração" },
          { value: "agent", label: "Agente" },
        ],
      },
    ],
  },
];
