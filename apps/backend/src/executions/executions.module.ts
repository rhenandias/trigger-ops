import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChannelsModule } from '../channels/channels.module';
import { AiProvider, Execution, ExecutionArtifact } from '../database/entities';
import { ExecutionsController } from './executions.controller';
import { ExecutionsService } from './executions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Execution, ExecutionArtifact, AiProvider]),
    BullModule.registerQueue({ name: 'automation-executions' }),
    ChannelsModule,
  ],
  controllers: [ExecutionsController],
  providers: [ExecutionsService],
  exports: [ExecutionsService],
})
export class ExecutionsModule {}
