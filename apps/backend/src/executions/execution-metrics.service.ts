import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AiProvider,
  Automation,
  DeliveryStatus,
  Execution,
  ExecutionArtifact,
  ExecutionDelivery,
  ExecutionMode,
  ExecutionStatus,
  TriggerType,
} from '../database/entities';

export type PlatformMetricsSourceScope = 'all' | 'automations' | 'playground' | string;
export type PlatformTimelineGranularity = 'day' | 'week' | 'month';

export interface PlatformMetricsQuery {
  days?: number | null;
  sourceScope?: PlatformMetricsSourceScope;
  timezone?: string;
  excludeSkipped?: boolean;
}

export interface PlatformTimelinePoint {
  date: string;
  label: string;
  executions: number;
  successCount: number;
  alertCount: number;
  failedCount: number;
  otherCount: number;
  openCount: number;
  resolvedCount: number;
  artifactsCount: number;
  executionsWithArtifacts: number;
}

export interface PlatformHourBucket {
  hour: number;
  label: string;
  executions: number;
  automatedCount: number;
  manualCount: number;
  failedOrAlertCount: number;
  artifactsCount: number;
}

export interface PlatformWeekdayBucket {
  day: number;
  shortLabel: string;
  fullLabel: string;
  isWeekend: boolean;
  executions: number;
  automatedCount: number;
  manualCount: number;
  failedOrAlertCount: number;
  artifactsCount: number;
}

export interface PlatformPunchcardCell {
  day: number;
  hour: number;
  executions: number;
}

export interface PlatformCalendarDay {
  date: string;
  weekday: number;
  executions: number;
  artifactsCount: number;
  automationsCount: number;
  openCount: number;
  failedOrAlertCount: number;
}

export interface PlatformActivityCalendar {
  startDate: string;
  endDate: string;
  totalDays: number;
  activeDays: number;
  maxDailyExecutions: number;
  longestStreakDays: number;
  currentStreakDays: number;
  cappedToYear: boolean;
  days: PlatformCalendarDay[];
}

export interface PlatformModelMetric {
  key: string;
  model: string;
  isDefaultAlias: boolean;
  providerSlug: string;
  providerName: string;
  driver: string | null;
  executions: number;
  aiSharePct: number;
  totalSharePct: number;
  successCount: number;
  alertCount: number;
  failedCount: number;
  otherCount: number;
  successRatePct: number;
  avgDurationMs: number | null;
  artifactsCount: number;
  executionsWithArtifactsCount: number;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  executionsWithTokenData: number;
  automationsCount: number;
  lastUsedAt: string;
}

export interface PlatformProviderMetric {
  key: string;
  providerSlug: string | null;
  providerName: string;
  driver: string | null;
  isScriptOnly: boolean;
  executions: number;
  sharePct: number;
  modelsCount: number;
  successCount: number;
  alertCount: number;
  failedCount: number;
  avgDurationMs: number | null;
  artifactsCount: number;
  totalTokens: number;
}

export interface PlatformAutomationMetric {
  id: string;
  name: string;
  slug: string;
  category: string;
  executionMode: ExecutionMode;
  isEnabled: boolean;
  isPlayground: boolean;
  isDeleted: boolean;
  cronEnabled: boolean;
  cronExpression: string | null;
  webhookEnabled: boolean;
  allowManual: boolean;
  artifactsEnabled: boolean;
  configuredModel: string | null;
  configuredProviderName: string | null;
  configuredDriver: string | null;
  executions: number;
  sharePct: number;
  successCount: number;
  alertCount: number;
  failedCount: number;
  otherCount: number;
  skippedCount: number;
  successRatePct: number;
  openCount: number;
  openCriticalCount: number;
  resolvedCount: number;
  resolutionRatePct: number;
  artifactsCount: number;
  executionsWithArtifactsCount: number;
  artifactGenerationRatePct: number;
  avgDurationMs: number | null;
  firstExecutionAt: string | null;
  lastExecutionAt: string | null;
}

export interface PlatformTriggerMetric {
  triggerType: TriggerType;
  label: string;
  isAutomated: boolean;
  executions: number;
  sharePct: number;
  successCount: number;
  alertCount: number;
  failedCount: number;
  openCount: number;
  artifactsCount: number;
}

export interface PlatformArtifactExtensionMetric {
  extension: string;
  executionsCount: number;
  artifactsCount: number;
  sharePct: number;
  publicCount: number;
  totalBytes: number;
}

export interface PlatformDiagnosticItem {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'positive';
  category: 'attention' | 'reliability' | 'unused' | 'artifacts' | 'automation' | 'notifications';
  title: string;
  description: string;
  count: number;
  affectedNames: string[];
  actionTarget?: 'executions_open' | 'automations' | 'artifacts' | 'channels';
}

export interface PlatformMetricsResponse {
  scope: {
    days: number | null;
    since: string | null;
    sourceScope: string;
    timezone: string;
    excludeSkipped: boolean;
    generatedAt: string;
    automations: Array<{
      id: string;
      name: string;
      slug: string;
      category: string;
      isEnabled: boolean;
    }>;
  };
  summary: {
    totalExecutions: number;
    observedSkippedExecutions: number;
    inProgressCount: number;
    successCount: number;
    alertCount: number;
    failedCount: number;
    canceledCount: number;
    skippedCount: number;
    successRatePct: number;
    openExecutionsCount: number;
    openCriticalCount: number;
    openAlertCount: number;
    openFailedCount: number;
    openSuccessCount: number;
    openOtherCount: number;
    resolvedExecutionsCount: number;
    resolutionRatePct: number;
    criticalResolutionRatePct: number;
    avgTimeToResolveMs: number | null;
    oldestOpenAt: string | null;
    oldestCriticalOpenAt: string | null;
    totalCatalogAutomationsCount: number;
    enabledCatalogAutomationsCount: number;
    executedAutomationsCount: number;
    unusedEnabledAutomationsCount: number;
    playgroundExecutionsCount: number;
    automatedExecutionsCount: number;
    automatedSharePct: number;
    aiExecutionsCount: number;
    scriptOnlyExecutionsCount: number;
    distinctModelsCount: number;
    distinctProvidersCount: number;
    topModel: { model: string; providerName: string; executions: number; sharePct: number } | null;
    topAutomation: { id: string; name: string; executions: number; sharePct: number } | null;
    totalArtifactsCount: number;
    publicArtifactsCount: number;
    privateArtifactsCount: number;
    totalArtifactBytes: number;
    executionsWithArtifactsCount: number;
    executionsWithArtifactsPct: number;
    automationsWithArtifactsCount: number;
    automationsArtifactsEnabledCount: number;
    playgroundGeneratedArtifacts: boolean;
    avgArtifactsPerGeneratingExecution: number;
    totalTokens: number;
    executionsWithTokenData: number;
    avgDurationMs: number | null;
    medianDurationMs: number | null;
    p90DurationMs: number | null;
    activeDays: number;
    avgExecutionsPerActiveDay: number;
    weekendExecutionsCount: number;
    weekendExecutionsPct: number;
    businessHoursExecutionsCount: number;
    businessHoursExecutionsPct: number;
    peakHour: { hour: number; label: string; executions: number } | null;
    peakWeekday: { day: number; label: string; executions: number } | null;
    deliveries: {
      total: number;
      sent: number;
      failed: number;
      pending: number;
      skipped: number;
    };
  };
  timeline: {
    granularity: PlatformTimelineGranularity;
    points: PlatformTimelinePoint[];
  };
  byHour: PlatformHourBucket[];
  byWeekday: PlatformWeekdayBucket[];
  punchcard: {
    maxCellExecutions: number;
    cells: PlatformPunchcardCell[];
  };
  activityCalendar: PlatformActivityCalendar;
  models: PlatformModelMetric[];
  providers: PlatformProviderMetric[];
  automations: PlatformAutomationMetric[];
  triggers: PlatformTriggerMetric[];
  artifactExtensions: PlatformArtifactExtensionMetric[];
  diagnostics: PlatformDiagnosticItem[];
}

interface LocalDateParts {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  weekday: number;
}

interface RawExecutionRow {
  id: string;
  automationId: string | null;
  triggerType: TriggerType;
  status: ExecutionStatus;
  aiProviderUsed: string | null;
  aiModelUsed: string | null;
  tokenUsage: Record<string, unknown> | string | null;
  durationMs: number | string | null;
  isResolved: boolean | string;
  resolvedAt: Date | string | null;
  createdAt: Date | string;
  playgroundTitle: string | null;
  playgroundMode: ExecutionMode | null;
}

