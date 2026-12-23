const TOKEN_STORAGE_KEY = 'trigger_ops_access_token'

export type UserRole = 'ADMIN' | 'OPERATOR' | 'VIEWER'
export type CredentialType =
  | 'SSH'
  | 'POSTGRESQL'
  | 'AWS_CLI'
  | 'SUPABASE_CLI'
  | 'GITHUB_CLI'
  | 'UPTIME_KUMA'
  | 'PORTAINER'
  | 'N8N'
  | 'DATADOG'
  | 'GRAFANA'
  | 'CUSTOM_ENV'
export type ExecutionMode = 'SCRIPT_ONLY' | 'AI_PROMPT' | 'HYBRID_SCRIPT_THEN_AI'
export type NotificationChannelType = 'MS_TEAMS' | 'GENERIC_WEBHOOK' | 'SMTP'
export type ExecutionStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCESS'
  | 'ALERT'
  | 'FAILED'
  | 'CANCELED'
  | 'SKIPPED'

export type GitProviderType = 'GITHUB_APP'
export type CodeRepositoryStatus =
  | 'PENDING'
  | 'CLONING'
  | 'SYNCING'
  | 'READY'
  | 'ERROR'
  | 'DELETING'
export type RepositoryAccessMode = 'NONE' | 'SELECTED' | 'ALL'
export type RepositoryPermission = 'READ_ONLY' | 'READ_WRITE'

export interface GitProviderTypeMeta {
  type: GitProviderType
  label: string
  description: string
  gitHost: string
}

export interface GitInstallationInfo {
  installationId: string
  accountLogin: string
  accountType: string
  accountAvatarUrl?: string | null
  repositorySelection?: string
  permissions?: Record<string, string>
  appName?: string
  appSlug?: string
  htmlUrl?: string
}

export interface GitProviderItem {
  id: string
  providerType: GitProviderType
  name: string
  accountLogin: string | null
  accountType: string | null
  config: Record<string, unknown>
  hasSecrets: boolean
  isActive: boolean
  lastTestedAt: string | null
  repositoryCount: number
  createdAt: string
  updatedAt: string
}

export interface RemoteRepositoryItem {
  externalId: string
  fullName: string
  owner: string
  name: string
  defaultBranch: string
  isPrivate: boolean
  language: string | null
  description: string
  cloneUrl: string
  webUrl: string | null
  updatedAt: string | null
  alreadyAdded: boolean
  localId: string | null
  localStatus: CodeRepositoryStatus | null
}

export interface CodeRepositoryItem {
  id: string
  gitProviderId: string
  gitProvider: {
    id: string
    providerType: GitProviderType
    name: string
    accountLogin: string | null
  } | null
  externalId: string
  fullName: string
  owner: string
  name: string
  slug: string
  defaultBranch: string
  isPrivate: boolean
  language: string | null
  description: string
  cloneUrl: string
  webUrl: string | null
  localPath: string
  status: CodeRepositoryStatus
  lastError: string | null
  diskSizeBytes: number
  lastCommitSha: string | null
  lastCommitMessage: string | null
  lastSyncedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  perPage: number
  totalPages: number
}

export interface CodeRepositoryListResponse extends PaginatedResponse<CodeRepositoryItem> {
  summary: {
    totalCount: number
    readyCount: number
    totalDiskBytes: number
    baseDir: string
  }
}

export type MetricsBranchScope = 'default' | 'all'
export type MetricsTimelineGranularity = 'day' | 'week' | 'month'
export type PlatformMetricsSourceScope = 'all' | 'automations' | 'playground' | string

export interface PlatformTimelinePoint {
  date: string
  label: string
  executions: number
  successCount: number
  alertCount: number
  failedCount: number
  otherCount: number
  openCount: number
  resolvedCount: number
  artifactsCount: number
  executionsWithArtifacts: number
}

export interface PlatformHourBucket {
  hour: number
  label: string
  executions: number
  automatedCount: number
  manualCount: number
  failedOrAlertCount: number
  artifactsCount: number
}

export interface PlatformWeekdayBucket {
  day: number
  shortLabel: string
  fullLabel: string
  isWeekend: boolean
  executions: number
  automatedCount: number
  manualCount: number
  failedOrAlertCount: number
  artifactsCount: number
}

export interface PlatformPunchcardCell {
  day: number
  hour: number
  executions: number
}

export interface PlatformCalendarDay {
  date: string
  weekday: number
  executions: number
  artifactsCount: number
  automationsCount: number
  openCount: number
  failedOrAlertCount: number
}

export interface PlatformActivityCalendar {
  startDate: string
  endDate: string
  totalDays: number
  activeDays: number
  maxDailyExecutions: number
  longestStreakDays: number
  currentStreakDays: number
  cappedToYear: boolean
  days: PlatformCalendarDay[]
}

export interface PlatformModelMetric {
  key: string
  model: string
  isDefaultAlias: boolean
  providerSlug: string
  providerName: string
  driver: string | null
  executions: number
  aiSharePct: number
  totalSharePct: number
  successCount: number
  alertCount: number
  failedCount: number
  otherCount: number
  successRatePct: number
  avgDurationMs: number | null
  artifactsCount: number
  executionsWithArtifactsCount: number
  totalTokens: number
  inputTokens: number
  outputTokens: number
  executionsWithTokenData: number
  automationsCount: number
  lastUsedAt: string
}

export interface PlatformProviderMetric {
  key: string
  providerSlug: string | null
  providerName: string
  driver: string | null
  isScriptOnly: boolean
  executions: number
  sharePct: number
  modelsCount: number
  successCount: number
  alertCount: number
  failedCount: number
  avgDurationMs: number | null
  artifactsCount: number
  totalTokens: number
}

export interface PlatformAutomationMetric {
  id: string
  name: string
  slug: string
  category: string
  executionMode: ExecutionMode
  isEnabled: boolean
  isPlayground: boolean
  isDeleted: boolean
  cronEnabled: boolean
  cronExpression: string | null
  webhookEnabled: boolean
  allowManual: boolean
  artifactsEnabled: boolean
  configuredModel: string | null
  configuredProviderName: string | null
  configuredDriver: string | null
  executions: number
  sharePct: number
  successCount: number
  alertCount: number
  failedCount: number
  otherCount: number
  skippedCount: number
  successRatePct: number
  openCount: number
  openCriticalCount: number
  resolvedCount: number
  resolutionRatePct: number
  artifactsCount: number
  executionsWithArtifactsCount: number
  artifactGenerationRatePct: number
  avgDurationMs: number | null
  firstExecutionAt: string | null
  lastExecutionAt: string | null
}

export interface PlatformTriggerMetric {
  triggerType: 'MANUAL' | 'CRON' | 'WEBHOOK' | 'API' | 'PLAYGROUND'
  label: string
  isAutomated: boolean
  executions: number
  sharePct: number
  successCount: number
  alertCount: number
  failedCount: number
  openCount: number
  artifactsCount: number
}

