import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Automation } from './automation.entity';
import { Execution } from './execution.entity';

@Entity('execution_artifacts')
export class ExecutionArtifact {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_execution_artifacts_execution_id')
  @Column({ name: 'execution_id', type: 'uuid' })
  executionId: string;

  @ManyToOne(() => Execution, (exec) => exec.artifacts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'execution_id' })
  execution: Execution;

  @Index('IDX_execution_artifacts_automation_id')
  @Column({ name: 'automation_id', type: 'uuid', nullable: true })
  automationId: string | null;

  @ManyToOne(() => Automation, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation: Automation | null;

  @Column({ length: 180 })
  filename: string;

  @Column({ length: 240 })
  title: string;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ name: 'storage_path', type: 'varchar', length: 512, nullable: true })
  storagePath: string | null;

  @Column({ name: 'is_binary', type: 'boolean', default: false })
  isBinary: boolean;

  @Column({ name: 'mime_type', length: 80, default: 'text/markdown' })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int', default: 0 })
  sizeBytes: number;

  @Index('IDX_execution_artifacts_is_public')
  @Column({ name: 'is_public', default: false })
  isPublic: boolean;

  @Column({ name: 'public_token', type: 'varchar', length: 64, unique: true })
  publicToken: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