interface RawArtifactRow {
  id: string;
  executionId: string;
  automationId: string | null;
  filename: string;
  sizeBytes: number | string;
  isPublic: boolean | string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const WEEKDAY_LABELS: Array<{
  day: number;
  shortLabel: string;
  fullLabel: string;
  isWeekend: boolean;
}> = [
  { day: 0, shortLabel: 'Dom', fullLabel: 'Domingo', isWeekend: true },
  { day: 1, shortLabel: 'Seg', fullLabel: 'Segunda-feira', isWeekend: false },
  { day: 2, shortLabel: 'Ter', fullLabel: 'Terça-feira', isWeekend: false },
  { day: 3, shortLabel: 'Qua', fullLabel: 'Quarta-feira', isWeekend: false },
  { day: 4, shortLabel: 'Qui', fullLabel: 'Quinta-feira', isWeekend: false },
  { day: 5, shortLabel: 'Sex', fullLabel: 'Sexta-feira', isWeekend: false },
  { day: 6, shortLabel: 'Sáb', fullLabel: 'Sábado', isWeekend: true },
];

const SHORT_MONTHS_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const TRIGGER_META: Record<TriggerType, { label: string; isAutomated: boolean }> = {
  [TriggerType.CRON]: { label: 'Agendamento (Cron)', isAutomated: true },
  [TriggerType.WEBHOOK]: { label: 'Webhook', isAutomated: true },
  [TriggerType.API]: { label: 'API Externa', isAutomated: true },
  [TriggerType.MANUAL]: { label: 'Disparo Manual', isAutomated: false },
  [TriggerType.PLAYGROUND]: { label: 'Playground', isAutomated: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseBool(val: unknown): boolean {
  return val === true || val === 'true' || val === 't' || val === 1 || val === '1';
}

function extractTokenCounts(raw: Record<string, unknown> | string | null): {
  hasData: boolean;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
} {
  if (!raw) {
    return { hasData: false, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  }
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return { hasData: false, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
    }
  } else if (typeof raw === 'object') {
    obj = raw;
  }
  if (!obj) {
    return { hasData: false, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  }

  const num = (v: unknown): number => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };

  const inputTokens =
    num(obj.inputTokens) ||
    num(obj.input_tokens) ||
    num(obj.promptTokens) ||
    num(obj.prompt_tokens);
  const outputTokens =
    num(obj.outputTokens) ||
    num(obj.output_tokens) ||
    num(obj.completionTokens) ||
    num(obj.completion_tokens);
  const explicitTotal = num(obj.totalTokens) || num(obj.total_tokens);
  const totalTokens = explicitTotal || inputTokens + outputTokens;

  return {
    hasData: totalTokens > 0 || inputTokens > 0 || outputTokens > 0,
    inputTokens,
    outputTokens,
    totalTokens,
  };
}

function computePercentile(sortedAsc: number[], p: number): number | null {
  if (sortedAsc.length === 0) return null;
  if (sortedAsc.length === 1) return Math.round(sortedAsc[0]);
  const pos = (sortedAsc.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sortedAsc[base + 1] ?? sortedAsc[base];
  return Math.round(sortedAsc[base] + rest * (next - sortedAsc[base]));
}

function extractExtension(filename: string): string {
  const clean = (filename || '').trim().toLowerCase();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) {
    return '(sem ext.)';
  }
  return clean.slice(lastDot);
}

@Injectable()
export class ExecutionMetricsService {
  constructor(
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    @InjectRepository(ExecutionArtifact)
    private readonly artifactsRepo: Repository<ExecutionArtifact>,
    @InjectRepository(ExecutionDelivery)
    private readonly deliveriesRepo: Repository<ExecutionDelivery>,
    @InjectRepository(Automation)
    private readonly automationsRepo: Repository<Automation>,
    @InjectRepository(AiProvider)
    private readonly aiProvidersRepo: Repository<AiProvider>,
  ) {}

  private resolveValidTimezone(tz?: string): string {
    const candidate = (tz || '').trim() || 'America/Sao_Paulo';
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
      return candidate;
    } catch {
      return 'America/Sao_Paulo';
    }
  }

  private createDatePartsExtractor(timeZone: string): (date: Date) => LocalDateParts {
    const dtf = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    });

    return (date: Date): LocalDateParts => {
      const parts = dtf.formatToParts(date);
      let yearStr = '1970';
      let monthStr = '01';
      let dayStr = '01';
      let hourStr = '00';
      let weekdayStr = 'Thu';

      for (const p of parts) {
        if (p.type === 'year') yearStr = p.value;
        else if (p.type === 'month') monthStr = p.value;
        else if (p.type === 'day') dayStr = p.value;
        else if (p.type === 'hour') hourStr = p.value;
        else if (p.type === 'weekday') weekdayStr = p.value;
      }

      const rawHour = parseInt(hourStr, 10);
      const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;
      const year = parseInt(yearStr, 10) || 1970;
      const month = parseInt(monthStr, 10) || 1;
      const day = parseInt(dayStr, 10) || 1;
      const weekday = WEEKDAY_MAP[weekdayStr] ?? 0;

      return {
        dateKey: `${yearStr}-${monthStr}-${dayStr}`,
        year,
        month,
        day,
        hour,
        weekday,
      };
    };
  }

  private parseUtcDateKey(dateKey: string): Date {
    const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
    return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  }