export interface PlatformArtifactExtensionMetric {
  extension: string
  executionsCount: number
  artifactsCount: number
  sharePct: number
  publicCount: number
  totalBytes: number
}

export interface PlatformDiagnosticItem {
  id: string
  severity: 'critical' | 'warning' | 'info' | 'positive'
  category: 'attention' | 'reliability' | 'unused' | 'artifacts' | 'automation' | 'notifications'
  title: string
  description: string
  count: number
  affectedNames: string[]
  actionTarget?: 'executions_open' | 'automations' | 'artifacts' | 'channels'
}

export interface PlatformMetricsResponse {
  scope: {
    days: number | null
    since: string | null
    sourceScope: string
    timezone: string
    excludeSkipped: boolean
    generatedAt: string
    automations: Array<{
      id: string
      name: string
      slug: string
      category: string
      isEnabled: boolean
    }>
  }
  summary: {
    totalExecutions: number
    observedSkippedExecutions: number
    inProgressCount: number
    successCount: number
    alertCount: number
    failedCount: number
    canceledCount: number
    skippedCount: number
    successRatePct: number
    openExecutionsCount: number
    openCriticalCount: number
    openAlertCount: number
    openFailedCount: number
    openSuccessCount: number
    openOtherCount: number
    resolvedExecutionsCount: number
    resolutionRatePct: number
    criticalResolutionRatePct: number
    avgTimeToResolveMs: number | null
    oldestOpenAt: string | null
    oldestCriticalOpenAt: string | null
    totalCatalogAutomationsCount: number
    enabledCatalogAutomationsCount: number
    executedAutomationsCount: number
    unusedEnabledAutomationsCount: number
    playgroundExecutionsCount: number
    automatedExecutionsCount: number
    automatedSharePct: number
    aiExecutionsCount: number
    scriptOnlyExecutionsCount: number
    distinctModelsCount: number
    distinctProvidersCount: number
    topModel: { model: string; providerName: string; executions: number; sharePct: number } | null
    topAutomation: { id: string; name: string; executions: number; sharePct: number } | null
    totalArtifactsCount: number
    publicArtifactsCount: number
    privateArtifactsCount: number
    totalArtifactBytes: number
    executionsWithArtifactsCount: number
    executionsWithArtifactsPct: number
    automationsWithArtifactsCount: number
    automationsArtifactsEnabledCount: number
    playgroundGeneratedArtifacts: boolean
    avgArtifactsPerGeneratingExecution: number
    totalTokens: number
    executionsWithTokenData: number
    avgDurationMs: number | null
    medianDurationMs: number | null
    p90DurationMs: number | null
    activeDays: number
    avgExecutionsPerActiveDay: number
    weekendExecutionsCount: number
    weekendExecutionsPct: number
    businessHoursExecutionsCount: number
    businessHoursExecutionsPct: number
    peakHour: { hour: number; label: string; executions: number } | null
    peakWeekday: { day: number; label: string; executions: number } | null
    deliveries: {
      total: number
      sent: number
      failed: number
      pending: number
      skipped: number
    }
  }
  timeline: {
    granularity: MetricsTimelineGranularity
    points: PlatformTimelinePoint[]
  }
  byHour: PlatformHourBucket[]
  byWeekday: PlatformWeekdayBucket[]
  punchcard: {
    maxCellExecutions: number
    cells: PlatformPunchcardCell[]
  }
  activityCalendar: PlatformActivityCalendar
  models: PlatformModelMetric[]
  providers: PlatformProviderMetric[]
  automations: PlatformAutomationMetric[]
  triggers: PlatformTriggerMetric[]
  artifactExtensions: PlatformArtifactExtensionMetric[]
  diagnostics: PlatformDiagnosticItem[]
}

export interface RepositoryTimelinePoint {
  date: string
  label: string
  commits: number
  regularCommits: number
  mergeCommits: number
  insertions: number
  deletions: number
  authorsCount: number
}

export interface RepositoryHourBucket {
  hour: number
  label: string
  commits: number
  insertions: number
  deletions: number
}

export interface RepositoryWeekdayBucket {
  day: number
  shortLabel: string
  fullLabel: string
  isWeekend: boolean
  commits: number
  insertions: number
  deletions: number
}

export interface RepositoryPunchcardCell {
  day: number
  hour: number
  commits: number
}

export interface RepositoryAuthorMetric {
  name: string
  email: string
  commits: number
  regularCommits: number
  mergeCommits: number
  sharePct: number
  insertions: number
  deletions: number
  netLines: number
  filesTouched: number
  activeDays: number
  repositoriesCount: number
  firstCommitAt: string
  lastCommitAt: string
}

export interface RepositoryOpenBranchMetric {
  repositoryId: string
  repositoryName: string
  defaultBranch: string
  name: string
  shortSha: string
  lastCommitAt: string
  ageDays: number
  isStale: boolean
  isMerged: boolean
  aheadCount: number | null
  behindCount: number | null
  authorName: string
  authorEmail: string
  subject: string
  branchUrl: string | null
}

export interface RepositoryBreakdownMetric {
  repositoryId: string
  fullName: string
  defaultBranch: string
  language: string | null
  lastSyncedAt: string | null
  commits: number
  mergeCommits: number
  activeAuthors: number
  insertions: number
  deletions: number
  openBranchesCount: number
  staleBranchesCount: number
  unmergedBranchesCount: number
}

export interface RepositoryHotFileMetric {
  repositoryId: string
  repositoryName: string
  path: string
  commits: number
  insertions: number
  deletions: number
  churn: number
}

export interface RepositoryRecentCommitMetric {
  repositoryId: string
  repositoryName: string
  sha: string
  shortSha: string
  authorName: string
  authorEmail: string
  authoredAt: string
  committedAt: string
  isMerge: boolean
  subject: string
  insertions: number
  deletions: number
  filesChanged: number
  commitUrl: string | null
}

export interface RepositoryCodeReviewMetrics {
  totalPullRequests: number
  mergeCommitPrs: number
  squashPrs: number
  promotionMergesSkipped: number
  activeReviewDays: number
  prsPerActiveReviewDay: number
  avgReviewInsertions: number
  avgReviewDeletions: number
  avgReviewLines: number
  medianReviewLines: number
  p90ReviewLines: number
  avgReviewFiles: number
  avgRawInsertions: number
  avgRawDeletions: number
  avgRawLines: number
  generatedNoisePct: number
  sizeDistribution: {
    smallCount: number
    mediumCount: number
    largeCount: number
    xlargeCount: number
  }
  topReviewers: Array<{
    name: string
    mergedCount: number
    sharePct: number
  }>
}

