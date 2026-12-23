import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { ChildProcess, spawn } from 'child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'fs/promises';
import Redis from 'ioredis';
import * as path from 'path';
import { In, Repository } from 'typeorm';
import { AiProvidersService } from '../ai-providers/ai-providers.service';
import { ArtifactsService } from '../artifacts/artifacts.service';
import { AttachmentsService } from '../attachments/attachments.service';
import { ChannelsService } from '../channels/channels.service';
import { CredentialsService } from '../credentials/credentials.service';
import {
  AiProvider,
  Attachment,
  Automation,
  ChannelDispatchCondition,
  CodeRepository,
  CodeRepositoryStatus,
  Credential,
  Execution,
  ExecutionArtifact,
  ExecutionMode,
  ExecutionStatus,
  NotificationChannel,
  RepositoryAccessMode,
  RepositoryPermission,
  TriggerType,
} from '../database/entities';
import {
  RepositoriesService,
  ResolvedExecutionRepository,
} from '../repositories/repositories.service';
import { composeFinalPrompt } from '../settings/prompt-composer.util';
import { SettingsService } from '../settings/settings.service';
import { EXEC_CANCEL_CHANNEL, EXEC_LOG_CHANNEL } from './executions.service';

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\x07]*\x07)/g;

interface ResolvedExecutionTarget {
  id: string | null;
  name: string;
  slug: string;
  isPlayground: boolean;
  executionMode: ExecutionMode;
  scriptContent: string | null;
  promptTemplate: string | null;
  argsSchema: Record<string, unknown>[];
  timeoutSec: number;
  aiProvider: AiProvider | null;
  aiModel: string | null;
  aiOptions: Record<string, unknown>;
  credentials: Array<{ credential: Credential | null; tagFilter: string | null }>;
  channels: Array<{ channel: NotificationChannel; condition: ChannelDispatchCondition }>;
  repositoryAccessMode: RepositoryAccessMode;
  defaultRepositoryPermission: RepositoryPermission;
  repositories: Array<{ repository: CodeRepository; permission: RepositoryPermission }>;
  attachments: Attachment[];
  artifactsEnabled: boolean;
  artifactsPublicByDefault: boolean;
  autoResolveOnSuccess: boolean;
}

@Processor('automation-executions', { concurrency: 4 })
export class ExecutionProcessor extends WorkerHost {
  private readonly logger = new Logger(ExecutionProcessor.name);
  private readonly redisPub: Redis;

  constructor(
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    @InjectRepository(Automation)
    private readonly automationsRepo: Repository<Automation>,
    @InjectRepository(AiProvider)
    private readonly aiProvidersRepo: Repository<AiProvider>,
    @InjectRepository(Credential)
    private readonly credsRepo: Repository<Credential>,
    @InjectRepository(CodeRepository)
    private readonly codeReposRepo: Repository<CodeRepository>,
    @InjectRepository(NotificationChannel)
    private readonly channelsRepo: Repository<NotificationChannel>,
    private readonly credentialsService: CredentialsService,
    private readonly repositoriesService: RepositoriesService,
    private readonly channelsService: ChannelsService,
    private readonly aiProvidersService: AiProvidersService,
    private readonly artifactsService: ArtifactsService,
    private readonly attachmentsService: AttachmentsService,
    private readonly settingsService: SettingsService,
    private readonly configService: ConfigService,
  ) {
    super();
    this.redisPub = this.createRedisClient();
  }

