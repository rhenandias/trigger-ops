import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  Automation,
  ExecutionMode,
  RepositoryAccessMode,
  RepositoryPermission,
} from './automation.entity';
import { ExecutionAttachment } from './attachment.entity';
import { ExecutionArtifact } from './execution-artifact.entity';
import { NotificationChannel } from './notification-channel.entity';

export enum TriggerType {
  MANUAL = 'MANUAL',
  CRON = 'CRON',
  WEBHOOK = 'WEBHOOK',
  API = 'API',
  PLAYGROUND = 'PLAYGROUND',
}

export interface PlaygroundExecutionConfig {
  title?: string;
  executionMode: ExecutionMode;
  scriptContent?: string | null;
  promptTemplate?: string | null;
  timeoutSec?: number;
  aiProviderId?: string | null;
  aiModel?: string | null;
  aiOptions?: Record<string, unknown>;
  credentialIds?: string[];
  tagFilters?: string[];
  channelIds?: string[];
  repositoryAccessMode?: RepositoryAccessMode;
  defaultRepositoryPermission?: RepositoryPermission;
  repositoryBindings?: Array<{
    repositoryId: string;
    permission?: RepositoryPermission;
  }>;
  artifactsEnabled?: boolean;
  artifactsPublicByDefault?: boolean;
  attachmentIds?: string[];
}

export enum ExecutionStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  SUCCESS = 'SUCCESS',
  ALERT = 'ALERT',
  FAILED = 'FAILED',
  CANCELED = 'CANCELED',
  SKIPPED = 'SKIPPED',
}

export enum DeliveryStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
}

@Entity('executions')
export class Execution {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'automation_id', type: 'uuid', nullable: true })
  automationId: string | null;

  @ManyToOne(() => Automation, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation: Automation | null;

  @Column({ name: 'playground_config', type: 'jsonb', nullable: true })
  playgroundConfig: PlaygroundExecutionConfig | null;

  @Column({ name: 'trigger_type', type: 'enum', enum: TriggerType })
  triggerType: TriggerType;

  @Column({ name: 'triggered_by', type: 'varchar', length: 180, nullable: true })
  triggeredBy: string | null;

  @Column({ type: 'enum', enum: ExecutionStatus, default: ExecutionStatus.QUEUED })
  status: ExecutionStatus;

  @Column({ name: 'input_args', type: 'jsonb', default: () => "'{}'" })
  inputArgs: Record<string, unknown>;

  @Column({ name: 'ai_provider_used', type: 'varchar', length: 100, nullable: true })
  aiProviderUsed: string | null;

  @Column({ name: 'ai_model_used', type: 'varchar', length: 120, nullable: true })
  aiModelUsed: string | null;

  @Column({ name: 'raw_logs', type: 'text', default: '' })
  rawLogs: string;

  @Column({ name: 'ai_response', type: 'text', nullable: true })
  aiResponse: string | null;

  @Column({ name: 'structured_output', type: 'jsonb', nullable: true })
  structuredOutput: Record<string, unknown> | null;

  @Column({ name: 'token_usage', type: 'jsonb', nullable: true })
  tokenUsage: Record<string, unknown> | null;

  @Column({ name: 'exit_code', type: 'int', nullable: true })
  exitCode: number | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @Column({ name: 'duration_ms', type: 'int', nullable: true })
  durationMs: number | null;

  @Column({ name: 'public_artifacts_token', type: 'varchar', length: 64, unique: true, nullable: true })
  publicArtifactsToken: string | null;

  @Column({ name: 'is_resolved', type: 'boolean', default: false })
  isResolved: boolean;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Column({ name: 'resolved_by', type: 'varchar', length: 180, nullable: true })
  resolvedBy: string | null;

  @OneToMany(() => ExecutionDelivery, (delivery) => delivery.execution)
  deliveries: ExecutionDelivery[];

  @OneToMany(() => ExecutionArtifact, (artifact) => artifact.execution)
  artifacts: ExecutionArtifact[];

  @OneToMany(() => ExecutionAttachment, (attachment) => attachment.execution)
  attachments: ExecutionAttachment[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}

@Entity('execution_deliveries')
export class ExecutionDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'execution_id', type: 'uuid' })
  executionId: string;

  @ManyToOne(() => Execution, (exec) => exec.deliveries, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'execution_id' })
  execution: Execution;

  @Column({ name: 'channel_id', type: 'uuid' })
  channelId: string;

  @ManyToOne(() => NotificationChannel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'channel_id' })
  channel: NotificationChannel;

  @Column({ type: 'enum', enum: DeliveryStatus, default: DeliveryStatus.PENDING })
  status: DeliveryStatus;

  @Column({ name: 'http_status', type: 'int', nullable: true })
  httpStatus: number | null;

  @Column({ name: 'response_payload', type: 'text', nullable: true })
  responsePayload: string | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt: Date | null;
}
