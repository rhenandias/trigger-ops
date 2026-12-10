import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPortainerCredentialType1700000000004 implements MigrationInterface {
  name = 'AddPortainerCredentialType1700000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "credentials_type_enum" ADD VALUE IF NOT EXISTS 'PORTAINER'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
