import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Injectable, MessageEvent, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { Observable } from 'rxjs';
import { In, Repository } from 'typeorm';
import { ArtifactsService } from '../artifacts/artifacts.service';
import { AttachmentsService } from '../attachments/attachments.service';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import {
  AiProvider,
  Automation,
  Execution,
  ExecutionArtifact,
  ExecutionAttachment,
  ExecutionAttachmentOrigin,
  ExecutionMode,
  ExecutionStatus,
  PlaygroundExecutionConfig,
  RepositoryAccessMode,
  RepositoryPermission,
  TriggerType,
} from '../database/entities';
import { PlaygroundExecuteDto } from './dto/playground-execute.dto';

export const EXEC_LOG_CHANNEL = (id: string) => `trg:exec:log:${id}`;
export const EXEC_CANCEL_CHANNEL = (id: string) => `trg:exec:cancel:${id}`;

@Injectable()
export class ExecutionsService {
  private readonly redisPub: Redis;

  constructor(
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    @InjectRepository(ExecutionArtifact)
    private readonly artifactsRepo: Repository<ExecutionArtifact>,
    @InjectRepository(ExecutionAttachment)
    private readonly executionAttachmentsRepo: Repository<ExecutionAttachment>,
    @InjectRepository(AiProvider)
    private readonly aiProvidersRepo: Repository<AiProvider>,
    @InjectRepository(Automation)
    private readonly automationsRepo: Repository<Automation>,
    @InjectQueue('automation-executions')
    private readonly execQueue: Queue,
    private readonly artifactsService: ArtifactsService,
    private readonly attachmentsService: AttachmentsService,
    private readonly configService: ConfigService,
  ) {
    this.redisPub = this.createRedisClient();
  }

  private resolveDisplayName(exec: Execution): string {
    if (exec.automation?.name) {
      return exec.automation.name;
    }
    if (exec.triggerType === TriggerType.PLAYGROUND) {
      return exec.playgroundConfig?.title?.trim() || 'Playground';
    }
    return 'Automação removida';
  }

  private resolveDisplaySlug(exec: Execution): string {
    if (exec.automation?.slug) {
      return exec.automation.slug;
    }
    if (exec.triggerType === TriggerType.PLAYGROUND) {
      return 'playground';
    }
    return '';
  }

