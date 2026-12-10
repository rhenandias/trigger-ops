import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSmtpChannelType1700000000005 implements MigrationInterface {
  name = 'AddSmtpChannelType1700000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "notification_channels_type_enum" ADD VALUE IF NOT EXISTS 'SMTP'`,
    );
  }

  public async down(): Promise<void> {
    // PostgreSQL não suporta remover valores individuais de um enum diretamente
  }
}
