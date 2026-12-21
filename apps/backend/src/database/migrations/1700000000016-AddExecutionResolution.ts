import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExecutionResolution1700000000016 implements MigrationInterface {
  name = 'AddExecutionResolution1700000000016';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "executions"
      ADD COLUMN IF NOT EXISTS "is_resolved" boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "resolved_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS "resolved_by" character varying(180)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_executions_is_resolved" ON "executions" ("is_resolved")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_executions_is_resolved"`);
    await queryRunner.query(`
      ALTER TABLE "executions"
      DROP COLUMN IF EXISTS "resolved_by",
      DROP COLUMN IF EXISTS "resolved_at",
      DROP COLUMN IF EXISTS "is_resolved"
    `);
  }
}
