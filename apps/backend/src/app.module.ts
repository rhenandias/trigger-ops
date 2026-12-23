import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiProvidersModule } from './ai-providers/ai-providers.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { ArtifactsModule } from './artifacts/artifacts.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { AuthModule } from './auth/auth.module';
import { AutomationsModule } from './automations/automations.module';
import { ChannelsModule } from './channels/channels.module';
import { CredentialsModule } from './credentials/credentials.module';
import { CryptoModule } from './crypto/crypto.module';
import { ALL_ENTITIES } from './database/data-source';
import { InitialSchema1700000000000 } from './database/migrations/1700000000000-InitialSchema';
import { AddAppSettings1700000000001 } from './database/migrations/1700000000001-AddAppSettings';
import { AddSoftDeleteColumns1700000000002 } from './database/migrations/1700000000002-AddSoftDeleteColumns';
import { RenameCardsToAutomations1700000000003 } from './database/migrations/1700000000003-RenameCardsToAutomations';
import { AddPortainerCredentialType1700000000004 } from './database/migrations/1700000000004-AddPortainerCredentialType';
import { AddSmtpChannelType1700000000005 } from './database/migrations/1700000000005-AddSmtpChannelType';
import { AddCodeRepositories1700000000006 } from './database/migrations/1700000000006-AddCodeRepositories';
import { AddExecutionArtifacts1700000000007 } from './database/migrations/1700000000007-AddExecutionArtifacts';
import { AddN8nAndDatadogCredentialTypes1700000000008 } from './database/migrations/1700000000008-AddN8nAndDatadogCredentialTypes';
import { AddGrafanaCredentialType1700000000009 } from './database/migrations/1700000000009-AddGrafanaCredentialType';
import { AddClaudeApiProviderDriver1700000000010 } from './database/migrations/1700000000010-AddClaudeApiProviderDriver';
import { AddDeepSeekApiProviderDriver1700000000011 } from './database/migrations/1700000000011-AddDeepSeekApiProviderDriver';
import { AddPlaygroundExecutions1700000000012 } from './database/migrations/1700000000012-AddPlaygroundExecutions';
import { AddPostgresqlCredentialType1700000000013 } from './database/migrations/1700000000013-AddPostgresqlCredentialType';
import { AddArtifactContainerStorage1700000000014 } from './database/migrations/1700000000014-AddArtifactContainerStorage';
import { AddAttachments1700000000015 } from './database/migrations/1700000000015-AddAttachments';
import { AddExecutionResolution1700000000016 } from './database/migrations/1700000000016-AddExecutionResolution';
import { AddWebhookAutoResolveSkipped1700000000017 } from './database/migrations/1700000000017-AddWebhookAutoResolveSkipped';
import { AddAutoResolveOnSuccess1700000000018 } from './database/migrations/1700000000018-AddAutoResolveOnSuccess';
import { ExecutionsModule } from './executions/executions.module';
import { HealthModule } from './health/health.module';
import { RepositoriesModule } from './repositories/repositories.module';
import { SettingsModule } from './settings/settings.module';
import { UsersModule } from './users/users.module';
import { WebhooksModule } from './webhooks/webhooks.module';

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
        migrations: [
          InitialSchema1700000000000,
          AddAppSettings1700000000001,
          AddSoftDeleteColumns1700000000002,
          RenameCardsToAutomations1700000000003,
          AddPortainerCredentialType1700000000004,
          AddSmtpChannelType1700000000005,
          AddCodeRepositories1700000000006,
          AddExecutionArtifacts1700000000007,
          AddN8nAndDatadogCredentialTypes1700000000008,
          AddGrafanaCredentialType1700000000009,
          AddClaudeApiProviderDriver1700000000010,
          AddDeepSeekApiProviderDriver1700000000011,
          AddPlaygroundExecutions1700000000012,
          AddPostgresqlCredentialType1700000000013,
          AddArtifactContainerStorage1700000000014,
          AddAttachments1700000000015,
          AddExecutionResolution1700000000016,
          AddWebhookAutoResolveSkipped1700000000017,
          AddAutoResolveOnSuccess1700000000018,
        ],
        migrationsRun: true,
        synchronize: false,
      }),
    }),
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
    CryptoModule,
    AuthModule,
    ApiKeysModule,
    UsersModule,
    CredentialsModule,
    ChannelsModule,
    AiProvidersModule,
    AutomationsModule,
    RepositoriesModule,
    ExecutionsModule,
    ArtifactsModule,
    AttachmentsModule,
    WebhooksModule,
    SettingsModule,
    HealthModule,
  ],
})
export class AppModule {}
