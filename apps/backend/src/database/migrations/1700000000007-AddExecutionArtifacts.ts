import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExecutionArtifacts1700000000007 implements MigrationInterface {
  name = 'AddExecutionArtifacts1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "automations"
        ADD COLUMN "artifacts_enabled" boolean NOT NULL DEFAULT false,
        ADD COLUMN "artifacts_public_by_default" boolean NOT NULL DEFAULT false
    `);

    await queryRunner.query(`
      ALTER TABLE "executions"
        ADD COLUMN "public_artifacts_token" character varying(64),
        ADD CONSTRAINT "UQ_executions_public_artifacts_token" UNIQUE ("public_artifacts_token")
    `);

    await queryRunner.query(`
      CREATE TABLE "execution_artifacts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "execution_id" uuid NOT NULL,
        "automation_id" uuid NOT NULL,
        "filename" character varying(180) NOT NULL,
        "title" character varying(240) NOT NULL,
        "summary" text,
        "content" text NOT NULL,
        "mime_type" character varying(80) NOT NULL DEFAULT 'text/markdown',
        "size_bytes" integer NOT NULL DEFAULT 0,
        "is_public" boolean NOT NULL DEFAULT false,
        "public_token" character varying(64) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_execution_artifacts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_execution_artifacts_public_token" UNIQUE ("public_token"),
        CONSTRAINT "FK_execution_artifacts_execution" FOREIGN KEY ("execution_id")
          REFERENCES "executions"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_execution_artifacts_automation" FOREIGN KEY ("automation_id")
          REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_execution_artifacts_execution_id" ON "execution_artifacts" ("execution_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_execution_artifacts_automation_id" ON "execution_artifacts" ("automation_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_execution_artifacts_is_public" ON "execution_artifacts" ("is_public")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_execution_artifacts_is_public"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_execution_artifacts_automation_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_execution_artifacts_execution_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "execution_artifacts"`);
    await queryRunner.query(`
      ALTER TABLE "executions"
        DROP CONSTRAINT IF EXISTS "UQ_executions_public_artifacts_token",
        DROP COLUMN IF EXISTS "public_artifacts_token"
    `);
    await queryRunner.query(`
      ALTER TABLE "automations"
        DROP COLUMN IF EXISTS "artifacts_public_by_default",
        DROP COLUMN IF EXISTS "artifacts_enabled"
    `);
  }
}
