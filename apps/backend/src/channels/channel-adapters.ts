import * as nodemailer from 'nodemailer';
import {
  ExecutionStatus,
  NotificationChannel,
  NotificationChannelType,
} from '../database/entities';
import { DEFAULT_MS_TEAMS_HEADER_FIELDS } from './channel-schemas';

export interface NotificationArtifactLink {
  id: string;
  title: string;
  filename: string;
  url: string;
  isPublic: boolean;
}

export interface NotificationPayloadContext {
  automationName: string;
  automationSlug: string;
  executionId?: string;
  executionUrl?: string;
  artifactsUrl?: string;
  artifacts?: NotificationArtifactLink[];
  status: ExecutionStatus | 'TEST';
  triggerType: string;
  durationMs?: number | null;
  providerLabel?: string | null;
  responseText: string;
}

export interface ChannelSendResult {
  ok: boolean;
  httpStatus: number | null;
  responsePayload: string;
  errorMessage: string | null;
}

export interface INotificationChannelAdapter {
  send(
    channel: NotificationChannel,
    secrets: Record<string, unknown>,
    ctx: NotificationPayloadContext,
  ): Promise<ChannelSendResult>;
}

const STATUS_META: Record<
  string,
  { label: string; color: 'Good' | 'Attention' | 'Warning' | 'Accent' | 'Default'; hex: string }
> = {
  SUCCESS: { label: 'Sucesso', color: 'Good', hex: '16A34A' },
  FAILED: { label: 'Falha', color: 'Attention', hex: 'DC2626' },
  ALERT: { label: 'Alerta', color: 'Warning', hex: 'D97706' },
  CANCELED: { label: 'Cancelada', color: 'Default', hex: '64748B' },
  SKIPPED: { label: 'Ignorada', color: 'Default', hex: '64748B' },
  TEST: { label: 'Teste de Conexão', color: 'Accent', hex: '0284C7' },
};

