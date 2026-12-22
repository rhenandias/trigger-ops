import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import * as crypto from 'crypto';
import { Repository } from 'typeorm';
import { CryptoService } from '../crypto/crypto.service';
import {
  Automation,
  Execution,
  ExecutionStatus,
  TriggerType,
} from '../database/entities';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getValueByPath(obj: unknown, dotPath: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = dotPath.split('.').filter(Boolean);
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @InjectRepository(Automation)
    private readonly automationsRepo: Repository<Automation>,
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    @InjectQueue('automation-executions')
    private readonly execQueue: Queue,
    private readonly cryptoService: CryptoService,
  ) {}

  private timingSafeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private validateSecret(
    expectedSecret: string,
    headers: Record<string, string | string[] | undefined>,
    query: Record<string, string | undefined>,
    rawBody?: Buffer,
  ): boolean {
    const headerSecret = String(headers['x-webhook-secret'] || '').trim();
    if (headerSecret && this.timingSafeEqual(headerSecret, expectedSecret)) {
      return true;
    }

    const authHeader = String(headers['authorization'] || '').trim();
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token && this.timingSafeEqual(token, expectedSecret)) {
        return true;
      }
    }

    const queryToken = String(query.token || query.secret || '').trim();
    if (queryToken && this.timingSafeEqual(queryToken, expectedSecret)) {
      return true;
    }

    const ghSig = String(headers['x-hub-signature-256'] || '').trim();
    if (ghSig && rawBody) {
      const expectedSig = `sha256=${crypto
        .createHmac('sha256', expectedSecret)
        .update(rawBody)
        .digest('hex')}`;
      if (this.timingSafeEqual(ghSig, expectedSig)) {
        return true;
      }
    }

    return false;
  }

  private matchesFilter(
    filterExpr: Record<string, unknown> | null,
    payload: unknown,
  ): { matched: boolean; reason?: string } {
    if (!filterExpr) return { matched: true };
    const path = typeof filterExpr.path === 'string' ? filterExpr.path.trim() : '';
    if (!path) return { matched: true };

    const actual = getValueByPath(payload, path);
    const actualStr = actual === undefined || actual === null ? '' : String(actual);

    if (filterExpr.equals !== undefined && filterExpr.equals !== null && String(filterExpr.equals) !== '') {
      const expected = String(filterExpr.equals);
      const ok = actualStr === expected;
      return ok
        ? { matched: true }
        : {
            matched: false,
            reason: `Campo "${path}" retornou "${actualStr}" (esperado "${expected}").`,
          };
    }

    if (
      filterExpr.notEquals !== undefined &&
      filterExpr.notEquals !== null &&
      String(filterExpr.notEquals) !== ''
    ) {
      const forbidden = String(filterExpr.notEquals);
      const ok = actualStr !== forbidden;
      return ok
        ? { matched: true }
        : {
            matched: false,
            reason: `Campo "${path}" retornou valor ignorado "${actualStr}".`,
          };
    }

    return { matched: true };
  }

  async handleIncoming(params: {
    webhookSlug: string;
    payload: unknown;
    headers: Record<string, string | string[] | undefined>;
    query: Record<string, string | undefined>;
    rawBody?: Buffer;
    sourceIp?: string;
  }) {
    const identifier = params.webhookSlug.trim().toLowerCase();
    const where = UUID_REGEX.test(identifier)
      ? [
          { id: identifier, webhookEnabled: true, isEnabled: true },
          { webhookSlug: identifier, webhookEnabled: true, isEnabled: true },
        ]
      : { webhookSlug: identifier, webhookEnabled: true, isEnabled: true };

    const automation = await this.automationsRepo.findOne({
      where,
      relations: ['aiProvider'],
    });

    if (!automation) {
      throw new NotFoundException(`Webhook "${identifier}" não encontrado ou desativado.`);
    }

    if (automation.webhookSecretEncrypted) {
      const decrypted = this.cryptoService.decryptJson<{ secret?: string }>(
        automation.webhookSecretEncrypted,
      );
      const expectedSecret = decrypted.secret?.trim() || '';
      if (
        expectedSecret &&
        !this.validateSecret(expectedSecret, params.headers, params.query, params.rawBody)
      ) {
        throw new UnauthorizedException('Segredo de autenticação do webhook inválido.');
      }
    }

    const filterCheck = this.matchesFilter(automation.webhookFilterExpr, params.payload);
    if (!filterCheck.matched) {
      const now = new Date();
      const autoResolve = Boolean(automation.webhookAutoResolveSkipped);
      const skipped = this.executionsRepo.create({
        automationId: automation.id,
        triggerType: TriggerType.WEBHOOK,
        triggeredBy: params.sourceIp || 'webhook',
        status: ExecutionStatus.SKIPPED,
        inputArgs: { webhook: params.payload },
        aiProviderUsed: automation.aiProvider?.slug ?? null,
        aiModelUsed: automation.aiModel ?? automation.aiProvider?.defaultModel ?? null,
        rawLogs: `[trigger-ops] Evento de webhook ignorado pelo filtro determinístico (0 tokens).\n${filterCheck.reason || ''}`,
        aiResponse: `Evento ignorado pelo filtro do webhook (0 tokens). ${filterCheck.reason || ''}`,
        exitCode: 0,
        startedAt: now,
        finishedAt: now,
        durationMs: 0,
        isResolved: autoResolve,
        resolvedAt: autoResolve ? now : null,
        resolvedBy: autoResolve ? 'filtro determinístico' : null,
      });
      const savedSkipped = await this.executionsRepo.save(skipped);
      this.logger.log(
        `Webhook "${identifier}" ignorado por filtro (execução ${savedSkipped.id}): ${filterCheck.reason}`,
      );
      return {
        accepted: false,
        skipped: true,
        executionId: savedSkipped.id,
        reason: filterCheck.reason,
      };
    }

    const execution = this.executionsRepo.create({
      automationId: automation.id,
      triggerType: TriggerType.WEBHOOK,
      triggeredBy: params.sourceIp || 'webhook',
      status: ExecutionStatus.QUEUED,
      inputArgs: { webhook: params.payload },
      aiProviderUsed: automation.aiProvider?.slug ?? null,
      aiModelUsed: automation.aiModel ?? automation.aiProvider?.defaultModel ?? null,
      rawLogs: '',
    });

    const saved = await this.executionsRepo.save(execution);
    await this.execQueue.add(
      'run-automation',
      { executionId: saved.id },
      {
        jobId: saved.id,
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    );

    this.logger.log(`Webhook "${identifier}" enfileirado (execução ${saved.id}).`);

    return {
      accepted: true,
      skipped: false,
      executionId: saved.id,
      status: saved.status,
      automationSlug: automation.slug,
    };
  }
}
