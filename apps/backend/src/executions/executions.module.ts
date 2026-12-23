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
  ExecutionDelivery,
} from '../database/entities';
import { ExecutionMetricsService } from './execution-metrics.service';
import { ExecutionsController } from './executions.controller';
import { ExecutionsService } from './executions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Execution,
      ExecutionArtifact,
      ExecutionAttachment,
      ExecutionDelivery,
      AiProvider,
      Automation,
    ]),
    BullModule.registerQueue({ name: 'automation-executions' }),
    ChannelsModule,
    ArtifactsModule,
    AttachmentsModule,
  ],
  controllers: [ExecutionsController],
  providers: [ExecutionsService, ExecutionMetricsService],
  exports: [ExecutionsService, ExecutionMetricsService],
})
export class ExecutionsModule {}