export interface RepositoryCalendarDay {
  date: string
  weekday: number
  commits: number
  insertions: number
  deletions: number
  authorsCount: number
}

export interface RepositoryActivityCalendar {
  startDate: string
  endDate: string
  totalDays: number
  activeDays: number
  maxDailyCommits: number
  longestStreakDays: number
  currentStreakDays: number
  cappedToYear: boolean
  days: RepositoryCalendarDay[]
}

export interface RepositoryMetricsResponse {
  scope: {
    repositoryId: string | null
    days: number | null
    since: string | null
    branchScope: MetricsBranchScope
    timezone: string
    excludeMerges: boolean
    analyzedRepositoriesCount: number
    totalReadyRepositoriesCount: number
    truncatedHistory: boolean
    generatedAt: string
    repositories: Array<{
      id: string
      fullName: string
      defaultBranch: string
      language: string | null
      status: CodeRepositoryStatus
      lastSyncedAt: string | null
    }>
  }
  summary: {
    totalCommits: number
    regularCommits: number
    mergeCommits: number
    observedMergeCommits: number
    activeAuthors: number
    activeDays: number
    avgCommitsPerActiveDay: number
    insertions: number
    deletions: number
    netLines: number
    filesChanged: number
    openBranchesCount: number
    activeBranchesCount: number
    staleBranchesCount: number
    unmergedBranchesCount: number
    mergedBranchesCount: number
    weekendCommitsCount: number
    weekendCommitsPct: number
    businessHoursCommitsCount: number
    businessHoursCommitsPct: number
    peakHour: { hour: number; label: string; commits: number } | null
    peakWeekday: { day: number; label: string; commits: number } | null
  }
  timeline: {
    granularity: MetricsTimelineGranularity
    points: RepositoryTimelinePoint[]
  }
  byHour: RepositoryHourBucket[]
  byWeekday: RepositoryWeekdayBucket[]
  punchcard: {
    maxCellCommits: number
    cells: RepositoryPunchcardCell[]
  }
  authors: RepositoryAuthorMetric[]
  openBranches: RepositoryOpenBranchMetric[]
  repositoryBreakdown: RepositoryBreakdownMetric[]
  hotFiles: RepositoryHotFileMetric[]
  recentCommits: RepositoryRecentCommitMetric[]
  codeReview?: RepositoryCodeReviewMetrics
  activityCalendar?: RepositoryActivityCalendar
}

export interface AutomationRepositoryBinding {
  repositoryId: string
  permission: RepositoryPermission
}

export interface UserInfo {
  userId?: string
  id?: string
  email: string
  name: string
  role: UserRole
}

export interface ManagedUser {
  id: string
  name: string
  email: string
  role: UserRole
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface ApiKeyItem {
  id: string
  name: string
  keyPrefix: string
  scopes: string[]
  lastUsedAt: string | null
  expiresAt: string | null
  createdAt: string
}

export interface CreatedApiKey extends ApiKeyItem {
  plainTextKey: string
}

export interface HealthResponse {
  status: string
  database: string
  timestamp: string
}

export interface CredentialFieldSchema {
  name: string
  label: string
  inputType:
    | 'text'
    | 'password'
    | 'textarea'
    | 'number'
    | 'select'
    | 'switch'
    | 'credential_select'
    | 'env_vars'
  required: boolean
  isSecret: boolean
  placeholder?: string
  defaultValue?: string
  helpText?: string
  colSpan?: 1 | 2
  credentialTypeFilter?: CredentialType
  options?: { value: string; label: string }[]
  visibleWhen?: { field: string; equals: string }
}

export interface CredentialTypeSchema {
  type: CredentialType
  label: string
  description: string
  fields: CredentialFieldSchema[]
}

export interface CustomEnvVarItem {
  key: string
  value: string
}

export function parseEnvTextToRows(rawText: string): CustomEnvVarItem[] {
  const result: CustomEnvVarItem[] = []
  const lines = String(rawText ?? '').split(/\r?\n/)
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || !line.includes('=')) continue
    const idx = line.indexOf('=')
    const key = line
      .slice(0, idx)
      .trim()
      .replace(/^export\s+/, '')
      .trim()
    const value = line.slice(idx + 1).trim()
    if (key) {
      result.push({ key, value })
    }
  }
  return result
}

export interface CredentialItem {
  id: string
  slug: string
  name: string
  type: CredentialType
  tags: string[]
  metadata: Record<string, unknown>
  envKeys?: string[]
  envVars?: CustomEnvVarItem[]
  envText?: string
  lastTestedAt: string | null
  lastTestStatus: 'UNTESTED' | 'OK' | 'ERROR'
  createdAt: string
  updatedAt: string
}

export function getCredentialEnvKeys(cred: Pick<CredentialItem, 'type' | 'envKeys' | 'metadata'>): string[] {
  if (cred.type !== 'CUSTOM_ENV') return []
  if (Array.isArray(cred.envKeys) && cred.envKeys.length > 0) {
    return cred.envKeys
  }
  const metaKeys = cred.metadata?.envKeys
  if (Array.isArray(metaKeys)) {
    return metaKeys.map((k) => String(k ?? '').trim()).filter(Boolean)
  }
  return []
}

export interface ChannelFieldSchema {
  name: string
  label: string
  inputType: 'text' | 'password' | 'textarea' | 'select' | 'checkbox-group'
  required: boolean
  isSecret: boolean
  colSpan?: 1 | 2
  placeholder?: string
  defaultValue?: string | string[]
  helpText?: string
  options?: Array<{ value: string; label: string }>
}

export interface ChannelTypeSchema {
  type: NotificationChannelType
  label: string
  description: string
  fields: ChannelFieldSchema[]
}