  async executePlayground(dto: PlaygroundExecuteDto, triggeredBy?: string) {
    const mode = dto.executionMode ?? ExecutionMode.AI_PROMPT;

    if (mode === ExecutionMode.SCRIPT_ONLY || mode === ExecutionMode.HYBRID_SCRIPT_THEN_AI) {
      if (!dto.scriptContent?.trim()) {
        throw new BadRequestException('Informe o conteúdo do script Bash para o modo selecionado.');
      }
    }

    let provider: AiProvider | null = null;
    if (mode === ExecutionMode.AI_PROMPT || mode === ExecutionMode.HYBRID_SCRIPT_THEN_AI) {
      if (!dto.aiProviderId) {
        throw new BadRequestException('Selecione um provedor de IA para executar o prompt.');
      }
      if (!dto.promptTemplate?.trim()) {
        throw new BadRequestException('Informe o prompt antes de executar no Playground.');
      }
      provider = await this.aiProvidersRepo.findOne({ where: { id: dto.aiProviderId } });
      if (!provider) {
        throw new BadRequestException('Provedor de IA selecionado não foi encontrado.');
      }
      if (!provider.isEnabled) {
        throw new BadRequestException(`O provedor "${provider.name}" está desabilitado.`);
      }
    }

    const validatedAttachments =
      dto.attachmentIds && dto.attachmentIds.length > 0
        ? await this.attachmentsService.findByIdsOrFail(dto.attachmentIds)
        : [];
    const attachmentIds = validatedAttachments.map((a) => a.id);

    const artifactsEnabled = Boolean(dto.artifactsEnabled);
    const playgroundConfig: PlaygroundExecutionConfig = {
      title: dto.title?.trim() || undefined,
      executionMode: mode,
      scriptContent: dto.scriptContent ?? null,
      promptTemplate: dto.promptTemplate ?? null,
      timeoutSec: dto.timeoutSec ?? 300,
      aiProviderId: provider ? provider.id : null,
      aiModel: dto.aiModel?.trim() || null,
      aiOptions: dto.aiOptions ?? {},
      credentialIds: dto.credentialIds ?? [],
      tagFilters: dto.tagFilters ?? [],
      channelIds: dto.channelIds ?? [],
      repositoryAccessMode: dto.repositoryAccessMode ?? RepositoryAccessMode.NONE,
      defaultRepositoryPermission:
        dto.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY,
      repositoryBindings: dto.repositoryBindings ?? [],
      artifactsEnabled,
      artifactsPublicByDefault: Boolean(artifactsEnabled && dto.artifactsPublicByDefault),
      attachmentIds,
    };

    const exec = this.executionsRepo.create({
      automationId: null,
      triggerType: TriggerType.PLAYGROUND,
      triggeredBy: triggeredBy || 'playground',
      status: ExecutionStatus.QUEUED,
      inputArgs: dto.inputArgs ?? {},
      playgroundConfig,
      aiProviderUsed: provider?.slug ?? null,
      aiModelUsed: playgroundConfig.aiModel || provider?.defaultModel || null,
      rawLogs: '',
    });

    const saved = await this.executionsRepo.save(exec);
    if (attachmentIds.length > 0) {
      await this.attachmentsService.bindExecutionAttachments(
        saved.id,
        attachmentIds.map((attachmentId) => ({
          attachmentId,
          origin: ExecutionAttachmentOrigin.ADHOC,
        })),
      );
    }
    await this.execQueue.add(
      'run-execution',
      { executionId: saved.id },
      {
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    );

    return {
      executionId: saved.id,
      status: saved.status,
    };
  }

  async rerun(
    id: string,
    options?: { triggeredBy?: string; authType?: 'jwt' | 'api_key' },
  ) {
    const source = await this.executionsRepo.findOne({ where: { id } });
    if (!source) {
      throw new NotFoundException('Execução não encontrada.');
    }

    const sourceAttachmentBindings = await this.executionAttachmentsRepo.find({
      where: { executionId: source.id },
      relations: ['attachment'],
      order: { createdAt: 'ASC' },
    });

    const clonedInputArgs: Record<string, unknown> =
      source.inputArgs && typeof source.inputArgs === 'object'
        ? (JSON.parse(JSON.stringify(source.inputArgs)) as Record<string, unknown>)
        : {};

    if (
      source.triggerType === TriggerType.PLAYGROUND ||
      (!source.automationId && source.playgroundConfig)
    ) {
      const cfg = source.playgroundConfig;
      if (!cfg) {
        throw new BadRequestException(
          'Configuração de Playground não encontrada para re-executar este registro.',
        );
      }

      const mode = cfg.executionMode ?? ExecutionMode.AI_PROMPT;
      if (
        mode === ExecutionMode.SCRIPT_ONLY ||
        mode === ExecutionMode.HYBRID_SCRIPT_THEN_AI
      ) {
        if (!cfg.scriptContent?.trim()) {
          throw new BadRequestException(
            'O script Bash desta execução do Playground está vazio.',
          );
        }
      }

      let provider: AiProvider | null = null;
      if (
        mode === ExecutionMode.AI_PROMPT ||
        mode === ExecutionMode.HYBRID_SCRIPT_THEN_AI
      ) {
        if (!cfg.aiProviderId) {
          throw new BadRequestException(
            'Provedor de IA não definido na configuração original do Playground.',
          );
        }
        if (!cfg.promptTemplate?.trim()) {
          throw new BadRequestException(
            'O prompt desta execução do Playground está vazio.',
          );
        }
        provider = await this.aiProvidersRepo.findOne({
          where: { id: cfg.aiProviderId },
        });
        if (!provider) {
          throw new BadRequestException(
            'O provedor de IA utilizado na execução original não foi encontrado.',
          );
        }
        if (!provider.isEnabled) {
          throw new BadRequestException(
            `O provedor "${provider.name}" está desabilitado.`,
          );
        }
      }

      const playgroundAttachmentIds = Array.from(
        new Set(
          sourceAttachmentBindings
            .filter((b) => Boolean(b.attachment))
            .map((b) => b.attachmentId),
        ),
      );

      const clonedPlaygroundConfig: PlaygroundExecutionConfig = {
        ...(JSON.parse(JSON.stringify(cfg)) as PlaygroundExecutionConfig),
        attachmentIds: playgroundAttachmentIds,
      };

      const exec = this.executionsRepo.create({
        automationId: null,
        triggerType: TriggerType.PLAYGROUND,
        triggeredBy: options?.triggeredBy || 'playground',
        status: ExecutionStatus.QUEUED,
        inputArgs: clonedInputArgs,
        playgroundConfig: clonedPlaygroundConfig,
        aiProviderUsed: provider?.slug ?? null,
        aiModelUsed: clonedPlaygroundConfig.aiModel || provider?.defaultModel || null,
        rawLogs: '',
      });

      const saved = await this.executionsRepo.save(exec);
      if (playgroundAttachmentIds.length > 0) {
        await this.attachmentsService.bindExecutionAttachments(
          saved.id,
          playgroundAttachmentIds.map((attachmentId) => ({
            attachmentId,
            origin: ExecutionAttachmentOrigin.ADHOC,
          })),
        );
      }

      await this.execQueue.add(
        'run-execution',
        { executionId: saved.id },
        {
          jobId: saved.id,
          removeOnComplete: 500,
          removeOnFail: 500,
        },
      );

      return {
        executionId: saved.id,
        status: saved.status,
        automationId: null,
        automationSlug: 'playground',
      };
    }

    if (!source.automationId) {
      throw new BadRequestException(
        'Esta execução não possui automação associada para re-execução.',
      );
    }

    const automation = await this.automationsRepo.findOne({
      where: { id: source.automationId },
      relations: ['aiProvider', 'attachments', 'attachments.attachment'],
    });
    if (!automation) {
      throw new BadRequestException(
        'A automação vinculada a esta execução foi removida e não pode ser re-executada.',
      );
    }
    if (!automation.isEnabled) {
      throw new BadRequestException(
        'Esta automação está pausada e não pode ser executada.',
      );
    }

    const triggerType =
      options?.authType === 'api_key' ? TriggerType.API : TriggerType.MANUAL;

    const exec = this.executionsRepo.create({
      automationId: automation.id,
      triggerType,
      triggeredBy: options?.triggeredBy || 'operador',
      status: ExecutionStatus.QUEUED,
      inputArgs: clonedInputArgs,
      aiProviderUsed:
        automation.executionMode === ExecutionMode.SCRIPT_ONLY
          ? null
          : (automation.aiProvider?.slug ?? null),
      aiModelUsed:
        automation.executionMode === ExecutionMode.SCRIPT_ONLY
          ? null
          : (automation.aiModel ?? automation.aiProvider?.defaultModel ?? null),
      rawLogs: '',
    });

    const saved = await this.executionsRepo.save(exec);

    const fixedAttachments = (automation.attachments ?? [])
      .filter((a) => Boolean(a.attachment) && Boolean(a.attachment.storagePath))
      .map((a) => ({
        attachmentId: a.attachmentId,
        origin: ExecutionAttachmentOrigin.AUTOMATION,
      }));
    const sourceAdhocAttachmentIds = Array.from(
      new Set(
        sourceAttachmentBindings
          .filter(
            (b) =>
              Boolean(b.attachment) &&
              b.origin === ExecutionAttachmentOrigin.ADHOC,
          )
          .map((b) => b.attachmentId),
      ),
    );
    const adhocBindings = sourceAdhocAttachmentIds.map((attachmentId) => ({
      attachmentId,
      origin: ExecutionAttachmentOrigin.ADHOC,
    }));

    if (fixedAttachments.length > 0 || adhocBindings.length > 0) {
      await this.attachmentsService.bindExecutionAttachments(saved.id, [
        ...fixedAttachments,
        ...adhocBindings,
      ]);
    }

    await this.execQueue.add(
      'run-automation',
      { executionId: saved.id },
      {
        jobId: saved.id,
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    );

    return {
      executionId: saved.id,
      status: saved.status,
      automationId: automation.id,
      automationSlug: automation.slug,
    };
  }

  private createRedisClient(): Redis {
    return new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'redis'),
      port: parseInt(this.configService.get<string>('REDIS_PORT', '6379'), 10),
      password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
    });
  }

  async list(filters?: {
    automationId?: string;
    status?: ExecutionStatus | ExecutionStatus[];
    triggerType?: TriggerType;
    hasArtifacts?: boolean;
    isResolved?: boolean;
    search?: string;
    page?: number | string;
    perPage?: number | string;
    limit?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
      limit: filters?.limit,
    });

    const qb = this.executionsRepo
      .createQueryBuilder('exec')
      .leftJoinAndSelect('exec.automation', 'automation')
      .orderBy('exec.createdAt', 'DESC');

    if (filters?.automationId === '__PLAYGROUND__') {
      qb.andWhere('exec.triggerType = :playgroundTrigger', {
        playgroundTrigger: TriggerType.PLAYGROUND,
      });
    } else if (filters?.automationId) {
      qb.andWhere('exec.automationId = :automationId', { automationId: filters.automationId });
    }
    if (filters?.status) {
      const statuses = Array.isArray(filters.status) ? filters.status : [filters.status];
      if (statuses.length === 1) {
        qb.andWhere('exec.status = :status', { status: statuses[0] });
      } else if (statuses.length > 1) {
        qb.andWhere('exec.status IN (:...statuses)', { statuses });
      }
    }
    if (filters?.triggerType) {
      qb.andWhere('exec.triggerType = :triggerType', { triggerType: filters.triggerType });
    }
    if (filters?.hasArtifacts === true) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM execution_artifacts ea WHERE ea.execution_id = exec.id AND ea.deleted_at IS NULL)',
      );
    } else if (filters?.hasArtifacts === false) {
      qb.andWhere(
        'NOT EXISTS (SELECT 1 FROM execution_artifacts ea WHERE ea.execution_id = exec.id AND ea.deleted_at IS NULL)',
      );
    }
    if (typeof filters?.isResolved === 'boolean') {
      qb.andWhere('exec.isResolved = :isResolved', { isResolved: filters.isResolved });
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(COALESCE(automation.name, '')) LIKE :q OR LOWER(COALESCE(automation.slug, '')) LIKE :q OR LOWER(COALESCE(exec.playground_config->>'title', '')) LIKE :q OR (exec.trigger_type = 'PLAYGROUND' AND 'playground' LIKE :q) OR LOWER(CAST(exec.id AS text)) LIKE :q)`,
        { q },
      );
    }

    let effectivePage = page;
    let [rows, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (rows.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      rows = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }
    const countMap = new Map<string, number>();
    const attachmentCountMap = new Map<string, number>();

    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      const counts = await this.artifactsRepo
        .createQueryBuilder('ea')
        .select('ea.executionId', 'executionId')
        .addSelect('COUNT(ea.id)', 'count')
        .where('ea.executionId IN (:...ids)', { ids })
        .groupBy('ea.executionId')
        .getRawMany<{ executionId: string; count: string }>();

      for (const row of counts) {
        countMap.set(row.executionId, parseInt(row.count, 10) || 0);
      }

      const attCounts = await this.executionAttachmentsRepo
        .createQueryBuilder('exa')
        .select('exa.executionId', 'executionId')
        .addSelect('COUNT(exa.id)', 'count')
        .where('exa.executionId IN (:...ids)', { ids })
        .groupBy('exa.executionId')
        .getRawMany<{ executionId: string; count: string }>();

      for (const row of attCounts) {
        attachmentCountMap.set(row.executionId, parseInt(row.count, 10) || 0);
      }
    }

    const items = rows.map((e) => ({
      id: e.id,
      automationId: e.automationId,
      automationName: this.resolveDisplayName(e),
      automationSlug: this.resolveDisplaySlug(e),
      triggerType: e.triggerType,
      triggeredBy: e.triggeredBy,
      status: e.status,
      aiProviderUsed: e.aiProviderUsed,
      aiModelUsed: e.aiModelUsed,
      exitCode: e.exitCode,
      durationMs: e.durationMs,
      artifactsCount: countMap.get(e.id) ?? 0,
      attachmentsCount: attachmentCountMap.get(e.id) ?? 0,
      isResolved: Boolean(e.isResolved),
      resolvedAt: e.resolvedAt ?? null,
      resolvedBy: e.resolvedBy ?? null,
      startedAt: e.startedAt,
      finishedAt: e.finishedAt,
      createdAt: e.createdAt,
    }));

    return buildPaginatedResult(items, total, effectivePage, perPage);
  }

  async findOne(id: string) {
    const exec = await this.executionsRepo.findOne({
      where: { id },
      relations: ['automation', 'deliveries', 'deliveries.channel'],
    });
    if (!exec) {
      throw new NotFoundException('Execução não encontrada.');
    }
    const appUrl = this.configService.get<string>('APP_URL', 'http://localhost:8080').replace(/\/$/, '');
    const [artifacts, attachments] = await Promise.all([
      this.artifactsService.listByExecution(exec.id),
      this.attachmentsService.listByExecution(exec.id),
    ]);
    return {
      id: exec.id,
      automationId: exec.automationId,
      automationName: this.resolveDisplayName(exec),
      automationSlug: this.resolveDisplaySlug(exec),
      triggerType: exec.triggerType,
      triggeredBy: exec.triggeredBy,
      status: exec.status,
      inputArgs: exec.inputArgs,
      playgroundConfig: exec.playgroundConfig ?? null,
      aiProviderUsed: exec.aiProviderUsed,
      aiModelUsed: exec.aiModelUsed,
      rawLogs: exec.rawLogs,
      aiResponse: exec.aiResponse,
      structuredOutput: exec.structuredOutput,
      tokenUsage: exec.tokenUsage,
      exitCode: exec.exitCode,
      startedAt: exec.startedAt,
      finishedAt: exec.finishedAt,
      durationMs: exec.durationMs,
      createdAt: exec.createdAt,
      isResolved: Boolean(exec.isResolved),
      resolvedAt: exec.resolvedAt ?? null,
      resolvedBy: exec.resolvedBy ?? null,
      publicArtifactsToken: exec.publicArtifactsToken,
      publicArtifactsUrl: exec.publicArtifactsToken
        ? `${appUrl}/p/executions/${exec.publicArtifactsToken}/artifacts`
        : null,
      artifacts,
      attachments,
      deliveries: (exec.deliveries ?? []).map((d) => ({
        id: d.id,
        channelId: d.channelId,
        channelName: d.channel?.name ?? 'Canal',
        status: d.status,
        httpStatus: d.httpStatus,
        errorMessage: d.errorMessage,
        sentAt: d.sentAt,
      })),
    };
  }

  async cancel(id: string) {
    const exec = await this.executionsRepo.findOne({ where: { id } });
    if (!exec) {
      throw new NotFoundException('Execução não encontrada.');
    }

    if (exec.status === ExecutionStatus.QUEUED) {
      exec.status = ExecutionStatus.CANCELED;
      exec.finishedAt = new Date();
      exec.rawLogs = `${exec.rawLogs}\n[!] Execução cancelada enquanto aguardava na fila.`.trim();
      await this.executionsRepo.save(exec);
      await this.redisPub.publish(
        EXEC_LOG_CHANNEL(id),
        JSON.stringify({ event: 'done', status: ExecutionStatus.CANCELED }),
      );
      return { id, status: exec.status };
    }

    if (exec.status === ExecutionStatus.RUNNING) {
      await this.redisPub.publish(EXEC_CANCEL_CHANNEL(id), 'cancel');
      return { id, status: 'CANCEL_REQUESTED' };
    }

    return { id, status: exec.status };
  }

  createLogStream(id: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      const sub = this.createRedisClient();
      let closed = false;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        sub.unsubscribe().catch(() => undefined);
        sub.quit().catch(() => undefined);
      };

      const start = async () => {
        const exec = await this.executionsRepo.findOne({ where: { id } });
        if (!exec) {
          subscriber.next({ data: { event: 'error', message: 'Execução não encontrada.' } });
          subscriber.complete();
          cleanup();
          return;
        }

        if (exec.rawLogs) {
          for (const line of exec.rawLogs.split('\n')) {
            subscriber.next({ data: { event: 'line', line } });
          }
        }

        const terminalStatuses: ExecutionStatus[] = [
          ExecutionStatus.SUCCESS,
          ExecutionStatus.ALERT,
          ExecutionStatus.FAILED,
          ExecutionStatus.CANCELED,
          ExecutionStatus.SKIPPED,
        ];

        if (terminalStatuses.includes(exec.status)) {
          subscriber.next({
            data: { event: 'done', status: exec.status, exitCode: exec.exitCode },
          });
          subscriber.complete();
          cleanup();
          return;
        }

        await sub.subscribe(EXEC_LOG_CHANNEL(id));
        sub.on('message', (_channel, message) => {
          try {
            const payload = JSON.parse(message) as Record<string, unknown>;
            subscriber.next({ data: payload });
            if (payload.event === 'done') {
              subscriber.complete();
              cleanup();
            }
          } catch {
            subscriber.next({ data: { event: 'line', line: message } });
          }
        });
      };

      start().catch((err) => {
        subscriber.error(err);
        cleanup();
      });

      return cleanup;
    });
  }

  async updateResolution(id: string, isResolved: boolean, actor?: string) {
    const exec = await this.executionsRepo.findOne({ where: { id } });
    if (!exec) {
      throw new NotFoundException('Execução não encontrada.');
    }
    exec.isResolved = isResolved;
    exec.resolvedAt = isResolved ? new Date() : null;
    exec.resolvedBy = isResolved ? (actor || 'operador') : null;
    const saved = await this.executionsRepo.save(exec);
    return {
      id: saved.id,
      isResolved: saved.isResolved,
      resolvedAt: saved.resolvedAt,
      resolvedBy: saved.resolvedBy,
    };
  }

  async bulkUpdateResolution(ids: string[], isResolved: boolean, actor?: string) {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) {
      return { updatedCount: 0, ids: [], isResolved, resolvedAt: null, resolvedBy: null };
    }
    const resolvedAt = isResolved ? new Date() : null;
    const resolvedBy = isResolved ? (actor || 'operador') : null;

    const result = await this.executionsRepo
      .createQueryBuilder()
      .update(Execution)
      .set({
        isResolved,
        resolvedAt,
        resolvedBy,
      })
      .where({ id: In(uniqueIds) })
      .andWhere('deleted_at IS NULL')
      .execute();

    return {
      updatedCount: result.affected ?? uniqueIds.length,
      ids: uniqueIds,
      isResolved,
      resolvedAt,
      resolvedBy,
    };
  }

  async remove(id: string) {
    const exec = await this.executionsRepo.findOne({ where: { id } });
    if (!exec) {
      throw new NotFoundException('Execução não encontrada.');
    }
    await this.executionsRepo.softDelete(exec.id);
    return { deleted: true, id };
  }

  async bulkRemove(ids: string[]) {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length === 0) {
      return { deletedCount: 0, ids: [] };
    }
    const result = await this.executionsRepo.softDelete({ id: In(uniqueIds) });
    return {
      deletedCount: result.affected ?? uniqueIds.length,
      ids: uniqueIds,
    };
  }
}
