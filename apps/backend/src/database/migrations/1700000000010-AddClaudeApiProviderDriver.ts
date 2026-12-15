import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClaudeApiProviderDriver1700000000010 implements MigrationInterface {
  name = 'AddClaudeApiProviderDriver1700000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "ai_providers_driver_enum" ADD VALUE IF NOT EXISTS 'CLAUDE_API'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
