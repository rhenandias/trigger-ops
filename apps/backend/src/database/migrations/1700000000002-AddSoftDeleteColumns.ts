import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSoftDeleteColumns1700000000002 implements MigrationInterface {
  name = 'AddSoftDeleteColumns1700000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "action_cards"
      ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz
    `);
    await queryRunner.query(`
      ALTER TABLE "credentials"
      ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz
    `);
    await queryRunner.query(`
      ALTER TABLE "notification_channels"
      ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz
    `);
    await queryRunner.query(`
      ALTER TABLE "executions"
      ADD COLUMN IF NOT EXISTS "deleted_at" timestamptz
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "executions" DROP COLUMN IF EXISTS "deleted_at"`);
    await queryRunner.query(`ALTER TABLE "notification_channels" DROP COLUMN IF EXISTS "deleted_at"`);
    await queryRunner.query(`ALTER TABLE "credentials" DROP COLUMN IF EXISTS "deleted_at"`);
    await queryRunner.query(`ALTER TABLE "action_cards" DROP COLUMN IF EXISTS "deleted_at"`);
  }
}
