import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { Repository } from 'typeorm';
import { CryptoService } from '../crypto/crypto.service';
import {
  CodeRepository,
  CodeRepositoryStatus,
  GitProvider,
  RepositoryPermission,
} from '../database/entities';
import { GitRunnerService } from './git-runner.service';
import { REPOSITORY_OPS_QUEUE, RepositoriesService } from './repositories.service';

@Processor(REPOSITORY_OPS_QUEUE, { concurrency: 2 })
export class RepositoryOpsProcessor extends WorkerHost {
  private readonly logger = new Logger(RepositoryOpsProcessor.name);

  constructor(
    @InjectRepository(CodeRepository)
    private readonly reposRepo: Repository<CodeRepository>,
    @InjectRepository(GitProvider)
    private readonly providersRepo: Repository<GitProvider>,
    private readonly repositoriesService: RepositoriesService,
    private readonly gitRunner: GitRunnerService,
    private readonly cryptoService: CryptoService,
  ) {
    super();
  }

  async process(job: Job<{ repositoryId: string }>): Promise<void> {
    const { repositoryId } = job.data;
    const repo = await this.reposRepo.findOne({ where: { id: repositoryId } });
    if (!repo) {
      return;
    }

    if (job.name === 'delete') {
      try {
        await this.gitRunner.removeRepositoryDir(repo.localPath);
        await this.reposRepo.remove(repo);
        this.logger.log(`Repositório ${repo.fullName} removido do disco e do banco.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.error(`Erro ao remover repositório ${repo.fullName}: ${msg}`);
        repo.status = CodeRepositoryStatus.ERROR;
        repo.lastError = msg;
        await this.reposRepo.save(repo);
      }
      return;
    }

    const provider = await this.providersRepo.findOne({ where: { id: repo.gitProviderId } });
    if (!provider) {
      repo.status = CodeRepositoryStatus.ERROR;
      repo.lastError = 'Provedor Git associado não encontrado.';
      await this.reposRepo.save(repo);
      return;
    }

    const isClone = job.name === 'clone';
    repo.status = isClone ? CodeRepositoryStatus.CLONING : CodeRepositoryStatus.SYNCING;
    repo.lastError = null;
    await this.reposRepo.save(repo);

    try {
      const driver = this.repositoriesService.getDriver(provider.providerType);
      const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
        provider.secretsEncrypted,
      );
      const access = await driver.generateAccessToken(provider.config, secrets, {
        repoNames: [repo.name],
        permission: RepositoryPermission.READ_ONLY,
      });

      const meta = isClone
        ? await this.gitRunner.cloneRepository({
            cloneUrl: repo.cloneUrl,
            localPath: repo.localPath,
            defaultBranch: repo.defaultBranch,
            auth: { username: access.username, token: access.token },
          })
        : await this.gitRunner.syncRepository({
            cloneUrl: repo.cloneUrl,
            localPath: repo.localPath,
            defaultBranch: repo.defaultBranch,
            auth: { username: access.username, token: access.token },
          });

      repo.status = CodeRepositoryStatus.READY;
      repo.lastError = null;
      repo.diskSizeBytes = meta.diskSizeBytes;
      repo.lastCommitSha = meta.commitSha;
      repo.lastCommitMessage = meta.commitMessage;
      repo.lastSyncedAt = new Date();
      await this.reposRepo.save(repo);

      this.logger.log(
        `Repositório ${repo.fullName} ${isClone ? 'clonado' : 'sincronizado'} com sucesso (${meta.diskSizeBytes} bytes).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Erro ao processar repositório ${repo.fullName}: ${msg}`);
      repo.status = CodeRepositoryStatus.ERROR;
      repo.lastError = msg.slice(0, 1000);
      await this.reposRepo.save(repo);
    }
  }
}
