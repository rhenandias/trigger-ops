import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeepSeekApiProviderDriver1700000000011 implements MigrationInterface {
  name = 'AddDeepSeekApiProviderDriver1700000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "ai_providers_driver_enum" ADD VALUE IF NOT EXISTS 'DEEPSEEK_API'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