function truncateForTeams(text: string, maxChars = 12000): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars)}\n\n_(conteúdo truncado — abra o histórico completo no Trigger Ops)_`;
}

function renderCustomJson(template: string, ctx: NotificationPayloadContext): unknown {
  const vars: Record<string, string> = {
    'automation.name': ctx.automationName,
    'automation.slug': ctx.automationSlug,
    'execution.id': ctx.executionId || '',
    'execution.url': ctx.executionUrl || '',
    'execution.artifacts_url': ctx.artifactsUrl || '',
    'execution.artifacts_count': String(ctx.artifacts?.length ?? 0),
    'execution.status': String(ctx.status),
    'execution.trigger': ctx.triggerType,
    'execution.response': ctx.responseText,
  };

  const rendered = template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, key: string) => {
    const val = vars[key] ?? '';
    return JSON.stringify(val).slice(1, -1);
  });

  return JSON.parse(rendered);
}

export class MsTeamsAdapter implements INotificationChannelAdapter {
  async send(
    channel: NotificationChannel,
    secrets: Record<string, unknown>,
    ctx: NotificationPayloadContext,
  ): Promise<ChannelSendResult> {
    const webhookUrl = String(secrets.webhookUrl || '').trim();
    if (!webhookUrl) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: 'URL do Webhook do Microsoft Teams não configurada.',
      };
    }

    const mode = String(channel.templateConfig?.mode || 'WORKFLOW_ADAPTIVE_CARD');
    const meta = STATUS_META[String(ctx.status)] || STATUS_META.SUCCESS;
    const durationText =
      ctx.durationMs !== null && ctx.durationMs !== undefined
        ? `${(ctx.durationMs / 1000).toFixed(1)}s`
        : '—';

    let body: unknown;

    if (mode === 'CUSTOM_JSON' && typeof channel.templateConfig?.customPayloadTemplate === 'string') {
      try {
        body = renderCustomJson(channel.templateConfig.customPayloadTemplate, ctx);
      } catch (err) {
        return {
          ok: false,
          httpStatus: null,
          responsePayload: '',
          errorMessage: `Template JSON inválido: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    } else if (mode === 'LEGACY_MESSAGE_CARD') {
      body = {
        '@type': 'MessageCard',
        '@context': 'http://schema.org/extensions',
        themeColor: meta.hex,
        summary: `${ctx.automationName} — ${meta.label}`,
        title: `${ctx.automationName} (${meta.label})`,
        text: truncateForTeams(ctx.responseText),
        potentialAction: [
          ...(ctx.executionUrl
            ? [
                {
                  '@type': 'OpenUri',
                  name: 'Abrir no Trigger Ops',
                  targets: [{ os: 'default', uri: ctx.executionUrl }],
                },
              ]
            : []),
          ...(ctx.artifactsUrl
            ? [
                {
                  '@type': 'OpenUri',
                  name:
                    (ctx.artifacts?.length ?? 0) > 1
                      ? `Ver artefatos associados (${ctx.artifacts!.length})`
                      : 'Ver artefatos associados',
                  targets: [{ os: 'default', uri: ctx.artifactsUrl }],
                },
              ]
            : []),
        ],
      };
    } else {
      // Padrão oficial: Fluxos de Trabalho / Power Automate (Adaptive Card v1.4)
      const rawHeaderFields = channel.templateConfig?.headerFields;
      const enabledHeaderFields = new Set<string>(
        Array.isArray(rawHeaderFields)
          ? rawHeaderFields.map((item) => String(item))
          : DEFAULT_MS_TEAMS_HEADER_FIELDS,
      );

      const facts: Array<{ title: string; value: string }> = [];
      if (enabledHeaderFields.has('status')) {
        facts.push({ title: 'Status', value: meta.label });
      }
      if (enabledHeaderFields.has('trigger')) {
        facts.push({ title: 'Gatilho', value: ctx.triggerType });
      }
      if (enabledHeaderFields.has('duration')) {
        facts.push({ title: 'Duração', value: durationText });
      }
      if (enabledHeaderFields.has('agent') && ctx.providerLabel) {
        facts.push({ title: 'Agente', value: ctx.providerLabel });
      }

      const cardBody: Array<Record<string, unknown>> = [
        {
          type: 'TextBlock',
          text: ctx.automationName,
          weight: 'Bolder',
          size: 'Large',
          wrap: true,
        },
      ];

      if (facts.length > 0) {
        cardBody.push({
          type: 'FactSet',
          facts,
          spacing: 'Small',
        });
      }

      cardBody.push({
        type: 'TextBlock',
        text: truncateForTeams(ctx.responseText || 'Sem conteúdo retornado.'),
        wrap: true,
        separator: true,
        spacing: 'Medium',
      });

      const cardContent: Record<string, unknown> = {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        msteams: { width: 'Full' },
        body: cardBody,
      };

      const actions: Array<Record<string, unknown>> = [];
      if (ctx.executionUrl) {
        actions.push({
          type: 'Action.OpenUrl',
          title: 'Ver detalhes no Trigger Ops',
          url: ctx.executionUrl,
        });
      }
      if (ctx.artifactsUrl) {
        const count = ctx.artifacts?.length ?? 0;
        actions.push({
          type: 'Action.OpenUrl',
          title:
            count > 1 ? `Ver artefatos associados (${count})` : 'Ver artefatos associados',
          url: ctx.artifactsUrl,
        });
      }
      if (actions.length > 0) {
        cardContent.actions = actions;
      }

      body = {
        type: 'message',
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            contentUrl: null,
            content: cardContent,
          },
        ],
      };
    }

    return this.postJson(webhookUrl, body);
  }

  private async postJson(
    url: string,
    body: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<ChannelSendResult> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(extraHeaders || {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      const responsePayload = (await res.text()).slice(0, 2000);
      return {
        ok: res.ok,
        httpStatus: res.status,
        responsePayload,
        errorMessage: res.ok
          ? null
          : `HTTP ${res.status}: ${responsePayload || res.statusText}`,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: err instanceof Error ? err.message : 'Falha na requisição HTTP.',
      };
    }
  }
}

