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
  CLAUDE_API = 'CLAUDE_API',
  OPENAI_API = 'OPENAI_API',
  DEEPSEEK_API = 'DEEPSEEK_API',
}

export type AiProviderConnectionType = 'CLI' | 'API';

export const API_PROVIDER_DRIVERS: ReadonlySet<AiProviderDriver> = new Set([
  AiProviderDriver.GEMINI_API,
  AiProviderDriver.CLAUDE_API,
  AiProviderDriver.OPENAI_API,
  AiProviderDriver.DEEPSEEK_API,
]);

export function isApiProviderDriver(driver: AiProviderDriver): boolean {
  return API_PROVIDER_DRIVERS.has(driver);
}

export function getProviderConnectionType(driver: AiProviderDriver): AiProviderConnectionType {
  return isApiProviderDriver(driver) ? 'API' : 'CLI';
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
