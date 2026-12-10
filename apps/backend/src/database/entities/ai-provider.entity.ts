import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AiProviderDriver {
  AGY_CLI = 'AGY_CLI',
  CLAUDE_CLI = 'CLAUDE_CLI',
  CODEX_CLI = 'CODEX_CLI',
  GEMINI_API = 'GEMINI_API',
  OPENAI_API = 'OPENAI_API',
}

@Entity('ai_providers')
export class AiProvider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 80 })
  slug: string;

  @Column({ length: 120 })
  name: string;

  @Column({ type: 'enum', enum: AiProviderDriver })
  driver: AiProviderDriver;

  @Column({ name: 'is_enabled', default: true })
  isEnabled: boolean;

  @Column({ name: 'default_model', type: 'varchar', length: 120, nullable: true })
  defaultModel: string | null;

  @Column({ name: 'available_models', type: 'jsonb', default: () => "'[]'" })
  availableModels: string[];

  @Column({ name: 'config_encrypted', type: 'text', nullable: true })
  configEncrypted: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  settings: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