  private createRedisClient(): Redis {
    return new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'redis'),
      port: parseInt(this.configService.get<string>('REDIS_PORT', '6379'), 10),
      password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
    });
  }

  async process(job: Job<{ executionId?: string; automationId?: string }>): Promise<void> {
    let executionId = job.data.executionId;
    let exec: Execution | null = null;

    if (!executionId && job.data.automationId) {
      const target = await this.automationsRepo.findOne({
        where: { id: job.data.automationId },
        relations: ['aiProvider'],
      });
      if (!target || !target.isEnabled || !target.cronEnabled) {
        return;
      }
      const created = this.executionsRepo.create({
        automationId: target.id,
        triggerType: TriggerType.CRON,
        triggeredBy: 'cron',
        status: ExecutionStatus.QUEUED,
        inputArgs: {},
        aiProviderUsed: target.aiProvider?.slug ?? null,
        aiModelUsed: target.aiModel ?? target.aiProvider?.defaultModel ?? null,
        rawLogs: '',
      });
      exec = await this.executionsRepo.save(created);
      executionId = exec.id;
    } else if (executionId) {
      exec = await this.executionsRepo.findOne({ where: { id: executionId } });
    }

    if (!exec || !executionId || exec.status === ExecutionStatus.CANCELED) {
      return;
    }

    const automation = await this.resolveExecutionTarget(exec);
    if (!automation) {
      exec.status = ExecutionStatus.FAILED;
      exec.rawLogs = exec.automationId
        ? '[erro] Automação associada não encontrada.'
        : '[erro] Configuração de Playground não encontrada para esta execução.';
      exec.finishedAt = new Date();
      await this.executionsRepo.save(exec);
      return;
    }

    const startedAt = new Date();
    exec.status = ExecutionStatus.RUNNING;
    exec.startedAt = startedAt;
    await this.executionsRepo.save(exec);

    const runDir = path.join('/tmp/runs', executionId);
    const artifactsDir = path.join(runDir, 'artifacts');
    const skipNotifyFile = path.join(runDir, 'skip-notify');
    await mkdir(runDir, { recursive: true, mode: 0o700 });
    if (automation.artifactsEnabled) {
      await mkdir(artifactsDir, { recursive: true, mode: 0o700 });
    }

    const cancelSub = this.createRedisClient();
    const abortController = new AbortController();
    let activeChild: ChildProcess | null = null;
    let canceled = false;
    const logLines: string[] = [];
    let secretsToRedact: string[] = [];
    let repoPathsToPrune: string[] = [];
    let cleanupCredentialsRuntime: (() => Promise<void>) | null = null;

    const sanitizeLine = (raw: string): string => {
      let cleaned = raw.replace(ANSI_RE, '').replace(/\r/g, '');
      for (const secret of secretsToRedact) {
        if (secret) {
          cleaned = cleaned.split(secret).join('[REDACTED]');
        }
      }
      return cleaned;
    };

    const emitLine = (raw: string) => {
      const line = sanitizeLine(raw);
      logLines.push(line);
      this.redisPub
        .publish(EXEC_LOG_CHANNEL(executionId), JSON.stringify({ event: 'line', line }))
        .catch(() => undefined);
    };

    try {
      await cancelSub.subscribe(EXEC_CANCEL_CHANNEL(executionId));
      cancelSub.on('message', () => {
        canceled = true;
        emitLine('[!] Cancelamento solicitado pelo usuário...');
        if (!abortController.signal.aborted) {
          abortController.abort();
        }
        if (activeChild && !activeChild.killed) {
          activeChild.kill('SIGINT');
          setTimeout(() => {
            if (activeChild && !activeChild.killed) {
              activeChild.kill('SIGTERM');
            }
          }, 1500);
        }
      });

      emitLine(
        `[trigger-ops] Iniciando ${automation.isPlayground ? 'Playground' : 'automação'} "${automation.name}" (${automation.executionMode})`,
      );

      // Resolve credenciais vinculadas (IDs diretos + tags + seleções dinâmicas nos args)
      const resolvedCreds = await this.resolveCredentials(automation, exec.inputArgs);
      const prepared = await this.credentialsService.prepareRuntime(runDir, resolvedCreds);
      cleanupCredentialsRuntime = prepared.cleanup;
      secretsToRedact = [...prepared.secretsToRedact];

      if (resolvedCreds.length > 0) {
        emitLine(
          `[trigger-ops] ${resolvedCreds.length} credencial(is) injetada(s) em ambiente efêmero.`,
        );
      }

      // Resolve repositórios de código vinculados e gera tokens efêmeros escopados
      const resolvedRepos = await this.resolveRepositories(automation);
      const preparedRepos = await this.repositoriesService.prepareRuntimeForExecution(
        runDir,
        resolvedRepos,
        prepared.env,
      );
      secretsToRedact.push(...preparedRepos.secretsToRedact);
      repoPathsToPrune = preparedRepos.repoPathsToPrune;

      if (resolvedRepos.length > 0) {
        emitLine(
          `[trigger-ops] ${resolvedRepos.length} repositório(s) de código disponibilizado(s) com autenticação efêmera.`,
        );
      }

      // Provisiona anexos de entrada (fixos da Automação + avulsos da Execução/Playground) em $TRG_ATTACHMENTS_DIR
      const preparedAttachments = await this.attachmentsService.prepareRuntimeForExecution({
        executionId,
        runDir,
        automationAttachments: automation.attachments,
        onLogLine: emitLine,
      });

      if (preparedAttachments.attachments.length > 0) {
        emitLine(
          `[trigger-ops] ${preparedAttachments.attachments.length} anexo(s) de entrada disponibilizado(s) em $TRG_ATTACHMENTS_DIR.`,
        );
      }

      // Variáveis de ambiente com parâmetros da automação
      const runtimeEnv: Record<string, string> = {
        ...prepared.env,
        ...preparedRepos.env,
        ...preparedAttachments.env,
        TRG_EXECUTION_ID: executionId,
        TRG_AUTOMATION_SLUG: automation.slug,
        TRG_RUN_DIR: runDir,
        TRG_SKIP_NOTIFY_FILE: skipNotifyFile,
        ...(automation.artifactsEnabled ? { TRG_ARTIFACTS_DIR: artifactsDir } : {}),
      };
      const extraVars: Record<string, unknown> = { ...exec.inputArgs };
      const webhookPayload = exec.inputArgs?.webhook;
      if (webhookPayload !== undefined) {
        const webhookPath = path.join(runDir, 'webhook-payload.json');
        await writeFile(webhookPath, JSON.stringify(webhookPayload, null, 2), { mode: 0o600 });
        runtimeEnv.TRG_WEBHOOK_PAYLOAD_FILE = webhookPath;
        extraVars['webhook.body'] =
          typeof webhookPayload === 'string'
            ? webhookPayload
            : JSON.stringify(webhookPayload, null, 2);
      }
      for (const [k, v] of Object.entries(exec.inputArgs || {})) {
        const envKey = `TRG_ARG_${k.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}`;
        runtimeEnv[envKey] = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
      }

      let scriptOutput = '';
      let exitCode = 0;

      // Etapa 1: Execução de script Bash (se SCRIPT_ONLY ou HYBRID)
      if (
        automation.executionMode === ExecutionMode.SCRIPT_ONLY ||
        automation.executionMode === ExecutionMode.HYBRID_SCRIPT_THEN_AI
      ) {
        if (!automation.scriptContent?.trim()) {
          throw new Error('O modo selecionado exige conteúdo de script (scriptContent).');
        }

        const scriptPath = path.join(runDir, 'run.sh');
        await writeFile(scriptPath, automation.scriptContent, { mode: 0o700 });
        emitLine('[trigger-ops] Executando script Bash...');

        const scriptResult = await this.runBashScript(
          scriptPath,
          runDir,
          runtimeEnv,
          automation.timeoutSec,
          emitLine,
          (child) => {
            activeChild = child;
          },
        );
        scriptOutput = scriptResult.output;
        exitCode = scriptResult.exitCode;
        extraVars.script_output = scriptOutput;

        if (canceled) {
          throw new Error('EXECUTION_CANCELED');
        }

        if (automation.executionMode === ExecutionMode.SCRIPT_ONLY) {
          exec.exitCode = exitCode;
          exec.aiResponse = scriptOutput.trim() || null;
          exec.status = exitCode === 0 ? ExecutionStatus.SUCCESS : ExecutionStatus.FAILED;
        } else if (exitCode === 0 && scriptOutput.includes('NO_ACTION')) {
          emitLine('[trigger-ops] Script retornou NO_ACTION — IA não acionada (0 tokens).');
          exec.exitCode = 0;
          exec.aiResponse = 'Nenhuma anomalia detectada pelo script de coleta (NO_ACTION).';
          exec.status = ExecutionStatus.SKIPPED;
        }
      }

      // Etapa 2: Execução de IA (se AI_PROMPT ou HYBRID que não deu NO_ACTION)
      const shouldRunAi =
        !canceled &&
        (automation.executionMode === ExecutionMode.AI_PROMPT ||
          (automation.executionMode === ExecutionMode.HYBRID_SCRIPT_THEN_AI &&
            exec.status !== ExecutionStatus.SKIPPED));

      if (shouldRunAi) {
        if (!automation.aiProvider) {
          throw new Error('Nenhum provedor de IA vinculado a esta automação.');
        }
        if (!automation.promptTemplate?.trim()) {
          throw new Error('O template de prompt (promptTemplate) está vazio.');
        }

        const envelopeTemplate = await this.settingsService.getRawPromptEnvelope();
        const artifactsCfg = automation.artifactsEnabled
          ? await this.settingsService.getArtifactsConfig()
          : null;
        const linkedChannels = (automation.channels ?? [])
          .map((b) => b.channel)
          .filter((c): c is NonNullable<typeof c> => Boolean(c));
        const { finalPrompt: renderedPrompt } = composeFinalPrompt({
          envelopeTemplate,
          userPrompt: automation.promptTemplate,
          automationName: automation.name,
          automationSlug: automation.slug,
          credentials: resolvedCreds,
          channels: linkedChannels,
          repositories: resolvedRepos,
          attachments: preparedAttachments.attachments,
          webhookPayload,
          artifactsEnabled: Boolean(automation.artifactsEnabled),
          artifactsPublicByDefault: Boolean(
            automation.artifactsEnabled && automation.artifactsPublicByDefault,
          ),
          artifactExtensions: artifactsCfg?.extensions,
          artifactMaxSizeMb: artifactsCfg?.maxFileSizeMb,
          extraVars,
          decryptSecretJson: (payload) => this.credentialsService.decryptSecretPayload(payload),
        });
        const model = automation.aiModel || automation.aiProvider.defaultModel;
        const driver = this.aiProvidersService.getDriver(automation.aiProvider.driver);
        const providerConfig = this.aiProvidersService.getDecryptedConfig(automation.aiProvider);
        if (providerConfig.apiKey) {
          secretsToRedact.push(providerConfig.apiKey);
        }

        emitLine(
          `[trigger-ops] Acionando provedor "${automation.aiProvider.slug}" (modelo: ${model || 'padrão'})...`,
        );

        const aiResult = await driver.execute({
          prompt: renderedPrompt,
          model,
          workingDir: runDir,
          env: runtimeEnv,
          timeoutSec: automation.timeoutSec,
          settings: { ...automation.aiProvider.settings, ...automation.aiOptions },
          config: providerConfig,
          attachments: preparedAttachments.attachments,
          abortSignal: abortController.signal,
          onLogLine: emitLine,
          onSpawn: (child) => {
            activeChild = child;
          },
        });

        exec.exitCode = aiResult.exitCode;
        exec.aiResponse = sanitizeLine(aiResult.responseText);
        exec.structuredOutput = aiResult.structuredOutput ?? null;
        exec.tokenUsage = aiResult.tokenUsage ?? null;

        if (canceled || aiResult.status === 'CANCELED') {
          exec.status = ExecutionStatus.CANCELED;
        } else if (aiResult.status === 'SUCCESS') {
          exec.status = ExecutionStatus.SUCCESS;
        } else {
          exec.status = ExecutionStatus.FAILED;
        }
      }
    } catch (err) {
      if (canceled || (err instanceof Error && err.message === 'EXECUTION_CANCELED')) {
        exec.status = ExecutionStatus.CANCELED;
        emitLine('[!] Execução cancelada.');
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        emitLine(`[erro] ${msg}`);
        exec.status = ExecutionStatus.FAILED;
        exec.aiResponse = exec.aiResponse || `Erro na execução: ${msg}`;
        exec.exitCode = exec.exitCode ?? -1;
      }
    } finally {
      const finishedAt = new Date();
      exec.finishedAt = finishedAt;
      exec.durationMs = finishedAt.getTime() - startedAt.getTime();
      if (
        automation.autoResolveOnSuccess &&
        !exec.isResolved &&
        (exec.status === ExecutionStatus.SUCCESS || exec.status === ExecutionStatus.SKIPPED)
      ) {
        exec.isResolved = true;
        exec.resolvedAt = finishedAt;
        exec.resolvedBy = 'automático';
      }
      exec.rawLogs = logLines.join('\n');
      await this.executionsRepo.save(exec);

      // Coleta artefatos gerados em $TRG_ARTIFACTS_DIR antes de notificar os canais
      let collectedArtifacts: ExecutionArtifact[] = [];
      if (automation.artifactsEnabled && exec.status !== ExecutionStatus.CANCELED) {
        try {
          const artifactsCfg = await this.settingsService.getArtifactsConfig();
          collectedArtifacts = await this.artifactsService.collectFromDirectory({
            dir: artifactsDir,
            execution: exec,
            automation,
            sanitize: sanitizeLine,
            allowedExtensions: artifactsCfg.extensions,
            maxFileSizeMb: artifactsCfg.maxFileSizeMb,
            onLogLine: emitLine,
          });
        } catch (artErr) {
          this.logger.error(
            `Erro ao coletar artefatos da execução ${executionId}: ${
              artErr instanceof Error ? artErr.message : String(artErr)
            }`,
          );
        }
      }

      // Verifica se a execução solicitou supressão explícita de notificações nos canais
      let skipAllNotifications = false;
      let skipNotifyReason: string | undefined;
      if (exec.status !== ExecutionStatus.CANCELED) {
        try {
          const st = await stat(skipNotifyFile);
          if (st.isFile()) {
            skipAllNotifications = true;
            const rawReason = await readFile(skipNotifyFile, 'utf8').catch(() => '');
            const cleanedReason = sanitizeLine(rawReason).replace(/\s+/g, ' ').trim();
            if (cleanedReason) {
              skipNotifyReason = cleanedReason.slice(0, 280);
            }
            emitLine(
              `[trigger-ops] Envio aos canais suprimido pela execução ($TRG_SKIP_NOTIFY_FILE)${
                skipNotifyReason ? `: ${skipNotifyReason}` : '.'
              }`,
            );
          }
        } catch {
          // Arquivo não criado — segue fluxo normal de entrega nos canais
        }
      }

      // Dispara notificações nos canais vinculados (Teams, Webhooks, etc.)
      try {
        await this.channelsService.deliverForExecution(
          exec,
          automation,
          emitLine,
          collectedArtifacts,
          skipAllNotifications
            ? { skipAll: true, skipReason: skipNotifyReason }
            : undefined,
        );
        exec.rawLogs = logLines.join('\n');
        await this.executionsRepo.save(exec);
      } catch (deliverErr) {
        this.logger.error(
          `Erro inesperado ao notificar canais da execução ${executionId}: ${
            deliverErr instanceof Error ? deliverErr.message : String(deliverErr)
          }`,
        );
      }

      // Política de economia de espaço (Opção A): limpa arquivos físicos de anexos avulsos caso configurada em modo efêmero
      try {
        const prevLogLen = logLines.length;
        await this.attachmentsService.purgeEphemeralForExecution(executionId, emitLine);
        if (logLines.length !== prevLogLen) {
          exec.rawLogs = logLines.join('\n');
          await this.executionsRepo.save(exec);
        }
      } catch (purgeErr) {
        this.logger.warn(
          `Falha ao aplicar política efêmera de anexos na execução ${executionId}: ${
            purgeErr instanceof Error ? purgeErr.message : String(purgeErr)
          }`,
        );
      }

      await this.redisPub
        .publish(
          EXEC_LOG_CHANNEL(executionId),
          JSON.stringify({ event: 'done', status: exec.status, exitCode: exec.exitCode }),
        )
        .catch(() => undefined);

      cancelSub.unsubscribe().catch(() => undefined);
      cancelSub.quit().catch(() => undefined);
      if (cleanupCredentialsRuntime) {
        await cleanupCredentialsRuntime().catch(() => undefined);
      }
      await rm(runDir, { recursive: true, force: true }).catch(() => undefined);
      if (repoPathsToPrune.length > 0) {
        await this.repositoriesService.pruneWorktreesForPaths(repoPathsToPrune).catch(() => undefined);
      }
      this.logger.log(
        `Execução ${executionId} (${automation.slug}) finalizada: ${exec.status} (${exec.durationMs}ms)`,
      );
    }
  }

  private async resolveExecutionTarget(exec: Execution): Promise<ResolvedExecutionTarget | null> {
    if (exec.automationId) {
      const automation = await this.automationsRepo.findOne({
        where: { id: exec.automationId },
        relations: [
          'aiProvider',
          'credentials',
          'credentials.credential',
          'channels',
          'channels.channel',
          'repositories',
          'repositories.repository',
          'attachments',
          'attachments.attachment',
        ],
      });
      if (!automation) return null;

      return {
        id: automation.id,
        name: automation.name,
        slug: automation.slug,
        isPlayground: false,
        executionMode: automation.executionMode,
        scriptContent: automation.scriptContent,
        promptTemplate: automation.promptTemplate,
        argsSchema: automation.argsSchema ?? [],
        timeoutSec: automation.timeoutSec,
        aiProvider: automation.aiProvider ?? null,
        aiModel: automation.aiModel ?? null,
        aiOptions: automation.aiOptions ?? {},
        credentials: (automation.credentials ?? []).map((b) => ({
          credential: b.credential ?? null,
          tagFilter: b.tagFilter ?? null,
        })),
        channels: (automation.channels ?? [])
          .filter((b) => Boolean(b.channel))
          .map((b) => ({
            channel: b.channel,
            condition: b.condition,
          })),
        repositoryAccessMode: automation.repositoryAccessMode ?? RepositoryAccessMode.NONE,
        defaultRepositoryPermission:
          automation.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY,
        repositories: (automation.repositories ?? [])
          .filter((b) => Boolean(b.repository))
          .map((b) => ({
            repository: b.repository,
            permission: b.permission ?? RepositoryPermission.READ_ONLY,
          })),
        attachments: (automation.attachments ?? [])
          .map((b) => b.attachment)
          .filter((att): att is Attachment => Boolean(att)),
        artifactsEnabled: Boolean(automation.artifactsEnabled),
        artifactsPublicByDefault: Boolean(
          automation.artifactsEnabled && automation.artifactsPublicByDefault,
        ),
        autoResolveOnSuccess: Boolean(automation.autoResolveOnSuccess),
      };
    }

    const cfg = exec.playgroundConfig;
    if (!cfg) return null;

    const aiProvider = cfg.aiProviderId
      ? await this.aiProvidersRepo.findOne({ where: { id: cfg.aiProviderId } })
      : null;

    const directCreds =
      cfg.credentialIds && cfg.credentialIds.length > 0
        ? await this.credsRepo.find({ where: { id: In(cfg.credentialIds) } })
        : [];

    const credentialBindings: Array<{ credential: Credential | null; tagFilter: string | null }> = [
      ...directCreds.map((credential) => ({ credential, tagFilter: null })),
      ...(cfg.tagFilters ?? [])
        .map((t) => t.trim())
        .filter(Boolean)
        .map((tagFilter) => ({ credential: null, tagFilter })),
    ];

    const linkedChannels =
      cfg.channelIds && cfg.channelIds.length > 0
        ? await this.channelsRepo.find({ where: { id: In(cfg.channelIds) } })
        : [];

    const repoIds = (cfg.repositoryBindings ?? []).map((b) => b.repositoryId).filter(Boolean);
    const loadedRepos =
      repoIds.length > 0 ? await this.codeReposRepo.find({ where: { id: In(repoIds) } }) : [];
    const repoMap = new Map(loadedRepos.map((r) => [r.id, r]));

    const resolvedRepoBindings = (cfg.repositoryBindings ?? [])
      .map((b) => {
        const repository = repoMap.get(b.repositoryId);
        if (!repository) return null;
        return {
          repository,
          permission: b.permission ?? RepositoryPermission.READ_ONLY,
        };
      })
      .filter((x): x is { repository: CodeRepository; permission: RepositoryPermission } =>
        Boolean(x),
      );

    return {
      id: null,
      name: cfg.title?.trim() || 'Playground',
      slug: 'playground',
      isPlayground: true,
      executionMode: cfg.executionMode ?? ExecutionMode.AI_PROMPT,
      scriptContent: cfg.scriptContent ?? null,
      promptTemplate: cfg.promptTemplate ?? null,
      argsSchema: [],
      timeoutSec: cfg.timeoutSec ?? 300,
      aiProvider,
      aiModel: cfg.aiModel ?? null,
      aiOptions: cfg.aiOptions ?? {},
      credentials: credentialBindings,
      channels: linkedChannels.map((channel) => ({
        channel,
        condition: ChannelDispatchCondition.ALWAYS,
      })),
      repositoryAccessMode: cfg.repositoryAccessMode ?? RepositoryAccessMode.NONE,
      defaultRepositoryPermission:
        cfg.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY,
      repositories: resolvedRepoBindings,
      attachments: [],
      artifactsEnabled: Boolean(cfg.artifactsEnabled),
      artifactsPublicByDefault: Boolean(cfg.artifactsEnabled && cfg.artifactsPublicByDefault),
      autoResolveOnSuccess: false,
    };
  }

  private async resolveCredentials(
    automation: ResolvedExecutionTarget,
    inputArgs: Record<string, unknown>,
  ): Promise<Credential[]> {
    const map = new Map<string, Credential>();

    for (const binding of automation.credentials ?? []) {
      if (binding.credential) {
        map.set(binding.credential.id, binding.credential);
      } else if (binding.tagFilter) {
        const tagged = await this.credsRepo
          .createQueryBuilder('c')
          .where(':tag = ANY(c.tags)', { tag: binding.tagFilter })
          .getMany();
        for (const c of tagged) map.set(c.id, c);
      }
    }

    // Credenciais selecionadas dinamicamente nos parâmetros de execução
    const dynamicIds: string[] = [];
    for (const def of automation.argsSchema ?? []) {
      const type = String(def.type || '');
      const name = String(def.name || '');
      if (type === 'select_credential' || type === 'multi_select_credential') {
        const val = inputArgs?.[name];
        if (typeof val === 'string' && val && val !== 'all') {
          dynamicIds.push(val);
        } else if (Array.isArray(val)) {
          for (const item of val) {
            if (typeof item === 'string' && item) dynamicIds.push(item);
          }
        }
      }
    }

    if (dynamicIds.length > 0) {
      const extra = await this.credsRepo.find({ where: { id: In(dynamicIds) } });
      for (const c of extra) map.set(c.id, c);
    }

    return Array.from(map.values());
  }

  private async resolveRepositories(
    automation: ResolvedExecutionTarget,
  ): Promise<ResolvedExecutionRepository[]> {
    const mode = automation.repositoryAccessMode ?? RepositoryAccessMode.NONE;
    if (mode === RepositoryAccessMode.NONE) {
      return [];
    }

    if (mode === RepositoryAccessMode.ALL) {
      const allReady = await this.codeReposRepo.find({
        where: { status: In([CodeRepositoryStatus.READY, CodeRepositoryStatus.SYNCING]) },
        order: { fullName: 'ASC' },
      });
      const defaultPerm = automation.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY;
      return allReady.map((repository) => ({
        repository,
        permission: defaultPerm,
      }));
    }

    const result: ResolvedExecutionRepository[] = [];
    for (const binding of automation.repositories ?? []) {
      if (
        binding.repository &&
        (binding.repository.status === CodeRepositoryStatus.READY ||
          binding.repository.status === CodeRepositoryStatus.SYNCING)
      ) {
        result.push({
          repository: binding.repository,
          permission: binding.permission ?? RepositoryPermission.READ_ONLY,
        });
      }
    }
    return result;
  }

  private runBashScript(
    scriptPath: string,
    cwd: string,
    env: Record<string, string>,
    timeoutSec: number,
    onLine: (line: string) => void,
    onSpawn: (child: ChildProcess) => void,
  ): Promise<{ output: string; exitCode: number }> {
    return new Promise((resolve) => {
      const child = spawn('bash', [scriptPath], {
        cwd,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      onSpawn(child);

      const collected: string[] = [];
      const timer = setTimeout(() => {
        onLine(`[timeout] Script excedeu o limite de ${timeoutSec}s.`);
        child.kill('SIGTERM');
      }, timeoutSec * 1000);

      const handleData = (chunk: Buffer, prefix = '') => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (line.length > 0) {
            collected.push(line);
            onLine(`${prefix}${line}`);
          }
        }
      };

      child.stdout.on('data', (c: Buffer) => handleData(c));
      child.stderr.on('data', (c: Buffer) => handleData(c, '[stderr] '));

      child.on('error', (err) => {
        clearTimeout(timer);
        onLine(`[erro] Falha ao iniciar bash: ${err.message}`);
        resolve({ output: err.message, exitCode: -1 });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ output: collected.join('\n'), exitCode: code ?? -1 });
      });
    });
  }
}
