import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { GitProvider } from './git-provider.entity';

export enum CodeRepositoryStatus {
  PENDING = 'PENDING',
  CLONING = 'CLONING',
  SYNCING = 'SYNCING',
  READY = 'READY',
  ERROR = 'ERROR',
  DELETING = 'DELETING',
}

@Entity('code_repositories')
@Index('UQ_code_repositories_provider_external', ['gitProviderId', 'externalId'], { unique: true })
export class CodeRepository {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'git_provider_id', type: 'uuid' })
  gitProviderId: string;

  @ManyToOne(() => GitProvider, (provider) => provider.repositories, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'git_provider_id' })
  gitProvider: GitProvider;

  @Column({ name: 'external_id', length: 120 })
  externalId: string;

  @Column({ name: 'full_name', length: 255 })
  fullName: string;

  @Column({ length: 120 })
  owner: string;

  @Column({ length: 160 })
  name: string;

  @Column({ unique: true, length: 180 })
  slug: string;

  @Column({ name: 'default_branch', length: 120, default: 'main' })
  defaultBranch: string;

  @Column({ name: 'is_private', default: true })
  isPrivate: boolean;

  @Column({ type: 'varchar', length: 100, nullable: true })
  language: string | null;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ name: 'clone_url', type: 'text' })
  cloneUrl: string;

  @Column({ name: 'web_url', type: 'text', nullable: true })
  webUrl: string | null;

  @Column({ name: 'local_path', type: 'text' })
  localPath: string;

  @Column({
    type: 'enum',
    enum: CodeRepositoryStatus,
    enumName: 'code_repositories_status_enum',
    default: CodeRepositoryStatus.PENDING,
  })
  status: CodeRepositoryStatus;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError: string | null;

  @Column({ name: 'disk_size_bytes', type: 'bigint', default: '0' })
  diskSizeBytes: string;

  @Column({ name: 'last_commit_sha', type: 'varchar', length: 64, nullable: true })
  lastCommitSha: string | null;

  @Column({ name: 'last_commit_message', type: 'varchar', length: 255, nullable: true })
  lastCommitMessage: string | null;

  @Column({ name: 'last_synced_at', type: 'timestamptz', nullable: true })
  lastSyncedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
