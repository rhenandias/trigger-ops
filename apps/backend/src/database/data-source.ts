import { DataSource } from 'typeorm';
import {
  AiProvider,
  ApiKey,
  AppSetting,
  Automation,
  AutomationChannel,
  AutomationCredential,
  AutomationRepository,
  CodeRepository,
  Credential,
  Execution,
  ExecutionArtifact,
  ExecutionDelivery,
  GitProvider,
  NotificationChannel,
  User,
} from './entities';

export const ALL_ENTITIES = [
  User,
  ApiKey,
  AiProvider,
  Credential,
  NotificationChannel,
  Automation,
  AutomationCredential,
  AutomationChannel,
  AutomationRepository,
  GitProvider,
  CodeRepository,
  Execution,
  ExecutionArtifact,
  ExecutionDelivery,
  AppSetting,
];

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
  username: process.env.POSTGRES_USER || 'triggerops',
  password: process.env.POSTGRES_PASSWORD || 'triggerops',
  database: process.env.POSTGRES_DB || 'trigger_ops',
  entities: ALL_ENTITIES,
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
});
