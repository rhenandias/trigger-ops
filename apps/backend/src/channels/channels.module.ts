import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CryptoModule } from '../crypto/crypto.module';
import {
  Execution,
  ExecutionArtifact,
  ExecutionDelivery,
  NotificationChannel,
} from '../database/entities';
import { ChannelsController } from './channels.controller';
import { ChannelsService } from './channels.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NotificationChannel,
      ExecutionDelivery,
      Execution,
      ExecutionArtifact,
    ]),
    CryptoModule,
  ],
  controllers: [ChannelsController],
  providers: [ChannelsService],
  exports: [ChannelsService],
})
export class ChannelsModule {}
