export const WEBHOOK_FILTER_PRESETS_SETTING_KEY = 'webhooks.filter_presets';

export interface WebhookFilterPresetItem {
  id: string;
  title: string;
  description: string;
  path: string;
  equals: string;
  isBuiltIn: boolean;
  createdAt?: string | null;
}

export const BUILTIN_WEBHOOK_FILTER_PRESETS: WebhookFilterPresetItem[] = [
  {
    id: 'builtin:uptime-kuma-down',
    title: 'Uptime Kuma (DOWN)',
    description: 'Aciona quando Uptime Kuma reporta indisponibilidade',
    path: 'heartbeat.status',
    equals: '0',
    isBuiltIn: true,
  },
  {
    id: 'builtin:github-actions-failure',
    title: 'GitHub Actions (Falha)',
    description: 'Aciona quando workflow do GitHub Actions falha',
    path: 'workflow_run.conclusion',
    equals: 'failure',
    isBuiltIn: true,
  },
];