export interface NotificationChannelItem {
  id: string
  slug: string
  name: string
  type: NotificationChannelType
  isEnabled: boolean
  templateConfig: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export type CliTerminalAction = 'install' | 'update' | 'login'
export type AiProviderConnectionType = 'CLI' | 'API'
export type ApiAiProviderDriver = 'GEMINI_API' | 'CLAUDE_API' | 'OPENAI_API' | 'DEEPSEEK_API'

export interface AiProviderStatus {
  installed: boolean
  authenticated: boolean
  binaryPath?: string | null
  version?: string
  details: string
}

export interface AiModelInfo {
  slug: string
  displayName: string
  description?: string
  defaultEffort?: string
  supportedEfforts?: Array<{ effort: string; description?: string }>
}

export interface AiProviderItem {
  id: string
  slug: string
  name: string
  driver: string
  connectionType?: AiProviderConnectionType
  isEnabled: boolean
  defaultModel: string | null
  availableModels: string[]
  modelCatalog?: AiModelInfo[]
  settings: Record<string, unknown>
  hasApiKey?: boolean
  apiKeyHint?: string | null
  baseUrl?: string | null
  updatedAt: string
  status?: AiProviderStatus
}

export interface AutomationArgSchema {
  name: string
  label: string
  type: 'text' | 'textarea' | 'number' | 'select' | 'select_credential' | 'multi_select_credential'
  required?: boolean
  default?: string | number
  placeholder?: string
  credentialType?: CredentialType
  options?: { value: string; label: string }[]
}

export interface AutomationAttachmentSummary {
  id: string
  filename: string
  extension: string
  mimeType: string
  isBinary: boolean
  sizeBytes: number
  storedInContainer: boolean
  createdAt: string
}

export interface AttachmentItem extends AutomationAttachmentSummary {
  sha256?: string | null
  scope?: 'AUTOMATION' | 'EXECUTION'
  origin?: 'AUTOMATION' | 'ADHOC'
  ephemeralPurged?: boolean
  ephemeralPurgedAt?: string | null
  uploadedBy?: string | null
}

export interface AutomationItem {
  id: string
  slug: string
  name: string
  category: string
  description: string
  isEnabled: boolean
  executionMode: ExecutionMode
  scriptContent: string | null
  promptTemplate: string | null
  argsSchema: AutomationArgSchema[]
  timeoutSec: number
  aiProviderId: string | null
  aiProvider: {
    id: string
    slug: string
    name: string
    driver: string
    defaultModel: string | null
  } | null
  aiModel: string | null
  aiOptions: Record<string, unknown>
  allowManual: boolean
  cronEnabled: boolean
  cronExpression: string | null
  cronTimezone: string
  webhookEnabled: boolean
  webhookSlug: string | null
  hasWebhookSecret?: boolean
  webhookFilterExpr?: Record<string, unknown> | null
  webhookAutoResolveSkipped?: boolean
  credentialIds: string[]
  tagFilters: string[]
  channelIds?: string[]
  repositoryAccessMode?: RepositoryAccessMode
  defaultRepositoryPermission?: RepositoryPermission
  repositoryBindings?: AutomationRepositoryBinding[]
  artifactsEnabled?: boolean
  artifactsPublicByDefault?: boolean
  autoResolveOnSuccess?: boolean
  attachmentIds?: string[]
  attachments?: AutomationAttachmentSummary[]
  createdAt: string
  updatedAt: string
}

export interface PlaygroundConfigPayload {
  title?: string
  executionMode: ExecutionMode
  scriptContent?: string | null
  promptTemplate?: string | null
  timeoutSec?: number
  aiProviderId?: string | null
  aiModel?: string | null
  aiOptions?: Record<string, unknown>
  credentialIds?: string[]
  tagFilters?: string[]
  channelIds?: string[]
  repositoryAccessMode?: RepositoryAccessMode
  defaultRepositoryPermission?: RepositoryPermission
  repositoryBindings?: AutomationRepositoryBinding[]
  artifactsEnabled?: boolean
  artifactsPublicByDefault?: boolean
  attachmentIds?: string[]
}

export interface PlaygroundExecutePayload extends PlaygroundConfigPayload {
  inputArgs?: Record<string, unknown>
}

export interface ExecutionSummary {
  id: string
  automationId: string | null
  automationName: string
  automationSlug: string
  triggerType: string
  triggeredBy: string | null
  status: ExecutionStatus
  aiProviderUsed: string | null
  aiModelUsed: string | null
  exitCode: number | null
  durationMs: number | null
  artifactsCount?: number
  attachmentsCount?: number
  isResolved: boolean
  resolvedAt: string | null
  resolvedBy: string | null
  startedAt: string | null
  finishedAt: string | null
  createdAt: string
}

export interface ArtifactSummary {
  id: string
  executionId: string
  automationId: string | null
  automationName: string
  automationSlug: string
  triggerType?: string | null
  executionStatus: ExecutionStatus | null
  executionCreatedAt: string | null
  filename: string
  extension?: string
  title: string
  summary: string | null
  mimeType: string
  isBinary?: boolean
  storedInContainer?: boolean
  sizeBytes: number
  isPublic: boolean
  publicToken: string
  publicUrl: string
  publicDownloadUrl?: string
  createdAt: string
  updatedAt: string
}

export interface ArtifactDetail extends ArtifactSummary {
  content: string
  contentTruncated?: boolean
}

export interface PublicArtifactItem {
  publicToken: string
  title: string
  filename: string
  extension?: string
  summary: string | null
  content: string
  contentTruncated?: boolean
  isBinary?: boolean
  mimeType: string
  sizeBytes: number
  downloadUrl?: string
  createdAt: string
}

export interface PublicArtifactDetail {
  publicToken?: string
  title: string
  filename: string
  extension?: string
  summary: string | null
  content: string
  contentTruncated?: boolean
  isBinary?: boolean
  mimeType: string
  sizeBytes: number
  downloadUrl?: string
  createdAt: string
  automationName: string
  executionStatus: ExecutionStatus | null
  executionDate: string
}

export interface ArtifactExtensionRule {
  ext: string
  label: string
  mimeType: string
  isBinary: boolean
  enabled: boolean
  isDefault?: boolean
}

export interface ArtifactSettingsConfig {
  maxFileSizeMb: number
  extensions: ArtifactExtensionRule[]
  isCustom: boolean
  updatedAt: string | null
}

export interface AttachmentSettingsConfig {
  maxFileSizeMb: number
  persistExecutionAttachments: boolean
  extensions: ArtifactExtensionRule[]
  isCustom: boolean
  updatedAt: string | null
}

export interface PublicExecutionArtifactsResponse {
  automationName: string
  executionStatus: ExecutionStatus
  executionDate: string
  artifacts: PublicArtifactItem[]
}

export interface ExecutionDetail extends ExecutionSummary {
  inputArgs: Record<string, unknown>
  playgroundConfig?: PlaygroundConfigPayload | null
  rawLogs: string
  aiResponse: string | null
  structuredOutput: Record<string, unknown> | null
  tokenUsage: Record<string, unknown> | null
  publicArtifactsToken?: string | null
  publicArtifactsUrl?: string | null
  artifacts?: Array<{
    id: string
    executionId: string
    automationId: string | null
    filename: string
    extension?: string
    title: string
    summary: string | null
    content: string
    contentTruncated?: boolean
    isBinary?: boolean
    storedInContainer?: boolean
    mimeType: string
    sizeBytes: number
    isPublic: boolean
    publicToken: string
    publicUrl: string
    publicDownloadUrl?: string
    createdAt: string
    updatedAt: string
  }>
  attachments?: AttachmentItem[]
  deliveries: Array<{
    id: string
    channelId: string
    channelName: string
    status: string
    httpStatus: number | null
    errorMessage: string | null
    sentAt: string | null
  }>
}

export interface PromptTemplateConfig {
  template: string
  defaultTemplate: string
  isCustom: boolean
  updatedAt: string | null
  availableVariables: Array<{ token: string; description: string }>
}

export interface PromptPreviewResult {
  finalPrompt: string
  credentialsContext: string
  isCustomEnvelope: boolean
  credentialCount: number
}

export interface BrandingConfig {
  showLoginLogo: boolean
  colorTheme?: string
  loginLogoDataUrl: string | null
  menuExpandedLogoDataUrl: string | null
  menuCollapsedLogoDataUrl: string | null
  updatedAt: string | null
}

export interface WebhookFilterPresetItem {
  id: string
  title: string
  description: string
  path: string
  equals: string
  isBuiltIn: boolean
  createdAt?: string | null
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY)
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers = new Headers(options.headers)
  headers.set('Content-Type', 'application/json')
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  })

  if (!response.ok) {
    let message = `Erro HTTP ${response.status}`
    try {
      const data = await response.json()
      if (data?.message) {
        message = Array.isArray(data.message) ? data.message.join(', ') : String(data.message)
      }
    } catch {
      // ignora erro de parse
    }
    if (response.status === 401 && path !== '/auth/login') {
      setStoredToken(null)
    }
    throw new Error(message)
  }

  return response.json() as Promise<T>
}

