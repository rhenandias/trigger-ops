import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPostgresqlCredentialType1700000000013 implements MigrationInterface {
  name = 'AddPostgresqlCredentialType1700000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "credentials_type_enum" ADD VALUE IF NOT EXISTS 'POSTGRESQL'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
