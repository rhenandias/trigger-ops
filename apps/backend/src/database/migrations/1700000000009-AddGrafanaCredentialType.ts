import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGrafanaCredentialType1700000000009 implements MigrationInterface {
  name = 'AddGrafanaCredentialType1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "credentials_type_enum" ADD VALUE IF NOT EXISTS 'GRAFANA'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