export class GenericWebhookAdapter implements INotificationChannelAdapter {
  async send(
    _channel: NotificationChannel,
    secrets: Record<string, unknown>,
    ctx: NotificationPayloadContext,
  ): Promise<ChannelSendResult> {
    const webhookUrl = String(secrets.webhookUrl || '').trim();
    if (!webhookUrl) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: 'URL do Webhook não configurada.',
      };
    }

    let extraHeaders: Record<string, string> = {};
    if (typeof secrets.headersJson === 'string' && secrets.headersJson.trim()) {
      try {
        const parsed = JSON.parse(secrets.headersJson) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') extraHeaders[k] = v;
        }
      } catch {
        return {
          ok: false,
          httpStatus: null,
          responsePayload: '',
          errorMessage: 'JSON de headers customizados inválido.',
        };
      }
    }

    const body = {
      source: 'trigger-ops',
      event: ctx.status === 'TEST' ? 'channel.test' : 'execution.completed',
      automation: { name: ctx.automationName, slug: ctx.automationSlug },
      execution: {
        id: ctx.executionId || null,
        url: ctx.executionUrl || null,
        artifactsUrl: ctx.artifactsUrl || null,
        status: ctx.status,
        triggerType: ctx.triggerType,
        durationMs: ctx.durationMs ?? null,
        provider: ctx.providerLabel || null,
      },
      artifacts: ctx.artifacts ?? [],
      response: ctx.responseText,
      timestamp: new Date().toISOString(),
    };

    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...extraHeaders,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      const responsePayload = (await res.text()).slice(0, 2000);
      return {
        ok: res.ok,
        httpStatus: res.status,
        responsePayload,
        errorMessage: res.ok
          ? null
          : `HTTP ${res.status}: ${responsePayload || res.statusText}`,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: err instanceof Error ? err.message : 'Falha na requisição HTTP.',
      };
    }
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSimpleMarkdownToHtml(text: string): string {
  const escaped = escapeHtml(text.trim() || 'Sem conteúdo retornado.');
  return escaped
    .replace(
      /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g,
      '<div style="margin:12px 0;"><img src="$2" alt="$1" style="max-width:100%;height:auto;border-radius:8px;border:1px solid #e2e8f0;display:block;" /></div>',
    )
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline;font-weight:500;">$1</a>',
    )
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(
      /`([^`]+)`/g,
      '<code style="background:#f1f5f9;padding:1px 4px;border-radius:4px;font-family:monospace;font-size:13px;">$1</code>',
    )
    .replace(/\r?\n/g, '<br />');
}

export class SmtpAdapter implements INotificationChannelAdapter {
  async send(
    channel: NotificationChannel,
    secrets: Record<string, unknown>,
    ctx: NotificationPayloadContext,
  ): Promise<ChannelSendResult> {
    const cfg = channel.templateConfig || {};
    const host = String(cfg.host || '').trim();
    const port = Number.parseInt(String(cfg.port || '465').trim(), 10) || 465;
    const security = String(cfg.security || 'AUTO').toUpperCase();
    const username = String(cfg.username || '').trim();
    const password = String(secrets.password || '').trim();
    const from = String(cfg.from || '').trim();
    const rawTo = String(cfg.to || '').trim();
    const subjectPrefix = String(cfg.subjectPrefix ?? '').trim();

    if (!host) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: 'Servidor SMTP (host) não configurado.',
      };
    }
    if (!from) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: 'Remetente (From) não configurado.',
      };
    }

    const recipients = rawTo
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (recipients.length === 0) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage: 'Nenhum destinatário (To) configurado.',
      };
    }

    const meta = STATUS_META[String(ctx.status)] || STATUS_META.SUCCESS;
    const durationText =
      ctx.durationMs !== null && ctx.durationMs !== undefined
        ? `${(ctx.durationMs / 1000).toFixed(1)}s`
        : '—';

    const rawHeaderFields = cfg.headerFields;
    const enabledHeaderFields = new Set<string>(
      Array.isArray(rawHeaderFields)
        ? rawHeaderFields.map((item) => String(item))
        : DEFAULT_MS_TEAMS_HEADER_FIELDS,
    );

    const facts: Array<{ title: string; value: string }> = [];
    if (enabledHeaderFields.has('status')) {
      facts.push({ title: 'Status', value: meta.label });
    }
    if (enabledHeaderFields.has('trigger')) {
      facts.push({ title: 'Gatilho', value: ctx.triggerType });
    }
    if (enabledHeaderFields.has('duration')) {
      facts.push({ title: 'Duração', value: durationText });
    }
    if (enabledHeaderFields.has('agent') && ctx.providerLabel) {
      facts.push({ title: 'Agente', value: ctx.providerLabel });
    }

    const subject = subjectPrefix
      ? `${subjectPrefix} ${ctx.automationName}`
      : ctx.automationName;

    const textParts: string[] = [ctx.automationName];
    if (facts.length > 0) {
      textParts.push(facts.map((f) => `${f.title}: ${f.value}`).join('\n'));
    }
    textParts.push(ctx.responseText.trim() || 'Sem conteúdo retornado.');
    if (ctx.executionUrl) {
      textParts.push(`Ver detalhes no Trigger Ops: ${ctx.executionUrl}`);
    }
    if (ctx.artifactsUrl) {
      textParts.push(`Ver artefatos associados: ${ctx.artifactsUrl}`);
    }
    const textBody = textParts.join('\n\n');

    const factsHtml =
      facts.length > 0
        ? `<table style="width:100%;border-collapse:collapse;margin:0 0 16px 0;font-size:13px;color:#334155;">${facts
            .map(
              (f) =>
                `<tr><td style="padding:4px 12px 4px 0;font-weight:600;width:110px;vertical-align:top;">${escapeHtml(f.title)}</td><td style="padding:4px 0;vertical-align:top;">${escapeHtml(f.value)}</td></tr>`,
            )
            .join('')}</table>`
        : '';

    const actionButtons: string[] = [];
    if (ctx.executionUrl) {
      actionButtons.push(
        `<a href="${escapeHtml(ctx.executionUrl)}" style="display:inline-block;padding:10px 16px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;margin-right:8px;">Ver detalhes no Trigger Ops</a>`,
      );
    }
    if (ctx.artifactsUrl) {
      const count = ctx.artifacts?.length ?? 0;
      const label =
        count > 1 ? `Ver artefatos associados (${count})` : 'Ver artefatos associados';
      actionButtons.push(
        `<a href="${escapeHtml(ctx.artifactsUrl)}" style="display:inline-block;padding:10px 16px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">${escapeHtml(label)}</a>`,
      );
    }
    const actionHtml =
      actionButtons.length > 0
        ? `<div style="margin-top:20px;">${actionButtons.join('')}</div>`
        : '';

    const htmlBody = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">
    <h2 style="margin:0 0 16px 0;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(ctx.automationName)}</h2>
    ${factsHtml}
    <div style="border-top:1px solid #e2e8f0;padding-top:16px;font-size:14px;line-height:1.6;color:#1e293b;">
      ${formatSimpleMarkdownToHtml(ctx.responseText)}
    </div>
    ${actionHtml}
  </div>
</body>
</html>`;

    const transportOptions: nodemailer.TransportOptions & {
      host: string;
      port: number;
      secure: boolean;
      requireTLS?: boolean;
      ignoreTLS?: boolean;
      auth?: { user: string; pass: string };
      connectionTimeout: number;
      greetingTimeout: number;
      socketTimeout: number;
    } = {
      host,
      port,
      secure: security === 'TLS' || (security === 'AUTO' && (port === 465 || port === 2465)),
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    };

    if (security === 'STARTTLS') {
      transportOptions.requireTLS = true;
    } else if (security === 'NONE') {
      transportOptions.ignoreTLS = true;
    }

    if (username || password) {
      transportOptions.auth = {
        user: username,
        pass: password,
      };
    }

    try {
      const transporter = nodemailer.createTransport(transportOptions);
      const info = await transporter.sendMail({
        from,
        to: recipients.join(', '),
        subject,
        text: textBody,
        html: htmlBody,
      });

      const summary = [
        info.response ? `SMTP: ${info.response}` : null,
        info.messageId ? `Message-ID: ${info.messageId}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      return {
        ok: true,
        httpStatus: null,
        responsePayload: summary.slice(0, 2000),
        errorMessage: null,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        responsePayload: '',
        errorMessage:
          err instanceof Error ? err.message : 'Falha ao enviar e-mail via SMTP.',
      };
    }
  }
}

export function getChannelAdapter(type: NotificationChannelType): INotificationChannelAdapter {
  switch (type) {
    case NotificationChannelType.MS_TEAMS:
      return new MsTeamsAdapter();
    case NotificationChannelType.SMTP:
      return new SmtpAdapter();
    case NotificationChannelType.GENERIC_WEBHOOK:
    default:
      return new GenericWebhookAdapter();
  }
}
