import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { CryptoService } from '../crypto/crypto.service';
import {
  ChannelDispatchCondition,
  DeliveryStatus,
  Execution,
  ExecutionArtifact,
  ExecutionDelivery,
  ExecutionStatus,
  NotificationChannel,
  NotificationChannelType,
  TriggerType,
} from '../database/entities';

export interface ChannelDeliveryTarget {
  name: string;
  slug: string;
  channels?: Array<{
    channel: NotificationChannel;
    condition: ChannelDispatchCondition;
  }>;
}
import {
  getChannelAdapter,
  NotificationArtifactLink,
  NotificationPayloadContext,
} from './channel-adapters';
import { CHANNEL_TYPE_SCHEMAS } from './channel-schemas';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    @InjectRepository(NotificationChannel)
    private readonly channelsRepo: Repository<NotificationChannel>,
    @InjectRepository(ExecutionDelivery)
    private readonly deliveriesRepo: Repository<ExecutionDelivery>,
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    @InjectRepository(ExecutionArtifact)
    private readonly artifactsRepo: Repository<ExecutionArtifact>,
    private readonly cryptoService: CryptoService,
    private readonly configService: ConfigService,
  ) {}

  getSchemas() {
    return CHANNEL_TYPE_SCHEMAS;
  }

  private sanitize(ch: NotificationChannel) {
    return {
      id: ch.id,
      slug: ch.slug,
      name: ch.name,
      type: ch.type,
      isEnabled: ch.isEnabled,
      templateConfig: ch.templateConfig || {},
      createdAt: ch.createdAt,
      updatedAt: ch.updatedAt,
    };
  }

  async list(filters?: {
    type?: NotificationChannelType;
    status?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.channelsRepo
      .createQueryBuilder('ch')
      .orderBy('ch.createdAt', 'DESC');

    if (
      filters?.type &&
      Object.values(NotificationChannelType).includes(filters.type)
    ) {
      qb.andWhere('ch.type = :type', { type: filters.type });
    }
    if (filters?.status === 'ENABLED') {
      qb.andWhere('ch.isEnabled = true');
    } else if (filters?.status === 'DISABLED') {
      qb.andWhere('ch.isEnabled = false');
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(ch.name) LIKE :q OR LOWER(ch.slug) LIKE :q OR LOWER(CAST(ch.type AS text)) LIKE :q)`,
        { q },
      );
    }

    let effectivePage = page;
    let [items, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (items.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      items = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return buildPaginatedResult(
      items.map((c) => this.sanitize(c)),
      total,
      effectivePage,
      perPage,
    );
  }

  async findOne(id: string) {
    const ch = await this.channelsRepo.findOne({ where: { id } });
    if (!ch) throw new NotFoundException('Canal de notificação não encontrado.');
    return this.sanitize(ch);
  }

  async create(dto: CreateChannelDto) {
    const slug = dto.slug.trim().toLowerCase();
    const existing = await this.channelsRepo.findOne({ where: { slug } });
    if (existing) {
      throw new ConflictException(`Já existe um canal com o slug "${slug}".`);
    }

    const configEncrypted = this.cryptoService.encryptJson(dto.secrets ?? {});
    const entity = this.channelsRepo.create({
      slug,
      name: dto.name.trim(),
      type: dto.type,
      isEnabled: dto.isEnabled ?? true,
      configEncrypted,
      templateConfig: dto.templateConfig ?? {},
    });

    const saved = await this.channelsRepo.save(entity);
    return this.sanitize(saved);
  }

  async update(id: string, dto: UpdateChannelDto) {
    const ch = await this.channelsRepo.findOne({ where: { id } });
    if (!ch) throw new NotFoundException('Canal de notificação não encontrado.');

    if (dto.slug !== undefined) {
      const nextSlug = dto.slug.trim().toLowerCase();
      if (nextSlug !== ch.slug) {
        const existing = await this.channelsRepo.findOne({ where: { slug: nextSlug } });
        if (existing && existing.id !== ch.id) {
          throw new ConflictException(`Já existe um canal com o slug "${nextSlug}".`);
        }
        ch.slug = nextSlug;
      }
    }

    if (dto.name !== undefined) ch.name = dto.name.trim();
    if (dto.isEnabled !== undefined) ch.isEnabled = dto.isEnabled;
    if (dto.templateConfig !== undefined) {
      ch.templateConfig = { ...(ch.templateConfig || {}), ...dto.templateConfig };
    }
    if (dto.secrets !== undefined) {
      const current = this.cryptoService.decryptJson<Record<string, unknown>>(ch.configEncrypted);
      const merged = { ...current };
      for (const [k, v] of Object.entries(dto.secrets)) {
        if (v !== undefined && v !== '') {
          merged[k] = v;
        }
      }
      ch.configEncrypted = this.cryptoService.encryptJson(merged);
    }

    const saved = await this.channelsRepo.save(ch);
    return this.sanitize(saved);
  }

  async remove(id: string) {
    const ch = await this.channelsRepo.findOne({ where: { id } });
    if (!ch) throw new NotFoundException('Canal de notificação não encontrado.');
    const suffix = `__del_${Date.now()}`;
    ch.slug = `${ch.slug.slice(0, Math.max(1, 100 - suffix.length))}${suffix}`;
    ch.isEnabled = false;
    await this.channelsRepo.save(ch);
    await this.channelsRepo.softDelete(ch.id);
    return { deleted: true, id };
  }

  async testChannel(id: string, message?: string) {
    const ch = await this.channelsRepo.findOne({ where: { id } });
    if (!ch) throw new NotFoundException('Canal de notificação não encontrado.');

    const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(ch.configEncrypted);
    const adapter = getChannelAdapter(ch.type);
    const appUrl = this.configService.get<string>('APP_URL', 'http://localhost:8080').replace(/\/$/, '');

    const result = await adapter.send(ch, secrets, {
      automationName: `Teste do canal: ${ch.name}`,
      automationSlug: ch.slug,
      executionUrl: `${appUrl}/channels`,
      status: 'TEST',
      triggerType: 'MANUAL',
      durationMs: 0,
      providerLabel: 'Trigger Ops',
      responseText:
        message?.trim() ||
        'Mensagem de teste enviada pelo **Trigger Ops**. Sua integração de canal está configurada e pronta para receber relatórios das execuções.',
    });

    return {
      ok: result.ok,
      httpStatus: result.httpStatus,
      message: result.ok
        ? result.httpStatus !== null
          ? `Mensagem entregue com sucesso (HTTP ${result.httpStatus}).`
          : `Mensagem entregue com sucesso.${result.responsePayload ? ` (${result.responsePayload})` : ''}`
        : result.errorMessage || 'Falha ao enviar mensagem de teste.',
      responsePayload: result.responsePayload,
      testedAt: new Date().toISOString(),
    };
  }

  private shouldSend(condition: ChannelDispatchCondition, status: ExecutionStatus): boolean {
    if (status === ExecutionStatus.SKIPPED || status === ExecutionStatus.CANCELED) {
      return false;
    }
    switch (condition) {
      case ChannelDispatchCondition.ALWAYS:
        return true;
      case ChannelDispatchCondition.ON_SUCCESS:
        return status === ExecutionStatus.SUCCESS;
      case ChannelDispatchCondition.ON_FAILURE:
        return status === ExecutionStatus.FAILED;
      case ChannelDispatchCondition.ON_ALERT:
        return status === ExecutionStatus.ALERT || status === ExecutionStatus.FAILED;
      default:
        return true;
    }
  }

  private resolveArtifactLinks(
    execution: Execution,
    artifacts: ExecutionArtifact[],
    appUrl: string,
  ): { artifactsUrl?: string; artifactLinks: NotificationArtifactLink[] } {
    if (artifacts.length === 0) {
      return { artifactsUrl: undefined, artifactLinks: [] };
    }

    const artifactLinks: NotificationArtifactLink[] = artifacts.map((a) => ({
      id: a.id,
      title: a.title,
      filename: a.filename,
      isPublic: a.isPublic,
      url: a.isPublic
        ? `${appUrl}/p/artifacts/${a.publicToken}`
        : `${appUrl}/executions/${execution.id}?tab=artifacts`,
    }));

    const publicArtifacts = artifacts.filter((a) => a.isPublic);
    let artifactsUrl: string;
    if (publicArtifacts.length === 1) {
      artifactsUrl = `${appUrl}/p/artifacts/${publicArtifacts[0].publicToken}`;
    } else if (publicArtifacts.length > 1 && execution.publicArtifactsToken) {
      artifactsUrl = `${appUrl}/p/executions/${execution.publicArtifactsToken}/artifacts`;
    } else if (publicArtifacts.length > 1) {
      artifactsUrl = `${appUrl}/p/artifacts/${publicArtifacts[0].publicToken}`;
    } else {
      artifactsUrl = `${appUrl}/executions/${execution.id}?tab=artifacts`;
    }

    return { artifactsUrl, artifactLinks };
  }

  async deliverToSingleChannel(
    execution: Execution,
    automation: ChannelDeliveryTarget,
    channel: NotificationChannel,
    onLogLine?: (line: string) => void,
    artifactsOverride?: ExecutionArtifact[],
  ): Promise<ExecutionDelivery> {
    const appUrl = this.configService.get<string>('APP_URL', 'http://localhost:8080').replace(/\/$/, '');
    const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(channel.configEncrypted);
    const adapter = getChannelAdapter(channel.type);

    const artifacts =
      artifactsOverride ??
      (await this.artifactsRepo.find({
        where: { executionId: execution.id },
        order: { createdAt: 'ASC', filename: 'ASC' },
      }));
    const { artifactsUrl, artifactLinks } = this.resolveArtifactLinks(execution, artifacts, appUrl);

    const ctx: NotificationPayloadContext = {
      automationName: automation.name,
      automationSlug: automation.slug,
      executionId: execution.id,
      executionUrl: `${appUrl}/executions/${execution.id}`,
      artifactsUrl,
      artifacts: artifactLinks,
      status: execution.status,
      triggerType: execution.triggerType,
      durationMs: execution.durationMs,
      providerLabel: execution.aiProviderUsed
        ? `${execution.aiProviderUsed}${execution.aiModelUsed ? ` · ${execution.aiModelUsed}` : ''}`
        : 'Script Bash',
      responseText: execution.aiResponse || 'Execução finalizada sem saída textual.',
    };

    const result = await adapter.send(channel, secrets, ctx);

    const delivery = this.deliveriesRepo.create({
      executionId: execution.id,
      channelId: channel.id,
      status: result.ok ? DeliveryStatus.SENT : DeliveryStatus.FAILED,
      httpStatus: result.httpStatus,
      responsePayload: result.responsePayload || null,
      errorMessage: result.errorMessage,
      sentAt: new Date(),
    });

    const saved = await this.deliveriesRepo.save(delivery);
    if (result.ok) {
      const detail =
        result.httpStatus !== null
          ? ` (HTTP ${result.httpStatus})`
          : result.responsePayload
            ? ` (${result.responsePayload})`
            : '';
      onLogLine?.(`[trigger-ops] Notificação enviada ao canal "${channel.name}"${detail}.`);
    } else {
      onLogLine?.(
        `[trigger-ops] Falha ao notificar canal "${channel.name}": ${result.errorMessage || 'erro desconhecido'}`,
      );
      this.logger.warn(`Falha ao entregar execução ${execution.id} para canal ${channel.slug}: ${result.errorMessage}`);
    }
    return saved;
  }

  async deliverForExecution(
    execution: Execution,
    automation: ChannelDeliveryTarget,
    onLogLine?: (line: string) => void,
    artifactsOverride?: ExecutionArtifact[],
    options?: { skipAll?: boolean; skipReason?: string },
  ): Promise<void> {
    const bindings = automation.channels ?? [];
    if (bindings.length === 0) return;

    for (const binding of bindings) {
      const channel = binding.channel;
      if (!channel || !channel.isEnabled) continue;

      if (options?.skipAll) {
        const detail = options.skipReason
          ? `Notificação suprimida pela execução: ${options.skipReason}`
          : 'Notificação suprimida pela execução ($TRG_SKIP_NOTIFY_FILE).';
        const skipped = this.deliveriesRepo.create({
          executionId: execution.id,
          channelId: channel.id,
          status: DeliveryStatus.SKIPPED,
          httpStatus: null,
          responsePayload: null,
          errorMessage: detail,
          sentAt: new Date(),
        });
        await this.deliveriesRepo.save(skipped);
        continue;
      }

      if (!this.shouldSend(binding.condition, execution.status)) {
        const skipped = this.deliveriesRepo.create({
          executionId: execution.id,
          channelId: channel.id,
          status: DeliveryStatus.SKIPPED,
          httpStatus: null,
          responsePayload: null,
          errorMessage: `Condição "${binding.condition}" não atendida para status "${execution.status}".`,
          sentAt: new Date(),
        });
        await this.deliveriesRepo.save(skipped);
        continue;
      }

      await this.deliverToSingleChannel(
        execution,
        automation,
        channel,
        onLogLine,
        artifactsOverride,
      );
    }
  }

  async redeliver(executionId: string, channelId: string) {
    const execution = await this.executionsRepo.findOne({
      where: { id: executionId },
      relations: ['automation'],
    });
    if (!execution) {
      throw new NotFoundException('Execução não encontrada.');
    }

    const channel = await this.channelsRepo.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Canal de notificação não encontrado.');
    }

    const target: ChannelDeliveryTarget = execution.automation
      ? execution.automation
      : {
          name:
            execution.triggerType === TriggerType.PLAYGROUND
              ? execution.playgroundConfig?.title?.trim() || 'Playground'
              : 'Automação removida',
          slug: execution.triggerType === TriggerType.PLAYGROUND ? 'playground' : '',
        };

    const delivery = await this.deliverToSingleChannel(execution, target, channel);
    return {
      id: delivery.id,
      channelId: channel.id,
      channelName: channel.name,
      status: delivery.status,
      httpStatus: delivery.httpStatus,
      errorMessage: delivery.errorMessage,
      sentAt: delivery.sentAt,
    };
  }
}
