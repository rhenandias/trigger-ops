import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameCardsToAutomations1700000000003 implements MigrationInterface {
  name = 'RenameCardsToAutomations1700000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "action_cards" RENAME TO "automations"`);
    await queryRunner.query(`ALTER TABLE "card_credentials" RENAME TO "automation_credentials"`);
    await queryRunner.query(`ALTER TABLE "card_channels" RENAME TO "automation_channels"`);

    await queryRunner.query(
      `ALTER TABLE "automation_credentials" RENAME COLUMN "card_id" TO "automation_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "automation_channels" RENAME COLUMN "card_id" TO "automation_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "executions" RENAME COLUMN "card_id" TO "automation_id"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "executions" RENAME COLUMN "automation_id" TO "card_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "automation_channels" RENAME COLUMN "automation_id" TO "card_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "automation_credentials" RENAME COLUMN "automation_id" TO "card_id"`,
    );

    await queryRunner.query(`ALTER TABLE "automation_channels" RENAME TO "card_channels"`);
    await queryRunner.query(`ALTER TABLE "automation_credentials" RENAME TO "card_credentials"`);
    await queryRunner.query(`ALTER TABLE "automations" RENAME TO "action_cards"`);
  }
}
