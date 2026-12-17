import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddArtifactContainerStorage1700000000014 implements MigrationInterface {
  name = 'AddArtifactContainerStorage1700000000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" ALTER COLUMN "content" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" ADD COLUMN IF NOT EXISTS "storage_path" character varying(512)`,
    );
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" ADD COLUMN IF NOT EXISTS "is_binary" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "execution_artifacts" SET "content" = '' WHERE "content" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" ALTER COLUMN "content" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" DROP COLUMN IF EXISTS "is_binary"`,
    );
    await queryRunner.query(
      `ALTER TABLE "execution_artifacts" DROP COLUMN IF EXISTS "storage_path"`,
    );
  }
}
