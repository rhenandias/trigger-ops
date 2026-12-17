import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Attachment,
  AutomationAttachment,
  Execution,
  ExecutionAttachment,
} from '../database/entities';
import { SettingsModule } from '../settings/settings.module';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Attachment,
      AutomationAttachment,
      ExecutionAttachment,
      Execution,
    ]),
    SettingsModule,
  ],
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
