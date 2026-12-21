import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CodeRepository, GitProvider } from '../database/entities';
import { GitHubAppDriver } from './drivers/github-app.driver';
import { GitRunnerService } from './git-runner.service';
import { RepositoriesController } from './repositories.controller';
import { RepositoryMetricsService } from './repository-metrics.service';
import { REPOSITORY_OPS_QUEUE, RepositoriesService } from './repositories.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([GitProvider, CodeRepository]),
    BullModule.registerQueue({ name: REPOSITORY_OPS_QUEUE }),
  ],
  controllers: [RepositoriesController],
  providers: [
    GitHubAppDriver,
    GitRunnerService,
    RepositoriesService,
    RepositoryMetricsService,
  ],
  exports: [RepositoriesService, GitRunnerService, RepositoryMetricsService],
})
export class RepositoriesModule {}
