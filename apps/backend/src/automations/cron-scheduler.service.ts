import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { Automation } from '../database/entities';

@Injectable()
export class CronSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(CronSchedulerService.name);

  constructor(
    @InjectRepository(Automation)
    private readonly automationsRepo: Repository<Automation>,
    @InjectQueue('automation-executions')
    private readonly execQueue: Queue,
  ) {}

  async onModuleInit() {
    // Sincroniza todas as automações com Cron ativo na subida da API
    void this.syncAll().catch((err) => {
      this.logger.error(
        `Falha ao sincronizar agendamentos Cron na inicialização: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    });
  }

  private parseExpressions(raw: string | null | undefined): string[] {
    if (!raw) return [];
    return raw
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  async removeForAutomation(automationId: string): Promise<void> {
    try {
      const schedulers = await this.execQueue.getJobSchedulers(0, 500);
      const prefix = `cron:${automationId}:`;
      for (const sched of schedulers) {
        if (sched.key && sched.key.startsWith(prefix)) {
          await this.execQueue.removeJobScheduler(sched.key);
        }
      }
    } catch (err) {
      this.logger.warn(
        `Não foi possível limpar schedulers da automação ${automationId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async syncAutomation(automation: Automation): Promise<void> {
    await this.removeForAutomation(automation.id);

    if (!automation.isEnabled || !automation.cronEnabled || automation.deletedAt) {
      return;
    }

    const expressions = this.parseExpressions(automation.cronExpression);
    if (expressions.length === 0) return;

    const tz = automation.cronTimezone?.trim() || 'America/Sao_Paulo';

    for (let i = 0; i < expressions.length; i++) {
      const pattern = expressions[i];
      const schedulerId = `cron:${automation.id}:${i}`;
      try {
        await this.execQueue.upsertJobScheduler(
          schedulerId,
          { pattern, tz },
          {
            name: 'run-cron-automation',
            data: { automationId: automation.id },
            opts: {
              removeOnComplete: 200,
              removeOnFail: 200,
            },
          },
        );
        this.logger.log(
          `Cron agendado [${schedulerId}] para "${automation.slug}": "${pattern}" (${tz})`,
        );
      } catch (err) {
        this.logger.error(
          `Expressão Cron inválida "${pattern}" na automação "${automation.slug}": ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  async syncAll(): Promise<void> {
    const activeCrons = await this.automationsRepo.find({
      where: { isEnabled: true, cronEnabled: true },
    });
    for (const automation of activeCrons) {
      await this.syncAutomation(automation);
    }
    this.logger.log(`${activeCrons.length} automação(ões) com Cron sincronizada(s).`);
  }
}
