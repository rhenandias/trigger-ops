import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { AttachmentsModule } from '../attachments/attachments.module';
import { ChannelsModule } from '../channels/channels.module';
import {
  AiProvider,
  Automation,
  Execution,
  ExecutionArtifact,
  ExecutionAttachment,
} from '../database/entities';
import { ExecutionsController } from './executions.controller';
import { ExecutionsService } from './executions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Execution,
      ExecutionArtifact,
      ExecutionAttachment,
      AiProvider,
      Automation,
    ]),
    BullModule.registerQueue({ name: 'automation-executions' }),
    ChannelsModule,
    ArtifactsModule,
    AttachmentsModule,
  ],
  controllers: [ExecutionsController],
  providers: [ExecutionsService],
  exports: [ExecutionsService],
})
export class ExecutionsModule {}
