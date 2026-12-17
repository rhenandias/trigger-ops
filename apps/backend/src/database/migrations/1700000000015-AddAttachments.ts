import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAttachments1700000000015 implements MigrationInterface {
  name = 'AddAttachments1700000000015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "attachments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "filename" character varying(240) NOT NULL,
        "storage_path" character varying(512),
        "mime_type" character varying(120) NOT NULL DEFAULT 'application/octet-stream',
        "extension" character varying(24) NOT NULL DEFAULT '.txt',
        "size_bytes" integer NOT NULL DEFAULT 0,
        "sha256" character varying(64),
        "is_binary" boolean NOT NULL DEFAULT false,
        "scope" character varying(24) NOT NULL DEFAULT 'EXECUTION',
        "ephemeral_purged_at" TIMESTAMP WITH TIME ZONE,
        "uploaded_by" character varying(180),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_attachments_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_attachments_scope" ON "attachments" ("scope")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "automation_attachments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "automation_id" uuid NOT NULL,
        "attachment_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_automation_attachments_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_automation_attachments_pair" UNIQUE ("automation_id", "attachment_id"),
        CONSTRAINT "FK_automation_attachments_automation" FOREIGN KEY ("automation_id") REFERENCES "automations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_automation_attachments_attachment" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automation_attachments_automation_id" ON "automation_attachments" ("automation_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automation_attachments_attachment_id" ON "automation_attachments" ("attachment_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "execution_attachments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "execution_id" uuid NOT NULL,
        "attachment_id" uuid NOT NULL,
        "origin" character varying(24) NOT NULL DEFAULT 'ADHOC',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_execution_attachments_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_execution_attachments_pair" UNIQUE ("execution_id", "attachment_id"),
        CONSTRAINT "FK_execution_attachments_execution" FOREIGN KEY ("execution_id") REFERENCES "executions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_execution_attachments_attachment" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_execution_attachments_execution_id" ON "execution_attachments" ("execution_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_execution_attachments_attachment_id" ON "execution_attachments" ("attachment_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "execution_attachments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_attachments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "attachments"`);
  }
}
