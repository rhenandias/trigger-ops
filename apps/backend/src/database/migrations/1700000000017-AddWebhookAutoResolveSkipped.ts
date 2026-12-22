import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWebhookAutoResolveSkipped1700000000017 implements MigrationInterface {
  name = 'AddWebhookAutoResolveSkipped1700000000017';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "automations"
      ADD COLUMN IF NOT EXISTS "webhook_auto_resolve_skipped" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "automations"
      DROP COLUMN IF EXISTS "webhook_auto_resolve_skipped"
    `);
  }
}