  private formatUtcDateKey(d: Date): string {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private getMondayDateKey(dateKey: string): string {
    const d = this.parseUtcDateKey(dateKey);
    const dow = d.getUTCDay();
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    d.setUTCDate(d.getUTCDate() + diffToMonday);
    return this.formatUtcDateKey(d);
  }

  private getMonthKey(dateKey: string): string {
    return `${dateKey.slice(0, 7)}-01`;
  }

  private formatBucketLabel(bucketKey: string, granularity: PlatformTimelineGranularity): string {
    const [yStr, mStr, dStr] = bucketKey.split('-');
    const monthIdx = Math.max(0, Math.min(11, (parseInt(mStr, 10) || 1) - 1));
    const monthShort = SHORT_MONTHS_PT[monthIdx];
    if (granularity === 'month') {
      return `${monthShort}/${yStr.slice(2)}`;
    }
    return `${dStr}/${mStr}`;
  }

  async getMetrics(query: PlatformMetricsQuery): Promise<PlatformMetricsResponse> {
    const timezone = this.resolveValidTimezone(query.timezone);
    const extractParts = this.createDatePartsExtractor(timezone);
    const excludeSkipped = query.excludeSkipped !== false;

    const rawScope = (query.sourceScope || 'all').trim();
    const isSpecificAutomation = UUID_RE.test(rawScope);
    const sourceScope = isSpecificAutomation
      ? rawScope
      : rawScope === 'automations' || rawScope === 'playground'
        ? rawScope
        : 'all';

    const rawDays = query.days;
    const days =
      rawDays !== undefined && rawDays !== null && Number.isFinite(rawDays) && rawDays > 0
        ? Math.min(Math.max(Math.floor(rawDays), 1), 3650)
        : null;

    const now = new Date();
    const nowMs = now.getTime();
    const todayParts = extractParts(now);

    let sinceDate: Date | null = null;
    let sinceDateKey: string | null = null;
    if (days !== null) {
      sinceDate = new Date(nowMs - days * 86_400_000);
      sinceDateKey = extractParts(sinceDate).dateKey;
    }

    const [allAutomationsWithDeleted, allProviders] = await Promise.all([
      this.automationsRepo.find({
        withDeleted: true,
        relations: ['aiProvider'],
        order: { name: 'ASC' },
      }),
      this.aiProvidersRepo.find(),
    ]);

    const activeAutomations = allAutomationsWithDeleted.filter((a) => !a.deletedAt);
    const automationById = new Map<string, Automation>();
    for (const a of allAutomationsWithDeleted) {
      automationById.set(a.id, a);
    }

    if (isSpecificAutomation && !automationById.has(sourceScope)) {
      throw new NotFoundException('Automação selecionada não foi encontrada.');
    }

    const providerBySlug = new Map<string, AiProvider>();
    for (const p of allProviders) {
      providerBySlug.set(p.slug, p);
    }

    // Busca leve de execuções (sem rawLogs, aiResponse, inputArgs ou structuredOutput)
    const execQb = this.executionsRepo
      .createQueryBuilder('exec')
      .select('exec.id', 'id')
      .addSelect('exec.automationId', 'automationId')
      .addSelect('exec.triggerType', 'triggerType')
      .addSelect('exec.status', 'status')
      .addSelect('exec.aiProviderUsed', 'aiProviderUsed')
      .addSelect('exec.aiModelUsed', 'aiModelUsed')
      .addSelect('exec.tokenUsage', 'tokenUsage')
      .addSelect('exec.durationMs', 'durationMs')
      .addSelect('exec.isResolved', 'isResolved')
      .addSelect('exec.resolvedAt', 'resolvedAt')
      .addSelect('exec.createdAt', 'createdAt')
      .addSelect("exec.playground_config->>'title'", 'playgroundTitle')
      .addSelect("exec.playground_config->>'executionMode'", 'playgroundMode')
      .where('exec.deletedAt IS NULL');

    const artQb = this.artifactsRepo
      .createQueryBuilder('ea')
      .innerJoin(Execution, 'exec', 'exec.id = ea.executionId AND exec.deletedAt IS NULL')
      .select('ea.id', 'id')
      .addSelect('ea.executionId', 'executionId')
      .addSelect('ea.automationId', 'automationId')
      .addSelect('ea.filename', 'filename')
      .addSelect('ea.sizeBytes', 'sizeBytes')
      .addSelect('ea.isPublic', 'isPublic')
      .where('ea.deletedAt IS NULL');

    const delivQb = this.deliveriesRepo
      .createQueryBuilder('ed')
      .innerJoin(Execution, 'exec', 'exec.id = ed.executionId AND exec.deletedAt IS NULL')
      .select('ed.status', 'status')
      .addSelect('COUNT(ed.id)', 'count');

    if (sinceDate) {
      execQb.andWhere('exec.createdAt >= :sinceDate', { sinceDate });
      artQb.andWhere('exec.createdAt >= :sinceDate', { sinceDate });
      delivQb.andWhere('exec.createdAt >= :sinceDate', { sinceDate });
    }

    if (isSpecificAutomation) {
      execQb.andWhere('exec.automationId = :autoId', { autoId: sourceScope });
      artQb.andWhere('exec.automationId = :autoId', { autoId: sourceScope });
      delivQb.andWhere('exec.automationId = :autoId', { autoId: sourceScope });
    } else if (sourceScope === 'automations') {
      execQb.andWhere('exec.triggerType != :pgTrigger', { pgTrigger: TriggerType.PLAYGROUND });
      artQb.andWhere('exec.triggerType != :pgTrigger', { pgTrigger: TriggerType.PLAYGROUND });
      delivQb.andWhere('exec.triggerType != :pgTrigger', { pgTrigger: TriggerType.PLAYGROUND });
    } else if (sourceScope === 'playground') {
      execQb.andWhere('exec.triggerType = :pgTrigger', { pgTrigger: TriggerType.PLAYGROUND });
      artQb.andWhere('exec.triggerType = :pgTrigger', { pgTrigger: TriggerType.PLAYGROUND });
      delivQb.andWhere('exec.triggerType = :pgTrigger', { pgTrigger: TriggerType.PLAYGROUND });
    }

    if (excludeSkipped) {
      artQb.andWhere('exec.status != :skippedStatus', { skippedStatus: ExecutionStatus.SKIPPED });
      delivQb.andWhere('exec.status != :skippedStatus', { skippedStatus: ExecutionStatus.SKIPPED });
    }

    execQb.orderBy('exec.createdAt', 'ASC');
    delivQb.groupBy('ed.status');

    const [allMatchedExecs, matchedArtifacts, rawDeliveries] = await Promise.all([
      execQb.getRawMany<RawExecutionRow>(),
      artQb.getRawMany<RawArtifactRow>(),
      delivQb.getRawMany<{ status: DeliveryStatus; count: string }>(),
    ]);

    const observedSkippedExecutions = allMatchedExecs.filter(
      (e) => e.status === ExecutionStatus.SKIPPED,
    ).length;

    const skippedByAutomation = new Map<string, number>();
    for (const e of allMatchedExecs) {
      if (e.status === ExecutionStatus.SKIPPED && e.automationId) {
        skippedByAutomation.set(
          e.automationId,
          (skippedByAutomation.get(e.automationId) ?? 0) + 1,
        );
      }
    }

    const effectiveExecs = excludeSkipped
      ? allMatchedExecs.filter((e) => e.status !== ExecutionStatus.SKIPPED)
      : allMatchedExecs;

    // Indexa artefatos por execução e extensões
    const artifactsByExecId = new Map<string, number>();
    let totalArtifactsCount = 0;
    let publicArtifactsCount = 0;
    let totalArtifactBytes = 0;
    const extMap = new Map<
      string,
      {
        artifactsCount: number;
        publicCount: number;
        totalBytes: number;
        execIds: Set<string>;
      }
    >();

    for (const art of matchedArtifacts) {
      totalArtifactsCount += 1;
      const isPub = parseBool(art.isPublic);
      if (isPub) publicArtifactsCount += 1;
      const sizeBytes = Number(art.sizeBytes) || 0;
      totalArtifactBytes += sizeBytes;

      artifactsByExecId.set(
        art.executionId,
        (artifactsByExecId.get(art.executionId) ?? 0) + 1,
      );

      const ext = extractExtension(art.filename);
      let extBucket = extMap.get(ext);
      if (!extBucket) {
        extBucket = {
          artifactsCount: 0,
          publicCount: 0,
          totalBytes: 0,
          execIds: new Set<string>(),
        };
        extMap.set(ext, extBucket);
      }
      extBucket.artifactsCount += 1;
      if (isPub) extBucket.publicCount += 1;
      extBucket.totalBytes += sizeBytes;
      extBucket.execIds.add(art.executionId);
    }

    const deliveriesSummary = {
      total: 0,
      sent: 0,
      failed: 0,
      pending: 0,
      skipped: 0,
    };
    for (const d of rawDeliveries) {
      const c = parseInt(d.count, 10) || 0;
      deliveriesSummary.total += c;
      if (d.status === DeliveryStatus.SENT) deliveriesSummary.sent += c;
      else if (d.status === DeliveryStatus.FAILED) deliveriesSummary.failed += c;
      else if (d.status === DeliveryStatus.PENDING) deliveriesSummary.pending += c;
      else if (d.status === DeliveryStatus.SKIPPED) deliveriesSummary.skipped += c;
    }

    // Estruturas de agregação
    const byHour: PlatformHourBucket[] = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}h`,
      executions: 0,
      automatedCount: 0,
      manualCount: 0,
      failedOrAlertCount: 0,
      artifactsCount: 0,
    }));

    const byWeekday: PlatformWeekdayBucket[] = WEEKDAY_LABELS.map((w) => ({
      ...w,
      executions: 0,
      automatedCount: 0,
      manualCount: 0,
      failedOrAlertCount: 0,
      artifactsCount: 0,
    }));

    const punchMatrix: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0),
    );

    const triggerCounts = new Map<
      TriggerType,
      {
        executions: number;
        successCount: number;
        alertCount: number;
        failedCount: number;
        openCount: number;
        artifactsCount: number;
      }
    >();
    for (const tt of Object.values(TriggerType)) {
      triggerCounts.set(tt, {
        executions: 0,
        successCount: 0,
        alertCount: 0,
        failedCount: 0,
        openCount: 0,
        artifactsCount: 0,
      });
    }

    const modelsMap = new Map<
      string,
      {
        model: string;
        isDefaultAlias: boolean;
        providerSlug: string;
        providerName: string;
        driver: string | null;
        executions: number;
        successCount: number;
        alertCount: number;
        failedCount: number;
        otherCount: number;
        durations: number[];
        artifactsCount: number;
        executionsWithArtifactsCount: number;
        totalTokens: number;
        inputTokens: number;
        outputTokens: number;
        executionsWithTokenData: number;
        automationKeys: Set<string>;
        lastUsedMs: number;
      }
    >();

    const providersMap = new Map<
      string,
      {
        key: string;
        providerSlug: string | null;
        providerName: string;
        driver: string | null;
        isScriptOnly: boolean;
        executions: number;
        modelsSet: Set<string>;
        successCount: number;
        alertCount: number;
        failedCount: number;
        durations: number[];
        artifactsCount: number;
        totalTokens: number;
      }
    >();

    interface AutomationAcc {
      id: string;
      name: string;
      slug: string;
      category: string;
      executionMode: ExecutionMode;
      isEnabled: boolean;
      isPlayground: boolean;
      isDeleted: boolean;
      cronEnabled: boolean;
      cronExpression: string | null;
      webhookEnabled: boolean;
      allowManual: boolean;
      artifactsEnabled: boolean;
      configuredModel: string | null;
      configuredProviderName: string | null;
      configuredDriver: string | null;
      executions: number;
      successCount: number;
      alertCount: number;
      failedCount: number;
      otherCount: number;
      skippedCount: number;
      openCount: number;
      openCriticalCount: number;
      resolvedCount: number;
      artifactsCount: number;
      executionsWithArtifactsCount: number;
      durations: number[];
      timestampsMs: number[];
      manualTriggersOnly: boolean;
    }

    const automationsAccMap = new Map<string, AutomationAcc>();

    // Inicializa automações ativas do catálogo para revelar também as que tiveram 0 execuções
    if (sourceScope !== 'playground') {
      const catalogTarget = isSpecificAutomation
        ? allAutomationsWithDeleted.filter((a) => a.id === sourceScope)
        : activeAutomations;

      for (const a of catalogTarget) {
        automationsAccMap.set(a.id, {
          id: a.id,
          name: a.name,
          slug: a.slug,
          category: a.category || 'Geral',
          executionMode: a.executionMode,
          isEnabled: a.isEnabled,
          isPlayground: false,
          isDeleted: Boolean(a.deletedAt),
          cronEnabled: a.cronEnabled,
          cronExpression: a.cronExpression,
          webhookEnabled: a.webhookEnabled,
          allowManual: a.allowManual,
          artifactsEnabled: a.artifactsEnabled,
          configuredModel:
            a.executionMode === ExecutionMode.SCRIPT_ONLY
              ? null
              : (a.aiModel ?? a.aiProvider?.defaultModel ?? null),
          configuredProviderName:
            a.executionMode === ExecutionMode.SCRIPT_ONLY
              ? 'Script Bash'
              : (a.aiProvider?.name ?? null),
          configuredDriver:
            a.executionMode === ExecutionMode.SCRIPT_ONLY
              ? null
              : (a.aiProvider?.driver ?? null),
          executions: 0,
          successCount: 0,
          alertCount: 0,
          failedCount: 0,
          otherCount: 0,
          skippedCount: skippedByAutomation.get(a.id) ?? 0,
          openCount: 0,
          openCriticalCount: 0,
          resolvedCount: 0,
          artifactsCount: 0,
          executionsWithArtifactsCount: 0,
          durations: [],
          timestampsMs: [],
          manualTriggersOnly: true,
        });
      }
    }

    let inProgressCount = 0;
    let successCount = 0;
    let alertCount = 0;
    let failedCount = 0;
    let canceledCount = 0;
    let skippedCount = 0;

    let openExecutionsCount = 0;
    let openAlertCount = 0;
    let openFailedCount = 0;
    let openSuccessCount = 0;
    let openOtherCount = 0;
    let resolvedExecutionsCount = 0;
    let criticalTotalCount = 0;
    let criticalResolvedCount = 0;
    let oldestOpenMs: number | null = null;
    let oldestCriticalOpenMs: number | null = null;
    const resolutionTimesMs: number[] = [];

    let playgroundExecutionsCount = 0;
    let automatedExecutionsCount = 0;
    let aiExecutionsCount = 0;
    let scriptOnlyExecutionsCount = 0;
    let executionsWithArtifactsCount = 0;
    let playgroundGeneratedArtifacts = false;
    let totalTokens = 0;
    let executionsWithTokenData = 0;

    let weekendExecutionsCount = 0;
    let businessHoursExecutionsCount = 0;

    const allDurationsMs: number[] = [];
    const globalActiveDaysSet = new Set<string>();
    const automationsWithArtifactsSet = new Set<string>();

    const timelineRecords: Array<{
      dateKey: string;
      status: ExecutionStatus;
      isResolved: boolean;
      artifactsCount: number;
      automationKey: string;
    }> = [];

    for (const row of effectiveExecs) {
      const createdAt =
        row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
      const createdMs = createdAt.getTime();

      const local = extractParts(createdAt);
      globalActiveDaysSet.add(local.dateKey);

      const isResolved = parseBool(row.isResolved);
      const execArtifactsCount = artifactsByExecId.get(row.id) ?? 0;
      if (execArtifactsCount > 0) {
        executionsWithArtifactsCount += 1;
      }

      const durationMs =
        row.durationMs !== null && row.durationMs !== undefined
          ? Number(row.durationMs)
          : null;
      if (durationMs !== null && Number.isFinite(durationMs) && durationMs >= 0) {
        allDurationsMs.push(durationMs);
      }

      // Status
      const st = row.status;
      const isCritical = st === ExecutionStatus.ALERT || st === ExecutionStatus.FAILED;
      if (st === ExecutionStatus.SUCCESS) successCount += 1;
      else if (st === ExecutionStatus.ALERT) alertCount += 1;
      else if (st === ExecutionStatus.FAILED) failedCount += 1;
      else if (st === ExecutionStatus.CANCELED) canceledCount += 1;
      else if (st === ExecutionStatus.SKIPPED) skippedCount += 1;
      else if (st === ExecutionStatus.RUNNING || st === ExecutionStatus.QUEUED) {
        inProgressCount += 1;
      }

      if (isCritical) {
        criticalTotalCount += 1;
      }

      // Resolução
      if (isResolved) {
        resolvedExecutionsCount += 1;
        if (isCritical) criticalResolvedCount += 1;
        if (row.resolvedAt) {
          const resDate =
            row.resolvedAt instanceof Date ? row.resolvedAt : new Date(row.resolvedAt);
          const diff = resDate.getTime() - createdMs;
          if (Number.isFinite(diff) && diff >= 0) {
            resolutionTimesMs.push(diff);
          }
        }
      } else {
        openExecutionsCount += 1;
        if (oldestOpenMs === null || createdMs < oldestOpenMs) {
          oldestOpenMs = createdMs;
        }
        if (st === ExecutionStatus.ALERT) openAlertCount += 1;
        else if (st === ExecutionStatus.FAILED) openFailedCount += 1;
        else if (st === ExecutionStatus.SUCCESS) openSuccessCount += 1;
        else openOtherCount += 1;

        if (isCritical && (oldestCriticalOpenMs === null || createdMs < oldestCriticalOpenMs)) {
          oldestCriticalOpenMs = createdMs;
        }
      }

      // Gatilho
      const tMeta = TRIGGER_META[row.triggerType] ?? {
        label: row.triggerType,
        isAutomated: false,
      };
      if (tMeta.isAutomated) {
        automatedExecutionsCount += 1;
      }
      if (row.triggerType === TriggerType.PLAYGROUND) {
        playgroundExecutionsCount += 1;
        if (execArtifactsCount > 0) {
          playgroundGeneratedArtifacts = true;
        }
      }

      const tAcc = triggerCounts.get(row.triggerType);
      if (tAcc) {
        tAcc.executions += 1;
        if (st === ExecutionStatus.SUCCESS) tAcc.successCount += 1;
        else if (st === ExecutionStatus.ALERT) tAcc.alertCount += 1;
        else if (st === ExecutionStatus.FAILED) tAcc.failedCount += 1;
        if (!isResolved) tAcc.openCount += 1;
        tAcc.artifactsCount += execArtifactsCount;
      }

      // Horário e Dia da Semana
      const hourBucket = byHour[local.hour];
      hourBucket.executions += 1;
      if (tMeta.isAutomated) hourBucket.automatedCount += 1;
      else hourBucket.manualCount += 1;
      if (isCritical) hourBucket.failedOrAlertCount += 1;
      hourBucket.artifactsCount += execArtifactsCount;

      const weekdayBucket = byWeekday[local.weekday];
      weekdayBucket.executions += 1;
      if (tMeta.isAutomated) weekdayBucket.automatedCount += 1;
      else weekdayBucket.manualCount += 1;
      if (isCritical) weekdayBucket.failedOrAlertCount += 1;
      weekdayBucket.artifactsCount += execArtifactsCount;

      punchMatrix[local.weekday][local.hour] += 1;

      if (weekdayBucket.isWeekend) {
        weekendExecutionsCount += 1;
      } else if (local.hour >= 8 && local.hour < 19) {
        businessHoursExecutionsCount += 1;
      }

      // Identifica automação / Playground
      const isPg =
        row.triggerType === TriggerType.PLAYGROUND || (!row.automationId && Boolean(row.playgroundMode));
      const autoKey = isPg
        ? '__PLAYGROUND__'
        : (row.automationId ?? '__REMOVED_AUTOMATION__');

      if (!isPg && execArtifactsCount > 0 && row.automationId) {
        automationsWithArtifactsSet.add(row.automationId);
      }

      let autoAcc = automationsAccMap.get(autoKey);
      if (!autoAcc) {
        if (isPg) {
          autoAcc = {
            id: '__PLAYGROUND__',
            name: 'Playground (Execuções Voláteis)',
            slug: 'playground',
            category: 'Playground',
            executionMode: row.playgroundMode ?? ExecutionMode.AI_PROMPT,
            isEnabled: true,
            isPlayground: true,
            isDeleted: false,
            cronEnabled: false,
            cronExpression: null,
            webhookEnabled: false,
            allowManual: true,
            artifactsEnabled: true,
            configuredModel: null,
            configuredProviderName: null,
            configuredDriver: null,
            executions: 0,
            successCount: 0,
            alertCount: 0,
            failedCount: 0,
            otherCount: 0,
            skippedCount: 0,
            openCount: 0,
            openCriticalCount: 0,
            resolvedCount: 0,
            artifactsCount: 0,
            executionsWithArtifactsCount: 0,
            durations: [],
            timestampsMs: [],
            manualTriggersOnly: false,
          };
        } else {
          const found = row.automationId ? automationById.get(row.automationId) : undefined;
          autoAcc = {
            id: row.automationId ?? '__REMOVED_AUTOMATION__',
            name: found?.name ?? 'Automação removida',
            slug: found?.slug ?? '',
            category: found?.category ?? 'Removida',
            executionMode: found?.executionMode ?? ExecutionMode.AI_PROMPT,
            isEnabled: Boolean(found?.isEnabled && !found?.deletedAt),
            isPlayground: false,
            isDeleted: !found || Boolean(found.deletedAt),
            cronEnabled: Boolean(found?.cronEnabled),
            cronExpression: found?.cronExpression ?? null,
            webhookEnabled: Boolean(found?.webhookEnabled),
            allowManual: Boolean(found?.allowManual),
            artifactsEnabled: Boolean(found?.artifactsEnabled),
            configuredModel: found?.aiModel ?? found?.aiProvider?.defaultModel ?? null,
            configuredProviderName: found?.aiProvider?.name ?? null,
            configuredDriver: found?.aiProvider?.driver ?? null,
            executions: 0,
            successCount: 0,
            alertCount: 0,
            failedCount: 0,
            otherCount: 0,
            skippedCount: row.automationId ? (skippedByAutomation.get(row.automationId) ?? 0) : 0,
            openCount: 0,
            openCriticalCount: 0,
            resolvedCount: 0,
            artifactsCount: 0,
            executionsWithArtifactsCount: 0,
            durations: [],
            timestampsMs: [],
            manualTriggersOnly: true,
          };
        }
        automationsAccMap.set(autoKey, autoAcc);
      }

      autoAcc.executions += 1;
      autoAcc.timestampsMs.push(createdMs);
      if (row.triggerType !== TriggerType.MANUAL) {
        autoAcc.manualTriggersOnly = false;
      }
      if (st === ExecutionStatus.SUCCESS) autoAcc.successCount += 1;
      else if (st === ExecutionStatus.ALERT) autoAcc.alertCount += 1;
      else if (st === ExecutionStatus.FAILED) autoAcc.failedCount += 1;
      else autoAcc.otherCount += 1;

      if (isResolved) {
        autoAcc.resolvedCount += 1;
      } else {
        autoAcc.openCount += 1;
        if (isCritical) autoAcc.openCriticalCount += 1;
      }

      autoAcc.artifactsCount += execArtifactsCount;
      if (execArtifactsCount > 0) {
        autoAcc.executionsWithArtifactsCount += 1;
      }
      if (durationMs !== null && Number.isFinite(durationMs) && durationMs >= 0) {
        autoAcc.durations.push(durationMs);
      }

      // Tokens, Modelo & Provedor
      const tok = extractTokenCounts(row.tokenUsage);
      if (tok.hasData) {
        totalTokens += tok.totalTokens;
        executionsWithTokenData += 1;
      }

      const rawProviderSlug = row.aiProviderUsed?.trim() || null;
      const rawModelName = row.aiModelUsed?.trim() || null;

      if (!rawProviderSlug && !rawModelName) {
        scriptOnlyExecutionsCount += 1;
        const scriptProvKey = '__SCRIPT_ONLY__';
        let sp = providersMap.get(scriptProvKey);
        if (!sp) {
          sp = {
            key: scriptProvKey,
            providerSlug: null,
            providerName: 'Script Bash Puro (Sem IA)',
            driver: null,
            isScriptOnly: true,
            executions: 0,
            modelsSet: new Set<string>(),
            successCount: 0,
            alertCount: 0,
            failedCount: 0,
            durations: [],
            artifactsCount: 0,
            totalTokens: 0,
          };
          providersMap.set(scriptProvKey, sp);
        }
        sp.executions += 1;
        if (st === ExecutionStatus.SUCCESS) sp.successCount += 1;
        else if (st === ExecutionStatus.ALERT) sp.alertCount += 1;
        else if (st === ExecutionStatus.FAILED) sp.failedCount += 1;
        if (durationMs !== null && Number.isFinite(durationMs) && durationMs >= 0) {
          sp.durations.push(durationMs);
        }
        sp.artifactsCount += execArtifactsCount;
      } else {
        aiExecutionsCount += 1;
        const provEntity = rawProviderSlug ? providerBySlug.get(rawProviderSlug) : undefined;
        const providerSlug = rawProviderSlug || 'desconhecido';
        const providerName = provEntity?.name || rawProviderSlug || 'Provedor IA';
        const driver = provEntity?.driver ?? null;

        const isDefaultAlias = !rawModelName;
        const effectiveModel =
          rawModelName || provEntity?.defaultModel || `Padrão (${providerName})`;
        const modelKey = `${providerSlug}::${effectiveModel}`;

        let mAcc = modelsMap.get(modelKey);
        if (!mAcc) {
          mAcc = {
            model: effectiveModel,
            isDefaultAlias,
            providerSlug,
            providerName,
            driver,
            executions: 0,
            successCount: 0,
            alertCount: 0,
            failedCount: 0,
            otherCount: 0,
            durations: [],
            artifactsCount: 0,
            executionsWithArtifactsCount: 0,
            totalTokens: 0,
            inputTokens: 0,
            outputTokens: 0,
            executionsWithTokenData: 0,
            automationKeys: new Set<string>(),
            lastUsedMs: createdMs,
          };
          modelsMap.set(modelKey, mAcc);
        }

        mAcc.executions += 1;
        if (createdMs > mAcc.lastUsedMs) mAcc.lastUsedMs = createdMs;
        if (st === ExecutionStatus.SUCCESS) mAcc.successCount += 1;
        else if (st === ExecutionStatus.ALERT) mAcc.alertCount += 1;
        else if (st === ExecutionStatus.FAILED) mAcc.failedCount += 1;
        else mAcc.otherCount += 1;

        if (durationMs !== null && Number.isFinite(durationMs) && durationMs >= 0) {
          mAcc.durations.push(durationMs);
        }
        mAcc.artifactsCount += execArtifactsCount;
        if (execArtifactsCount > 0) {
          mAcc.executionsWithArtifactsCount += 1;
        }
        if (tok.hasData) {
          mAcc.totalTokens += tok.totalTokens;
          mAcc.inputTokens += tok.inputTokens;
          mAcc.outputTokens += tok.outputTokens;
          mAcc.executionsWithTokenData += 1;
        }
        mAcc.automationKeys.add(autoKey);

        let pAcc = providersMap.get(providerSlug);
        if (!pAcc) {
          pAcc = {
            key: providerSlug,
            providerSlug,
            providerName,
            driver,
            isScriptOnly: false,
            executions: 0,
            modelsSet: new Set<string>(),
            successCount: 0,
            alertCount: 0,
            failedCount: 0,
            durations: [],
            artifactsCount: 0,
            totalTokens: 0,
          };
          providersMap.set(providerSlug, pAcc);
        }
        pAcc.executions += 1;
        pAcc.modelsSet.add(effectiveModel);
        if (st === ExecutionStatus.SUCCESS) pAcc.successCount += 1;
        else if (st === ExecutionStatus.ALERT) pAcc.alertCount += 1;
        else if (st === ExecutionStatus.FAILED) pAcc.failedCount += 1;
        if (durationMs !== null && Number.isFinite(durationMs) && durationMs >= 0) {
          pAcc.durations.push(durationMs);
        }
        pAcc.artifactsCount += execArtifactsCount;
        pAcc.totalTokens += tok.totalTokens;
      }

      timelineRecords.push({
        dateKey: local.dateKey,
        status: st,
        isResolved,
        artifactsCount: execArtifactsCount,
        automationKey: autoKey,
      });
    }

    const totalExecutions = effectiveExecs.length;

    const automationsList: PlatformAutomationMetric[] = Array.from(
      automationsAccMap.values(),
    ).map((a) => {
      const avgDurationMs =
        a.durations.length > 0
          ? Math.round(a.durations.reduce((acc, v) => acc + v, 0) / a.durations.length)
          : null;

      const terminalEvaluated = a.successCount + a.alertCount + a.failedCount;
      const successRatePct =
        terminalEvaluated > 0
          ? Number(((a.successCount / terminalEvaluated) * 100).toFixed(1))
          : 0;

      return {
        id: a.id,
        name: a.name,
        slug: a.slug,
        category: a.category,
        executionMode: a.executionMode,
        isEnabled: a.isEnabled,
        isPlayground: a.isPlayground,
        isDeleted: a.isDeleted,
        cronEnabled: a.cronEnabled,
        cronExpression: a.cronExpression,
        webhookEnabled: a.webhookEnabled,
        allowManual: a.allowManual,
        artifactsEnabled: a.artifactsEnabled,
        configuredModel: a.configuredModel,
        configuredProviderName: a.configuredProviderName,
        configuredDriver: a.configuredDriver,
        executions: a.executions,
        sharePct:
          totalExecutions > 0 ? Number(((a.executions / totalExecutions) * 100).toFixed(1)) : 0,
        successCount: a.successCount,
        alertCount: a.alertCount,
        failedCount: a.failedCount,
        otherCount: a.otherCount,
        skippedCount: a.skippedCount,
        successRatePct,
        openCount: a.openCount,
        openCriticalCount: a.openCriticalCount,
        resolvedCount: a.resolvedCount,
        resolutionRatePct:
          a.executions > 0 ? Number(((a.resolvedCount / a.executions) * 100).toFixed(1)) : 0,
        artifactsCount: a.artifactsCount,
        executionsWithArtifactsCount: a.executionsWithArtifactsCount,
        artifactGenerationRatePct:
          a.executions > 0
            ? Number(((a.executionsWithArtifactsCount / a.executions) * 100).toFixed(1))
            : 0,
        avgDurationMs,
        firstExecutionAt:
          a.timestampsMs.length > 0 ? new Date(a.timestampsMs[0]).toISOString() : null,
        lastExecutionAt:
          a.timestampsMs.length > 0
            ? new Date(a.timestampsMs[a.timestampsMs.length - 1]).toISOString()
            : null,
      };
    });

    automationsList.sort(
      (a, b) =>
        b.executions - a.executions ||
        b.openCriticalCount - a.openCriticalCount ||
        a.name.localeCompare(b.name, 'pt-BR'),
    );

    // Durações consolidadas
    allDurationsMs.sort((x, y) => x - y);
    const avgDurationMs =
      allDurationsMs.length > 0
        ? Math.round(allDurationsMs.reduce((acc, v) => acc + v, 0) / allDurationsMs.length)
        : null;
    const medianDurationMs = computePercentile(allDurationsMs, 0.5);
    const p90DurationMs = computePercentile(allDurationsMs, 0.9);

    const avgTimeToResolveMs =
      resolutionTimesMs.length > 0
        ? Math.round(
            resolutionTimesMs.reduce((acc, v) => acc + v, 0) / resolutionTimesMs.length,
          )
        : null;

    // Modelos ordenados
    const models: PlatformModelMetric[] = Array.from(modelsMap.values())
      .sort((a, b) => b.executions - a.executions || b.totalTokens - a.totalTokens)
      .map((m) => {
        const evalTotal = m.successCount + m.alertCount + m.failedCount;
        return {
          key: `${m.providerSlug}::${m.model}`,
          model: m.model,
          isDefaultAlias: m.isDefaultAlias,
          providerSlug: m.providerSlug,
          providerName: m.providerName,
          driver: m.driver,
          executions: m.executions,
          aiSharePct:
            aiExecutionsCount > 0
              ? Number(((m.executions / aiExecutionsCount) * 100).toFixed(1))
              : 0,
          totalSharePct:
            totalExecutions > 0
              ? Number(((m.executions / totalExecutions) * 100).toFixed(1))
              : 0,
          successCount: m.successCount,
          alertCount: m.alertCount,
          failedCount: m.failedCount,
          otherCount: m.otherCount,
          successRatePct:
            evalTotal > 0 ? Number(((m.successCount / evalTotal) * 100).toFixed(1)) : 0,
          avgDurationMs:
            m.durations.length > 0
              ? Math.round(m.durations.reduce((acc, v) => acc + v, 0) / m.durations.length)
              : null,
          artifactsCount: m.artifactsCount,
          executionsWithArtifactsCount: m.executionsWithArtifactsCount,
          totalTokens: m.totalTokens,
          inputTokens: m.inputTokens,
          outputTokens: m.outputTokens,
          executionsWithTokenData: m.executionsWithTokenData,
          automationsCount: m.automationKeys.size,
          lastUsedAt: new Date(m.lastUsedMs).toISOString(),
        };
      });

    // Provedores ordenados
    const providers: PlatformProviderMetric[] = Array.from(providersMap.values())
      .sort((a, b) => b.executions - a.executions)
      .map((p) => ({
        key: p.key,
        providerSlug: p.providerSlug,
        providerName: p.providerName,
        driver: p.driver,
        isScriptOnly: p.isScriptOnly,
        executions: p.executions,
        sharePct:
          totalExecutions > 0
            ? Number(((p.executions / totalExecutions) * 100).toFixed(1))
            : 0,
        modelsCount: p.modelsSet.size,
        successCount: p.successCount,
        alertCount: p.alertCount,
        failedCount: p.failedCount,
        avgDurationMs:
          p.durations.length > 0
            ? Math.round(p.durations.reduce((acc, v) => acc + v, 0) / p.durations.length)
            : null,
        artifactsCount: p.artifactsCount,
        totalTokens: p.totalTokens,
      }));

    // Gatilhos ordenados
    const triggers: PlatformTriggerMetric[] = Array.from(triggerCounts.entries())
      .map(([triggerType, acc]) => {
        const meta = TRIGGER_META[triggerType];
        return {
          triggerType,
          label: meta.label,
          isAutomated: meta.isAutomated,
          executions: acc.executions,
          sharePct:
            totalExecutions > 0
              ? Number(((acc.executions / totalExecutions) * 100).toFixed(1))
              : 0,
          successCount: acc.successCount,
          alertCount: acc.alertCount,
          failedCount: acc.failedCount,
          openCount: acc.openCount,
          artifactsCount: acc.artifactsCount,
        };
      })
      .sort((a, b) => b.executions - a.executions);

    // Extensões de artefatos
    const artifactExtensions: PlatformArtifactExtensionMetric[] = Array.from(
      extMap.entries(),
    )
      .map(([extension, acc]) => ({
        extension,
        executionsCount: acc.execIds.size,
        artifactsCount: acc.artifactsCount,
        sharePct:
          totalArtifactsCount > 0
            ? Number(((acc.artifactsCount / totalArtifactsCount) * 100).toFixed(1))
            : 0,
        publicCount: acc.publicCount,
        totalBytes: acc.totalBytes,
      }))
      .sort((a, b) => b.artifactsCount - a.artifactsCount);

    // Punchcard & Picos
    const punchCells: PlatformPunchcardCell[] = [];
    let maxCellExecutions = 0;
    for (let day = 0; day < 7; day += 1) {
      for (let hour = 0; hour < 24; hour += 1) {
        const count = punchMatrix[day][hour];
        if (count > maxCellExecutions) maxCellExecutions = count;
        punchCells.push({ day, hour, executions: count });
      }
    }

    let peakHour: { hour: number; label: string; executions: number } | null = null;
    for (const h of byHour) {
      if (h.executions > 0 && (!peakHour || h.executions > peakHour.executions)) {
        peakHour = { hour: h.hour, label: h.label, executions: h.executions };
      }
    }

    let peakWeekday: { day: number; label: string; executions: number } | null = null;
    for (const w of byWeekday) {
      if (w.executions > 0 && (!peakWeekday || w.executions > peakWeekday.executions)) {
        peakWeekday = { day: w.day, label: w.fullLabel, executions: w.executions };
      }
    }

    const timeline = this.buildTimeline({
      records: timelineRecords,
      days,
      todayDateKey: todayParts.dateKey,
      sinceDateKey,
    });

    const activityCalendar = this.buildActivityCalendar({
      records: timelineRecords,
      days,
      todayDateKey: todayParts.dateKey,
    });

    const nonPlaygroundAutomations = automationsList.filter((a) => !a.isPlayground);
    const executedAutomationsCount = nonPlaygroundAutomations.filter(
      (a) => a.executions > 0,
    ).length;
    const enabledCatalogAutomationsCount = activeAutomations.filter(
      (a) => a.isEnabled,
    ).length;
    const unusedEnabledAutomations = nonPlaygroundAutomations.filter(
      (a) => a.isEnabled && !a.isDeleted && a.executions === 0,
    );
    const automationsArtifactsEnabledCount = activeAutomations.filter(
      (a) => a.artifactsEnabled,
    ).length;

    const topModelItem = models[0] ?? null;
    const topAutoItem =
      automationsList.find((a) => !a.isPlayground && a.executions > 0) ??
      automationsList.find((a) => a.executions > 0) ??
      null;

    const openCriticalCount = openAlertCount + openFailedCount;
    const evaluatedTerminalTotal = successCount + alertCount + failedCount;
    const successRatePct =
      evaluatedTerminalTotal > 0
        ? Number(((successCount / evaluatedTerminalTotal) * 100).toFixed(1))
        : 0;
    const resolutionRatePct =
      totalExecutions > 0
        ? Number(((resolvedExecutionsCount / totalExecutions) * 100).toFixed(1))
        : 0;
    const criticalResolutionRatePct =
      criticalTotalCount > 0
        ? Number(((criticalResolvedCount / criticalTotalCount) * 100).toFixed(1))
        : 100;

    // Diagnósticos automáticos de lacunas operacionais
    const diagnostics = this.buildDiagnostics({
      automationsList: nonPlaygroundAutomations,
      unusedEnabledAutomations,
      openCriticalCount,
      openExecutionsCount,
      playgroundExecutionsCount,
      totalExecutions,
      observedSkippedExecutions,
      deliveriesSummary,
    });

    const activeDays = globalActiveDaysSet.size;

    return {
      scope: {
        days,
        since: sinceDate ? sinceDate.toISOString() : null,
        sourceScope,
        timezone,
        excludeSkipped,
        generatedAt: now.toISOString(),
        automations: activeAutomations.map((a) => ({
          id: a.id,
          name: a.name,
          slug: a.slug,
          category: a.category || 'Geral',
          isEnabled: a.isEnabled,
        })),
      },
      summary: {
        totalExecutions,
        observedSkippedExecutions,
        inProgressCount,
        successCount,
        alertCount,
        failedCount,
        canceledCount,
        skippedCount,
        successRatePct,
        openExecutionsCount,
        openCriticalCount,
        openAlertCount,
        openFailedCount,
        openSuccessCount,
        openOtherCount,
        resolvedExecutionsCount,
        resolutionRatePct,
        criticalResolutionRatePct,
        avgTimeToResolveMs,
        oldestOpenAt: oldestOpenMs !== null ? new Date(oldestOpenMs).toISOString() : null,
        oldestCriticalOpenAt:
          oldestCriticalOpenMs !== null ? new Date(oldestCriticalOpenMs).toISOString() : null,
        totalCatalogAutomationsCount: activeAutomations.length,
        enabledCatalogAutomationsCount,
        executedAutomationsCount,
        unusedEnabledAutomationsCount: unusedEnabledAutomations.length,
        playgroundExecutionsCount,
        automatedExecutionsCount,
        automatedSharePct:
          totalExecutions > 0
            ? Number(((automatedExecutionsCount / totalExecutions) * 100).toFixed(1))
            : 0,
        aiExecutionsCount,
        scriptOnlyExecutionsCount,
        distinctModelsCount: models.length,
        distinctProvidersCount: providers.filter((p) => !p.isScriptOnly).length,
        topModel: topModelItem
          ? {
              model: topModelItem.model,
              providerName: topModelItem.providerName,
              executions: topModelItem.executions,
              sharePct: topModelItem.aiSharePct,
            }
          : null,
        topAutomation: topAutoItem
          ? {
              id: topAutoItem.id,
              name: topAutoItem.name,
              executions: topAutoItem.executions,
              sharePct: topAutoItem.sharePct,
            }
          : null,
        totalArtifactsCount,
        publicArtifactsCount,
        privateArtifactsCount: totalArtifactsCount - publicArtifactsCount,
        totalArtifactBytes,
        executionsWithArtifactsCount,
        executionsWithArtifactsPct:
          totalExecutions > 0
            ? Number(((executionsWithArtifactsCount / totalExecutions) * 100).toFixed(1))
            : 0,
        automationsWithArtifactsCount: automationsWithArtifactsSet.size,
        automationsArtifactsEnabledCount,
        playgroundGeneratedArtifacts,
        avgArtifactsPerGeneratingExecution:
          executionsWithArtifactsCount > 0
            ? Number((totalArtifactsCount / executionsWithArtifactsCount).toFixed(1))
            : 0,
        totalTokens,
        executionsWithTokenData,
        avgDurationMs,
        medianDurationMs,
        p90DurationMs,
        activeDays,
        avgExecutionsPerActiveDay:
          activeDays > 0 ? Number((totalExecutions / activeDays).toFixed(1)) : 0,
        weekendExecutionsCount,
        weekendExecutionsPct:
          totalExecutions > 0
            ? Number(((weekendExecutionsCount / totalExecutions) * 100).toFixed(1))
            : 0,
        businessHoursExecutionsCount,
        businessHoursExecutionsPct:
          totalExecutions > 0
            ? Number(((businessHoursExecutionsCount / totalExecutions) * 100).toFixed(1))
            : 0,
        peakHour,
        peakWeekday,
        deliveries: deliveriesSummary,
      },
      timeline,
      byHour,
      byWeekday,
      punchcard: {
        maxCellExecutions,
        cells: punchCells,
      },
      activityCalendar,
      models,
      providers,
      automations: automationsList,
      triggers,
      artifactExtensions,
      diagnostics,
    };
  }

  private buildDiagnostics(params: {
    automationsList: PlatformAutomationMetric[];
    unusedEnabledAutomations: PlatformAutomationMetric[];
    openCriticalCount: number;
    openExecutionsCount: number;
    playgroundExecutionsCount: number;
    totalExecutions: number;
    observedSkippedExecutions: number;
    deliveriesSummary: {
      total: number;
      sent: number;
      failed: number;
      pending: number;
      skipped: number;
    };
  }): PlatformDiagnosticItem[] {
    const items: PlatformDiagnosticItem[] = [];
    const {
      automationsList,
      unusedEnabledAutomations,
      openCriticalCount,
      openExecutionsCount,
      playgroundExecutionsCount,
      totalExecutions,
      observedSkippedExecutions,
      deliveriesSummary,
    } = params;

    if (openCriticalCount > 0) {
      const affected = automationsList
        .filter((a) => a.openCriticalCount > 0)
        .sort((a, b) => b.openCriticalCount - a.openCriticalCount)
        .map((a) => `${a.name} (${a.openCriticalCount})`);
      items.push({
        id: 'open-critical',
        severity: 'critical',
        category: 'attention',
        title: `${openCriticalCount} execução(ões) com Alerta ou Falha aguardando atenção`,
        description:
          'Existem incidentes ou falhas ainda marcados como "Em aberto" que precisam de triagem ou resolução.',
        count: openCriticalCount,
        affectedNames: affected.slice(0, 5),
        actionTarget: 'executions_open',
      });
    } else if (openExecutionsCount > 0) {
      const affected = automationsList
        .filter((a) => a.openCount > 0)
        .sort((a, b) => b.openCount - a.openCount)
        .map((a) => `${a.name} (${a.openCount})`);
      items.push({
        id: 'open-regular',
        severity: 'info',
        category: 'attention',
        title: `${openExecutionsCount} execução(ões) bem-sucedidas ainda não marcadas como resolvidas`,
        description:
          'Nenhum alerta ou falha crítica pendente, mas há execuções concluídas em aberto no histórico.',
        count: openExecutionsCount,
        affectedNames: affected.slice(0, 5),
        actionTarget: 'executions_open',
      });
    }

    const highFailureAutos = automationsList.filter(
      (a) => a.executions >= 2 && a.failedCount > 0 && a.failedCount / a.executions >= 0.25,
    );
    if (highFailureAutos.length > 0) {
      items.push({
        id: 'high-failure-rate',
        severity: 'critical',
        category: 'reliability',
        title: `${highFailureAutos.length} automação(ões) com taxa de falha igual ou superior a 25%`,
        description:
          'Verifique credenciais expiradas, timeouts curtos ou mudanças nos sistemas externos consultados por esses fluxos.',
        count: highFailureAutos.length,
        affectedNames: highFailureAutos
          .slice(0, 5)
          .map((a) => `${a.name} (${a.failedCount}/${a.executions} falhas)`),
        actionTarget: 'automations',
      });
    }

    if (deliveriesSummary.failed > 0) {
      items.push({
        id: 'failed-deliveries',
        severity: 'warning',
        category: 'notifications',
        title: `${deliveriesSummary.failed} falha(s) no envio de notificações para canais externos`,
        description:
          'Algumas execuções concluíram, mas não conseguiram entregar o resultado via Teams, Webhook ou SMTP.',
        count: deliveriesSummary.failed,
        affectedNames: [],
        actionTarget: 'channels',
      });
    }

    if (unusedEnabledAutomations.length > 0) {
      items.push({
        id: 'unused-automations',
        severity: 'warning',
        category: 'unused',
        title: `${unusedEnabledAutomations.length} automação(ões) ativa(s) sem nenhuma execução no período`,
        description:
          'Fluxos habilitados mas ociosos. Avalie configurar agendamento Cron, conectar um Webhook ou desativar se obsoletos.',
        count: unusedEnabledAutomations.length,
        affectedNames: unusedEnabledAutomations.slice(0, 6).map((a) => a.name),
        actionTarget: 'automations',
      });
    }

    const silentArtifactAutos = automationsList.filter(
      (a) => a.artifactsEnabled && a.executions > 0 && a.artifactsCount === 0,
    );
    if (silentArtifactAutos.length > 0) {
      items.push({
        id: 'artifacts-enabled-zero-output',
        severity: 'info',
        category: 'artifacts',
        title: `${silentArtifactAutos.length} automação(ões) com artefatos habilitados mas 0 arquivos gerados`,
        description:
          'Essas automações têm coleta de artefatos ligada, porém nenhuma execução gravou arquivos em $TRG_ARTIFACTS_DIR.',
        count: silentArtifactAutos.length,
        affectedNames: silentArtifactAutos.slice(0, 5).map((a) => a.name),
        actionTarget: 'automations',
      });
    }

    const manualOnlyFrequent = automationsList.filter(
      (a) =>
        !a.isDeleted &&
        a.executions >= 3 &&
        !a.cronEnabled &&
        !a.webhookEnabled,
    );
    if (manualOnlyFrequent.length > 0) {
      items.push({
        id: 'manual-candidates-for-automation',
        severity: 'info',
        category: 'automation',
        title: `${manualOnlyFrequent.length} fluxo(s) recorrente(s) operados apenas manualmente`,
        description:
          'Automações acionadas repetidas vezes sem Cron nem Webhook configurado — candidatas a agendamento automático.',
        count: manualOnlyFrequent.length,
        affectedNames: manualOnlyFrequent
          .slice(0, 5)
          .map((a) => `${a.name} (${a.executions}x)`),
        actionTarget: 'automations',
      });
    }

    if (totalExecutions > 0 && playgroundExecutionsCount / totalExecutions >= 0.35 && playgroundExecutionsCount >= 3) {
      items.push({
        id: 'high-playground-ratio',
        severity: 'info',
        category: 'automation',
        title: `${Math.round((playgroundExecutionsCount / totalExecutions) * 100)}% das execuções ocorreram no Playground`,
        description:
          'Alto uso ad-hoc no Playground. Considere promover prompts recorrentes para automações catalogadas e reutilizáveis.',
        count: playgroundExecutionsCount,
        affectedNames: [],
        actionTarget: 'automations',
      });
    }

    if (observedSkippedExecutions > 0) {
      items.push({
        id: 'webhook-zero-token-savings',
        severity: 'positive',
        category: 'automation',
        title: `${observedSkippedExecutions} evento(s) de webhook filtrados com gasto de 0 tokens`,
        description:
          'Os filtros determinísticos descartaram chamadas irrelevantes antes de acionar modelos de IA.',
        count: observedSkippedExecutions,
        affectedNames: [],
      });
    }

    return items;
  }

  private buildTimeline(params: {
    records: Array<{
      dateKey: string;
      status: ExecutionStatus;
      isResolved: boolean;
      artifactsCount: number;
      automationKey: string;
    }>;
    days: number | null;
    todayDateKey: string;
    sinceDateKey: string | null;
  }): { granularity: PlatformTimelineGranularity; points: PlatformTimelinePoint[] } {
    const { records, days, todayDateKey, sinceDateKey } = params;

    let minDateKey = sinceDateKey;
    if (!minDateKey) {
      for (const r of records) {
        if (!minDateKey || r.dateKey < minDateKey) {
          minDateKey = r.dateKey;
        }
      }
    }

    if (!minDateKey) {
      return { granularity: 'day', points: [] };
    }

    const startUtc = this.parseUtcDateKey(minDateKey);
    const endUtc = this.parseUtcDateKey(todayDateKey);
    const spanDays = Math.max(
      1,
      Math.round((endUtc.getTime() - startUtc.getTime()) / 86_400_000) + 1,
    );

    const granularity: PlatformTimelineGranularity =
      (days !== null && days <= 90) || spanDays <= 90
        ? 'day'
        : spanDays <= 540
          ? 'week'
          : 'month';

    const toBucketKey = (dk: string): string => {
      if (granularity === 'day') return dk;
      if (granularity === 'week') return this.getMondayDateKey(dk);
      return this.getMonthKey(dk);
    };

    const bucketMap = new Map<
      string,
      {
        executions: number;
        successCount: number;
        alertCount: number;
        failedCount: number;
        otherCount: number;
        openCount: number;
        resolvedCount: number;
        artifactsCount: number;
        executionsWithArtifacts: number;
      }
    >();

    const ensureBucket = (bk: string) => {
      let existing = bucketMap.get(bk);
      if (!existing) {
        existing = {
          executions: 0,
          successCount: 0,
          alertCount: 0,
          failedCount: 0,
          otherCount: 0,
          openCount: 0,
          resolvedCount: 0,
          artifactsCount: 0,
          executionsWithArtifacts: 0,
        };
        bucketMap.set(bk, existing);
      }
      return existing;
    };

    if (granularity === 'day') {
      const cursor = new Date(startUtc.getTime());
      while (cursor.getTime() <= endUtc.getTime()) {
        ensureBucket(this.formatUtcDateKey(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
    } else if (granularity === 'week') {
      const cursor = this.parseUtcDateKey(this.getMondayDateKey(minDateKey));
      const endMonday = this.parseUtcDateKey(this.getMondayDateKey(todayDateKey));
      while (cursor.getTime() <= endMonday.getTime()) {
        ensureBucket(this.formatUtcDateKey(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 7);
      }
    } else {
      const cursor = this.parseUtcDateKey(this.getMonthKey(minDateKey));
      const endMonth = this.parseUtcDateKey(this.getMonthKey(todayDateKey));
      while (cursor.getTime() <= endMonth.getTime()) {
        ensureBucket(this.formatUtcDateKey(cursor));
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    }

    for (const r of records) {
      const clampedKey = sinceDateKey && r.dateKey < sinceDateKey ? sinceDateKey : r.dateKey;
      const bk = toBucketKey(clampedKey);
      const entry = ensureBucket(bk);
      entry.executions += 1;
      if (r.status === ExecutionStatus.SUCCESS) entry.successCount += 1;
      else if (r.status === ExecutionStatus.ALERT) entry.alertCount += 1;
      else if (r.status === ExecutionStatus.FAILED) entry.failedCount += 1;
      else entry.otherCount += 1;

      if (r.isResolved) entry.resolvedCount += 1;
      else entry.openCount += 1;

      entry.artifactsCount += r.artifactsCount;
      if (r.artifactsCount > 0) entry.executionsWithArtifacts += 1;
    }

    const sortedKeys = Array.from(bucketMap.keys()).sort();
    const points: PlatformTimelinePoint[] = sortedKeys.map((bk) => {
      const b = bucketMap.get(bk)!;
      return {
        date: bk,
        label: this.formatBucketLabel(bk, granularity),
        executions: b.executions,
        successCount: b.successCount,
        alertCount: b.alertCount,
        failedCount: b.failedCount,
        otherCount: b.otherCount,
        openCount: b.openCount,
        resolvedCount: b.resolvedCount,
        artifactsCount: b.artifactsCount,
        executionsWithArtifacts: b.executionsWithArtifacts,
      };
    });

    return { granularity, points };
  }

  private buildActivityCalendar(params: {
    records: Array<{
      dateKey: string;
      status: ExecutionStatus;
      isResolved: boolean;
      artifactsCount: number;
      automationKey: string;
    }>;
    days: number | null;
    todayDateKey: string;
  }): PlatformActivityCalendar {
    const { records, days, todayDateKey } = params;
    const endUtc = this.parseUtcDateKey(todayDateKey);

    let cappedToYear = false;
    let spanDays: number;

    if (days !== null && days > 0) {
      if (days > 365) {
        spanDays = 365;
        cappedToYear = true;
      } else {
        spanDays = days;
      }
    } else {
      spanDays = 365;
      let minKey: string | null = null;
      for (const r of records) {
        if (!minKey || r.dateKey < minKey) {
          minKey = r.dateKey;
        }
      }
      const yearStartKey = this.formatUtcDateKey(
        new Date(endUtc.getTime() - 364 * 86_400_000),
      );
      if (minKey && minKey < yearStartKey) {
        cappedToYear = true;
      }
    }

    const startUtc = new Date(endUtc.getTime() - (spanDays - 1) * 86_400_000);
    const startDateKey = this.formatUtcDateKey(startUtc);

    const dayMap = new Map<
      string,
      {
        weekday: number;
        executions: number;
        artifactsCount: number;
        automations: Set<string>;
        openCount: number;
        failedOrAlertCount: number;
      }
    >();

    const cursor = new Date(startUtc.getTime());
    while (cursor.getTime() <= endUtc.getTime()) {
      const dk = this.formatUtcDateKey(cursor);
      dayMap.set(dk, {
        weekday: cursor.getUTCDay(),
        executions: 0,
        artifactsCount: 0,
        automations: new Set<string>(),
        openCount: 0,
        failedOrAlertCount: 0,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    for (const r of records) {
      if (r.dateKey < startDateKey || r.dateKey > todayDateKey) continue;
      const bucket = dayMap.get(r.dateKey);
      if (!bucket) continue;
      bucket.executions += 1;
      bucket.artifactsCount += r.artifactsCount;
      bucket.automations.add(r.automationKey);
      if (!r.isResolved) bucket.openCount += 1;
      if (r.status === ExecutionStatus.ALERT || r.status === ExecutionStatus.FAILED) {
        bucket.failedOrAlertCount += 1;
      }
    }

    const calendarDays: PlatformCalendarDay[] = [];
    let activeDays = 0;
    let maxDailyExecutions = 0;
    let longestStreakDays = 0;
    let runningStreak = 0;

    for (const [date, entry] of dayMap.entries()) {
      if (entry.executions > 0) {
        activeDays += 1;
        runningStreak += 1;
        if (runningStreak > longestStreakDays) {
          longestStreakDays = runningStreak;
        }
        if (entry.executions > maxDailyExecutions) {
          maxDailyExecutions = entry.executions;
        }
      } else {
        runningStreak = 0;
      }

      calendarDays.push({
        date,
        weekday: entry.weekday,
        executions: entry.executions,
        artifactsCount: entry.artifactsCount,
        automationsCount: entry.automations.size,
        openCount: entry.openCount,
        failedOrAlertCount: entry.failedOrAlertCount,
      });
    }

    let currentStreakDays = 0;
    let idx = calendarDays.length - 1;
    if (idx >= 0 && calendarDays[idx].executions === 0) {
      idx -= 1;
    }
    while (idx >= 0 && calendarDays[idx].executions > 0) {
      currentStreakDays += 1;
      idx -= 1;
    }

    return {
      startDate: startDateKey,
      endDate: todayDateKey,
      totalDays: calendarDays.length,
      activeDays,
      maxDailyExecutions,
      longestStreakDays,
      currentStreakDays,
      cappedToYear,
      days: calendarDays,
    };
  }
}
