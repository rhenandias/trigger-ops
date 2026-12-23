import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAutoResolveOnSuccess1700000000018 implements MigrationInterface {
  name = 'AddAutoResolveOnSuccess1700000000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "automations"
      ADD COLUMN IF NOT EXISTS "auto_resolve_on_success" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "automations"
      DROP COLUMN IF EXISTS "auto_resolve_on_success"
    `);
  }
}
