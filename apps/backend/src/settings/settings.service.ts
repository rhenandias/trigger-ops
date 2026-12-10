import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  AppSetting,
  CodeRepository,
  CodeRepositoryStatus,
  Credential,
  NotificationChannel,
  RepositoryAccessMode,
  RepositoryPermission,
} from '../database/entities';
import {
  composeFinalPrompt,
  DEFAULT_PROMPT_ENVELOPE,
  PROMPT_ENVELOPE_SETTING_KEY,
  PROMPT_TEMPLATE_VARIABLES,
  PromptRepositoryContext,
} from './prompt-composer.util';

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(AppSetting)
    private readonly settingsRepo: Repository<AppSetting>,
    @InjectRepository(Credential)
    private readonly credsRepo: Repository<Credential>,
    @InjectRepository(NotificationChannel)
    private readonly channelsRepo: Repository<NotificationChannel>,
    @InjectRepository(CodeRepository)
    private readonly codeReposRepo: Repository<CodeRepository>,
  ) {}

  async getPromptTemplateConfig() {
    const record = await this.settingsRepo.findOne({
      where: { key: PROMPT_ENVELOPE_SETTING_KEY },
    });
    const isCustom = Boolean(record?.value?.trim());
    return {
      template: isCustom ? record!.value : DEFAULT_PROMPT_ENVELOPE,
      defaultTemplate: DEFAULT_PROMPT_ENVELOPE,
      isCustom,
      updatedAt: record?.updatedAt ?? null,
      availableVariables: PROMPT_TEMPLATE_VARIABLES,
    };
  }

  async getRawPromptEnvelope(): Promise<string> {
    const record = await this.settingsRepo.findOne({
      where: { key: PROMPT_ENVELOPE_SETTING_KEY },
    });
    return record?.value?.trim() || DEFAULT_PROMPT_ENVELOPE;
  }

  async updatePromptTemplate(template: string | null) {
    const cleaned = template?.trim() ?? '';
    if (!cleaned || cleaned === DEFAULT_PROMPT_ENVELOPE.trim()) {
      await this.settingsRepo.delete({ key: PROMPT_ENVELOPE_SETTING_KEY });
      return this.getPromptTemplateConfig();
    }

    const entity = this.settingsRepo.create({
      key: PROMPT_ENVELOPE_SETTING_KEY,
      value: cleaned,
    });
    await this.settingsRepo.save(entity);
    return this.getPromptTemplateConfig();
  }

  async previewPrompt(input: {
    promptTemplate?: string;
    credentialIds?: string[];
    channelIds?: string[];
    repositoryAccessMode?: RepositoryAccessMode;
    defaultRepositoryPermission?: RepositoryPermission;
    repositoryBindings?: Array<{ repositoryId: string; permission?: RepositoryPermission }>;
    automationName?: string;
    automationSlug?: string;
    envelopeOverride?: string;
    artifactsEnabled?: boolean;
    artifactsPublicByDefault?: boolean;
  }) {
    const credIds = (input.credentialIds ?? []).filter(Boolean);
    const creds =
      credIds.length > 0
        ? await this.credsRepo.find({ where: { id: In(credIds) } })
        : [];

    const chIds = (input.channelIds ?? []).filter(Boolean);
    const channels =
      chIds.length > 0
        ? await this.channelsRepo.find({ where: { id: In(chIds) } })
        : [];

    const repositories: PromptRepositoryContext[] = [];
    const repoMode = input.repositoryAccessMode ?? RepositoryAccessMode.NONE;
    if (repoMode === RepositoryAccessMode.ALL) {
      const allReady = await this.codeReposRepo.find({
        where: { status: In([CodeRepositoryStatus.READY, CodeRepositoryStatus.SYNCING]) },
        order: { fullName: 'ASC' },
      });
      const defaultPerm = input.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY;
      for (const repository of allReady) {
        repositories.push({ repository, permission: defaultPerm });
      }
    } else if (repoMode === RepositoryAccessMode.SELECTED && input.repositoryBindings?.length) {
      const ids = input.repositoryBindings.map((b) => b.repositoryId).filter(Boolean);
      const found = ids.length > 0 ? await this.codeReposRepo.find({ where: { id: In(ids) } }) : [];
      const permMap = new Map(
        input.repositoryBindings.map((b) => [
          b.repositoryId,
          b.permission ?? RepositoryPermission.READ_ONLY,
        ]),
      );
      for (const repository of found) {
        repositories.push({
          repository,
          permission: permMap.get(repository.id) ?? RepositoryPermission.READ_ONLY,
        });
      }
    }

    const config = await this.getPromptTemplateConfig();
    const envelope = input.envelopeOverride?.trim() || config.template;

    const { finalPrompt, credentialsContext } = composeFinalPrompt({
      envelopeTemplate: envelope,
      userPrompt: input.promptTemplate || '',
      automationName: input.automationName?.trim() || 'Nova Automação',
      automationSlug: input.automationSlug?.trim() || 'nova-automacao',
      credentials: creds,
      channels,
      repositories,
      artifactsEnabled: Boolean(input.artifactsEnabled),
      artifactsPublicByDefault: Boolean(input.artifactsEnabled && input.artifactsPublicByDefault),
    });

    return {
      finalPrompt,
      credentialsContext,
      isCustomEnvelope: config.isCustom,
      credentialCount: creds.length,
      channelCount: channels.length,
      repositoryCount: repositories.length,
    };
  }
}
