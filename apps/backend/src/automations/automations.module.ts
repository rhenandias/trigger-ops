import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module';
import { CryptoModule } from '../crypto/crypto.module';
import {
  AiProvider,
  Automation,
  AutomationChannel,
  AutomationCredential,
  AutomationRepository,
  Execution,
} from '../database/entities';
import { AutomationsController } from './automations.controller';
import { AutomationsService } from './automations.service';
import { CronSchedulerService } from './cron-scheduler.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AiProvider,
      Automation,
      AutomationCredential,
      AutomationChannel,
      AutomationRepository,
      Execution,
    ]),
    BullModule.registerQueue({ name: 'automation-executions' }),
    CryptoModule,
    AttachmentsModule,
  ],
  controllers: [AutomationsController],
  providers: [AutomationsService, CronSchedulerService],
  exports: [AutomationsService, CronSchedulerService],
})
export class AutomationsModule {}
