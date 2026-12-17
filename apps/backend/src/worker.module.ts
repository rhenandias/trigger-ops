import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiProvidersModule } from './ai-providers/ai-providers.module';
import { ArtifactsModule } from './artifacts/artifacts.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { ChannelsModule } from './channels/channels.module';
import { CredentialsModule } from './credentials/credentials.module';
import { CryptoModule } from './crypto/crypto.module';
import { ALL_ENTITIES } from './database/data-source';
import { AiProvider, Automation, CodeRepository, Credential, Execution, GitProvider, NotificationChannel } from './database/entities';
import { ExecutionProcessor } from './executions/execution.processor';
import { RepositoriesModule } from './repositories/repositories.module';
import { REPOSITORY_OPS_QUEUE } from './repositories/repositories.service';
import { RepositoryOpsProcessor } from './repositories/repository-ops.processor';
import { SettingsModule } from './settings/settings.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('POSTGRES_HOST', 'postgres'),
        port: parseInt(config.get<string>('POSTGRES_PORT', '5432'), 10),
        username: config.get<string>('POSTGRES_USER', 'triggerops'),
        password: config.get<string>('POSTGRES_PASSWORD', 'triggerops'),
        database: config.get<string>('POSTGRES_DB', 'trigger_ops'),
        entities: ALL_ENTITIES,
        synchronize: false,
      }),
    }),
    TypeOrmModule.forFeature([
      Execution,
      Automation,
      AiProvider,
      Credential,
      CodeRepository,
      GitProvider,
      NotificationChannel,
    ]),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', 'redis'),
          port: parseInt(config.get<string>('REDIS_PORT', '6379'), 10),
          password: config.get<string>('REDIS_PASSWORD') || undefined,
        },
      }),
    }),
    BullModule.registerQueue(
      { name: 'automation-executions' },
      { name: REPOSITORY_OPS_QUEUE },
    ),
    CryptoModule,
    CredentialsModule,
    ChannelsModule,
    AiProvidersModule,
    ArtifactsModule,
    AttachmentsModule,
    RepositoriesModule,
    SettingsModule,
  ],
  providers: [ExecutionProcessor, RepositoryOpsProcessor],
})
export class WorkerModule {}
