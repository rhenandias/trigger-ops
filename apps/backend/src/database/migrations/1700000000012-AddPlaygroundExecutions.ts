import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPlaygroundExecutions1700000000012 implements MigrationInterface {
  name = 'AddPlaygroundExecutions1700000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "executions_trigger_type_enum" ADD VALUE IF NOT EXISTS 'PLAYGROUND'`,
    );
    await queryRunner.query(
      `ALTER TABLE "executions" ALTER COLUMN "automation_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "executions" ADD COLUMN IF NOT EXISTS "playground_config" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" ALTER COLUMN "automation_id" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "executions" DROP COLUMN IF EXISTS "playground_config"`,
    );
    // Nota: não restauramos NOT NULL automaticamente para evitar falhas caso já existam execuções de playground
  }
}
