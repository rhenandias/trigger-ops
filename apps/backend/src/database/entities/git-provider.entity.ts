import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CodeRepository } from './code-repository.entity';

export enum GitProviderType {
  GITHUB_APP = 'GITHUB_APP',
  // Futuros provedores compatíveis com instalação de apps:
  // GITLAB_APP = 'GITLAB_APP',
  // BITBUCKET_APP = 'BITBUCKET_APP',
}

@Entity('git_providers')
export class GitProvider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'provider_type',
    type: 'enum',
    enum: GitProviderType,
    enumName: 'git_providers_provider_type_enum',
    default: GitProviderType.GITHUB_APP,
  })
  providerType: GitProviderType;

  @Column({ length: 180 })
  name: string;

  @Column({ name: 'account_login', type: 'varchar', length: 180, nullable: true })
  accountLogin: string | null;

  @Column({ name: 'account_type', type: 'varchar', length: 60, nullable: true })
  accountType: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  config: Record<string, unknown>;

  @Column({ name: 'secrets_encrypted', type: 'text' })
  secretsEncrypted: string;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ name: 'last_tested_at', type: 'timestamptz', nullable: true })
  lastTestedAt: Date | null;

  @OneToMany(() => CodeRepository, (repo) => repo.gitProvider)
  repositories: CodeRepository[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
