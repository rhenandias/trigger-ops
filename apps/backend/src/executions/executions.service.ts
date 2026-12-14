import { Injectable, MessageEvent, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { Observable } from 'rxjs';
import { Repository } from 'typeorm';
import { Execution, ExecutionArtifact, ExecutionStatus, TriggerType } from '../database/entities';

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
    private readonly configService: ConfigService,
  ) {
    this.redisPub = this.createRedisClient();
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
    search?: string;
    limit?: number;
  }) {
    const qb = this.executionsRepo
      .createQueryBuilder('exec')
      .leftJoinAndSelect('exec.automation', 'automation')
      .orderBy('exec.createdAt', 'DESC')
      .take(Math.min(filters?.limit || 100, 300));

    if (filters?.automationId) {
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
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(automation.name) LIKE :q OR LOWER(automation.slug) LIKE :q OR LOWER(CAST(exec.id AS text)) LIKE :q)',
        { q },
      );
    }

    const rows = await qb.getMany();
    const countMap = new Map<string, number>();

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
    }

    return rows.map((e) => ({
      id: e.id,
      automationId: e.automationId,
      automationName: e.automation?.name ?? 'Automação removida',
      automationSlug: e.automation?.slug ?? '',
      triggerType: e.triggerType,
      triggeredBy: e.triggeredBy,
      status: e.status,
      aiProviderUsed: e.aiProviderUsed,
      aiModelUsed: e.aiModelUsed,
      exitCode: e.exitCode,
      durationMs: e.durationMs,
      artifactsCount: countMap.get(e.id) ?? 0,
      startedAt: e.startedAt,
      finishedAt: e.finishedAt,
      createdAt: e.createdAt,
    }));
  }

  async findOne(id: string) {
    const exec = await this.executionsRepo.findOne({
      where: { id },
      relations: ['automation', 'deliveries', 'deliveries.channel', 'artifacts'],
    });
    if (!exec) {
      throw new NotFoundException('Execução não encontrada.');
    }
    const appUrl = this.configService.get<string>('APP_URL', 'http://localhost:8080').replace(/\/$/, '');
    const artifacts = [...(exec.artifacts ?? [])]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((a) => ({
        id: a.id,
        executionId: a.executionId,
        automationId: a.automationId,
        filename: a.filename,
        title: a.title,
        summary: a.summary,
        content: a.content,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        isPublic: a.isPublic,
        publicToken: a.publicToken,
        publicUrl: `${appUrl}/p/artifacts/${a.publicToken}`,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      }));
    return {
      id: exec.id,
      automationId: exec.automationId,
      automationName: exec.automation?.name ?? 'Automação removida',
      automationSlug: exec.automation?.slug ?? '',
      triggerType: exec.triggerType,
      triggeredBy: exec.triggeredBy,
      status: exec.status,
      inputArgs: exec.inputArgs,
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
      publicArtifactsToken: exec.publicArtifactsToken,
      publicArtifactsUrl: exec.publicArtifactsToken
        ? `${appUrl}/p/executions/${exec.publicArtifactsToken}/artifacts`
        : null,
      artifacts,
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

  async remove(id: string) {
    const exec = await this.executionsRepo.findOne({ where: { id } });
    if (!exec) {
      throw new NotFoundException('Execução não encontrada.');
    }
    await this.executionsRepo.softDelete(exec.id);
    return { deleted: true, id };
  }
}
