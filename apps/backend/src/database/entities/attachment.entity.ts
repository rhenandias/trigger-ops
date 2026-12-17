import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Automation } from './automation.entity';
import { Execution } from './execution.entity';

export enum AttachmentScope {
  AUTOMATION = 'AUTOMATION',
  EXECUTION = 'EXECUTION',
}

export enum ExecutionAttachmentOrigin {
  AUTOMATION = 'AUTOMATION',
  ADHOC = 'ADHOC',
}

@Entity('attachments')
export class Attachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 240 })
  filename: string;

  @Column({ name: 'storage_path', type: 'varchar', length: 512, nullable: true })
  storagePath: string | null;

  @Column({ name: 'mime_type', length: 120, default: 'application/octet-stream' })
  mimeType: string;

  @Column({ length: 24, default: '.txt' })
  extension: string;

  @Column({ name: 'size_bytes', type: 'int', default: 0 })
  sizeBytes: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  sha256: string | null;

  @Column({ name: 'is_binary', type: 'boolean', default: false })
  isBinary: boolean;

  @Index('IDX_attachments_scope')
  @Column({
    type: 'varchar',
    length: 24,
    default: AttachmentScope.EXECUTION,
  })
  scope: AttachmentScope;

  @Column({ name: 'ephemeral_purged_at', type: 'timestamptz', nullable: true })
  ephemeralPurgedAt: Date | null;

  @Column({ name: 'uploaded_by', type: 'varchar', length: 180, nullable: true })
  uploadedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}

@Entity('automation_attachments')
@Unique('UQ_automation_attachments_pair', ['automationId', 'attachmentId'])
export class AutomationAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_automation_attachments_automation_id')
  @Column({ name: 'automation_id', type: 'uuid' })
  automationId: string;

  @ManyToOne(() => Automation, (automation) => automation.attachments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation: Automation;

  @Index('IDX_automation_attachments_attachment_id')
  @Column({ name: 'attachment_id', type: 'uuid' })
  attachmentId: string;

  @ManyToOne(() => Attachment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'attachment_id' })
  attachment: Attachment;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('execution_attachments')
@Unique('UQ_execution_attachments_pair', ['executionId', 'attachmentId'])
export class ExecutionAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_execution_attachments_execution_id')
  @Column({ name: 'execution_id', type: 'uuid' })
  executionId: string;

  @ManyToOne(() => Execution, (execution) => execution.attachments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'execution_id' })
  execution: Execution;

  @Index('IDX_execution_attachments_attachment_id')
  @Column({ name: 'attachment_id', type: 'uuid' })
  attachmentId: string;

  @ManyToOne(() => Attachment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'attachment_id' })
  attachment: Attachment;

  @Column({
    type: 'varchar',
    length: 24,
    default: ExecutionAttachmentOrigin.ADHOC,
  })
  origin: ExecutionAttachmentOrigin;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
