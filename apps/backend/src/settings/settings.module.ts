import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AppSetting,
  Attachment,
  CodeRepository,
  Credential,
  NotificationChannel,
} from '../database/entities';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AppSetting,
      Credential,
      NotificationChannel,
      CodeRepository,
      Attachment,
    ]),
  ],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