export const api = {
  health: () => request<HealthResponse>('/health'),
  setupStatus: () => request<{ needsSetup: boolean }>('/auth/setup-status'),
  setup: (name: string, email: string, password: string) =>
    request<{ accessToken: string; user: UserInfo }>('/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email: string, password: string) =>
    request<{ accessToken: string; user: UserInfo }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<UserInfo>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ updated: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  listUsers: (params?: { search?: string; page?: number; perPage?: number }) => {
    const qs = new URLSearchParams()
    if (params?.search?.trim()) qs.set('search', params.search.trim())
    if (params?.page) qs.set('page', String(params.page))
    if (params?.perPage) qs.set('perPage', String(params.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<ManagedUser>>(query ? `/users?${query}` : '/users')
  },
  createUser: (payload: { name: string; email: string; password: string; role: UserRole }) =>
    request<ManagedUser>('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (
    id: string,
    payload: { name?: string; role?: UserRole; isActive?: boolean; password?: string },
  ) => request<ManagedUser>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/users/${id}`, { method: 'DELETE' }),

  listApiKeys: (params?: { search?: string; page?: number; perPage?: number }) => {
    const qs = new URLSearchParams()
    if (params?.search?.trim()) qs.set('search', params.search.trim())
    if (params?.page) qs.set('page', String(params.page))
    if (params?.perPage) qs.set('perPage', String(params.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<ApiKeyItem>>(query ? `/api-keys?${query}` : '/api-keys')
  },
  createApiKey: (name: string, scopes?: string[]) =>
    request<CreatedApiKey>('/api-keys', { method: 'POST', body: JSON.stringify({ name, scopes }) }),
  revokeApiKey: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api-keys/${id}`, { method: 'DELETE' }),

  // Credentials Hub
  getCredentialTypes: () => request<CredentialTypeSchema[]>('/credentials/types'),
  listCredentials: (
    filters?:
      | CredentialType
      | {
          type?: CredentialType | string
          testStatus?: string
          search?: string
          page?: number
          perPage?: number
        },
  ) => {
    if (!filters) return request<PaginatedResponse<CredentialItem>>('/credentials')
    if (typeof filters === 'string') {
      return request<PaginatedResponse<CredentialItem>>(
        `/credentials?type=${encodeURIComponent(filters)}`,
      )
    }
    const qs = new URLSearchParams()
    if (filters.type) qs.set('type', filters.type)
    if (filters.testStatus) qs.set('testStatus', filters.testStatus)
    if (filters.search?.trim()) qs.set('search', filters.search.trim())
    if (filters.page) qs.set('page', String(filters.page))
    if (filters.perPage) qs.set('perPage', String(filters.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<CredentialItem>>(
      query ? `/credentials?${query}` : '/credentials',
    )
  },
  createCredential: (payload: {
    slug: string
    name: string
    type: CredentialType
    tags?: string[]
    metadata?: Record<string, unknown>
    secrets?: Record<string, unknown>
  }) => request<CredentialItem>('/credentials', { method: 'POST', body: JSON.stringify(payload) }),
  updateCredential: (
    id: string,
    payload: {
      slug?: string
      name?: string
      tags?: string[]
      metadata?: Record<string, unknown>
      secrets?: Record<string, unknown>
    },
  ) =>
    request<CredentialItem>(`/credentials/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCredential: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/credentials/${id}`, { method: 'DELETE' }),
  testCredential: (id: string) =>
    request<{ ok: boolean; status: string; message: string; testedAt: string }>(
      `/credentials/${id}/test`,
      { method: 'POST' },
    ),

  // AI Providers
  listAiProviders: (filters?: {
    connectionType?: AiProviderConnectionType
    authStatus?: string
    search?: string
    page?: number
    perPage?: number
  }) => {
    const qs = new URLSearchParams()
    if (filters?.connectionType) qs.set('connectionType', filters.connectionType)
    if (filters?.authStatus) qs.set('authStatus', filters.authStatus)
    if (filters?.search?.trim()) qs.set('search', filters.search.trim())
    if (filters?.page) qs.set('page', String(filters.page))
    if (filters?.perPage) qs.set('perPage', String(filters.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<AiProviderItem> & { unfilteredTotal: number }>(
      query ? `/ai-providers?${query}` : '/ai-providers',
    )
  },
  createApiAiProvider: (payload: {
    name: string
    slug?: string
    driver: ApiAiProviderDriver
    apiKey: string
    baseUrl?: string
    defaultModel?: string
    settings?: Record<string, unknown>
  }) =>
    request<AiProviderItem>('/ai-providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteAiProvider: (slug: string) =>
    request<{ deleted: boolean; slug: string }>(`/ai-providers/${slug}`, {
      method: 'DELETE',
    }),
  scanAiProviders: () =>
    request<PaginatedResponse<AiProviderItem> & { unfilteredTotal: number }>(
      '/ai-providers/scan',
      { method: 'POST' },
    ),
  getAiProviderStatus: (slug: string) => request<AiProviderStatus>(`/ai-providers/${slug}/status`),
  discoverAiModels: (slug: string) =>
    request<{ slug: string; models: string[]; discoveredLive: boolean }>(
      `/ai-providers/${slug}/models`,
    ),
  updateAiProvider: (slug: string, payload: Record<string, unknown>) =>
    request<AiProviderItem>(`/ai-providers/${slug}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testAiProvider: (
    slug: string,
    payload?: { prompt?: string; model?: string; effort?: string },
  ) =>
    request<{
      ok: boolean
      status: string
      modelUsed: string
      effortUsed: string
      responseText: string
      tokenUsage: Record<string, unknown> | null
      durationMs: number
      exitCode: number
      logs: string[]
    }>(`/ai-providers/${slug}/test`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  logoutAiProvider: (slug: string) =>
    request<AiProviderItem>(`/ai-providers/${slug}/logout`, {
      method: 'POST',
    }),
  startAiProviderTerminal: (
    slug: string,
    payload: { action: CliTerminalAction; cols?: number; rows?: number },
  ) =>
    request<{ sessionId: string; action: CliTerminalAction; description: string }>(
      `/ai-providers/${slug}/terminal`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  getAiProviderTerminalStreamUrl: (slug: string, sessionId: string) => {
    const token = getStoredToken() || ''
    return `/api/ai-providers/${encodeURIComponent(slug)}/terminal/${encodeURIComponent(sessionId)}/stream?token=${encodeURIComponent(token)}`
  },
  sendAiProviderTerminalInput: (slug: string, sessionId: string, data: string) =>
    request<{ ok: boolean }>(
      `/ai-providers/${encodeURIComponent(slug)}/terminal/${encodeURIComponent(sessionId)}/input`,
      {
        method: 'POST',
        body: JSON.stringify({ data }),
      },
    ),
  resizeAiProviderTerminal: (slug: string, sessionId: string, cols: number, rows: number) =>
    request<{ ok: boolean }>(
      `/ai-providers/${encodeURIComponent(slug)}/terminal/${encodeURIComponent(sessionId)}/resize`,
      {
        method: 'POST',
        body: JSON.stringify({ cols, rows }),
      },
    ),
  closeAiProviderTerminal: (slug: string, sessionId: string) =>
    request<{ closed: boolean }>(
      `/ai-providers/${encodeURIComponent(slug)}/terminal/${encodeURIComponent(sessionId)}`,
      {
        method: 'DELETE',
      },
    ),

  // Automations
  listAutomations: (filters?: {
    category?: string
    executionMode?: string
    status?: string
    trigger?: string
    search?: string
    page?: number
    perPage?: number
  }) => {
    const qs = new URLSearchParams()
    if (filters?.category) qs.set('category', filters.category)
    if (filters?.executionMode) qs.set('executionMode', filters.executionMode)
    if (filters?.status) qs.set('status', filters.status)
    if (filters?.trigger) qs.set('trigger', filters.trigger)
    if (filters?.search?.trim()) qs.set('search', filters.search.trim())
    if (filters?.page) qs.set('page', String(filters.page))
    if (filters?.perPage) qs.set('perPage', String(filters.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<AutomationItem> & { categories?: string[] }>(
      query ? `/automations?${query}` : '/automations',
    )
  },
  createAutomation: (payload: Record<string, unknown>) =>
    request<AutomationItem>('/automations', { method: 'POST', body: JSON.stringify(payload) }),
  updateAutomation: (idOrSlug: string, payload: Record<string, unknown>) =>
    request<AutomationItem>(`/automations/${idOrSlug}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleAutomation: (idOrSlug: string) =>
    request<AutomationItem>(`/automations/${idOrSlug}/toggle`, { method: 'PATCH' }),
  deleteAutomation: (idOrSlug: string) =>
    request<{ deleted: boolean; id: string }>(`/automations/${idOrSlug}`, { method: 'DELETE' }),
  runAutomation: (
    idOrSlug: string,
    args: Record<string, unknown>,
    attachmentIds?: string[],
  ) =>
    request<{ executionId: string; status: ExecutionStatus }>(`/automations/${idOrSlug}/run`, {
      method: 'POST',
      body: JSON.stringify({
        args,
        ...(attachmentIds && attachmentIds.length > 0 ? { attachmentIds } : {}),
      }),
    }),

  // Notification Channels
  getChannelTypes: () => request<ChannelTypeSchema[]>('/channels/types'),
  listChannels: (filters?: {
    type?: string
    status?: string
    search?: string
    page?: number
    perPage?: number
  }) => {
    const qs = new URLSearchParams()
    if (filters?.type) qs.set('type', filters.type)
    if (filters?.status) qs.set('status', filters.status)
    if (filters?.search?.trim()) qs.set('search', filters.search.trim())
    if (filters?.page) qs.set('page', String(filters.page))
    if (filters?.perPage) qs.set('perPage', String(filters.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<NotificationChannelItem>>(
      query ? `/channels?${query}` : '/channels',
    )
  },
  createChannel: (payload: {
    slug: string
    name: string
    type: NotificationChannelType
    isEnabled?: boolean
    secrets?: Record<string, unknown>
    templateConfig?: Record<string, unknown>
  }) =>
    request<NotificationChannelItem>('/channels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateChannel: (
    id: string,
    payload: {
      slug?: string
      name?: string
      isEnabled?: boolean
      secrets?: Record<string, unknown>
      templateConfig?: Record<string, unknown>
    },
  ) =>
    request<NotificationChannelItem>(`/channels/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteChannel: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/channels/${id}`, { method: 'DELETE' }),
  testChannel: (id: string, message?: string) =>
    request<{
      ok: boolean
      httpStatus: number | null
      message: string
      responsePayload: string
      testedAt: string
    }>(`/channels/${id}/test`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  // Executions
  listExecutions: (
    filters?:
      | ExecutionStatus
      | {
          automationId?: string
          status?: ExecutionStatus | ExecutionStatus[]
          triggerType?: string
          hasArtifacts?: 'true' | 'false'
          isResolved?: 'true' | 'false'
          search?: string
          page?: number
          perPage?: number
          limit?: number
        },
  ) => {
    if (!filters) return request<PaginatedResponse<ExecutionSummary>>('/executions')
    if (typeof filters === 'string') {
      return request<PaginatedResponse<ExecutionSummary>>(
        `/executions?status=${encodeURIComponent(filters)}`,
      )
    }
    const params = new URLSearchParams()
    if (filters.automationId) params.set('automationId', filters.automationId)
    if (filters.status) {
      const statusList = Array.isArray(filters.status)
        ? filters.status.filter(Boolean)
        : [filters.status]
      if (statusList.length > 0) {
        params.set('status', statusList.join(','))
      }
    }
    if (filters.triggerType) params.set('triggerType', filters.triggerType)
    if (filters.hasArtifacts) params.set('hasArtifacts', filters.hasArtifacts)
    if (filters.isResolved) params.set('isResolved', filters.isResolved)
    if (filters.search?.trim()) params.set('search', filters.search.trim())
    if (filters.page) params.set('page', String(filters.page))
    if (filters.perPage) params.set('perPage', String(filters.perPage))
    if (filters.limit && !filters.perPage) params.set('limit', String(filters.limit))
    const qs = params.toString()
    return request<PaginatedResponse<ExecutionSummary>>(qs ? `/executions?${qs}` : '/executions')
  },
  getPlatformMetrics: (params?: {
    days?: number
    sourceScope?: PlatformMetricsSourceScope
    timezone?: string
    excludeSkipped?: boolean
  }) => {
    const search = new URLSearchParams()
    if (params?.days !== undefined) search.set('days', String(params.days))
    if (params?.sourceScope) search.set('sourceScope', params.sourceScope)
    if (params?.timezone) search.set('timezone', params.timezone)
    if (params?.excludeSkipped !== undefined) {
      search.set('excludeSkipped', params.excludeSkipped ? 'true' : 'false')
    }
    const qs = search.toString()
    return request<PlatformMetricsResponse>(
      qs ? `/executions/metrics?${qs}` : '/executions/metrics',
    )
  },
  getExecution: (id: string) => request<ExecutionDetail>(`/executions/${id}`),
  rerunExecution: (id: string) =>
    request<{
      executionId: string
      status: ExecutionStatus
      automationId: string | null
      automationSlug: string
    }>(`/executions/${id}/rerun`, { method: 'POST' }),
  cancelExecution: (id: string) =>
    request<{ id: string; status: string }>(`/executions/${id}/cancel`, { method: 'POST' }),
  updateExecutionResolution: (id: string, isResolved: boolean) =>
    request<{
      id: string
      isResolved: boolean
      resolvedAt: string | null
      resolvedBy: string | null
    }>(`/executions/${id}/resolution`, {
      method: 'PATCH',
      body: JSON.stringify({ isResolved }),
    }),
  bulkUpdateExecutionsResolution: (ids: string[], isResolved: boolean) =>
    request<{
      updatedCount: number
      ids: string[]
      isResolved: boolean
      resolvedAt: string | null
      resolvedBy: string | null
    }>('/executions/bulk/resolution', {
      method: 'PATCH',
      body: JSON.stringify({ ids, isResolved }),
    }),
  deleteExecution: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/executions/${id}`, { method: 'DELETE' }),
  bulkDeleteExecutions: (ids: string[]) =>
    request<{ deletedCount: number; ids: string[] }>('/executions/bulk/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  executePlayground: (payload: PlaygroundExecutePayload) =>
    request<{ executionId: string; status: string }>('/executions/playground', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  redeliverExecution: (executionId: string, channelId: string) =>
    request<{
      id: string
      channelId: string
      channelName: string
      status: string
      httpStatus: number | null
      errorMessage: string | null
      sentAt: string | null
    }>(`/executions/${executionId}/redeliver/${channelId}`, { method: 'POST' }),
  getExecutionStreamUrl: (id: string) => {
    const token = getStoredToken() || ''
    return `/api/executions/${id}/stream?token=${encodeURIComponent(token)}`
  },

  // Settings (Prompt Global & Branding White Label)
  getPromptTemplate: () => request<PromptTemplateConfig>('/settings/prompt-template'),
  updatePromptTemplate: (template: string | null) =>
    request<PromptTemplateConfig>('/settings/prompt-template', {
      method: 'PUT',
      body: JSON.stringify({ template }),
    }),
  getBranding: async (): Promise<BrandingConfig> => {
    const response = await fetch('/api/settings/branding', { cache: 'no-store' })
    if (!response.ok) {
      throw new Error('Falha ao carregar configurações de identidade visual.')
    }
    return response.json() as Promise<BrandingConfig>
  },
  updateBranding: (payload: {
    showLoginLogo?: boolean
    colorTheme?: string | null
    loginLogoDataUrl?: string | null
    menuExpandedLogoDataUrl?: string | null
    menuCollapsedLogoDataUrl?: string | null
  }) =>
    request<BrandingConfig>('/settings/branding', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  previewPrompt: (payload: {
    promptTemplate?: string
    credentialIds?: string[]
    channelIds?: string[]
    attachmentIds?: string[]
    repositoryAccessMode?: RepositoryAccessMode
    defaultRepositoryPermission?: RepositoryPermission
    repositoryBindings?: AutomationRepositoryBinding[]
    automationName?: string
    automationSlug?: string
    envelopeOverride?: string
    artifactsEnabled?: boolean
    artifactsPublicByDefault?: boolean
  }) =>
    request<PromptPreviewResult>('/settings/prompt-preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getArtifactsSettings: () => request<ArtifactSettingsConfig>('/settings/artifacts'),
  updateArtifactsSettings: (payload: {
    maxFileSizeMb?: number
    extensions?: Array<{
      ext: string
      label?: string
      mimeType?: string
      isBinary?: boolean
      enabled: boolean
    }>
    resetToDefault?: boolean
  }) =>
    request<ArtifactSettingsConfig>('/settings/artifacts', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getAttachmentsSettings: () => request<AttachmentSettingsConfig>('/settings/attachments'),
  updateAttachmentsSettings: (payload: {
    maxFileSizeMb?: number
    persistExecutionAttachments?: boolean
    extensions?: Array<{
      ext: string
      label?: string
      mimeType?: string
      isBinary?: boolean
      enabled: boolean
    }>
    resetToDefault?: boolean
  }) =>
    request<AttachmentSettingsConfig>('/settings/attachments', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  listWebhookFilterPresets: () =>
    request<WebhookFilterPresetItem[]>('/settings/webhook-filter-presets'),
  createWebhookFilterPreset: (payload: {
    title: string
    description?: string
    path: string
    equals: string
  }) =>
    request<{ preset: WebhookFilterPresetItem; items: WebhookFilterPresetItem[] }>(
      '/settings/webhook-filter-presets',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  deleteWebhookFilterPreset: (id: string) =>
    request<{ deleted: boolean; id: string; items: WebhookFilterPresetItem[] }>(
      `/settings/webhook-filter-presets/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      },
    ),

  // Code Repositories & Git Providers
  listGitProviderTypes: () => request<GitProviderTypeMeta[]>('/repositories/provider-types'),
  listGitProviders: (filters?: {
    providerType?: string
    accountType?: string
    search?: string
    page?: number
    perPage?: number
  }) => {
    const qs = new URLSearchParams()
    if (filters?.providerType) qs.set('providerType', filters.providerType)
    if (filters?.accountType) qs.set('accountType', filters.accountType)
    if (filters?.search?.trim()) qs.set('search', filters.search.trim())
    if (filters?.page) qs.set('page', String(filters.page))
    if (filters?.perPage) qs.set('perPage', String(filters.perPage))
    const query = qs.toString()
    return request<PaginatedResponse<GitProviderItem>>(
      query ? `/repositories/providers?${query}` : '/repositories/providers',
    )
  },
  discoverGitProvider: (payload: {
    providerType: GitProviderType
    config: Record<string, unknown>
    secrets: Record<string, unknown>
  }) =>
    request<{ ok: boolean; installations: GitInstallationInfo[] }>(
      '/repositories/providers/discover',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  createGitProvider: (payload: {
    providerType: GitProviderType
    name: string
    accountLogin?: string
    accountType?: string
    config: Record<string, unknown>
    secrets: Record<string, unknown>
  }) =>
    request<GitProviderItem>('/repositories/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateGitProvider: (
    id: string,
    payload: {
      name?: string
      accountLogin?: string
      accountType?: string
      config?: Record<string, unknown>
      secrets?: Record<string, unknown>
      isActive?: boolean
    },
  ) =>
    request<GitProviderItem>(`/repositories/providers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testGitProvider: (id: string) =>
    request<{ ok: boolean; message: string }>(`/repositories/providers/${id}/test`, {
      method: 'POST',
    }),
  deleteGitProvider: (id: string) =>
    request<{ deleted: boolean }>(`/repositories/providers/${id}`, {
      method: 'DELETE',
    }),
  listRemoteRepositories: (providerId: string) =>
    request<RemoteRepositoryItem[]>(`/repositories/providers/${providerId}/remote`),
  listRepositories: (filters?: {
    status?: string
    visibility?: string
    providerId?: string
    search?: string
    page?: number
    perPage?: number
  }) => {
    const qs = new URLSearchParams()
    if (filters?.status) qs.set('status', filters.status)
    if (filters?.visibility) qs.set('visibility', filters.visibility)
    if (filters?.providerId) qs.set('providerId', filters.providerId)
    if (filters?.search?.trim()) qs.set('search', filters.search.trim())
    if (filters?.page) qs.set('page', String(filters.page))
    if (filters?.perPage) qs.set('perPage', String(filters.perPage))
    const query = qs.toString()
    return request<CodeRepositoryListResponse>(query ? `/repositories?${query}` : '/repositories')
  },
  getRepositoryMetrics: (params?: {
    repositoryId?: string
    days?: number
    branchScope?: MetricsBranchScope
    timezone?: string
    excludeMerges?: boolean
  }) => {
    const search = new URLSearchParams()
    if (params?.days !== undefined) search.set('days', String(params.days))
    if (params?.branchScope) search.set('branchScope', params.branchScope)
    if (params?.timezone) search.set('timezone', params.timezone)
    if (params?.excludeMerges) search.set('excludeMerges', 'true')
    const qs = search.toString()
    const basePath = params?.repositoryId
      ? `/repositories/${encodeURIComponent(params.repositoryId)}/metrics`
      : '/repositories/metrics'
    return request<RepositoryMetricsResponse>(qs ? `${basePath}?${qs}` : basePath)
  },
  addRepositories: (payload: { gitProviderId: string; externalIds: string[] }) =>
    request<{ addedCount: number; items: CodeRepositoryItem[] }>('/repositories/add', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  syncRepository: (id: string) =>
    request<{ queued: boolean; id?: string }>(`/repositories/${id}/sync`, {
      method: 'POST',
    }),
  syncAllRepositories: () =>
    request<{ queuedCount: number }>('/repositories/sync-all', {
      method: 'POST',
    }),
  deleteRepository: (id: string) =>
    request<{ deleting: boolean; id: string }>(`/repositories/${id}`, {
      method: 'DELETE',
    }),

  // Artifacts
  listArtifacts: (filters?: {
    automationId?: string
    executionId?: string
    isPublic?: 'true' | 'false'
    extension?: string
    search?: string
    page?: number
    perPage?: number
  }) => {
    const params = new URLSearchParams()
    if (filters?.automationId) params.set('automationId', filters.automationId)
    if (filters?.executionId) params.set('executionId', filters.executionId)
    if (filters?.isPublic) params.set('isPublic', filters.isPublic)
    if (filters?.extension) params.set('extension', filters.extension)
    if (filters?.search?.trim()) params.set('search', filters.search.trim())
    if (filters?.page) params.set('page', String(filters.page))
    if (filters?.perPage) params.set('perPage', String(filters.perPage))
    const qs = params.toString()
    return request<PaginatedResponse<ArtifactSummary>>(qs ? `/artifacts?${qs}` : '/artifacts')
  },
  getArtifact: (id: string) => request<ArtifactDetail>(`/artifacts/${id}`),
  getArtifactDownloadUrl: (id: string) => {
    const token = getStoredToken() || ''
    return `/api/artifacts/${encodeURIComponent(id)}/download?token=${encodeURIComponent(token)}`
  },
  getPublicArtifactDownloadUrl: (publicToken: string) =>
    `/api/public/artifacts/${encodeURIComponent(publicToken)}/download`,
  createManualArtifact: (payload: {
    executionId: string
    title?: string
    filename?: string
    summary?: string
    content?: string
    isPublic: boolean
  }) =>
    request<ArtifactDetail>('/artifacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateArtifactVisibility: (id: string, isPublic: boolean) =>
    request<ArtifactDetail>(`/artifacts/${id}/visibility`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublic }),
    }),
  deleteArtifact: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/artifacts/${id}`, { method: 'DELETE' }),
  getPublicArtifact: async (token: string): Promise<PublicArtifactDetail> => {
    const response = await fetch(`/api/public/artifacts/${encodeURIComponent(token)}`, {
      cache: 'no-store',
    })
    if (!response.ok) {
      throw new Error('Artefato indisponível ou privado.')
    }
    return response.json() as Promise<PublicArtifactDetail>
  },
  getPublicExecutionArtifacts: async (token: string): Promise<PublicExecutionArtifactsResponse> => {
    const response = await fetch(
      `/api/public/executions/${encodeURIComponent(token)}/artifacts`,
      { cache: 'no-store' },
    )
    if (!response.ok) {
      throw new Error('Artefatos indisponíveis ou privados.')
    }
    return response.json() as Promise<PublicExecutionArtifactsResponse>
  },

  // Attachments (Anexos de entrada)
  uploadAttachment: async (
    file: File,
    scope: 'AUTOMATION' | 'EXECUTION' = 'EXECUTION',
  ): Promise<AttachmentItem> => {
    const token = getStoredToken()
    const formData = new FormData()
    formData.append('file', file)
    formData.append('scope', scope)

    const headers = new Headers()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }

    const response = await fetch('/api/attachments', {
      method: 'POST',
      headers,
      body: formData,
    })

    if (!response.ok) {
      let message = `Erro HTTP ${response.status} ao enviar anexo.`
      try {
        const data = await response.json()
        if (data?.message) {
          message = Array.isArray(data.message) ? data.message.join(', ') : String(data.message)
        }
      } catch {
        // ignora erro de parse
      }
      if (response.status === 401) {
        setStoredToken(null)
      }
      throw new Error(message)
    }

    return response.json() as Promise<AttachmentItem>
  },
  getAttachmentDownloadUrl: (id: string) => {
    const token = getStoredToken() || ''
    return `/api/attachments/${encodeURIComponent(id)}/download?token=${encodeURIComponent(token)}`
  },
  deleteAttachment: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/attachments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
}
