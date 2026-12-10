import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCodeRepositories1700000000006 implements MigrationInterface {
  name = 'AddCodeRepositories1700000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "git_providers_provider_type_enum" AS ENUM ('GITHUB_APP')
    `);

    await queryRunner.query(`
      CREATE TYPE "code_repositories_status_enum" AS ENUM (
        'PENDING',
        'CLONING',
        'SYNCING',
        'READY',
        'ERROR',
        'DELETING'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "automations_repository_access_mode_enum" AS ENUM (
        'NONE',
        'SELECTED',
        'ALL'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "repository_permission_enum" AS ENUM (
        'READ_ONLY',
        'READ_WRITE'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "git_providers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "provider_type" "git_providers_provider_type_enum" NOT NULL DEFAULT 'GITHUB_APP',
        "name" character varying(180) NOT NULL,
        "account_login" character varying(180),
        "account_type" character varying(60),
        "config" jsonb NOT NULL DEFAULT '{}',
        "secrets_encrypted" text NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "last_tested_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_git_providers" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "code_repositories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "git_provider_id" uuid NOT NULL,
        "external_id" character varying(120) NOT NULL,
        "full_name" character varying(255) NOT NULL,
        "owner" character varying(120) NOT NULL,
        "name" character varying(160) NOT NULL,
        "slug" character varying(180) NOT NULL,
        "default_branch" character varying(120) NOT NULL DEFAULT 'main',
        "is_private" boolean NOT NULL DEFAULT true,
        "language" character varying(100),
        "description" text NOT NULL DEFAULT '',
        "clone_url" text NOT NULL,
        "web_url" text,
        "local_path" text NOT NULL,
        "status" "code_repositories_status_enum" NOT NULL DEFAULT 'PENDING',
        "last_error" text,
        "disk_size_bytes" bigint NOT NULL DEFAULT '0',
        "last_commit_sha" character varying(64),
        "last_commit_message" character varying(255),
        "last_synced_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_code_repositories" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_code_repositories_slug" UNIQUE ("slug"),
        CONSTRAINT "UQ_code_repositories_provider_external" UNIQUE ("git_provider_id", "external_id"),
        CONSTRAINT "FK_code_repositories_git_provider" FOREIGN KEY ("git_provider_id")
          REFERENCES "git_providers"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "automations"
        ADD COLUMN "repository_access_mode" "automations_repository_access_mode_enum" NOT NULL DEFAULT 'NONE',
        ADD COLUMN "default_repository_permission" "repository_permission_enum" NOT NULL DEFAULT 'READ_ONLY'
    `);

    await queryRunner.query(`
      CREATE TABLE "automation_repositories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "automation_id" uuid NOT NULL,
        "repository_id" uuid NOT NULL,
        "permission" "repository_permission_enum" NOT NULL DEFAULT 'READ_ONLY',
        CONSTRAINT "PK_automation_repositories" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_automation_repositories_pair" UNIQUE ("automation_id", "repository_id"),
        CONSTRAINT "FK_automation_repositories_automation" FOREIGN KEY ("automation_id")
          REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_automation_repositories_repository" FOREIGN KEY ("repository_id")
          REFERENCES "code_repositories"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_repositories"`);
    await queryRunner.query(`
      ALTER TABLE "automations"
        DROP COLUMN IF EXISTS "default_repository_permission",
        DROP COLUMN IF EXISTS "repository_access_mode"
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "code_repositories"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "git_providers"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "repository_permission_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "automations_repository_access_mode_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "code_repositories_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "git_providers_provider_type_enum"`);
  }
}
