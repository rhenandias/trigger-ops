import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { AttachmentsService } from '../attachments/attachments.service';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { CryptoService } from '../crypto/crypto.service';
import {
  AiProvider,
  Automation,
  AutomationChannel,
  AutomationCredential,
  AutomationRepository,
  ChannelDispatchCondition,
  Execution,
  ExecutionAttachmentOrigin,
  ExecutionMode,
  ExecutionStatus,
  RepositoryAccessMode,
  RepositoryPermission,
  TriggerType,
} from '../database/entities';
import { CronSchedulerService } from './cron-scheduler.service';
import {
  AutomationRepositoryBindingDto,
  CreateAutomationDto,
  UpdateAutomationDto,
} from './dto/automation.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AutomationsService {
  constructor(
    @InjectRepository(AiProvider)
    private readonly aiProvidersRepo: Repository<AiProvider>,
    @InjectRepository(Automation)
    private readonly automationsRepo: Repository<Automation>,
    @InjectRepository(AutomationCredential)
    private readonly automationCredsRepo: Repository<AutomationCredential>,
    @InjectRepository(AutomationChannel)
    private readonly automationChannelsRepo: Repository<AutomationChannel>,
    @InjectRepository(AutomationRepository)
    private readonly automationReposRepo: Repository<AutomationRepository>,
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    @InjectQueue('automation-executions')
    private readonly execQueue: Queue,
    private readonly cryptoService: CryptoService,
    private readonly cronScheduler: CronSchedulerService,
    private readonly attachmentsService: AttachmentsService,
  ) {}

  private serializeAutomation(item: Automation) {
    return {
      id: item.id,
      slug: item.slug,
      name: item.name,
      category: item.category,
      description: item.description,
      isEnabled: item.isEnabled,
      executionMode: item.executionMode,
      scriptContent: item.scriptContent,
      promptTemplate: item.promptTemplate,
      argsSchema: item.argsSchema,
      timeoutSec: item.timeoutSec,
      aiProviderId: item.aiProviderId,
      aiProvider: item.aiProvider
        ? {
            id: item.aiProvider.id,
            slug: item.aiProvider.slug,
            name: item.aiProvider.name,
            driver: item.aiProvider.driver,
            defaultModel: item.aiProvider.defaultModel,
          }
        : null,
      aiModel: item.aiModel,
      aiOptions: item.aiOptions,
      allowManual: item.allowManual,
      cronEnabled: item.cronEnabled,
      cronExpression: item.cronExpression,
      cronTimezone: item.cronTimezone,
      webhookEnabled: item.webhookEnabled,
      webhookSlug: item.webhookSlug,
      hasWebhookSecret: Boolean(item.webhookSecretEncrypted),
      webhookFilterExpr: item.webhookFilterExpr,
      webhookAutoResolveSkipped: Boolean(item.webhookAutoResolveSkipped),
      credentialIds: (item.credentials ?? [])
        .map((c) => c.credentialId)
        .filter((id): id is string => Boolean(id)),
      tagFilters: (item.credentials ?? [])
        .map((c) => c.tagFilter)
        .filter((t): t is string => Boolean(t)),
      channelIds: (item.channels ?? []).map((ch) => ch.channelId),
      repositoryAccessMode: item.repositoryAccessMode ?? RepositoryAccessMode.NONE,
      defaultRepositoryPermission:
        item.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY,
      repositoryBindings: (item.repositories ?? []).map((r) => ({
        repositoryId: r.repositoryId,
        permission: r.permission,
      })),
      artifactsEnabled: Boolean(item.artifactsEnabled),
      artifactsPublicByDefault: Boolean(item.artifactsEnabled && item.artifactsPublicByDefault),
      autoResolveOnSuccess: Boolean(item.autoResolveOnSuccess),
      attachmentIds: (item.attachments ?? [])
        .filter((a) => Boolean(a.attachment) && Boolean(a.attachmentId))
        .map((a) => a.attachmentId),
      attachments: (item.attachments ?? [])
        .filter((a) => Boolean(a.attachment))
        .map((a) => ({
          id: a.attachment.id,
          filename: a.attachment.filename,
          extension: a.attachment.extension,
          mimeType: a.attachment.mimeType,
          isBinary: Boolean(a.attachment.isBinary),
          sizeBytes: a.attachment.sizeBytes,
          storedInContainer: Boolean(a.attachment.storagePath),
          createdAt: a.attachment.createdAt,
        })),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  async list(filters?: {
    category?: string;
    executionMode?: string;
    status?: string;
    trigger?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.automationsRepo
      .createQueryBuilder('auto')
      .leftJoinAndSelect('auto.aiProvider', 'aiProvider')
      .leftJoinAndSelect('auto.credentials', 'credentials')
      .leftJoinAndSelect('auto.channels', 'channels')
      .leftJoinAndSelect('auto.repositories', 'repositories')
      .leftJoinAndSelect('auto.attachments', 'attachments')
      .leftJoinAndSelect('attachments.attachment', 'attachment')
      .orderBy('auto.createdAt', 'DESC');

    if (filters?.category?.trim()) {
      qb.andWhere('auto.category = :category', { category: filters.category.trim() });
    }
    if (
      filters?.executionMode &&
      Object.values(ExecutionMode).includes(filters.executionMode as ExecutionMode)
    ) {
      qb.andWhere('auto.executionMode = :executionMode', {
        executionMode: filters.executionMode,
      });
    }
    if (filters?.status === 'ENABLED') {
      qb.andWhere('auto.isEnabled = true');
    } else if (filters?.status === 'DISABLED') {
      qb.andWhere('auto.isEnabled = false');
    }
    if (filters?.trigger === 'CRON') {
      qb.andWhere('auto.cronEnabled = true');
    } else if (filters?.trigger === 'WEBHOOK') {
      qb.andWhere('auto.webhookEnabled = true');
    } else if (filters?.trigger === 'MANUAL_ONLY') {
      qb.andWhere('(auto.cronEnabled = false AND auto.webhookEnabled = false)');
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(auto.name) LIKE :q OR LOWER(auto.slug) LIKE :q OR LOWER(auto.category) LIKE :q OR LOWER(auto.description) LIKE :q OR LOWER(COALESCE(aiProvider.name, '')) LIKE :q OR LOWER(COALESCE(auto.aiModel, '')) LIKE :q)`,
        { q },
      );
    }

    let effectivePage = page;
    const [[items, total], rawCategories] = await Promise.all([
      qb.skip(offset).take(perPage).getManyAndCount(),
      this.automationsRepo
        .createQueryBuilder('catAuto')
        .select('DISTINCT catAuto.category', 'category')
        .getRawMany<{ category: string }>(),
    ]);

    let finalItems = items;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (finalItems.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      finalItems = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    const categories = rawCategories
      .map((row) => String(row.category || '').trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));

    return {
      ...buildPaginatedResult(
        finalItems.map((a) => this.serializeAutomation(a)),
        total,
        effectivePage,
        perPage,
      ),
      categories,
    };
  }

  async findEntityByIdOrSlug(idOrSlug: string): Promise<Automation> {
    const where = UUID_REGEX.test(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug };
    const item = await this.automationsRepo.findOne({
      where,
      relations: [
        'aiProvider',
        'credentials',
        'credentials.credential',
        'channels',
        'repositories',
        'repositories.repository',
        'attachments',
        'attachments.attachment',
      ],
    });
    if (!item) {
      throw new NotFoundException(`Automação "${idOrSlug}" não encontrada.`);
    }
    return item;
  }

  async findOne(idOrSlug: string) {
    const item = await this.findEntityByIdOrSlug(idOrSlug);
    return this.serializeAutomation(item);
  }

  private async resolveAiProviderForMode(
    executionMode: ExecutionMode,
    aiProviderId: string | null | undefined,
  ): Promise<AiProvider | null> {
    if (executionMode === ExecutionMode.SCRIPT_ONLY) {
      return null;
    }
    if (!aiProviderId) {
      throw new BadRequestException(
        'Selecione um provedor de IA para automações com Prompt de IA.',
      );
    }
    const provider = await this.aiProvidersRepo.findOne({ where: { id: aiProviderId } });
    if (!provider) {
      throw new BadRequestException('O provedor de IA selecionado não foi encontrado.');
    }
    return provider;
  }

  private async assertWebhookSlugAvailable(
    webhookSlug: string,
    excludeAutomationId?: string,
  ): Promise<void> {
    const existingHook = await this.automationsRepo.findOne({ where: { webhookSlug } });
    if (existingHook && existingHook.id !== excludeAutomationId) {
      throw new ConflictException(`Já existe uma automação com o webhook slug "${webhookSlug}".`);
    }

    if (UUID_REGEX.test(webhookSlug)) {
      const existingById = await this.automationsRepo.findOne({
        where: { id: webhookSlug },
        withDeleted: true,
      });
      if (existingById && existingById.id !== excludeAutomationId) {
        throw new ConflictException(
          `O slug do webhook "${webhookSlug}" conflita com o UUID de outra automação.`,
        );
      }
    }
  }

  async create(dto: CreateAutomationDto) {
    const providedId = dto.id?.trim().toLowerCase();
    if (providedId) {
      const existingById = await this.automationsRepo.findOne({
        where: { id: providedId },
        withDeleted: true,
      });
      if (existingById) {
        throw new ConflictException(`Já existe uma automação com o ID "${providedId}".`);
      }
    }

    const slug = dto.slug.trim().toLowerCase();
    const existing = await this.automationsRepo.findOne({ where: { slug } });
    if (existing) {
      throw new ConflictException(`Já existe uma automação com o slug "${slug}".`);
    }

    const webhookSlug = dto.webhookSlug?.trim().toLowerCase() || null;
    if (webhookSlug) {
      await this.assertWebhookSlugAvailable(webhookSlug, providedId);
    }

    const executionMode = dto.executionMode ?? ExecutionMode.AI_PROMPT;
    const resolvedProvider = await this.resolveAiProviderForMode(
      executionMode,
      dto.aiProviderId,
    );

    const item = this.automationsRepo.create({
      ...(providedId ? { id: providedId } : {}),
      slug,
      name: dto.name.trim(),
      category: dto.category?.trim() || 'Geral',
      description: dto.description?.trim() || '',
      isEnabled: dto.isEnabled ?? true,
      executionMode,
      scriptContent: dto.scriptContent ?? null,
      promptTemplate: dto.promptTemplate ?? null,
      argsSchema: dto.argsSchema ?? [],
      timeoutSec: dto.timeoutSec ?? 300,
      aiProviderId: resolvedProvider?.id ?? null,
      aiProvider: resolvedProvider,
      aiModel:
        executionMode === ExecutionMode.SCRIPT_ONLY ? null : dto.aiModel?.trim() || null,
      aiOptions:
        executionMode === ExecutionMode.SCRIPT_ONLY ? {} : dto.aiOptions ?? {},
      allowManual: dto.allowManual ?? true,
      cronEnabled: dto.cronEnabled ?? false,
      cronExpression: dto.cronExpression?.trim() || null,
      cronTimezone: dto.cronTimezone?.trim() || 'America/Sao_Paulo',
      webhookEnabled: dto.webhookEnabled ?? false,
      webhookSlug,
      webhookSecretEncrypted: dto.webhookSecret?.trim()
        ? this.cryptoService.encryptJson({ secret: dto.webhookSecret.trim() })
        : null,
      webhookFilterExpr: dto.webhookFilterExpr ?? null,
      webhookAutoResolveSkipped: dto.webhookAutoResolveSkipped ?? false,
      repositoryAccessMode: dto.repositoryAccessMode ?? RepositoryAccessMode.NONE,
      defaultRepositoryPermission:
        dto.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY,
      artifactsEnabled: dto.artifactsEnabled ?? false,
      artifactsPublicByDefault:
        (dto.artifactsEnabled ?? false) ? (dto.artifactsPublicByDefault ?? false) : false,
      autoResolveOnSuccess: dto.autoResolveOnSuccess ?? false,
    });

    const saved = await this.automationsRepo.save(item);
    await this.syncCredentials(saved.id, dto.credentialIds, dto.tagFilters);
    await this.syncChannels(saved.id, dto.channelIds);
    await this.syncRepositories(saved.id, dto.repositoryBindings);
    await this.attachmentsService.syncAutomationAttachments(saved.id, dto.attachmentIds);
    await this.cronScheduler.syncAutomation(saved);
    return this.findOne(saved.id);
  }

  async update(idOrSlug: string, dto: UpdateAutomationDto) {
    const item = await this.findEntityByIdOrSlug(idOrSlug);

    if (dto.slug !== undefined) {
      const nextSlug = dto.slug.trim().toLowerCase();
      if (nextSlug !== item.slug) {
        const existing = await this.automationsRepo.findOne({ where: { slug: nextSlug } });
        if (existing && existing.id !== item.id) {
          throw new ConflictException(`Já existe uma automação com o slug "${nextSlug}".`);
        }
        item.slug = nextSlug;
      }
    }

    if (dto.name !== undefined) item.name = dto.name.trim();
    if (dto.category !== undefined) item.category = dto.category.trim() || 'Geral';
    if (dto.description !== undefined) item.description = dto.description.trim();
    if (dto.isEnabled !== undefined) item.isEnabled = dto.isEnabled;
    if (dto.executionMode !== undefined) item.executionMode = dto.executionMode;
    if (dto.scriptContent !== undefined) item.scriptContent = dto.scriptContent;
    if (dto.promptTemplate !== undefined) item.promptTemplate = dto.promptTemplate;
    if (dto.argsSchema !== undefined) item.argsSchema = dto.argsSchema;
    if (dto.timeoutSec !== undefined) item.timeoutSec = dto.timeoutSec;

    const nextProviderId =
      item.executionMode === ExecutionMode.SCRIPT_ONLY
        ? null
        : dto.aiProviderId !== undefined
          ? dto.aiProviderId
          : item.aiProviderId;
    const resolvedProvider = await this.resolveAiProviderForMode(
      item.executionMode,
      nextProviderId,
    );
    item.aiProviderId = resolvedProvider?.id ?? null;
    item.aiProvider = resolvedProvider;

    if (item.executionMode === ExecutionMode.SCRIPT_ONLY) {
      item.aiModel = null;
      item.aiOptions = {};
    } else {
      if (dto.aiModel !== undefined) item.aiModel = dto.aiModel?.trim() || null;
      if (dto.aiOptions !== undefined) item.aiOptions = dto.aiOptions;
    }

    if (dto.allowManual !== undefined) item.allowManual = dto.allowManual;
    if (dto.cronEnabled !== undefined) item.cronEnabled = dto.cronEnabled;
    if (dto.cronExpression !== undefined) item.cronExpression = dto.cronExpression?.trim() || null;
    if (dto.cronTimezone !== undefined) {
      item.cronTimezone = dto.cronTimezone?.trim() || 'America/Sao_Paulo';
    }
    if (dto.webhookEnabled !== undefined) item.webhookEnabled = dto.webhookEnabled;
    if (dto.webhookSlug !== undefined) {
      const nextHookSlug = dto.webhookSlug?.trim().toLowerCase() || null;
      if (nextHookSlug && nextHookSlug !== item.webhookSlug) {
        await this.assertWebhookSlugAvailable(nextHookSlug, item.id);
      }
      item.webhookSlug = nextHookSlug;
    }
    if (dto.webhookSecret !== undefined) {
      const trimmedSecret = dto.webhookSecret?.trim() || '';
      if (trimmedSecret) {
        item.webhookSecretEncrypted = this.cryptoService.encryptJson({ secret: trimmedSecret });
      }
    }
    if (dto.webhookFilterExpr !== undefined) {
      item.webhookFilterExpr = dto.webhookFilterExpr;
    }
    if (dto.webhookAutoResolveSkipped !== undefined) {
      item.webhookAutoResolveSkipped = dto.webhookAutoResolveSkipped;
    }
    if (dto.repositoryAccessMode !== undefined) {
      item.repositoryAccessMode = dto.repositoryAccessMode;
    }
    if (dto.defaultRepositoryPermission !== undefined) {
      item.defaultRepositoryPermission = dto.defaultRepositoryPermission;
    }
    if (dto.artifactsEnabled !== undefined) {
      item.artifactsEnabled = dto.artifactsEnabled;
      if (!dto.artifactsEnabled) {
        item.artifactsPublicByDefault = false;
      }
    }
    if (dto.artifactsPublicByDefault !== undefined) {
      item.artifactsPublicByDefault = item.artifactsEnabled
        ? dto.artifactsPublicByDefault
        : false;
    }
    if (dto.autoResolveOnSuccess !== undefined) {
      item.autoResolveOnSuccess = dto.autoResolveOnSuccess;
    }

    const saved = await this.automationsRepo.save(item);

    if (dto.credentialIds !== undefined || dto.tagFilters !== undefined) {
      const nextCredIds =
        dto.credentialIds ??
        (item.credentials ?? [])
          .map((c) => c.credentialId)
          .filter((id): id is string => Boolean(id));
      const nextTags =
        dto.tagFilters ??
        (item.credentials ?? [])
          .map((c) => c.tagFilter)
          .filter((t): t is string => Boolean(t));
      await this.syncCredentials(item.id, nextCredIds, nextTags);
    }

    if (dto.channelIds !== undefined) {
      await this.syncChannels(item.id, dto.channelIds);
    }

    if (dto.repositoryBindings !== undefined) {
      await this.syncRepositories(item.id, dto.repositoryBindings);
    }

    if (dto.attachmentIds !== undefined) {
      await this.attachmentsService.syncAutomationAttachments(item.id, dto.attachmentIds);
    }

    await this.cronScheduler.syncAutomation(saved);
    return this.findOne(item.id);
  }

  async toggle(idOrSlug: string) {
    const item = await this.findEntityByIdOrSlug(idOrSlug);
    item.isEnabled = !item.isEnabled;
    const saved = await this.automationsRepo.save(item);
    await this.cronScheduler.syncAutomation(saved);
    return this.findOne(item.id);
  }

  async remove(idOrSlug: string) {
    const item = await this.findEntityByIdOrSlug(idOrSlug);
    const suffix = `__del_${Date.now()}`;
    item.slug = `${item.slug.slice(0, Math.max(1, 120 - suffix.length))}${suffix}`;
    if (item.webhookSlug) {
      item.webhookSlug = `${item.webhookSlug.slice(0, Math.max(1, 120 - suffix.length))}${suffix}`;
    }
    item.isEnabled = false;
    item.cronEnabled = false;
    item.webhookEnabled = false;
    await this.automationsRepo.save(item);
    await this.cronScheduler.removeForAutomation(item.id);
    await this.automationsRepo.softDelete(item.id);
    return { deleted: true, id: item.id };
  }

  async runManual(
    idOrSlug: string,
    args: Record<string, unknown>,
    triggeredBy: string,
    triggerType: TriggerType = TriggerType.MANUAL,
    adhocAttachmentIds?: string[],
  ) {
    const item = await this.findEntityByIdOrSlug(idOrSlug);
    if (!item.isEnabled) {
      throw new BadRequestException('Esta automação está pausada e não pode ser executada.');
    }

    for (const def of item.argsSchema ?? []) {
      const name = String(def.name || '');
      const required = Boolean(def.required);
      const val = args[name] ?? def.default;
      if (required && (val === undefined || val === null || String(val).trim() === '')) {
        throw new BadRequestException(
          `O parâmetro "${String(def.label || name)}" é obrigatório.`,
        );
      }
    }

    const validatedAdhoc =
      adhocAttachmentIds && adhocAttachmentIds.length > 0
        ? await this.attachmentsService.findByIdsOrFail(adhocAttachmentIds)
        : [];

    const execution = this.executionsRepo.create({
      automationId: item.id,
      triggerType,
      triggeredBy,
      status: ExecutionStatus.QUEUED,
      inputArgs: args ?? {},
      aiProviderUsed: item.aiProvider?.slug ?? null,
      aiModelUsed: item.aiModel ?? item.aiProvider?.defaultModel ?? null,
      rawLogs: '',
    });

    const saved = await this.executionsRepo.save(execution);

    const fixedAttachments = (item.attachments ?? [])
      .filter((a) => Boolean(a.attachment) && Boolean(a.attachment.storagePath))
      .map((a) => ({
        attachmentId: a.attachmentId,
        origin: ExecutionAttachmentOrigin.AUTOMATION,
      }));
    const adhocBindings = validatedAdhoc.map((att) => ({
      attachmentId: att.id,
      origin: ExecutionAttachmentOrigin.ADHOC,
    }));
    await this.attachmentsService.bindExecutionAttachments(saved.id, [
      ...fixedAttachments,
      ...adhocBindings,
    ]);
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
      automationId: item.id,
      automationSlug: item.slug,
    };
  }

  private async syncCredentials(
    automationId: string,
    credentialIds?: string[],
    tagFilters?: string[],
  ) {
    await this.automationCredsRepo.delete({ automationId });
    const rows: Partial<AutomationCredential>[] = [];

    for (const credId of credentialIds ?? []) {
      rows.push({ automationId, credentialId: credId, tagFilter: null, alias: null });
    }
    for (const rawTag of tagFilters ?? []) {
      const tag = rawTag.trim().toLowerCase();
      if (tag) {
        rows.push({ automationId, credentialId: null, tagFilter: tag, alias: null });
      }
    }

    if (rows.length > 0) {
      await this.automationCredsRepo.save(
        rows.map((r) => this.automationCredsRepo.create(r)),
      );
    }
  }

  private async syncChannels(automationId: string, channelIds?: string[]) {
    await this.automationChannelsRepo.delete({ automationId });
    const uniqueIds = Array.from(new Set((channelIds ?? []).filter(Boolean)));
    if (uniqueIds.length > 0) {
      await this.automationChannelsRepo.save(
        uniqueIds.map((channelId) =>
          this.automationChannelsRepo.create({
            automationId,
            channelId,
            condition: ChannelDispatchCondition.ALWAYS,
          }),
        ),
      );
    }
  }

  private async syncRepositories(
    automationId: string,
    bindings?: AutomationRepositoryBindingDto[],
  ) {
    await this.automationReposRepo.delete({ automationId });
    const byRepo = new Map<string, RepositoryPermission>();
    for (const b of bindings ?? []) {
      if (b.repositoryId) {
        byRepo.set(b.repositoryId, b.permission ?? RepositoryPermission.READ_ONLY);
      }
    }
    if (byRepo.size > 0) {
      await this.automationReposRepo.save(
        Array.from(byRepo.entries()).map(([repositoryId, permission]) =>
          this.automationReposRepo.create({
            automationId,
            repositoryId,
            permission,
          }),
        ),
      );
    }
  }
}
