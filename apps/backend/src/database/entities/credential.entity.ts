import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum CredentialType {
  SSH = 'SSH',
  POSTGRESQL = 'POSTGRESQL',
  AWS_CLI = 'AWS_CLI',
  SUPABASE_CLI = 'SUPABASE_CLI',
  GITHUB_CLI = 'GITHUB_CLI',
  UPTIME_KUMA = 'UPTIME_KUMA',
  PORTAINER = 'PORTAINER',
  N8N = 'N8N',
  DATADOG = 'DATADOG',
  GRAFANA = 'GRAFANA',
  CUSTOM_ENV = 'CUSTOM_ENV',
}

export enum CredentialTestStatus {
  UNTESTED = 'UNTESTED',
  OK = 'OK',
  ERROR = 'ERROR',
}

@Entity('credentials')
export class Credential {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 100 })
  slug: string;

  @Column({ length: 160 })
  name: string;

  @Column({ type: 'enum', enum: CredentialType })
  type: CredentialType;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  tags: string[];

  @Column({ type: 'jsonb', default: () => "'{}'" })
  metadata: Record<string, unknown>;

  @Column({ name: 'secret_encrypted', type: 'text' })
  secretEncrypted: string;

  @Column({ name: 'last_tested_at', type: 'timestamptz', nullable: true })
  lastTestedAt: Date | null;

  @Column({
    name: 'last_test_status',
    type: 'enum',
    enum: CredentialTestStatus,
    default: CredentialTestStatus.UNTESTED,
  })
  lastTestStatus: CredentialTestStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
