import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AiProvider } from './ai-provider.entity';
import { AutomationAttachment } from './attachment.entity';
import { CodeRepository } from './code-repository.entity';
import { Credential } from './credential.entity';
import { NotificationChannel } from './notification-channel.entity';

export enum ExecutionMode {
  SCRIPT_ONLY = 'SCRIPT_ONLY',
  AI_PROMPT = 'AI_PROMPT',
  HYBRID_SCRIPT_THEN_AI = 'HYBRID_SCRIPT_THEN_AI',
}

export enum ChannelDispatchCondition {
  ALWAYS = 'ALWAYS',
  ON_ALERT = 'ON_ALERT',
  ON_FAILURE = 'ON_FAILURE',
  ON_SUCCESS = 'ON_SUCCESS',
}

export enum RepositoryAccessMode {
  NONE = 'NONE',
  SELECTED = 'SELECTED',
  ALL = 'ALL',
}

export enum RepositoryPermission {
  READ_ONLY = 'READ_ONLY',
  READ_WRITE = 'READ_WRITE',
}

@Entity('automations')
export class Automation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 120 })
  slug: string;

  @Column({ length: 180 })
  name: string;

  @Column({ length: 80, default: 'Geral' })
  category: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ name: 'is_enabled', default: true })
  isEnabled: boolean;

  @Column({
    name: 'execution_mode',
    type: 'enum',
    enum: ExecutionMode,
    default: ExecutionMode.AI_PROMPT,
  })
  executionMode: ExecutionMode;

  @Column({ name: 'script_content', type: 'text', nullable: true })
  scriptContent: string | null;

  @Column({ name: 'prompt_template', type: 'text', nullable: true })
  promptTemplate: string | null;

  @Column({ name: 'args_schema', type: 'jsonb', default: () => "'[]'" })
  argsSchema: Record<string, unknown>[];

  @Column({ name: 'timeout_sec', type: 'int', default: 300 })
  timeoutSec: number;

  @Column({ name: 'ai_provider_id', type: 'uuid', nullable: true })
  aiProviderId: string | null;

  @ManyToOne(() => AiProvider, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'ai_provider_id' })
  aiProvider: AiProvider | null;

  @Column({ name: 'ai_model', type: 'varchar', length: 120, nullable: true })
  aiModel: string | null;

  @Column({ name: 'ai_options', type: 'jsonb', default: () => "'{}'" })
  aiOptions: Record<string, unknown>;

  @Column({ name: 'allow_manual', default: true })
  allowManual: boolean;

  @Column({ name: 'cron_enabled', default: false })
  cronEnabled: boolean;

  @Column({ name: 'cron_expression', type: 'varchar', length: 100, nullable: true })
  cronExpression: string | null;

  @Column({ name: 'cron_timezone', length: 80, default: 'America/Sao_Paulo' })
  cronTimezone: string;

  @Column({ name: 'webhook_enabled', default: false })
  webhookEnabled: boolean;

  @Column({ name: 'webhook_slug', type: 'varchar', unique: true, length: 120, nullable: true })
  webhookSlug: string | null;

  @Column({ name: 'webhook_secret_encrypted', type: 'text', nullable: true })
  webhookSecretEncrypted: string | null;

  @Column({ name: 'webhook_filter_expr', type: 'jsonb', nullable: true })
  webhookFilterExpr: Record<string, unknown> | null;

  @Column({ name: 'webhook_auto_resolve_skipped', default: false })
  webhookAutoResolveSkipped: boolean;

  @OneToMany(() => AutomationCredential, (ac) => ac.automation, { cascade: true })
  credentials: AutomationCredential[];

  @OneToMany(() => AutomationChannel, (ch) => ch.automation, { cascade: true })
  channels: AutomationChannel[];

  @Column({
    name: 'repository_access_mode',
    type: 'enum',
    enum: RepositoryAccessMode,
    enumName: 'automations_repository_access_mode_enum',
    default: RepositoryAccessMode.NONE,
  })
  repositoryAccessMode: RepositoryAccessMode;

  @Column({
    name: 'default_repository_permission',
    type: 'enum',
    enum: RepositoryPermission,
    enumName: 'repository_permission_enum',
    default: RepositoryPermission.READ_ONLY,
  })
  defaultRepositoryPermission: RepositoryPermission;

  @OneToMany(() => AutomationRepository, (ar) => ar.automation, { cascade: true })
  repositories: AutomationRepository[];

  @OneToMany(() => AutomationAttachment, (aa) => aa.automation, { cascade: true })
  attachments: AutomationAttachment[];

  @Column({ name: 'artifacts_enabled', default: false })
  artifactsEnabled: boolean;

  @Column({ name: 'artifacts_public_by_default', default: false })
  artifactsPublicByDefault: boolean;

  @Column({ name: 'auto_resolve_on_success', default: false })
  autoResolveOnSuccess: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}

@Entity('automation_credentials')
export class AutomationCredential {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'automation_id', type: 'uuid' })
  automationId: string;

  @ManyToOne(() => Automation, (automation) => automation.credentials, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation: Automation;

  @Column({ name: 'credential_id', type: 'uuid', nullable: true })
  credentialId: string | null;

  @ManyToOne(() => Credential, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'credential_id' })
  credential: Credential | null;

  @Column({ name: 'tag_filter', type: 'varchar', length: 80, nullable: true })
  tagFilter: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  alias: string | null;
}

@Entity('automation_channels')
export class AutomationChannel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'automation_id', type: 'uuid' })
  automationId: string;

  @ManyToOne(() => Automation, (automation) => automation.channels, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation: Automation;

  @Column({ name: 'channel_id', type: 'uuid' })
  channelId: string;

  @ManyToOne(() => NotificationChannel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'channel_id' })
  channel: NotificationChannel;

  @Column({
    type: 'enum',
    enum: ChannelDispatchCondition,
    default: ChannelDispatchCondition.ALWAYS,
  })
  condition: ChannelDispatchCondition;
}

@Entity('automation_repositories')
export class AutomationRepository {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'automation_id', type: 'uuid' })
  automationId: string;

  @ManyToOne(() => Automation, (automation) => automation.repositories, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation: Automation;

  @Column({ name: 'repository_id', type: 'uuid' })
  repositoryId: string;

  @ManyToOne(() => CodeRepository, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'repository_id' })
  repository: CodeRepository;

  @Column({
    type: 'enum',
    enum: RepositoryPermission,
    enumName: 'repository_permission_enum',
    default: RepositoryPermission.READ_ONLY,
  })
  permission: RepositoryPermission;
}
