import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddN8nAndDatadogCredentialTypes1700000000008 implements MigrationInterface {
  name = 'AddN8nAndDatadogCredentialTypes1700000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "credentials_type_enum" ADD VALUE IF NOT EXISTS 'N8N'`,
    );
    await queryRunner.query(
      `ALTER TYPE "credentials_type_enum" ADD VALUE IF NOT EXISTS 'DATADOG'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
