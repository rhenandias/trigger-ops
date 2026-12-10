import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(`
      CREATE TYPE "users_role_enum" AS ENUM ('ADMIN', 'OPERATOR', 'VIEWER');
      CREATE TYPE "ai_providers_driver_enum" AS ENUM ('AGY_CLI', 'CLAUDE_CLI', 'CODEX_CLI', 'GEMINI_API', 'OPENAI_API');
      CREATE TYPE "credentials_type_enum" AS ENUM ('SSH', 'AWS_CLI', 'SUPABASE_CLI', 'GITHUB_CLI', 'UPTIME_KUMA', 'CUSTOM_ENV');
      CREATE TYPE "credentials_last_test_status_enum" AS ENUM ('UNTESTED', 'OK', 'ERROR');
      CREATE TYPE "notification_channels_type_enum" AS ENUM ('MS_TEAMS', 'GENERIC_WEBHOOK');
      CREATE TYPE "action_cards_execution_mode_enum" AS ENUM ('SCRIPT_ONLY', 'AI_PROMPT', 'HYBRID_SCRIPT_THEN_AI');
      CREATE TYPE "card_channels_condition_enum" AS ENUM ('ALWAYS', 'ON_ALERT', 'ON_FAILURE', 'ON_SUCCESS');
      CREATE TYPE "executions_trigger_type_enum" AS ENUM ('MANUAL', 'CRON', 'WEBHOOK', 'API');
      CREATE TYPE "executions_status_enum" AS ENUM ('QUEUED', 'RUNNING', 'SUCCESS', 'ALERT', 'FAILED', 'CANCELED', 'SKIPPED');
      CREATE TYPE "execution_deliveries_status_enum" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');
    `);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "email" varchar(255) NOT NULL,
        "name" varchar(160) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "role" "users_role_enum" NOT NULL DEFAULT 'ADMIN',
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "api_keys" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "name" varchar(120) NOT NULL,
        "key_prefix" varchar(32) NOT NULL,
        "key_hash" varchar(128) NOT NULL,
        "scopes" text[] NOT NULL DEFAULT '{}',
        "last_used_at" timestamptz,
        "expires_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_api_keys" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_api_keys_hash" UNIQUE ("key_hash"),
        CONSTRAINT "FK_api_keys_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "ai_providers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "slug" varchar(80) NOT NULL,
        "name" varchar(120) NOT NULL,
        "driver" "ai_providers_driver_enum" NOT NULL,
        "is_enabled" boolean NOT NULL DEFAULT true,
        "default_model" varchar(120),
        "available_models" jsonb NOT NULL DEFAULT '[]',
        "config_encrypted" text,
        "settings" jsonb NOT NULL DEFAULT '{}',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_providers" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_ai_providers_slug" UNIQUE ("slug")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "credentials" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "slug" varchar(100) NOT NULL,
        "name" varchar(160) NOT NULL,
        "type" "credentials_type_enum" NOT NULL,
        "tags" text[] NOT NULL DEFAULT '{}',
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "secret_encrypted" text NOT NULL,
        "last_tested_at" timestamptz,
        "last_test_status" "credentials_last_test_status_enum" NOT NULL DEFAULT 'UNTESTED',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_credentials" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_credentials_slug" UNIQUE ("slug")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "notification_channels" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "slug" varchar(100) NOT NULL,
        "name" varchar(160) NOT NULL,
        "type" "notification_channels_type_enum" NOT NULL,
        "is_enabled" boolean NOT NULL DEFAULT true,
        "config_encrypted" text NOT NULL,
        "template_config" jsonb NOT NULL DEFAULT '{}',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notification_channels" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_notification_channels_slug" UNIQUE ("slug")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "action_cards" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "slug" varchar(120) NOT NULL,
        "name" varchar(180) NOT NULL,
        "category" varchar(80) NOT NULL DEFAULT 'Geral',
        "description" text NOT NULL DEFAULT '',
        "is_enabled" boolean NOT NULL DEFAULT true,
        "execution_mode" "action_cards_execution_mode_enum" NOT NULL DEFAULT 'AI_PROMPT',
        "script_content" text,
        "prompt_template" text,
        "args_schema" jsonb NOT NULL DEFAULT '[]',
        "timeout_sec" int NOT NULL DEFAULT 300,
        "ai_provider_id" uuid,
        "ai_model" varchar(120),
        "ai_options" jsonb NOT NULL DEFAULT '{}',
        "allow_manual" boolean NOT NULL DEFAULT true,
        "cron_enabled" boolean NOT NULL DEFAULT false,
        "cron_expression" varchar(100),
        "cron_timezone" varchar(80) NOT NULL DEFAULT 'America/Sao_Paulo',
        "webhook_enabled" boolean NOT NULL DEFAULT false,
        "webhook_slug" varchar(120),
        "webhook_secret_encrypted" text,
        "webhook_filter_expr" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_action_cards" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_action_cards_slug" UNIQUE ("slug"),
        CONSTRAINT "UQ_action_cards_webhook_slug" UNIQUE ("webhook_slug"),
        CONSTRAINT "FK_action_cards_ai_provider" FOREIGN KEY ("ai_provider_id") REFERENCES "ai_providers"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "card_credentials" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "card_id" uuid NOT NULL,
        "credential_id" uuid,
        "tag_filter" varchar(80),
        "alias" varchar(80),
        CONSTRAINT "PK_card_credentials" PRIMARY KEY ("id"),
        CONSTRAINT "FK_card_credentials_card" FOREIGN KEY ("card_id") REFERENCES "action_cards"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_card_credentials_cred" FOREIGN KEY ("credential_id") REFERENCES "credentials"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "card_channels" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "card_id" uuid NOT NULL,
        "channel_id" uuid NOT NULL,
        "condition" "card_channels_condition_enum" NOT NULL DEFAULT 'ALWAYS',
        CONSTRAINT "PK_card_channels" PRIMARY KEY ("id"),
        CONSTRAINT "FK_card_channels_card" FOREIGN KEY ("card_id") REFERENCES "action_cards"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_card_channels_channel" FOREIGN KEY ("channel_id") REFERENCES "notification_channels"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "executions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "card_id" uuid NOT NULL,
        "trigger_type" "executions_trigger_type_enum" NOT NULL,
        "triggered_by" varchar(180),
        "status" "executions_status_enum" NOT NULL DEFAULT 'QUEUED',
        "input_args" jsonb NOT NULL DEFAULT '{}',
        "ai_provider_used" varchar(100),
        "ai_model_used" varchar(120),
        "raw_logs" text NOT NULL DEFAULT '',
        "ai_response" text,
        "structured_output" jsonb,
        "token_usage" jsonb,
        "exit_code" int,
        "started_at" timestamptz,
        "finished_at" timestamptz,
        "duration_ms" int,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_executions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_executions_card" FOREIGN KEY ("card_id") REFERENCES "action_cards"("id") ON DELETE CASCADE
      );
      CREATE INDEX "IDX_executions_card_created" ON "executions" ("card_id", "created_at" DESC);
      CREATE INDEX "IDX_executions_status" ON "executions" ("status");
    `);

    await queryRunner.query(`
      CREATE TABLE "execution_deliveries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "execution_id" uuid NOT NULL,
        "channel_id" uuid NOT NULL,
        "status" "execution_deliveries_status_enum" NOT NULL DEFAULT 'PENDING',
        "http_status" int,
        "response_payload" text,
        "error_message" text,
        "sent_at" timestamptz,
        CONSTRAINT "PK_execution_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "FK_execution_deliveries_execution" FOREIGN KEY ("execution_id") REFERENCES "executions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_execution_deliveries_channel" FOREIGN KEY ("channel_id") REFERENCES "notification_channels"("id") ON DELETE CASCADE
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "execution_deliveries"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "executions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "card_channels"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "card_credentials"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "action_cards"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notification_channels"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "credentials"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_providers"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "api_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "execution_deliveries_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "executions_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "executions_trigger_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "card_channels_condition_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "action_cards_execution_mode_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "notification_channels_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "credentials_last_test_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "credentials_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ai_providers_driver_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_role_enum"`);
  }
}
